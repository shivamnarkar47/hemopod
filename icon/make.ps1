# [INPUT]: depends on large.svg; small.svg; Microsoft Edge as the renderer
# [OUTPUT]: provides hemopod.ico with nine sizes, and preview.png
# [POS]: run by hand after a change to the drawings. The build uses the finished hemopod.ico.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$sizes = 16, 20, 24, 32, 40, 48, 64, 128, 256
$work = Join-Path $env:TEMP "hemopod_icon_$PID"
New-Item -ItemType Directory $work | Out-Null
try {
    # One page with every size in a row, on a transparent background.
    $x = 0
    $tags = foreach ($s in $sizes) {
        $svg = if ($s -lt 40) { 'small.svg' } else { 'large.svg' }
        "<img src='file:///$PSScriptRoot/$svg' style='position:absolute;left:${x}px;top:0;width:${s}px;height:${s}px'>"
        $x += $s
    }
    "<body style='margin:0'>$tags</body>" | Out-File "$work\page.html" -Encoding utf8
    $edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    Start-Process $edge -Wait -ArgumentList '--headless', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', "--user-data-dir=`"$work\profile`"", "--window-size=$x,600", "--screenshot=`"$work\row.png`"", "`"file:///$work/page.html`""
    $row = [Drawing.Bitmap]::FromFile("$work\row.png")
    $x = 0
    $images = foreach ($s in $sizes) {
        $one = $row.Clone((New-Object Drawing.Rectangle $x, 0, $s, $s), 'Format32bppArgb')
        $x += $s
        $out = New-Object IO.MemoryStream
        if ($s -eq 256) {
            $one.Save($out, [Drawing.Imaging.ImageFormat]::Png)
            $one.Save("$PSScriptRoot\preview.png", [Drawing.Imaging.ImageFormat]::Png)
        } else {
            # A bitmap entry: header with doubled height, rows from the bottom, then an empty mask.
            $w = New-Object IO.BinaryWriter $out
            $w.Write([int]40); $w.Write([int]$s); $w.Write([int](2 * $s)); $w.Write([int16]1); $w.Write([int16]32)
            foreach ($n in 0, 0, 0, 0, 0, 0) { $w.Write([int]$n) }
            for ($py = $s - 1; $py -ge 0; $py--) { for ($px = 0; $px -lt $s; $px++) { $w.Write($one.GetPixel($px, $py).ToArgb()) } }
            $w.Write((New-Object byte[] ([int][math]::Ceiling($s / 32) * 4 * $s)))
        }
        , $out.ToArray()
    }
    $row.Dispose()
    $ico = New-Object IO.BinaryWriter ([IO.File]::Create("$PSScriptRoot\hemopod.ico"))
    $ico.Write([int16]0); $ico.Write([int16]1); $ico.Write([int16]$sizes.Count)
    $at = 6 + 16 * $sizes.Count
    for ($i = 0; $i -lt $sizes.Count; $i++) {
        $side = [byte]($sizes[$i] % 256)
        $ico.Write($side); $ico.Write($side); $ico.Write([int16]0); $ico.Write([int16]1); $ico.Write([int16]32)
        $ico.Write([int]$images[$i].Length); $ico.Write([int]$at)
        $at += $images[$i].Length
    }
    foreach ($b in $images) { $ico.Write([byte[]]$b) }
    $ico.Close()
} finally { Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue }
