// Package assets holds the icons built into the program (made by make_icons.py).
package assets

import _ "embed"

//go:embed tany.ico
var Icon []byte

//go:embed tany-off.ico
var IconOff []byte
