// Package agent is Tany Connect's work, independent of Windows: check in with Tany, keep Tany's stock in step with Tally,
// and book Tany's online orders in Tally as sales bills. The tray app runs Step in a loop.
package agent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	"tany.in/connect/internal/state"
	"tany.in/connect/internal/tally"
	"tany.in/connect/internal/tany"
)

// Tally is what the agent needs from Tally (tally.Client, or a fake in tests).
type Tally interface {
	Probe(ctx context.Context) (string, error)
	Companies(ctx context.Context) ([]string, error)
	Masters(ctx context.Context, company string) (tally.Masters, error)
	Items(ctx context.Context, company string, today time.Time) ([]tally.Item, error)
	GodownStock(ctx context.Context, company, godown string, all []string, today time.Time) (map[string]float64, error)
	FindVoucher(ctx context.Context, company, number, reference string, around time.Time) (*tally.VoucherRef, error)
	PostSale(ctx context.Context, company string, sale tally.Sale) error
	CancelSale(ctx context.Context, company, voucherType, number, date, narration string) error
}

// Tany is what the agent needs from Tany (tany.Client, or a fake in tests).
type Tany interface {
	CheckIn(ctx context.Context, version, osName string, d tany.Detected) (tany.CheckInAnswer, error)
	PushItems(ctx context.Context, items []tany.Item) (tany.PushResult, error)
	PushRows(ctx context.Context, name string, modified time.Time, rows [][]string) (tany.PushResult, error)
	PendingOrders(ctx context.Context) ([]tany.Order, error)
	Ack(ctx context.Context, code, result, erpNumber, reason string) error
}

// Level of the tray's status.
type Level int

const (
	OK Level = iota
	Warn
	Bad
)

// Status is what the tray icon shows.
type Status struct {
	Level    Level
	Text     string
	LastSync time.Time
	// Folder is the export folder, for software read from stock reports (empty for Tally).
	Folder string
}

// TallyMissing is the status when Tally does not answer: not installed, not open, or its connection is off.
const TallyMissing = "Tally is not open, or its connection (port 9000) is off"

// IST is the shop's date for bills. A fixed zone: old Windows may have no time zone database.
var IST = time.FixedZone("IST", 5*3600+30*60)

const (
	itemsEvery   = 60 * time.Second
	mastersEvery = 5 * time.Minute
)

type Agent struct {
	Tally   Tally
	Tany    Tany
	State   *state.State
	Version string
	OS      string
	Log     func(format string, args ...any)
	// OnStatus is called whenever the status changes.
	OnStatus func(Status)
	Now      func() time.Time
	// Folder is where Busy, Marg and other software save stock reports, unless the owner picks another in Tany. Tany
	// Connect makes it ("Tany Connect" in Documents).
	Folder string

	mu        sync.Mutex
	status    Status
	settings  tany.Settings
	software  string
	companies []string
	masters   tally.Masters
	mastersAt time.Time
	mastersOf string
	itemsAt   time.Time
	itemCount *int
	index     map[string]tally.Item // lower-case code → item, from the last read
	forceSync bool
	// stockNote is a warning about the last stock read that does not stop syncing (the godown could not be read, so totals
	// were sent). Tany shows it to the owner.
	stockNote string
	// Export-folder software: the report last sent (by Report.Key), what Tany was told about it, a problem to show the owner
	// in Tany, and a warning for the tray only (Tany already shows the reason a report could not be read).
	fileSent string
	lastFile *tany.FileSeen
	fileNote string
	fileWarn string
	// failed remembers orders Tany was told could not be booked, so each is reported once, not every half minute. It is
	// tried again when the owner's choices change, or after failedRetry.
	failed map[string]failure
}

type failure struct {
	reason   string
	settings string
	at       time.Time
}

const failedRetry = 10 * time.Minute

func (a *Agent) now() time.Time {
	if a.Now != nil {
		return a.Now()
	}
	return time.Now()
}

func (a *Agent) logf(format string, args ...any) {
	if a.Log != nil {
		a.Log(format, args...)
	}
}

func (a *Agent) setStatus(level Level, text string, synced bool) {
	a.mu.Lock()
	s := Status{Level: level, Text: text, LastSync: a.status.LastSync}
	if a.settings.Reader == "folder" {
		s.Folder = a.Folder
		if f := str(a.settings.ExportFolder); f != "" {
			s.Folder = f
		}
	}
	if synced {
		s.LastSync = a.now()
	}
	changed := s != a.status
	a.status = s
	cb := a.OnStatus
	a.mu.Unlock()
	if changed && cb != nil {
		cb(s)
	}
}

