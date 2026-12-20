// Bridge engine (from the original bridge.js), now a class the app can start/stop and watch.
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { EventEmitter } = require('events');
const p2 = n => String(n).padStart(2, '0');
const fmt = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch (e) { return d } };
const writeJ = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f) };
const base = s => String(s).replace(/\/+$/, '');
// School time zone (Bangladesh by default). Used for "now" so a wrongly-set PC time zone cannot break the 3-day filter.
const TZ = 'Asia/Dhaka';
const nowIn = (tz, ms = Date.now()) => { try { return new Intl.DateTimeFormat('sv-SE', { timeZone: tz || TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(ms)) } catch (e) { return fmt(new Date(ms)) } };

// Checks and cleans a settings object. Returns { ok, msg, cfg }. Only known fields are kept.
function validateCfg(c) {
  c = c || {};
  const server = String(c.server || '').trim(), school = String(c.school || '').trim(), key = String(c.key || '').trim();
  try { const u = new URL(server); if (!/^https?:$/.test(u.protocol)) throw 0 } catch (e) { return { ok: false, msg: 'Server address must start with http:// or https://' } }
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(school)) return { ok: false, msg: 'School name/slug can only have letters, numbers, dot, dash and underscore.' };
  if (!key || key.length > 300) return { ok: false, msg: 'Key is missing or too long.' };
  const mode = c.mode === 'pull' ? 'pull' : 'push';
  const port = (v, d) => { const n = parseInt(v, 10); return Number.isInteger(n) ? n : d };
  const listenPort = port(c.listenPort, 8081), devicePort = port(c.devicePort, 4370), everySeconds = port(c.everySeconds, 120);
  if (listenPort < 1 || listenPort > 65535 || devicePort < 1 || devicePort > 65535) return { ok: false, msg: 'Port must be between 1 and 65535.' };
  if (everySeconds < 10 || everySeconds > 3600) return { ok: false, msg: 'Read interval must be between 10 and 3600 seconds.' };
  const deviceIp = String(c.deviceIp || '').trim();
  if (mode === 'pull' && !/^[A-Za-z0-9.-]{1,100}$/.test(deviceIp)) return { ok: false, msg: 'Enter a valid machine IP address.' };
  return { ok: true, cfg: { server: base(server), school, key, mode, listenPort, deviceIp, devicePort, everySeconds, done: !!c.done } };
}

const url = c => `${base(c.server)}/api/s/${encodeURIComponent(c.school)}/punch`;

