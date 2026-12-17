package agent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"tany.in/connect/internal/tany"
)

// pairServer answers the pairing calls: each poll takes the next answer from polls.
func pairServer(t *testing.T, polls []string) *tany.Client {
	t.Helper()
	var mu sync.Mutex
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/erp/v1/agent/pair":
			_ = json.NewEncoder(w).Encode(map[string]any{"deviceCode": "tany_pair_x", "userCode": "ACDE-2347", "verificationUrl": "https://tany.example/settings/erp/pair?code=ACDE-2347", "expiresIn": 60, "interval": 0})
		case "/api/erp/v1/agent/pair/poll":
			mu.Lock()
			next := polls[0]
			if len(polls) > 1 {
				polls = polls[1:]
			}
			mu.Unlock()
			_, _ = w.Write([]byte(next))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return &tany.Client{Base: srv.URL}
}

func fastPairPolls(t *testing.T) {
	t.Helper()
	min, def := pairPollMin, pairPollDefault
	pairPollMin, pairPollDefault = time.Millisecond, time.Millisecond
	t.Cleanup(func() { pairPollMin, pairPollDefault = min, def })
}

// The owner first signs in to Tany; only once the approval page is open does the code appear on the computer.
func TestPairShowsTheCodeOnlyOnceTheOwnerHasThePageOpen(t *testing.T) {
	fastPairPolls(t)
	c := pairServer(t, []string{
		`{"status":"pending","opened":false,"typeCode":false}`,
		`{"status":"pending","opened":false,"typeCode":false}`,
		`{"status":"pending","opened":true,"typeCode":false}`,
		`{"status":"pending","opened":true,"typeCode":false}`,
		`{"status":"approved","token":"tany_dev_abc","shop":{"name":"Demo Motors","url":"https://demo-motors.tany.example/","software":"TallyPrime"}}`,
	})
	var shown []PairSeen
	paired, err := Pair(context.Background(), c, "SHOP-PC", "Windows 11", "0.2.0", func(p tany.PairStart, seen PairSeen) {
		if p.UserCode != "ACDE-2347" {
			t.Errorf("code %q", p.UserCode)
		}
		shown = append(shown, seen)
	})
	if err != nil || paired.Token != "tany_dev_abc" {
		t.Fatalf("token %q, err %v", paired.Token, err)
	}
	if paired.Shop == nil || paired.Shop.Name != "Demo Motors" || paired.Shop.Software != "TallyPrime" {
		t.Fatalf("shop %+v", paired.Shop)
	}
	want := []PairSeen{{}, {Opened: true}}
	if len(shown) != 2 || shown[0] != want[0] || shown[1] != want[1] {
		t.Fatalf("shown %v, want %v: sign in first, then signed in with no code to type, once", shown, want)
	}
}

// The owner approves from another network: the computer shows its code for them to type.
func TestPairShowsTheCodeWhenTheOwnerIsOnAnotherNetwork(t *testing.T) {
	fastPairPolls(t)
	c := pairServer(t, []string{`{"status":"pending","opened":true,"typeCode":true}`, `{"status":"approved","token":"tany_dev_abc"}`})
	var shown []PairSeen
	if _, err := Pair(context.Background(), c, "SHOP-PC", "", "0.2.0", func(_ tany.PairStart, seen PairSeen) { shown = append(shown, seen) }); err != nil {
		t.Fatal(err)
	}
	if len(shown) != 2 || shown[1] != (PairSeen{Opened: true, TypeCode: true}) {
		t.Fatalf("shown %v", shown)
	}
}

// A Tany that does not say whether the page is open: the code is shown at once, as before.
func TestPairShowsTheCodeAtOnceWhenTanyDoesNotSayOpened(t *testing.T) {
	fastPairPolls(t)
	c := pairServer(t, []string{`{"status":"pending"}`, `{"status":"denied"}`})
	var shown []PairSeen
	_, err := Pair(context.Background(), c, "SHOP-PC", "", "0.2.0", func(_ tany.PairStart, seen PairSeen) { shown = append(shown, seen) })
	if err != ErrDenied {
		t.Fatalf("err %v, want ErrDenied", err)
	}
	if len(shown) != 2 || shown[1] != (PairSeen{Opened: true, TypeCode: true}) {
		t.Fatalf("shown %v, want the code shown after the first poll", shown)
	}
}
