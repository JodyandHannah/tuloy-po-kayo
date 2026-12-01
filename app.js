// Tuloy Po Kayo guest list — talks to the Google Sheet through its Apps Script web app.
// Paste the web app URL (ends in /exec) between the quotes:
const API = 'https://script.google.com/macros/s/AKfycbxLbemEL0nvNnoSbU4avH14qQFZmOx5TB3lgGvZO_oi5uG2rEeBRxARBBW6YyeOe_zwrg/exec';

(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const N = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const gbp = n => '£' + (Math.round(n * 100) / 100).toLocaleString('en-GB', {minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2});
const store = {get(k){try{return localStorage.getItem(k)}catch{return null}}, set(k,v){try{localStorage.setItem(k,v)}catch{}}, del(k){try{localStorage.removeItem(k)}catch{}}};

let pin = store.get('tpk-pin') || '';
let guests = [], fees = {adult: 15, kid: 10}, filter = 'all', q = '', sort = 'name', editing = null, loaded = false;
let pending = 0, lastSync = 0, kq = '';

// ---------- server ----------
async function call(body) {
  const r = await fetch(API, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify(Object.assign({pin}, body))});
  if (!r.ok) throw new Error('Network error ' + r.status);
  const j = await r.json();
  if (!j.ok) { const e = new Error(j.error || 'error'); e.code = j.error; throw e; }
  return j;
}
function apply(j) {
  if (pending > 0) return;           // a newer local change is on its way; wait for its reply
  guests = (j.guests || []).map(g => Object.assign({}, g));
  if (j.fees) { fees = {adult: N(j.fees.adult), kid: N(j.fees.kid)};
    if (document.activeElement !== $('feeA')) $('feeA').value = fees.adult;
    if (document.activeElement !== $('feeK')) $('feeK').value = fees.kid; }
  loaded = true; lastSync = Date.now(); hideBanner(); render(); syncLine();
}
function onErr(e) {
  if (e && (e.code === 'pin' || e.code === 'setpin' || e.code === 'locked')) return askPin(e.code);
  showBanner(navigator.onLine === false ? 'You are offline — changes will not save until you reconnect.' : 'Could not reach the guest list (' + (e && e.message || 'error') + '). Retrying…');
}
let chain = Promise.resolve();
function send(body, msg) {
  pending++;
  chain = chain.then(() => call(body)).then(j => { pending--; apply(j); })
    .catch(e => { pending--; onErr(e); refresh(); });
  return chain;
}
async function refresh() {
  if (!pin || pending) return;
  try { apply(await call({action: 'list'})); } catch (e) { onErr(e); }
}
function syncLine() { $('sync').textContent = lastSync ? 'Synced with the Google Sheet at ' + new Date(lastSync).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', second: '2-digit'}) + ' · updates every 10 seconds' : ''; }
setInterval(() => { if (document.visibilityState === 'visible' && !$('ov').classList.contains('on')) refresh(); }, 10000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });

// ---------- PIN ----------
function askPin(code) {
  $('pinErr').textContent = code === 'pin' ? 'That PIN is not right. Try again.' : code === 'locked' ? 'Too many wrong tries. Wait 10 minutes and try again.' : code === 'setpin' ? 'The PIN has not been set up in the Google script yet.' : '';
  $('pin').classList.add('on'); setTimeout(() => $('pinIn').focus(), 30);
}
$('pinForm').addEventListener('submit', async e => {
  e.preventDefault(); const v = $('pinIn').value.trim(); if (!v) return;
  pin = v; $('pinGo').disabled = true; $('pinErr').textContent = 'Checking…';
  try { const j = await call({action: 'list'}); store.set('tpk-pin', pin); $('pin').classList.remove('on'); $('pinIn').value = ''; apply(j); }
  catch (err) { pin = ''; if (err.code) askPin(err.code); else $('pinErr').textContent = 'Could not connect. Check your internet and try again.'; }
  $('pinGo').disabled = false;
});
$('forget').addEventListener('click', () => { store.del('tpk-pin'); pin = ''; guests = []; loaded = false; render(); $('list').innerHTML = '<p class="empty">Locked.</p>'; askPin(''); });

