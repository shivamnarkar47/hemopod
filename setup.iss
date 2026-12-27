; [INPUT]: depends on hemopod.exe; icon\hemopod.ico; win\wizard.bmp; win\wizard-small.bmp; VCRUNTIME140.dll from the MSVC redistributables; Version and Runtime, given by dev.ps1
; [OUTPUT]: provides dist\setup.exe
; [POS]: Inno Setup 6 script of hemopod, styled after the website (black ground, one red, monospace copy). It installs for one user, without administrator rights. `dev.ps1 setup` compiles it.
; [PROTOCOL]: Update this header on change, then check AGENTS.md

#define Run "Software\Microsoft\Windows\CurrentVersion\Run"

[Setup]
; The id ties updates and the uninstaller to one installation.
AppId={{6E0B5C1D-3B0A-4B0E-9C55-6C1B7D0F2A84}
AppName=Hemopod
AppVersion={#Version}
AppVerName=Hemopod {#Version}
AppPublisher=Hemopod
AppPublisherURL=https://shivamnarkar47.github.io/hemopod/
AppSupportURL=https://github.com/shivamnarkar47/hemopod/issues
AppUpdatesURL=https://github.com/shivamnarkar47/hemopod/releases
DefaultDirName={localappdata}\Programs\hemopod
DisableProgramGroupPage=yes
DisableWelcomePage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=dist
OutputBaseFilename=setup
Compression=lzma2
SolidCompression=yes
#if VER >= 0x06060000
WizardStyle=modern dark
#else
WizardStyle=modern
#endif
WizardResizable=no
WizardImageFile=win\wizard.bmp
WizardSmallImageFile=win\wizard-small.bmp
WizardImageBackColor=$0A0A0A
WizardSmallImageBackColor=$0A0A0A
WizardImageStretch=yes
SetupIconFile=icon\hemopod.ico
UninstallDisplayIcon={app}\hemopod.exe
CloseApplications=yes
RestartApplications=no

[Messages]
WelcomeLabel1=Install Hemopod
WelcomeLabel2=This installs Hemopod {#Version} for your user only — no administrator rights needed.%n%nSee your containers, logs, inspect details and disk cleanup, and start or stop the Docker engine without Docker Desktop's window.
FinishedHeadingLabel=Hemopod is ready
FinishedLabel=Hemopod {#Version} is installed. Open it from the Start menu, or leave the box below checked and click Finish.
FinishedLabelNoIcons=Hemopod {#Version} is installed.

[Tasks]
Name: "login"; Description: "Start the Docker engine when I sign in, without the Docker Desktop window (turn off Docker Desktop's own sign-in start in its settings)"; Flags: unchecked

[Files]
Source: "hemopod.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Runtime}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\Hemopod"; Filename: "{app}\hemopod.exe"

[Registry]
Root: HKCU; Subkey: "{#Run}"; ValueType: string; ValueName: "hemopod engine"; ValueData: """{app}\hemopod.exe"" --start-engine"; Flags: uninsdeletevalue; Tasks: login
Root: HKCU; Subkey: "{#Run}"; ValueType: none; ValueName: "hemopod engine"; Flags: deletevalue; Tasks: not login

[Run]
Filename: "{app}\hemopod.exe"; Description: "Open Hemopod"; Flags: nowait postinstall skipifsilent
Filename: "{app}\hemopod.exe"; Flags: nowait; Check: ShouldRelaunch

[Code]
const
  { Website palette in Inno BGR ($00BBGGRR) }
  HemopodGround  = $000A0A0A; { #0a0a0a }
  HemopodBox     = $00111213; { #131211 }
  HemopodRule    = $00303234; { #343230 }
  HemopodRed     = $003A1FDC; { #dc1f3a }
  HemopodInk     = $00F2F2F2; { #f2f2f2 }
  HemopodMuted   = $00A2A2A2; { #a2a2a2 }

procedure StyleHemopodWizard;
var
  Accent: TPanel;
begin
  { Ground & surfaces }
  WizardForm.Color := HemopodGround;
  WizardForm.WelcomePage.Color := HemopodGround;
  WizardForm.FinishedPage.Color := HemopodGround;
  WizardForm.InnerPage.Color := HemopodGround;
  WizardForm.MainPanel.Color := HemopodGround;
  WizardForm.SelectDirPage.Color := HemopodGround;
  WizardForm.SelectTasksPage.Color := HemopodGround;
  WizardForm.ReadyPage.Color := HemopodGround;
  WizardForm.InstallingPage.Color := HemopodGround;
  WizardForm.DirEdit.Color := HemopodBox;
  WizardForm.DirEdit.Font.Color := HemopodInk;
  WizardForm.TasksList.Color := HemopodBox;
  WizardForm.TasksList.Font.Color := HemopodInk;
  WizardForm.ReadyMemo.Color := HemopodBox;
  WizardForm.ReadyMemo.Font.Color := HemopodInk;
  WizardForm.ReadyMemo.Font.Name := 'Consolas';

  { Typography matching the website }
  WizardForm.Font.Name := 'Consolas';
  WizardForm.Font.Color := HemopodInk;
  WizardForm.WelcomeLabel1.Font.Name := 'Impact';
  WizardForm.WelcomeLabel1.Font.Size := 20;
  WizardForm.WelcomeLabel1.Font.Style := [];
  WizardForm.WelcomeLabel1.Font.Color := HemopodInk;
  WizardForm.WelcomeLabel2.Font.Color := HemopodMuted;
  WizardForm.FinishedHeadingLabel.Font.Name := 'Impact';
  WizardForm.FinishedHeadingLabel.Font.Size := 20;
  WizardForm.FinishedHeadingLabel.Font.Style := [];
  WizardForm.FinishedHeadingLabel.Font.Color := HemopodInk;
  WizardForm.FinishedLabel.Font.Color := HemopodMuted;
  WizardForm.PageNameLabel.Font.Name := 'Consolas';
  WizardForm.PageNameLabel.Font.Style := [fsBold];
  WizardForm.PageNameLabel.Font.Color := HemopodInk;
  WizardForm.PageDescriptionLabel.Font.Color := HemopodMuted;
  WizardForm.SelectDirLabel.Font.Color := HemopodMuted;
  WizardForm.SelectDirBrowseLabel.Font.Color := HemopodMuted;
  WizardForm.DiskSpaceLabel.Font.Color := HemopodMuted;
  WizardForm.SelectTasksLabel.Font.Color := HemopodMuted;
  WizardForm.ReadyLabel.Font.Color := HemopodMuted;
  WizardForm.StatusLabel.Font.Color := HemopodInk;
  WizardForm.FilenameLabel.Font.Color := HemopodMuted;

  { Crisp red hairline under the inner-page header }
  WizardForm.Bevel1.Visible := False;
  Accent := TPanel.Create(WizardForm);
  Accent.Parent := WizardForm.MainPanel;
  Accent.BevelOuter := bvNone;
  Accent.Color := HemopodRed;
  Accent.ParentBackground := False;
  Accent.Left := 0;
  Accent.Top := WizardForm.MainPanel.ClientHeight - 2;
  Accent.Width := WizardForm.MainPanel.ClientWidth;
  Accent.Height := 2;
  Accent.Anchors := [akLeft, akRight, akBottom];
end;

procedure InitializeWizard;
begin
  StyleHemopodWizard;
end;

function ShouldRelaunch: Boolean;
begin
  Result := ExpandConstant('{param:relaunch|0}') = '1';
end;

{ Without a window Hemopod runs on behind its icon. Its hidden window takes WM_CLOSE as Quit. }
procedure CloseHemopod;
var
  Window: HWND;
  Tries: Integer;
begin
  for Tries := 1 to 100 do
  begin
    Window := FindWindowByClassName('HemopodTray');
    if Window = 0 then Break;
    PostMessage(Window, $0010, 0, 0);
    Sleep(100);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  CloseHemopod;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  CloseHemopod;
  Result := True;
end;
