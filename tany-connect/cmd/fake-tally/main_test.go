package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"tany.in/connect/internal/tally"
)

// The real Tally client against the pretend Tally: every request Tany Connect makes gets an answer it understands.
func TestClientAgainstPretendTally(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(handle))
	defer srv.Close()
	c := tally.New(srv.URL)
	ctx := context.Background()
	today := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)

	companies, err := c.Companies(ctx)
	if err != nil || len(companies) != 1 || companies[0] != company {
		t.Fatalf("companies: %v %v", companies, err)
	}
	m, err := c.Masters(ctx, company)
	if err != nil || len(m.Ledgers) != 9 || m.Ledgers[0] != "Online Sales" || len(m.Godowns) != 2 || len(m.VoucherTypes) != 1 {
		t.Fatalf("masters: %+v %v", m, err)
	}
	list, err := c.Items(ctx, company, today)
	if err != nil || len(list) != 5 || list[0].Code != "RICE5" || list[0].Stock != 36 || *list[0].Price != 420 || list[2].Code != "Sugar 1kg" {
		t.Fatalf("items: %+v %v", list, err)
	}

	// Godown-wise stock: Rice is 6 in Main Location and 30 in Back Store; Sugar is all in Back Store.
	main, err := c.GodownStock(ctx, company, "Main Location", m.Godowns, today)
	if err != nil || main["Sona Masoori Rice 5kg"] != 6 || main["Toor Dal 1kg"] != 24 || main["Sugar 1kg"] != 0 {
		t.Fatalf("main godown: %v %v", main, err)
	}
	back, err := c.GodownStock(ctx, company, "Back Store", m.Godowns, today)
	if err != nil || back["Sona Masoori Rice 5kg"] != 30 || back["Sugar 1kg"] != 60 {
		t.Fatalf("back godown: %v %v", back, err)
	}
	if none, err := c.GodownStock(ctx, company, "Nowhere", m.Godowns, today); err != nil || len(none) != 0 {
		t.Fatalf("unknown godown: %v %v", none, err)
	}
	fromBack := tally.Sale{VoucherType: "Sales", Number: "TNY-G1", Date: today, Reference: "G1", PartyLedger: "Tany Online Customers", SalesLedger: "Sales Account", Godown: "Back Store",
		Lines: []tally.SaleLine{{StockItem: "Sugar 1kg", Unit: "pkt", Qty: 3, Rate: 48}}}
	if err := c.PostSale(ctx, company, fromBack); err != nil {
		t.Fatal(err)
	}
	if back, _ = c.GodownStock(ctx, company, "Back Store", m.Godowns, today); back["Sugar 1kg"] != 57 {
		t.Fatalf("back store after a bill from it: %v", back)
	}

	sale := tally.Sale{VoucherType: "Sales", Number: "TNY-Z1", Date: today, Reference: "Z1", PartyLedger: "Tany Online Customers", SalesLedger: "Sales Account",
		Lines: []tally.SaleLine{{StockItem: "Sona Masoori Rice 5kg", Unit: "bag", Qty: 2, Rate: 420}}}
	if err := c.PostSale(ctx, company, sale); err != nil {
		t.Fatal(err)
	}
	if list, _ = c.Items(ctx, company, today); list[0].Stock != 34 {
		t.Fatalf("stock after the bill: %v", list[0].Stock)
	}
	// Tally numbered the bill itself: it is found by the order code in its Reference, under Tally's number.
	ref, err := c.FindVoucher(ctx, company, "TNY-Z1", "Z1", today)
	if err != nil || ref == nil || ref.Number != "2" || ref.Date != "20261210" || ref.Cancelled {
		t.Fatalf("find: %+v %v", ref, err)
	}
	if ref, _ := c.FindVoucher(ctx, company, "TNY-NONE", "NONE", today); ref != nil {
		t.Fatal("found a bill that does not exist")
	}
	if err := c.CancelSale(ctx, company, "Sales", ref.Number, "20261210", "Cancelled in Tany"); err != nil {
		t.Fatal(err)
	}
	if list, _ = c.Items(ctx, company, today); list[0].Stock != 36 {
		t.Fatalf("stock after cancelling: %v", list[0].Stock)
	}
	// A full bill: items, GST, delivery and discount, balanced.
	full := sale
	full.Number = "TNY-Z3"
	full.Charges = []tally.Charge{{Ledger: "Output CGST", Amount: 21}, {Ledger: "Output SGST", Amount: 21}, {Ledger: "Delivery Charges", Amount: 30}, {Ledger: "Discount Allowed", Amount: 40, Debit: true}}
	if err := c.PostSale(ctx, company, full); err != nil {
		t.Fatalf("full bill: %v", err)
	}
	full.Number = "TNY-Z4"
	full.Charges = []tally.Charge{{Ledger: "Freight", Amount: 30}}
	if err := c.PostSale(ctx, company, full); err == nil || err.Error() != "Tally: Ledger 'Freight' does not exist!" {
		t.Fatalf("unknown charge ledger: %v", err)
	}
	sale.Number, sale.PartyLedger = "TNY-Z2", "Nobody"
	if err := c.PostSale(ctx, company, sale); err == nil || err.Error() != "Tally: Ledger 'Nobody' does not exist!" {
		t.Fatalf("refusal: %v", err)
	}
}
