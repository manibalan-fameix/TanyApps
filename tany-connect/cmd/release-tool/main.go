// release-tool makes Tany's release key and signs update manifests. The private key never goes in the repository or the
// program: keep it offline (or in the CI secret store) and back it up. Losing it means shipping a new installer by hand.
//
//	go run ./cmd/release-tool keygen ~/secure/tany-connect-release.key     prints the public key for build.sh
//	go run ./cmd/release-tool sign -key ~/secure/tany-connect-release.key -version 1.0.1 \
//	    -base https://downloads.tany.in/tany-connect -dist dist > dist/latest.json
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"tany.in/connect/internal/update"
)

func main() {
	if len(os.Args) < 2 {
		usage()
	}
	switch os.Args[1] {
	case "keygen":
		if len(os.Args) != 3 {
			usage()
		}
		keygen(os.Args[2])
	case "sign":
		sign(os.Args[2:])
	default:
		usage()
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: release-tool keygen <private-key-file> | sign -key <file> -version <v> -base <https url> -dist <dir>")
	os.Exit(2)
}

func keygen(path string) {
	if _, err := os.Stat(path); err == nil {
		fail("%s already exists; not overwriting a release key", path)
	}
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		fail("%v", err)
	}
	if err := os.WriteFile(path, []byte(base64.StdEncoding.EncodeToString(priv)+"\n"), 0o600); err != nil {
		fail("%v", err)
	}
	fmt.Println(base64.StdEncoding.EncodeToString(pub))
}

func sign(args []string) {
	fs := flag.NewFlagSet("sign", flag.ExitOnError)
	keyPath := fs.String("key", "", "private key file")
	version := fs.String("version", "", "release version, like 1.0.1")
	base := fs.String("base", "", "https address the files are served from")
	dist := fs.String("dist", "dist", "folder with windows-amd64/ and windows-386/ builds")
	_ = fs.Parse(args)
	if *keyPath == "" || *version == "" || !strings.HasPrefix(*base, "https://") {
		usage()
	}
	raw, err := os.ReadFile(*keyPath)
	if err != nil {
		fail("%v", err)
	}
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil || len(key) != ed25519.PrivateKeySize {
		fail("not a release key: %s", *keyPath)
	}
	out := map[string]update.Manifest{}
	for _, arch := range []string{"windows-amd64", "windows-386"} {
		file := filepath.Join(*dist, arch, "tany-connect.exe")
		sum, err := sha256File(file)
		if err != nil {
			fail("%s: %v", file, err)
		}
		m := update.Manifest{Version: *version, URL: fmt.Sprintf("%s/%s/%s/tany-connect.exe", strings.TrimRight(*base, "/"), *version, arch), SHA256: sum}
		m.Signature = update.Sign(ed25519.PrivateKey(key), m, arch)
		out[arch] = m
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(out)
}

func sha256File(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func fail(format string, args ...any) {
	fmt.Fprintf(os.Stderr, format+"\n", args...)
	os.Exit(1)
}
