#!/usr/bin/env bash
# Builds Tany Connect for Windows (64 and 32 bit) and its one-click installer, on macOS or Linux.
#
#   VERSION=1.0.0 ./build.sh
#
# Settings (environment):
#   VERSION         release version (required)
#   TANY_BASE       the Tany address the program talks to          (default https://app.tany.in)
#   UPDATE_URL      https link of latest.json for signed updates    (default: updates off)
#   RELEASE_PUBKEY  release public key                              (default: the one in release.pub)
#                   To publish a release with updates turned on, use publish.sh, which sets these.
#   SIGN_CMD        optional code-signing command, run as: $SIGN_CMD <file>  (SignPath / osslsigncode)
#   GO              Go 1.20 toolchain: the last Go whose programs run on Windows 7 (default ~/sdk/go1.20.14/bin/go)
#   RSRC            rsrc v0.10.2, which puts the Tany icon and the Windows manifest inside the .exe (default ~/sdk/bin/rsrc;
#                   install with: GOBIN=~/sdk/bin go install github.com/akavel/rsrc@v0.10.2)
#
# Needs: Go 1.20, rsrc, makensis (brew install makensis), curl.
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${VERSION:?set VERSION, like VERSION=1.0.0}"
TANY_BASE="${TANY_BASE:-https://app.tany.in}"
UPDATE_URL="${UPDATE_URL:-}"
RELEASE_PUBKEY="${RELEASE_PUBKEY:-$(cat release.pub 2>/dev/null || true)}"
GO="${GO:-$HOME/sdk/go1.20.14/bin/go}"
RSRC="${RSRC:-$HOME/sdk/bin/rsrc}"

[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "VERSION must look like 1.0.0"; exit 1; }
[[ "$TANY_BASE" == https://* ]] || { echo "TANY_BASE must be https"; exit 1; }
if [[ -n "$UPDATE_URL" && "$UPDATE_URL" != https://* ]]; then echo "UPDATE_URL must be https"; exit 1; fi
if [[ -n "$UPDATE_URL" && -z "$RELEASE_PUBKEY" ]]; then echo "UPDATE_URL needs RELEASE_PUBKEY"; exit 1; fi
[[ -z "$UPDATE_URL" ]] && RELEASE_PUBKEY=""
"$GO" version | grep -q "go1\.20\." || { echo "Use Go 1.20 (Windows 7 support ends after it): set GO=/path/to/go1.20/bin/go"; exit 1; }
command -v makensis >/dev/null || { echo "makensis not found: brew install makensis"; exit 1; }
[[ -x "$RSRC" ]] || { echo "rsrc not found: GOBIN=~/sdk/bin go install github.com/akavel/rsrc@v0.10.2"; exit 1; }

rm -rf dist && mkdir -p dist
export GOTOOLCHAIN=local CGO_ENABLED=0 GOOS=windows
LDFLAGS="-s -w -H windowsgui -X main.version=$VERSION -X main.defaultBase=$TANY_BASE -X main.updateURL=$UPDATE_URL -X main.releaseKey=$RELEASE_PUBKEY"
# The Tany logo and the manifest (no admin prompt, Windows 7 to 11, sharp on high-DPI screens), linked into each .exe.
trap 'rm -f cmd/tany-connect/rsrc_windows_*.syso' EXIT
for arch in amd64 386; do
  "$RSRC" -arch "$arch" -ico assets/tany.ico -manifest installer/tany-connect.manifest -o "cmd/tany-connect/rsrc_windows_$arch.syso"
done
for arch in amd64 386; do
  GOARCH=$arch "$GO" build -trimpath -ldflags "$LDFLAGS" -o "dist/windows-$arch/tany-connect.exe" ./cmd/tany-connect
  [[ -n "${SIGN_CMD:-}" ]] && $SIGN_CMD "dist/windows-$arch/tany-connect.exe"
done
unset GOOS

# Mozilla's root certificates (as published by curl), for old Windows 7 computers whose own roots are out of date.
curl -fsSL https://curl.se/ca/cacert.pem -o dist/cacert.pem
grep -q "BEGIN CERTIFICATE" dist/cacert.pem || { echo "cacert.pem download looks wrong"; exit 1; }

makensis -V2 -DVERSION="$VERSION" -DDIST="$(pwd)/dist" installer/tany-connect.nsi
[[ -n "${SIGN_CMD:-}" ]] && $SIGN_CMD "dist/TanyConnectSetup-$VERSION.exe"

echo
echo "Built for $TANY_BASE, updates ${UPDATE_URL:-off}:"
( cd dist && shasum -a 256 "TanyConnectSetup-$VERSION.exe" windows-*/tany-connect.exe )
[[ -z "${SIGN_CMD:-}" ]] && echo "Not code-signed: Windows SmartScreen will warn until it is (see README)."
exit 0
