# [INPUT]: depends on curl.exe; the Blood release on GitHub; Visual Studio with its C++ tools
# [OUTPUT]: provides Blood 0.0.22 where dev.ps1 looks for it, and the MSVC and LLVM paths for the later steps of the job
# [POS]: run by .github/workflows/windows.yml. Dir keeps the downloads between runs; they are verified every time.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
param([Parameter(Mandatory)][string]$Dir)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ENV) { throw 'This script is for a GitHub runner. On your own PC, use the installer of Blood.' }
$version = '0.0.22'
# Pinned here, so that a changed release cannot bring its own matching checksums.
$archive = "blood-$version-windows-x86_64.zip"
$digests = @{
    $archive      = '52292dd17861f8f33edab7b8f395e52487d184c5da01c6e2392d2cb2132cfbff'
    'install.ps1' = 'da5754a5722f46c3a09663583363e41b76fb5e22ee559320ab98e50e41f2ea63'
}
$sources = @{
    $archive         = "https://github.com/anomalyco/blood/releases/download/v$version/$archive"
    'SHA256SUMS.txt' = "https://github.com/anomalyco/blood/releases/download/v$version/SHA256SUMS.txt"
    'install.ps1'    = "https://raw.githubusercontent.com/anomalyco/blood/v$version/tools/install/install.ps1"
}
New-Item -ItemType Directory -Force $Dir | Out-Null
foreach ($name in $sources.Keys) {
    $file = Join-Path $Dir $name
    if (-not (Test-Path $file)) {
        & curl.exe --proto '=https' --tlsv1.2 -fsSL --retry 3 --max-time 600 -o "$file.part" $sources[$name]
        if ($LASTEXITCODE -ne 0) { throw "$name did not download" }
        Move-Item "$file.part" $file
    }
    if ($digests[$name] -and (Get-FileHash $file -Algorithm SHA256).Hash -ne $digests[$name]) { throw "$name is not the file that was pinned" }
}
& (Join-Path $Dir 'install.ps1') -ArchivePath (Join-Path $Dir $archive) -ChecksumsPath (Join-Path $Dir 'SHA256SUMS.txt') -ExpectedSha256 $digests[$archive] -NoPathUpdate
& "$env:LOCALAPPDATA\Programs\Blood\bin\blood.exe" --version
if ($LASTEXITCODE -ne 0) { throw 'blood does not run' }

# The paths of a Visual Studio developer prompt, as far as they differ from the ones here.
$studio = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $studio) { throw 'Visual Studio with the C++ tools was not found' }
$lines = & cmd.exe /d /c "`"$studio\VC\Auxiliary\Build\vcvars64.bat`" >nul && set"
if ($LASTEXITCODE -ne 0) { throw 'vcvars64.bat failed' }
foreach ($line in $lines) {
    $name, $value = $line -split '=', 2
    if ($name -and [Environment]::GetEnvironmentVariable($name) -ne $value) { [IO.File]::AppendAllText($env:GITHUB_ENV, "$name=$value`n") }
}

# The clang of Visual Studio comes first on that path, and cannot build WebAssembly for the website.
$llvm = "$env:ProgramFiles\LLVM\bin"
foreach ($tool in 'clang.exe', 'wasm-ld.exe') { if (-not (Test-Path "$llvm\$tool")) { throw "$llvm\$tool is missing" } }
[IO.File]::AppendAllText($env:GITHUB_ENV, "BLOOD_CC=$llvm\clang.exe`nBLOOD_WASM_LD=$llvm\wasm-ld.exe`n")
