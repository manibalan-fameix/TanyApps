// Package tany is Tany's API as Tany Connect uses it: pairing, check-ins, items and orders. Every call goes out from the
// shop computer over HTTPS; nothing ever connects in.
package tany

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

// ErrRemoved means Tany no longer accepts this computer's key: the owner removed it, or switched software.
var ErrRemoved = errors.New("this computer was removed from the shop in Tany")

// Client calls Tany. Token is the computer's key, empty until paired.
type Client struct {
	Base      string
	Token     string
	UserAgent string
	// FallbackRoots is a PEM bundle used only if Windows does not trust Tany's certificate (old Windows 7 root stores).
	FallbackRoots string

	mu       sync.Mutex
	http     *http.Client
	fallback bool
}

func (c *Client) client() *http.Client {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.http == nil {
		c.http = &http.Client{Timeout: 45 * time.Second}
	}
	return c.http
}

// useFallbackRoots switches to the bundled roots, once, when the system's roots fail. Never weakens verification.
func (c *Client) useFallbackRoots() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.fallback || c.FallbackRoots == "" {
		return false
	}
	pem, err := os.ReadFile(c.FallbackRoots)
	if err != nil {
		return false
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(pem) {
		return false
	}
	c.http = &http.Client{Timeout: 45 * time.Second, Transport: &http.Transport{Proxy: http.ProxyFromEnvironment, TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12}}}
	c.fallback = true
	return true
}

// APIError is an answer Tany gave with an error status.
type APIError struct {
	Status  int
	Code    string
	Message string
}

func (e *APIError) Error() string {
	if e.Message != "" {
		return fmt.Sprintf("tany %d: %s", e.Status, e.Message)
	}
	return fmt.Sprintf("tany %d: %s", e.Status, e.Code)
}

func (c *Client) do(ctx context.Context, method, path string, in, out any) error {
	var body []byte
	if in != nil {
		var err error
		if body, err = json.Marshal(in); err != nil {
			return err
		}
	}
	send := func() (*http.Response, error) {
		req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(c.Base, "/")+path, bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("User-Agent", c.UserAgent)
		if c.Token != "" {
			req.Header.Set("Authorization", "Bearer "+c.Token)
		}
		return c.client().Do(req)
	}
	res, err := send()
	var unknown x509.UnknownAuthorityError
	if err != nil && errors.As(err, &unknown) && c.useFallbackRoots() {
		res, err = send()
	}
	if err != nil {
		return err
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 20<<20))
	if err != nil {
		return err
	}
	if res.StatusCode >= 300 {
		var e struct {
			Error   string `json:"error"`
			Message string `json:"message"`
			Status  string `json:"status"`
		}
		_ = json.Unmarshal(data, &e)
		if res.StatusCode == http.StatusUnauthorized && c.Token != "" && strings.HasPrefix(path, "/api/erp/v1/") && !strings.HasPrefix(path, "/api/erp/v1/agent/pair") {
			return ErrRemoved
		}
		return &APIError{Status: res.StatusCode, Code: e.Error + e.Status, Message: e.Message}
	}
	if out != nil {
		return json.Unmarshal(data, out)
	}
	return nil
}

// ── Pairing ──────────────────────────────────────────────────────────────────

type PairStart struct {
	DeviceCode      string `json:"deviceCode"`
	UserCode        string `json:"userCode"`
	VerificationURL string `json:"verificationUrl"`
	ExpiresIn       int    `json:"expiresIn"`
	Interval        int    `json:"interval"`
}

func (c *Client) StartPairing(ctx context.Context, deviceName, osName, version string) (PairStart, error) {
	var out PairStart
	err := c.do(ctx, http.MethodPost, "/api/erp/v1/agent/pair", map[string]string{"deviceName": deviceName, "os": osName, "agentVersion": version}, &out)
	return out, err
}

