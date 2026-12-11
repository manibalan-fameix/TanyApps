//go:build !windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

// Outside Windows, Tany Connect runs in the terminal only: for developers trying it against a local Tany.

func dataDir() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".tany-connect")
}

func exportDir() string {
	home, _ := os.UserHomeDir()
	return filepath.Join(home, "Documents", "Tany Connect")
}

func osDescription() string { return runtime.GOOS + " (development)" }

func fatal(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	os.Exit(1)
}

func restart(exe string) {
	cmd := exec.Command(exe, os.Args[1:]...)
	cmd.Stdout, cmd.Stderr, cmd.Stdin = os.Stdout, os.Stderr, os.Stdin
	_ = cmd.Start()
	os.Exit(0)
}

func openURL(url string) {
	if runtime.GOOS == "darwin" {
		_ = exec.Command("open", url).Start()
	}
}

func newUI(bool) UI { return &consoleUI{} }

// fromStore is false off Windows: there is no Microsoft Store copy.
func fromStore() bool { return false }