func (a *Agent) Status() Status {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.status
}

// SyncNow makes the next Step send every item and check orders, as if the owner pressed Sync now in Tany.
func (a *Agent) SyncNow() {
	a.mu.Lock()
	a.forceSync = true
	a.mu.Unlock()
}

// company is the Tally company to work in: the owner's choice if it is open, else the first open one.
func (a *Agent) company() string {
	if c := a.settings.Company; c != nil && *c != "" {
		return *c
	}
	if len(a.companies) > 0 {
		return a.companies[0]
	}
	return ""
}

func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// Step is one round: check in, then (unless paused) send changed stock and book or cancel waiting orders. Returns how long
// to wait before the next round. tany.ErrRemoved means this computer must pair again.
func (a *Agent) Step(ctx context.Context) (time.Duration, error) {
	poll := 30 * time.Second
	a.mu.Lock()
	folder := a.settings.Reader == "folder"
	a.mu.Unlock()
	var d tany.Detected
	var hard bool
	if folder {
		d = a.detectFolder()
	} else {
		d, hard = a.detect(ctx)
	}
	if !a.settings.PullItems {
		a.stockNote = "" // from settings at the last check-in; stock is not being read
	}
	if d.Reachable && d.Problem == nil && a.stockNote != "" {
		note := a.stockNote
		d.Problem = &note
	}

	answer, err := a.Tany.CheckIn(ctx, a.Version, a.OS, d)
	if err != nil {
		if errors.Is(err, tany.ErrRemoved) {
			return poll, err
		}
		a.setStatus(Bad, "Cannot reach Tany. Check the internet connection.", false)
		return poll, err
	}
	if answer.PollSeconds >= 10 && answer.PollSeconds <= 600 {
		poll = time.Duration(answer.PollSeconds) * time.Second
	}
	a.mu.Lock()
	a.settings = answer.Settings
	force := a.forceSync || answer.SyncNow
	a.forceSync = false
	a.mu.Unlock()

	if answer.Paused {
		a.setStatus(Warn, "Paused in Tany", false)
		return poll, nil
	}
	if answer.Settings.Reader == "folder" {
		return a.stepFolder(ctx, poll, answer.Settings, force)
	}
	if !d.Reachable {
		a.setStatus(Bad, TallyMissing, false)
		return poll, nil
	}
	if hard {
		a.setStatus(Bad, *d.Problem, false)
		return poll, nil
	}
	company := a.company()

	if answer.Settings.PullItems && (force || a.now().Sub(a.itemsAt) >= itemsEvery) {
		if err := a.syncItems(ctx, company, force); err != nil {
			if errors.Is(err, tany.ErrRemoved) {
				return poll, err
			}
			a.setStatus(Bad, "Could not send stock: "+short(err), false)
			return poll, err
		}
	}
	if answer.Settings.PushOrders {
		if str(answer.Settings.PartyLedger) == "" || str(answer.Settings.SalesLedger) == "" {
			a.setStatus(Warn, "Choose the ledgers for online sales in Tany. Orders wait until then.", true)
			return poll, nil
		}
		if a.index == nil {
			// Orders need the item list to know Tally's item names.
			if err := a.syncItems(ctx, company, false); err != nil {
				return poll, err
			}
		}
		if err := a.syncOrders(ctx, company, answer.Settings); err != nil {
			if errors.Is(err, tany.ErrRemoved) {
				return poll, err
			}
			a.setStatus(Bad, "Could not book orders: "+short(err), false)
			return poll, err
		}
	}
	if a.stockNote != "" {
		a.setStatus(Warn, a.stockNote, true)
		return poll, nil
	}
	a.setStatus(OK, "Connected. Tally and your online shop are in step.", true)
	return poll, nil
}

func short(err error) string {
	s := err.Error()
	if len(s) > 120 {
		s = s[:120] + "…"
	}
	return s
}

