package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"

	"tany.in/connect/internal/agent"
)

// consoleUI prints instead of showing a tray icon. Ctrl+C quits.
type consoleUI struct {
	last      string
	noBrowser bool
}

func (c *consoleUI) Pairing(s PairState) {
	if s.CheckOnly {
		return // the same news is printed as the status
	}
	switch s.Step {
	case PairSignIn:
		fmt.Printf("\n  Sign in to Tany in your browser to connect this computer, then enter the OTP sent to your mobile:\n  %s\n\n", s.URL)
		if s.OpenBrowser && !c.noBrowser {
			openURL(s.URL)
		}
	case PairSignedIn:
		fmt.Println("Signed in. Enter the OTP sent to your mobile in the browser to finish.")
	case PairCheckCode:
		fmt.Printf("\n  Type this code in the browser: %s\n\n", s.Code)
	case PairConnected:
		if s.Shop != nil && s.Shop.Name != "" {
			fmt.Printf("Connected to %s (%s).\n", s.Shop.Name, s.Shop.URL)
		} else {
			fmt.Println("Connected to your shop.")
		}
	case PairDenied:
		fmt.Println("Not approved in Tany. Restart to try again.")
	case PairOffline:
		fmt.Println("Cannot reach Tany. Check the internet connection; trying again.")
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
