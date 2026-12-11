//go:build windows

package main

import (
	"context"
	"fmt"
	"os"
	"sync"

	"fyne.io/systray"
	"golang.org/x/sys/windows"

	"tany.in/connect/assets"
	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/tany"
)

// trayUI is the icon by the clock: red when Tally and the shop are in step, grey when something needs a look. Its menu
// says what is happening in plain words, and has the few things an owner might want.
type trayUI struct {
	mu      sync.Mutex
	ready   bool
	status  *systray.MenuItem
	code    *systray.MenuItem
	folder  *systray.MenuItem
	dir     string
	pending *agent.Status
	codeURL string
}

func (t *trayUI) ShowCode(p tany.PairStart) {
	t.mu.Lock()
	t.codeURL = p.VerificationURL
	if t.code != nil {
		t.code.SetTitle("Approve in Tany, code " + p.UserCode)
		t.code.Show()
	}
	t.mu.Unlock()
	openURL(p.VerificationURL)
	go messageBox("Tany Connect: approve this computer",
		fmt.Sprintf("Your browser is opening Tany.\n\nCheck the code there is:\n\n        %s\n\nthen press Approve. (Sign in to Tany first if it asks.)\n\nIf the browser did not open, click the Tany Connect icon by the clock and choose \"Approve in Tany\".", p.UserCode),
		windows.MB_ICONINFORMATION)
}

func (t *trayUI) Status(s agent.Status) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.ready {
		t.pending = &s
		return
	}
	t.apply(s)
}

// apply updates the icon, tooltip and status line. Call with mu held.
func (t *trayUI) apply(s agent.Status) {
	if s.Level == agent.OK {
		systray.SetIcon(assets.Icon)
		if t.code != nil {
			t.code.Hide()
		}
	} else {
		systray.SetIcon(assets.IconOff)
	}
	tip := "Tany Connect: " + s.Text
	if len(tip) > 120 {
		tip = tip[:120]
	}
	systray.SetTooltip(tip)
	if t.status != nil {
		t.status.SetTitle(s.Text)
	}
	t.dir = s.Folder
	if t.folder != nil {
		if s.Folder != "" {
			t.folder.Show()
		} else {
			t.folder.Hide()
		}
	}
}

func (t *trayUI) Notify(title, text string) {
	go messageBox(title, text, windows.MB_ICONINFORMATION)
}

func (t *trayUI) Run(app *App) {
	if !singleInstance() {
		// Already running: show where it is instead of starting a second copy.
		messageBox("Tany Connect", "Tany Connect is already running. Look for its icon by the clock (you may need to click the ^ arrow).", windows.MB_ICONINFORMATION)
		os.Exit(0)
	}
	// Installed copies start with Windows unless the owner turned it off from the menu. A Store copy starts through its
	// package instead (turned off in Task Manager, Startup apps), so it never writes the Run key.
	firstRun := app.State.Token(app.Base) == ""
	if firstRun && !fromStore() && !startsWithWindows(app.Exe) {
		_ = setStartsWithWindows(app.Exe, true)
	}

	_, cancel := context.WithCancel(context.Background())
	systray.Run(func() { t.onReady(app, cancel) }, cancel)
}

func (t *trayUI) onReady(app *App, cancel context.CancelFunc) {
	systray.SetIcon(assets.IconOff)
	systray.SetTitle("Tany Connect")
	systray.SetTooltip("Tany Connect: starting")

	t.mu.Lock()
	t.status = systray.AddMenuItem("Starting…", "")
	t.status.Disable()
	t.code = systray.AddMenuItem("Approve in Tany", "Open the approval page again")
	t.code.Hide()
	systray.AddSeparator()
	t.folder = systray.AddMenuItem("Open stock report folder", "Where your billing software saves the stock report")
	t.folder.Hide()
	open := systray.AddMenuItem("Open Tany settings", "Tany Connect settings in Tany")
	syncNow := systray.AddMenuItem("Sync now", "Send all stock and check orders now")
	logs := systray.AddMenuItem("Show activity log", "")
	startup := systray.AddMenuItemCheckbox("Start with Windows", "", startsWithWindows(app.Exe))
	if fromStore() {
		startup.Hide()
	}
	systray.AddSeparator()
	quit := systray.AddMenuItem("Quit Tany Connect", "Stock and orders stop syncing until it is opened again")
	t.ready = true
	if t.pending != nil {
		t.apply(*t.pending)
		t.pending = nil
	}
	t.mu.Unlock()

	ctx, stop := context.WithCancel(context.Background())
	go app.Work(ctx)

	go func() {
		for {
			select {
			case <-t.code.ClickedCh:
				t.mu.Lock()
				url := t.codeURL
				t.mu.Unlock()
				if url != "" {
					openURL(url)
				}
				app.RequestSync()
			case <-t.folder.ClickedCh:
				t.mu.Lock()
				dir := t.dir
				t.mu.Unlock()
				if dir != "" {
					openURL(dir)
				}
			case <-open.ClickedCh:
				openURL(app.Base + "/settings/erp")
			case <-syncNow.ClickedCh:
				app.RequestSync()
			case <-logs.ClickedCh:
				openURL(app.LogPath)
			case <-startup.ClickedCh:
				on := !startup.Checked()
				if err := setStartsWithWindows(app.Exe, on); err == nil {
					if on {
						startup.Check()
					} else {
						startup.Uncheck()
					}
				}
			case <-quit.ClickedCh:
				stop()
				cancel()
				systray.Quit()
				return
			}
		}
	}()
}
