package agent

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"tany.in/connect/internal/files"
	"tany.in/connect/internal/tany"
)

// Busy, Marg and other billing software have no connection Tany Connect can talk to, so they save a stock report (Excel or
// CSV) into a folder, by hand or on a schedule, and Tany Connect sends the newest one to Tany whenever it changes. Tany
// finds the headings and reads the items. Stock only: online orders are billed in that software by the shop.

const (
	// settleFor: a file saved this recently may still be being written; it is read next round.
	settleFor = 5 * time.Second
	// staleAfter: an older newest report means online stock may be out of date, and the owner is told.
	staleAfter = 24 * time.Hour
)

// folder is the export folder in use: the owner's choice in Tany, else Tany Connect's own.
func (a *Agent) folder() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	if f := str(a.settings.ExportFolder); f != "" {
		return f
	}
	return a.Folder
}

// detectFolder is the check-in report for export-folder software: the folder, whether it can be opened, the last report
// read, and any problem for the owner.
func (a *Agent) detectFolder() tany.Detected {
	a.stockNote = ""
	dir := a.folder()
	d := tany.Detected{ExportFolder: dir, LastFile: a.lastFile, ItemCount: a.itemCount}
	if dir != "" && dir == a.Folder {
		_ = os.MkdirAll(dir, 0o755)
	}
	if info, err := os.Stat(dir); err == nil && info.IsDir() {
		d.Reachable = true
	}
	if a.fileNote != "" {
		note := a.fileNote
		d.Problem = &note
	}
	return d
}

func (a *Agent) stepFolder(ctx context.Context, poll time.Duration, s tany.Settings, force bool) (time.Duration, error) {
	dir := a.folder()
	if dir != "" && dir == a.Folder {
		_ = os.MkdirAll(dir, 0o755) // Tany Connect's own folder, ready for the first report
	}
	if !s.PullItems {
		a.setStatus(Warn, "Reading stock is switched off in Tany", true)
		return poll, nil
	}
	report, err := files.Newest(dir)
	if err != nil {
		a.setStatus(Bad, "Cannot open the folder "+dir, false)
		return poll, nil
	}
	if report == nil {
		a.fileNote, a.fileWarn = "", ""
		a.setStatus(Warn, "Waiting for a stock report in "+dir, false)
		return poll, nil
	}
	if a.now().Sub(report.Modified) < settleFor {
		return poll, nil // still being saved
	}

	if force || report.Key() != a.fileSent {
		if err := a.sendReport(ctx, report); err != nil {
			if errors.Is(err, tany.ErrRemoved) {
				return poll, err
			}
			a.setStatus(Bad, "Could not send stock: "+short(err), false)
			return poll, err
		}
	}

	switch age := a.now().Sub(report.Modified); {
	case a.fileWarn != "":
		a.setStatus(Warn, a.fileWarn, true)
	case a.fileNote != "":
		a.setStatus(Warn, a.fileNote, true)
	case age > staleAfter:
		a.fileNote = fmt.Sprintf("The newest stock report in %s, %s, was saved %s ago. Save a new one so online stock stays right.", dir, report.Name, roughly(age))
		a.setStatus(Warn, a.fileNote, true)
	default:
		a.setStatus(OK, "Connected. Online stock follows the reports saved in "+dir, true)
	}
	return poll, nil
}

// sendReport reads one report and sends its rows. A report that cannot be read, here or by Tany, is not tried again until it
// is saved again: the owner is told why.
func (a *Agent) sendReport(ctx context.Context, report *files.Report) error {
	key := report.Key()
	rows, err := files.Read(report.Path)
	if err != nil {
		a.fileSent, a.fileWarn = key, ""
		a.fileNote = fmt.Sprintf("Could not read %s: %s.", report.Name, err)
		a.logf("reading %s failed: %v", report.Path, err)
		return nil
	}
	res, err := a.Tany.PushRows(ctx, report.Name, report.Modified, rows)
	var api *tany.APIError
	if errors.As(err, &api) && api.Status == 422 {
		a.fileSent, a.fileNote = key, ""
		a.fileWarn = api.Message
		a.logf("Tany could not read %s: %s", report.Name, api.Message)
		return nil
	}
	if err != nil {
		return err
	}
	a.fileSent, a.fileNote, a.fileWarn = key, "", ""
	a.lastFile = &tany.FileSeen{Name: report.Name, At: report.Modified, Rows: len(rows)}
	count := res.Read
	a.itemCount = &count
	a.logf("sent %s (%d rows): %d item(s) read, %d updated, %d not matched yet", report.Name, len(rows), res.Read, res.Updated, res.Unmatched)
	return nil
}

func roughly(d time.Duration) string {
	if d >= 48*time.Hour {
		return fmt.Sprintf("%d days", int(d.Hours()/24))
	}
	return fmt.Sprintf("%d hours", int(d.Hours()))
}
