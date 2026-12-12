//go:build windows

package main

import (
	"encoding/binary"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"

	"tany.in/connect/assets"
	"tany.in/connect/internal/agent"
)

// pairWindow is the "Connect this computer" window. A menu on the left lists the three steps (sign in, confirm with the
// OTP, connected) and marks where the owner is; the right side says what to do now. It stays open (it can be minimised,
// not closed) until the computer is connected. Plain Win32 and GDI, so it runs on Windows 7 to 11 without extra libraries.
type pairWindow struct {
	mu       sync.Mutex
	hwnd     uintptr
	starting bool
	state    PairState

	onOpen  func(url string) // "Open Tany in browser"
	onRetry func()           // "Try again"

	kicker, heading, body, wait, code, button uintptr
	fonts                                     []uintptr
	logo                                      uintptr // the Tany logo, at the top of the step menu
	pink                                      uintptr // brush behind the code
	scale                                     int
}

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	gdi32    = windows.NewLazySystemDLL("gdi32.dll")
	shell32  = windows.NewLazySystemDLL("shell32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	pRegisterClassEx   = user32.NewProc("RegisterClassExW")
	pCreateWindowEx    = user32.NewProc("CreateWindowExW")
	pDefWindowProc     = user32.NewProc("DefWindowProcW")
	pGetMessage        = user32.NewProc("GetMessageW")
	pTranslateMessage  = user32.NewProc("TranslateMessage")
	pDispatchMessage   = user32.NewProc("DispatchMessageW")
	pIsDialogMessage   = user32.NewProc("IsDialogMessageW")
	pPostMessage       = user32.NewProc("PostMessageW")
	pSendMessage       = user32.NewProc("SendMessageW")
	pSetWindowText     = user32.NewProc("SetWindowTextW")
	pGetWindowTextW    = user32.NewProc("GetWindowTextW")
	pShowWindow        = user32.NewProc("ShowWindow")
	pSetForeground     = user32.NewProc("SetForegroundWindow")
	pDestroyWindow     = user32.NewProc("DestroyWindow")
	pPostQuitMessage   = user32.NewProc("PostQuitMessage")
	pGetSystemMenu     = user32.NewProc("GetSystemMenu")
	pEnableMenuItem    = user32.NewProc("EnableMenuItem")
	pLoadCursor        = user32.NewProc("LoadCursorW")
	pGetSystemMetrics  = user32.NewProc("GetSystemMetrics")
	pGetDC             = user32.NewProc("GetDC")
	pReleaseDC         = user32.NewProc("ReleaseDC")
	pIsIconic          = user32.NewProc("IsIconic")
	pGetClientRect     = user32.NewProc("GetClientRect")
	pCreateIconFromRes = user32.NewProc("CreateIconFromResourceEx")
	pDestroyIcon       = user32.NewProc("DestroyIcon")
	pDrawIconEx        = user32.NewProc("DrawIconEx")
	pBeginPaint        = user32.NewProc("BeginPaint")
	pEndPaint          = user32.NewProc("EndPaint")
	pInvalidateRect    = user32.NewProc("InvalidateRect")
	pFillRect          = user32.NewProc("FillRect")
	pDrawText          = user32.NewProc("DrawTextW")
	pGetDeviceCaps     = gdi32.NewProc("GetDeviceCaps")
	pCreateFont        = gdi32.NewProc("CreateFontW")
	pDeleteObject      = gdi32.NewProc("DeleteObject")
	pSetTextColor      = gdi32.NewProc("SetTextColor")
	pSetBkMode         = gdi32.NewProc("SetBkMode")
	pGetStockObject    = gdi32.NewProc("GetStockObject")
	pCreateSolidBrush  = gdi32.NewProc("CreateSolidBrush")
	pCreatePen         = gdi32.NewProc("CreatePen")
	pSelectObject      = gdi32.NewProc("SelectObject")
	pEllipse           = gdi32.NewProc("Ellipse")
	pRoundRect         = gdi32.NewProc("RoundRect")
	pMoveToEx          = gdi32.NewProc("MoveToEx")
	pLineTo            = gdi32.NewProc("LineTo")
	pArc               = gdi32.NewProc("Arc")
	pExtractIcon       = shell32.NewProc("ExtractIconW")
	pGetModuleHandle   = kernel32.NewProc("GetModuleHandleW")
)

