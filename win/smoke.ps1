# [INPUT]: depends on a built setup.exe, param Setup; the version in package.blood
# [OUTPUT]: fails unless the setup installs Hemopod, its window opens and stays, and the uninstaller removes it
# [POS]: run by .github/workflows/windows.yml. It would replace a Hemopod that you use, so it runs only on a GitHub runner.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
param([Parameter(Mandatory)][string]$Setup)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This would replace the Hemopod on your own PC.' }

function Invoke-Silent($file) {
    $p = Start-Process $file -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -PassThru -Wait
    if ($p.ExitCode -ne 0) { throw "$file ended with code $($p.ExitCode)" }
}

Invoke-Silent (Resolve-Path $Setup).Path
$home_ = "$env:LOCALAPPDATA\Programs\hemopod"
foreach ($file in "$home_\hemopod.exe", "$home_\vcruntime140.dll", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Hemopod.lnk") {
    if (-not (Test-Path $file)) { throw "$file is missing" }
}

$app = Start-Process "$home_\hemopod.exe" -PassThru
$null = $app.Handle # Without it, Windows forgets the exit code.
$until = (Get-Date).AddSeconds(30)
while (-not $app.HasExited -and $app.MainWindowHandle -eq 0 -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 250; $app.Refresh() }
if ($app.HasExited) { throw "Hemopod ended at once with code $($app.ExitCode)" }
if ($app.MainWindowHandle -eq 0) { throw 'no window after 30 s' }
# The splash takes 2.9 s; then the home page has to cope with an engine that is not there.
Start-Sleep 6
$app.Refresh()
if ($app.HasExited) { throw "Hemopod ended after its window opened, code $($app.ExitCode)" }
"window: $($app.MainWindowTitle)"
$null = $app.CloseMainWindow()
# With a notification area it goes on behind its icon, and the uninstaller has to end it.
$stays = -not $app.WaitForExit(5000)
"after its window closed: $(if ($stays) { 'stays in the notification area' } else { 'ended' })"

Invoke-Silent (Get-Item "$home_\unins000.exe").FullName
# The uninstaller finishes in a copy of itself.
$until = (Get-Date).AddSeconds(20)
while ((Test-Path "$home_\hemopod.exe") -and (Get-Date) -lt $until) { Start-Sleep -Milliseconds 250 }
if (Test-Path "$home_\hemopod.exe") { throw 'the uninstaller left hemopod.exe' }
if (-not $app.WaitForExit(5000)) { $app.Kill(); throw 'the uninstaller left Hemopod running' }
'installed, opened, closed and removed'
