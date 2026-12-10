package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"

	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/tany"
)

// consoleUI prints instead of showing a tray icon. Ctrl+C quits.
type consoleUI struct {
	last      string
	noBrowser bool
}

func (c *consoleUI) ShowCode(p tany.PairStart) {
	fmt.Printf("\n  Approve this computer in Tany. Code: %s\n  %s\n\n", p.UserCode, p.VerificationURL)
	if !c.noBrowser {
		openURL(p.VerificationURL)
	}
}

func (c *consoleUI) Status(s agent.Status) {
	if s.Text != c.last {
		c.last = s.Text
		fmt.Printf("[%s] %s\n", [...]string{"ok", "warn", "problem"}[s.Level], s.Text)
	}
}

func (c *consoleUI) Notify(title, text string) { fmt.Printf("%s: %s\n", title, text) }

func (c *consoleUI) Run(app *App) {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	app.Work(ctx)
}
