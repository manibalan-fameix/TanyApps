package update

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestVersions(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{{"1.2.10", "1.2.9", true}, {"1.2.9", "1.2.10", false}, {"1.0.0", "1.0.0", false}, {"v2.0.0", "1.9.9", true}, {"1.0.1-beta", "1.0.0", true}} {
		if Newer(c.a, c.b) != c.want {
			t.Errorf("Newer(%s, %s) want %v", c.a, c.b, c.want)
		}
	}
}

func TestInstallsOnlyASignedMatchingUpdate(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	_, otherPriv, _ := ed25519.GenerateKey(rand.Reader)
	program := []byte("new program")
	sum := sha256.Sum256(program)

	var manifest map[string]Manifest
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/latest.json" {
			_ = json.NewEncoder(w).Encode(manifest)
			return
		}
		_, _ = w.Write(program)
	}))
	defer srv.Close()
	sign := func(key ed25519.PrivateKey, sha string) {
		m := Manifest{Version: "1.1.0", URL: srv.URL + "/tany-connect.exe", SHA256: sha}
		m.Signature = Sign(key, m, "https://app.tany.in", "windows-amd64")
		manifest = map[string]Manifest{"windows-amd64": m}
	}
	u := &Updater{ManifestURL: srv.URL + "/latest.json", PublicKey: pub, Channel: "https://app.tany.in", Arch: "windows-amd64", Current: "1.0.0", HTTP: srv.Client()}
	ctx := context.Background()

	sign(otherPriv, hex.EncodeToString(sum[:]))
	if _, err := u.Check(ctx); err == nil || err == ErrNoUpdate {
		t.Fatalf("a manifest signed with another key must be refused, got %v", err)
	}

	sign(priv, hex.EncodeToString(make([]byte, 32)))
	m, err := u.Check(ctx)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	exe := filepath.Join(dir, "tany-connect.exe")
	_ = os.WriteFile(exe, []byte("old program"), 0o755)
	if err := u.Install(ctx, m, exe); err == nil {
		t.Fatal("a download that does not match the signed checksum must be refused")
	}
	if b, _ := os.ReadFile(exe); string(b) != "old program" {
		t.Fatal("the old program must stay when an update is refused")
	}

	sign(priv, hex.EncodeToString(sum[:]))
	if m, err = u.Check(ctx); err != nil {
		t.Fatal(err)
	}
	if err := u.Install(ctx, m, exe); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(exe); string(b) != "new program" {
		t.Fatal("not installed")
	}

	u.Current = "1.1.0"
	if _, err := u.Check(ctx); err != ErrNoUpdate {
		t.Fatalf("same version: %v", err)
	}
	u.Arch = "windows-386"
	u.Current = "1.0.0"
	if _, err := u.Check(ctx); err != ErrNoUpdate {
		t.Fatalf("no build for this arch: %v", err)
	}
}

func TestRefusesAnotherChannelsBuild(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	m := Manifest{Version: "1.1.0", URL: "https://example.com/tany-connect.exe", SHA256: hex.EncodeToString(make([]byte, 32))}
	m.Signature = Sign(priv, m, "https://app.tanystaging.in", "windows-amd64")
	if !Verify(pub, m, "https://app.tanystaging.in/", "windows-amd64") {
		t.Fatal("the channel it was signed for must accept it")
	}
	if Verify(pub, m, "https://app.tany.in", "windows-amd64") {
		t.Fatal("a staging build must never be accepted by a production program")
	}
	if Verify(pub, m, "", "windows-amd64") {
		t.Fatal("a program without a channel must accept nothing")
	}
	if Verify(pub, m, "https://app.tanystaging.in", "windows-386") {
		t.Fatal("a 64-bit build must not be accepted by a 32-bit program")
	}
}