// detect is what Tany Connect reports at check-in: Tally running or not, its companies, and the names the owner picks from.
// hard is true when a problem stops syncing (Tally is open but its company cannot be used).
func (a *Agent) detect(ctx context.Context) (tany.Detected, bool) {
	d := tany.Detected{Software: "TallyPrime"}
	software, err := a.Tally.Probe(ctx)
	if err != nil {
		return d, false
	}
	d.Software = software
	d.Reachable = true
	a.software = software

	companies, err := a.Tally.Companies(ctx)
	if err != nil {
		p := "Tally is open but did not list its companies: " + short(err)
		d.Problem = &p
		return d, true
	}
	a.companies = companies
	d.Companies = companies
	if len(companies) == 0 {
		p := "Tally is open, but no company is loaded. Open your company in Tally."
		d.Problem = &p
		return d, true
	}
	company := a.company()
	if want := str(a.settings.Company); want != "" && !contains(companies, want) {
		p := fmt.Sprintf("The company \"%s\" chosen in Tany is not open in Tally. Open it, or choose another in Tany.", want)
		d.Problem = &p
	}
	d.Company = &company

	if a.mastersOf != company || a.now().Sub(a.mastersAt) >= mastersEvery {
		if m, err := a.Tally.Masters(ctx, company); err == nil {
			a.masters, a.mastersAt, a.mastersOf = m, a.now(), company
		} else {
			a.logf("reading ledgers failed: %v", err)
		}
	}
	d.Ledgers, d.Godowns, d.VoucherTypes = cap500(a.masters.Ledgers), cap500(a.masters.Godowns), cap500(a.masters.VoucherTypes)
	d.ItemCount = a.itemCount
	return d, d.Problem != nil
}

func cap500(s []string) []string {
	if len(s) > 500 {
		return s[:500]
	}
	return s
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func fingerprint(v any) string {
	b, _ := json.Marshal(v)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:12])
}

// syncItems reads every stock item and sends Tany only those that changed since they were last sent (all when forced).
func (a *Agent) syncItems(ctx context.Context, company string, force bool) error {
	items, err := a.Tally.Items(ctx, company, a.now().In(IST))
	if err != nil {
		return err
	}
	a.itemsAt = a.now()
	items = a.godownStock(ctx, company, items)
	count := len(items)
	a.itemCount = &count

	index := make(map[string]tally.Item, len(items))
	all := make(map[string]bool, len(items))
	sent := map[string]string{}
	var changed []tany.Item
	for _, it := range items {
		key := strings.ToLower(strings.TrimSpace(it.Code))
		if key == "" || all[key] {
			continue // two items with the same alias: the first wins, the owner sees the other as missing
		}
		all[key] = true
		index[key] = it
		stock := int(math.Round(it.Stock))
		out := tany.Item{Code: truncate(it.Code, 120), Name: truncate(it.Name, 200), Price: it.Price, MRP: it.MRP, Stock: &stock, HSN: truncate(it.HSN, 16), GST: it.GST, Unit: truncate(it.Unit, 24), Group: groupOf(it.Group)}
		fp := fingerprint(out)
		if force || a.State.Fingerprint(key) != fp {
			changed = append(changed, out)
			sent[key] = fp
		}
	}
	a.index = index
	if len(changed) > 0 {
		res, err := a.Tany.PushItems(ctx, changed)
		if err != nil {
			return err
		}
		a.logf("sent %d item(s): %d updated, %d not matched yet", len(changed), res.Updated, res.Unmatched)
	}
	return a.State.SetFingerprints(sent, all)
}

// godownStock replaces each item's total stock with its stock in the godowns chosen in Tany, added together. With none
// chosen, or all of them, Tally's totals are used. If any chosen godown cannot be read, the totals are kept and the owner is
// told: stock is never too low because a read went wrong.
func (a *Agent) godownStock(ctx context.Context, company string, items []tally.Item) []tally.Item {
	a.mu.Lock()
	godowns := a.settings.StockGodowns
	if len(godowns) == 0 && str(a.settings.Godown) != "" {
		godowns = []string{str(a.settings.Godown)} // a Tany too old to send the list
	}
	a.mu.Unlock()
	a.stockNote = ""
	if len(godowns) == 0 || coversAll(godowns, a.masters.Godowns) {
		return items
	}
	sum := map[string]float64{}
	matched := map[string]bool{}
	for _, g := range godowns {
		stock, err := a.Tally.GodownStock(ctx, company, g, a.masters.Godowns, a.now().In(IST))
		if err == nil && len(stock) == 0 {
			err = errors.New("empty answer")
		}
		if err != nil {
			a.logf("reading godown %q failed: %v", g, err)
			a.stockNote = fmt.Sprintf("Could not read the stock of godown \"%s\" from Tally, so the total stock of all godowns is shown online.", g)
			return items
		}
		for name, q := range stock {
			sum[name] += q
		}
		for _, it := range items {
			if _, ok := stock[it.Name]; ok {
				matched[it.Name] = true
			}
		}
	}
	if len(matched) == 0 {
		// Nothing in the answers is one of our items: the report was not what we expected, not godowns that are empty.
		a.logf("godowns %q: Tally's answers named none of the %d item(s)", godowns, len(items))
		a.stockNote = fmt.Sprintf("Could not read the stock of %s from Tally, so the total stock of all godowns is shown online.", quoteList(godowns))
		return items
	}
	out := make([]tally.Item, len(items))
	for i, it := range items {
		it.Stock = sum[it.Name] // an item not listed has none in these godowns
		out[i] = it
	}
	return out
}

