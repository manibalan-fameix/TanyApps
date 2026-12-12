package tally

import (
	"fmt"
	"math"
	"strings"
	"time"
)

// SaleLine is one item on an online order, already matched to a Tally stock item.
type SaleLine struct {
	StockItem string // the stock item's name in Tally
	Unit      string
	Qty       float64
	Rate      float64 // per unit, in rupees
}

// Sale is an online order as a Tally sales voucher.
type Sale struct {
	VoucherType string
	Number      string
	Date        time.Time
	Reference   string // Tany's order code
	PartyLedger string
	SalesLedger string
	Godown      string // empty: Tally's main location
	Narration   string
	Lines       []SaleLine
	// Charges are the bill's other ledger lines: GST, delivery and tips (credited), discounts (debited).
	Charges []Charge
}

// Charge is one ledger line on the bill besides the items.
type Charge struct {
	Ledger string
	Amount float64
	// Debit is true for a discount: it lowers what the customer owes.
	Debit bool
}

func money(v float64) string { return fmt.Sprintf("%.2f", math.Round(v*100)/100) }

func qty(v float64, unit string) string {
	s := strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.3f", v), "0"), ".")
	if unit == "" {
		return s
	}
	return s + " " + unit
}

// Total is what the party ledger is debited: the items, plus the credited charges, less the debited ones.
func (s Sale) Total() float64 {
	t := 0.0
	for _, l := range s.Lines {
		t += math.Round(l.Qty*l.Rate*100) / 100
	}
	for _, c := range s.Charges {
		if c.Debit {
			t -= math.Round(c.Amount*100) / 100
		} else {
			t += math.Round(c.Amount*100) / 100
		}
	}
	return math.Round(t*100) / 100
}

// XML is the voucher in Tally's import format: party ledger debited (ISDEEMEDPOSITIVE Yes, negative amount), each item
// going out of the godown and credited to the sales ledger. Tally takes the stock out when it saves it.
func (s Sale) XML() string {
	var b strings.Builder
	vt := esc(s.VoucherType)
	date := s.Date.Format("20060102")
	fmt.Fprintf(&b, `<VOUCHER VCHTYPE="%s" ACTION="Create" OBJVIEW="Invoice Voucher View">`, vt)
	fmt.Fprintf(&b, `<DATE>%s</DATE><EFFECTIVEDATE>%s</EFFECTIVEDATE><VOUCHERTYPENAME>%s</VOUCHERTYPENAME><VOUCHERNUMBER>%s</VOUCHERNUMBER>`, date, date, vt, esc(s.Number))
	fmt.Fprintf(&b, `<REFERENCE>%s</REFERENCE><PARTYLEDGERNAME>%s</PARTYLEDGERNAME><PARTYNAME>%s</PARTYNAME>`, esc(s.Reference), esc(s.PartyLedger), esc(s.PartyLedger))
	b.WriteString(`<PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW><ISINVOICE>Yes</ISINVOICE>`)
	fmt.Fprintf(&b, `<NARRATION>%s</NARRATION>`, esc(s.Narration))
	for _, l := range s.Lines {
		amount := money(l.Qty * l.Rate)
		q := esc(qty(l.Qty, l.Unit))
		rate := money(l.Rate)
		if l.Unit != "" {
			rate += "/" + esc(l.Unit)
		}
		b.WriteString(`<ALLINVENTORYENTRIES.LIST>`)
		fmt.Fprintf(&b, `<STOCKITEMNAME>%s</STOCKITEMNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><RATE>%s</RATE><AMOUNT>%s</AMOUNT><ACTUALQTY>%s</ACTUALQTY><BILLEDQTY>%s</BILLEDQTY>`, esc(l.StockItem), rate, amount, q, q)
		if s.Godown != "" {
			fmt.Fprintf(&b, `<BATCHALLOCATIONS.LIST><GODOWNNAME>%s</GODOWNNAME><BATCHNAME>Primary Batch</BATCHNAME><AMOUNT>%s</AMOUNT><ACTUALQTY>%s</ACTUALQTY><BILLEDQTY>%s</BILLEDQTY></BATCHALLOCATIONS.LIST>`, esc(s.Godown), amount, q, q)
		}
		fmt.Fprintf(&b, `<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>%s</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>%s</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>`, esc(s.SalesLedger), amount)
		b.WriteString(`</ALLINVENTORYENTRIES.LIST>`)
	}
	fmt.Fprintf(&b, `<LEDGERENTRIES.LIST><LEDGERNAME>%s</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-%s</AMOUNT></LEDGERENTRIES.LIST>`, esc(s.PartyLedger), money(s.Total()))
	// Tally's signs: a debit is "deemed positive" with a negative amount; a credit the other way round.
	for _, c := range s.Charges {
		if c.Debit {
			fmt.Fprintf(&b, `<LEDGERENTRIES.LIST><LEDGERNAME>%s</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-%s</AMOUNT></LEDGERENTRIES.LIST>`, esc(c.Ledger), money(c.Amount))
		} else {
			fmt.Fprintf(&b, `<LEDGERENTRIES.LIST><LEDGERNAME>%s</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>%s</AMOUNT></LEDGERENTRIES.LIST>`, esc(c.Ledger), money(c.Amount))
		}
	}
	b.WriteString(`</VOUCHER>`)
	return b.String()
}

// cancelXML cancels a voucher by its number and date (YYYYMMDD). Tally keeps it, marked cancelled.
func cancelXML(voucherType, number, date, narration string) string {
	d := date
	if t, err := time.Parse("20060102", date); err == nil {
		d = t.Format("2-Jan-2006")
	}
	return fmt.Sprintf(`<VOUCHER DATE="%s" TAGNAME="Voucher Number" TAGVALUE="%s" VCHTYPE="%s" ACTION="Cancel"><NARRATION>%s</NARRATION></VOUCHER>`, esc(d), esc(number), esc(voucherType), esc(narration))
}
