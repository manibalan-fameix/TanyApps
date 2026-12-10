package files

import (
	"archive/zip"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func write(t *testing.T, dir, name string, data []byte, at time.Time) string {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, data, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(p, at, at); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestNewestSkipsLockFilesAndOtherTypes(t *testing.T) {
	dir := t.TempDir()
	base := time.Date(2026, 12, 10, 10, 0, 0, 0, time.UTC)
	write(t, dir, "stock-old.csv", []byte("a"), base)
	write(t, dir, "stock-new.xlsx", []byte("a"), base.Add(time.Hour))
	write(t, dir, "~$stock-new.xlsx", []byte("a"), base.Add(2*time.Hour))
	write(t, dir, "notes.pdf", []byte("a"), base.Add(3*time.Hour))
	write(t, dir, "empty.csv", nil, base.Add(4*time.Hour))
	r, err := Newest(dir)
	if err != nil || r == nil || r.Name != "stock-new.xlsx" {
		t.Fatalf("newest: %+v %v", r, err)
	}
	if none, _ := Newest(t.TempDir()); none != nil {
		t.Fatal("found a report in an empty folder")
	}
}

func TestReadsCSVInEveryEncoding(t *testing.T) {
	dir := t.TempDir()
	want := [][]string{{"Item Name", "Closing Stock", "Rate"}, {"Café Rice, 5kg", "36 Bag", "420"}}
	cases := map[string][]byte{
		"utf8.csv":  []byte("Item Name,Closing Stock,Rate\r\n\"Café Rice, 5kg\",36 Bag,420\r\n,,\r\n"),
		"bom.csv":   append([]byte{0xEF, 0xBB, 0xBF}, []byte("Item Name;Closing Stock;Rate\n\"Café Rice, 5kg\";36 Bag;420\n")...),
		"ansi.csv":  []byte("Item Name\tClosing Stock\tRate\n\"Caf\xe9 Rice, 5kg\"\t36 Bag\t420\n"),
		"utf16.txt": utf16LE("Item Name\tClosing Stock\tRate\r\n\"Café Rice, 5kg\"\t36 Bag\t420\r\n"),
	}
	for name, data := range cases {
		rows, err := Read(write(t, dir, name, data, time.Now()))
		if err != nil || !reflect.DeepEqual(rows, want) {
			t.Errorf("%s: %q %v", name, rows, err)
		}
	}
}

func utf16LE(s string) []byte {
	out := []byte{0xFF, 0xFE}
	for _, r := range s {
		out = append(out, byte(r), byte(r>>8))
	}
	return out
}

func TestReadsXLSX(t *testing.T) {
	p := filepath.Join(t.TempDir(), "stock.xlsx")
	f, _ := os.Create(p)
	z := zip.NewWriter(f)
	add := func(name, body string) {
		w, _ := z.Create(name)
		_, _ = w.Write([]byte(body))
	}
	add("xl/workbook.xml", `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Stock" sheetId="1" r:id="rId7"/></sheets></workbook>`)
	add("xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="worksheet" Target="worksheets/stock.xml"/></Relationships>`)
	add("xl/sharedStrings.xml", `<sst><si><t>Item Name</t></si><si><t>Closing Stock</t></si><si><r><t>Sona </t></r><r><t>Rice &amp; Co</t></r></si><si><t>Rate</t></si></sst>`)
	add("xl/worksheets/stock.xml", `<worksheet><sheetData>`+
		`<row r="1"><c r="A1" t="inlineStr"><is><t>Stock Status</t></is></c></row>`+
		`<row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="D3" t="s"><v>3</v></c></row>`+
		`<row r="4"><c r="A4" t="s"><v>2</v></c><c r="B4"><f>SUM(X1)</f><v>36.5</v></c><c r="D4"><v>420</v></c></row>`+
		`</sheetData></worksheet>`)
	add("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row><c><v>wrong sheet</v></c></row></sheetData></worksheet>`)
	_ = z.Close()
	_ = f.Close()

	rows, err := Read(p)
	want := [][]string{{"Stock Status"}, {"Item Name", "Closing Stock", "", "Rate"}, {"Sona Rice & Co", "36.5", "", "420"}}
	if err != nil || !reflect.DeepEqual(rows, want) {
		t.Fatalf("xlsx: %q %v", rows, err)
	}
}

func TestOldExcelAndColumnLetters(t *testing.T) {
	if _, err := Read(write(t, t.TempDir(), "stock.xls", []byte("x"), time.Now())); err != ErrOldExcel {
		t.Fatalf("xls: %v", err)
	}
	for ref, want := range map[string]int{"A1": 0, "B3": 1, "Z9": 25, "AA10": 26, "": -1, "12": -1} {
		if got := columnIndex(ref); got != want {
			t.Errorf("%s: %d", ref, got)
		}
	}
}
