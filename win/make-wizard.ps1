# [INPUT]: depends on icon\large.svg; site\public\fonts\; Microsoft Edge as the renderer
# [OUTPUT]: provides win\wizard.bmp (Welcome/Finish panel) and win\wizard-small.bmp (header icon)
# [POS]: renders the website-matching artwork used by setup.iss. Run by hand after changing the icon or brand style; commit the BMPs so CI needs no browser.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$svg = (Join-Path $root 'icon\large.svg') -replace '\\', '/'
$anton = (Join-Path $root 'site\public\fonts\anton.woff2') -replace '\\', '/'
$mono = (Join-Path $root 'site\public\fonts\openmono-kinky-400.woff2') -replace '\\', '/'
$monoBold = (Join-Path $root 'site\public\fonts\openmono-brand-700.woff2') -replace '\\', '/'
$work = Join-Path $env:TEMP "hemopod_wizard_$PID"
New-Item -ItemType Directory $work | Out-Null
try {
    $edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    if (-not (Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
    if (-not (Test-Path $edge)) { throw "Microsoft Edge not found" }

    # 1. Left panel for Welcome & Finish (2x standard 164x314 -> 328x628)
    @"
<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Anton;src:url('file:///$anton') format('woff2');font-weight:400}
@font-face{font-family:OpenMono;src:url('file:///$mono') format('woff2');font-weight:400}
@font-face{font-family:OpenMono;src:url('file:///$monoBold') format('woff2');font-weight:700}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:328px;height:628px;overflow:hidden;background:#0a0a0a;color:#f2f2f2;font-family:OpenMono,Consolas,monospace}
.panel{position:relative;width:328px;height:628px;background:radial-gradient(circle at 50% 34%,rgba(220,31,58,.18),transparent 58%),repeating-linear-gradient(135deg,rgba(255,255,255,.018) 0 1px,transparent 1px 10px),#0a0a0a;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:36px 28px;text-align:center}
.edge{position:absolute;top:0;right:0;bottom:0;width:3px;background:#dc1f3a}
.top-rule{position:absolute;top:0;left:0;right:3px;height:1px;background:#262321}
.logo{width:136px;height:136px;margin-bottom:26px;filter:drop-shadow(0 12px 28px rgba(220,31,58,.24))}
.word{font-family:Anton,Impact,sans-serif;font-size:48px;line-height:1;letter-spacing:.02em;color:#dc1f3a;text-transform:uppercase;margin-bottom:14px}
.stamp{display:inline-block;background:#dc1f3a;color:#0a0a0a;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;padding:4px 10px;border-radius:2px;margin-bottom:22px}
.tag{font-size:12px;line-height:1.6;color:#a2a2a2;max-width:240px}
.foot{position:absolute;bottom:28px;left:24px;right:27px;border-top:1px solid #262321;padding-top:14px;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:#6e6a66}
</style></head><body><div class="panel">
<div class="top-rule"></div><div class="edge"></div>
<img class="logo" src="file:///$svg" alt="">
<div class="word">Hemopod</div>
<div class="stamp">Native Docker</div>
<div class="tag">Containers, logs &amp; cleanup without Docker Desktop&rsquo;s window.</div>
<div class="foot">Windows &middot; D3D12 &middot; Written in Blood</div>
</div></body></html>
"@ | Out-File "$work\wizard.html" -Encoding utf8

    Start-Process $edge -Wait -ArgumentList '--headless', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=ff0a0a0a', "--user-data-dir=`"$work\p1`"", '--window-size=328,628', "--screenshot=`"$work\wizard.png`"", "`"file:///$work/wizard.html`""

    # 2. Small header icon (2x standard 55x58 -> 110x116)
    @"
<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:110px;height:116px;overflow:hidden;background:#0a0a0a;display:flex;align-items:center;justify-content:center}
img{width:84px;height:84px;display:block}
</style></head><body><img src="file:///$svg" alt=""></body></html>
"@ | Out-File "$work\small.html" -Encoding utf8

    Start-Process $edge -Wait -ArgumentList '--headless', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=ff0a0a0a', "--user-data-dir=`"$work\p2`"", '--window-size=110,116', "--screenshot=`"$work\small.png`"", "`"file:///$work/small.html`""

    foreach ($pair in @(@('wizard.png', 'wizard.bmp', 328, 628), @('small.png', 'wizard-small.bmp', 110, 116))) {
        $src = [Drawing.Bitmap]::FromFile("$work\$($pair[0])")
        $dst = New-Object Drawing.Bitmap $pair[2], $pair[3], ([Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $g = [Drawing.Graphics]::FromImage($dst)
        $g.Clear([Drawing.Color]::FromArgb(10, 10, 10))
        $g.DrawImage($src, 0, 0, $pair[2], $pair[3])
        $g.Dispose()
        $src.Dispose()
        $dst.Save("$PSScriptRoot\$($pair[1])", [Drawing.Imaging.ImageFormat]::Bmp)
        $dst.Dispose()
    }
    Write-Host "Generated win\wizard.bmp and win\wizard-small.bmp"
} finally {
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
