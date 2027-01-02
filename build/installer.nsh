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
