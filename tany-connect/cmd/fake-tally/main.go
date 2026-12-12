// fake-tally pretends to be TallyPrime's XML server on localhost:9000, so Tany Connect can be tried on a Mac or a computer
// without Tally. DEVELOPMENT ONLY. It answers the requests Tany Connect makes, keeps stock in memory, takes sales bills off
// stock, and cancels them. Type at its prompt to act like the counter:
//
//	sell RICE5 2 · stock RICE5 40 · list · bills · quit
package main

import (
	"bufio"
	"flag"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"

	"tany.in/connect/internal/tally"
)

type item struct {
	Name, Alias, Unit string
	// Group is the stock group; empty means Tally's top group, Primary.
	Group             string
	Stock, Price, MRP float64
	// Back is how much of Stock is in the "Back Store" godown; the rest is in "Main Location".
	Back float64
	GST  float64
	HSN  string
}

type bill struct {
	Number, Date, Party string
	Reference           string
	Godown              string
	Total               float64
	Lines               map[string]float64
	Cancelled           bool
}

var (
	mu      sync.Mutex
	company = "Demo Traders (test)"
	items   = []*item{
		{Name: "Sona Masoori Rice 5kg", Alias: "RICE5", Group: "Grains", Unit: "bag", Stock: 36, Back: 30, Price: 420, MRP: 480, GST: 5, HSN: "1006"},
		{Name: "Toor Dal 1kg", Alias: "TD1", Group: "Grains", Unit: "pkt", Stock: 24, Price: 155, MRP: 170, GST: 5, HSN: "0713"},
		{Name: "Sugar 1kg", Unit: "pkt", Stock: 60, Back: 60, Price: 48, GST: 5, HSN: "1701"},
		{Name: "Sunflower Oil 1L", Alias: "OIL1", Unit: "btl", Stock: 18, Price: 165, MRP: 185, GST: 5, HSN: "1512"},
		{Name: "Tea Powder 250g", Alias: "TEA250", Unit: "pkt", Stock: 2, Price: 140, GST: 5, HSN: "0902"},
	}
	ledgers = map[string]string{
		"Cash": "Cash-in-Hand", "Sales Account": "Sales Accounts", "Online Sales": "Sales Accounts", "Tany Online Customers": "Sundry Debtors",
		"Output CGST": "Duties & Taxes", "Output SGST": "Duties & Taxes", "Output IGST": "Duties & Taxes",
		"Delivery Charges": "Indirect Incomes", "Discount Allowed": "Indirect Expenses",
	}
	godowns = []string{"Main Location", "Back Store"}
	bills   = map[string]*bill{}
)

func x(s string) string {
	var b strings.Builder
	_ = xmlEscape(&b, s)
	return b.String()
}

func xmlEscape(w io.Writer, s string) error {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;")
	_, err := io.WriteString(w, r.Replace(s))
	return err
}

var typeRe = regexp.MustCompile(`<TYPE>([A-Za-z]+)</TYPE>`)
var numberRe = regexp.MustCompile(`\$VoucherNumber = (?:&quot;|&#34;|")([^&"]*)(?:&quot;|&#34;|")`)
var referenceRe = regexp.MustCompile(`\$Reference = (?:&quot;|&#34;|")([^&"]*)(?:&quot;|&#34;|")`)

