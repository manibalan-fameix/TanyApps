// Package tally talks to TallyPrime (and Tally.ERP 9) on the shop computer through Tally's own XML server, which listens on
// localhost:9000 when "Enable ODBC / HTTP server" is on. Nothing here is reachable from outside the computer.
package tally

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

// ErrNotRunning means Tally is closed, or its connectivity (port 9000) is turned off.
var ErrNotRunning = errors.New("tally is not running")

// Client is Tally's XML server on this computer.
type Client struct {
	URL  string
	HTTP *http.Client
	// Trace, when set, is given every request and Tally's raw answer (for --check-tally).
	Trace func(request string, answer []byte)
}

func New(url string) *Client {
	return &Client{URL: strings.TrimRight(url, "/"), HTTP: &http.Client{Timeout: 60 * time.Second}}
}

// Probe says whether Tally answers, and which Tally it is ("TallyPrime" or "Tally.ERP 9").
func (c *Client) Probe(ctx context.Context) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, c.URL, nil)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", ErrNotRunning
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
	text := string(toUTF8(body))
	switch {
	case strings.Contains(text, "TallyPrime"):
		return "TallyPrime", nil
	case strings.Contains(text, "Tally"):
		return "Tally.ERP 9", nil
	}
	return "", ErrNotRunning
}

func (c *Client) post(ctx context.Context, envelope string) (*Node, error) {
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, c.URL, strings.NewReader(envelope))
	req.Header.Set("Content-Type", "text/xml; charset=utf-8")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, ErrNotRunning
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 200<<20))
	if err != nil {
		return nil, err
	}
	if c.Trace != nil {
		c.Trace(envelope, body)
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("tally answered %d", res.StatusCode)
	}
	root, err := Parse(body)
	if err != nil {
		return nil, fmt.Errorf("could not read Tally's answer: %w", err)
	}
	// Tally reports a bad request inside a 200: <RESPONSE>Unknown Request…</RESPONSE> or <LINEERROR>.
	if line := root.Find("LINEERROR"); len(line) > 0 && len(root.Find("COLLECTION")) == 0 && len(root.Find("CREATED")) == 0 {
		return nil, fmt.Errorf("tally: %s", strings.TrimSpace(line[0].Text))
	}
	return root, nil
}

// collection exports one TDL collection of the company. fetch lists the fields wanted; filter is an optional formula.
func collection(company, typ, fetch, filter string, extraVars string) string {
	var b bytes.Buffer
	b.WriteString(`<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>TanyList</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>`)
	if company != "" {
		b.WriteString(`<SVCURRENTCOMPANY>` + esc(company) + `</SVCURRENTCOMPANY>`)
	}
	b.WriteString(extraVars)
	b.WriteString(`</STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="TanyList" ISMODIFY="No"><TYPE>` + typ + `</TYPE><FETCH>` + fetch + `</FETCH>`)
	if filter != "" {
		b.WriteString(`<FILTER>TanyFilter</FILTER>`)
	}
	b.WriteString(`</COLLECTION>`)
	if filter != "" {
		b.WriteString(`<SYSTEM TYPE="Formulae" NAME="TanyFilter">` + esc(filter) + `</SYSTEM>`)
	}
	b.WriteString(`</TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`)
	return b.String()
}

// names reads NAME of every element of this type in a collection answer.
func names(root *Node, element string) []string {
	var out []string
	seen := map[string]bool{}
	for _, n := range root.Find(element) {
		name := strings.TrimSpace(n.Attr("NAME"))
		if name == "" {
			name = n.Str("NAME")
		}
		if name != "" && !seen[name] {
			seen[name] = true
			out = append(out, name)
		}
	}
	return out
}

// Companies are the companies open in Tally now.
func (c *Client) Companies(ctx context.Context) ([]string, error) {
	root, err := c.post(ctx, collection("", "Company", "Name", "", ""))
	if err != nil {
		return nil, err
	}
	return names(root, "COMPANY"), nil
}

// Masters are the names the owner picks from in Tany: ledgers (sales and customer ledgers first), godowns, and sales
// voucher types.
type Masters struct {
	Ledgers      []string
	Godowns      []string
	VoucherTypes []string
}

// ledgerRank puts the ledgers an owner is likely to pick first, so a shop with thousands of customer ledgers still sees them.
func ledgerRank(parent string) int {
	switch strings.ToLower(parent) {
	case "sales accounts":
		return 0
	case "cash-in-hand", "bank accounts":
		return 1
	case "sundry debtors":
		return 2
	}
	return 3
}

