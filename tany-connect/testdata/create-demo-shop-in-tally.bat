@echo off
rem Creates the dummy Sellers Hypermarket shop (godowns, 24 items, stock, prices, ledgers) in the company open in TallyPrime.
setlocal
set "XML=%~dp0tally-demo-shop.xml"
set "OUT=%TEMP%\tally-import-result.xml"

if not exist "%XML%" (
  echo tally-demo-shop.xml is not next to this file.
  echo Right-click the zip, choose Extract All, then run the .bat from the extracted folder.
  goto :end
)
where curl >nul 2>nul || (
  echo This Windows has no curl. Use TallyPrime instead: Import, Masters, and pick tally-demo-shop.xml.
  goto :end
)

echo Checking that TallyPrime is listening on port 9000...
curl -s -m 5 http://127.0.0.1:9000 | findstr /i "Running" >nul
if errorlevel 1 (
  echo.
  echo TallyPrime is not answering on port 9000. Please:
  echo   1. In TallyPrime: F1 Help, Settings, Connectivity, Client/Server configuration.
  echo      Set "TallyPrime is acting as" to Both, "Enable ODBC" to Yes, Port 9000. Save with Ctrl+A.
  echo   2. Close TallyPrime completely and open it again. The setting only starts after a restart.
  echo   3. Open the company, then run this again.
  echo   To check yourself: open http://localhost:9000 in a browser. It should say TallyPrime Server is Running.
  goto :end
)

echo TallyPrime is running. Sending the dummy shop...
curl -s -m 60 -X POST -H "Content-Type: text/xml" --data-binary "@%XML%" http://127.0.0.1:9000 > "%OUT%"
if errorlevel 1 (
  echo Sending failed. Is a company open in TallyPrime?
  goto :end
)
echo.
echo Tally answered:
findstr /i "CREATED ALTERED ERRORS LINEERROR" "%OUT%" || type "%OUT%"
echo.
echo CREATED should be about 40 and ERRORS 0. If not, send these lines to Claude.

:end
echo.
pause
