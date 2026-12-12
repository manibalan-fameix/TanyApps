package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/tally"
)

// runTallyCheck asks Tally on this computer everything Tany Connect asks it, and writes each question, Tally's raw answer and
// what Tany Connect understood to a text file, then opens it. Support asks a shop to run it when stock or bills look wrong;
// nothing is sent anywhere, and Tally is only read.
func runTallyCheck(tallyURL, dir string) {
	path := filepath.Join(dir, "tally-check.txt")
	var b strings.Builder
	fmt.Fprintf(&b, "Tany Connect %s, Tally check at %s\r\nTally address: %s\r\n", version, time.Now().Format(time.RFC1123), tallyURL)
	c := tally.New(tallyURL)
	c.Trace = func(request string, answer []byte) {
		text := string(answer)
		if len(text) > 200<<10 {
			text = text[:200<<10] + "\r\n… (cut: answer was " + fmt.Sprint(len(answer)) + " bytes)"
		}
		fmt.Fprintf(&b, "\r\n--- asked:\r\n%s\r\n--- Tally answered:\r\n%s\r\n", request, text)
	}
	say := func(format string, args ...any) { fmt.Fprintf(&b, "\r\n=== "+format+"\r\n", args...) }

	ctx := context.Background()
	today := time.Now().In(agent.IST)
	software, err := c.Probe(ctx)
	say("Tally running: %q %v", software, err)
	if err == nil {
		companies, err := c.Companies(ctx)
		say("Companies: %q %v", companies, err)
		company := ""
		if len(companies) > 0 {
			company = companies[0]
		}
		m, err := c.Masters(ctx, company)
		say("Ledgers %d, godowns %q, sales voucher types %q, error %v", len(m.Ledgers), m.Godowns, m.VoucherTypes, err)
		items, err := c.Items(ctx, company, today)
		say("Stock items: %d, error %v", len(items), err)
		for i, it := range items {
			if i == 5 {
				break
			}
			say("  %q code %q stock %g %s", it.Name, it.Code, it.Stock, it.Unit)
		}
		for i, g := range m.Godowns {
			if i == 5 {
				break
			}
			stock, err := c.GodownStock(ctx, company, g, m.Godowns, today)
			matched := 0
			for _, it := range items {
				if _, ok := stock[it.Name]; ok {
					matched++
				}
			}
			say("Godown %q: %d row(s), %d of them stock items, error %v", g, len(stock), matched, err)
		}
	}
	werr := os.MkdirAll(dir, 0o700)
	if werr == nil {
		werr = os.WriteFile(path, []byte(b.String()), 0o600)
	}
	if werr != nil {
		fatal("Could not write " + path + ": " + werr.Error())
	}
	fmt.Println("Written to", path)
	openURL(path)
}
