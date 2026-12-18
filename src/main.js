const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs'), path = require('path');
const { Bridge, testConnection, localIps } = require('./core');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
let win, tray, quitting = false;
const dir = app.getPath('userData'), CF = path.join(dir, 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(CF, 'utf8')) } catch (e) { return null } };
const AF = path.join(dir, 'auto.json');
const autoPref = () => { try { return JSON.parse(fs.readFileSync(AF, 'utf8')).enabled !== false } catch (e) { return true } }; // default: ON
const applyAuto = v => { if (!app.isPackaged) return; app.setLoginItemSettings({ openAtLogin: !!v, path: process.execPath, args: ['--hidden'] }) };
const complete = c => !!(c && c.server && c.school && c.key && c.done);
let bridge;

function createWindow(show) {
  win = new BrowserWindow({ width: 960, height: 740, minWidth: 760, minHeight: 560, show, title: 'Attendance', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide() } }); // keep running in the tray
}

app.whenReady().then(() => {
  fs.mkdirSync(dir, { recursive: true });
  bridge = new Bridge(dir);
  const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d) };
  bridge.on('update', d => send('update', d)); bridge.on('log', l => send('log', l));

  createWindow(!process.argv.includes('--hidden'));
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('Attendance');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open', click: () => win.show() }, { label: 'Quit (stops attendance sync)', click: () => { quitting = true; app.quit() } }]));
  tray.on('click', () => win.show());
  app.on('second-instance', () => win && win.show());

  applyAuto(autoPref()); // re-register on every launch so Windows startup entry never gets lost
  const c = readCfg(); if (complete(c)) bridge.start(c); // already set up: just run

  ipcMain.handle('cfg:get', () => { const c = readCfg(); if (c && c.done) c.key = ''; return c }); // key never goes back to the screen once saved
  ipcMain.handle('cfg:save', (_, c) => { if (complete(readCfg())) return false; /* LOCKED after first setup */ fs.writeFileSync(CF, JSON.stringify(c, null, 2)); return true });
  ipcMain.handle('test', (_, c) => testConnection(c));
  ipcMain.handle('start', () => { bridge.start(readCfg()); return true });
  ipcMain.handle('stop', () => { bridge.stop(); return true });
  ipcMain.handle('snapshot', () => ({ state: bridge.state(), hist: bridge.hist.slice(0, 300) }));
  ipcMain.handle('ips', () => localIps());
  ipcMain.handle('auto:get', () => autoPref());
  ipcMain.handle('auto:set', (_, v) => { fs.writeFileSync(AF, JSON.stringify({ enabled: !!v })); applyAuto(v); return true });
});
app.on('before-quit', () => { quitting = true });
