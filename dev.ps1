# Runs blood with the MSVC and Windows SDK paths that native linking needs.
# Usage: .\dev.ps1 test | .\dev.ps1 lint | .\dev.ps1 e2e | .\dev.ps1 build hemopod.main -o hemopod.exe | .\dev.ps1 setup
$activate = Join-Path $PSScriptRoot '..\activate.ps1'
if (Test-Path $activate) { . $activate | Out-Null }
$env:Path = "$env:LOCALAPPDATA\Programs\Blood\bin;$env:Path"
if ($args[0] -eq 'e2e') {
    # Client checks against the fake engine: no real container is involved.
    & blood build hemopod.probe.main -o probe.exe
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    & node (Join-Path $PSScriptRoot 'fake\e2e.mjs') (Join-Path $PSScriptRoot 'probe.exe')
    exit $LASTEXITCODE
}
if ($args[0] -eq 'setup') {
    # dist\setup.exe always holds a fresh build.
    & $PSCommandPath build hemopod.main -o hemopod.exe
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $version = [regex]::Match((Get-Content (Join-Path $PSScriptRoot 'package.blood') -Raw), 'version: "([^"]+)"').Groups[1].Value
    $vc = (Get-Command link.exe).Source -replace '\\Tools\\MSVC\\.*', ''
    $runtime = Get-ChildItem "$vc\Redist\MSVC\*\x64\*.CRT\vcruntime140.dll" -ErrorAction SilentlyContinue | Sort-Object { [version]$_.VersionInfo.FileVersionRaw } | Select-Object -Last 1
    $iscc = "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $runtime) { Write-Error "vcruntime140.dll not found below $vc\Redist"; exit 1 }
    if (-not $iscc) { Write-Error 'Inno Setup 6 not found'; exit 1 }
    & $iscc /Qp "/DVersion=$version" "/DRuntime=$($runtime.FullName)" (Join-Path $PSScriptRoot 'setup.iss')
    exit $LASTEXITCODE
}
& blood @args
$code = $LASTEXITCODE
# Blood links console programs. The window needs none, and Windows opens one at login otherwise.
if ($code -eq 0 -and $args[0] -eq 'build' -and $args[1] -eq 'hemopod.main') {
    $at = [array]::IndexOf($args, '-o')
    & (Join-Path $PSScriptRoot 'icon\embed.ps1') $args[$at + 1]
    if (-not $?) { exit 1 }
    & editbin /NOLOGO /SUBSYSTEM:WINDOWS $args[$at + 1]
    $code = $LASTEXITCODE
}
exit $code