function localIps() {
  const out = [];
  for (const l of Object.values(os.networkInterfaces())) for (const a of l || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}

async function testConnection(c) {
  if (!c.server || !c.school || !c.key) return { ok: false, msg: 'Server, school and key are all required.' };
  try {
    const r = await fetch(url(c), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Punch-Key': c.key }, body: JSON.stringify({ punches: [] }), signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, msg: 'Connected to the server.' };
    if (r.status === 401 || r.status === 403) return { ok: false, msg: 'The server rejected the key. Check the key from School setup.' };
    if (r.status === 404) return { ok: false, msg: 'School not found. Check the school name/slug and server address.' };
    return { ok: true, msg: `Server reachable (reply ${r.status}${j.error ? ': ' + j.error : ''}).` };
  } catch (e) { return { ok: false, msg: 'Cannot reach the server. Check the address and the internet connection.' } }
}

class Bridge extends EventEmitter {
  constructor(dir) {
    super();
    this.QF = path.join(dir, 'queue.json'); this.SF = path.join(dir, 'state.json'); this.HF = path.join(dir, 'history.json');
    this.queue = readJ(this.QF, []); this.hist = readJ(this.HF, []);
    this.running = false; this.flushing = false; this.srv = null; this.timer = null; this.run = 0;
    this.lastSent = null; this.machineSeen = null; this.err = '';
  }
  log(...a) { this.emit('log', fmt(new Date()) + '  ' + a.join(' ')) }
  state() { return { running: this.running, mode: this.cfg && this.cfg.mode, waiting: this.queue.length, lastSent: this.lastSent, machineSeen: this.machineSeen, err: this.err } }
  changed() { writeJ(this.HF, this.hist); this.emit('update', { state: this.state(), hist: this.hist.slice(0, 300) }) }

  enqueue(list) {
    const seen = new Set(this.queue.map(p => p.u + '|' + p.t).concat(this.hist.map(p => p.u + '|' + p.t))), lim = nowIn(this.cfg && this.cfg.tz, Date.now() - 3 * 864e5), soon = nowIn(this.cfg && this.cfg.tz, Date.now() + 10 * 60e3), future = list.filter(p => p.t > soon).length;
    if (future) this.log(`WARNING: ${future} punch(es) are dated in the future. The machine clock is probably wrong - please set the machine date/time.`);
    let n = 0;
    for (const p of list) { const k = p.u + '|' + p.t; if (p.t > lim && !seen.has(k)) { seen.add(k); this.queue.push(p); this.hist.unshift({ u: p.u, t: p.t, sent: false }); n++ } }
    if (n) { writeJ(this.QF, this.queue); this.hist = this.hist.slice(0, 500) }
    this.changed(); return n;
  }
  async flush() {
    if (this.flushing || !this.queue.length || !this.running) return; this.flushing = true;
    try {
      while (this.queue.length) {
        const part = this.queue.slice(0, 500);
        const r = await fetch(url(this.cfg), { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Punch-Key': this.cfg.key }, body: JSON.stringify({ punches: part }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`server ${r.status}: ${j.error || ''}`);
        this.queue = this.queue.slice(part.length); writeJ(this.QF, this.queue);
        const ks = new Set(part.map(p => p.u + '|' + p.t)); for (const h of this.hist) if (ks.has(h.u + '|' + h.t)) h.sent = true;
        this.lastSent = fmt(new Date()); this.err = '';
        this.log(`sent ${part.length} punches: students ${j.marked}, teachers ${j.teachers}` + (j.unknown && j.unknown.length ? `; unknown machine IDs: ${j.unknown.join(', ')}` : ''));
        this.changed();
      }
    } catch (e) { this.err = 'Cannot send to server yet'; this.log('cannot send yet:', e.message, `(${this.queue.length} waiting, will retry)`); this.changed() }
    this.flushing = false;
  }

  start(cfg) {
    this.stop(); this.cfg = Object.assign({ mode: 'push', listenPort: 8081, devicePort: 4370, everySeconds: 120 }, cfg);
    this.running = true; this.err = ''; this.run++;
    this.log(`bridge started (${this.cfg.mode} mode, school ${this.cfg.school})`);
    this.timer = setInterval(() => this.flush(), 10000);
    this.cfg.mode === 'pull' ? this.startPull(this.run) : this.startPush();
    this.flush(); this.changed();
  }
  stop() {
    this.running = false; this.run++;
    if (this.timer) clearInterval(this.timer); this.timer = null;
    if (this.srv) { try { this.srv.close() } catch (e) {} this.srv = null }
    this.changed();
  }

  startPush() {
    const self = this;
    this.srv = http.createServer((req, res) => {
      let body = ''; req.on('data', c => { body += c; if (body.length > 4e6) req.destroy() });
      req.on('end', () => {
        const u = new URL(req.url, 'http://x'), p = u.pathname.toLowerCase(), sn = u.searchParams.get('SN') || '';
        const reply = t => { res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Length': Buffer.byteLength(t) }); res.end(t) };
        self.machineSeen = fmt(new Date());
        if (p === '/iclock/cdata' && req.method === 'GET') return reply(`GET OPTION FROM: ${sn}\nATTLOGStamp=None\nOPERLOGStamp=9999\nATTPHOTOStamp=None\nErrorDelay=30\nDelay=10\nTransTimes=00:00;14:05\nTransInterval=1\nTransFlag=TransData AttLog\tOpLog\nRealtime=1\nEncrypt=0\n`);
        if (p === '/iclock/cdata' && req.method === 'POST' && (u.searchParams.get('table') || '').toUpperCase() === 'ATTLOG') {
          const list = [];
          for (const line of body.split(/\r?\n/)) {
            if (!line.trim()) continue;
            let c = line.split('\t'), pin = (c[0] || '').trim(), t = (c[1] || '').trim();
            if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t)) { const m = /^(\S+)\s+(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/.exec(line.trim()); if (!m) continue; pin = m[1]; t = m[2] }
            list.push({ u: pin, t });
          }
          const n = self.enqueue(list); self.log(`machine ${sn}: ${list.length} punches received (${n} new)`); self.flush();
          return reply('OK:' + list.length);
        }
        self.changed(); return reply('OK');
      });
    });
    this.srv.on('error', e => { this.err = e.code === 'EADDRINUSE' ? `Port ${this.cfg.listenPort} is already in use` : e.message; this.log('listen error:', this.err); this.changed() });
    this.srv.listen(this.cfg.listenPort, () => this.log(`waiting for the machine on port ${this.cfg.listenPort}`));
  }

  async pullOnce() {
    let ZKLib; try { ZKLib = require('node-zklib') } catch (e) { throw new Error('node-zklib is missing from the installed app (reinstall / rebuild)') }
    const zk = new ZKLib(this.cfg.deviceIp, this.cfg.devicePort, 10000, 4000);
    try {
      await zk.createSocket(); const res = await zk.getAttendances(); this.machineSeen = fmt(new Date());
      const st = readJ(this.SF, {}), from = st.last || nowIn(this.cfg.tz, Date.now() - 3 * 864e5);
      try { const dt = await zk.getTime(), skew = Math.abs(Date.now() - new Date(dt).getTime()); if (skew > 5 * 60e3) this.log(`WARNING: machine clock is ${Math.round(skew / 60e3)} min different from this PC. Please correct the machine time.`) } catch (e) { /* older firmware: skip clock check */ }
      const list = ((res && res.data) || []).map(l => ({ u: String(l.deviceUserId), t: fmt(new Date(l.recordTime)) })).filter(p => p.t > from).sort((a, b) => a.t < b.t ? -1 : 1);
      if (list.length) { this.enqueue(list); writeJ(this.SF, { last: list[list.length - 1].t }); this.log(`machine: ${list.length} new punches`) }
    } finally { try { await zk.disconnect() } catch (e) {} }
  }
  startPull(id) {
    if (!this.cfg.deviceIp) { this.err = 'Machine IP is missing'; this.changed(); return }
    (async () => {
      while (this.running && this.run === id) {
        try { await this.pullOnce(); this.err = ''; await this.flush() } catch (e) { this.err = 'Cannot reach the machine'; this.log('machine error:', e.message) }
        this.changed();
        await new Promise(r => setTimeout(r, this.cfg.everySeconds * 1000));
      }
    })();
  }
}
module.exports = { Bridge, testConnection, localIps, validateCfg };
