// Package update keeps Tany Connect current without asking the shop owner. A release is described by a small manifest
// signed with Tany's release key (Ed25519). The program only installs a file whose manifest carries a valid signature and
// whose SHA-256 matches: a hacked download server cannot push its own program to shop computers.
package update

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Manifest is latest.json next to the releases.
type Manifest struct {
	Version   string `json:"version"`
	URL       string `json:"url"`
	SHA256    string `json:"sha256"`
	Signature string `json:"signature"` // base64 Ed25519 over Message()
}

// Message is exactly what is signed. The arch keeps a 32-bit build from being offered a 64-bit file.
func (m Manifest) Message(arch string) []byte {
	return []byte(fmt.Sprintf("tany-connect\n%s\n%s\n%s\n%s", arch, m.Version, m.URL, strings.ToLower(m.SHA256)))
}

// Sign is used by the release tool.
func Sign(priv ed25519.PrivateKey, m Manifest, arch string) string {
	return base64.StdEncoding.EncodeToString(ed25519.Sign(priv, m.Message(arch)))
}

// Verify checks the manifest's signature with the public key built into the program.
func Verify(pub ed25519.PublicKey, m Manifest, arch string) bool {
	sig, err := base64.StdEncoding.DecodeString(m.Signature)
	if err != nil || len(pub) != ed25519.PublicKeySize {
		return false
	}
	return ed25519.Verify(pub, m.Message(arch), sig)
}

// Newer says whether version a is after b ("1.2.10" > "1.2.9"). Anything after a "-" is ignored.
func Newer(a, b string) bool {
	pa, pb := parts(a), parts(b)
	for i := 0; i < 3; i++ {
		if pa[i] != pb[i] {
			return pa[i] > pb[i]
		}
	}
	return false
}

func parts(v string) [3]int {
	var out [3]int
	v = strings.TrimPrefix(strings.SplitN(v, "-", 2)[0], "v")
	for i, p := range strings.SplitN(v, ".", 3) {
		out[i], _ = strconv.Atoi(p)
	}
	return out
}

// Updater checks ManifestURL for this Arch, and replaces the running program.
type Updater struct {
	ManifestURL string
	PublicKey   ed25519.PublicKey
	Arch        string
	Current     string
	HTTP        *http.Client
}

// ErrNoUpdate means the program is current, or updates are not set up in this build.
var ErrNoUpdate = errors.New("no update")

// Check fetches and verifies the manifest. Returns ErrNoUpdate when there is nothing newer.
func (u *Updater) Check(ctx context.Context) (Manifest, error) {
	var m Manifest
	if u.ManifestURL == "" || len(u.PublicKey) != ed25519.PublicKeySize || strings.Contains(u.Current, "dev") {
		return m, ErrNoUpdate
	}
	client := u.HTTP
	if client == nil {
		client = &http.Client{Timeout: 30 * time.Second}
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, u.ManifestURL, nil)
	res, err := client.Do(req)
	if err != nil {
		return m, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return m, fmt.Errorf("update manifest: %d", res.StatusCode)
	}
	var all map[string]Manifest
	if err := json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&all); err != nil {
		return m, err
	}
	m, ok := all[u.Arch]
	if !ok || !Newer(m.Version, u.Current) {
		return m, ErrNoUpdate
	}
	if !strings.HasPrefix(m.URL, "https://") || !Verify(u.PublicKey, m, u.Arch) {
		return m, errors.New("update manifest signature is not valid; ignored")
	}
	return m, nil
}

// Install downloads the new program next to the running one, checks its SHA-256, and swaps it in. Windows lets a running
// program be renamed but not overwritten, so the old one becomes .old (removed on the next start). The caller restarts.
func (u *Updater) Install(ctx context.Context, m Manifest, exe string) error {
	client := u.HTTP
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Minute}
	}
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, m.URL, nil)
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("update download: %d", res.StatusCode)
	}
	tmp := exe + ".new"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	h := sha256.New()
	_, err = io.Copy(io.MultiWriter(f, h), io.LimitReader(res.Body, 100<<20))
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != strings.ToLower(m.SHA256) {
		_ = os.Remove(tmp)
		return errors.New("downloaded update does not match its signed checksum; ignored")
	}
	old := exe + ".old"
	_ = os.Remove(old)
	if err := os.Rename(exe, old); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, exe); err != nil {
		_ = os.Rename(old, exe)
		return err
	}
	return nil
}

// Cleanup removes the previous program left by an update.
func Cleanup(exe string) {
	_ = os.Remove(exe + ".old")
	_ = os.Remove(filepath.Clean(exe + ".new"))
}
