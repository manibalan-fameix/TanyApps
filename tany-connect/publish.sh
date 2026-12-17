#!/usr/bin/env bash
# Publishes a Tany Connect release to GitHub, and with it a signed update that every installed copy on that channel
# picks up within about six hours.
#
#   CHANNEL=staging VERSION=0.1.6 ./publish.sh
#   CHANNEL=production VERSION=1.0.0 ./publish.sh
#   DRY_RUN=1 CHANNEL=staging VERSION=0.1.6 ./publish.sh     build and sign only, upload nothing
#
# Each channel has one fixed release, tany-connect-<channel>, which holds:
#   latest.json           the signed manifest the programs check (UPDATE_URL built into them)
#   TanyConnectSetup.exe  the newest installer, so Tany's download link never changes
# and each version gets its own release, tany-connect-v<version>[-staging], with the installer and both programs.
# The manifest is uploaded last, so computers never see an update whose files are not there yet.
#
# Settings (environment):
#   CHANNEL      staging | production (required)
#   VERSION      new version, newer than the channel's current one (required)
#   RELEASE_KEY  private release key  (default ~/.tany-release/tany-connect-release.key; must match release.pub)
#   REPO         GitHub repository    (default manibalan-fameix/TanyApps)
#   NOTES        release notes        (optional)
# Needs what build.sh needs, plus an authenticated gh.
set -euo pipefail
cd "$(dirname "$0")"

CHANNEL="${CHANNEL:?set CHANNEL=staging or CHANNEL=production}"
VERSION="${VERSION:?set VERSION, like VERSION=0.1.6}"
RELEASE_KEY="${RELEASE_KEY:-$HOME/.tany-release/tany-connect-release.key}"
REPO="${REPO:-manibalan-fameix/TanyApps}"
GO="${GO:-$HOME/sdk/go1.20.14/bin/go}"
DRY_RUN="${DRY_RUN:-}"
export GOTOOLCHAIN=local

case "$CHANNEL" in
  staging)    TANY_BASE=https://app.tanystaging.in; SUFFIX=-staging; BRANCH=staging; PRE=(--prerelease) ;;
  production) TANY_BASE=https://app.tany.in;        SUFFIX="";       BRANCH=main;    PRE=(--latest=false) ;;
  *) echo "CHANNEL must be staging or production"; exit 1 ;;
esac
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "VERSION must look like 1.0.0"; exit 1; }
[[ -f "$RELEASE_KEY" ]] || { echo "No release key at $RELEASE_KEY (see README: Releases and updates)"; exit 1; }
[[ "$("$GO" run ./cmd/release-tool pub "$RELEASE_KEY")" == "$(cat release.pub)" ]] || { echo "$RELEASE_KEY does not match release.pub"; exit 1; }
[[ -n "$DRY_RUN" ]] || gh auth status >/dev/null 2>&1 || { echo "gh is not signed in"; exit 1; }

UPDATES_TAG="tany-connect-$CHANNEL"
VERSION_TAG="tany-connect-v$VERSION$SUFFIX"
DL="https://github.com/$REPO/releases/download"
UPDATE_URL="$DL/$UPDATES_TAG/latest.json"

# The new version must be newer than what the channel offers now, or no computer would take it.
current=$(curl -fsSL "$UPDATE_URL" 2>/dev/null | "$GO" run ./cmd/release-tool verify -pub release.pub -channel "$TANY_BASE" /dev/stdin 2>/dev/null | awk 'NR==1{print $2}' || true)
if [[ -n "$current" ]]; then
  newest=$(printf '%s\n%s\n' "$current" "$VERSION" | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)
  [[ "$newest" == "$VERSION" && "$current" != "$VERSION" ]] || { echo "$CHANNEL already offers $current; VERSION must be newer"; exit 1; }
  echo "$CHANNEL offers $current now; publishing $VERSION"
fi
if [[ -z "$DRY_RUN" ]] && gh release view "$VERSION_TAG" --repo "$REPO" >/dev/null 2>&1; then
  echo "Release $VERSION_TAG already exists"; exit 1
