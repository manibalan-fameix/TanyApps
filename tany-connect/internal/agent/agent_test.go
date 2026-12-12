package agent

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"

	"tany.in/connect/internal/state"
	"tany.in/connect/internal/tally"
	"tany.in/connect/internal/tany"
)

type fakeTally struct {
	down      bool
	companies []string
	items     []tally.Item
	vouchers  map[string]*tally.VoucherRef
	refs      map[string]string // bill number → its Reference (the order code)
	autoNum   bool              // number bills 1, 2, 3… as Tally's automatic numbering does
	posted    []tally.Sale
	cancelled []string
	refuse    string
	godown    map[string]float64            // answer for any godown not in byGodown
	byGodown  map[string]map[string]float64 // answers by godown
	godownErr error
	asked     []string
}

func (f *fakeTally) Probe(context.Context) (string, error) {
	if f.down {
		return "", tally.ErrNotRunning
	}
	return "TallyPrime", nil
}
func (f *fakeTally) Companies(context.Context) ([]string, error) { return f.companies, nil }
func (f *fakeTally) Masters(context.Context, string) (tally.Masters, error) {
	return tally.Masters{Ledgers: []string{"Sales Account", "Tany Online Customers"}, Godowns: []string{"Main Location", "Shop Floor", "Back Store"}, VoucherTypes: []string{"Sales"}}, nil
}
func (f *fakeTally) Items(context.Context, string, time.Time) ([]tally.Item, error) {
	return f.items, nil
}
func (f *fakeTally) GodownStock(_ context.Context, _, godown string, _ []string, _ time.Time) (map[string]float64, error) {
	f.asked = append(f.asked, godown)
	if m, ok := f.byGodown[godown]; ok {
		return m, nil
	}
	return f.godown, f.godownErr
}
func (f *fakeTally) FindVoucher(_ context.Context, _, number, reference string, _ time.Time) (*tally.VoucherRef, error) {
	if v := f.vouchers[number]; v != nil {
		return v, nil
	}
	for n, r := range f.refs {
		if r == reference && f.vouchers[n] != nil {
			return f.vouchers[n], nil
		}
	}
	return nil, nil
}
func (f *fakeTally) PostSale(_ context.Context, _ string, s tally.Sale) error {
	if f.refuse != "" {
		return &tally.RefusedError{Reason: f.refuse}
	}
	f.posted = append(f.posted, s)
	n := s.Number
	if f.autoNum {
		n = strconv.Itoa(len(f.vouchers) + 1)
	}
	f.vouchers[n] = &tally.VoucherRef{Number: n, Date: s.Date.Format("20060102")}
	if f.refs == nil {
		f.refs = map[string]string{}
	}
	f.refs[n] = s.Reference
	return nil
}
func (f *fakeTally) CancelSale(_ context.Context, _, _, number, date, _ string) error {
	f.cancelled = append(f.cancelled, number+"@"+date)
	f.vouchers[number].Cancelled = true
	return nil
}

type ack struct{ code, result, number, reason string }

type rowsPush struct {
	name string
	rows [][]string
}

type fakeTany struct {
	answer   tany.CheckInAnswer
	rowsSent []rowsPush
	rowsErr  error
	removed  bool
	pushed   [][]tany.Item
	orders   []tany.Order
	acks     []ack
	checkin  []tany.Detected
}