// ---------- helpers ----------
const due = g => (g.due !== undefined && g.due !== null && g.due !== '') ? N(g.due) : N(g.adults) * fees.adult + N(g.kids) * fees.kid;
function status(g) { const d = due(g), p = N(g.paid); if (d <= 0 && p <= 0) return 'nofee'; if (p >= d) return 'paid'; if (p > 0) return 'part'; return 'unpaid'; }
const kidNames = g => String(g.kidNames || '').split('\n').map(s => s.trim()).filter(Boolean);
const kidCount = g => N(g.under5) + N(g.kids);
const people = g => N(g.adults) + N(g.under5) + N(g.kids);
function party(g) { const a = []; const ad = N(g.adults), u = N(g.under5), k = N(g.kids), gf = N(g.gifts);
  a.push(ad + (ad === 1 ? ' adult' : ' adults')); if (u) a.push(u + ' under 5'); if (k) a.push(k + ' aged 5–17'); if (gf) a.push(gf + (gf === 1 ? ' gift' : ' gifts')); return a.join(' · '); }
function showBanner(t) { const b = $('banner'); b.textContent = t; b.classList.add('on'); }
function hideBanner() { $('banner').classList.remove('on'); }
const byId = id => guests.find(g => g.id === id);

// ---------- render ----------
function render() {
  const list = $('list');
  const st = {all: guests.length, unpaid: 0, paid: 0, here: 0, out: 0}; let col = 0, exp = 0, ppl = 0, pin_ = 0, hp = 0, feeH = 0;
  const T = {adults: 0, under5: 0, kids: 0, gifts: 0, first: 0, cash: 0, bank: 0};
  for (const g of guests) { const s = status(g); if (s === 'paid') st.paid++; if (s === 'unpaid' || s === 'part') st.unpaid++; if (g.here) st.here++; else st.out++;
    col += N(g.paid); exp += due(g); ppl += people(g); if (g.here) pin_ += people(g); if (s !== 'nofee') { feeH++; if (s === 'paid') hp++; }
    T.adults += N(g.adults); T.under5 += N(g.under5); T.kids += N(g.kids); T.gifts += N(g.gifts); if (g.firstTime) T.first++;
    if (g.paidVia === 'cash') T.cash += N(g.paid); if (g.paidVia === 'bank') T.bank += N(g.paid); }
  $('sPaid').textContent = hp + ' of ' + feeH; $('mPaid').style.width = (feeH ? hp / feeH * 100 : 0) + '%';
  $('sCol').textContent = gbp(col); $('sColL').textContent = 'collected of ' + gbp(exp); $('mCol').style.width = (exp ? Math.min(col / exp, 1) * 100 : 0) + '%';
  $('sOwe').textContent = gbp(Math.max(exp - col, 0));
  $('sIn').textContent = pin_ + ' of ' + ppl; $('mIn').style.width = (ppl ? pin_ / ppl * 100 : 0) + '%';
  $('cAll').textContent = st.all; $('cUnpaid').textContent = st.unpaid; $('cPaid').textContent = st.paid; $('cHere').textContent = st.here; $('cOut').textContent = st.out;
  const dl = [['Households', guests.length], ['Adults', T.adults], ['Children under 5', T.under5], ['Children 5–17', T.kids], ['Total people', ppl], ['Gifts for exchange', T.gifts], ['First-timers (households)', T.first], ['Received in cash', gbp(T.cash)], ['Received by bank', gbp(T.bank)]];
  $('tot').innerHTML = dl.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('');
  if ($('kov').classList.contains('on')) renderKids();
  if (!loaded) return;
  const words = q.toLowerCase().trim(), digits = q.replace(/\D/g, '');
  let rows = guests.filter(g => { const s = status(g);
    if (filter === 'unpaid' && !(s === 'unpaid' || s === 'part')) return false; if (filter === 'paid' && s !== 'paid') return false;
    if (filter === 'here' && !g.here) return false; if (filter === 'out' && g.here) return false;
    if (!words) return true; const hay = (g.name + ' ' + (g.notes || '') + ' ' + (g.kidNames || '')).toLowerCase();
    return hay.includes(words) || (digits.length >= 3 && String(g.phone || '').replace(/\D/g, '').includes(digits)); });
  if (sort === 'name') rows.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  else if (sort === 'new') rows.sort((a, b) => String(b.registered || '').localeCompare(String(a.registered || '')));
  else rows.sort((a, b) => (due(b) - N(b.paid)) - (due(a) - N(a.paid)));
  if (!guests.length) { list.innerHTML = '<p class="empty">No guests yet. Use “+ Add guest” to start the list.</p>'; return; }
  if (!rows.length) { list.innerHTML = '<p class="empty">No one matches ' + (words ? '“' + esc(q) + '”' : 'this filter') + '.</p>'; return; }
  list.innerHTML = rows.map(g => { const s = status(g), d = due(g), p = N(g.paid);
    const badge = s === 'paid' ? 'Paid' + (g.paidVia ? ' · ' + (g.paidVia === 'cash' ? 'cash' : 'bank') : '') : s === 'part' ? 'Paid ' + gbp(p) + ' · owes ' + gbp(d - p) : s === 'nofee' ? 'No fee' : 'Not paid';
    const tags = ['<span class="tag">Plans to pay by ' + (g.plan === 'cash' ? 'cash' : 'bank transfer') + '</span>'];
    if (g.firstTime) tags.push('<span class="tag new">First time</span>');
    if (g.diet) tags.push('<span class="tag new">Diet: ' + esc(g.diet) + '</span>');
    if (g.phone) tags.push('<span class="tag">' + esc(g.phone) + '</span>');
    if (g.notes) tags.push('<span class="tag note">' + esc(g.notes) + '</span>');
    const kn = kidNames(g);
    return '<article class="g s-' + s + (g.here ? ' here' : '') + '"><button class="nm" data-edit="' + esc(g.id) + '"><span class="name">' + esc(g.name) + '</span><span class="meta">' + esc(party(g)) + '</span>' +
      (kn.length ? '<span class="kidsline">Children: ' + esc(kn.join(', ')) + '</span>' : '') + '<span class="tags">' + tags.join('') + '</span></button>' +
      '<div class="money"><b>' + gbp(d) + '</b><span class="badge">' + esc(badge) + '</span></div>' +
      '<div class="acts"><button class="tg" data-pay="' + esc(g.id) + '" aria-pressed="' + (s === 'paid') + '">' + (s === 'paid' ? '✓ Paid' : 'Mark paid') + '</button>' +
      '<button class="tg" data-in="' + esc(g.id) + '" aria-pressed="' + (!!g.here) + '">' + (g.here ? '✓ Checked in' : 'Check in') + '</button></div></article>'; }).join('');
}