func (c *Client) Masters(ctx context.Context, company string) (Masters, error) {
	var m Masters
	root, err := c.post(ctx, collection(company, "Ledger", "Name, Parent", "", ""))
	if err != nil {
		return m, err
	}
	type led struct {
		name string
		rank int
	}
	var ledgers []led
	for _, n := range root.Find("LEDGER") {
		name := strings.TrimSpace(n.Attr("NAME"))
		if name == "" {
			name = n.Str("NAME")
		}
		if name != "" {
			ledgers = append(ledgers, led{name, ledgerRank(n.Str("PARENT"))})
		}
	}
	sort.SliceStable(ledgers, func(i, j int) bool {
		if ledgers[i].rank != ledgers[j].rank {
			return ledgers[i].rank < ledgers[j].rank
		}
		return strings.ToLower(ledgers[i].name) < strings.ToLower(ledgers[j].name)
	})
	for _, l := range ledgers {
		m.Ledgers = append(m.Ledgers, l.name)
	}

	if root, err = c.post(ctx, collection(company, "Godown", "Name", "", "")); err != nil {
		return m, err
	}
	m.Godowns = names(root, "GODOWN")

	if root, err = c.post(ctx, collection(company, "VoucherType", "Name, Parent", "", "")); err != nil {
		return m, err
	}
	for _, n := range root.Find("VOUCHERTYPE") {
		name := strings.TrimSpace(n.Attr("NAME"))
		if name == "" {
			name = n.Str("NAME")
		}
		if strings.EqualFold(name, "Sales") || strings.EqualFold(n.Str("PARENT"), "Sales") {
			m.VoucherTypes = append(m.VoucherTypes, name)
		}
	}
	return m, nil
}

// Items reads every stock item with its closing stock, selling price, MRP and GST.
func (c *Client) Items(ctx context.Context, company string, today time.Time) ([]Item, error) {
	root, err := c.post(ctx, collection(company, "StockItem", "Name, Parent, BaseUnits, ClosingBalance, LanguageName, StandardPriceList, MRPDetails, GSTDetails, HSNDetails", "", ""))
	if err != nil {
		return nil, err
	}
	var out []Item
	for _, n := range root.Find("STOCKITEM") {
		if item, ok := readItem(n, today); ok {
			out = append(out, item)
		}
	}
	return out, nil
}

// GodownStock is the closing stock of every item in one godown, by item name, from Tally's Godown Summary report opened out
// to items. Stock groups appear in the report too; callers look items up by name, so group rows are never used. An empty
// answer means the read did not work (a godown with no stock at all still lists its items with zero), and callers fall back
// to each item's total.
//
// all is every godown Tally has. TallyPrime 7 ignores the godown asked for and lists every godown, each name followed by its
// groups and items; the godown names in all mark where each godown's rows start. Without any of them in the answer, the
// whole answer is the godown asked for, as older Tally sends it.
func (c *Client) GodownStock(ctx context.Context, company, godown string, all []string, today time.Time) (map[string]float64, error) {
	vars := `<SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT><EXPLODEFLAG>Yes</EXPLODEFLAG><EXPLODEALLLEVELS>Yes</EXPLODEALLLEVELS><GODOWNNAME>` + esc(godown) + `</GODOWNNAME><SVTODATE>` + today.Format("20060102") + `</SVTODATE>`
	if company != "" {
		vars += `<SVCURRENTCOMPANY>` + esc(company) + `</SVCURRENTCOMPANY>`
	}
	root, err := c.post(ctx, `<ENVELOPE><HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER><BODY><EXPORTDATA><REQUESTDESC><REPORTNAME>Godown Summary</REPORTNAME><STATICVARIABLES>`+vars+`</STATICVARIABLES></REQUESTDESC></EXPORTDATA></BODY></ENVELOPE>`)
	if err != nil {
		return nil, err
	}
	return godownSection(summaryRows(root), godown, all), nil
}

// summaryRow is one line of a stock report: a godown, group or item name and its closing quantity.
type summaryRow struct {
	name string
	qty  float64
}

// summaryRows reads a stock report in order: each row is a DSPDISPNAME (godown, item or group name) followed by its
// DSPCLQTY (closing quantity, blank when nil or when a group mixes units).
func summaryRows(root *Node) []summaryRow {
	var out []summaryRow
	current, named := "", false
	var walk func(*Node)
	walk = func(n *Node) {
		for _, c := range n.Children {
			switch c.Name {
			case "DSPDISPNAME":
				current, named = strings.TrimSpace(c.Text), true
			case "DSPCLQTY":
				if named && current != "" {
					v, _ := Number(c.Text)
					out = append(out, summaryRow{current, v})
				}
				named = false
			default:
				walk(c)
			}
		}
	}
	walk(root)
	return out
}

// readSummary is a stock report as name → closing quantity.
func readSummary(root *Node) map[string]float64 {
	return rowsMap(summaryRows(root))
}

func rowsMap(rows []summaryRow) map[string]float64 {
	out := map[string]float64{}
	for _, r := range rows {
		out[r.name] = r.qty
	}
	return out
}

// godownSection picks one godown's rows from a Godown Summary. When the answer lists godowns (a row named like one of all),
// the godown's rows run from its name to the next godown's; a godown not listed has nothing in it. Otherwise the answer is
// already just that godown.
func godownSection(rows []summaryRow, godown string, all []string) map[string]float64 {
	isGodown := map[string]bool{}
	for _, g := range all {
		isGodown[strings.ToLower(strings.TrimSpace(g))] = true
	}
	listed := false
	for _, r := range rows {
		if isGodown[strings.ToLower(r.name)] {
			listed = true
			break
		}
	}
	if !listed {
		return rowsMap(rows)
	}
	out := map[string]float64{}
	in := false
	want := strings.ToLower(strings.TrimSpace(godown))
	for _, r := range rows {
		if key := strings.ToLower(r.name); isGodown[key] {
			in = key == want
			continue
		}
		if in {
			out[r.name] = r.qty
		}
	}
	return out
}