func collection(body string) string {
	var out strings.Builder
	out.WriteString("<ENVELOPE><BODY><DATA><COLLECTION>")
	types := typeRe.FindAllStringSubmatch(body, -1)
	kind := ""
	if len(types) > 1 {
		kind = types[1][1] // the first <TYPE> is the request's ("Collection")
	}
	switch kind {
	case "Company":
		fmt.Fprintf(&out, `<COMPANY NAME="%s"><NAME>%s</NAME></COMPANY>`, x(company), x(company))
	case "Ledger":
		for name, parent := range ledgers {
			fmt.Fprintf(&out, `<LEDGER NAME="%s"><PARENT>%s</PARENT></LEDGER>`, x(name), x(parent))
		}
	case "Godown":
		for _, g := range godowns {
			fmt.Fprintf(&out, `<GODOWN NAME="%s"></GODOWN>`, x(g))
		}
	case "VoucherType":
		out.WriteString(`<VOUCHERTYPE NAME="Sales"><PARENT>Sales</PARENT></VOUCHERTYPE><VOUCHERTYPE NAME="Purchase"><PARENT>Purchase</PARENT></VOUCHERTYPE>`)
	case "StockItem":
		for _, it := range items {
			fmt.Fprintf(&out, `<STOCKITEM NAME="%s"><LANGUAGENAME.LIST><NAME.LIST><NAME>%s</NAME>`, x(it.Name), x(it.Name))
			if it.Alias != "" {
				fmt.Fprintf(&out, `<NAME>%s</NAME>`, x(it.Alias))
			}
			fmt.Fprintf(&out, `</NAME.LIST></LANGUAGENAME.LIST><PARENT>%s</PARENT><BASEUNITS>%s</BASEUNITS><CLOSINGBALANCE> %g %s</CLOSINGBALANCE>`, x(groupOr(it.Group)), x(it.Unit), it.Stock, x(it.Unit))
			fmt.Fprintf(&out, `<STANDARDPRICELIST.LIST><DATE>20250401</DATE><RATE>%.2f/%s</RATE></STANDARDPRICELIST.LIST>`, it.Price, x(it.Unit))
			if it.MRP > 0 {
				fmt.Fprintf(&out, `<MRPDETAILS.LIST><FROMDATE>20250401</FROMDATE><MRPRATEDETAILS.LIST><MRPRATE>%.2f/%s</MRPRATE></MRPRATEDETAILS.LIST></MRPDETAILS.LIST>`, it.MRP, x(it.Unit))
			}
			fmt.Fprintf(&out, `<GSTDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><HSNCODE>%s</HSNCODE><STATEWISEDETAILS.LIST><RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD><GSTRATE>%g</GSTRATE></RATEDETAILS.LIST></STATEWISEDETAILS.LIST></GSTDETAILS.LIST></STOCKITEM>`, x(it.HSN), it.GST)
		}
	case "Voucher":
		number, reference := "", ""
		if m := numberRe.FindStringSubmatch(body); m != nil {
			number = m[1]
		}
		if m := referenceRe.FindStringSubmatch(body); m != nil {
			reference = m[1]
		}
		for _, b := range bills {
			if (number == "" || b.Number != number) && (reference == "" || b.Reference != reference) {
				continue
			}
			cancelled := "No"
			if b.Cancelled {
				cancelled = "Yes"
			}
			fmt.Fprintf(&out, `<VOUCHER><VOUCHERNUMBER>%s</VOUCHERNUMBER><REFERENCE>%s</REFERENCE><DATE>%s</DATE><ISCANCELLED>%s</ISCANCELLED></VOUCHER>`, x(b.Number), x(b.Reference), b.Date, cancelled)
		}
	}
	out.WriteString("</COLLECTION></DATA></BODY></ENVELOPE>")
	return out.String()
}

var godownRe = regexp.MustCompile(`<GODOWNNAME>([^<]*)</GODOWNNAME>`)

// godownSummary answers the Godown Summary report opened out to items, as TallyPrime 7 does when asked with
// EXPLODEALLLEVELS: it ignores the godown asked for and lists every godown with stock, each name (no quantity) followed by a
// stock group row and each item with stock in that godown. Without EXPLODEALLLEVELS it answers as older Tally: only the
// godown asked for, and an unknown godown gives an empty report.
func godownSummary(body string) string {
	var out strings.Builder
	out.WriteString("<ENVELOPE>")
	if strings.Contains(body, "<EXPLODEALLLEVELS>Yes</EXPLODEALLLEVELS>") {
		for _, g := range godowns {
			if section := godownRows(g); section != "" {
				fmt.Fprintf(&out, `<DSPACCNAME><DSPDISPNAME>%s</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY></DSPCLQTY></DSPSTKCL></DSPSTKINFO>`, x(g))
				out.WriteString(section)
			}
		}
	} else if m := godownRe.FindStringSubmatch(body); m != nil && contains(godowns, html.UnescapeString(m[1])) {
		out.WriteString(godownRows(html.UnescapeString(m[1])))
	}
	out.WriteString("</ENVELOPE>")
	return out.String()
}

