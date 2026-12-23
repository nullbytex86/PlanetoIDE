; PlanetoIDE additions to the electron-builder NSIS script.
; Per-user installation only: nothing here needs administrator rights.

!include nsDialogs.nsh
!include LogicLib.nsh
!ifdef BUILD_UNINSTALLER
  !include "${BUILD_RESOURCES_DIR}\uninstall-files.nsh"
!endif

; Dark header, welcome, finish and progress pages. Other pages use the native Windows controls.
!define MUI_BGCOLOR "0B0D17"
!define MUI_TEXTCOLOR "E8EAF6"
!define MUI_INSTFILESPAGE_COLORS "E8EAF6 0B0D17"

; Outside the keys electron-builder deletes on every upgrade, so that the choices survive one.
!define SETUP_KEY "Software\PlanetoIDE\Setup"
!define FOLDER_MENU_KEY "Software\Classes\Directory\shell\PlanetoIDE"
!define BACKGROUND_MENU_KEY "Software\Classes\Directory\Background\shell\PlanetoIDE"

!ifndef BUILD_UNINSTALLER
  Var wantDesktop
  Var wantStartMenu
  Var wantContextMenu
  Var wantPath
  Var desktopBox
  Var startMenuBox
  Var contextMenuBox
  Var pathBox
!endif

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    LangString optionsTitle 1033 "Additional options"
    LangString optionsTitle 1045 "Dodatkowe opcje"
    LangString optionsSubtitle 1033 "Choose how PlanetoIDE is added to Windows."
    LangString optionsSubtitle 1045 "Wybierz, jak dodać PlanetoIDE do systemu Windows."
    LangString optionDesktop 1033 "Create a desktop shortcut"
    LangString optionDesktop 1045 "Utwórz skrót na pulpicie"
    LangString optionStartMenu 1033 "Add to the Start menu"
    LangString optionStartMenu 1045 "Dodaj do menu Start"
    LangString optionContextMenu 1033 'Add "Open in PlanetoIDE" to the folder context menu'
    LangString optionContextMenu 1045 'Dodaj „Otwórz w PlanetoIDE” do menu kontekstowego folderów'
    LangString optionPath 1033 'Add the "planeto" command to PATH (for example: planeto .)'
    LangString optionPath 1045 'Dodaj polecenie „planeto” do PATH (np. planeto .)'
    LangString contextMenuLabel 1033 "Open in PlanetoIDE"
    LangString contextMenuLabel 1045 "Otwórz w PlanetoIDE"
  !else
    LangString deleteData 1033 "Also delete PlanetoIDE settings, history, saved API keys and logs?$\r$\n$\r$\nYour projects and their files are never deleted."
    LangString deleteData 1045 "Usunąć także ustawienia, historię, zapisane klucze API i logi PlanetoIDE?$\r$\n$\r$\nTwoje projekty i ich pliki nigdy nie są usuwane."
  !endif
!macroend

; The install-mode page is skipped: PlanetoIDE is always installed for the current user.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro readChoice VAR NAME DEFAULT
  ReadRegStr ${VAR} HKCU "${SETUP_KEY}" "${NAME}"
  ${If} ${VAR} == ""
    StrCpy ${VAR} "${DEFAULT}"
  ${EndIf}
!macroend

; A folder that already holds somebody's files, such as a source checkout that happens to be called
; PlanetoIDE, is never installed into: a subfolder is taken, until one is free or is an
; installation. Silent installations with /D= skip every page, so this runs at start as well.
!macro leaveForeignFolder
  ${Do}
    ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${ExitDo}
    ${EndIf}
    ${DirState} "$INSTDIR" $0
    ${If} $0 != 1
      ${ExitDo}
    ${EndIf}
    StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
  ${Loop}
!macroend

!macro customInit
  !insertmacro leaveForeignFolder
  !insertmacro readChoice $wantDesktop "DesktopShortcut" "1"
  !insertmacro readChoice $wantStartMenu "StartMenuShortcut" "1"
  !insertmacro readChoice $wantContextMenu "ContextMenu" "0"
  !insertmacro readChoice $wantPath "PathCommand" "0"
!macroend

!macro customWelcomePage
  !insertmacro skipPageIfUpdated
  !insertmacro MUI_PAGE_WELCOME
!macroend

!macro optionBox HANDLE TOP TEXT VALUE
  ${NSD_CreateCheckbox} 0 ${TOP} 100% 12u '${TEXT}'
  Pop ${HANDLE}
  ${If} ${VALUE} == "1"
    ${NSD_Check} ${HANDLE}
  ${EndIf}
!macroend

!macro readBox HANDLE VAR
  ${NSD_GetState} ${HANDLE} $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy ${VAR} "1"
  ${Else}
    StrCpy ${VAR} "0"
  ${EndIf}
!macroend

