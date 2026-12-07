SMCampus Bridge (Windows app)

BUILD (on a Windows PC with Node.js 18+ installed, internet needed once):
  1. Open this folder in Command Prompt
  2. npm install
  3. npm run build
  -> dist\SMCampus Bridge Setup 1.0.0.exe   (give this file to any school)

TEST without building:  npm install  then  npm start

On the school PC: run the Setup, open "SMCampus Bridge", fill 3 steps, done.
The installer also allows the app through Windows Firewall, so no .bat files are needed.
Settings are stored in %APPDATA%\SMCampus Bridge (config.json, queue.json, history.json).