const (
	wsOverlapped  = 0x00000000
	wsCaption     = 0x00C00000
	wsSysMenu     = 0x00080000
	wsMinimizeBox = 0x00020000
	wsVisible     = 0x10000000
	wsChild       = 0x40000000
	wsTabStop     = 0x00010000
	bsOwnerDraw   = 0x0000000B
	ssLeft        = 0x00000000
	ssCenter      = 0x00000001
	ssCenterImage = 0x00000200
	ssNoPrefix    = 0x00000080

	wmDestroy        = 0x0002
	wmPaint          = 0x000F
	wmClose          = 0x0010
	wmDrawItem       = 0x002B
	wmSetFont        = 0x0030
	wmSetIcon        = 0x0080
	wmCommand        = 0x0111
	wmCtlColorStatic = 0x0138
	wmApp            = 0x8000
	scClose          = 0xF060
	mfByCommand      = 0x0000
	mfEnabled        = 0x0000
	mfGrayed         = 0x0001
	odsSelected      = 0x0001
	odsFocus         = 0x0010
	swHide           = 0
	swShow           = 5
	swRestore        = 9
	swMinimize       = 6
	idcArrow         = 32512
	logPixelsY       = 90
	smCxScreen       = 0
	smCyScreen       = 1
	smCxIcon         = 11
	smCxSmIcon       = 49
	bkTransparent    = 1
	whiteBrush       = 0
	nullBrush        = 5
	nullPen          = 8
	psSolid          = 0
	diNormal         = 3
	dtCenter         = 0x0001
	dtVCenter        = 0x0004
	dtWordBreak      = 0x0010
	dtSingleLine     = 0x0020
	dtNoPrefix       = 0x0800
	dtEndEllipsis    = 0x8000
	buttonID         = 101
	clearTypeQuality = 5
	defaultCharset   = 1
	fontWeightNormal = 400
	fontWeightSemi   = 600
	fontWeightBold   = 700
	windowClassName  = "TanyConnectPair"
	windowTitle      = "Tany Connect"

	// Colours as COLORREF (0x00BBGGRR). Tany's brand colour is #E5270B.
	tanyRed     = 0x000B27E5
	tanyRedDown = 0x00081FC4 // #C41F08, pressed
	white       = 0x00FFFFFF
	ink         = 0x001A1A1A
	inkSoft     = 0x00424242
	grey        = 0x005C5C5C
	greyLight   = 0x008A8A8A
	ringGrey    = 0x00BDBDBD
	lineGrey    = 0x00DADADA
	boxBorder   = 0x00E3E3E3
	panelGrey   = 0x00F6F6F6
	panelEdge   = 0x00E6E6E6
	pinkBack    = 0x00EFF1FD // #FDF1EF, behind the code
	focusRing   = 0x00B4C6F8 // a soft light ring on the red button

	// Layout at 96 dpi.
	windowWidthAt96  = 660
	windowHeightAt96 = 470 // room for the billing software check under the shop's box
	menuWidthAt96    = 210
	contentPadAt96   = 26
	stepTopAt96      = 92
	stepPitchAt96    = 72
	circleAt96       = 24
	logoAt96         = 28
	boxTopAt96       = 156
	boxRowAt96       = 21
	boxPadAt96       = 16
	boxLabelAt96     = 124
	codeWidthAt96    = 230
	codeHeightAt96   = 54
	buttonWidthAt96  = 190
	buttonHeightAt96 = 34
)

// Fonts, by index into pairWindow.fonts.
const (
	fHeading = iota
	fBody
	fCode
	fValue
	fKicker
	fSmall
	fStep
	fStepNow
	fNumber
	fCount
)

type wndClassEx struct {
	size       uint32
	style      uint32
	wndProc    uintptr
	clsExtra   int32
	wndExtra   int32
	instance   uintptr
	icon       uintptr
	cursor     uintptr
	background uintptr
	menuName   *uint16
	className  *uint16
	iconSm     uintptr
}

type winMsg struct {
	hwnd    uintptr
	message uint32
	wParam  uintptr
	lParam  uintptr
	time    uint32
	pt      struct{ x, y int32 }
	private uint32
}

type rect struct{ left, top, right, bottom int32 }

type paintStruct struct {
	hdc       uintptr
	erase     int32
	paint     rect
	restore   int32
	incUpdate int32
	reserved  [32]byte
}

type drawItemStruct struct {
	ctlType    uint32
	ctlID      uint32
	itemID     uint32
	itemAction uint32
	itemState  uint32
	hwndItem   uintptr
	hdc        uintptr
	item       rect
	itemData   uintptr
}

// The one window, for the window procedure (Win32 calls it without a Go receiver).
var (
	activePair  *pairWindow
	classOnce   sync.Once
	classOK     bool
	wndProcAddr = windows.NewCallback(pairWndProc)
)

func utf16(s string) *uint16 {
	p, _ := windows.UTF16PtrFromString(s)
	return p
}

// Show updates the window, opening it if it is not open.
func (w *pairWindow) Show(s PairState) {
	w.mu.Lock()
	w.state = s
	hwnd, starting := w.hwnd, w.starting
	if hwnd == 0 && !starting {
		w.starting = true
		go w.run()
	}
	w.mu.Unlock()
	if hwnd != 0 {
		pPostMessage.Call(hwnd, wmApp, 0, 0)
	}
}

