const $ = id => document.getElementById(id), LAB = ['Step 1 of 3 · Server', 'Step 2 of 3 · Machine', 'Step 3 of 3 · Finish', ''];
let step = 1, cfg = {}, running = false;
const val = id => $(id).value.trim(), mode = () => document.querySelector('input[name=mode]:checked').value;
const msg = (id, t, ok) => { const m = $(id); m.textContent = t || ''; m.className = 'msg' + (t ? (ok ? ' ok' : ' er') : '') };
const collect = () => ({ server: val('server'), school: val('school'), key: val('key'), mode: mode(), listenPort: +val('listenPort') || 8081,
  deviceIp: val('deviceIp'), devicePort: +val('devicePort') || 4370, everySeconds: +val('everySeconds') || 120 });

const lockInfo = c => { $('locked').textContent = `Sending ${c.school} attendance to ${c.server}. Settings are locked on this PC.`; };
function show(n) {
  step = n; document.body.classList.toggle('dash', n === 4);
  for (let i = 1; i <= 4; i++) { $('p' + i).classList.toggle('show', i === n); $('s' + i).className = i <= n ? 'on' : '' }
  $('lbl').textContent = LAB[n - 1]; $('back').style.visibility = (n === 1 || n === 4) ? 'hidden' : 'visible';
  $('next').style.display = n === 4 ? 'none' : ''; document.querySelector('footer').style.display = n === 4 ? 'none' : '';
  $('next').textContent = n === 3 ? 'Finish & start' : 'Next';
  if (n === 2) refreshIps();
  if (n === 3) { const c = collect(); $('sum').textContent = `${c.school} @ ${c.server} · ` + (c.mode === 'push' ? `machine sends to this PC (port ${c.listenPort})` : `reading machine ${c.deviceIp}:${c.devicePort}`) }
}
async function refreshIps() { const l = await api.ips(); $('ips').innerHTML = (l.length ? l : ['(no network found)']).map(i => `<span class="ip">${i}</span>`).join(''); $('portShow').textContent = val('listenPort') || 8081 }
function setMode() { const m = mode(); $('push').style.display = m === 'push' ? '' : 'none'; $('pull').style.display = m === 'pull' ? '' : 'none'; $('o-push').classList.toggle('sel', m === 'push'); $('o-pull').classList.toggle('sel', m === 'pull') }
document.querySelectorAll('input[name=mode]').forEach(r => r.onchange = setMode); $('listenPort').oninput = () => $('portShow').textContent = val('listenPort');

$('next').onclick = async () => {
  const b = $('next'); b.disabled = true;
  try {
    if (step === 1) {
      msg('m1', 'Checking...', true); const c = collect(), r = await api.test(c); msg('m1', r.msg, r.ok); if (r.ok) show(2);
    } else if (step === 2) {
      const c = collect();
      if (c.mode === 'pull' && !c.deviceIp) return msg('m2', 'Enter the machine IP address.', false);
      msg('m2', ''); show(3);
    } else if (step === 3) {
      msg('m3', ''); const c = collect(); c.done = true; const sv = await api.saveCfg(c); if (!sv.ok) return msg('m3', sv.msg, false); lockInfo(c); await api.setAuto($('auto').checked); await api.start(); show(4);
    }
  } finally { b.disabled = false }
};
$('back').onclick = () => { if (step > 1 && step < 4) show(step - 1) };
$('toggle').onclick = async () => { running ? await api.stop() : await api.start() };

const PERSON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function when(t) {
  const now = new Date(), y = new Date(now.getTime() - 864e5), day = t.slice(0, 10), tm = t.slice(11, 16);
  return (day === dayKey(now) ? 'Today' : day === dayKey(y) ? 'Yesterday' : day) + ', ' + tm;
}
function render({ state: s, hist }) {
  running = s.running;
  const st = !running ? 'off' : s.err ? 'er' : 'ok';
  $('hero').className = 'hero ' + st;
  $('stxt').textContent = { ok: 'Everything is working', er: 'Needs attention', off: 'Sync is stopped' }[st];
  $('hsub').textContent = { ok: 'Punches from the machine are being sent to SMCampus.', er: 'Punches stay safe on this PC until sending works again.', off: 'No punches are being collected. Press Start sync to continue.' }[st];
  $('serr').textContent = s.err || '';
  $('toggle').textContent = running ? 'Stop sync' : 'Start sync'; $('toggle').className = running ? '' : 'p';

  const w = s.waiting || 0;
  $('st-wait').textContent = w; $('stat-wait').classList.toggle('warn', w > 0);
  $('wait-sub').textContent = w > 0 ? 'Will send automatically' : 'All caught up';
  $('waitnote').textContent = `${w} punch${w === 1 ? ' is' : 'es are'} waiting to be sent. They go out automatically when the connection is working.`;
  $('waitnote').classList.toggle('show', w > 0 && running);
  $('st-last').textContent = s.lastSent ? s.lastSent.slice(11, 16) : '-';
  $('st-mach').textContent = s.machineSeen ? s.machineSeen.slice(11, 16) : '-';

  const d = dayKey(new Date());
  $('st-today').textContent = hist.filter(h => h.t.startsWith(d)).length;
  const rows = hist.slice().sort((a, b) => a.t < b.t ? 1 : -1).slice(0, 100);
  $('pcount').textContent = rows.length ? `Latest ${rows.length}` : '';
  $('rows').innerHTML = rows.length ? rows.map(h => `<div class="pl"><div class="av">${PERSON}</div><div class="who"><b>Machine ID ${h.u.replace(/[<>&]/g, '')}</b><span>${when(h.t)}</span></div><span class="tag ${h.sent ? 's' : 'w'}">${h.sent ? 'Sent' : 'Waiting'}</span></div>`).join('')
    : `<div class="empty"><div class="av">${PERSON}</div><b>No punches yet</b>When someone uses the machine, their punch will show up here.</div>`;
}
api.onUpdate(render);
api.onLog(l => { const e = $('log'); e.textContent = (e.textContent + l + '\n').split('\n').slice(-60).join('\n'); e.scrollTop = e.scrollHeight });

(async () => {
  cfg = await api.getCfg() || {};
  for (const k of ['server', 'school', 'key', 'listenPort', 'deviceIp', 'devicePort', 'everySeconds']) if (cfg[k] != null) $(k).value = cfg[k];
  if (cfg.mode === 'pull') document.querySelector('input[value=pull]').checked = true; setMode();
  $('auto').checked = await api.getAuto() || !cfg.done;
  if (cfg.done) lockInfo(cfg);
  render(await api.snapshot()); show(cfg.done ? 4 : 1);
})();
