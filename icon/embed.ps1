# [INPUT]: depends on hemopod.ico; kernel32 UpdateResource; param Exe, a finished program
# [OUTPUT]: provides icon resource 1 inside Exe
# [POS]: build step after linking, called by dev.ps1. Blood links no resources. badge.blood loads the icon by its number.
# [PROTOCOL]: Update this header on change, then check AGENTS.md
param([Parameter(Mandatory)][string]$Exe)
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Win -Name Res -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr BeginUpdateResource(string file, bool clear);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, int size);
[DllImport("kernel32.dll", SetLastError = true)] public static extern bool EndUpdateResource(IntPtr h, bool discard);
'@
function Assert-Win($ok, $what) { if (-not $ok) { throw "$what failed: error $([Runtime.InteropServices.Marshal]::GetLastWin32Error())" } }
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
Assert-Win ([Win.Res]::EndUpdateResource($h, $false)) 'EndUpdateResource'