// godownRows is one godown's group row and item rows; empty when the godown holds nothing.
func godownRows(g string) string {
	total := 0.0
	rows := ""
	for _, it := range items {
		q := it.Stock - it.Back
		if g == "Back Store" {
			q = it.Back
		}
		if q == 0 {
			continue
		}
		total += q
		rows += fmt.Sprintf(`<DSPACCNAME><DSPDISPNAME>%s</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>%g %s</DSPCLQTY><DSPCLRATE></DSPCLRATE><DSPCLAMTA></DSPCLAMTA></DSPSTKCL></DSPSTKINFO>`, x(it.Name), q, x(it.Unit))
	}
	if rows == "" {
		return ""
	}
	return fmt.Sprintf(`<DSPACCNAME><DSPDISPNAME>Groceries</DSPDISPNAME></DSPACCNAME><DSPSTKINFO><DSPSTKCL><DSPCLQTY>%g</DSPCLQTY></DSPSTKCL></DSPSTKINFO>`, total) + rows
}

func contains(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}

func findItem(name string) *item {
	for _, it := range items {
		if it.Name == name {
			return it
		}
	}
	return nil
}

func importData(body string) string {
	root, err := tally.Parse([]byte(body))
	if err != nil {
		return result(0, 0, "Could not read the XML: "+err.Error())
	}
	for _, v := range root.Find("VOUCHER") {
		switch v.Attr("ACTION") {
		case "Create":
			// Like Tally's automatic numbering (its default for Sales): the number asked for is replaced by the next one.
			number := strconv.Itoa(len(bills) + 1)
			party := v.Str("PARTYLEDGERNAME")
			if _, ok := ledgers[party]; !ok {
				return result(0, 0, fmt.Sprintf("Ledger '%s' does not exist!", party))
			}
			b := &bill{Number: number, Reference: v.Str("REFERENCE"), Date: v.Str("DATE"), Party: party, Lines: map[string]float64{}}
			for _, e := range v.All("ALLINVENTORYENTRIES.LIST") {
				it := findItem(e.Str("STOCKITEMNAME"))
				if it == nil {
					return result(0, 0, fmt.Sprintf("Stock Item '%s' does not exist!", e.Str("STOCKITEMNAME")))
				}
				for _, a := range e.All("ACCOUNTINGALLOCATIONS.LIST") {
					if _, ok := ledgers[a.Str("LEDGERNAME")]; !ok {
						return result(0, 0, fmt.Sprintf("Ledger '%s' does not exist!", a.Str("LEDGERNAME")))
					}
				}
				for _, ba := range e.All("BATCHALLOCATIONS.LIST") {
					if g := ba.Str("GODOWNNAME"); g != "" {
						if !contains(godowns, g) {
							return result(0, 0, fmt.Sprintf("Godown '%s' does not exist!", g))
						}
						b.Godown = g
					}
				}
				q, _ := tally.Number(e.Str("ACTUALQTY"))
				amount, _ := tally.Number(e.Str("AMOUNT"))
				b.Lines[it.Name] += q
				b.Total += amount
			}
			// Like Tally: every ledger must exist, and debits must equal credits.
			balance := b.Total
			for _, e := range v.All("LEDGERENTRIES.LIST") {
				if _, ok := ledgers[e.Str("LEDGERNAME")]; !ok {
					return result(0, 0, fmt.Sprintf("Ledger '%s' does not exist!", e.Str("LEDGERNAME")))
				}
				amount, _ := tally.Number(e.Str("AMOUNT"))
				balance += amount
			}
			if balance > 0.005 || balance < -0.005 {
				return result(0, 0, fmt.Sprintf("Voucher totals do not match! Dr: %.2f Cr: %.2f", b.Total-balance, b.Total))
			}
			for name, q := range b.Lines {
				it := findItem(name)
				it.Stock -= q
				if b.Godown == "Back Store" {
					it.Back -= q
				}
			}
			bills[number] = b
			log.Printf("bill %s (asked for %s) booked: ₹%.2f to %s", number, v.Str("VOUCHERNUMBER"), b.Total, party)
			return result(1, 0, "")
		case "Cancel":
			b := bills[v.Attr("TAGVALUE")]
			if b == nil {
				return result(0, 0, "Voucher does not exist!")
			}
			if !b.Cancelled {
				b.Cancelled = true
				for name, q := range b.Lines {
					it := findItem(name)
					it.Stock += q
					if b.Godown == "Back Store" {
						it.Back += q
					}
				}
			}
			log.Printf("bill %s cancelled", b.Number)
			return `<RESPONSE><CREATED>0</CREATED><ALTERED>0</ALTERED><CANCELLED>1</CANCELLED><ERRORS>0</ERRORS></RESPONSE>`
		}
	}
	return result(0, 0, "Nothing to import")
}