func (f *fakeTany) CheckIn(_ context.Context, _, _ string, d tany.Detected) (tany.CheckInAnswer, error) {
	if f.removed {
		return tany.CheckInAnswer{}, tany.ErrRemoved
	}
	f.checkin = append(f.checkin, d)
	return f.answer, nil
}
func (f *fakeTany) PushItems(_ context.Context, items []tany.Item) (tany.PushResult, error) {
	f.pushed = append(f.pushed, items)
	return tany.PushResult{Read: len(items), Updated: len(items)}, nil
}
func (f *fakeTany) PushRows(_ context.Context, name string, _ time.Time, rows [][]string) (tany.PushResult, error) {
	if f.rowsErr != nil {
		return tany.PushResult{}, f.rowsErr
	}
	f.rowsSent = append(f.rowsSent, rowsPush{name, rows})
	return tany.PushResult{Read: len(rows) - 1, Updated: len(rows) - 1}, nil
}
func (f *fakeTany) PendingOrders(context.Context) ([]tany.Order, error) {
	var out []tany.Order
	for _, o := range f.orders {
		done := false
		for _, a := range f.acks {
			if a.code == o.Code && ((o.Action == "book" && a.result == "booked") || (o.Action == "cancel" && a.result == "cancelled")) {
				done = true
			}
		}
		if !done {
			out = append(out, o)
		}
	}
	return out, nil
}
func (f *fakeTany) Ack(_ context.Context, code, result, number, reason string) error {
	f.acks = append(f.acks, ack{code, result, number, reason})
	return nil
}

func s(v string) *string     { return &v }
func f64(v float64) *float64 { return &v }

func setup(t *testing.T) (*Agent, *fakeTally, *fakeTany, *time.Time) {
	st, err := state.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	ft := &fakeTally{companies: []string{"Demo Traders"}, vouchers: map[string]*tally.VoucherRef{}, items: []tally.Item{
		{Name: "Sona Masoori Rice 5kg", Code: "RICE5", Unit: "bag", Stock: 36.4, Price: f64(420)},
		{Name: "Toor Dal 1kg", Code: "Toor Dal 1kg", Unit: "pkt", Stock: 24},
	}}
	fy := &fakeTany{answer: tany.CheckInAnswer{PollSeconds: 30, Settings: tany.Settings{PullItems: true, PushOrders: true, PartyLedger: s("Tany Online Customers"), SalesLedger: s("Sales Account"), VoucherType: "Sales", NumberPrefix: "TNY-"}}}
	now := time.Date(2026, 12, 10, 6, 0, 0, 0, time.UTC)
	a := &Agent{Tally: ft, Tany: fy, State: st, Version: "test", OS: "test", Now: func() time.Time { return now }}
	return a, ft, fy, &now
}

func TestReportsTallyAndSendsOnlyChangedStock(t *testing.T) {
	a, ft, fy, now := setup(t)
	ctx := context.Background()
	if _, err := a.Step(ctx); err != nil {
		t.Fatal(err)
	}
	d := fy.checkin[0]
	if !d.Reachable || d.Company == nil || *d.Company != "Demo Traders" || len(d.Ledgers) != 2 {
		t.Fatalf("detected: %+v", d)
	}
	if len(fy.pushed) != 1 || len(fy.pushed[0]) != 2 || *fy.pushed[0][0].Stock != 36 {
		t.Fatalf("first read sends every item, stock rounded: %+v", fy.pushed)
	}

	// Nothing changed: nothing sent, even after a minute.
	*now = now.Add(61 * time.Second)
	_, _ = a.Step(ctx)
	if len(fy.pushed) != 1 {
		t.Fatalf("unchanged items were sent again")
	}
	// A counter sale in Tally: only that item goes.
	ft.items[1].Stock = 23
	*now = now.Add(61 * time.Second)
	_, _ = a.Step(ctx)
	if len(fy.pushed) != 2 || len(fy.pushed[1]) != 1 || fy.pushed[1][0].Code != "Toor Dal 1kg" || *fy.pushed[1][0].Stock != 23 {
		t.Fatalf("only the changed item should go: %+v", fy.pushed)
	}
	// Sync now in Tany: everything again, without waiting.
	fy.answer.SyncNow = true
	_, _ = a.Step(ctx)
	if len(fy.pushed) != 3 || len(fy.pushed[2]) != 2 {
		t.Fatalf("sync now sends every item")
	}
}

func order(code, action string, lines ...tany.OrderLine) tany.Order {
	o := tany.Order{Code: code, Action: action, CreatedAt: "2026-12-09T20:00:00.000Z", Lines: lines}
	o.Customer.Name = "Asha"
	for _, l := range lines {
		o.Total += l.Qty * l.Price
	}
	return o
}