// Update changes what an open window shows, without opening it again or bringing it to the front: the billing software
// check on the connected page, which keeps coming after the owner may have pressed Done.
func (w *pairWindow) Update(s PairState) {
	w.mu.Lock()
	hwnd, starting := w.hwnd, w.starting
	if hwnd != 0 || starting {
		w.state = s
	}
	w.mu.Unlock()
	if hwnd != 0 {
		pPostMessage.Call(hwnd, wmApp, 0, 0)
	}
}

// Raise brings the window back if it was minimised (from the tray's "Approve in Tany").
func (w *pairWindow) Raise() {
	w.mu.Lock()
	hwnd := w.hwnd
	w.mu.Unlock()
	if hwnd != 0 {
		pShowWindow.Call(hwnd, swRestore)
		pSetForeground.Call(hwnd)
	}
}

// run makes the window and runs its messages on one locked thread, until the window is closed after connecting.
func (w *pairWindow) run() {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	defer func() {
		w.mu.Lock()
		w.hwnd, w.starting = 0, false
		w.mu.Unlock()
	}()

	instance, _, _ := pGetModuleHandle.Call(0)
	classOnce.Do(func() {
		cursor, _, _ := pLoadCursor.Call(0, idcArrow)
		brush, _, _ := pGetStockObject.Call(whiteBrush)
		wc := wndClassEx{wndProc: wndProcAddr, instance: instance, cursor: cursor, background: brush, className: utf16(windowClassName)}
		wc.size = uint32(unsafe.Sizeof(wc))
		atom, _, _ := pRegisterClassEx.Call(uintptr(unsafe.Pointer(&wc)))
		classOK = atom != 0
	})
	if !classOK {
		return
	}

	scale := dpiScale()
	px := func(v int) uintptr { return uintptr(v * scale / 96) }
	width, height := int(px(windowWidthAt96)), int(px(windowHeightAt96))
	sw, _, _ := pGetSystemMetrics.Call(smCxScreen)
	sh, _, _ := pGetSystemMetrics.Call(smCyScreen)
	x, y := (int(sw)-width)/2, (int(sh)-height)/2
	if x < 0 || y < 0 {
		x, y = 0, 0
	}

	activePair = w
	hwnd, _, _ := pCreateWindowEx.Call(0, uintptr(unsafe.Pointer(utf16(windowClassName))), uintptr(unsafe.Pointer(utf16(windowTitle))),
		wsOverlapped|wsCaption|wsSysMenu|wsMinimizeBox, uintptr(x), uintptr(y), uintptr(width), uintptr(height), 0, 0, instance, 0)
	if hwnd == 0 {
		return
	}

	// The Tany icon in the title bar and taskbar, and the logo in the step menu, from the icon built into the program.
	small, _, _ := pGetSystemMetrics.Call(smCxSmIcon)
	big, _, _ := pGetSystemMetrics.Call(smCxIcon)
	smallIcon, bigIcon := iconFromICO(assets.Icon, int(small)), iconFromICO(assets.Icon, int(big))
	if smallIcon == 0 || bigIcon == 0 {
		if exe, err := os.Executable(); err == nil {
			if icon, _, _ := pExtractIcon.Call(instance, uintptr(unsafe.Pointer(utf16(exe))), 0); icon > 1 {
				smallIcon, bigIcon = icon, icon
			}
		}
	}
	if smallIcon != 0 {
		pSendMessage.Call(hwnd, wmSetIcon, 0, smallIcon)
		pSendMessage.Call(hwnd, wmSetIcon, 1, bigIcon)
	}
	logo := iconFromICO(assets.Icon, int(px(logoAt96)))
	pink, _, _ := pCreateSolidBrush.Call(pinkBack)

	font := func(size, weight int, face string) uintptr {
		f, _, _ := pCreateFont.Call(uintptr(-int32(size*scale/96)), 0, 0, 0, uintptr(weight), 0, 0, 0, defaultCharset, 0, 0, clearTypeQuality, 0, uintptr(unsafe.Pointer(utf16(face))))
		return f
	}
	fonts := make([]uintptr, fCount)
	fonts[fHeading] = font(20, fontWeightSemi, "Segoe UI")
	fonts[fBody] = font(14, fontWeightNormal, "Segoe UI")
	fonts[fCode] = font(30, fontWeightBold, "Consolas")
	fonts[fValue] = font(14, fontWeightSemi, "Segoe UI")
	fonts[fKicker] = font(12, fontWeightSemi, "Segoe UI")
	fonts[fSmall] = font(12, fontWeightNormal, "Segoe UI")
	fonts[fStep] = font(13, fontWeightNormal, "Segoe UI")
	fonts[fStepNow] = font(13, fontWeightSemi, "Segoe UI")
	fonts[fNumber] = font(12, fontWeightBold, "Segoe UI")
	defer func() {
		for _, f := range fonts {
			if f != 0 {
				pDeleteObject.Call(f)
			}
		}
		if pink != 0 {
			pDeleteObject.Call(pink)
		}
		if logo != 0 {
			pDestroyIcon.Call(logo)
		}
	}()

	var client rect
	pGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&client)))
	child := func(class string, style uintptr, x, y, cx, cy uintptr, font uintptr, id uintptr) uintptr {
		h, _, _ := pCreateWindowEx.Call(0, uintptr(unsafe.Pointer(utf16(class))), uintptr(unsafe.Pointer(utf16(""))), wsChild|wsVisible|style,
			x, y, cx, cy, hwnd, id, instance, 0)
		pSendMessage.Call(h, wmSetFont, font, 1)
		return h
	}
	// The right side: from the step menu to the window's edge.
	left := px(menuWidthAt96 + contentPadAt96)
	wide := uintptr(client.right) - left - px(contentPadAt96)
	w.mu.Lock()
	w.hwnd, w.logo, w.scale, w.fonts, w.pink = hwnd, logo, scale, fonts, pink
	w.kicker = child("STATIC", ssLeft|ssNoPrefix, left, px(24), wide, px(18), fonts[fKicker], 0)
	w.heading = child("STATIC", ssLeft|ssNoPrefix, left, px(44), wide, px(30), fonts[fHeading], 0)
	w.body = child("STATIC", ssLeft|ssNoPrefix, left, px(82), wide, px(64), fonts[fBody], 0)
	w.wait = child("STATIC", ssLeft|ssNoPrefix, left+px(26), px(158), wide-px(26), px(36), fonts[fSmall], 0)
	w.code = child("STATIC", ssCenter|ssCenterImage|ssNoPrefix, left+px(6), px(boxTopAt96+4), px(codeWidthAt96-12), px(codeHeightAt96-8), fonts[fCode], 0)
	w.button = child("BUTTON", wsTabStop|bsOwnerDraw, uintptr(client.right)-px(contentPadAt96+buttonWidthAt96), uintptr(client.bottom)-px(22+buttonHeightAt96),
		px(buttonWidthAt96), px(buttonHeightAt96), fonts[fValue], buttonID)
	w.mu.Unlock()

	w.apply()
	pShowWindow.Call(hwnd, swShow)
	pSetForeground.Call(hwnd)

	var m winMsg
	for {
		r, _, _ := pGetMessage.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			return
		}
		if handled, _, _ := pIsDialogMessage.Call(hwnd, uintptr(unsafe.Pointer(&m))); handled != 0 {
			continue
		}
		pTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		pDispatchMessage.Call(uintptr(unsafe.Pointer(&m)))
	}
}

