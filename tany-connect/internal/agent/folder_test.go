package agent

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"tany.in/connect/internal/tany"
)

func folderSetup(t *testing.T) (*Agent, *fakeTally, *fakeTany, *time.Time, string) {
	a, ft, fy, now := setup(t)
	dir := filepath.Join(t.TempDir(), "Tany Connect")
	a.Folder = dir
	fy.answer.Settings = tany.Settings{Software: "busy", Reader: "folder", PullItems: true}
	return a, ft, fy, now, dir
}

func saveReport(t *testing.T, dir, name, body string, at time.Time) {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(p, at, at); err != nil {
		t.Fatal(err)
	}
}

func TestFolderSoftwareSendsEachNewReportOnce(t *testing.T) {
	a, ft, fy, now, dir := folderSetup(t)
	ctx := context.Background()

	// First round: still set up for Tally from before; Tany's answer switches it to the folder, which it makes.
	if _, err := a.Step(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dir); err != nil {
		t.Fatalf("folder not made: %v", err)
	}
	if st := a.Status(); st.Level != Warn || !strings.Contains(st.Text, "Waiting for a stock report") || st.Folder != dir {
		t.Fatalf("status: %+v", st)
	}
	if _, err := a.Step(ctx); err != nil {
		t.Fatal(err)
	}
	if d := fy.checkin[1]; d.ExportFolder != dir || !d.Reachable || d.Company != nil {
		t.Fatalf("detected: %+v", d)
	}

	saveReport(t, dir, "stock.csv", "Item Name,Closing Stock\nRice,36\n", now.Add(-time.Minute))
	*now = now.Add(time.Second)
	if _, err := a.Step(ctx); err != nil {
		t.Fatal(err)
	}
	if len(fy.rowsSent) != 1 || fy.rowsSent[0].name != "stock.csv" || len(fy.rowsSent[0].rows) != 2 {
		t.Fatalf("sent: %+v", fy.rowsSent)
	}
	if st := a.Status(); st.Level != OK {
		t.Fatalf("status: %+v", st)
	}
	// Same file: not sent again. Tally is never asked.
	if _, err := a.Step(ctx); err != nil || len(fy.rowsSent) != 1 {
		t.Fatalf("resent: %d %v", len(fy.rowsSent), err)
	}
	if ft.posted != nil || len(fy.pushed) != 0 {
		t.Fatal("folder software touched Tally")
	}
	if d := fy.checkin[len(fy.checkin)-1]; d.LastFile == nil || d.LastFile.Name != "stock.csv" || d.LastFile.Rows != 2 {
		t.Fatalf("last file: %+v", d.LastFile)
	}

	// A newer report is sent; one being saved this second waits a round.
	saveReport(t, dir, "stock2.csv", "Item Name,Closing Stock\nRice,30\n", *now)
	if _, err := a.Step(ctx); err != nil || len(fy.rowsSent) != 1 {
		t.Fatalf("sent while saving: %d %v", len(fy.rowsSent), err)
	}
	*now = now.Add(10 * time.Second)
	if _, err := a.Step(ctx); err != nil || len(fy.rowsSent) != 2 || fy.rowsSent[1].name != "stock2.csv" {
		t.Fatalf("newer: %+v %v", fy.rowsSent, err)
	}
}

func TestFolderReportsProblemsWithoutRetryingTheSameFile(t *testing.T) {
	a, _, fy, now, dir := folderSetup(t)
	ctx := context.Background()
	_, _ = a.Step(ctx) // switches to the folder and makes it

	saveReport(t, dir, "stock.xls", "old excel", now.Add(-time.Minute))
	_, _ = a.Step(ctx)
	_, _ = a.Step(ctx)
	if d := fy.checkin[len(fy.checkin)-1]; d.Problem == nil || !strings.Contains(*d.Problem, ".xlsx") {
		t.Fatalf("problem: %+v", d)
	}
	if len(fy.rowsSent) != 0 {
		t.Fatal("sent an unreadable file")
	}

	// Tany cannot read the next one: the tray says why; it is not sent again until saved again.
	fy.rowsErr = &tany.APIError{Status: 422, Message: "stock.csv: Tany could not find the headings in this file."}
	saveReport(t, dir, "stock.csv", "just,words\n", now.Add(-time.Second*30))
	_, _ = a.Step(ctx)
	if st := a.Status(); st.Level != Warn || !strings.Contains(st.Text, "headings") {
		t.Fatalf("status: %+v", st)
	}
	fy.rowsErr = nil
	_, _ = a.Step(ctx)
	if len(fy.rowsSent) != 0 {
		t.Fatal("retried a file Tany could not read")
	}

	// An old report: sent, and the owner is told it is out of date.
	_ = os.Remove(filepath.Join(dir, "stock.xls"))
	saveReport(t, dir, "stock.csv", "Item Name,Closing Stock\nRice,36\n", now.Add(-72*time.Hour))
	_, _ = a.Step(ctx)
	if len(fy.rowsSent) != 1 {
		t.Fatal("old report not sent")
	}
	if st := a.Status(); st.Level != Warn || !strings.Contains(st.Text, "3 days ago") {
		t.Fatalf("stale status: %+v", st)
	}
}
