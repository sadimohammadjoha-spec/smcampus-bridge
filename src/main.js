const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, safeStorage } = require('electron');
const fs = require('fs'), path = require('path');
const { Bridge, testConnection, localIps, validateCfg } = require('./core');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
let win, tray, quitting = false;
const dir = app.getPath('userData'), CF = path.join(dir, 'config.json');
// The key is stored encrypted with Windows DPAPI (safeStorage), so config.json never holds it in plain text.
const canEnc = () => { try { return safeStorage.isEncryptionAvailable() } catch (e) { return false } };
const writeCfg = c => {
  const o = Object.assign({}, c);
  if (canEnc() && o.key) { o.keyEnc = safeStorage.encryptString(o.key).toString('base64'); delete o.key }
  fs.writeFileSync(CF, JSON.stringify(o, null, 2));
};
const readCfg = () => {
  let c; try { c = JSON.parse(fs.readFileSync(CF, 'utf8')) } catch (e) { return null }
  if (c.keyEnc) { try { c.key = safeStorage.decryptString(Buffer.from(c.keyEnc, 'base64')); delete c.keyEnc } catch (e) { c.key = '' } }
  else if (c.key && canEnc()) { try { writeCfg(c) } catch (e) {} } // old plain-text config: encrypt it now
  return c;
};
const AF = path.join(dir, 'auto.json');
const autoPref = () => { try { return JSON.parse(fs.readFileSync(AF, 'utf8')).enabled !== false } catch (e) { return true } }; // default: ON
const applyAuto = v => { if (!app.isPackaged) return; app.setLoginItemSettings({ openAtLogin: !!v, path: process.execPath, args: ['--hidden'] }) };
const complete = c => !!(c && c.server && c.school && c.key && c.done);
let bridge, updateReady = false;

// Auto-update from GitHub Releases (only in the installed app, never during npm start).
function setupUpdates() {
  if (!app.isPackaged) return;
  let au; try { au = require('electron-updater').autoUpdater } catch (e) { return }
  const log = t => bridge && bridge.log('update:', t);
  au.autoDownload = true; au.autoInstallOnAppQuit = true;
  au.on('error', e => log('check failed - ' + (e && e.message ? e.message.split('\n')[0] : e)));
  au.on('update-available', i => log('new version ' + i.version + ' found, downloading'));
  au.on('before-quit-for-update', () => { quitting = true });
  au.on('update-downloaded', i => {
    updateReady = true; log('version ' + i.version + ' is ready');
    tray.setContextMenu(buildMenu());
    try { tray.displayBalloon({ title: 'Attendance update ready', content: 'Right-click the tray icon and choose "Install update & restart".' }) } catch (e) {}
    au.__install = () => { quitting = true; au.quitAndInstall(true, true) };
  });
  global.__au = au;
  const check = () => au.checkForUpdates().catch(() => {});
  setTimeout(check, 30000); setInterval(check, 6 * 3600 * 1000);
}
function buildMenu() {
  const items = [{ label: 'Open', click: () => win.show() }];
  if (updateReady) items.push({ label: 'Install update & restart', click: () => global.__au.__install() });
  items.push({ label: 'Quit (stops attendance sync)', click: () => { quitting = true; app.quit() } });
  return Menu.buildFromTemplate(items);
}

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
  tray.setContextMenu(buildMenu());
  tray.on('click', () => win.show());
  app.on('second-instance', () => win && win.show());

  setupUpdates();
  applyAuto(autoPref()); // re-register on every launch so Windows startup entry never gets lost
  const c = readCfg(); if (complete(c)) bridge.start(c); // already set up: just run

  ipcMain.handle('cfg:get', () => { const c = readCfg(); if (c && c.done) c.key = ''; return c }); // key never goes back to the screen once saved
  ipcMain.handle('cfg:save', (_, c) => { if (complete(readCfg())) return { ok: false, msg: 'Settings are locked.' }; /* LOCKED after first setup */ const v = validateCfg(c); if (!v.ok) return v; writeCfg(v.cfg); return { ok: true } });
  ipcMain.handle('test', (_, c) => { const v = validateCfg(Object.assign({ mode: 'push' }, c, { deviceIp: '0.0.0.0' })); return v.ok ? testConnection(v.cfg) : v });
  ipcMain.handle('start', () => { bridge.start(readCfg()); return true });
  ipcMain.handle('stop', () => { bridge.stop(); return true });
  ipcMain.handle('snapshot', () => ({ state: bridge.state(), hist: bridge.hist.slice(0, 300) }));
  ipcMain.handle('ips', () => localIps());
  ipcMain.handle('auto:get', () => autoPref());
  ipcMain.handle('auto:set', (_, v) => { fs.writeFileSync(AF, JSON.stringify({ enabled: !!v })); applyAuto(v); return true });
});
app.on('before-quit', () => { quitting = true });