// pairPage is what the right side says at each step. The code and the waiting line show only when set. Nothing sits
// beside or above the button: "one time only" is at the foot of the step menu.
type pairPage struct {
	kicker, heading, body, code, button string
	waiting                             bool
}

func pairText(s PairState) pairPage {
	switch s.Step {
	case PairSignedIn:
		return pairPage{kicker: "Step 2 of 3", heading: "Confirm with the OTP",
			body:    "You are signed in. In your browser, press Send OTP, then enter the code sent to the shop owner's mobile.",
			button:  "Open Tany in browser",
			waiting: true}
	case PairCheckCode:
		return pairPage{kicker: "Step 2 of 3", heading: "Type this code in the browser",
			body:   "Tany is open on another device or network. To keep your shop safe, type this code there, then enter the OTP.",
			code:   s.Code,
			button: "Open Tany in browser"}
	case PairConnected:
		return pairPage{kicker: "Step 3 of 3", heading: "This computer is connected",
			body:   "That was the only time. From now on Tany Connect starts with Windows and syncs by itself, from the clock at the bottom right of the screen.",
			button: "Done"}
	case PairDenied:
		return pairPage{kicker: "Step 2 of 3", heading: "Not approved",
			body:   "Someone pressed \"This wasn't me\" in Tany, so this computer was not connected. Press Try again for a new approval page.",
			button: "Try again"}
	case PairOffline:
		return pairPage{heading: "Cannot reach Tany",
			body:   "Check that this computer is connected to the internet. Tany Connect keeps trying by itself.",
			button: "Try again"}
	}
	body := "Your browser has opened Tany. Sign in there with your shop owner account."
	if s.Renewed {
		body = "The last approval page expired, so a new one has opened. Sign in there with your shop owner account."
	}
	return pairPage{kicker: "Step 1 of 3", heading: "Sign in to Tany", body: body, button: "Open Tany in browser", waiting: true}
}

// The step menu: each step's name, a line under it, and how far along the owner is.
type stepMark int

const (
	stepTodo stepMark = iota
	stepNow
	stepDone
	stepFailed
)

var pairSteps = [3]struct{ title, sub string }{
	{"Sign in to Tany", "In your browser"},
	{"Confirm with OTP", "On the owner's mobile"},
	{"Connected", "Starts with Windows"},
}

