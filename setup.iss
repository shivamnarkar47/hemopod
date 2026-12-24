; [INPUT]: depends on dockview.exe; VCRUNTIME140.dll from the MSVC redistributables; Version and Runtime, given by dev.ps1
; [OUTPUT]: provides dist\setup.exe
; [POS]: Inno Setup 6 script of dockview. It installs for one user, without administrator rights. `dev.ps1 setup` compiles it.
; [PROTOCOL]: Update this header on change, then check AGENTS.md

#define Run "Software\Microsoft\Windows\CurrentVersion\Run"

[Setup]
; The id ties updates and the uninstaller to one installation.
AppId={{6E0B5C1D-3B0A-4B0E-9C55-6C1B7D0F2A84}
AppName=dockview
AppVersion={#Version}
AppVerName=dockview {#Version}
AppPublisher=dockview
DefaultDirName={localappdata}\Programs\dockview
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=dist
OutputBaseFilename=setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\dockview.exe
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: "login"; Description: "Start the Docker engine when I sign in, without the Docker Desktop window (turn off Docker Desktop's own sign-in start in its settings)"; Flags: unchecked

[Files]
Source: "dockview.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Runtime}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\dockview"; Filename: "{app}\dockview.exe"

[Registry]
Root: HKCU; Subkey: "{#Run}"; ValueType: string; ValueName: "dockview engine"; ValueData: """{app}\dockview.exe"" --start-engine"; Flags: uninsdeletevalue; Tasks: login
Root: HKCU; Subkey: "{#Run}"; ValueType: none; ValueName: "dockview engine"; Flags: deletevalue; Tasks: not login

[Run]
Filename: "{app}\dockview.exe"; Description: "Open dockview"; Flags: nowait postinstall skipifsilent