func TestBooksAnOrderOnceThenCancelsIt(t *testing.T) {
	a, ft, fy, _ := setup(t)
	ctx := context.Background()
	fy.orders = []tany.Order{order("A12", "book", tany.OrderLine{ItemCode: s("rice5"), Name: "Rice", Qty: 2, Price: 420})}
	_, _ = a.Step(ctx)
	if len(ft.posted) != 1 {
		t.Fatalf("want one bill, got %d", len(ft.posted))
	}
	bill := ft.posted[0]
	// 20:00 UTC on the 9th is 01:30 on the 10th in India: the bill's date is the shop's date.
	if bill.Number != "TNY-A12" || bill.Date.Format("20060102") != "20261210" || bill.PartyLedger != "Tany Online Customers" || bill.Lines[0].StockItem != "Sona Masoori Rice 5kg" || bill.Lines[0].Unit != "bag" {
		t.Fatalf("bill: %+v", bill)
	}
	if fy.acks[0] != (ack{"A12", "booked", "TNY-A12", ""}) {
		t.Fatalf("ack: %+v", fy.acks)
	}

	// Tany did not hear the ack (say the internet dropped): the order comes again, and is not booked twice.
	fy.acks = nil
	_, _ = a.Step(ctx)
	if len(ft.posted) != 1 || fy.acks[0].result != "booked" {
		t.Fatalf("booked twice: %d bills", len(ft.posted))
	}

	fy.orders = []tany.Order{order("A12", "cancel", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 2, Price: 420})}
	_, _ = a.Step(ctx)
	if len(ft.cancelled) != 1 || ft.cancelled[0] != "TNY-A12@20261210" || fy.acks[len(fy.acks)-1].result != "cancelled" {
		t.Fatalf("cancel: %v %+v", ft.cancelled, fy.acks)
	}
}

func TestFindsABillAlreadyInTallyAfterLosingItsJournal(t *testing.T) {
	a, ft, fy, _ := setup(t)
	ft.vouchers["TNY-B7"] = &tally.VoucherRef{Number: "TNY-B7", Date: "20261209"}
	fy.orders = []tany.Order{order("B7", "book", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 1, Price: 420})}
	_, _ = a.Step(context.Background())
	if len(ft.posted) != 0 || fy.acks[0] != (ack{"B7", "booked", "TNY-B7", ""}) {
		t.Fatalf("should find the existing bill: posted %d, acks %+v", len(ft.posted), fy.acks)
	}
}

// Tally's automatic numbering (its default for Sales) gives the bill its own number. Tany hears that number, a second
// look finds the bill by the order code instead of booking it again, and a cancel reaches it.
func TestKeepsTheNumberTallyGaveTheBill(t *testing.T) {
	a, ft, fy, _ := setup(t)
	ctx := context.Background()
	ft.autoNum = true
	ft.vouchers["7"] = &tally.VoucherRef{Number: "7", Date: "20261201"} // a counter sale already in the books
	fy.orders = []tany.Order{order("A9", "book", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 1, Price: 420})}
	_, _ = a.Step(ctx)
	if len(ft.posted) != 1 || ft.posted[0].Number != "TNY-A9" || fy.acks[0] != (ack{"A9", "booked", "2", ""}) {
		t.Fatalf("posted %+v, acks %+v", ft.posted, fy.acks)
	}
	if b, _ := a.State.Booking("A9"); b.Number != "2" {
		t.Fatalf("journal keeps %q", b.Number)
	}

	// The journal is lost (a reinstall) and Tany asks again: found by the order code, not booked twice.
	st, err := state.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	a.State = st
	fy.acks = nil
	_, _ = a.Step(ctx)
	if len(ft.posted) != 1 || fy.acks[0] != (ack{"A9", "booked", "2", ""}) {
		t.Fatalf("booked twice: posted %d, acks %+v", len(ft.posted), fy.acks)
	}

	fy.orders = []tany.Order{order("A9", "cancel", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 1, Price: 420})}
	_, _ = a.Step(ctx)
	if len(ft.cancelled) != 1 || ft.cancelled[0] != "2@20261210" {
		t.Fatalf("cancel: %v", ft.cancelled)
	}
}