fi

VERSION="$VERSION" TANY_BASE="$TANY_BASE" UPDATE_URL="$UPDATE_URL" RELEASE_PUBKEY="$(cat release.pub)" ./build.sh

out="dist/publish"
mkdir -p "$out"
cp "dist/TanyConnectSetup-$VERSION.exe" "$out/"
cp "dist/TanyConnectSetup-$VERSION.exe" "$out/TanyConnectSetup.exe"
for arch in amd64 386; do cp "dist/windows-$arch/tany-connect.exe" "$out/tany-connect-windows-$arch.exe"; done
"$GO" run ./cmd/release-tool sign -key "$RELEASE_KEY" -version "$VERSION" -channel "$TANY_BASE" \
  -url "$DL/$VERSION_TAG/tany-connect-{arch}.exe" -dist dist > "$out/latest.json"
"$GO" run ./cmd/release-tool verify -pub release.pub -channel "$TANY_BASE" -version "$VERSION" -dist dist "$out/latest.json"

if [[ -n "$DRY_RUN" ]]; then
  echo; echo "Dry run: nothing uploaded. Files are in $out/"; exit 0
fi

target=$(gh api "repos/$REPO/commits/$BRANCH" -q .sha)
gh release create "$VERSION_TAG" --repo "$REPO" --target "$target" "${PRE[@]}" \
  --title "Tany Connect $VERSION ($CHANNEL)" \
  --notes "${NOTES:-Tany Connect $VERSION for $TANY_BASE. Installed copies update themselves; new shops download TanyConnectSetup.exe from Tany.}" \
  "$out/TanyConnectSetup-$VERSION.exe" "$out/tany-connect-windows-amd64.exe" "$out/tany-connect-windows-386.exe"

# Check the uploaded programs before telling any computer about them.
for arch in amd64 386; do
  want=$(shasum -a 256 "$out/tany-connect-windows-$arch.exe" | awk '{print $1}')
  got=""
  for try in $(seq 1 18); do
    got=$(curl -fsSL "$DL/$VERSION_TAG/tany-connect-windows-$arch.exe" 2>/dev/null | shasum -a 256 | awk '{print $1}' || true)
    [[ "$got" == "$want" ]] && break
    sleep 10
  done
  [[ "$want" == "$got" ]] || { echo "Uploaded windows-$arch program does not match; latest.json not published"; exit 1; }
done

if ! gh release view "$UPDATES_TAG" --repo "$REPO" >/dev/null 2>&1; then
  gh release create "$UPDATES_TAG" --repo "$REPO" --target "$target" "${PRE[@]}" \
    --title "Tany Connect updates ($CHANNEL)" \
    --notes "Holds the signed update manifest and the newest installer for $TANY_BASE. Replaced by publish.sh on every release; do not edit by hand."
fi
gh release upload "$UPDATES_TAG" --repo "$REPO" --clobber "$out/TanyConnectSetup.exe"
gh release upload "$UPDATES_TAG" --repo "$REPO" --clobber "$out/latest.json"

# GitHub can take a minute or two to serve a new release's files, and keeps serving a replaced file for a while.
for try in $(seq 1 30); do
  if curl -fsSL "$UPDATE_URL" -o "$out/latest.check.json" 2>/dev/null &&
     "$GO" run ./cmd/release-tool verify -pub release.pub -channel "$TANY_BASE" -version "$VERSION" -dist dist "$out/latest.check.json" 2>/dev/null; then
    break
  fi
  [[ $try == 30 ]] && { echo "latest.json was uploaded but GitHub still serves an older one; check $UPDATE_URL"; exit 1; }
  sleep 10
done
echo
echo "Published $VERSION to $CHANNEL."
echo "  Update manifest: $UPDATE_URL"
echo "  Download link:   $DL/$UPDATES_TAG/TanyConnectSetup.exe"
echo "Installed copies update within about six hours (two minutes after their next start)."