func stepMarks(s PairState) [3]stepMark {
	switch s.Step {
	case PairSignedIn, PairCheckCode:
		return [3]stepMark{stepDone, stepNow, stepTodo}
	case PairConnected:
		return [3]stepMark{stepDone, stepDone, stepDone}
	case PairDenied:
		return [3]stepMark{stepDone, stepFailed, stepTodo}
	case PairOffline:
		return [3]stepMark{stepFailed, stepTodo, stepTodo}
	}
	return [3]stepMark{stepNow, stepTodo, stepTodo}
}

// shopRows is the box shown once connected: a label and a value per row. Older Tany versions send no shop: then only
// this computer's name. The box is painted, not made of controls, so it looks the same with every Windows control style.
func shopRows(s PairState) [][2]string {
	if s.Step != PairConnected {
		return nil
	}
	var rows [][2]string
	add := func(label, value string) {
		if value != "" {
			rows = append(rows, [2]string{label, value})
		}
	}
	if s.Shop != nil {
		add("Shop", s.Shop.Name)
		add("Online shop", strings.TrimSuffix(strings.TrimPrefix(strings.TrimPrefix(s.Shop.URL, "https://"), "http://"), "/"))
		add("Billing software", s.Shop.Software)
	}
	add("This computer", s.Computer)
	return rows
}

// apply shows the current state. Runs on the window's thread.
func (w *pairWindow) apply() {
	w.mu.Lock()
	s, hwnd := w.state, w.hwnd
	kicker, heading, body, wait, code, button := w.kicker, w.heading, w.body, w.wait, w.code, w.button
	w.mu.Unlock()
	if hwnd == 0 {
		return
	}
	p := pairText(s)
	waitText := ""
	if p.waiting {
		waitText = "Waiting for you in the browser. This window updates by itself."
	}
	for _, t := range []struct {
		h    uintptr
		text string
	}{{kicker, p.kicker}, {heading, p.heading}, {body, p.body}, {wait, waitText}, {code, p.code}, {button, p.button}} {
		pSetWindowText.Call(t.h, uintptr(unsafe.Pointer(utf16(t.text))))
	}
	showIf(wait, waitText != "")
	showIf(code, p.code != "")
	pInvalidateRect.Call(hwnd, 0, 1) // the step menu, the code's and the shop's boxes
	pInvalidateRect.Call(button, 0, 1)

	// The close box works only once the computer is connected.
	menu, _, _ := pGetSystemMenu.Call(hwnd, 0)
	flag := uintptr(mfGrayed)
	if s.Step == PairConnected {
		flag = mfEnabled
	}
	pEnableMenuItem.Call(menu, scClose, mfByCommand|flag)
	// New news (signed in, the code, connected) brings the window back up. A check update does not.
	if !s.CheckOnly && (s.Step == PairSignedIn || s.Step == PairCheckCode || s.Step == PairConnected) {
		if iconic, _, _ := pIsIconic.Call(hwnd); iconic != 0 {
			pShowWindow.Call(hwnd, swRestore)
		}
		pSetForeground.Call(hwnd)
	}
}

func showIf(h uintptr, show bool) {
	if show {
		pShowWindow.Call(h, swShow)
	} else {
		pShowWindow.Call(h, swHide)
	}
}

// painter draws with GDI at the window's scale. Positions are at 96 dpi.
type painter struct {
	dc    uintptr
	scale int
}

func (g painter) px(v int) uintptr { return uintptr(v * g.scale / 96) }

func (g painter) rect96(l, t, r, b int) rect {
	return rect{int32(g.px(l)), int32(g.px(t)), int32(g.px(r)), int32(g.px(b))}
}

func (g painter) fill(r rect, colour uintptr) {
	b, _, _ := pCreateSolidBrush.Call(colour)
	pFillRect.Call(g.dc, uintptr(unsafe.Pointer(&r)), b)
	pDeleteObject.Call(b)
}

// shape draws a circle (round) or a rounded box, filled with fill and edged with edge at width (0: no edge).
func (g painter) shape(round bool, l, t, r, b int, fill, edge uintptr, width, radius int) {
	brush, _, _ := pCreateSolidBrush.Call(fill)
	var pen uintptr
	if width > 0 {
		pen, _, _ = pCreatePen.Call(psSolid, g.px(width), edge)
	} else {
		pen, _, _ = pGetStockObject.Call(nullPen)
	}
	ob, _, _ := pSelectObject.Call(g.dc, brush)
	op, _, _ := pSelectObject.Call(g.dc, pen)
	if round {
		pEllipse.Call(g.dc, g.px(l), g.px(t), g.px(r), g.px(b))
	} else {
		pRoundRect.Call(g.dc, g.px(l), g.px(t), g.px(r), g.px(b), g.px(radius), g.px(radius))
	}
	pSelectObject.Call(g.dc, op)
	pSelectObject.Call(g.dc, ob)
	pDeleteObject.Call(brush)
	if width > 0 {
		pDeleteObject.Call(pen)
	}
}

