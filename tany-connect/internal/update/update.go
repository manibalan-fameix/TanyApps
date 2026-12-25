// Package update keeps Tany Connect current without asking the shop owner. A release is described by a small manifest
// signed with Tany's release key (Ed25519). The program only installs a file whose manifest carries a valid signature and
// whose SHA-256 matches: a hacked download server cannot push its own program to shop computers. The signature also covers
// the channel (the Tany address the build talks to), so a staging build can never be offered to production shops.
package update

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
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

// Message is exactly what is signed. The arch keeps a 32-bit build from being offered a 64-bit file; the channel keeps a
// build for one Tany (staging) from being offered to computers of another (production).
func (m Manifest) Message(channel, arch string) []byte {
	return []byte(fmt.Sprintf("tany-connect/2\n%s\n%s\n%s\n%s\n%s", strings.TrimRight(channel, "/"), arch, m.Version, m.URL, strings.ToLower(m.SHA256)))
}

// Sign is used by the release tool.
func Sign(priv ed25519.PrivateKey, m Manifest, channel, arch string) string {
	return base64.StdEncoding.EncodeToString(ed25519.Sign(priv, m.Message(channel, arch)))
}

// Verify checks the manifest's signature with the public key built into the program.
func Verify(pub ed25519.PublicKey, m Manifest, channel, arch string) bool {
	sig, err := base64.StdEncoding.DecodeString(m.Signature)
	if err != nil || len(pub) != ed25519.PublicKeySize || channel == "" {
		return false
	}
	return ed25519.Verify(pub, m.Message(channel, arch), sig)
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
	Channel     string // the Tany address this build talks to
	Arch        string
	Current     string
	HTTP        *http.Client
	// FallbackRoots is a PEM bundle tried only when Windows does not trust the download server (old Windows 7 root stores).
	FallbackRoots string
}

// get fetches url, retrying once with the bundled roots when the system's roots do not know the server's certificate.
func (u *Updater) get(ctx context.Context, url string, timeout time.Duration) (*http.Response, error) {
	client := u.HTTP
	if client == nil {
		client = &http.Client{Timeout: timeout}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	res, err := client.Do(req)
	var unknown x509.UnknownAuthorityError
	if err == nil || u.HTTP != nil || u.FallbackRoots == "" || !errors.As(err, &unknown) {
		return res, err
	}
	pem, rerr := os.ReadFile(u.FallbackRoots)
	pool := x509.NewCertPool()
	if rerr != nil || !pool.AppendCertsFromPEM(pem) {
		return nil, err
	}
	client = &http.Client{Timeout: timeout, Transport: &http.Transport{Proxy: http.ProxyFromEnvironment, TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12}}}
	req, _ = http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	return client.Do(req)
}

// ErrNoUpdate means the program is current, or updates are not set up in this build.
var ErrNoUpdate = errors.New("no update")

// Check fetches and verifies the manifest. Returns ErrNoUpdate when there is nothing newer.
func (u *Updater) Check(ctx context.Context) (Manifest, error) {
	var m Manifest
	if u.ManifestURL == "" || u.Channel == "" || len(u.PublicKey) != ed25519.PublicKeySize || strings.Contains(u.Current, "dev") {
		return m, ErrNoUpdate
	}
	res, err := u.get(ctx, u.ManifestURL, 30*time.Second)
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
	if !strings.HasPrefix(m.URL, "https://") || !Verify(u.PublicKey, m, u.Channel, u.Arch) {
		return m, errors.New("update manifest signature is not valid; ignored")
	}
	return m, nil
}

// Install downloads the new program next to the running one, checks its SHA-256, and swaps it in. Windows lets a running
// program be renamed but not overwritten, so the old one becomes .old (removed on the next start). The caller restarts.
func (u *Updater) Install(ctx context.Context, m Manifest, exe string) error {
	res, err := u.get(ctx, m.URL, 10*time.Minute)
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
