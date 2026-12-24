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
$code = $LASTEXITCODE
# Blood links console programs. The window needs none, and Windows opens one at login otherwise.
if ($code -eq 0 -and $args[0] -eq 'build' -and $args[1] -eq 'dockview.main') {
    $at = [array]::IndexOf($args, '-o')
    & editbin /NOLOGO /SUBSYSTEM:WINDOWS $args[$at + 1]
    $code = $LASTEXITCODE
}
exit $code