// lines draws a line through the points (x, y pairs).
func (g painter) lines(colour uintptr, width int, pts ...int) {
	pen, _, _ := pCreatePen.Call(psSolid, g.px(width), colour)
	op, _, _ := pSelectObject.Call(g.dc, pen)
	pMoveToEx.Call(g.dc, g.px(pts[0]), g.px(pts[1]), 0)
	for i := 2; i+1 < len(pts); i += 2 {
		pLineTo.Call(g.dc, g.px(pts[i]), g.px(pts[i+1]))
	}
	pSelectObject.Call(g.dc, op)
	pDeleteObject.Call(pen)
}

func (g painter) text(s string, font, colour uintptr, r rect, format uintptr) {
	of, _, _ := pSelectObject.Call(g.dc, font)
	pSetTextColor.Call(g.dc, colour)
	pSetBkMode.Call(g.dc, bkTransparent)
	pDrawText.Call(g.dc, uintptr(unsafe.Pointer(utf16(s))), ^uintptr(0), uintptr(unsafe.Pointer(&r)), format|dtNoPrefix)
	pSelectObject.Call(g.dc, of)
}

// paint draws what the static controls cannot: the step menu on the left, and the boxes behind the code and the shop.
func (w *pairWindow) paint(hwnd uintptr) {
	var ps paintStruct
	dc, _, _ := pBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
	defer pEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
	if dc == 0 {
		return
	}
	w.mu.Lock()
	s, logo, scale, fonts := w.state, w.logo, w.scale, w.fonts
	w.mu.Unlock()
	if scale == 0 || len(fonts) < fCount {
		return
	}
	g := painter{dc: dc, scale: scale}
	var client rect
	pGetClientRect.Call(hwnd, uintptr(unsafe.Pointer(&client)))
	bottom := int(client.bottom) * 96 / scale // client size at 96 dpi
	right := int(client.right)*96/scale - contentPadAt96

	// The menu panel and its edge.
	g.fill(rect{0, 0, int32(g.px(menuWidthAt96)), client.bottom}, panelGrey)
	g.fill(rect{int32(g.px(menuWidthAt96)), 0, int32(g.px(menuWidthAt96 + 1)), client.bottom}, panelEdge)

	// The logo and what this window is for.
	if logo != 0 {
		pDrawIconEx.Call(dc, g.px(22), g.px(24), logo, g.px(logoAt96), g.px(logoAt96), 0, 0, diNormal)
	}
	g.text("Tany Connect", fonts[fStepNow], ink, g.rect96(58, 22, menuWidthAt96-8, 40), dtSingleLine)
	g.text("Connect this computer", fonts[fSmall], grey, g.rect96(58, 39, menuWidthAt96-8, 56), dtSingleLine)

	// The three steps.
	marks := stepMarks(s)
	const cx = 22 // the circles' left edge
	for i, step := range pairSteps {
		top := stepTopAt96 + i*stepPitchAt96
		mark := marks[i]
		if mark == stepNow || mark == stepFailed {
			g.shape(false, 10, top-10, menuWidthAt96-10, top+50, white, 0, 0, 10)
			g.fill(g.rect96(10, top-6, 13, top+46), tanyRed)
		}
		if i < len(pairSteps)-1 {
			colour := uintptr(lineGrey)
			if mark == stepDone {
				colour = tanyRed
			}
			g.lines(colour, 2, cx+circleAt96/2, top+circleAt96+6, cx+circleAt96/2, top+stepPitchAt96-6)
		}
		number := strconv.Itoa(i + 1)
		circle := g.rect96(cx, top, cx+circleAt96, top+circleAt96)
		titleFont, titleColour, subColour := fonts[fStep], uintptr(ink), uintptr(grey)
		switch mark {
		case stepDone:
			g.shape(true, cx, top, cx+circleAt96, top+circleAt96, tanyRed, 0, 0, 0)
			g.lines(white, 2, cx+7, top+12, cx+10, top+16, cx+17, top+8)
		case stepNow:
			g.shape(true, cx, top, cx+circleAt96, top+circleAt96, white, tanyRed, 2, 0)
			g.text(number, fonts[fNumber], tanyRed, circle, dtCenter|dtVCenter|dtSingleLine)
			titleFont = fonts[fStepNow]
		case stepFailed:
			g.shape(true, cx, top, cx+circleAt96, top+circleAt96, ink, 0, 0, 0)
			g.lines(white, 2, cx+8, top+8, cx+16, top+16)
			g.lines(white, 2, cx+16, top+8, cx+8, top+16)
			titleFont = fonts[fStepNow]
		default:
			g.shape(true, cx, top, cx+circleAt96, top+circleAt96, white, ringGrey, 1, 0)
			g.text(number, fonts[fNumber], greyLight, circle, dtCenter|dtVCenter|dtSingleLine)
			titleColour, subColour = greyLight, greyLight
		}
		g.text(step.title, titleFont, titleColour, g.rect96(cx+34, top+2, menuWidthAt96-14, top+20), dtSingleLine)
		g.text(step.sub, fonts[fSmall], subColour, g.rect96(cx+34, top+21, menuWidthAt96-14, top+50), dtWordBreak)
	}

	// At the foot of the menu.
	g.text("One time only. After this it connects by itself.", fonts[fSmall], grey, g.rect96(22, bottom-54, menuWidthAt96-14, bottom-14), dtWordBreak)

	// The right side: the code's pink box, the waiting mark, or the shop's box with its rows.
	left := menuWidthAt96 + contentPadAt96
	page := pairText(s)
	switch {
	case page.code != "":
		g.shape(false, left, boxTopAt96, left+codeWidthAt96, boxTopAt96+codeHeightAt96, pinkBack, 0, 0, 10)
	case page.waiting:
		g.spinner(left, 159)
	default:
		under := boxTopAt96
		if rows := shopRows(s); len(rows) > 0 {
			under = boxTopAt96 + boxPadAt96 + len(rows)*boxRowAt96 + boxPadAt96 - 4
			g.shape(false, left, boxTopAt96, right, under, white, boxBorder, 1, 10)
			for i, row := range rows {
				y := boxTopAt96 + boxPadAt96 - 4 + i*boxRowAt96
				g.text(row[0], fonts[fBody], grey, g.rect96(left+boxPadAt96, y, left+boxPadAt96+boxLabelAt96, y+boxRowAt96), dtSingleLine|dtVCenter)
				g.text(row[1], fonts[fValue], ink, g.rect96(left+boxPadAt96+boxLabelAt96, y, right-boxPadAt96, y+boxRowAt96), dtSingleLine|dtVCenter|dtEndEllipsis)
			}
		}
		if s.Step == PairConnected && s.Check != nil {
			g.check(*s.Check, fonts[fBody], left, under+14, right)
		}
	}
}

