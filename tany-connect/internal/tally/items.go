package tally

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Item is one Tally stock item, as Tany needs it.
type Item struct {
	// Name is the stock item's name in Tally: what a bill names.
	Name string
	// Code is what Tany matches it by: the item's first alias when it has one (shops often keep the counter code there),
	// otherwise its name.
	Code  string
	Unit  string
	Stock float64
	Price *float64
	MRP   *float64
	GST   *float64
	HSN   string
	// Group is the item's stock group ("Primary" when it has none): Tany puts a new product in the category of that name.
	Group string
}

var leadingNumber = regexp.MustCompile(`-?\s*[0-9][0-9,]*(?:\.[0-9]+)?`)

// Number reads the first number in a Tally value: " 36 bag", "1,200.50/Nos", "-2 kg", "₹ 420.00". ok is false when there is none.
func Number(s string) (float64, bool) {
	m := leadingNumber.FindString(s)
	if m == "" {
		return 0, false
	}
	v, err := strconv.ParseFloat(strings.NewReplacer(",", "", " ", "").Replace(m), 64)
	return v, err == nil
}

func ptr(v float64) *float64 { return &v }

// dated picks the entry in effect today: the latest whose date (YYYYMMDD in dateField) is not after today. Entries without
// a date count as in effect from the start.
func dated(list []*Node, dateField string, today time.Time) *Node {
	limit := today.Format("20060102")
	var best *Node
	bestDate := ""
	for _, n := range list {
		d := n.Str(dateField)
		if d > limit {
			continue
		}
		if best == nil || d >= bestDate {
			best, bestDate = n, d
		}
	}
	return best
}

func readItem(n *Node, today time.Time) (Item, bool) {
	name := strings.TrimSpace(n.Attr("NAME"))
	if name == "" {
		name = n.Str("NAME")
	}
	if name == "" {
		return Item{}, false
	}
	item := Item{Name: name, Code: name, Unit: n.Str("BASEUNITS"), Group: strings.TrimSpace(n.Str("PARENT"))}
	for _, list := range n.Find("NAME.LIST") {
		all := list.All("NAME")
		if len(all) > 1 {
			if alias := strings.TrimSpace(all[1].Text); alias != "" {
				item.Code = alias
			}
		}
		break
	}
	if v, ok := Number(n.Str("CLOSINGBALANCE")); ok {
		item.Stock = v
	}
	if p := dated(n.All("STANDARDPRICELIST.LIST"), "DATE", today); p != nil {
		if v, ok := Number(p.Str("RATE")); ok && v >= 0 {
			item.Price = ptr(v)
		}
	}
	if m := dated(n.All("MRPDETAILS.LIST"), "FROMDATE", today); m != nil {
		for _, r := range m.Find("MRPRATEDETAILS.LIST") {
			if v, ok := Number(r.Str("MRPRATE")); ok && v > 0 {
				item.MRP = ptr(v)
				break
			}
		}
	}
	if g := dated(n.All("GSTDETAILS.LIST"), "APPLICABLEFROM", today); g != nil {
		item.HSN = g.Str("HSNCODE")
		for _, r := range g.Find("RATEDETAILS.LIST") {
			head := strings.ToLower(r.Str("GSTRATEDUTYHEAD"))
			if head == "igst" || head == "integrated tax" {
				if v, ok := Number(r.Str("GSTRATE")); ok && v >= 0 && v <= 100 {
					item.GST = ptr(v)
				}
				break
			}
		}
	}
	// TallyPrime 3+ keeps HSN in its own dated list.
	if h := dated(n.All("HSNDETAILS.LIST"), "APPLICABLEFROM", today); h != nil && h.Str("HSNCODE") != "" {
		item.HSN = h.Str("HSNCODE")
	}
	return item, true
}
