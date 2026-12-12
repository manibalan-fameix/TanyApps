// Tany Connect: links TallyPrime on a shop computer to the shop's Tany online store. It lives in the tray, starts with
// Windows, reads Tally on this computer (localhost:9000) and talks to Tany outward over HTTPS only.
//
// Build settings come from -ldflags (see build.sh): the Tany address, the version, and the release public key.
package main

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/state"
	"tany.in/connect/internal/tally"
	"tany.in/connect/internal/tany"
	"tany.in/connect/internal/update"
)

// Set at build time.
var (
	version     = "0.0.0-dev"
	defaultBase = "http://localhost:3000"
	updateURL   = ""
	releaseKey  = "" // base64 Ed25519 public key
)

// App is the running program, shared by the tray (Windows) and the console (developers).
type App struct {
	Base    string
	DataDir string
	Exe     string
	State   *state.State
	Tany    *tany.Client
	Agent   *agent.Agent
	UI      UI
	Logger  *log.Logger
	LogPath string

	syncNow chan struct{}
	mu      sync.Mutex
	pairing *tany.PairStart
	// connected is the "This computer is connected" page while it may still be open: the first checks for the billing
	// software are shown on it.
	connected *PairState
}

// UI is what the app shows: the tray on Windows, plain text elsewhere.
type UI interface {
	// Pairing shows where connecting this computer has got to (a window on Windows that stays until it is connected).
	Pairing(s PairState)
	Status(s agent.Status)
	Notify(title, text string)
	Run(app *App) // blocks until the program quits
}

func main() {
	base := flag.String("base", defaultBase, "Tany address (for testing against another Tany)")
	tallyURL := flag.String("tally", "http://localhost:9000", "Tally's XML server on this computer")
	console := flag.Bool("console", false, "run without the tray icon, printing what it does")
	reset := flag.Bool("reset", false, "forget this computer's key and connect it again")
	noBrowser := flag.Bool("no-browser", false, "print the approval link instead of opening the browser")
	checkTally := flag.Bool("check-tally", false, "ask Tally everything Tany Connect asks, write the answers to a file, and open it")
	flag.Parse()
	if *checkTally {
		runTallyCheck(*tallyURL, dataDir())
		return
	}

	exe, _ := os.Executable()
	dataDir := dataDir()
	logPath := filepath.Join(dataDir, "tany-connect.log")
	logger := openLog(logPath, *console)
	update.Cleanup(exe)

	st, err := state.Open(dataDir)
	if err != nil {
		fatal(fmt.Sprintf("Tany Connect could not open its data folder (%s): %v", dataDir, err))
	}
	b := strings.TrimRight(*base, "/")
	if !strings.HasPrefix(b, "https://") && !isLocal(b) {
		fatal("Tany Connect only talks to Tany over https.")
	}
	if *reset {
		_ = st.SetToken(b, "")
	}

	osName := osDescription()
	client := &tany.Client{Base: b, UserAgent: fmt.Sprintf("TanyConnect/%s (%s)", version, osName), FallbackRoots: filepath.Join(filepath.Dir(exe), "cacert.pem")}
	app := &App{Base: b, DataDir: dataDir, Exe: exe, State: st, Tany: client, Logger: logger, LogPath: logPath, syncNow: make(chan struct{}, 1)}
	app.Agent = &agent.Agent{Tally: tally.New(*tallyURL), Tany: client, State: st, Version: version, OS: osName, Log: logger.Printf, Folder: exportDir()}
	app.UI = newUI(*console)
	if c, ok := app.UI.(*consoleUI); ok {
		c.noBrowser = *noBrowser
	}
	app.Agent.OnStatus = func(s agent.Status) {
		app.UI.Status(s)
		app.showCheck(s)
	}
	logger.Printf("Tany Connect %s starting (%s), Tany at %s", version, osName, b)
	app.UI.Run(app)
}

func isLocal(base string) bool {
	return strings.HasPrefix(base, "http://localhost") || strings.HasPrefix(base, "http://127.0.0.1")
}

