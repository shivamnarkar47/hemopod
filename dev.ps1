# Runs blood with the MSVC and Windows SDK paths that native linking needs.
# Usage: .\dev.ps1 test | .\dev.ps1 lint | .\dev.ps1 e2e | .\dev.ps1 build dockview.main -o dockview.exe
$activate = Join-Path $PSScriptRoot '..\activate.ps1'
if (Test-Path $activate) { . $activate | Out-Null }
$env:Path = "$env:LOCALAPPDATA\Programs\Blood\bin;$env:Path"
if ($args[0] -eq 'e2e') {
    # Client checks against the fake engine: no real container is involved.
    & blood build dockview.probe.main -o probe.exe
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & node (Join-Path $PSScriptRoot 'fake\e2e.mjs') (Join-Path $PSScriptRoot 'probe.exe')
    exit $LASTEXITCODE
}
& blood @args
exit $LASTEXITCODE