// VoucherRef is a voucher already in Tally.
type VoucherRef struct {
	Number    string // the number Tally keeps it under
	Date      string // YYYYMMDD
	Cancelled bool
}

// FindVoucher looks for an online order's bill around a date, so an order is never booked twice even if Tany Connect was
// stopped between booking and telling Tany. It matches the bill number Tany Connect asked for, or the order code in the
// bill's Reference: with automatic numbering (Tally's default for Sales) Tally gives the bill its own number instead. The
// answer carries the number Tally keeps. A bill still standing wins over a cancelled one.
func (c *Client) FindVoucher(ctx context.Context, company, number, reference string, around time.Time) (*VoucherRef, error) {
	vars := `<SVFROMDATE>` + around.AddDate(0, 0, -45).Format("20060102") + `</SVFROMDATE><SVTODATE>` + around.AddDate(0, 0, 45).Format("20060102") + `</SVTODATE>`
	filter := `$VoucherNumber = "` + strings.ReplaceAll(number, `"`, ``) + `"`
	if reference != "" {
		filter += ` OR $Reference = "` + strings.ReplaceAll(reference, `"`, ``) + `"`
	}
	root, err := c.post(ctx, collection(company, "Voucher", "VoucherNumber, Reference, Date, IsCancelled, VoucherTypeName", filter, vars))
	if err != nil {
		return nil, err
	}
	var best *VoucherRef
	for _, v := range root.Find("VOUCHER") {
		n := v.Str("VOUCHERNUMBER")
		if !strings.EqualFold(n, number) && (reference == "" || v.Str("REFERENCE") != reference) {
			continue
		}
		ref := &VoucherRef{Number: n, Date: v.Str("DATE"), Cancelled: strings.EqualFold(v.Str("ISCANCELLED"), "Yes")}
		if best == nil || (best.Cancelled && !ref.Cancelled) {
			best = ref
		}
	}
	return best, nil
}

// ImportResult is Tally's count of what an import did.
type ImportResult struct {
	Created, Altered, Cancelled, Errors int
	Message                             string
}

func readImport(root *Node) ImportResult {
	num := func(name string) int {
		for _, n := range root.Find(name) {
			v, _ := strconv.Atoi(strings.TrimSpace(n.Text))
			return v
		}
		return 0
	}
	r := ImportResult{Created: num("CREATED"), Altered: num("ALTERED"), Cancelled: num("CANCELLED"), Errors: num("ERRORS") + num("EXCEPTIONS")}
	for _, n := range root.Find("LINEERROR") {
		if t := strings.TrimSpace(n.Text); t != "" {
			r.Message = t
			break
		}
	}
	return r
}

// PostSale books an online order as a sales voucher. Returns Tally's own reason when it refuses.
func (c *Client) PostSale(ctx context.Context, company string, sale Sale) error {
	root, err := c.post(ctx, importVoucher(company, sale.XML()))
	if err != nil {
		return err
	}
	r := readImport(root)
	if r.Errors > 0 || r.Created+r.Altered == 0 {
		return refused(r)
	}
	return nil
}

// CancelSale cancels a voucher Tany Connect booked, keeping it in Tally's books as cancelled (as a person would).
func (c *Client) CancelSale(ctx context.Context, company, voucherType, number, date, narration string) error {
	root, err := c.post(ctx, importVoucher(company, cancelXML(voucherType, number, date, narration)))
	if err != nil {
		return err
	}
	r := readImport(root)
	if r.Errors > 0 || r.Created+r.Altered+r.Cancelled == 0 {
		return refused(r)
	}
	return nil
}

// RefusedError is Tally declining a voucher, with its reason, shown to the owner in Tany.
type RefusedError struct{ Reason string }

func (e *RefusedError) Error() string { return e.Reason }

func refused(r ImportResult) error {
	if r.Message != "" {
		reason := "Tally: " + r.Message
		if strings.Contains(strings.ToLower(r.Message), "voucher date is missing") {
			// TallyPrime's Educational mode says this for any date but the 1st, 2nd and last of a month.
			reason += " If TallyPrime is in Educational mode, it only takes bills dated the 1st, 2nd or last day of a month."
		}
		return &RefusedError{Reason: reason}
	}
	return &RefusedError{Reason: "Tally did not accept the bill. TallyPrime says why under Import (Alt+O) → Exceptions. Check that the sales ledger has \"Inventory values are affected\" set to Yes, and the ledgers and items chosen in Tany."}
}

func importVoucher(company, voucher string) string {
	vars := ""
	if company != "" {
		vars = `<STATICVARIABLES><SVCURRENTCOMPANY>` + esc(company) + `</SVCURRENTCOMPANY></STATICVARIABLES>`
	}
	return `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME>` + vars +
		`</REQUESTDESC><REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">` + voucher + `</TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`
}
