# Runs blood with the MSVC and Windows SDK paths that native linking needs.
# Usage: .\dev.ps1 test | .\dev.ps1 run | .\dev.ps1 build dockview.main -o dockview.exe
$activate = Join-Path $PSScriptRoot '..\activate.ps1'
if (Test-Path $activate) { . $activate | Out-Null }
$env:Path = "$env:LOCALAPPDATA\Programs\Blood\bin;$env:Path"
& blood @args
exit $LASTEXITCODE
