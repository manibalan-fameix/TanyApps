; Tany Connect installer: one double-click, no questions, no administrator prompt.
; Installs for the signed-in Windows user only, starts with Windows, and opens straight away so pairing can begin.
; Built by build.sh with: makensis -DVERSION=1.0.0 -DDIST=../dist installer/tany-connect.nsi
; Runs on Windows 7 and later, 32 and 64 bit.

Unicode true
!include "x64.nsh"
!include "LogicLib.nsh"

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef DIST
  !define DIST "..\dist"
!endif

Name "Tany Connect"
Caption "Installing Tany Connect"
OutFile "${DIST}\TanyConnectSetup-${VERSION}.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Tany Connect"
Icon "..\assets\tany.ico"
UninstallIcon "..\assets\tany.ico"
SetCompressor /SOLID lzma
ShowInstDetails nevershow
ShowUninstDetails nevershow
AutoCloseWindow true
BrandingText "Tany"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Tany Connect"
VIAddVersionKey "CompanyName" "Tany"
VIAddVersionKey "FileDescription" "Tany Connect installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Tany"

; Only the progress page: nothing to choose.
Page instfiles
UninstPage instfiles

!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TanyConnect"
!define RUN_KEY "Software\Microsoft\Windows\CurrentVersion\Run"

Section "Install"
  ; A running copy holds the file: close it (this user's copy only) so it can be replaced.
  nsExec::Exec 'taskkill /IM tany-connect.exe /F'
  Sleep 500

  SetOutPath "$INSTDIR"
  ${If} ${RunningX64}
    File /oname=tany-connect.exe "${DIST}\windows-amd64\tany-connect.exe"
  ${Else}
    File /oname=tany-connect.exe "${DIST}\windows-386\tany-connect.exe"
  ${EndIf}
  ; Up-to-date root certificates, used only when an old Windows does not trust Tany's certificate.
  File "${DIST}\cacert.pem"
  File "..\assets\tany.ico"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  CreateShortCut "$SMPROGRAMS\Tany Connect.lnk" "$INSTDIR\tany-connect.exe" "" "$INSTDIR\tany.ico" 0
  WriteRegStr HKCU "${RUN_KEY}" "Tany Connect" '"$INSTDIR\tany-connect.exe"'

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "Tany Connect"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "Tany"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\tany.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1

  ; Start it now: it opens Tany in the browser for the owner to approve this computer.
  Exec '"$INSTDIR\tany-connect.exe"'
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM tany-connect.exe /F'
  Sleep 500
  Delete "$INSTDIR\tany-connect.exe"
  Delete "$INSTDIR\tany-connect.exe.old"
  Delete "$INSTDIR\tany-connect.exe.new"
  Delete "$INSTDIR\cacert.pem"
  Delete "$INSTDIR\tany.ico"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Tany Connect.lnk"
  DeleteRegValue HKCU "${RUN_KEY}" "Tany Connect"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  ; The computer's key and logs. Removing them means this computer must be approved again if reinstalled.
  RMDir /r "$APPDATA\Tany Connect"
SectionEnd
