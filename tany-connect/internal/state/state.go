// Package state is what Tany Connect remembers between runs, in one file in the user's own app-data folder: the computer's
// key (encrypted by Windows for this user only), what was last sent to Tany, and the bills it booked in Tally.
package state

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"sync"
	"time"
)

// Booking is a bill Tany Connect made in Tally for an online order.
type Booking struct {
	Number    string    `json:"number"`
	Date      string    `json:"date"` // YYYYMMDD
	Cancelled bool      `json:"cancelled,omitempty"`
	At        time.Time `json:"at"`
}

type file struct {
	Base         string             `json:"base"`
	Token        string             `json:"token"` // protected, base64
	Fingerprints map[string]string  `json:"fingerprints"`
	Bookings     map[string]Booking `json:"bookings"`
}

// State is safe to use from the sync loop and the tray at once.
type State struct {
	mu   sync.Mutex
	path string
	f    file
}

// Open reads the state file, or starts empty.
func Open(dir string) (*State, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	s := &State{path: filepath.Join(dir, "state.json")}
	data, err := os.ReadFile(s.path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	if len(data) > 0 {
		if err := json.Unmarshal(data, &s.f); err != nil {
			// A damaged file is set aside, not trusted: the computer pairs again and re-sends everything.
			_ = os.Rename(s.path, s.path+".damaged")
			s.f = file{}
		}
	}
	if s.f.Fingerprints == nil {
		s.f.Fingerprints = map[string]string{}
	}
	if s.f.Bookings == nil {
		s.f.Bookings = map[string]Booking{}
	}
	return s, nil
}

// save writes atomically: a new file, then a rename, so a power cut never leaves half a file. Call with mu held.
func (s *State) save() error {
	data, err := json.MarshalIndent(s.f, "", " ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

// Token is the computer's key for this Tany address, or "" when it has none (or it was made for another address).
func (s *State) Token(base string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.f.Token == "" || s.f.Base != base {
		return ""
	}
	raw, err := base64.StdEncoding.DecodeString(s.f.Token)
	if err != nil {
		return ""
	}
	plain, err := unprotect(raw)
	if err != nil {
		return ""
	}
	return string(plain)
}

// SetToken keeps the key, protected for this Windows user. An empty token forgets it, with everything sent so far.
func (s *State) SetToken(base, token string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.f.Base = base
	s.f.Token = ""
	s.f.Fingerprints = map[string]string{}
	if token != "" {
		sealed, err := protect([]byte(token))
		if err != nil {
			return err
		}
		s.f.Token = base64.StdEncoding.EncodeToString(sealed)
	}
	return s.save()
}

// Fingerprint of an item as last sent to Tany.
func (s *State) Fingerprint(code string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.f.Fingerprints[code]
}

// SetFingerprints records what Tany now has. Codes no longer in Tally are dropped when `all` is a full read.
func (s *State) SetFingerprints(sent map[string]string, all map[string]bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, v := range sent {
		s.f.Fingerprints[k] = v
	}
	if all != nil {
		for k := range s.f.Fingerprints {
			if !all[k] {
				delete(s.f.Fingerprints, k)
			}
		}
	}
	return s.save()
}

// ForgetFingerprints makes the next read send every item again.
func (s *State) ForgetFingerprints() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.f.Fingerprints = map[string]string{}
	return s.save()
}

func (s *State) Booking(order string) (Booking, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.f.Bookings[order]
	return b, ok
}

// SetBooking records a bill straight after Tally accepts it, before Tany is told, so a crash in between never books twice.
// Keeps the latest 5000.
func (s *State) SetBooking(order string, b Booking) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.f.Bookings[order] = b
	if len(s.f.Bookings) > 5000 {
		type kv struct {
			k  string
			at time.Time
		}
		var all []kv
		for k, v := range s.f.Bookings {
			all = append(all, kv{k, v.At})
		}
		sort.Slice(all, func(i, j int) bool { return all[i].at.Before(all[j].at) })
		for _, x := range all[:len(all)-5000] {
			delete(s.f.Bookings, x.k)
		}
	}
	return s.save()
}