func result(created, altered int, lineError string) string {
	errs := 0
	if lineError != "" {
		errs = 1
		lineError = "<LINEERROR>" + x(lineError) + "</LINEERROR>"
	}
	return fmt.Sprintf(`<RESPONSE><CREATED>%d</CREATED><ALTERED>%d</ALTERED><ERRORS>%d</ERRORS>%s</RESPONSE>`, created, altered, errs, lineError)
}

func handle(w http.ResponseWriter, r *http.Request) {
	mu.Lock()
	defer mu.Unlock()
	if r.Method == http.MethodGet {
		_, _ = io.WriteString(w, "<RESPONSE>TallyPrime Server is Running</RESPONSE>")
		return
	}
	raw, _ := io.ReadAll(io.LimitReader(r.Body, 10<<20))
	body := string(raw)
	w.Header().Set("Content-Type", "text/xml; charset=utf-8")
	if strings.Contains(body, "<TALLYREQUEST>Import Data</TALLYREQUEST>") {
		_, _ = io.WriteString(w, importData(body))
		return
	}
	if strings.Contains(body, "<REPORTNAME>Godown Summary</REPORTNAME>") {
		_, _ = io.WriteString(w, godownSummary(body))
		return
	}
	_, _ = io.WriteString(w, collection(body))
}

func main() {
	addr := flag.String("addr", "127.0.0.1:9000", "where to listen (Tally's own port is 9000)")
	flag.Parse()
	http.HandleFunc("/", handle)
	go func() { log.Fatal(http.ListenAndServe(*addr, nil)) }()
	fmt.Printf("Pretend Tally on http://%s, company %q. Type: sell CODE QTY · stock CODE QTY · list · bills · quit\n", *addr, company)

	in := bufio.NewScanner(os.Stdin)
	for in.Scan() {
		f := strings.Fields(in.Text())
		mu.Lock()
		switch {
		case len(f) == 0:
		case f[0] == "quit":
			os.Exit(0)
		case f[0] == "list":
			for _, it := range items {
				fmt.Printf("  %-8s %6g %-4s (main %g, back %g) ₹%-6g %s\n", it.Alias, it.Stock, it.Unit, it.Stock-it.Back, it.Back, it.Price, it.Name)
			}
		case f[0] == "bills":
			var nums []string
			for n := range bills {
				nums = append(nums, n)
			}
			sort.Strings(nums)
			for _, n := range nums {
				b := bills[n]
				fmt.Printf("  %s %s ₹%.2f %s cancelled=%v\n", b.Number, b.Date, b.Total, b.Party, b.Cancelled)
			}
		case (f[0] == "sell" || f[0] == "stock") && len(f) == 3:
			var q float64
			_, _ = fmt.Sscan(f[2], &q)
			found := false
			for _, it := range items {
				if strings.EqualFold(it.Alias, f[1]) || strings.EqualFold(it.Name, f[1]) {
					if f[0] == "sell" {
						it.Stock -= q
					} else {
						it.Stock = q
					}
					fmt.Printf("  %s now %g\n", it.Name, it.Stock)
					found = true
				}
			}
			if !found {
				fmt.Println("  no such item; type list")
			}
		default:
			fmt.Println("  sell CODE QTY · stock CODE QTY · list · bills · quit")
		}
		mu.Unlock()
	}
	select {}
}

func groupOr(g string) string {
	if g == "" {
		return "Primary"
	}
	return g
}