// Work runs until ctx ends: connect the computer if needed, then sync every half minute, and check for updates.
func (a *App) Work(ctx context.Context) {
	go a.updates(ctx)
	for ctx.Err() == nil {
		token := a.State.Token(a.Base)
		if token == "" {
			a.Tany.Token = ""
			if !a.pair(ctx) {
				return
			}
			continue
		}
		a.Tany.Token = token
		wait, err := a.Agent.Step(ctx)
		if errors.Is(err, tany.ErrRemoved) {
			a.Logger.Printf("this computer was removed in Tany; connecting again")
			_ = a.State.SetToken(a.Base, "")
			a.UI.Notify("Tany Connect", "This computer was removed from your shop in Tany. Approve it again to reconnect.")
			continue
		}
		if err != nil {
			a.Logger.Printf("sync: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-a.syncNow:
			a.Agent.SyncNow()
		case <-time.After(wait):
		}
	}
}

// PairStep is where connecting this computer has got to.
type PairStep int

const (
	PairSignIn    PairStep = iota // the browser is on Tany: sign in there (no code)
	PairSignedIn                  // the owner is signed in: confirm with the OTP sent to their mobile, in the browser
	PairCheckCode                 // the owner's browser is on another network: show the code for them to type there
	PairConnected                 // approved
	PairDenied                    // the owner pressed "This wasn't me"
	PairOffline                   // Tany cannot be reached
)

// PairState is what the pairing window shows.
type PairState struct {
	Step PairStep
	Code string // the code to type in the browser, for PairCheckCode
	URL  string // the approval page for this code
	// OpenBrowser: open the approval page in the browser now. True for the first code and after "Try again"; a code that
	// replaces an expired one waits for the owner to press "Open Tany".
	OpenBrowser bool
	Renewed     bool // this code replaces one that expired
	// Shown once connected: the shop this computer joined (nil from older Tany versions) and this computer's name.
	Shop     *tany.ConnectedShop
	Computer string
	// Check is what the first look for the billing software found, shown on the connected page. Being connected only
	// means this computer is linked to the shop: it says nothing about Tally until Check says so.
	Check *Check
	// CheckOnly: only Check changed. The window updates if it is still open, without opening again or coming to the front.
	CheckOnly bool
}

// pair waits for the owner's approval, asking for a new code whenever one expires. False when the program is closing.
func (a *App) pair(ctx context.Context) bool {
	name, _ := os.Hostname()
	if name == "" {
		name = "Shop computer"
	}
	a.mu.Lock()
	a.connected = nil
	a.mu.Unlock()
	a.Agent.OnStatus(agent.Status{Level: agent.Warn, Text: "Waiting for approval in Tany"})
	openBrowser, renewed := true, false
	for ctx.Err() == nil {
		paired, err := agent.Pair(ctx, a.Tany, name, osDescription(), version, func(p tany.PairStart, seen agent.PairSeen) {
			a.mu.Lock()
			a.pairing = &p
			a.mu.Unlock()
			if seen.TypeCode {
				a.Logger.Printf("the owner is signed in on another network; showing code %s to type", p.UserCode)
				a.UI.Pairing(PairState{Step: PairCheckCode, Code: p.UserCode, URL: p.VerificationURL})
				return
			}
			if seen.Opened {
				a.Logger.Printf("the owner is signed in; waiting for the OTP in the browser")
				a.UI.Pairing(PairState{Step: PairSignedIn, URL: p.VerificationURL})
				return
			}
			a.Logger.Printf("waiting for the owner to sign in to Tany, code %s", p.UserCode)
			a.UI.Pairing(PairState{Step: PairSignIn, URL: p.VerificationURL, OpenBrowser: openBrowser, Renewed: renewed})
			openBrowser, renewed = false, true
		})
		a.mu.Lock()
		a.pairing = nil
		a.mu.Unlock()
		if err == nil {
			if err := a.State.SetToken(a.Base, paired.Token); err != nil {
				a.Logger.Printf("could not keep the key: %v", err)
				return false
			}
			a.Logger.Printf("connected to the shop")
			s := PairState{Step: PairConnected, Shop: paired.Shop, Computer: name, Check: lookingFor(paired.Shop)}
			a.mu.Lock()
			a.connected = &s
			a.mu.Unlock()
			a.UI.Pairing(s)
			return true
		}
		if ctx.Err() != nil {
			return false
		}
		a.Logger.Printf("pairing: %v", err)
		if errors.Is(err, agent.ErrDenied) {
			a.Agent.OnStatus(agent.Status{Level: agent.Bad, Text: "Not approved. Press \"Try again\" in the Tany Connect window."})
			a.UI.Pairing(PairState{Step: PairDenied})
			select {
			case <-ctx.Done():
				return false
			case <-a.syncNow:
			}
			openBrowser, renewed = true, false
			continue
		}
		var api *tany.APIError
		if !errors.Is(err, agent.ErrExpired) && !errors.As(err, &api) {
			a.Agent.OnStatus(agent.Status{Level: agent.Bad, Text: "Cannot reach Tany. Check the internet connection."})
			a.UI.Pairing(PairState{Step: PairOffline})
		}
		select {
		case <-ctx.Done():
			return false
		case <-a.syncNow:
			openBrowser, renewed = true, false
		case <-time.After(10 * time.Second):
		}
	}
	return false
}

// Pairing is the code waiting for approval, if any.
func (a *App) Pairing() *tany.PairStart {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.pairing
}

// RequestSync wakes the loop: sync now, or after "This wasn't me", ask for a new code.
func (a *App) RequestSync() {
	select {
	case a.syncNow <- struct{}{}:
	default:
	}
}

// updates checks for a signed update at start and every six hours, installs it, and restarts.
func (a *App) updates(ctx context.Context) {
	if fromStore() {
		a.Logger.Printf("installed from the Microsoft Store: the Store keeps it up to date")
		return
	}
	key, _ := base64.StdEncoding.DecodeString(releaseKey)
	u := &update.Updater{ManifestURL: updateURL, PublicKey: ed25519.PublicKey(key), Channel: defaultBase, Arch: runtime.GOOS + "-" + runtime.GOARCH, Current: version,
		FallbackRoots: filepath.Join(filepath.Dir(a.Exe), "cacert.pem")}
	for {
		select {
		case <-ctx.Done():
			return
		case <-time.After(2 * time.Minute):
		}
		m, err := u.Check(ctx)
		if err == nil {
			a.Logger.Printf("installing update %s", m.Version)
			if err := u.Install(ctx, m, a.Exe); err != nil {
				a.Logger.Printf("update failed: %v", err)
			} else {
				a.Logger.Printf("updated to %s; restarting", m.Version)
				restart(a.Exe)
				return
			}
		} else if !errors.Is(err, update.ErrNoUpdate) {
			a.Logger.Printf("update check: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(6 * time.Hour):
		}
	}
}

// openLog writes to a file in the data folder (kept under about 2 MB by starting over) and, in console mode, to the screen.
func openLog(path string, console bool) *log.Logger {
	_ = os.MkdirAll(filepath.Dir(path), 0o700)
	if fi, err := os.Stat(path); err == nil && fi.Size() > 2<<20 {
		_ = os.Rename(path, path+".1")
	}
	var w io.Writer = io.Discard
	if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		w = f
	}
	if console {
		w = io.MultiWriter(w, os.Stdout)
	}
	return log.New(w, "", log.LstdFlags)
}