// ---------- toast / undo ----------
let undoFn = null, tTimer = 0;
function toast(msg, undo) { $('tMsg').textContent = msg; undoFn = undo; $('tUndo').style.display = undo ? '' : 'none'; $('toast').classList.add('on'); clearTimeout(tTimer); tTimer = setTimeout(() => $('toast').classList.remove('on'), 6000); }
$('tUndo').addEventListener('click', () => { if (undoFn) undoFn(); undoFn = null; $('toast').classList.remove('on'); });
function patch(id, data, msg) { const g = byId(id); if (!g) return; const prev = {};
  for (const k in data) prev[k] = g[k] ?? (typeof data[k] === 'boolean' ? false : '');
  Object.assign(g, data); render(); send({action: 'update', id, data});
  toast(msg, () => { Object.assign(g, prev); render(); send({action: 'update', id, data: prev}); }); }

// ---------- list actions ----------
$('list').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.edit) return openEdit(b.dataset.edit);
  if (b.dataset.pay) { const g = byId(b.dataset.pay); if (!g) return;
    if (status(g) === 'paid') patch(g.id, {paid: 0, paidVia: '', paidAt: ''}, g.name + ' marked not paid');
    else patch(g.id, {paid: due(g), paidVia: g.paidVia || g.plan || '', paidAt: new Date().toISOString()}, g.name + ' marked paid ' + gbp(due(g))); }
  if (b.dataset.in) { const g = byId(b.dataset.in); if (!g) return;
    if (g.here) patch(g.id, {here: false, hereAt: ''}, g.name + ' un-checked');
    else patch(g.id, {here: true, hereAt: new Date().toISOString()}, g.name + ' checked in' + (status(g) === 'paid' || status(g) === 'nofee' ? '' : ' — still owes ' + gbp(due(g) - N(g.paid)))); }
});
$('q').addEventListener('input', e => { q = e.target.value; render(); });
$('chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; filter = b.dataset.f; for (const c of document.querySelectorAll('.chip')) c.setAttribute('aria-pressed', c === b); render(); });
$('sort').addEventListener('change', e => { sort = e.target.value; render(); });

// ---------- edit dialog ----------
function openEdit(id) { editing = id; const g = id ? byId(id) : {name: '', phone: '', plan: 'cash', adults: 1, under5: 0, kids: 0, gifts: 0, diet: '', firstTime: false, paid: 0, paidVia: '', here: false, notes: '', kidNames: ''}; if (!g) return;
  $('mT').textContent = id ? g.name : 'Add a guest';
  $('mH').textContent = id ? (g.registered ? 'Registered ' + new Date(g.registered).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'}) : 'Added manually') : 'For walk-ins or late registrations.';
  $('fName').value = g.name || ''; $('fPhone').value = g.phone || ''; $('fPlan').value = g.plan || 'bank'; $('fAd').value = N(g.adults); $('fU5').value = N(g.under5); $('fK').value = N(g.kids); $('fG').value = N(g.gifts);
  $('fKids').value = g.kidNames || ''; $('fDiet').value = g.diet || ''; $('fNew').checked = !!g.firstTime;
  $('fDue').value = (g.due !== undefined && g.due !== null && g.due !== '') ? g.due : ''; $('fPaid').value = N(g.paid) || ''; $('fVia').value = g.paidVia || ''; $('fHere').checked = !!g.here; $('fNotes').value = g.notes || '';
  dueHint(); $('del').style.display = id ? '' : 'none'; $('del').classList.remove('arm'); $('del').textContent = 'Delete';
  $('ov').classList.add('on'); setTimeout(() => $('fName').focus(), 30); }
function dueHint() { $('fDue').placeholder = 'Auto: ' + gbp(N($('fAd').value) * fees.adult + N($('fK').value) * fees.kid); }
['fAd', 'fK'].forEach(i => $(i).addEventListener('input', dueHint));
function closeEdit() { $('ov').classList.remove('on'); editing = null; }
$('cancel').addEventListener('click', closeEdit);
$('ov').addEventListener('click', e => { if (e.target === $('ov')) closeEdit(); });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if ($('ov').classList.contains('on')) closeEdit(); else if ($('kov').classList.contains('on')) $('kov').classList.remove('on'); });
$('fm').addEventListener('submit', e => { e.preventDefault();
  const name = $('fName').value.trim(); if (!name) { $('fName').focus(); return; }
  const paid = N($('fPaid').value), dueV = $('fDue').value.trim();
  const data = {name, phone: $('fPhone').value.trim(), plan: $('fPlan').value, adults: N($('fAd').value), under5: N($('fU5').value), kids: N($('fK').value), gifts: N($('fG').value),
    kidNames: $('fKids').value.split('\n').map(s => s.trim()).filter(Boolean).join('\n'), diet: $('fDiet').value.trim(), firstTime: $('fNew').checked,
    due: dueV === '' ? null : N(dueV), paid, paidVia: paid > 0 ? ($('fVia').value || $('fPlan').value) : '', here: $('fHere').checked, notes: $('fNotes').value.trim()};
  if (editing) { const g = byId(editing); if (!g) return closeEdit();
    if (paid !== N(g.paid)) data.paidAt = paid > 0 ? new Date().toISOString() : '';
    if (data.here !== !!g.here) data.hereAt = data.here ? new Date().toISOString() : '';
    Object.assign(g, data); send({action: 'update', id: editing, data}); toast('Saved ' + name); }
  else { const now = new Date().toISOString(); data.registered = now; data.paidAt = paid > 0 ? now : ''; data.hereAt = data.here ? now : '';
    data.id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); guests.push(data); send({action: 'add', data}); toast('Added ' + name); }
  closeEdit(); render(); });
