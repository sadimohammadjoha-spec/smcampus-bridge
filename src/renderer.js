const $ = id => document.getElementById(id), LAB = ['Step 1 of 3 · Server', 'Step 2 of 3 · Machine', 'Step 3 of 3 · Finish', ''];
let step = 1, cfg = {}, running = false;
const val = id => $(id).value.trim(), mode = () => document.querySelector('input[name=mode]:checked').value;
const msg = (id, t, ok) => { const m = $(id); m.textContent = t || ''; m.className = 'msg' + (t ? (ok ? ' ok' : ' er') : '') };
const collect = () => ({ server: val('server'), school: val('school'), key: val('key'), mode: mode(), listenPort: +val('listenPort') || 8081,
  deviceIp: val('deviceIp'), devicePort: +val('devicePort') || 4370, everySeconds: +val('everySeconds') || 120 });

const lockInfo = c => { $('locked').textContent = `${c.school} @ ${c.server} · settings are locked`; };
function show(n) {
  step = n;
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
      const c = collect(); c.done = true; if (!await api.saveCfg(c)) return; lockInfo(c); await api.setAuto($('auto').checked); await api.start(); show(4);
    }
  } finally { b.disabled = false }
};
$('back').onclick = () => { if (step > 1 && step < 4) show(step - 1) };
$('toggle').onclick = async () => { running ? await api.stop() : await api.start() };

function render({ state: s, hist }) {
  running = s.running; $('toggle').textContent = running ? 'Stop' : 'Start';
  $('dot').className = 'dot ' + (!running ? '' : s.err ? 'r' : 'g'); $('stxt').textContent = !running ? 'Stopped' : s.err ? 'Problem' : 'Running';
  $('serr').textContent = s.err || ''; $('st-wait').textContent = s.waiting; $('st-last').textContent = s.lastSent ? s.lastSent.slice(11) : '-';
  $('st-mach').textContent = s.machineSeen ? s.machineSeen.slice(11) : '-';
  const today = new Date(), d = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  $('st-today').textContent = hist.filter(h => h.t.startsWith(d)).length;
  const rows = hist.slice().sort((a, b) => a.t < b.t ? 1 : -1).slice(0, 100);
  $('rows').innerHTML = rows.length ? rows.map(h => `<tr><td>${h.u.replace(/[<>&]/g, '')}</td><td>${h.t}</td><td><span class="tag ${h.sent ? 's' : 'w'}">${h.sent ? 'Sent' : 'Waiting'}</span></td></tr>`).join('') : '<tr><td colspan="3" class="hint">No punches yet.</td></tr>';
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
