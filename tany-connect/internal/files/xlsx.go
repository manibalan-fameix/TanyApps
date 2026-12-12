package files

import (
	"archive/zip"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"
)

// readXLSX reads the first worksheet of an Excel workbook (.xlsx): an Office Open XML zip. Cells keep the text Excel stores:
// shared and inline strings as written, numbers as plain numbers ("420", "36.5"). Formats and formulas are ignored; a
// formula's last calculated value is used.
func readXLSX(file string) ([][]string, error) {
	z, err := zip.OpenReader(file)
	if err != nil {
		return nil, fmt.Errorf("could not open the Excel file: %w", err)
	}
	defer z.Close()
	parts := map[string]*zip.File{}
	for _, f := range z.File {
		parts[strings.TrimPrefix(f.Name, "/")] = f
	}
	shared, err := sharedStrings(parts["xl/sharedStrings.xml"])
	if err != nil {
		return nil, err
	}
	sheet := firstSheet(parts)
	if sheet == nil {
		return nil, errors.New("the Excel file has no worksheet")
	}
	return readSheet(sheet, shared)
}

func open(f *zip.File) (*xml.Decoder, io.Closer, error) {
	if f.UncompressedSize64 > maxBytes {
		return nil, nil, errors.New("the Excel file is too large")
	}
	r, err := f.Open()
	if err != nil {
		return nil, nil, err
	}
	return xml.NewDecoder(io.LimitReader(r, maxBytes)), r, nil
}

// firstSheet is the workbook's first sheet, by the workbook's own order, else sheet1.xml.
func firstSheet(parts map[string]*zip.File) *zip.File {
	var wb struct {
		Sheets []struct {
			ID string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
		} `xml:"sheets>sheet"`
	}
	var rels struct {
		Rel []struct {
			ID     string `xml:"Id,attr"`
			Target string `xml:"Target,attr"`
		} `xml:"Relationship"`
	}
	if decodeInto(parts["xl/workbook.xml"], &wb) == nil && decodeInto(parts["xl/_rels/workbook.xml.rels"], &rels) == nil && len(wb.Sheets) > 0 {
		for _, r := range rels.Rel {
			if r.ID != wb.Sheets[0].ID {
				continue
			}
			target := r.Target
			if strings.HasPrefix(target, "/") {
				target = strings.TrimPrefix(target, "/")
			} else {
				target = path.Join("xl", target)
			}
			if f := parts[target]; f != nil {
				return f
			}
		}
	}
	return parts["xl/worksheets/sheet1.xml"]
}

func decodeInto(f *zip.File, v any) error {
	if f == nil {
		return errors.New("missing")
	}
	d, c, err := open(f)
	if err != nil {
		return err
	}
	defer c.Close()
	return d.Decode(v)
}

// sharedStrings reads the workbook's string table: each <si> is plain <t> text or rich-text runs <r><t>…</t></r>.
func sharedStrings(f *zip.File) ([]string, error) {
	if f == nil {
		return nil, nil
	}
	d, c, err := open(f)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	var out []string
	var cur strings.Builder
	inSI, inT, phonetic := false, false, 0
	for {
		tok, err := d.Token()
		if err == io.EOF {
			return out, nil
		}
		if err != nil {
			return nil, fmt.Errorf("could not read the Excel file's text: %w", err)
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "si":
				inSI = true
				cur.Reset()
			case "rPh": // phonetic guides (Japanese): not part of the text
				phonetic++
			case "t":
				inT = inSI && phonetic == 0
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "si":
				inSI = false
				out = append(out, cur.String())
				if len(out) > MaxRows*maxCols {
					return nil, ErrTooMany
				}
			case "rPh":
				phonetic--
			case "t":
				inT = false
			}
		case xml.CharData:
			if inT {
				cur.Write(t)
			}
		}
	}
}

// readSheet reads <row><c r="B3" t="s"><v>4</v></c>… into rows, placing each cell in its column (rows may skip cells).
func readSheet(f *zip.File, shared []string) ([][]string, error) {
	d, c, err := open(f)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	var rows [][]string
	var row []string
	var cellType, cellRef string
	var value strings.Builder
	inValue, inRow := false, false
	col := 0
	for {
		tok, err := d.Token()
		if err == io.EOF {
			return rows, nil
		}
		if err != nil {
			return nil, fmt.Errorf("could not read the Excel sheet: %w", err)
		}
		switch t := tok.(type) {
		case xml.StartElement:
			switch t.Name.Local {
			case "row":
				inRow, row, col = true, nil, 0
			case "c":
				cellType, cellRef = "", ""
				for _, a := range t.Attr {
					switch a.Name.Local {
					case "t":
						cellType = a.Value
					case "r":
						cellRef = a.Value
					}
				}
				value.Reset()
			case "v", "t":
				inValue = inRow
			}
		case xml.EndElement:
			switch t.Name.Local {
			case "v", "t":
				inValue = false
			case "c":
				if i := columnIndex(cellRef); i >= 0 {
					col = i
				}
				text := value.String()
				if cellType == "s" {
					var n int
					if _, err := fmt.Sscan(text, &n); err == nil && n >= 0 && n < len(shared) {
						text = shared[n]
					} else {
						text = ""
					}
				} else if cellType == "b" {
					text = map[string]string{"1": "TRUE", "0": "FALSE"}[text]
				}
				if col < maxCols {
					for len(row) < col {
						row = append(row, "")
					}
					row = append(row, text)
				}
				col++
			case "row":
				inRow = false
				rows = append(rows, row)
				if len(rows) > MaxRows*2 {
					return nil, ErrTooMany
				}
			}
		case xml.CharData:
			if inValue {
				value.Write(t)
			}
		}
	}
}

// columnIndex is the zero-based column of a cell reference like "B3" (1) or "AA10" (26); -1 when there is none.
func columnIndex(ref string) int {
	n := 0
	letters := 0
	for _, r := range ref {
		if r >= 'A' && r <= 'Z' {
			n = n*26 + int(r-'A'+1)
			letters++
		} else {
			break
		}
	}
	if letters == 0 || letters > 3 {
		return -1
	}
	return n - 1
}