type PairPoll struct {
	Status string `json:"status"` // pending | denied | expired | approved | slow_down
	Token  string `json:"token"`
	// Opened: the owner is signed in to Tany and has the approval page open, so the code can be shown now. Missing from
	// Tany versions that do not report it; then the code is shown at once.
	Opened *bool `json:"opened"`
	// TypeCode: the owner's browser is not on this computer's network, so they must type the code this computer shows.
	// Missing from older Tany versions; then the code is shown whenever the page is open.
	TypeCode *bool `json:"typeCode"`
	// Shop, with approved: the shop this computer joined, to show in the window. Missing from older Tany versions.
	Shop *ConnectedShop `json:"shop"`
}

// ConnectedShop is the shop a computer was connected to: its name, its web address and the billing software chosen.
type ConnectedShop struct {
	Name     string `json:"name"`
	URL      string `json:"url"`
	Software string `json:"software"`
}

func (c *Client) PollPairing(ctx context.Context, deviceCode string) (PairPoll, error) {
	var out PairPoll
	err := c.do(ctx, http.MethodPost, "/api/erp/v1/agent/pair/poll", map[string]string{"deviceCode": deviceCode}, &out)
	var api *APIError
	if errors.As(err, &api) && api.Status == http.StatusTooManyRequests {
		return PairPoll{Status: "slow_down"}, nil
	}
	return out, err
}

// ── Check-in ─────────────────────────────────────────────────────────────────

// Detected is what Tany Connect found on this computer, shown to the owner in Tany.
type Detected struct {
	Software     string   `json:"software,omitempty"`
	Version      string   `json:"version,omitempty"`
	Reachable    bool     `json:"reachable"`
	Companies    []string `json:"companies,omitempty"`
	Company      *string  `json:"company"`
	ItemCount    *int     `json:"itemCount,omitempty"`
	Ledgers      []string `json:"ledgers,omitempty"`
	Godowns      []string `json:"godowns,omitempty"`
	VoucherTypes []string `json:"voucherTypes,omitempty"`
	// Software read through an export folder: the folder watched, and the last report read from it.
	ExportFolder string    `json:"exportFolder,omitempty"`
	LastFile     *FileSeen `json:"lastFile,omitempty"`
	Problem      *string   `json:"problem"`
}

// FileSeen is the last report read from the export folder.
type FileSeen struct {
	Name string    `json:"name"`
	At   time.Time `json:"at"`
	Rows int       `json:"rows"`
}

// Settings are the owner's choices in Tany.
type Settings struct {
	// Software is what the owner chose in Tany ("tally", "busy", "marg", "desktop_file"). Reader is how to read it: "tally"
	// (Tally's connection on this computer) or "folder" (the newest stock report saved into ExportFolder).
	Software     string  `json:"software"`
	Reader       string  `json:"reader"`
	ExportFolder *string `json:"exportFolder"`
	PullItems    bool    `json:"pullItems"`
	PushOrders   bool    `json:"pushOrders"`
	SafetyStock  int     `json:"safetyStock"`
	Company      *string `json:"company"`
	PartyLedger  *string `json:"partyLedger"`
	SalesLedger  *string `json:"salesLedger"`
	Godown       *string `json:"godown"`
	// StockGodowns are added together for online stock; empty means each item's total in Tally.
	StockGodowns []string `json:"stockGodowns"`
	VoucherType  string   `json:"voucherType"`
	NumberPrefix string   `json:"numberPrefix"`
	// GSTType is "intra" (CGST and SGST, half each) or "inter" (IGST).
	GSTType        string  `json:"gstType"`
	CGSTLedger     *string `json:"cgstLedger"`
	SGSTLedger     *string `json:"sgstLedger"`
	IGSTLedger     *string `json:"igstLedger"`
	DeliveryLedger *string `json:"deliveryLedger"`
	DiscountLedger *string `json:"discountLedger"`
	TipLedger      *string `json:"tipLedger"`
}

type CheckInAnswer struct {
	Paused      bool     `json:"paused"`
	SyncNow     bool     `json:"syncNow"`
	PollSeconds int      `json:"pollSeconds"`
	Settings    Settings `json:"settings"`
}