// A journal from before Tally's number was kept says TNY-…: the cancel still finds the bill by the order code.
func TestCancelFindsABillTallyRenumbered(t *testing.T) {
	a, ft, fy, _ := setup(t)
	ft.vouchers["1"] = &tally.VoucherRef{Number: "1", Date: "20261201"}
	ft.refs = map[string]string{"1": "A9TLSG"}
	if err := a.State.SetBooking("A9TLSG", state.Booking{Number: "TNY-A9TLSG", Date: "20261201"}); err != nil {
		t.Fatal(err)
	}
	fy.orders = []tany.Order{order("A9TLSG", "cancel")}
	_, _ = a.Step(context.Background())
	if len(ft.cancelled) != 1 || ft.cancelled[0] != "1@20261201" || fy.acks[0].result != "cancelled" {
		t.Fatalf("cancel: %v %+v", ft.cancelled, fy.acks)
	}
}

func TestTellsTheOwnerWhyAnOrderWasNotBooked(t *testing.T) {
	a, ft, fy, _ := setup(t)
	fy.orders = []tany.Order{
		order("C1", "book", tany.OrderLine{ItemCode: nil, Name: "Gift wrap", Qty: 1, Price: 20}),
		order("C2", "book", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 1, Price: 420}),
	}
	ft.refuse = "Tally: Ledger 'Tany Online Customers' does not exist!"
	_, _ = a.Step(context.Background())
	if len(fy.acks) != 2 || fy.acks[0].result != "failed" || !strings.Contains(fy.acks[0].reason, "Gift wrap") || fy.acks[1].reason != ft.refuse {
		t.Fatalf("acks: %+v", fy.acks)
	}
}

func TestWaitsForLedgersPauseAndTally(t *testing.T) {
	a, ft, fy, _ := setup(t)
	ctx := context.Background()
	fy.answer.Settings.PartyLedger = nil
	fy.orders = []tany.Order{order("D1", "book", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 1, Price: 420})}
	_, _ = a.Step(ctx)
	if len(ft.posted) != 0 || len(fy.acks) != 0 || a.Status().Level != Warn {
		t.Fatalf("orders must wait for the ledgers: %+v", a.Status())
	}

	fy.answer.Paused = true
	pushes := len(fy.pushed)
	_, _ = a.Step(ctx)
	if len(fy.pushed) != pushes || a.Status().Text != "Paused in Tany" {
		t.Fatalf("paused must do nothing")
	}

	fy.answer.Paused = false
	ft.down = true
	_, _ = a.Step(ctx)
	if fy.checkin[len(fy.checkin)-1].Reachable || a.Status().Level != Bad {
		t.Fatalf("closed Tally is reported: %+v", a.Status())
	}
}

func TestRemovedComputerStops(t *testing.T) {
	a, _, fy, _ := setup(t)
	fy.removed = true
	if _, err := a.Step(context.Background()); !errors.Is(err, tany.ErrRemoved) {
		t.Fatalf("want ErrRemoved, got %v", err)
	}
}

func TestAskedCompanyNotOpen(t *testing.T) {
	a, _, fy, _ := setup(t)
	fy.answer.Settings.Company = s("Other Co")
	_, _ = a.Step(context.Background()) // first check-in learns the choice
	_, _ = a.Step(context.Background())
	last := fy.checkin[len(fy.checkin)-1]
	if last.Problem == nil || !strings.Contains(*last.Problem, "Other Co") {
		t.Fatalf("problem: %+v", last.Problem)
	}
}

