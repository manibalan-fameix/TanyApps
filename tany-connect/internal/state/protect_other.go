//go:build !windows

package state

// Outside Windows (developers trying it against a local Tany) the key is kept as is, in a file only this user can read.
func protect(plain []byte) ([]byte, error)    { return append([]byte(nil), plain...), nil }
func unprotect(sealed []byte) ([]byte, error) { return append([]byte(nil), sealed...), nil }
