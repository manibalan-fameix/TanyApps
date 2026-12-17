//go:build windows

package main

import (
	"context"
	"os"
	"sync"

	"fyne.io/systray"
	"golang.org/x/sys/windows"

	"tany.in/connect/assets"
	"tany.in/connect/internal/agent"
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
	window  pairWindow
}

// Pairing shows the "Connect this computer" window, which stays open until the computer is connected.
func (t *trayUI) Pairing(s PairState) {
	if s.CheckOnly {
		t.window.Update(s) // only if the connected page is still open
		return
	}
	t.mu.Lock()
	if s.URL != "" {
		t.codeURL = s.URL
	}
	if t.code != nil {
		switch s.Step {
		case PairConnected:
			t.code.Hide()
		case PairCheckCode:
			t.code.SetTitle("Connect this computer: code " + s.Code)
			t.code.Show()
		default:
			t.code.SetTitle("Connect this computer to Tany")
			t.code.Show()
		}
	}
	t.mu.Unlock()
	if s.OpenBrowser && s.URL != "" {
		openURL(s.URL)
	}
	t.window.Show(s)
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
	t.code = systray.AddMenuItem("Connect this computer to Tany", "Show the Connect window")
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

	t.window.onOpen = openURL
	t.window.onRetry = app.RequestSync
	ctx, stop := context.WithCancel(context.Background())
	go app.Work(ctx)

	go func() {
		for {
			select {
			case <-t.code.ClickedCh:
				t.window.Raise()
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