func (c *Client) CheckIn(ctx context.Context, version, osName string, d Detected) (CheckInAnswer, error) {
	var out CheckInAnswer
	err := c.do(ctx, http.MethodPost, "/api/erp/v1/agent/checkin", map[string]any{"agentVersion": version, "os": osName, "detected": d}, &out)
	return out, err
}

// ── Items and orders ─────────────────────────────────────────────────────────

type Item struct {
	Code  string   `json:"code"`
	Name  string   `json:"name"`
	Price *float64 `json:"price,omitempty"`
	MRP   *float64 `json:"mrp,omitempty"`
	Stock *int     `json:"stock,omitempty"`
	HSN   string   `json:"hsn,omitempty"`
	GST   *float64 `json:"gst,omitempty"`
	Unit  string   `json:"unit,omitempty"`
	Group string   `json:"group,omitempty"`
}

type PushResult struct {
	Read      int `json:"read"`
	Updated   int `json:"updated"`
	Created   int `json:"created"`
	Unmatched int `json:"unmatched"`
}

// PushItems sends items in batches of 1000, the most Tany takes in one call.
func (c *Client) PushItems(ctx context.Context, items []Item) (PushResult, error) {
	var total PushResult
	for start := 0; start < len(items); start += 1000 {
		end := start + 1000
		if end > len(items) {
			end = len(items)
		}
		var r PushResult
		if err := c.do(ctx, http.MethodPost, "/api/erp/v1/items", map[string]any{"items": items[start:end]}, &r); err != nil {
			return total, err
		}
		total.Read += r.Read
		total.Updated += r.Updated
		total.Created += r.Created
		total.Unmatched += r.Unmatched
	}
	return total, nil
}

// PushRows sends the rows of a stock report from the export folder. Tany finds the headings and reads the items. An
// *APIError with Status 422 means Tany could not read the report, with the reason in its Message.
func (c *Client) PushRows(ctx context.Context, name string, modified time.Time, rows [][]string) (PushResult, error) {
	var r PushResult
	err := c.do(ctx, http.MethodPost, "/api/erp/v1/agent/rows", map[string]any{"file": map[string]any{"name": name, "modifiedAt": modified.UTC().Format(time.RFC3339)}, "rows": rows}, &r)
	return r, err
}

type OrderLine struct {
	ItemCode *string  `json:"itemCode"`
	Name     string   `json:"name"`
	Variant  *string  `json:"variant"`
	Qty      float64  `json:"qty"`
	Price    float64  `json:"price"`
	HSN      *string  `json:"hsn"`
	GSTRate  *float64 `json:"gstRate"`
}

type Order struct {
	Code      string `json:"code"`
	Status    string `json:"status"`
	Action    string `json:"action"` // book | cancel
	CreatedAt string `json:"createdAt"`
	Customer  struct {
		Name string `json:"name"`
	} `json:"customer"`
	Lines       []OrderLine `json:"lines"`
	Subtotal    float64     `json:"subtotal"`
	Discount    float64     `json:"discount"`
	DeliveryFee float64     `json:"deliveryFee"`
	GST         float64     `json:"gst"`
	Tip         float64     `json:"tip"`
	Total       float64     `json:"total"`
}

func (c *Client) PendingOrders(ctx context.Context) ([]Order, error) {
	var out struct {
		Orders []Order `json:"orders"`
	}
	err := c.do(ctx, http.MethodGet, "/api/erp/v1/orders?pending=1&limit=50", nil, &out)
	return out.Orders, err
}

// Ack tells Tany what happened to an order: booked (with Tally's bill number), cancelled, or failed with Tally's reason.
func (c *Client) Ack(ctx context.Context, code string, result, erpNumber, reason string) error {
	body := map[string]string{"result": result}
	if erpNumber != "" {
		body["erpNumber"] = erpNumber
	}
	if reason != "" {
		if len(reason) > 300 {
			reason = reason[:300]
		}
		body["error"] = reason
	}
	return c.do(ctx, http.MethodPost, "/api/erp/v1/orders/"+url.PathEscape(code)+"/ack", body, nil)
}
