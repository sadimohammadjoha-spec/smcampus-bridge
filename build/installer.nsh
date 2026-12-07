!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="SMCampus Bridge"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="SMCampus Bridge" dir=in action=allow program="$INSTDIR\SMCampus Bridge.exe" enable=yes profile=any'
!macroend
!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="SMCampus Bridge"'
!macroend
