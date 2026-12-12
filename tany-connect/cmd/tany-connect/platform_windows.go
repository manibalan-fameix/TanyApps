//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const runKey = `Software\Microsoft\Windows\CurrentVersion\Run`
const runValue = "Tany Connect"

var instance windows.Handle

var getPackageFamily = windows.NewLazySystemDLL("kernel32.dll").NewProc("GetCurrentPackageFamilyName")

// storePackage is the Microsoft Store package family name when this copy was installed from the Store, else "". Windows 7
// and 8 have no such function, and copies from the installer run outside any package.
func storePackage() string {
	if getPackageFamily.Find() != nil {
		return ""
	}
	var n uint32
	const insufficientBuffer = 122
	if r, _, _ := getPackageFamily.Call(uintptr(unsafe.Pointer(&n)), 0); r != insufficientBuffer || n == 0 {
		return "" // APPMODEL_ERROR_NO_PACKAGE: not installed from the Store
	}
	buf := make([]uint16, n)
	if r, _, _ := getPackageFamily.Call(uintptr(unsafe.Pointer(&n)), uintptr(unsafe.Pointer(&buf[0]))); r != 0 {
		return ""
	}
	return windows.UTF16ToString(buf)
}

// fromStore says whether this copy came from the Microsoft Store: the Store then updates it and starts it with Windows.
func fromStore() bool { return storePackage() != "" }

func dataDir() string {
	// A Store copy keeps its data in its package's own LocalState folder: a real folder that Notepad and Explorer can open too
	// (writes to %APPDATA% from a Store app are redirected out of their sight).
	if pkg := storePackage(); pkg != "" {
		if local, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0); err == nil {
			return filepath.Join(local, "Packages", pkg, "LocalState")
		}
	}
	dir, err := os.UserConfigDir() // %APPDATA%
	if err != nil {
		dir = os.TempDir()
	}
	return filepath.Join(dir, "Tany Connect")
}

// exportDir is where Busy, Marg and other software save stock reports for Tany Connect: "Tany Connect" in Documents.
func exportDir() string {
	docs, err := windows.KnownFolderPath(windows.FOLDERID_Documents, 0)
	if err != nil {
		home, _ := os.UserHomeDir()
		docs = filepath.Join(home, "Documents")
	}
	return filepath.Join(docs, "Tany Connect")
}

// osDescription names the Windows version the way people say it: "Windows 7", "Windows 10 (build 19045)".
func osDescription() string {
	v := windows.RtlGetVersion()
	name := fmt.Sprintf("Windows %d.%d", v.MajorVersion, v.MinorVersion)
	switch {
	case v.MajorVersion == 6 && v.MinorVersion == 1:
		name = "Windows 7"
	case v.MajorVersion == 6 && v.MinorVersion == 2:
		name = "Windows 8"
	case v.MajorVersion == 6 && v.MinorVersion == 3:
		name = "Windows 8.1"
	case v.MajorVersion == 10 && v.BuildNumber >= 22000:
		name = "Windows 11"
	case v.MajorVersion == 10:
		name = "Windows 10"
	}
	return fmt.Sprintf("%s (build %d)", name, v.BuildNumber)
}

func messageBox(title, text string, flags uint32) {
	t, _ := windows.UTF16PtrFromString(title)
	m, _ := windows.UTF16PtrFromString(text)
	_, _ = windows.MessageBox(0, m, t, flags|windows.MB_SETFOREGROUND|windows.MB_TOPMOST)
}

func fatal(msg string) {
	messageBox("Tany Connect", msg, windows.MB_ICONERROR)
	os.Exit(1)
}

func openURL(url string) {
	verb, _ := windows.UTF16PtrFromString("open")
	target, _ := windows.UTF16PtrFromString(url)
	_ = windows.ShellExecute(0, verb, target, nil, nil, windows.SW_SHOWNORMAL)
}

// singleInstance is false when Tany Connect is already running for this user.
func singleInstance() bool {
	name, _ := windows.UTF16PtrFromString(`Local\TanyConnectSingleInstance`)
	h, err := windows.CreateMutex(nil, false, name)
	if err == windows.ERROR_ALREADY_EXISTS {
		if h != 0 {
			_ = windows.CloseHandle(h)
		}
		return false
	}
	instance = h
	return true
}

func restart(exe string) {
	if instance != 0 {
		_ = windows.CloseHandle(instance)
	}
	_ = exec.Command(exe).Start()
	os.Exit(0)
}

// startsWithWindows says whether Tany Connect is in this user's startup list.
func startsWithWindows(exe string) bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	v, _, err := k.GetStringValue(runValue)
	return err == nil && v != ""
}

func setStartsWithWindows(exe string, on bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	if on {
		return k.SetStringValue(runValue, `"`+exe+`"`)
	}
	if err := k.DeleteValue(runValue); err != nil && err != registry.ErrNotExist {
		return err
	}
	return nil
}

func newUI(console bool) UI {
	if console {
		return &consoleUI{}
	}
	return &trayUI{}
}
