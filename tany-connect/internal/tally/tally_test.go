package tally

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"unicode/utf16"
)

// An answer in the shape TallyPrime gives for a StockItem collection. Written from Tally's XML format; check it against a real
// Tally (Education mode is free) before relying on the price, MRP and GST fields.
const itemsXML = `<ENVELOPE><BODY><DATA><COLLECTION>
<STOCKITEM NAME="Sona Masoori Rice 5kg" RESERVEDNAME="">
 <LANGUAGENAME.LIST><NAME.LIST TYPE="String"><NAME>Sona Masoori Rice 5kg</NAME><NAME>RICE5</NAME></NAME.LIST></LANGUAGENAME.LIST>
 <PARENT>Grains</PARENT><BASEUNITS>bag</BASEUNITS><CLOSINGBALANCE> 1,236 bag</CLOSINGBALANCE>
 <STANDARDPRICELIST.LIST><DATE>20250401</DATE><RATE>400.00/bag</RATE></STANDARDPRICELIST.LIST>
 <STANDARDPRICELIST.LIST><DATE>20261101</DATE><RATE>420.00/bag</RATE></STANDARDPRICELIST.LIST>
 <STANDARDPRICELIST.LIST><DATE>20270101</DATE><RATE>999.00/bag</RATE></STANDARDPRICELIST.LIST>
 <MRPDETAILS.LIST><FROMDATE>20250401</FROMDATE><MRPRATEDETAILS.LIST><STATENAME>Any</STATENAME><MRPRATE>480.00/bag</MRPRATE></MRPRATEDETAILS.LIST></MRPDETAILS.LIST>
 <GSTDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><HSNCODE>1006</HSNCODE>
  <STATEWISEDETAILS.LIST><STATENAME>Any</STATENAME>
   <RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE> 2.50</GSTRATE></RATEDETAILS.LIST>
   <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE> 5</GSTRATE></RATEDETAILS.LIST>
  </STATEWISEDETAILS.LIST></GSTDETAILS.LIST>
</STOCKITEM>
<STOCKITEM NAME="Loose Sugar &amp; Co&#4;"><BASEUNITS>kg</BASEUNITS><CLOSINGBALANCE>-2.5 kg</CLOSINGBALANCE></STOCKITEM>
<STOCKITEM NAME=""><CLOSINGBALANCE>3</CLOSINGBALANCE></STOCKITEM>
</COLLECTION></DATA></BODY></ENVELOPE>`

func today() time.Time { return time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC) }

func TestReadsItemsWithTodaysPriceAliasAndGST(t *testing.T) {
	root, err := Parse([]byte(itemsXML))
	if err != nil {
		t.Fatal(err)
	}
	var items []Item
	for _, n := range root.Find("STOCKITEM") {
		if it, ok := readItem(n, today()); ok {
			items = append(items, it)
		}
	}
	if len(items) != 2 {
		t.Fatalf("want 2 items (the nameless one skipped), got %d", len(items))
	}
	rice := items[0]
	if rice.Code != "RICE5" || rice.Name != "Sona Masoori Rice 5kg" || rice.Unit != "bag" || rice.Stock != 1236 {
		t.Fatalf("rice: %+v", rice)
	}
	if rice.Price == nil || *rice.Price != 420 {
		t.Fatalf("price should be the one in effect today (420), not the future one: %v", rice.Price)
	}
	if rice.Group != "Grains" {
		t.Fatalf("group should be the stock group (PARENT): %q", rice.Group)
	}
	if rice.MRP == nil || *rice.MRP != 480 || rice.GST == nil || *rice.GST != 5 || rice.HSN != "1006" {
		t.Fatalf("mrp/gst/hsn: %+v", rice)
	}
	sugar := items[1]
	if sugar.Name != "Loose Sugar & Co" || sugar.Code != sugar.Name || sugar.Stock != -2.5 || sugar.Price != nil {
		t.Fatalf("sugar (no alias, no price, a forbidden character reference): %+v", sugar)
	}
}

func TestReadsUTF16Answers(t *testing.T) {
	units := utf16.Encode([]rune(`<ENVELOPE><COMPANY NAME="Sri Ganesh Traders"/></ENVELOPE>`))
	b := []byte{0xFF, 0xFE}
	for _, u := range units {
		b = append(b, byte(u), byte(u>>8))
	}
	root, err := Parse(b)
	if err != nil {
		t.Fatal(err)
	}
	if got := names(root, "COMPANY"); len(got) != 1 || got[0] != "Sri Ganesh Traders" {
		t.Fatalf("got %v", got)
	}
}

