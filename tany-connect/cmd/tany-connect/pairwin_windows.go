//go:build windows

package main

import (
	"encoding/binary"
	"os"
	"runtime"
	"strings"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"

	"tany.in/connect/assets"
)

// pairWindow is the "Connect this computer" window. It walks the owner through signing in to Tany in the browser, then
// shows the OTP step (or a code to type), and stays open (it can be minimised, not closed) until the computer is connected. Plain Win32,
// so it runs on Windows 7 to 11 without extra libraries.
type pairWindow struct {
	mu       sync.Mutex
	hwnd     uintptr
	starting bool
	state    PairState

	onOpen  func(url string) // "Open Tany in browser"
	onRetry func()           // "Try again"

	heading, body, code, note, button uintptr
	shopLabels, shopValues            uintptr    // the connected shop, in a box
	fonts                             [4]uintptr // heading, body, code, box values
	logo                              uintptr    // the Tany logo, drawn beside the heading
	scale                             int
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
	pShowWindow        = user32.NewProc("ShowWindow")
	pSetForeground     = user32.NewProc("SetForegroundWindow")
	pDestroyWindow     = user32.NewProc("DestroyWindow")
	pPostQuitMessage   = user32.NewProc("PostQuitMessage")
	pGetSystemMenu     = user32.NewProc("GetSystemMenu")
	pEnableMenuItem    = user32.NewProc("EnableMenuItem")
	pLoadCursor        = user32.NewProc("LoadCursorW")
	pGetSysColorBrush  = user32.NewProc("GetSysColorBrush")
	pGetSystemMetrics  = user32.NewProc("GetSystemMetrics")
	pGetDC             = user32.NewProc("GetDC")
	pReleaseDC         = user32.NewProc("ReleaseDC")
	pIsIconic          = user32.NewProc("IsIconic")
	pGetDeviceCaps     = gdi32.NewProc("GetDeviceCaps")
	pCreateFont        = gdi32.NewProc("CreateFontW")
	pDeleteObject      = gdi32.NewProc("DeleteObject")
	pSetTextColor      = gdi32.NewProc("SetTextColor")
	pSetBkMode         = gdi32.NewProc("SetBkMode")
	pExtractIcon       = shell32.NewProc("ExtractIconW")
	pCreateIconFromRes = user32.NewProc("CreateIconFromResourceEx")
	pDestroyIcon       = user32.NewProc("DestroyIcon")
	pDrawIconEx        = user32.NewProc("DrawIconEx")
	pBeginPaint        = user32.NewProc("BeginPaint")
	pEndPaint          = user32.NewProc("EndPaint")
	pInvalidateRect    = user32.NewProc("InvalidateRect")
	pGetStockObject    = gdi32.NewProc("GetStockObject")
	pCreateSolidBrush  = gdi32.NewProc("CreateSolidBrush")
	pCreatePen         = gdi32.NewProc("CreatePen")
	pSelectObject      = gdi32.NewProc("SelectObject")
	pEllipse           = gdi32.NewProc("Ellipse")
	pRoundRect         = gdi32.NewProc("RoundRect")
	pMoveToEx          = gdi32.NewProc("MoveToEx")
	pLineTo            = gdi32.NewProc("LineTo")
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
	bsDefPush     = 0x00000001
	ssLeft        = 0x00000000
	ssCenter      = 0x00000001
	ssNoPrefix    = 0x00000080

	wmDestroy        = 0x0002
	wmPaint          = 0x000F
	wmClose          = 0x0010
	wmSetFont        = 0x0030
	wmSetIcon        = 0x0080
	wmCommand        = 0x0111
	wmCtlColorStatic = 0x0138
	wmApp            = 0x8000
	scClose          = 0xF060
	mfByCommand      = 0x0000
	mfEnabled        = 0x0000
	mfGrayed         = 0x0001
	swHide           = 0
	swShow           = 5
	swRestore        = 9
	swMinimize       = 6
	colorBtnFace     = 15
	idcArrow         = 32512
	logPixelsY       = 90
	smCxScreen       = 0
	smCyScreen       = 1
	bkTransparent    = 1
	buttonID         = 101
	tanyRed          = 0x000B27E5 // #E5270B as COLORREF (0x00BBGGRR)
	white            = 0x00FFFFFF
	boxBorder        = 0x00DADADA
	labelGrey        = 0x00666666
	whiteBrush       = 0
	nullPen          = 8
	psSolid          = 0
	diNormal         = 3
	smCxIcon         = 11
	smCxSmIcon       = 49
	clearTypeQuality = 5
	defaultCharset   = 1
	fontWeightNormal = 400
	fontWeightSemi   = 600
	fontWeightBold   = 700
	windowClassName  = "TanyConnectPair"
	windowTitle      = "Tany Connect"
	windowWidthAt96  = 480
	windowHeightAt96 = 400
	contentLeftAt96  = 28
	contentWidthAt96 = 408
	iconAt96         = 40
	boxTopAt96       = 146
	boxHeightAt96    = 98
	boxPadAt96       = 16
	boxLabelAt96     = 124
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
		brush, _, _ := pGetSysColorBrush.Call(colorBtnFace)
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
	// The Tany icon in the title bar and taskbar, and the logo beside the heading, from the icon built into the program.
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
	logo := iconFromICO(assets.Icon, int(px(iconAt96)))
	defer func() {
		if logo != 0 {
			pDestroyIcon.Call(logo)
		}
	}()

	font := func(size, weight int, face string) uintptr {
		f, _, _ := pCreateFont.Call(uintptr(-int32(size*scale/96)), 0, 0, 0, uintptr(weight), 0, 0, 0, defaultCharset, 0, 0, clearTypeQuality, 0, uintptr(unsafe.Pointer(utf16(face))))
		return f
	}
	w.fonts = [4]uintptr{font(20, fontWeightSemi, "Segoe UI"), font(15, fontWeightNormal, "Segoe UI"), font(34, fontWeightBold, "Consolas"), font(15, fontWeightSemi, "Segoe UI")}
	defer func() {
		for _, f := range w.fonts {
			if f != 0 {
				pDeleteObject.Call(f)
			}
		}
	}()
	child := func(class string, style uintptr, x, y, cx, cy int, font uintptr, id uintptr) uintptr {
		h, _, _ := pCreateWindowEx.Call(0, uintptr(unsafe.Pointer(utf16(class))), uintptr(unsafe.Pointer(utf16(""))), wsChild|wsVisible|style,
			px(x), px(y), px(cx), px(cy), hwnd, id, instance, 0)
		pSendMessage.Call(h, wmSetFont, font, 1)
		return h
	}
	left, wide := contentLeftAt96, contentWidthAt96
	w.mu.Lock()
	w.hwnd, w.logo, w.scale = hwnd, logo, scale
	w.heading = child("STATIC", ssLeft|ssNoPrefix, left+iconAt96+12, 28, wide-iconAt96-12, 30, w.fonts[0], 0)
	w.body = child("STATIC", ssLeft|ssNoPrefix, left, 74, wide, 64, w.fonts[1], 0)
	w.code = child("STATIC", ssCenter|ssNoPrefix, left, 150, wide, 50, w.fonts[2], 0)
	w.shopLabels = child("STATIC", ssLeft|ssNoPrefix, left+boxPadAt96, boxTopAt96+10, boxLabelAt96, boxHeightAt96-16, w.fonts[1], 0)
	w.shopValues = child("STATIC", ssLeft|ssNoPrefix, left+boxPadAt96+boxLabelAt96, boxTopAt96+10, wide-2*boxPadAt96-boxLabelAt96, boxHeightAt96-16, w.fonts[3], 0)
	w.note = child("STATIC", ssLeft|ssNoPrefix, left, 252, wide, 40, w.fonts[1], 0)
	w.button = child("BUTTON", wsTabStop|bsDefPush, left, 296, 220, 34, w.fonts[1], buttonID)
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

// pairText is what the window says at each step: heading, body, the code (empty hides it), a note and the button.
func pairText(s PairState) (heading, body, code, note, button string) {
	switch s.Step {
	case PairSignedIn:
		return "Step 2 of 2: Enter the OTP",
			"You are signed in. In your browser, press Send OTP, then enter the code sent to the shop owner's mobile.",
			"",
			"One time only. After this Tany Connect connects by itself. This window updates by itself.",
			"Open Tany in browser"
	case PairCheckCode:
		return "Step 2 of 2: Type this code in the browser",
			"Tany is open on another device or network. To keep your shop safe, type this code there, then enter the OTP sent to your mobile.",
			s.Code,
			"One time only. After this Tany Connect connects by itself.",
			"Open Tany in browser"
	case PairConnected:
		return "This computer is connected",
			"That was the only time. From now on Tany Connect starts with Windows and syncs by itself: no codes, no OTP, no sign-in.",
			"", "It keeps running by the clock (bottom right of the screen). Next, in Tany, choose where online sales are booked.", "Done"
	case PairDenied:
		return "Not approved",
			"Someone pressed \"This wasn't me\" in Tany, so this computer was not connected.",
			"", "Press Try again to get a new approval page.", "Try again"
	case PairOffline:
		return "Cannot reach Tany",
			"Check that this computer is connected to the internet. Tany Connect keeps trying by itself.",
			"", "", "Try again"
	}
	body = "Step 1 of 2: Your browser has opened Tany. Sign in there with your shop owner account, then enter the OTP sent to your mobile."
	if s.Renewed {
		body = "Step 1 of 2: The last approval page expired, so here is a new one. Press Open Tany in browser and sign in with your shop owner account."
	}
	return "Connect this computer to your shop", body, "",
		"One time only. After this it connects by itself. This window updates by itself.", "Open Tany in browser"
}

// shopText is the box shown once connected: labels and values, one per line. Older Tany versions send no shop: then only
// this computer's name.
func shopText(s PairState) (labels, values string) {
	var l, v []string
	add := func(label, value string) {
		if value != "" {
			l, v = append(l, label), append(v, value)
		}
	}
	if s.Shop != nil {
		add("Shop", s.Shop.Name)
		add("Online shop", strings.TrimSuffix(strings.TrimPrefix(strings.TrimPrefix(s.Shop.URL, "https://"), "http://"), "/"))
		add("Billing software", s.Shop.Software)
	}
	add("This computer", s.Computer)
	return strings.Join(l, "\n"), strings.Join(v, "\n")
}

// apply shows the current state. Runs on the window's thread.
func (w *pairWindow) apply() {
	w.mu.Lock()
	s, hwnd := w.state, w.hwnd
	heading, body, code, note, button := w.heading, w.body, w.code, w.note, w.button
	shopLabels, shopValues := w.shopLabels, w.shopValues
	w.mu.Unlock()
	if hwnd == 0 {
		return
	}
	h, b, c, n, btn := pairText(s)
	for _, t := range []struct {
		h    uintptr
		text string
	}{{heading, h}, {body, b}, {code, c}, {note, n}, {button, btn}} {
		pSetWindowText.Call(t.h, uintptr(unsafe.Pointer(utf16(t.text))))
	}
	showIf(code, c != "")
	labels, values := "", ""
	if s.Step == PairConnected {
		labels, values = shopText(s)
	}
	pSetWindowText.Call(shopLabels, uintptr(unsafe.Pointer(utf16(labels))))
	pSetWindowText.Call(shopValues, uintptr(unsafe.Pointer(utf16(values))))
	showIf(shopLabels, labels != "")
	showIf(shopValues, labels != "")
	pInvalidateRect.Call(hwnd, 0, 1) // the logo or tick, and the box
	// The close box works only once the computer is connected.
	menu, _, _ := pGetSystemMenu.Call(hwnd, 0)
	flag := uintptr(mfGrayed)
	if s.Step == PairConnected {
		flag = mfEnabled
	}
	pEnableMenuItem.Call(menu, scClose, mfByCommand|flag)
	// New news (signed in, the code, connected) brings the window back up.
	if s.Step == PairSignedIn || s.Step == PairCheckCode || s.Step == PairConnected {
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

type rect struct{ left, top, right, bottom int32 }

type paintStruct struct {
	hdc       uintptr
	erase     int32
	paint     rect
	restore   int32
	incUpdate int32
	reserved  [32]byte
}

// paint draws what the static controls cannot: the Tany logo (a red tick once connected) and the white box around the shop.
func (w *pairWindow) paint(hwnd uintptr) {
	var ps paintStruct
	dc, _, _ := pBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
	defer pEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
	if dc == 0 {
		return
	}
	w.mu.Lock()
	s, logo, scale := w.state, w.logo, w.scale
	w.mu.Unlock()
	if scale == 0 {
		scale = 96
	}
	px := func(v int) uintptr { return uintptr(v * scale / 96) }
	left, top, size := contentLeftAt96, 22, iconAt96
	if s.Step == PairConnected {
		brush, _, _ := pCreateSolidBrush.Call(tanyRed)
		pen, _, _ := pGetStockObject.Call(nullPen)
		oldBrush, _, _ := pSelectObject.Call(dc, brush)
		oldPen, _, _ := pSelectObject.Call(dc, pen)
		pEllipse.Call(dc, px(left), px(top), px(left+size), px(top+size))
		tick, _, _ := pCreatePen.Call(psSolid, px(4), white)
		pSelectObject.Call(dc, tick)
		pMoveToEx.Call(dc, px(left+11), px(top+21), 0)
		pLineTo.Call(dc, px(left+17), px(top+27))
		pLineTo.Call(dc, px(left+29), px(top+14))
		pSelectObject.Call(dc, oldPen)
		pSelectObject.Call(dc, oldBrush)
		pDeleteObject.Call(tick)
		pDeleteObject.Call(brush)

		if labels, _ := shopText(s); labels != "" {
			fill, _, _ := pGetStockObject.Call(whiteBrush)
			border, _, _ := pCreatePen.Call(psSolid, px(1), boxBorder)
			oldBrush, _, _ = pSelectObject.Call(dc, fill)
			oldPen, _, _ = pSelectObject.Call(dc, border)
			pRoundRect.Call(dc, px(left), px(boxTopAt96), px(left+contentWidthAt96), px(boxTopAt96+boxHeightAt96), px(10), px(10))
			pSelectObject.Call(dc, oldPen)
			pSelectObject.Call(dc, oldBrush)
			pDeleteObject.Call(border)
		}
		return
	}
	if logo != 0 {
		pDrawIconEx.Call(dc, px(left), px(top), logo, px(size), px(size), 0, 0, diNormal)
	}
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
	case wmPaint:
		if w != nil {
			w.paint(hwnd)
			return 0
		}
	case wmCtlColorStatic:
		// The code in Tany red, on the window's own background; the shop on the white of its box.
		pSetBkMode.Call(wParam, bkTransparent)
		if w != nil && lParam == w.code {
			pSetTextColor.Call(wParam, tanyRed)
		}
		if w != nil && (lParam == w.shopLabels || lParam == w.shopValues) {
			if lParam == w.shopLabels {
				pSetTextColor.Call(wParam, labelGrey)
			}
			brush, _, _ := pGetStockObject.Call(whiteBrush)
			return brush
		}
		brush, _, _ := pGetSysColorBrush.Call(colorBtnFace)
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
