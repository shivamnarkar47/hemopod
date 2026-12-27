# [INPUT]: depends on hemopod.ico; ..\package.blood for version; kernel32 UpdateResource; param Exe, a finished program
# [OUTPUT]: provides icon resource 1 and VS_VERSIONINFO (RT_VERSION 1) inside Exe
# [POS]: build step after linking, called by dev.ps1. Replaces Blood's default version info with Hemopod's name and version. badge.blood loads the icon by its number.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
param([Parameter(Mandatory)][string]$Exe)
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Win -Name Res -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr BeginUpdateResource(string file, bool clear);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, int size);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool EndUpdateResource(IntPtr h, bool discard);
'@
function Assert-Win($ok, $what) { if (-not $ok) { throw "$what failed: error $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" } }

function Align4([IO.MemoryStream]$ms) {
    while (($ms.Length % 4) -ne 0) { $ms.WriteByte(0) }
}

function New-VersionBlock([string]$key, [byte[]]$value, [uint16]$valueLen, [uint16]$type, [object[]]$children) {
    $ms = New-Object IO.MemoryStream
    $ms.Write([byte[]](0,0,0,0,0,0), 0, 6) # placeholder for wLength, wValueLength, wType
    $kb = [Text.Encoding]::Unicode.GetBytes($key + "`0")
    $ms.Write($kb, 0, $kb.Length)
    Align4 $ms
    if ($value -and $value.Length -gt 0) {
        $ms.Write($value, 0, $value.Length)
    }
    if ($children -and $children.Count -gt 0) {
        foreach ($c in $children) {
            Align4 $ms
            [byte[]]$cb = $c
            $ms.Write($cb, 0, $cb.Length)
        }
    }
    $bytes = $ms.ToArray()
    [Array]::Copy([BitConverter]::GetBytes([uint16]$bytes.Length), 0, $bytes, 0, 2)
    [Array]::Copy([BitConverter]::GetBytes($valueLen), 0, $bytes, 2, 2)
    [Array]::Copy([BitConverter]::GetBytes($type), 0, $bytes, 4, 2)
    return ,$bytes
}

function New-StringEntry([string]$name, [string]$val) {
    $vb = [Text.Encoding]::Unicode.GetBytes($val + "`0")
    return ,(New-VersionBlock $name $vb ([uint16]($val.Length + 1)) 1 @())
}

function New-VersionInfo([string]$ver, [string]$exeName) {
    $p = $ver.Split('.')
    $maj = [uint32]$p[0]; $min = [uint32]$p[1]; $pat = [uint32]$p[2]
    $ms = ($maj -shl 16) -bor $min
    $ls = $pat -shl 16
    $fms = New-Object IO.MemoryStream
    $bw = New-Object IO.BinaryWriter $fms
    $bw.Write([byte[]](0xBD, 0x04, 0xEF, 0xFE)) # dwSignature = 0xFEEF04BD
    $bw.Write([uint32]0x00010000) # dwStrucVersion
    $bw.Write($ms); $bw.Write($ls) # FileVersion
    $bw.Write($ms); $bw.Write($ls) # ProductVersion
    $bw.Write([uint32]0x3F)       # dwFileFlagsMask
    $bw.Write([uint32]0)          # dwFileFlags
    $bw.Write([uint32]0x00040004) # VOS_NT_WINDOWS32
    $bw.Write([uint32]0x00000001) # VFT_APP
    $bw.Write([uint32]0)          # dwFileSubtype
    $bw.Write([uint32]0); $bw.Write([uint32]0) # dwFileDate
    $fixed = $fms.ToArray()

    $strings = @(
        (New-StringEntry 'CompanyName' 'Hemopod'),
        (New-StringEntry 'FileDescription' 'Hemopod'),
        (New-StringEntry 'FileVersion' "$ver.0"),
        (New-StringEntry 'InternalName' 'hemopod'),
        (New-StringEntry 'LegalCopyright' 'MIT License'),
        (New-StringEntry 'OriginalFilename' $exeName),
        (New-StringEntry 'ProductName' 'Hemopod'),
        (New-StringEntry 'ProductVersion' $ver)
    )
    $table = New-VersionBlock '040904B0' @() 0 1 $strings
    $sfi = New-VersionBlock 'StringFileInfo' @() 0 1 @(,$table)

    $lang = [byte[]](0x09, 0x04, 0xB0, 0x04) # 0x0409 (en-US), 0x04B0 (Unicode)
    $var = New-VersionBlock 'Translation' $lang ([uint16]$lang.Length) 0 @()
    $vfi = New-VersionBlock 'VarFileInfo' @() 0 1 @(,$var)

    return ,(New-VersionBlock 'VS_VERSION_INFO' $fixed ([uint16]$fixed.Length) 0 @($sfi, $vfi))
}

$manifest = Get-Content (Join-Path (Split-Path $PSScriptRoot -Parent) 'package.blood') -Raw
$version = [regex]::Match($manifest, 'version:\s*"([^"]+)"').Groups[1].Value
if (-not $version) { throw 'Could not read version from package.blood' }
$verInfo = New-VersionInfo $version ([IO.Path]::GetFileName($Exe))

$ico = [IO.File]::ReadAllBytes("$PSScriptRoot\hemopod.ico")
$count = [BitConverter]::ToUInt16($ico, 4)
$h = [Win.Res]::BeginUpdateResource((Resolve-Path $Exe).Path, $false)
Assert-Win ($h -ne [IntPtr]::Zero) 'BeginUpdateResource'
# The group lists each image as in the file, with the image number in place of its offset.
$group = New-Object IO.MemoryStream
$group.Write($ico, 0, 6)
for ($i = 0; $i -lt $count; $i++) {
    $entry = 6 + 16 * $i
    $image = New-Object byte[] ([BitConverter]::ToInt32($ico, $entry + 8))
    [Array]::Copy($ico, [BitConverter]::ToInt32($ico, $entry + 12), $image, 0, $image.Length)
    Assert-Win ([Win.Res]::UpdateResource($h, [IntPtr]3, [IntPtr]($i + 1), 1033, $image, $image.Length)) 'UpdateResource image'
    $group.Write($ico, $entry, 12)
    $group.Write([BitConverter]::GetBytes([uint16]($i + 1)), 0, 2)
}
Assert-Win ([Win.Res]::UpdateResource($h, [IntPtr]14, [IntPtr]1, 1033, $group.ToArray(), $group.Length)) 'UpdateResource group'
Assert-Win ([Win.Res]::UpdateResource($h, [IntPtr]16, [IntPtr]1, 1033, $verInfo, $verInfo.Length)) 'UpdateResource version'
Assert-Win ([Win.Res]::EndUpdateResource($h, $false)) 'EndUpdateResource'