// check draws the billing software check under the shop's box: a mark, then the words. Red cross: not found. Red tick: in
// step. Spinner: still looking, or something for the owner to do in Tany.
func (g painter) check(c Check, font uintptr, left, top, right int) {
	colour := uintptr(ink)
	switch c.Level {
	case agent.OK:
		g.shape(true, left, top+1, left+16, top+17, tanyRed, 0, 0, 0)
		g.lines(white, 2, left+4, top+9, left+7, top+12, left+12, top+6)
	case agent.Bad:
		g.shape(true, left, top+1, left+16, top+17, tanyRed, 0, 0, 0)
		g.lines(white, 2, left+5, top+6, left+11, top+12)
		g.lines(white, 2, left+11, top+6, left+5, top+12)
		colour = tanyRed
	default:
		g.spinner(left, top+1)
	}
	g.text(c.Text, font, colour, g.rect96(left+26, top, right, top+80), dtWordBreak)
}

// spinner is a small still ring with a red arc: the window is waiting for the browser.
func (g painter) spinner(x, y int) {
	g.shape(true, x, y, x+16, y+16, white, lineGrey, 2, 0)
	pen, _, _ := pCreatePen.Call(psSolid, g.px(2), tanyRed)
	op, _, _ := pSelectObject.Call(g.dc, pen)
	pArc.Call(g.dc, g.px(x), g.px(y), g.px(x+16), g.px(y+16), g.px(x+16), g.px(y+8), g.px(x+8), g.px(y))
	pSelectObject.Call(g.dc, op)
	pDeleteObject.Call(pen)
}

