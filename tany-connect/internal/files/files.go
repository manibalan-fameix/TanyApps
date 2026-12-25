// Package files reads stock reports that billing software (Busy, Marg and others) saves into a folder: the newest Excel
// (.xlsx) or CSV file, as rows of text. Tany finds the headings and columns; this only turns a file into rows.
package files

import (
	"bytes"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

// Limits match what Tany accepts in one report.
const (
	MaxRows  = 20000
	maxCols  = 80
	maxCell  = 500
	maxBytes = 100 << 20 // a report file, or one part of an .xlsx, larger than this is refused
)

// ErrOldExcel is an .xls file: the old Excel format, which is not read. Owners save as .xlsx or CSV instead.
var ErrOldExcel = errors.New("this is an old Excel file (.xls). Save the report as Excel Workbook (.xlsx) or CSV instead")

// ErrTooMany is a report with more rows than Tany reads at once.
var ErrTooMany = fmt.Errorf("the report has more than %d rows", MaxRows)

// Report is a file found in the export folder.
type Report struct {
	Path     string
	Name     string
	Size     int64
	Modified time.Time
}

// Key changes whenever the file is saved again.
func (r Report) Key() string {
	return fmt.Sprintf("%s|%d|%d", r.Name, r.Size, r.Modified.UnixNano())
}

var readable = map[string]bool{".xlsx": true, ".csv": true, ".txt": true, ".tsv": true, ".xls": true}

// Newest is the most recently saved report in dir, or nil when there is none. Excel's lock files (~$…), hidden files and
// folders are skipped.
func Newest(dir string) (*Report, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var best *Report
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || strings.HasPrefix(name, "~$") || strings.HasPrefix(name, ".") || !readable[strings.ToLower(filepath.Ext(name))] {
			continue
		}
		info, err := e.Info()
		if err != nil || info.Size() == 0 {
			continue
		}
		if best == nil || info.ModTime().After(best.Modified) {
			best = &Report{Path: filepath.Join(dir, name), Name: name, Size: info.Size(), Modified: info.ModTime()}
		}
	}
	return best, nil
}

// Read turns a report into rows of text. Empty rows are dropped; long rows and cells are cut to what Tany accepts.
func Read(path string) ([][]string, error) {
	var rows [][]string
	var err error
	switch strings.ToLower(filepath.Ext(path)) {
	case ".xls":
		return nil, ErrOldExcel
	case ".xlsx":
		rows, err = readXLSX(path)
	default:
		rows, err = readCSV(path)
	}
	if err != nil {
		return nil, err
	}
	return tidy(rows)
}

func tidy(rows [][]string) ([][]string, error) {
	out := make([][]string, 0, len(rows))
	for _, r := range rows {
		empty := true
		for i, c := range r {
			c = strings.TrimSpace(c)
			if len(c) > maxCell {
				c = cut(c, maxCell)
			}
			r[i] = c
			if c != "" {
				empty = false
			}
		}
		if empty {
			continue
		}
		if len(r) > maxCols {
			r = r[:maxCols]
		}
		if len(out) == MaxRows {
			return nil, ErrTooMany
		}
		out = append(out, r)
	}
	return out, nil
}

// cut shortens s to at most n bytes without splitting a character.
func cut(s string, n int) string {
	for n > 0 && !utf8.RuneStart(s[n]) {
		n--
	}
	return s[:n]
}

// ── CSV ──────────────────────────────────────────────────────────────────────

func readCSV(path string) ([][]string, error) {
	raw, err := readLimited(path)
	if err != nil {
		return nil, err
	}
	text := decodeText(raw)
	r := csv.NewReader(strings.NewReader(text))
	r.Comma = sniffSeparator(text)
	r.FieldsPerRecord = -1
	r.LazyQuotes = true
	var rows [][]string
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("could not read the CSV: %w", err)
		}
		rows = append(rows, rec)
		if len(rows) > MaxRows*2 {
			return nil, ErrTooMany
		}
	}
	return rows, nil
}

func readLimited(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if len(b) > maxBytes {
		return nil, errors.New("the file is too large")
	}
	return b, nil
}

// decodeText reads UTF-8 (with or without BOM), UTF-16 with a BOM, or, failing those, Windows-1252, which older Indian
// billing software still writes.
func decodeText(b []byte) string {
	switch {
	case bytes.HasPrefix(b, []byte{0xEF, 0xBB, 0xBF}):
		return string(b[3:])
	case bytes.HasPrefix(b, []byte{0xFF, 0xFE}):
		return utf16Text(b[2:], false)
	case bytes.HasPrefix(b, []byte{0xFE, 0xFF}):
		return utf16Text(b[2:], true)
	case utf8.Valid(b):
		return string(b)
	}
	var s strings.Builder
	for _, c := range b {
		if c >= 0x80 && c < 0xA0 && cp1252[c-0x80] != 0 {
			s.WriteRune(cp1252[c-0x80])
		} else {
			s.WriteRune(rune(c))
		}
	}
	return s.String()
}

func utf16Text(b []byte, bigEndian bool) string {
	units := make([]uint16, 0, len(b)/2)
	for i := 0; i+1 < len(b); i += 2 {
		if bigEndian {
			units = append(units, uint16(b[i])<<8|uint16(b[i+1]))
		} else {
			units = append(units, uint16(b[i])|uint16(b[i+1])<<8)
		}
	}
	return string(utf16.Decode(units))
}

// Windows-1252 characters 0x80–0x9F (0 where undefined).
var cp1252 = [32]rune{'€', 0, '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', 0, 'Ž', 0, 0, '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', 0, 'ž', 'Ÿ'}

// sniffSeparator picks comma, semicolon or tab, whichever the first lines use most.
func sniffSeparator(text string) rune {
	lines := strings.SplitN(text, "\n", 12)
	best, most := ',', -1
	for _, sep := range []rune{',', '\t', ';'} {
		n := 0
		for _, l := range lines {
			n += strings.Count(l, string(sep))
		}
		if n > most {
			best, most = sep, n
		}
	}
	return best
}
