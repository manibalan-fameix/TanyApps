package main

import (
	"strings"
	"testing"

	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/tany"
)

func TestLookingFor(t *testing.T) {
	for _, c := range []struct {
		shop *tany.ConnectedShop
		want string
	}{
		{&tany.ConnectedShop{Software: "TallyPrime"}, "TallyPrime"},
		{nil, "TallyPrime"},
		{&tany.ConnectedShop{Software: "Busy"}, "stock report folder"},
		{&tany.ConnectedShop{Software: "Other software on your PC"}, "stock report folder"},
	} {
		got := lookingFor(c.shop)
		if got.Level != agent.Warn || !strings.Contains(got.Text, c.want) {
			t.Errorf("lookingFor(%+v) = %+v, want %q", c.shop, got, c.want)
		}
	}
}

func TestConnectedCheck(t *testing.T) {
	missing := connectedCheck(agent.Status{Level: agent.Bad, Text: agent.TallyMissing})
	if missing.Level != agent.Bad || !strings.Contains(missing.Text, "TallyPrime not found") {
		t.Errorf("Tally missing: %+v", missing)
	}
	ok := connectedCheck(agent.Status{Level: agent.OK, Text: "Connected. Tally and your online shop are in step."})
	if ok.Level != agent.OK || ok.Text != "Tally and your online shop are in step." {
		t.Errorf("in step: %+v", ok)
	}
	warn := connectedCheck(agent.Status{Level: agent.Warn, Text: "Choose the ledgers for online sales in Tany. Orders wait until then."})
	if warn.Level != agent.Warn || !strings.HasPrefix(warn.Text, "Choose the ledgers") {
		t.Errorf("warning: %+v", warn)
	}
}

// The connected page gets the agent's status only after this computer was connected in this run, and only as a check update.
func TestShowCheckOnlyAfterConnecting(t *testing.T) {
	ui := &recordUI{}
	a := &App{UI: ui}
	a.showCheck(agent.Status{Level: agent.Bad, Text: agent.TallyMissing})
	if len(ui.pairing) != 0 {
		t.Fatalf("showed a check without connecting: %+v", ui.pairing)
	}
	page := PairState{Step: PairConnected, Computer: "SHOP-PC", Check: lookingFor(nil)}
	a.connected = &page
	a.showCheck(agent.Status{Level: agent.Bad, Text: agent.TallyMissing})
	if len(ui.pairing) != 1 {
		t.Fatalf("want one update, got %+v", ui.pairing)
	}
	got := ui.pairing[0]
	if !got.CheckOnly || got.Step != PairConnected || got.Computer != "SHOP-PC" || got.Check.Level != agent.Bad {
		t.Fatalf("update %+v", got)
	}
	if page.CheckOnly || page.Check.Level != agent.Warn {
		t.Fatalf("the saved page changed: %+v", page)
	}
}

type recordUI struct{ pairing []PairState }

func (r *recordUI) Pairing(s PairState)   { r.pairing = append(r.pairing, s) }
func (r *recordUI) Status(agent.Status)   {}
func (r *recordUI) Notify(string, string) {}
func (r *recordUI) Run(*App)              {}