!macro customPageAfterChangeDir
  Page custom optionsPageShow optionsPageLeave

  Function optionsPageShow
    ; The folder may have been changed on the page before this one.
    !insertmacro leaveForeignFolder

    ${If} ${isUpdated}
      Abort
    ${EndIf}

    !insertmacro MUI_HEADER_TEXT "$(optionsTitle)" "$(optionsSubtitle)"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    !insertmacro optionBox $desktopBox 6u "$(optionDesktop)" $wantDesktop
    !insertmacro optionBox $startMenuBox 24u "$(optionStartMenu)" $wantStartMenu
    !insertmacro optionBox $contextMenuBox 42u "$(optionContextMenu)" $wantContextMenu
    !insertmacro optionBox $pathBox 60u "$(optionPath)" $wantPath
    nsDialogs::Show
  FunctionEnd

  Function optionsPageLeave
    !insertmacro readBox $desktopBox $wantDesktop
    !insertmacro readBox $startMenuBox $wantStartMenu
    !insertmacro readBox $contextMenuBox $wantContextMenu
    !insertmacro readBox $pathBox $wantPath
  FunctionEnd
!macroend

!macro setShortcut WANTED LINK
  ${If} ${WANTED} == "1"
    ${IfNot} ${FileExists} "${LINK}"
      CreateShortCut "${LINK}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
      WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
      ClearErrors
    ${EndIf}
  ${Else}
    WinShell::UninstShortcut "${LINK}"
    Delete "${LINK}"
  ${EndIf}
!macroend

!macro userPath ACTION DIR
  InitPluginsDir
  File "/oname=$PLUGINSDIR\user-path.ps1" "${BUILD_RESOURCES_DIR}\user-path.ps1"
  nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\user-path.ps1" -Action ${ACTION} -Dir "${DIR}"'
  Pop $0
  ; Tells running programs, Explorer among them, to read the environment again.
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=5000
!macroend

!macro menuEntry KEY
  WriteRegStr HKCU "${KEY}" "" "$(contextMenuLabel)"
  WriteRegStr HKCU "${KEY}" "Icon" '"$appExe",0'
  WriteRegStr HKCU "${KEY}\command" "" '"$appExe" "%V"'
!macroend

!macro customInstall
  ; An automatic update leaves shortcuts, menu entries and PATH exactly as the user has them.
  ${IfNot} ${isUpdated}
    !insertmacro setShortcut $wantDesktop "$newDesktopLink"
    !insertmacro setShortcut $wantStartMenu "$newStartMenuLink"
    ${If} $wantStartMenu != "1"
      StrCpy $launchLink "$appExe"
    ${EndIf}

    ${If} $wantContextMenu == "1"
      !insertmacro menuEntry "${FOLDER_MENU_KEY}"
      !insertmacro menuEntry "${BACKGROUND_MENU_KEY}"
    ${Else}
      DeleteRegKey HKCU "${FOLDER_MENU_KEY}"
      DeleteRegKey HKCU "${BACKGROUND_MENU_KEY}"
    ${EndIf}

    ; A previous installation may have been in another folder.
    ReadRegStr $1 HKCU "${SETUP_KEY}" "PathEntry"
    ${If} $1 != ""
      !insertmacro userPath remove "$1"
      DeleteRegValue HKCU "${SETUP_KEY}" "PathEntry"
    ${EndIf}
    ${If} $wantPath == "1"
      !insertmacro userPath add "$INSTDIR\bin"
      WriteRegStr HKCU "${SETUP_KEY}" "PathEntry" "$INSTDIR\bin"
    ${EndIf}

    WriteRegStr HKCU "${SETUP_KEY}" "DesktopShortcut" $wantDesktop
    WriteRegStr HKCU "${SETUP_KEY}" "StartMenuShortcut" $wantStartMenu
    WriteRegStr HKCU "${SETUP_KEY}" "ContextMenu" $wantContextMenu
    WriteRegStr HKCU "${SETUP_KEY}" "PathCommand" $wantPath
  ${EndIf}
!macroend

!macro customFinishPage
  Function StartApp
    ${If} ${isUpdated}
      StrCpy $1 "--updated"
    ${Else}
      StrCpy $1 ""
    ${EndIf}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd

  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW finishPageShow
  !insertmacro MUI_PAGE_FINISH

  ; A themed checkbox ignores the text colour and would be black on the dark page.
  Function finishPageShow
    System::Call 'uxtheme::SetWindowTheme(p $mui.FinishPage.Run, w " ", w " ")'
  FunctionEnd
!macroend

; Replaces electron-builder's "RMDir /r $INSTDIR", which also deletes what others put there.
!macro customRemoveFiles
  ; The working directory cannot be removed.
  SetOutPath $TEMP
  !insertmacro removeInstalledFiles
!macroend

; The update flag is also set when the installer replaces an older version: nothing is removed then.
!macro customUnInstall
  ${IfNot} ${isUpdated}
    DeleteRegKey HKCU "${FOLDER_MENU_KEY}"
    DeleteRegKey HKCU "${BACKGROUND_MENU_KEY}"
    ReadRegStr $1 HKCU "${SETUP_KEY}" "PathEntry"
    ${If} $1 != ""
      !insertmacro userPath remove "$1"
    ${EndIf}
    DeleteRegKey HKCU "${SETUP_KEY}"
    DeleteRegKey /ifempty HKCU "Software\PlanetoIDE"

    SetShellVarContext current
    ; Downloaded updates. Not settings, so they go in either case.
    RMDir /r "$LOCALAPPDATA\planetoide-updater"
    ; A silent uninstall keeps the settings unless --delete-app-data is passed.
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$(deleteData)" /SD IDNO IDNO keepData
      RMDir /r "$APPDATA\PlanetoIDE"
    keepData:
  ${EndIf}
!macroend