func TestNumbers(t *testing.T) {
	for in, want := range map[string]float64{" 36 bag": 36, "1,200.50/Nos": 1200.5, "-2 kg": -2, "₹ 420.00": 420, "0": 0} {
		if got, ok := Number(in); !ok || got != want {
			t.Errorf("%q: got %v %v, want %v", in, got, ok, want)
		}
	}
	if _, ok := Number("Not Applicable"); ok {
		t.Error("no number should be not ok")
	}
}

func TestSaleVoucherBalancesAndEscapes(t *testing.T) {
	s := Sale{
		VoucherType: "Sales", Number: "TNY-A12", Date: today(), Reference: "A12", PartyLedger: "Tany Online <Customers>", SalesLedger: "Sales Account", Godown: "Main Location",
		Narration: "Tany online order A12 · Asha & co",
		Lines:     []SaleLine{{StockItem: "Rice", Unit: "bag", Qty: 2, Rate: 420}, {StockItem: "Dal", Unit: "", Qty: 1.5, Rate: 155.33}},
	}
	x := s.XML()
	for _, want := range []string{
		`<VOUCHER VCHTYPE="Sales" ACTION="Create" OBJVIEW="Invoice Voucher View">`,
		`<DATE>20261210</DATE>`, `<VOUCHERNUMBER>TNY-A12</VOUCHERNUMBER>`,
		`<PARTYLEDGERNAME>Tany Online &lt;Customers&gt;</PARTYLEDGERNAME>`,
		`<RATE>420.00/bag</RATE><AMOUNT>840.00</AMOUNT><ACTUALQTY>2 bag</ACTUALQTY>`,
		`<ACTUALQTY>1.5</ACTUALQTY>`, `<AMOUNT>233.00</AMOUNT>`,
		`<GODOWNNAME>Main Location</GODOWNNAME>`,
		`<ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-1073.00</AMOUNT>`,
		`Asha &amp; co`, `A12 &#183; Asha`,
	} {
		if !strings.Contains(x, want) {
			t.Errorf("voucher is missing %s\n%s", want, x)
		}
	}
	if _, err := Parse([]byte(x)); err != nil {
		t.Fatalf("voucher is not well-formed XML: %v", err)
	}
}

func TestCancelUsesTallysDateFormat(t *testing.T) {
	x := cancelXML("Sales", "TNY-A12", "20261210", "Cancelled in Tany")
	if !strings.Contains(x, `DATE="10-Dec-2026" TAGNAME="Voucher Number" TAGVALUE="TNY-A12" VCHTYPE="Sales" ACTION="Cancel"`) {
		t.Fatal(x)
	}
}

// A small Tally stand-in: answers a GET like Tally's server, and imports with Tally's counts.
func fakeTally(t *testing.T, answer func(body string) string) *Client {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			_, _ = io.WriteString(w, "<RESPONSE>TallyPrime Server is Running</RESPONSE>")
			return
		}
		b, _ := io.ReadAll(r.Body)
		_, _ = io.WriteString(w, answer(string(b)))
	}))
	t.Cleanup(srv.Close)
	return New(srv.URL)
}

func TestClientProbeImportAndRefusal(t *testing.T) {
	c := fakeTally(t, func(body string) string {
		if strings.Contains(body, "Ledger &#39;Nope&#39;") || strings.Contains(body, "Nope") {
			return `<RESPONSE><CREATED>0</CREATED><ALTERED>0</ALTERED><ERRORS>1</ERRORS><LINEERROR>Ledger 'Nope' does not exist!</LINEERROR></RESPONSE>`
		}
		return `<RESPONSE><CREATED>1</CREATED><ALTERED>0</ALTERED><ERRORS>0</ERRORS></RESPONSE>`
	})
	ctx := context.Background()
	if sw, err := c.Probe(ctx); err != nil || sw != "TallyPrime" {
		t.Fatalf("probe: %q %v", sw, err)
	}
	sale := Sale{VoucherType: "Sales", Number: "TNY-1", Date: today(), PartyLedger: "Cash", SalesLedger: "Sales Account", Lines: []SaleLine{{StockItem: "Rice", Qty: 1, Rate: 1}}}
	if err := c.PostSale(ctx, "Demo", sale); err != nil {
		t.Fatal(err)
	}
	sale.PartyLedger = "Nope"
	err := c.PostSale(ctx, "Demo", sale)
	refused, ok := err.(*RefusedError)
	if !ok || refused.Reason != "Tally: Ledger 'Nope' does not exist!" {
		t.Fatalf("want Tally's reason, got %v", err)
	}
	if _, err := New("http://127.0.0.1:1").Probe(ctx); err != ErrNotRunning {
		t.Fatalf("closed Tally: %v", err)
	}
}

