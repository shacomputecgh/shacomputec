; Put the Shacomputec developer icon on the Windows desktop and Start Menu shortcuts.
; The exe itself is not edited (signAndEditExecutable is off), so the shortcut
; points to the bundled developer-icon.ico.
!macro customInstall
  IfFileExists "$INSTDIR\resources\developer-icon.ico" 0 done_icon
    ${ifNot} ${isNoDesktopShortcut}
      CreateShortCut "$newDesktopLink" "$appExe" "" "$INSTDIR\resources\developer-icon.ico" 0 "" "" "${APP_DESCRIPTION}"
      ClearErrors
      WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
    ${endIf}
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$INSTDIR\resources\developer-icon.ico" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
    System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
  done_icon:
!macroend

; Choose School Administrator or Developer while installing.
; School Administrator needs no password. Developer needs the saved developer email and password at first start.
; This macro is inserted after MUI2, so MUI_HEADER_TEXT and the dialog controls are ready.
!include nsDialogs.nsh
!include LogicLib.nsh

!macro customPageAfterChangeDir
  Var SkulflowRoleDeveloper

  Function SkulflowRolePageCreate
    !insertmacro MUI_HEADER_TEXT "Choose how to use this installation" "Choose School Administrator for a school, or Developer for Shacomputec."
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateRadioButton} 8% 18% 84% 16u "School Administrator - for a school. No password is needed."
    Pop $R0
    ${NSD_Check} $R0
    ${NSD_CreateRadioButton} 8% 40% 84% 16u "Developer - for Shacomputec. Developer email and password are required at first start."
    Pop $SkulflowRoleDeveloper
    ${NSD_CreateLabel} 8% 64% 84% 34u "A school license works on two devices only. The developer account is exempt. Register the developer email and password in the Developer Console on the website first."
    Pop $0
    nsDialogs::Show
  FunctionEnd

  Function SkulflowRolePageLeave
    ${NSD_GetState} $SkulflowRoleDeveloper $0
    ${If} $0 == 1
      WriteRegStr HKCU "Software\Shacomputec\SkulFlow" "InstallRole" "developer"
    ${Else}
      WriteRegStr HKCU "Software\Shacomputec\SkulFlow" "InstallRole" "admin"
    ${EndIf}
  FunctionEnd

  Page custom SkulflowRolePageCreate SkulflowRolePageLeave
!macroend
