const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs'), path = require('path');
const { Bridge, testConnection, localIps } = require('./core');

if (!app.requestSingleInstanceLock()) app.quit();
let win, tray, quitting = false;
const dir = app.getPath('userData'), CF = path.join(dir, 'config.json');
const readCfg = () => { try { return JSON.parse(fs.readFileSync(CF, 'utf8')) } catch (e) { return null } };
const complete = c => !!(c && c.server && c.school && c.key && c.done);
let bridge;

function createWindow(show) {
  win = new BrowserWindow({ width: 960, height: 680, minWidth: 760, minHeight: 560, show, title: 'SMCampus Bridge', autoHideMenuBar: true,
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
  tray.setToolTip('SMCampus Bridge');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open', click: () => win.show() }, { label: 'Quit (stops attendance sync)', click: () => { quitting = true; app.quit() } }]));
  tray.on('click', () => win.show());
  app.on('second-instance', () => win && win.show());

  const c = readCfg(); if (complete(c)) bridge.start(c); // already set up: just run

  ipcMain.handle('cfg:get', () => readCfg());
  ipcMain.handle('cfg:save', (_, c) => { fs.writeFileSync(CF, JSON.stringify(c, null, 2)); return true });
  ipcMain.handle('test', (_, c) => testConnection(c));
  ipcMain.handle('start', () => { bridge.start(readCfg()); return true });
  ipcMain.handle('stop', () => { bridge.stop(); return true });
  ipcMain.handle('snapshot', () => ({ state: bridge.state(), hist: bridge.hist.slice(0, 300) }));
  ipcMain.handle('ips', () => localIps());
  ipcMain.handle('auto:get', () => app.getLoginItemSettings().openAtLogin);
  ipcMain.handle('auto:set', (_, v) => { app.setLoginItemSettings({ openAtLogin: !!v, args: ['--hidden'] }); return true });
});
app.on('before-quit', () => { quitting = true });