// Tally reads requests in its own code page whatever the charset says, so text past ASCII goes as character references.
func TestEscapesNonASCIIForTally(t *testing.T) {
	if got := esc("முருகன் · Store <1>"); got != "&#2990;&#3009;&#2992;&#3009;&#2965;&#2985;&#3021; &#183; Store &lt;1&gt;" {
		t.Fatal(got)
	}
	if got := esc("Plain & simple"); got != "Plain &amp; simple" {
		t.Fatal(got)
	}
	root, err := Parse([]byte("<A>" + esc("Asha · ஆஷா") + "</A>"))
	if err != nil || root.Str("A") != "Asha · ஆஷா" {
		t.Fatalf("does not read back: %+v %v", root, err)
	}
}

// With automatic numbering Tally keeps the bill under its own number: the lookup also asks by the order code in Reference,
// returns Tally's number, and prefers a standing bill to a cancelled one.
func TestFindVoucherByReference(t *testing.T) {
	var asked string
	c := fakeTally(t, func(body string) string {
		asked = body
		return `<ENVELOPE><BODY><DATA><COLLECTION>` +
			`<VOUCHER><VOUCHERNUMBER>3</VOUCHERNUMBER><REFERENCE>A9</REFERENCE><DATE>20261201</DATE><ISCANCELLED>Yes</ISCANCELLED></VOUCHER>` +
			`<VOUCHER><VOUCHERNUMBER>5</VOUCHERNUMBER><REFERENCE>A9</REFERENCE><DATE>20261202</DATE><ISCANCELLED>No</ISCANCELLED></VOUCHER>` +
			`<VOUCHER><VOUCHERNUMBER>6</VOUCHERNUMBER><REFERENCE>B1</REFERENCE><DATE>20261202</DATE><ISCANCELLED>No</ISCANCELLED></VOUCHER>` +
			`</COLLECTION></DATA></BODY></ENVELOPE>`
	})
	ref, err := c.FindVoucher(context.Background(), "Demo", "TNY-A9", "A9", today())
	if err != nil || ref == nil || ref.Number != "5" || ref.Date != "20261202" || ref.Cancelled {
		t.Fatalf("find: %+v %v", ref, err)
	}
	if !strings.Contains(asked, `$Reference = &#34;A9&#34;`) && !strings.Contains(asked, `$Reference = &quot;A9&quot;`) {
		t.Fatalf("did not ask by reference:\n%s", asked)
	}
}

func TestRefusalsSayWhatToCheck(t *testing.T) {
	err := refused(ImportResult{Message: "Voucher date is missing for: 'Sales' voucher TNY-A9."})
	if !strings.Contains(err.Error(), "Educational mode") {
		t.Fatal(err)
	}
	if err := refused(ImportResult{}); !strings.Contains(err.Error(), "Exceptions") || !strings.Contains(err.Error(), "Inventory values are affected") {
		t.Fatal(err)
	}
}

func TestBillWithGSTDeliveryTipAndDiscountBalances(t *testing.T) {
	s := Sale{VoucherType: "Sales", Number: "TNY-G1", Date: today(), PartyLedger: "Tany Online Customers", SalesLedger: "Sales Account",
		Lines: []SaleLine{{StockItem: "Rice", Unit: "bag", Qty: 2, Rate: 420}},
		Charges: []Charge{
			{Ledger: "Output CGST", Amount: 20.5}, {Ledger: "Output SGST", Amount: 20.5},
			{Ledger: "Delivery Charges", Amount: 30}, {Ledger: "Delivery Charges", Amount: 10},
			{Ledger: "Discount Allowed", Amount: 40, Debit: true},
		}}
	if s.Total() != 881 {
		t.Fatalf("840 + 41 GST + 30 delivery + 10 tip - 40 discount = 881, got %v", s.Total())
	}
	x := s.XML()
	for _, want := range []string{
		`<LEDGERNAME>Tany Online Customers</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-881.00</AMOUNT>`,
		`<LEDGERNAME>Output CGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>20.50</AMOUNT>`,
		`<LEDGERNAME>Delivery Charges</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>30.00</AMOUNT>`,
		`<LEDGERNAME>Discount Allowed</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-40.00</AMOUNT>`,
	} {
		if !strings.Contains(x, want) {
			t.Errorf("missing %s", want)
		}
	}
}