func TestPostsGSTDeliveryTipAndDiscountToTheirLedgers(t *testing.T) {
	a, ft, fy, _ := setup(t)
	set := &fy.answer.Settings
	set.GSTType, set.CGSTLedger, set.SGSTLedger, set.DeliveryLedger, set.DiscountLedger = "intra", s("Output CGST"), s("Output SGST"), s("Delivery Charges"), s("Discount Allowed")
	o := order("G1", "book", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 2, Price: 420})
	o.GST, o.DeliveryFee, o.Tip, o.Discount = 41, 30, 10, 40
	o.Total = 840 - 40 + 30 + 41 + 10
	fy.orders = []tany.Order{o}
	_, _ = a.Step(context.Background())
	if len(ft.posted) != 1 {
		t.Fatalf("not posted: %+v", fy.acks)
	}
	bill := ft.posted[0]
	want := []tally.Charge{{Ledger: "Output CGST", Amount: 20.5}, {Ledger: "Output SGST", Amount: 20.5}, {Ledger: "Delivery Charges", Amount: 30}, {Ledger: "Delivery Charges", Amount: 10}, {Ledger: "Discount Allowed", Amount: 40, Debit: true}}
	if len(bill.Charges) != len(want) {
		t.Fatalf("charges: %+v", bill.Charges)
	}
	for i := range want {
		if bill.Charges[i] != want[i] {
			t.Fatalf("charge %d: %+v, want %+v", i, bill.Charges[i], want[i])
		}
	}
	if bill.Total() != o.Total || strings.Contains(bill.Narration, "paid") {
		t.Fatalf("the bill must match what the customer paid: %v vs %v (%s)", bill.Total(), o.Total, bill.Narration)
	}
}

func TestIGSTAndAMissingLedgerReportedOnceThenBooked(t *testing.T) {
	a, ft, fy, now := setup(t)
	ctx := context.Background()
	set := &fy.answer.Settings
	set.GSTType = "inter"
	o := order("G2", "book", tany.OrderLine{ItemCode: s("RICE5"), Name: "Rice", Qty: 1, Price: 420})
	o.GST = 21
	o.Total = 441
	fy.orders = []tany.Order{o}

	_, _ = a.Step(ctx)
	*now = now.Add(30 * time.Second)
	_, _ = a.Step(ctx)
	if len(ft.posted) != 0 || len(fy.acks) != 1 || !strings.Contains(fy.acks[0].reason, "IGST ledger") || !strings.Contains(fy.acks[0].reason, "₹21") {
		t.Fatalf("want one clear report, got %+v", fy.acks)
	}

	set.IGSTLedger = s("Output IGST")
	_, _ = a.Step(ctx)
	if len(ft.posted) != 1 || ft.posted[0].Charges[0] != (tally.Charge{Ledger: "Output IGST", Amount: 21}) || fy.acks[len(fy.acks)-1].result != "booked" {
		t.Fatalf("after choosing the ledger it is booked: %+v %+v", ft.posted, fy.acks)
	}
}

func stockOf(items []tany.Item, code string) int {
	for _, it := range items {
		if it.Code == code {
			return *it.Stock
		}
	}
	return -1
}

func TestGodownStockReplacesTotals(t *testing.T) {
	a, ft, fy, _ := setup(t)
	fy.answer.Settings.Godown = s("Main Location")
	ft.godown = map[string]float64{"Groceries": 50, "Sona Masoori Rice 5kg": 6}
	if _, err := a.Step(context.Background()); err != nil {
		t.Fatal(err)
	}
	sent := fy.pushed[len(fy.pushed)-1]
	if stockOf(sent, "RICE5") != 6 || stockOf(sent, "Toor Dal 1kg") != 0 {
		t.Fatalf("godown stock: %+v", sent)
	}
	if st := a.Status(); st.Level != OK {
		t.Fatalf("status: %+v", st)
	}
}

