// release-tool makes Tany's release key and signs update manifests. The private key never goes in the repository or the
// program: keep it offline (or in the CI secret store) and back it up. Losing it means shipping a new installer by hand.
// publish.sh runs it; by hand:
//
//	go run ./cmd/release-tool keygen ~/.tany-release/tany-connect-release.key   prints the public key (release.pub)
//	go run ./cmd/release-tool pub ~/.tany-release/tany-connect-release.key      prints it again
//	go run ./cmd/release-tool sign -key <file> -version 1.0.1 -channel https://app.tany.in \
//	    -url 'https://host/tany-connect-v{version}/tany-connect-{arch}.exe' -dist dist > latest.json
//	go run ./cmd/release-tool verify -pub release.pub -channel https://app.tany.in -dist dist latest.json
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
	case "pub":
		if len(os.Args) != 3 {
			usage()
		}
		fmt.Println(base64.StdEncoding.EncodeToString(readKey(os.Args[2]).Public().(ed25519.PublicKey)))
	case "sign":
		sign(os.Args[2:])
	case "verify":
		verify(os.Args[2:])
	default:
		usage()
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, `usage: release-tool keygen <private-key-file>
       release-tool pub <private-key-file>
       release-tool sign -key <file> -version <v> -channel <tany https address> -url <https template with {version} {arch}> -dist <dir>
       release-tool verify -pub <public-key-file> -channel <tany https address> [-version <v>] [-dist <dir>] <latest.json>`)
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

var arches = []string{"windows-amd64", "windows-386"}

func readKey(path string) ed25519.PrivateKey {
	raw, err := os.ReadFile(path)
	if err != nil {
		fail("%v", err)
	}
	key, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil || len(key) != ed25519.PrivateKeySize {
		fail("not a release key: %s", path)
	}
	return ed25519.PrivateKey(key)
}

func sign(args []string) {
	fs := flag.NewFlagSet("sign", flag.ExitOnError)
	keyPath := fs.String("key", "", "private key file")
	version := fs.String("version", "", "release version, like 1.0.1")
	channel := fs.String("channel", "", "the Tany address the build talks to, like https://app.tany.in")
	url := fs.String("url", "", "https download address of each program, with {version} and {arch}")
	dist := fs.String("dist", "dist", "folder with windows-amd64/ and windows-386/ builds")
	_ = fs.Parse(args)
	if *keyPath == "" || *version == "" || !strings.HasPrefix(*channel, "https://") || !strings.HasPrefix(*url, "https://") || !strings.Contains(*url, "{arch}") {
		usage()
	}
	key := readKey(*keyPath)
	out := map[string]update.Manifest{}
	for _, arch := range arches {
		file := filepath.Join(*dist, arch, "tany-connect.exe")
		sum, err := sha256File(file)
		if err != nil {
			fail("%s: %v", file, err)
		}
		m := update.Manifest{Version: *version, URL: strings.NewReplacer("{version}", *version, "{arch}", arch).Replace(*url), SHA256: sum}
		m.Signature = update.Sign(key, m, *channel, arch)
		out[arch] = m
	}
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	_ = enc.Encode(out)
}

// verify checks a latest.json the way a shop computer will: every arch present, signed for this channel with this key,
// and (with -dist) matching the files that were built.
func verify(args []string) {
	fs := flag.NewFlagSet("verify", flag.ExitOnError)
	pubPath := fs.String("pub", "", "public key file (release.pub)")
	channel := fs.String("channel", "", "the Tany address the build talks to")
	version := fs.String("version", "", "expected version (optional)")
	dist := fs.String("dist", "", "folder with the built programs, to compare checksums (optional)")
	_ = fs.Parse(args)
	if *pubPath == "" || *channel == "" || fs.NArg() != 1 {
		usage()
	}
	raw, err := os.ReadFile(*pubPath)
	if err != nil {
		fail("%v", err)
	}
	pub, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil || len(pub) != ed25519.PublicKeySize {
		fail("not a public key: %s", *pubPath)
	}
	body, err := os.ReadFile(fs.Arg(0))
	if err != nil {
		fail("%v", err)
	}
	var all map[string]update.Manifest
	if err := json.Unmarshal(body, &all); err != nil {
		fail("%s: %v", fs.Arg(0), err)
	}
	for _, arch := range arches {
		m, ok := all[arch]
		switch {
		case !ok:
			fail("%s: no %s build", fs.Arg(0), arch)
		case !update.Verify(ed25519.PublicKey(pub), m, *channel, arch):
			fail("%s: %s signature is not valid for %s", fs.Arg(0), arch, *channel)
		case !strings.HasPrefix(m.URL, "https://"):
			fail("%s: %s address is not https", fs.Arg(0), arch)
		case *version != "" && m.Version != *version:
			fail("%s: %s is version %s, expected %s", fs.Arg(0), arch, m.Version, *version)
		}
		if *dist != "" {
			sum, err := sha256File(filepath.Join(*dist, arch, "tany-connect.exe"))
			if err != nil || sum != strings.ToLower(m.SHA256) {
				fail("%s: %s checksum does not match the built program", fs.Arg(0), arch)
			}
		}
		fmt.Printf("%s %s ok: %s\n", arch, m.Version, m.URL)
	}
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