func TestReadsGodownSummary(t *testing.T) {
	root, err := Parse([]byte(`<ENVELOPE><DSPACCNAME><DSPDISPNAME>Groceries</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>36 bag</DSPCLQTY></DSPSTKCL></DSPSTKINFO>` +
		`<DSPACCNAME><DSPDISPNAME> Rice &amp; Dal </DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY> 1,250.5 kg</DSPCLQTY><DSPCLAMTA>-900</DSPCLAMTA></DSPSTKCL></DSPSTKINFO>` +
		`<DSPACCNAME><DSPDISPNAME>Empty</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY></DSPCLQTY></DSPSTKCL></DSPSTKINFO></ENVELOPE>`))
	if err != nil {
		t.Fatal(err)
	}
	got := readSummary(root)
	if len(got) != 3 || got["Groceries"] != 36 || got["Rice & Dal"] != 1250.5 || got["Empty"] != 0 {
		t.Fatalf("summary: %v", got)
	}
}

// TallyPrime 7 ignores GODOWNNAME and lists every godown: its name with no quantity, then its groups and items. A group that
// mixes units has no quantity either. (Rows as TallyPrime 7.2 sent them for the Sellers Hypermarket test company.)
func TestGodownSectionFromTallyPrime7(t *testing.T) {
	row := func(name, qty string) string {
		return `<DSPACCNAME><DSPDISPNAME>` + name + `</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>` + qty + `</DSPCLQTY><DSPCLRATE></DSPCLRATE><DSPCLAMTA></DSPCLAMTA></DSPSTKCL></DSPSTKINFO>`
	}
	root, err := Parse([]byte(`<ENVELOPE>` +
		row("Back Store", "") + row("Staples", "36 Pcs") + row("Aashirvaad Atta 5kg", "36 Pcs") +
		row("Fruits &amp; Vegetables", "") + row("Onion 1kg", "72 Kg") + row("Lemon 250g", "24 Pcs") +
		row("Shop Floor", "") + row("Staples", "24 Pcs") + row("Aashirvaad Atta 5kg", "24 Pcs") + row("Onion 1kg", "48 Kg") +
		`</ENVELOPE>`))
	if err != nil {
		t.Fatal(err)
	}
	all := []string{"Main Location", "Shop Floor", "Back Store"}
	rows := summaryRows(root)
	back := godownSection(rows, "Back Store", all)
	if back["Aashirvaad Atta 5kg"] != 36 || back["Onion 1kg"] != 72 || back["Lemon 250g"] != 24 || back["Shop Floor"] != 0 {
		t.Fatalf("back store: %v", back)
	}
	floor := godownSection(rows, "shop floor", all) // names compare without case, as Tally does
	if len(floor) != 3 || floor["Aashirvaad Atta 5kg"] != 24 || floor["Onion 1kg"] != 48 {
		t.Fatalf("shop floor: %v", floor)
	}
	if main := godownSection(rows, "Main Location", all); len(main) != 0 {
		t.Fatalf("a godown TallyPrime did not list holds nothing: %v", main)
	}
	// Older Tally answers only the godown asked for, with no godown rows: all of it is that godown.
	old := godownSection(rows[1:3], "Back Store", all)
	if len(old) != 2 || old["Aashirvaad Atta 5kg"] != 36 {
		t.Fatalf("older answer: %v", old)
	}
}

func TestGodownSummaryAsksForItems(t *testing.T) {
	var body string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		body = string(b)
		_, _ = io.WriteString(w, `<ENVELOPE></ENVELOPE>`)
	}))
	defer srv.Close()
	if _, err := New(srv.URL).GodownStock(context.Background(), "Co", "Shop Floor", []string{"Shop Floor"}, today()); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"<REPORTNAME>Godown Summary</REPORTNAME>", "<EXPLODEALLLEVELS>Yes</EXPLODEALLLEVELS>", "<GODOWNNAME>Shop Floor</GODOWNNAME>"} {
		if !strings.Contains(body, want) {
			t.Errorf("request lacks %s", want)
		}
	}
}
