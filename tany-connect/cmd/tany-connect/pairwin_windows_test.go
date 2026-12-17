//go:build windows

package main

import (
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"
	"unsafe"

	"tany.in/connect/internal/agent"
	"tany.in/connect/internal/tany"
)

var (
	pGetWindowText   = user32.NewProc("GetWindowTextW")
	pIsWindowVisible = user32.NewProc("IsWindowVisible")
	pIsWindow        = user32.NewProc("IsWindow")
	pGetWindowRect   = user32.NewProc("GetWindowRect")
	pPrintWindow     = user32.NewProc("PrintWindow")
	pCreateCompatDC  = gdi32.NewProc("CreateCompatibleDC")
	pCreateCompatBmp = gdi32.NewProc("CreateCompatibleBitmap")
	pGetDIBits       = gdi32.NewProc("GetDIBits")
	pDeleteDC        = gdi32.NewProc("DeleteDC")
)

func windowText(h uintptr) string {
	buf := make([]uint16, 512)
	n, _, _ := pGetWindowText.Call(h, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	return string(utf16Decode(buf[:n]))
}

func utf16Decode(b []uint16) []rune {
	out := make([]rune, 0, len(b))
	for _, c := range b {
		out = append(out, rune(c))
	}
	return out
}

func visible(h uintptr) bool {
	r, _, _ := pIsWindowVisible.Call(h)
	return r != 0
}

// waitFor polls until ok or a few seconds pass: the window runs on its own thread.
func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for i := 0; i < 100; i++ {
		if ok() {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

// screenshot saves the window as a PNG when TANY_SCREENSHOT_DIR is set (the Windows build uploads them for review).
func screenshot(t *testing.T, w *pairWindow, name string) {
	dir := os.Getenv("TANY_SCREENSHOT_DIR")
	if dir == "" {
		return
	}
	w.mu.Lock()
	hwnd := w.hwnd
	w.mu.Unlock()
	time.Sleep(300 * time.Millisecond)
	var r struct{ left, top, right, bottom int32 }
	pGetWindowRect.Call(hwnd, uintptr(unsafe.Pointer(&r)))
	width, height := int(r.right-r.left), int(r.bottom-r.top)
	if width <= 0 || height <= 0 {
		return
	}
	screen, _, _ := pGetDC.Call(0)
	defer pReleaseDC.Call(0, screen)
	mem, _, _ := pCreateCompatDC.Call(screen)
	defer pDeleteDC.Call(mem)
	bmp, _, _ := pCreateCompatBmp.Call(screen, uintptr(width), uintptr(height))
	defer pDeleteObject.Call(bmp)
	pSelectObject.Call(mem, bmp)
	pPrintWindow.Call(hwnd, mem, 2) // PW_RENDERFULLCONTENT
	type bitmapInfoHeader struct {
		size                       uint32
		width, height              int32
		planes, bitCount           uint16
		compression, sizeImage     uint32
		xPelsPerMeter, yPelsPerMtr int32
		clrUsed, clrImportant      uint32
	}
	bi := bitmapInfoHeader{width: int32(width), height: -int32(height), planes: 1, bitCount: 32}
	bi.size = uint32(unsafe.Sizeof(bi))
	pix := make([]byte, width*height*4)
	pGetDIBits.Call(mem, bmp, 0, uintptr(height), uintptr(unsafe.Pointer(&pix[0])), uintptr(unsafe.Pointer(&bi)), 0)
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	for i := 0; i < width*height; i++ {
		img.Set(i%width, i/width, color.RGBA{pix[i*4+2], pix[i*4+1], pix[i*4], 255})
	}
	_ = os.MkdirAll(dir, 0o755)
	f, err := os.Create(filepath.Join(dir, name+".png"))
	if err != nil {
		t.Logf("screenshot: %v", err)
		return
	}
	defer f.Close()
	_ = png.Encode(f, img)
}

// The Connect window: sign in first with no code, then the OTP step (or a code when the browser is
// elsewhere), and it cannot be closed until connected.
func TestPairWindowStepsAndStaysOpen(t *testing.T) {
	retried := make(chan struct{}, 1)
	w := &pairWindow{onOpen: func(string) {}, onRetry: func() { retried <- struct{}{} }}
	hwndOf := func() uintptr { w.mu.Lock(); defer w.mu.Unlock(); return w.hwnd }

	w.Show(PairState{Step: PairSignIn, URL: "https://tany.example/settings/erp/pair?code=ACDE-2347"})
	waitFor(t, "the window", func() bool { return hwndOf() != 0 })
	waitFor(t, "step 1", func() bool { return windowText(w.heading) == "Sign in to Tany" })
	if visible(w.code) {
		t.Fatal("the code is shown before the owner signed in")
	}
	if got := windowText(w.button); got != "Open Tany in browser" {
		t.Fatalf("button %q", got)
	}
	screenshot(t, w, "1-sign-in")

	// Closing before it is connected only minimises it.
	pSendMessage.Call(hwndOf(), wmClose, 0, 0)
	if r, _, _ := pIsWindow.Call(hwndOf()); r == 0 {
		t.Fatal("the window closed before the computer was connected")
	}

	w.Show(PairState{Step: PairSignedIn, URL: "https://tany.example/settings/erp/pair?code=ACDE-2347"})
	waitFor(t, "step 2", func() bool { return windowText(w.heading) == "Confirm with the OTP" })
	if visible(w.code) {
		t.Fatal("the code is shown when the owner is on this computer")
	}
	screenshot(t, w, "2-enter-otp")

	w.Show(PairState{Step: PairCheckCode, Code: "ACDE-2347", URL: "https://tany.example/settings/erp/pair?code=ACDE-2347"})
	waitFor(t, "the code", func() bool { return windowText(w.code) == "ACDE-2347" && visible(w.code) })
	if got := windowText(w.heading); got != "Type this code in the browser" {
		t.Fatalf("heading %q", got)
	}
	screenshot(t, w, "2b-type-code")

	w.Show(PairState{Step: PairDenied})
	waitFor(t, "not approved", func() bool { return windowText(w.button) == "Try again" && !visible(w.code) })
	if got := windowText(w.kicker); got != "Step 2 of 3" {
		t.Fatalf("step label %q", got)
	}
	screenshot(t, w, "3-not-approved")
	pSendMessage.Call(hwndOf(), wmCommand, buttonID, 0)
	select {
	case <-retried:
	case <-time.After(3 * time.Second):
		t.Fatal("Try again did nothing")
	}

	shop := &tany.ConnectedShop{Name: "Tany Fresh Supermarket", URL: "https://tanyfresh.tany.in/", Software: "TallyPrime"}
	w.Show(PairState{Step: PairConnected, Computer: "SHOP-PC", Shop: shop, Check: lookingFor(shop)})
	waitFor(t, "connected", func() bool { return windowText(w.button) == "Done" })
	w.mu.Lock()
	rows := shopRows(w.state)
	w.mu.Unlock()
	if len(rows) != 4 || rows[0] != [2]string{"Shop", "Tany Fresh Supermarket"} || rows[1][1] != "tanyfresh.tany.in" || rows[3] != [2]string{"This computer", "SHOP-PC"} {
		t.Fatalf("shop box %q", rows)
	}
	screenshot(t, w, "4-connected-looking")

	// The first look finds no Tally, then Tally is opened: the page updates in place.
	missing := connectedCheck(agent.Status{Level: agent.Bad, Text: agent.TallyMissing})
	w.Update(PairState{Step: PairConnected, Computer: "SHOP-PC", Shop: shop, Check: &missing, CheckOnly: true})
	waitFor(t, "the Tally check", func() bool {
		w.mu.Lock()
		defer w.mu.Unlock()
		return w.state.Check != nil && w.state.Check.Level == agent.Bad
	})
	screenshot(t, w, "4b-connected-no-tally")
	found := connectedCheck(agent.Status{Level: agent.OK, Text: "Connected. Tally and your online shop are in step."})
	w.Update(PairState{Step: PairConnected, Computer: "SHOP-PC", Shop: shop, Check: &found, CheckOnly: true})
	waitFor(t, "Tally found", func() bool { w.mu.Lock(); defer w.mu.Unlock(); return w.state.Check.Level == agent.OK })
	screenshot(t, w, "4c-connected-tally-found")
	h := hwndOf()
	pSendMessage.Call(h, wmCommand, buttonID, 0)
	waitFor(t, "Done to close the window", func() bool { r, _, _ := pIsWindow.Call(h); return r == 0 && hwndOf() == 0 })

	// Checks that come after Done do not open the window again.
	w.Update(PairState{Step: PairConnected, Computer: "SHOP-PC", Shop: shop, Check: &missing, CheckOnly: true})
	time.Sleep(300 * time.Millisecond)
	if hwndOf() != 0 {
		t.Fatal("a check update opened the closed window")
	}

	// It opens again if this computer needs connecting again later.
	w.Show(PairState{Step: PairSignIn, Renewed: true})
	waitFor(t, "the window again", func() bool { return hwndOf() != 0 && windowText(w.heading) == "Sign in to Tany" })
	w.Show(PairState{Step: PairConnected, Computer: "SHOP-PC"}) // an older Tany sends no shop: only this computer's name
	waitFor(t, "connected again", func() bool { return windowText(w.button) == "Done" })
	screenshot(t, w, "5-connected-older-tany")
	pSendMessage.Call(hwndOf(), wmClose, 0, 0)
	waitFor(t, "the close box to work once connected", func() bool { return hwndOf() == 0 })
}