// coversAll is true when the chosen godowns are every godown Tally listed: then the item totals are the same, and cheaper.
func coversAll(chosen, all []string) bool {
	if len(all) == 0 {
		return false
	}
	for _, g := range all {
		if !contains(chosen, g) {
			return false
		}
	}
	return true
}

func quoteList(list []string) string {
	q := make([]string, len(list))
	for i, s := range list {
		q[i] = `"` + s + `"`
	}
	if len(q) == 1 {
		return "godown " + q[0]
	}
	return "godowns " + strings.Join(q[:len(q)-1], ", ") + " and " + q[len(q)-1]
}

func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

// syncOrders books waiting online orders, and cancels in Tally the ones cancelled in Tany. Never books one twice: the
// journal is checked first, then Tally itself by bill number. Stops at the first sign Tally went away.
func (a *Agent) syncOrders(ctx context.Context, company string, s tany.Settings) error {
	orders, err := a.Tany.PendingOrders(ctx)
	if err != nil {
		return err
	}
	for _, o := range orders {
		var err error
		switch o.Action {
		case "book":
			err = a.book(ctx, company, s, o)
		case "cancel":
			err = a.cancel(ctx, company, s, o)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func orderDate(o tany.Order, fallback time.Time) time.Time {
	if t, err := time.Parse(time.RFC3339Nano, o.CreatedAt); err == nil {
		return t.In(IST)
	}
	return fallback.In(IST)
}

func rupees(v float64) string {
	if v == math.Trunc(v) {
		return fmt.Sprintf("₹%.0f", v)
	}
	return fmt.Sprintf("₹%.2f", v)
}

func (a *Agent) book(ctx context.Context, company string, s tany.Settings, o tany.Order) error {
	number := s.NumberPrefix + o.Code
	voucherType := s.VoucherType
	if voucherType == "" {
		voucherType = "Sales"
	}
	if b, ok := a.State.Booking(o.Code); ok && !b.Cancelled {
		return a.Tany.Ack(ctx, o.Code, "booked", b.Number, "")
	}
	date := orderDate(o, a.now())
	found, err := a.Tally.FindVoucher(ctx, company, number, o.Code, date)
	if err != nil {
		return err
	}
	if found != nil && !found.Cancelled {
		if err := a.State.SetBooking(o.Code, state.Booking{Number: found.Number, Date: found.Date, At: a.now()}); err != nil {
			return err
		}
		return a.Tany.Ack(ctx, o.Code, "booked", found.Number, "")
	}

	settingsFP := fingerprint(s)
	if f, ok := a.failed[o.Code]; ok && f.settings == settingsFP && a.now().Sub(f.at) < failedRetry {
		return nil // already told Tany why; nothing changed since
	}
	fail := func(reason string) error {
		if a.failed == nil {
			a.failed = map[string]failure{}
		}
		a.failed[o.Code] = failure{reason: reason, settings: settingsFP, at: a.now()}
		a.logf("order %s not booked: %s", o.Code, reason)
		return a.Tany.Ack(ctx, o.Code, "failed", "", reason)
	}

	sale := tally.Sale{VoucherType: voucherType, Number: number, Date: date, Reference: o.Code, PartyLedger: str(s.PartyLedger), SalesLedger: str(s.SalesLedger), Godown: str(s.Godown)}
	for _, l := range o.Lines {
		code := strings.ToLower(strings.TrimSpace(str(l.ItemCode)))
		item, ok := a.index[code]
		if code == "" || !ok {
			return fail(fmt.Sprintf("\"%s\" is not linked to a Tally stock item. Link it in Tany under Items.", l.Name))
		}
		sale.Lines = append(sale.Lines, tally.SaleLine{StockItem: item.Name, Unit: item.Unit, Qty: l.Qty, Rate: l.Price})
	}
	charges, missing := billCharges(o, s)
	if missing != "" {
		return fail(missing)
	}
	sale.Charges = charges
	narration := fmt.Sprintf("Tany online order %s · %s", o.Code, o.Customer.Name)
	if diff := o.Total - sale.Total(); math.Abs(diff) >= 0.01 {
		// Item prices changed between the order and now would show here; the bill keeps what was charged per item.
		narration += fmt.Sprintf(" · customer paid %s online", rupees(o.Total))
	}
	sale.Narration = narration

	if err := a.Tally.PostSale(ctx, company, sale); err != nil {
		var refused *tally.RefusedError
		if errors.As(err, &refused) {
			return fail(refused.Reason)
		}
		return err
	}
	delete(a.failed, o.Code)
	// With automatic numbering Tally gives the bill its own number: keep that one, so the owner can find the bill and a
	// cancel reaches it. If Tally cannot say right now, the number asked for stands; cancelling looks the bill up again.
	booked, day := number, date.Format("20060102")
	if got, err := a.Tally.FindVoucher(ctx, company, number, o.Code, date); err == nil && got != nil && !got.Cancelled {
		booked, day = got.Number, got.Date
	}
	if err := a.State.SetBooking(o.Code, state.Booking{Number: booked, Date: day, At: a.now()}); err != nil {
		return err
	}
	a.logf("booked %s %s for order %s", voucherType, booked, o.Code)
	return a.Tany.Ack(ctx, o.Code, "booked", booked, "")
}

// billCharges are the bill's ledger lines besides the items: GST (CGST and SGST half each, or IGST), delivery, tip and
// discount. Names what is missing when the order has an amount whose ledger the owner has not chosen yet.
func billCharges(o tany.Order, s tany.Settings) ([]tally.Charge, string) {
	var out []tally.Charge
	if o.GST > 0 {
		if s.GSTType == "inter" {
			if str(s.IGSTLedger) == "" {
				return nil, fmt.Sprintf("This order has GST of %s. Choose the IGST ledger in Tany (Settings → ERP & billing software).", rupees(o.GST))
			}
			out = append(out, tally.Charge{Ledger: str(s.IGSTLedger), Amount: o.GST})
		} else {
			if str(s.CGSTLedger) == "" || str(s.SGSTLedger) == "" {
				return nil, fmt.Sprintf("This order has GST of %s. Choose the CGST and SGST ledgers in Tany (Settings → ERP & billing software).", rupees(o.GST))
			}
			half := math.Round(o.GST*100/2) / 100
			out = append(out, tally.Charge{Ledger: str(s.CGSTLedger), Amount: half}, tally.Charge{Ledger: str(s.SGSTLedger), Amount: math.Round((o.GST-half)*100) / 100})
		}
	}
	if o.DeliveryFee > 0 {
		if str(s.DeliveryLedger) == "" {
			return nil, fmt.Sprintf("This order has a delivery fee of %s. Choose the delivery charges ledger in Tany.", rupees(o.DeliveryFee))
		}
		out = append(out, tally.Charge{Ledger: str(s.DeliveryLedger), Amount: o.DeliveryFee})
	}
	if o.Tip > 0 {
		ledger := str(s.TipLedger)
		if ledger == "" {
			ledger = str(s.DeliveryLedger)
		}
		if ledger == "" {
			return nil, fmt.Sprintf("This order has a tip of %s. Choose the tips or delivery charges ledger in Tany.", rupees(o.Tip))
		}
		out = append(out, tally.Charge{Ledger: ledger, Amount: o.Tip})
	}
	if o.Discount > 0 {
		if str(s.DiscountLedger) == "" {
			return nil, fmt.Sprintf("This order has a discount of %s. Choose the discount ledger in Tany.", rupees(o.Discount))
		}
		out = append(out, tally.Charge{Ledger: str(s.DiscountLedger), Amount: o.Discount, Debit: true})
	}
	return out, ""
}

func (a *Agent) cancel(ctx context.Context, company string, s tany.Settings, o tany.Order) error {
	voucherType := s.VoucherType
	if voucherType == "" {
		voucherType = "Sales"
	}
	b, ok := a.State.Booking(o.Code)
	if ok && b.Cancelled {
		return a.Tany.Ack(ctx, o.Code, "cancelled", "", "")
	}
	number, date := b.Number, b.Date
	if !ok {
		number = s.NumberPrefix + o.Code
	}
	// Look the bill up in Tally each time: a bill booked before Tally's own number was kept, or renumbered since, is
	// still found by the order code in its Reference.
	found, err := a.Tally.FindVoucher(ctx, company, number, o.Code, orderDate(o, a.now()))
	switch {
	case err != nil && !ok:
		return err
	case err != nil:
		// Tally did not answer the lookup: cancel by the number kept when booking.
	case found != nil && !found.Cancelled:
		number, date = found.Number, found.Date
	case !ok:
		// Not in Tally (booked by hand under another number, or already cancelled there): nothing to undo here.
		return a.Tany.Ack(ctx, o.Code, "cancelled", "", "")
	case found != nil:
		// Already cancelled in Tally, by hand.
		if err := a.State.SetBooking(o.Code, state.Booking{Number: found.Number, Date: found.Date, Cancelled: true, At: a.now()}); err != nil {
			return err
		}
		return a.Tany.Ack(ctx, o.Code, "cancelled", "", "")
	}
	if err := a.Tally.CancelSale(ctx, company, voucherType, number, date, "Cancelled in Tany: order "+o.Code); err != nil {
		var refused *tally.RefusedError
		if errors.As(err, &refused) {
			return a.Tany.Ack(ctx, o.Code, "failed", "", refused.Reason)
		}
		return err
	}
	if err := a.State.SetBooking(o.Code, state.Booking{Number: number, Date: date, Cancelled: true, At: a.now()}); err != nil {
		return err
	}
	a.logf("cancelled %s for order %s", number, o.Code)
	return a.Tany.Ack(ctx, o.Code, "cancelled", "", "")
}

// Pair connects this computer to a shop: asks Tany for a code and calls show with it, opened false (open the browser, ask the
// owner to sign in). When the signed-in owner has the approval page open, it calls show again with opened true (show the
// code to check). Then it waits for the owner's approval and returns the computer's key and shop.
// PairSeen is what Tany says about the approval page: whether the signed-in owner has it open, and whether they must type
// the code this computer shows (their browser is on another network).
type PairSeen struct {
	Opened   bool
	TypeCode bool
}

// Paired is what a finished pairing gives: the computer's key and, from newer Tany versions, the shop it joined.
type Paired struct {
	Token string
	Shop  *tany.ConnectedShop
}

func Pair(ctx context.Context, c *tany.Client, deviceName, osName, version string, show func(p tany.PairStart, seen PairSeen)) (Paired, error) {
	start, err := c.StartPairing(ctx, deviceName, osName, version)
	if err != nil {
		return Paired{}, err
	}
	// First "sign in to Tany"; the code itself once the signed-in owner has the approval page open.
	show(start, PairSeen{})
	var seen PairSeen
	interval := time.Duration(start.Interval) * time.Second
	if interval < pairPollMin {
		interval = pairPollDefault
	}
	deadline := time.Now().Add(time.Duration(start.ExpiresIn) * time.Second)
	for time.Now().Before(deadline) {
		select {
		case <-ctx.Done():
			return Paired{}, ctx.Err()
		case <-time.After(interval):
		}
		res, err := c.PollPairing(ctx, start.DeviceCode)
		if err != nil {
			continue // a network blip while waiting; keep trying until the code expires
		}
		switch res.Status {
		case "pending":
			now := PairSeen{Opened: res.Opened == nil || *res.Opened}
			// An older Tany does not say whether the code must be typed: show it, as before.
			now.TypeCode = now.Opened && (res.TypeCode == nil || *res.TypeCode)
			if now != seen && now.Opened {
				seen = now
				show(start, seen)
			}
		case "approved":
			return Paired{Token: res.Token, Shop: res.Shop}, nil
		case "denied":
			return Paired{}, ErrDenied
		case "expired":
			return Paired{}, ErrExpired
		case "slow_down":
			interval += 2 * time.Second
		}
	}
	return Paired{}, ErrExpired
}

// How often to ask whether the computer was approved, when Tany asks for less than the minimum. Tests shorten them.
var (
	pairPollMin     = 2 * time.Second
	pairPollDefault = 3 * time.Second
)

var (
	ErrDenied  = errors.New("the owner pressed \"This wasn't me\" in Tany")
	ErrExpired = errors.New("the code expired before it was approved")
)

// groupOf is the stock group Tany is told about: none for Tally's top group, "Primary".
func groupOf(g string) string {
	if strings.EqualFold(strings.TrimSpace(g), "primary") {
		return ""
	}
	return truncate(strings.TrimSpace(g), 80)
}