func TestGodownReadFailureKeepsTotalsAndTellsOwner(t *testing.T) {
	for name, fail := range map[string]func(*fakeTally){
		"error":    func(f *fakeTally) { f.godownErr = errors.New("Tally said no") },
		"empty":    func(f *fakeTally) { f.godown = map[string]float64{} },
		"no match": func(f *fakeTally) { f.godown = map[string]float64{"Some Group": 10} },
	} {
		t.Run(name, func(t *testing.T) {
			a, ft, fy, now := setup(t)
			fy.answer.Settings.Godown = s("Back Store")
			fail(ft)
			if _, err := a.Step(context.Background()); err != nil {
				t.Fatal(err)
			}
			sent := fy.pushed[0]
			if stockOf(sent, "RICE5") != 36 || stockOf(sent, "Toor Dal 1kg") != 24 {
				t.Fatalf("totals kept: %+v", sent)
			}
			if st := a.Status(); st.Level != Warn || !strings.Contains(st.Text, "Back Store") {
				t.Fatalf("status: %+v", st)
			}
			// The owner hears about it at the next check-in, and syncing goes on.
			*now = now.Add(61 * time.Second)
			if _, err := a.Step(context.Background()); err != nil {
				t.Fatal(err)
			}
			if d := fy.checkin[1]; d.Problem == nil || !strings.Contains(*d.Problem, "Back Store") {
				t.Fatalf("problem not reported: %+v", d)
			}
			// Once the godown reads again, the warning clears.
			ft.godownErr, ft.godown = nil, map[string]float64{"Sona Masoori Rice 5kg": 30}
			*now = now.Add(61 * time.Second)
			if _, err := a.Step(context.Background()); err != nil {
				t.Fatal(err)
			}
			if st := a.Status(); st.Level != OK {
				t.Fatalf("status after recovery: %+v", st)
			}
			if got := stockOf(fy.pushed[len(fy.pushed)-1], "RICE5"); got != 30 {
				t.Fatalf("rice after recovery: %d", got)
			}
		})
	}
}

func TestStockGodownsAreAddedTogether(t *testing.T) {
	a, ft, fy, _ := setup(t)
	fy.answer.Settings.Godown = s("Main Location")
	fy.answer.Settings.StockGodowns = []string{"Main Location", "Shop Floor"}
	ft.byGodown = map[string]map[string]float64{
		"Main Location": {"Groceries": 10, "Sona Masoori Rice 5kg": 6},
		"Shop Floor":    {"Sona Masoori Rice 5kg": 4, "Toor Dal 1kg": 3},
	}
	if _, err := a.Step(context.Background()); err != nil {
		t.Fatal(err)
	}
	sent := fy.pushed[len(fy.pushed)-1]
	if stockOf(sent, "RICE5") != 10 || stockOf(sent, "Toor Dal 1kg") != 3 {
		t.Fatalf("added stock: %+v", sent)
	}
	if st := a.Status(); st.Level != OK {
		t.Fatalf("status: %+v", st)
	}
}

func TestOneUnreadableGodownKeepsTotals(t *testing.T) {
	a, ft, fy, _ := setup(t)
	fy.answer.Settings.StockGodowns = []string{"Main Location", "Shop Floor"}
	ft.byGodown = map[string]map[string]float64{"Main Location": {"Sona Masoori Rice 5kg": 6}}
	ft.godown = map[string]float64{} // Shop Floor answers empty
	if _, err := a.Step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := stockOf(fy.pushed[0], "RICE5"); got != 36 {
		t.Fatalf("totals kept: %d", got)
	}
	if st := a.Status(); st.Level != Warn || !strings.Contains(st.Text, "Shop Floor") {
		t.Fatalf("status: %+v", st)
	}
}

func TestAllGodownsUseTotalsWithoutAsking(t *testing.T) {
	a, ft, fy, _ := setup(t)
	fy.answer.Settings.StockGodowns = []string{"Back Store", "Main Location", "Shop Floor"} // every godown Tally has
	if _, err := a.Step(context.Background()); err != nil {
		t.Fatal(err)
	}
	if len(ft.asked) != 0 || stockOf(fy.pushed[0], "RICE5") != 36 {
		t.Fatalf("asked %v, sent %+v", ft.asked, fy.pushed[0])
	}
}