$('del').addEventListener('click', () => { const b = $('del'); if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Tap again to delete'; return; }
  const g = byId(editing); if (!g) return; const copy = Object.assign({}, g); guests = guests.filter(x => x.id !== g.id); closeEdit(); render();
  send({action: 'delete', id: g.id}); toast('Deleted ' + g.name, () => { guests.push(copy); render(); send({action: 'add', data: copy}); }); });

// ---------- children list ----------
function kidFams() { return guests.filter(g => kidCount(g) > 0 || kidNames(g).length).sort((a, b) => String(a.name).localeCompare(String(b.name))); }
function renderKids() { const fams = kidFams(); let reg = 0, named = 0, missF = 0;
  for (const g of fams) { reg += kidCount(g); named += kidNames(g).length; if (kidNames(g).length < kidCount(g)) missF++; }
  $('kSum').innerHTML = '<span><b>' + reg + '</b> children registered</span><span><b>' + named + '</b> names added</span><span><b>' + missF + '</b> ' + (missF === 1 ? 'family' : 'families') + ' still to give names</span>';
  const w = kq.toLowerCase().trim();
  const rows = fams.filter(g => !w || String(g.name).toLowerCase().includes(w) || kidNames(g).some(n => n.toLowerCase().includes(w)));
  if (!fams.length) { $('kList').innerHTML = '<p class="empty">No families have registered children yet.</p>'; return; }
  if (!rows.length) { $('kList').innerHTML = '<p class="empty">No one matches “' + esc(kq) + '”.</p>'; return; }
  $('kList').innerHTML = rows.map(g => { const ns = kidNames(g), c = kidCount(g), u = N(g.under5), k = N(g.kids);
    const ages = [u ? u + ' under 5' : '', k ? k + ' aged 5–17' : ''].filter(Boolean).join(' · '); const miss = c - ns.length;
    return '<div class="kf"><h3>' + esc(g.name) + '<span>' + esc(ages) + (g.here ? ' · checked in' : '') + '</span></h3>' +
      (ns.length ? '<ul>' + ns.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
      (miss > 0 ? '<p class="miss">' + (ns.length ? miss + ' more ' + (miss === 1 ? 'name' : 'names') + ' to add' : 'No names added yet') + ' · <button type="button" class="nm" style="display:inline;text-decoration:underline" data-kedit="' + esc(g.id) + '">add names</button></p>' : '') + '</div>'; }).join(''); }
$('kidsBtn').addEventListener('click', () => { kq = ''; $('kq').value = ''; renderKids(); $('kov').classList.add('on'); setTimeout(() => $('kq').focus(), 30); });
$('kq').addEventListener('input', e => { kq = e.target.value; renderKids(); });
$('kClose').addEventListener('click', () => $('kov').classList.remove('on'));
$('kov').addEventListener('click', e => { if (e.target === $('kov')) return $('kov').classList.remove('on'); const b = e.target.closest('[data-kedit]'); if (b) { $('kov').classList.remove('on'); openEdit(b.dataset.kedit); setTimeout(() => $('fKids').focus(), 60); } });
$('kCopy').addEventListener('click', async () => { const lines = []; for (const g of kidFams()) for (const n of kidNames(g)) lines.push(n + ' — ' + g.name);
  if (!lines.length) { toast('No children’s names added yet'); return; }
  try { await navigator.clipboard.writeText(lines.join('\n')); toast('Copied ' + lines.length + ' names'); } catch { toast('Copy was blocked by the browser'); } });

// ---------- fees + export ----------
let feeT = 0;
function feeChange() { fees = {adult: N($('feeA').value), kid: N($('feeK').value)}; render(); clearTimeout(feeT); feeT = setTimeout(() => send({action: 'fees', data: fees}), 900); }
$('feeA').addEventListener('input', feeChange); $('feeK').addEventListener('input', feeChange);
$('csv').addEventListener('click', async () => {
  const H = ['Name', 'Mobile', 'Adults', 'Under 5', 'Aged 5-17', 'Gifts', 'Dietary', 'First time', 'Plans to pay by', 'Amount due', 'Amount paid', 'Paid by', 'Status', 'Checked in', 'Children names', 'Notes'];
  const L = {paid: 'Paid', part: 'Part paid', unpaid: 'Not paid', nofee: 'No fee'};
  const c = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [H].concat([...guests].sort((a, b) => String(a.name).localeCompare(String(b.name))).map(g => [g.name, g.phone, N(g.adults), N(g.under5), N(g.kids), N(g.gifts), g.diet, g.firstTime ? 'Yes' : 'No', g.plan, due(g), N(g.paid), g.paidVia, L[status(g)], g.here ? 'Yes' : 'No', kidNames(g).join('; '), g.notes]));
  const text = rows.map(r => r.map(c).join(',')).join('\n');
  try { await navigator.clipboard.writeText(text); toast('Copied ' + guests.length + ' guests — paste into a spreadsheet'); }
  catch { const t = $('csvBox'); t.style.display = 'block'; t.value = text; t.focus(); t.select(); toast('Select all in the box below and copy'); } });

$('add').addEventListener('click', () => openEdit(null));
$('feeA').value = fees.adult; $('feeK').value = fees.kid; render();

// ---------- start ----------
if (API.indexOf('/exec') < 0) { $('list').innerHTML = '<p class="empty">This site is not connected to the Google Sheet yet.</p>'; }
else if (!pin) askPin('');
else { $('list').innerHTML = '<p class="empty">Loading guest list…</p>'; refresh(); }
})();
