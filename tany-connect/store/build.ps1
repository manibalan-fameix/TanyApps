# Builds Tany Connect's Microsoft Store package (an .msixbundle with 64-bit and 32-bit programs) on Windows.
# Runs in GitHub Actions (.github/workflows/tany-connect-store.yml); also works on a Windows PC with Go 1.20, rsrc and the
# Windows SDK. The Store signs the package when it is submitted, so nothing here needs a certificate.
#
#   pwsh store/build.ps1 -Version 0.2.0 -TanyBase https://app.tany.in `
#        -IdentityName 12345Tany.TanyConnect -Publisher "CN=ABCD-1234" -PublisherDisplayName "Tany"
param(
  [Parameter(Mandatory)] [string] $Version,
  [Parameter(Mandatory)] [string] $TanyBase,
  [Parameter(Mandatory)] [string] $IdentityName,
  [Parameter(Mandatory)] [string] $Publisher,
  [Parameter(Mandatory)] [string] $PublisherDisplayName,
  [string] $Out = "dist-store"
)
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)   # tany-connect/

if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must look like 1.0.0" }
if ($TanyBase -notmatch '^https://') { throw "TanyBase must be https" }
if ((go version) -notmatch 'go1\.20\.') { throw "Use Go 1.20 (the program also runs on Windows 7)" }

$sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $sdk) { throw "makeappx.exe not found: install the Windows 10/11 SDK" }
$makeappx = $sdk.FullName
$rsrc = (Get-Command rsrc -ErrorAction SilentlyContinue).Source
if (-not $rsrc) { $rsrc = Join-Path (go env GOPATH) "bin\rsrc.exe" }

Remove-Item -Recurse -Force $Out -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$Out\msix" | Out-Null
$cacert = "$Out\cacert.pem"
Invoke-WebRequest https://curl.se/ca/cacert.pem -OutFile $cacert
if (-not (Select-String -Path $cacert -Pattern "BEGIN CERTIFICATE" -Quiet)) { throw "cacert.pem download looks wrong" }

# Updates come from the Store, so the build has no update address (the program also turns its updater off in a Store copy).
$env:CGO_ENABLED = "0"; $env:GOOS = "windows"; $env:GOTOOLCHAIN = "local"
$ldflags = "-s -w -H windowsgui -X main.version=$Version -X main.defaultBase=$TanyBase"
$manifest = Get-Content -Raw store\AppxManifest.xml
$xml = { param($s) [System.Security.SecurityElement]::Escape($s) }

foreach ($a in @(@{ go = "amd64"; msix = "x64" }, @{ go = "386"; msix = "x86" })) {
  & $rsrc -arch $a.go -ico assets\tany.ico -manifest installer\tany-connect.manifest -o "cmd\tany-connect\rsrc_windows_$($a.go).syso"
  if ($LASTEXITCODE) { throw "rsrc failed" }
}
try {
  foreach ($a in @(@{ go = "amd64"; msix = "x64" }, @{ go = "386"; msix = "x86" })) {
    $layout = "$Out\layout-$($a.msix)"
    New-Item -ItemType Directory -Force "$layout\Assets" | Out-Null
    $env:GOARCH = $a.go
    go build -trimpath -ldflags $ldflags -o "$layout\tany-connect.exe" .\cmd\tany-connect
    if ($LASTEXITCODE) { throw "go build failed ($($a.go))" }
    Copy-Item $cacert $layout
    Copy-Item store\Assets\*.png "$layout\Assets"
    $filled = $manifest.Replace("{{IDENTITY_NAME}}", (& $xml $IdentityName))
    $filled = $filled.Replace("{{PUBLISHER}}", (& $xml $Publisher))
    $filled = $filled.Replace("{{PUBLISHER_DISPLAY_NAME}}", (& $xml $PublisherDisplayName))
    $filled = $filled.Replace("{{VERSION}}", "$Version.0").Replace("{{ARCH}}", $a.msix)
    Set-Content -Encoding utf8 -Path "$layout\AppxManifest.xml" -Value $filled
    & $makeappx pack /o /d $layout /p "$Out\msix\TanyConnect_$($Version)_$($a.msix).msix"
    if ($LASTEXITCODE) { throw "makeappx pack failed ($($a.msix))" }
  }
} finally {
  Remove-Item cmd\tany-connect\rsrc_windows_*.syso -ErrorAction SilentlyContinue
}

$bundle = "$Out\TanyConnect_$Version.msixbundle"
& $makeappx bundle /o /d "$Out\msix" /bv "$Version.0" /p $bundle
if ($LASTEXITCODE) { throw "makeappx bundle failed" }
Get-FileHash -Algorithm SHA256 $bundle, "$Out\msix\*.msix" | Format-Table -AutoSize Hash, Path
Write-Host "Built $bundle for $TanyBase. Upload it in Partner Center; the Store signs it."
