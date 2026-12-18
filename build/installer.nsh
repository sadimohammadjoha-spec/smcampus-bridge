!macro customInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Attendance"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Attendance" dir=in action=allow program="$INSTDIR\Attendance.exe" enable=yes profile=any'
!macroend
!macro customUnInstall
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Attendance"'
!macroend