// drawButton paints the one button in Tany's brand colour, darker while pressed.
func (w *pairWindow) drawButton(d *drawItemStruct) {
	w.mu.Lock()
	scale, fonts := w.scale, w.fonts
	w.mu.Unlock()
	if scale == 0 || len(fonts) < fCount {
		return
	}
	g := painter{dc: d.hdc, scale: scale}
	colour := uintptr(tanyRed)
	if d.itemState&odsSelected != 0 {
		colour = tanyRedDown
	}
	g.fill(d.item, white) // the corners show the window's white
	brush, _, _ := pCreateSolidBrush.Call(colour)
	pen, _, _ := pGetStockObject.Call(nullPen)
	ob, _, _ := pSelectObject.Call(d.hdc, brush)
	op, _, _ := pSelectObject.Call(d.hdc, pen)
	pRoundRect.Call(d.hdc, uintptr(d.item.left), uintptr(d.item.top), uintptr(d.item.right+1), uintptr(d.item.bottom+1), g.px(8), g.px(8))
	pSelectObject.Call(d.hdc, op)
	pSelectObject.Call(d.hdc, ob)
	pDeleteObject.Call(brush)
	if d.itemState&odsFocus != 0 {
		in := int32(g.px(3))
		edge, _, _ := pCreatePen.Call(psSolid, 1, focusRing)
		hollow, _, _ := pGetStockObject.Call(nullBrush)
		ob, _, _ = pSelectObject.Call(d.hdc, hollow)
		op, _, _ = pSelectObject.Call(d.hdc, edge)
		pRoundRect.Call(d.hdc, uintptr(d.item.left+in), uintptr(d.item.top+in), uintptr(d.item.right-in), uintptr(d.item.bottom-in), g.px(6), g.px(6))
		pSelectObject.Call(d.hdc, op)
		pSelectObject.Call(d.hdc, ob)
		pDeleteObject.Call(edge)
	}
	buf := make([]uint16, 128)
	n, _, _ := pGetWindowTextW.Call(d.hwndItem, uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	g.text(windows.UTF16ToString(buf[:n]), fonts[fValue], white, d.item, dtCenter|dtVCenter|dtSingleLine)
}

// iconFromICO makes an icon of the given size from an .ico file's best image (PNG images are fine on Vista and later).
// 0 if the file has none.
func iconFromICO(ico []byte, size int) uintptr {
	if len(ico) < 6 || size <= 0 {
		return 0
	}
	count := int(binary.LittleEndian.Uint16(ico[4:6]))
	best, bestSide := -1, 0
	for i := 0; i < count && 6+16*(i+1) <= len(ico); i++ {
		side := int(ico[6+16*i])
		if side == 0 {
			side = 256
		}
		// The smallest image at least as big as wanted, else the biggest there is.
		if best < 0 || (side >= size && (bestSide < size || side < bestSide)) || (bestSide < size && side > bestSide) {
			best, bestSide = i, side
		}
	}
	if best < 0 {
		return 0
	}
	entry := ico[6+16*best:]
	length, offset := binary.LittleEndian.Uint32(entry[8:12]), binary.LittleEndian.Uint32(entry[12:16])
	if int(offset)+int(length) > len(ico) || length == 0 {
		return 0
	}
	h, _, _ := pCreateIconFromRes.Call(uintptr(unsafe.Pointer(&ico[offset])), uintptr(length), 1, 0x00030000, uintptr(size), uintptr(size), 0)
	return h
}

func pairWndProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	w := activePair
	switch msg {
	case wmApp:
		if w != nil {
			w.apply()
		}
		return 0
	case wmPaint:
		if w != nil {
			w.paint(hwnd)
			return 0
		}
	case wmDrawItem:
		if w != nil && wParam == buttonID {
			w.drawButton(*(**drawItemStruct)(unsafe.Pointer(&lParam))) // lParam points at Windows' DRAWITEMSTRUCT
			return 1
		}
	case wmCommand:
		if w != nil && wParam&0xFFFF == buttonID {
			w.mu.Lock()
			s := w.state
			w.mu.Unlock()
			switch s.Step {
			case PairConnected:
				pDestroyWindow.Call(hwnd)
			case PairDenied, PairOffline:
				if w.onRetry != nil {
					go w.onRetry()
				}
			default:
				if w.onOpen != nil && s.URL != "" {
					go w.onOpen(s.URL)
				}
			}
		}
		return 0
	case wmCtlColorStatic:
		// Text on white; the step label and the code in Tany's colour, the code on its pink box.
		pSetBkMode.Call(wParam, bkTransparent)
		brush, _, _ := pGetStockObject.Call(whiteBrush)
		if w == nil {
			return brush
		}
		switch lParam {
		case w.kicker:
			pSetTextColor.Call(wParam, tanyRed)
		case w.code:
			pSetTextColor.Call(wParam, tanyRed)
			return w.pink
		case w.body:
			pSetTextColor.Call(wParam, inkSoft)
		case w.wait:
			pSetTextColor.Call(wParam, grey)
		default:
			pSetTextColor.Call(wParam, ink)
		}
		return brush
	case wmClose:
		// Until connected, closing would lose the code: minimise instead.
		if w != nil {
			w.mu.Lock()
			connected := w.state.Step == PairConnected
			w.mu.Unlock()
			if !connected {
				pShowWindow.Call(hwnd, swMinimize)
				return 0
			}
		}
		pDestroyWindow.Call(hwnd)
		return 0
	case wmDestroy:
		pPostQuitMessage.Call(0)
		return 0
	}
	r, _, _ := pDefWindowProc.Call(hwnd, msg, wParam, lParam)
	return r
}

// dpiScale is the screen's dots per inch (96 at 100%).
func dpiScale() int {
	dc, _, _ := pGetDC.Call(0)
	if dc == 0 {
		return 96
	}
	defer pReleaseDC.Call(0, dc)
	d, _, _ := pGetDeviceCaps.Call(dc, logPixelsY)
	if d < 72 {
		return 96
	}
	return int(d)
}
