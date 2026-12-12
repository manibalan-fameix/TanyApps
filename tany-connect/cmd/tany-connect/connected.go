package main

import (
	"strings"

	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/tany"
)

// Check is one line on the connected page: what Tany Connect found when it first looked for the billing software.
type Check struct {
	Level agent.Level
	Text  string
}

// readsTally: the shop chose TallyPrime, which Tany Connect talks to directly. Other software saves stock reports in a folder.
// Older Tany versions send no shop: Tally, the first software Tany Connect supported.
func readsTally(shop *tany.ConnectedShop) bool {
	return shop == nil || shop.Software == "" || strings.Contains(strings.ToLower(shop.Software), "tally")
}

// lookingFor is the line shown the moment the computer is connected, before the first look.
func lookingFor(shop *tany.ConnectedShop) *Check {
	if readsTally(shop) {
		return &Check{Level: agent.Warn, Text: "Looking for TallyPrime on this computer…"}
	}
	return &Check{Level: agent.Warn, Text: "Looking for the stock report folder on this computer…"}
}

// connectedCheck turns the agent's status into the connected page's line. "Connected." is dropped: the page already says the
// computer is connected, and the line is about the billing software.
func connectedCheck(s agent.Status) Check {
	if s.Text == agent.TallyMissing {
		return Check{Level: agent.Bad, Text: "TallyPrime not found on this computer. Open TallyPrime with its connection (port 9000) on. Tany Connect finds it by itself."}
	}
	return Check{Level: s.Level, Text: strings.TrimPrefix(s.Text, "Connected. ")}
}

// showCheck puts the agent's latest status on the connected page, while that page may still be open.
func (a *App) showCheck(s agent.Status) {
	a.mu.Lock()
	page := a.connected
	a.mu.Unlock()
	if page == nil {
		return
	}
	next := *page
	c := connectedCheck(s)
	next.Check, next.CheckOnly = &c, true
	a.UI.Pairing(next)
}
