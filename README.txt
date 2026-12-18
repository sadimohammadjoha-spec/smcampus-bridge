Attendance (Windows app)

BUILD (on a Windows PC with Node.js 18+ installed, internet needed once):
  1. Open this folder in Command Prompt
  2. npm install
  3. npm run build
  -> dist\Attendance Setup 1.0.0.exe   (give this file to any school)

TEST without building:  npm install  then  npm start

On the school PC: run the Setup, open "Attendance", fill 3 steps, done.
The installer also allows the app through Windows Firewall, so no .bat files are needed.
Settings are stored in %APPDATA%\Attendance (config.json, queue.json, history.json).

SETTINGS LOCK: after the first setup the server, school, key and machine settings cannot be edited in the app.
To reset on a PC: quit the app from the tray, delete %APPDATA%\Attendance\config.json, open the app again.
