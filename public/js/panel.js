import { $, $$, esc, money, api, toast, icon, openSheet, confirmBox, setBrand, store, fmtTime, fmtDateTime, fmtDay, ago, resizeImage } from './lib.js';
const LOC = location.origin + (location.pathname.split('/panel')[0] || '/dontito');
import qrcode from '/vendor/qrcode.mjs';

const app = $('#app');
const P = {
  token: null,
  role: null,
  view: 'pedidos',
  feed: null,
  settings: null,
  menu: null,
  seenOrders: null,
  seenCalls: null,
  poll: null,
  info: null,
};
const isAdmin = () => P.role === 'admin';
const TZ = () => P.info?.restaurant?.timezone || 'America/Argentina/Buenos_Aires';
const call = (path, opts = {}) => api(path, { ...opts, token: P.token }).catch((e) => {
  if (e.status === 401) logout();
  throw e;
});

const NAV = [
  ['pedidos', 'list', 'Pedidos', false],
  ['llamados', 'bell', 'Llamados', false],
  ['reservas', 'calendar', 'Reservas', false],
  ['agotados', 'x', 'Agotados', false],
  ['resumen', 'chart', 'Resumen', true],
  ['carta', 'plate', 'Carta', true],
  ['mesas', 'qr', 'Mesas y QR', true],
  ['clientes', 'people', 'Clientes', true],
  ['opiniones', 'star', 'Opiniones', true],
  ['seguimiento', 'star', 'Fidelización', true],
  ['mensajes', 'chat', 'WhatsApp', true],
  ['ajustes', 'gear', 'Ajustes', true],
];
const TYPE = { mesa: 'Mesa', retiro: 'Retiro', delivery: 'Delivery', reserva: 'Reserva' };
const PAY = { mercadopago: 'Mercado Pago', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };

/* ---------- Arranque ---------- */

async function boot() {
  try {
    P.info = await api('/api/public/menu');
    setBrand(P.info.restaurant.color);
    document.title = 'Panel · ' + P.info.restaurant.name;
  } catch { /* sigue igual */ }
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (P.token && $('.shell') && h !== P.view && NAV.some((n) => n[0] === h && (!n[3] || isAdmin()))) setView(h);
  });
  if (!P.token) return renderLogin();
  const v = location.hash.slice(1);
  if (NAV.some((n) => n[0] === v && (!n[3] || isAdmin()))) P.view = v;
  renderShell();
}

function renderLogin() {
  const name = P.info?.restaurant?.name || 'Panel';
  app.innerHTML = `
    <div class="login">
      <form class="login-card" autocomplete="off">
        <div class="brand-mark">${esc(name.slice(0, 1))}</div>
        <h1>${esc(name)}</h1>
        <p class="muted">Ingresá tu PIN</p>
        <input class="pin" id="pin" type="password" inputmode="numeric" maxlength="8" aria-label="PIN" autofocus>
        <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map((k) => `<button type="button" ${k === '' ? 'disabled class="blank"' : ''} data-k="${k}">${k}</button>`).join('')}</div>
        <p class="form-error" hidden></p>
        <button class="btn primary block lg" type="submit">Entrar</button>
      </form>
    </div>`;
  const form = $('.login-card');
  const pin = $('#pin');
  $('.pad').onclick = (e) => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    const k = b.dataset.k;
    pin.value = k === '⌫' ? pin.value.slice(0, -1) : (pin.value + k).slice(0, 8);
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = $('.form-error');
    try {
      const r = await api('/api/staff/login', { method: 'POST', body: { pin: pin.value } });
      P.token = r.token;
      P.role = r.role;
      store.del('mx_staff');
      store.del('mx_role');
      renderShell();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      pin.value = '';
      form.classList.add('shake');
      setTimeout(() => form.classList.remove('shake'), 400);
    }
  };
}

function logout() {
  store.del('mx_staff');
  store.del('mx_role');
  P.token = null;
  clearTimeout(P.poll);
  P.seenOrders = P.seenCalls = null;
  renderLogin();
}

/* ---------- Estructura ---------- */

function renderShell() {
  const items = NAV.filter((n) => !n[3] || isAdmin());
  app.innerHTML = `
    <div class="shell">
      <aside class="side">
        <div class="side-head"><div class="brand-mark sm">${esc((P.info?.restaurant?.name || 'P').slice(0, 1))}</div><div><b>${esc(P.info?.restaurant?.name || 'Panel')}</b><small>${isAdmin() ? 'Dueño' : 'Mozo'}</small></div></div>
        <nav class="nav">
          ${items.map(([id, ic, label]) => `<a href="#${id}" data-view="${id}" class="${P.view === id ? 'on' : ''}">${icon(ic, 19)}<span>${label}</span><em class="badge" data-badge="${id}" hidden></em></a>`).join('')}
        </nav>
        <div class="side-foot">
          <button class="nav-btn" id="sound">${icon('volume', 19)}<span>Activar sonido</span></button>
          <a class="nav-btn" href="${LOC}" target="_blank" rel="noopener">${icon('link', 19)}<span>Ver carta</span></a>
          <button class="nav-btn" id="out">${icon('logout', 19)}<span>Salir</span></button>
          <p class="made-by">Desarrollado por Neskair</p>
        </div>
      </aside>
      <main class="main">
        <div id="callsBar"></div>
        <div id="view"></div>
      </main>
    </div>`;
  $('.nav').onclick = (e) => {
    const a = e.target.closest('a[data-view]');
    if (!a) return;
    e.preventDefault();
    setView(a.dataset.view);
  };
  $('#out').onclick = logout;
  $('#sound').onclick = enableAlerts;
  if (sessionStorage.getItem('mx_sound')) markSoundOn();
  setView(P.view);
  tick();
}

function setView(v) {
  P.view = v;
  history.replaceState(null, '', '#' + v);
  $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.view === v));
  const el = $('#view');
  el.innerHTML = '<div class="loading"><span class="spinner"></span></div>';
  el.scrollTop = 0;
  window.scrollTo(0, 0);
  const fn = VIEWS[v];
  Promise.resolve(fn(el)).catch((e) => { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
}

/* ---------- Avisos (sonido y notificaciones) ---------- */

let audio;
function beep(times = 2) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    for (let i = 0; i < times; i++) {
      const t = audio.currentTime + i * 0.32;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(i % 2 ? 660 : 880, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.3);
    }
  } catch { /* sin audio */ }
}
function markSoundOn() {
  const b = $('#sound');
  if (b) { b.classList.add('on'); b.querySelector('span').textContent = 'Sonido activado'; }
}
async function enableAlerts() {
  beep(1);
  sessionStorage.setItem('mx_sound', '1');
  markSoundOn();
  if ('Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* ignorar */ }
  }
}
function notify(title, body) {
  if (sessionStorage.getItem('mx_sound')) beep(title.startsWith('Mesa') ? 3 : 2);
  if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
    try { new Notification(title, { body, tag: title, icon: '/favicon.svg' }); } catch { /* ignorar */ }
  }
  flashTitle(title);
}
let flashT;
function flashTitle(msg) {
  const base = 'Panel · ' + (P.info?.restaurant?.name || '');
  let on = false;
  let n = 0;
  clearInterval(flashT);
  flashT = setInterval(() => {
    document.title = (on = !on) ? msg : base;
    if (++n > 12 || !document.hidden) { clearInterval(flashT); document.title = base; }
  }, 900);
}

/* ---------- Datos en vivo ---------- */

async function tick() {
  clearTimeout(P.poll);
  if (!P.token) return;
  try {
    const f = await call('/api/staff/feed');
    const first = !P.feed;
    P.feed = f;
    const newOrders = f.orders.filter((o) => o.status === 'nuevo' && P.seenOrders && !P.seenOrders.has(o.id));
    const newCalls = f.calls.filter((c) => P.seenCalls && !P.seenCalls.has(c.id + c.created_at));
    P.seenOrders = new Set(f.orders.map((o) => o.id));
    P.seenCalls = new Set(f.calls.map((c) => c.id + c.created_at));
    for (const c of newCalls) notify(`Mesa ${c.table_number} llama al mozo`, c.reason);
    for (const o of newOrders) notify(`Pedido nuevo · ${orderWhere(o)}`, `${money(o.total)} pagado`);
    renderCallsBar();
    updateBadges();
    if (!first && ['pedidos', 'llamados', 'reservas'].includes(P.view)) VIEWS[P.view]($('#view'), true);
  } catch { /* reintenta */ }
  P.poll = setTimeout(tick, 4000);
}

// Recordatorio sonoro mientras haya llamados sin atender.
setInterval(() => { if (P.feed?.calls?.length && sessionStorage.getItem('mx_sound')) beep(2); }, 30000);

function updateBadges() {
  const f = P.feed;
  if (!f) return;
  const set = (id, n) => { const b = $(`[data-badge="${id}"]`); if (b) { b.hidden = !n; b.textContent = n; } };
  set('pedidos', f.orders.filter((o) => o.status === 'nuevo').length);
  set('llamados', f.calls.length);
  set('reservas', f.reservations.filter((r) => r.date === f.today && r.status === 'confirmada').length);
}

function renderCallsBar() {
  const bar = $('#callsBar');
  if (!bar || !P.feed) return;
  bar.innerHTML = P.feed.calls.map((c) => `
    <div class="call-alert">
      <span class="ca-ic">${icon('bell', 20)}</span>
      <div class="grow"><b>Mesa ${c.table_number}</b><span>${esc(c.reason)} · ${ago(c.created_at)}</span></div>
      <button class="btn sm" data-attend="${c.id}">Voy</button>
    </div>`).join('');
  bar.onclick = async (e) => {
    const b = e.target.closest('[data-attend]');
    if (!b) return;
    b.disabled = true;
    await call(`/api/staff/call/${b.dataset.attend}/attend`, { method: 'POST' }).catch((ex) => toast(ex.message, 'err'));
    tick();
  };
}

function orderWhere(o) {
  if (o.type === 'mesa') return `Mesa ${o.table_number}`;
  if (o.type === 'reserva') return `Reserva${o.table_number ? ` · Mesa ${o.table_number}` : ''}`;
  return `${TYPE[o.type]} · ${o.customer_name || ''}`;
}

/* ---------- Vistas ---------- */

const VIEWS = {};

VIEWS.pedidos = async (el, live) => {
  if (!P.feed) { await tick(); if (!P.feed) return; }
  const f = P.feed;
  const cols = [
    ['nuevo', 'Nuevos', 'Pasar a cocina', 'preparando'],
    ['preparando', 'En cocina', 'Marcar listo', 'listo'],
    ['listo', 'Listos', null, 'entregado'],
  ];
  const done = f.orders.filter((o) => o.status === 'entregado');
  const html = `
    <header class="vh"><h1>Pedidos</h1><p class="muted">Todos llegan pagos. Se actualiza solo.</p></header>
    <div class="board">
      ${cols.map(([st, title, act, next]) => {
        const list = f.orders.filter((o) => o.status === st);
        return `<section class="col col-${st}">
          <h2>${title}<span>${list.length}</span></h2>
          ${list.length ? list.map((o) => orderCard(o, act || deliverLabel(o), next)).join('') : `<p class="col-empty">${st === 'nuevo' ? 'Sin pedidos nuevos' : 'Nada por acá'}</p>`}
        </section>`;
      }).join('')}
    </div>
    ${done.length ? `<p class="label">Entregados recién</p><div class="done-list">${done.map((o) => `<span>#${o.id} · ${esc(orderWhere(o))}</span>`).join('')}</div>` : ''}`;
  if (live && el.dataset.sig === sig(f.orders)) return;
  el.dataset.sig = sig(f.orders);
  el.innerHTML = html;
  el.onclick = async (e) => {
    const pr = e.target.closest('[data-print]');
    if (pr) return printTicket(f.orders.find((o) => o.id === Number(pr.dataset.print)));
    const b = e.target.closest('[data-next]');
    if (b) {
      b.disabled = true;
      try {
        await call(`/api/staff/order/${b.dataset.id}`, { method: 'PATCH', body: { status: b.dataset.next } });
        await tick();
        VIEWS.pedidos(el);
      } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
      return;
    }
    const c = e.target.closest('[data-cancel]');
    if (c && await confirmBox(`¿Cancelar el pedido #${c.dataset.cancel}? Recordá devolver el dinero al cliente.`, 'Cancelar pedido')) {
      await call(`/api/staff/order/${c.dataset.cancel}`, { method: 'PATCH', body: { status: 'cancelado' } }).catch((ex) => toast(ex.message, 'err'));
      await tick();
      VIEWS.pedidos(el);
    }
  };
};
const sig = (orders) => orders.map((o) => o.id + o.status + o.updated_at).join('|') + '|' + Math.floor(Date.now() / 60000);
const deliverLabel = (o) => ({ mesa: 'Entregado en la mesa', reserva: 'Servido', retiro: 'Retirado', delivery: 'Entregado' }[o.type]);

function orderCard(o, action, next) {
  return `
    <article class="ocard t-${o.type}">
      <header>
        <div><b>${esc(orderWhere(o))}</b><small>#${o.id} · ${esc(fmtTime(o.created_at, TZ()))} · ${ago(o.created_at)}</small></div>
        <span class="tchip">${TYPE[o.type]}</span>
      </header>
      ${o.type !== 'mesa' ? `<p class="who">${icon('user', 15)} ${esc(o.customer_name || '')}${o.customer_phone ? ` · <a href="https://wa.me/${esc(o.customer_phone)}" target="_blank" rel="noopener">+${esc(o.customer_phone)}</a>` : ''}</p>` : ''}
      ${o.type === 'delivery' ? `<p class="who">${icon('pin', 15)} ${esc(o.address)}</p>` : ''}
      ${o.type === 'reserva' && o.res_time ? `<p class="who">${icon('calendar', 15)} ${esc(o.res_time)} · ${o.res_people} pers.</p>` : ''}
      <ul class="items">
        ${o.items.map((it) => `<li><b>${it.qty}×</b><div>${esc(it.name)}${it.options.length ? `<small>${esc(it.options.map((x) => x.name).join(' · '))}</small>` : ''}${it.note ? `<small class="note">${esc(it.note)}</small>` : ''}</div></li>`).join('')}
      </ul>
      ${o.notes ? `<p class="onote">${esc(o.notes)}</p>` : ''}
      <footer>
        <span class="paid">${icon('check', 14)} Pagado ${money(o.total)}<small>${PAY[o.payment_method] || ''}${o.discount ? ' · con descuento' : ''}${o.tip ? ` · propina ${money(o.tip)}` : ''}</small></span>
        <button class="link" data-print="${o.id}">Comanda</button>
        ${o.status !== 'entregado' ? `<button class="link-danger" data-cancel="${o.id}">Cancelar</button>` : ''}
      </footer>
      ${o.status !== 'entregado' ? `<button class="btn ${o.status === 'listo' ? 'ok' : 'primary'} block" data-next="${next}" data-id="${o.id}">${esc(action)}</button>` : ''}
    </article>`;
}

// Comanda para la cocina: se abre en una ventana chica y se imprime sola.
function printTicket(o) {
  if (!o) return;
  const w = window.open('', 'comanda', 'width=380,height=600');
  if (!w) return toast('Permití las ventanas emergentes para imprimir', 'err');
  w.document.write(`<!doctype html><meta charset="utf-8"><title>Comanda #${o.id}</title><style>body{font:16px/1.35 ui-monospace,Menlo,Consolas,monospace;margin:12px;width:72mm}h1{font-size:22px;margin:0 0 2px}p{margin:2px 0}hr{border:0;border-top:2px dashed #000;margin:10px 0}li{margin:6px 0;list-style:none}ul{padding:0;margin:0}b{font-size:19px}small{display:block;padding-left:28px}</style>
    <h1>${esc(orderWhere(o))}</h1><p>Pedido #${o.id} · ${esc(fmtTime(o.created_at, TZ()))}</p>${o.customer_name ? `<p>${esc(o.customer_name)}</p>` : ''}<hr>
    <ul>${o.items.map((it) => `<li><b>${it.qty}× ${esc(it.name)}</b>${it.options.length ? `<small>${esc(it.options.map((x) => x.name).join(' · '))}</small>` : ''}${it.note ? `<small>» ${esc(it.note)}</small>` : ''}</li>`).join('')}</ul>
    ${o.notes ? `<hr><p>» ${esc(o.notes)}</p>` : ''}<hr><p>Desarrollado por Neskair</p>`);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); }, 250);
}

VIEWS.llamados = async (el, live) => {
  if (!P.feed) { await tick(); if (!P.feed) return; }
  const calls = P.feed.calls;
  const s = calls.map((c) => c.id + c.created_at).join('|') + Math.floor(Date.now() / 60000);
  if (live && el.dataset.sig === s) return;
  el.dataset.sig = s;
  el.innerHTML = `
    <header class="vh"><h1>Llamados de mesa</h1><p class="muted">Cuando un cliente toca "Llamar al mozo" aparece acá y arriba de todas las pantallas.</p></header>
    ${calls.length ? `<div class="calls-grid">${calls.map((c) => `
      <div class="call-card">
        <div class="cc-num">${c.table_number}</div>
        <div class="grow"><b>Mesa ${c.table_number}</b><p>${esc(c.reason)}</p><small class="muted">${ago(c.created_at)}</small></div>
        <button class="btn ok" data-attend="${c.id}">Voy</button>
      </div>`).join('')}</div>` : `<div class="empty big">${icon('bell', 30)}<p>No hay mesas esperando.</p></div>`}`;
  el.onclick = async (e) => {
    const b = e.target.closest('[data-attend]');
    if (!b) return;
    b.disabled = true;
    await call(`/api/staff/call/${b.dataset.attend}/attend`, { method: 'POST' }).catch((ex) => toast(ex.message, 'err'));
    await tick();
    VIEWS.llamados(el);
  };
};

VIEWS.reservas = async (el, live) => {
  if (!P.feed) { await tick(); if (!P.feed) return; }
  const f = P.feed;
  const s = f.reservations.map((r) => r.id + r.status + r.table_number + r.order_status).join('|');
  if (live && el.dataset.sig === s) return;
  if (live && el.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return;
  el.dataset.sig = s;
  const tables = Array.from({ length: 200 }, (_, i) => i + 1);
  const byDay = {};
  for (const r of f.reservations) (byDay[r.date] = byDay[r.date] || []).push(r);
  const tomorrow = new Date(new Date(f.today + 'T12:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
  const dayName = (d) => (d === f.today ? 'Hoy' : d === tomorrow ? 'Mañana' : fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' }));
  const maxTable = Math.max(P.info?.tablesCount || 0, 30);
  el.innerHTML = `
    <header class="vh"><h1>Reservas</h1><p class="muted">Cuando llegan, tocá "Llegaron" y el pedido pago pasa directo a cocina.</p></header>
    ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, list]) => `
      <section class="res-day">
        <h2>${esc(dayName(d))}<span>${list.reduce((a, r) => a + r.people, 0)} personas</span></h2>
        ${list.map((r) => `
          <article class="res ${r.status}">
            <div class="res-time">${esc(r.time)}</div>
            <div class="res-main">
              <b>${esc(r.customer_name || 'Cliente')}</b>
              <span class="muted">${r.people} ${r.people === 1 ? 'persona' : 'personas'}${r.customer_phone ? ` · <a href="https://wa.me/${esc(r.customer_phone)}" target="_blank" rel="noopener">+${esc(r.customer_phone)}</a>` : ''}</span>
              ${r.notes ? `<span class="res-note">${esc(r.notes)}</span>` : ''}
              ${r.order_items ? `<span class="res-order">${icon('check', 14)} Pedido pago ${money(r.order_total)}: ${esc(r.order_items.map((it) => `${it.qty} ${it.name}`).join(', '))}</span>` : '<span class="muted small">Sin pedido previo</span>'}
            </div>
            <div class="res-act">
              <select data-table="${r.id}" aria-label="Mesa">
                <option value="">Mesa</option>
                ${tables.slice(0, maxTable).map((n) => `<option value="${n}" ${r.table_number === n ? 'selected' : ''}>Mesa ${n}</option>`).join('')}
              </select>
              ${r.status === 'confirmada' ? `<button class="btn primary sm" data-st="llego" data-id="${r.id}">Llegaron</button>` : `<span class="pill ok">En el local</span>${!r.order_id ? `<button class="btn sm" data-st="finalizada" data-id="${r.id}">Se fueron</button>` : ''}`}
              <button class="icon-btn sm" title="Cancelar reserva" data-st="cancelada" data-id="${r.id}">${icon('x', 16)}</button>
            </div>
          </article>`).join('')}
      </section>`).join('') : `<div class="empty big">${icon('calendar', 30)}<p>No hay reservas próximas.</p></div>`}`;
  el.onchange = async (e) => {
    const s2 = e.target.closest('[data-table]');
    if (!s2) return;
    await call(`/api/staff/reservation/${s2.dataset.table}`, { method: 'PATCH', body: { table: s2.value } }).catch((ex) => toast(ex.message, 'err'));
    toast('Mesa asignada');
    tick();
  };
  el.onclick = async (e) => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    if (b.dataset.st === 'cancelada' && !await confirmBox('¿Cancelar esta reserva? Si tenía un pedido pago, se cancela también.', 'Cancelar reserva')) return;
    b.disabled = true;
    try {
      await call(`/api/staff/reservation/${b.dataset.id}`, { method: 'PATCH', body: { status: b.dataset.st } });
      await tick();
      el.dataset.sig = '';
      VIEWS.reservas(el);
    } catch (ex) { toast(ex.message, 'err'); b.disabled = false; }
  };
};

/* ---------- Resumen ---------- */

// Horas pico: pedidos por hora en los últimos 30 días.
function peakCard(peak) {
  const hs = Object.keys(peak).map(Number);
  if (!hs.length) return '';
  const from = Math.min(...hs), to = Math.max(...hs);
  const max = Math.max(1, ...Object.values(peak));
  const top = Object.entries(peak).sort((a, b) => b[1] - a[1])[0][0];
  const list = [];
  for (let h = from; h <= to; h++) list.push(h);
  return `<section class="card"><div class="row between"><h2>Horas pico</h2><span class="muted small">Últimos 30 días · más pedidos a las ${top} h</span></div>
    <div class="bars">${list.map((h) => `<div class="bar"><span style="height:${Math.round(((peak[h] || 0) / max) * 100)}%" title="${peak[h] || 0} pedidos"></span><small>${h}</small></div>`).join('')}</div></section>`;
}

VIEWS.resumen = async (el) => {
  const [st, hist] = await Promise.all([call('/api/staff/stats'), call('/api/staff/orders')]);
  const max = Math.max(1, ...Object.values(st.perDay));
  const avg = st.week.n ? st.week.total / st.week.n : 0;
  el.innerHTML = `
    <header class="vh"><h1>Resumen</h1></header>
    <div class="kpis">
      <div class="kpi"><small>Ventas de hoy</small><b>${money(st.today.total)}</b><span>${st.today.n} pedidos</span></div>
      <div class="kpi"><small>Últimos 7 días</small><b>${money(st.week.total)}</b><span>Ticket promedio ${money(avg)}</span></div>
      <div class="kpi"><small>Este mes</small><b>${money(st.month.total)}</b><span>${st.month.n} pedidos · ticket ${money(st.month.n ? st.month.total / st.month.n : 0)}</span></div>
      <div class="kpi"><small>Propinas del mes</small><b>${money(st.month.tips)}</b><span>Para el equipo</span></div>
      <div class="kpi"><small>Clientes</small><b>${st.customers.n || 0}</b><span>${st.customers.recurrentes || 0} volvieron más de una vez</span></div>
      <div class="kpi"><small>WhatsApp</small><b>${st.messages.enviados || 0}</b><span>${st.messages.resenas || 0} pedidos de reseña · ${st.messages.programados || 0} programados</span></div>
    </div>
    ${waCard(st)}
    <div class="two">
      <section class="card">
        <h2>Ventas por día</h2>
        <div class="bars">${Object.entries(st.perDay).map(([d, v]) => `<div class="bar"><span style="height:${Math.round((v / max) * 100)}%" title="${money(v)}"></span><small>${esc(fmtDay(d, { weekday: 'short' }))}</small></div>`).join('')}</div>
      </section>
      <section class="card">
        <h2>Lo más pedido</h2>
        ${st.topItems.length ? `<ol class="top">${st.topItems.map((t) => `<li><span>${esc(t.name)}</span><b>${t.qty}</b></li>`).join('')}</ol>` : '<p class="muted">Todavía no hay pedidos.</p>'}
        ${st.byType.length ? `<div class="types">${st.byType.map((t) => `<span>${TYPE[t.type]} <b>${t.n}</b></span>`).join('')}</div>` : ''}
      </section>
    </div>
    ${peakCard(st.peak)}
    <section class="card">
      <div class="row between"><h2>Historial de pedidos</h2><input type="date" class="input sm" id="histDate" value="${hist.date}"></div>
      <div id="hist"></div>
    </section>`;
  const paintHist = (h) => {
    $('#hist', el).innerHTML = h.orders.length ? `<table class="tbl"><thead><tr><th>#</th><th>Hora</th><th>Tipo</th><th>Cliente</th><th>Detalle</th><th>Estado</th><th class="r">Total</th></tr></thead><tbody>
      ${h.orders.map((o) => `<tr><td>${o.id}</td><td>${esc(fmtTime(o.created_at, TZ()))}</td><td>${esc(orderWhere(o).split(' · ')[0])}</td><td>${esc(o.customer_name || '')}</td><td class="muted">${esc(o.items.map((i) => `${i.qty} ${i.name}`).join(', '))}</td><td><span class="pill ${o.status}">${esc(o.status)}</span></td><td class="r">${money(o.total)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Sin pedidos ese día.</p>';
  };
  paintHist(hist);
  $('#histDate', el).onchange = async (e) => paintHist(await call('/api/staff/orders?date=' + e.target.value));
};

/* ---------- Carta ---------- */

VIEWS.carta = async (el) => {
  P.menu = await call('/api/staff/menu');
  const { categories, products } = P.menu;
  el.innerHTML = `
    <header class="vh row between"><div><h1>Carta</h1><p class="muted">Los cambios se ven al instante en el link y en los QR.</p></div>
      <div class="row gap"><button class="btn" id="addCat">${icon('plus', 18)} Categoría</button><button class="btn primary" id="addProd">${icon('plus', 18)} Plato</button></div></header>
    ${categories.map((c) => `
      <section class="card menu-cat ${c.active ? '' : 'off'}">
        <div class="row between mc-head">
          <h2>${esc(c.name)} ${c.active ? '' : '<span class="pill">Oculta</span>'}</h2>
          <div class="row gap">
            <button class="icon-btn sm" data-cat-up="${c.id}" title="Subir">${icon('back', 16).replace('m15 18-6-6 6-6', 'm18 15-6-6-6 6')}</button>
            <button class="btn sm ghost" data-cat-edit="${c.id}">${icon('edit', 16)} Editar</button>
          </div>
        </div>
        ${products.filter((p) => p.category_id === c.id).map((p) => `
          <div class="mrow ${p.active ? '' : 'off'}">
            ${p.image ? `<img src="${esc(p.image)}" alt="">` : `<span class="noimg">${icon('image', 18)}</span>`}
            <div class="grow"><b>${esc(p.name)}</b><small class="muted">${p.options.length ? esc(p.options.map((g) => g.name).join(' · ')) : 'Sin opciones'}</small></div>
            <span class="mprice">${money(p.price)}</span>
            <label class="switch" title="Disponible"><input type="checkbox" data-avail="${p.id}" ${p.active ? 'checked' : ''}><span></span></label>
            <button class="btn sm ghost" data-edit="${p.id}">${icon('edit', 16)}</button>
          </div>`).join('') || '<p class="muted small">Sin platos.</p>'}
      </section>`).join('')}`;
  $('#addProd', el).onclick = () => editProduct(null);
  $('#addCat', el).onclick = () => editCategory(null);
  el.onchange = async (e) => {
    const t = e.target.closest('[data-avail]');
    if (!t) return;
    await call(`/api/staff/product/${t.dataset.avail}`, { method: 'PUT', body: { active: t.checked } }).catch((ex) => toast(ex.message, 'err'));
    t.closest('.mrow').classList.toggle('off', !t.checked);
    toast(t.checked ? 'Disponible' : 'Marcado como agotado');
  };
  el.onclick = async (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) return editProduct(P.menu.products.find((p) => p.id === Number(ed.dataset.edit)));
    const ce = e.target.closest('[data-cat-edit]');
    if (ce) return editCategory(P.menu.categories.find((c) => c.id === Number(ce.dataset.catEdit)));
    const up = e.target.closest('[data-cat-up]');
    if (up) {
      const i = categories.findIndex((c) => c.id === Number(up.dataset.catUp));
      if (i <= 0) return;
      const a = categories[i], b = categories[i - 1];
      await call(`/api/staff/category/${a.id}`, { method: 'PUT', body: { sort: i - 1 } });
      await call(`/api/staff/category/${b.id}`, { method: 'PUT', body: { sort: i } });
      // Normaliza el resto del orden.
      await Promise.all(categories.map((c, k) => (c !== a && c !== b ? call(`/api/staff/category/${c.id}`, { method: 'PUT', body: { sort: k } }) : null)));
      VIEWS.carta(el);
    }
  };
};

function editCategory(c) {
  const s = openSheet(`
    <form class="sheet-body">
      <button type="button" class="sheet-x" data-close>${icon('x')}</button>
      <h2>${c ? 'Editar categoría' : 'Nueva categoría'}</h2>
      <label class="field"><span>Nombre</span><input name="name" value="${esc(c?.name || '')}" required></label>
      ${c ? `<label class="check"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}><span>Visible en la carta</span></label>` : ''}
      <div class="row gap stack-row">
        ${c ? `<button type="button" class="btn ghost" id="delCat">${icon('trash', 16)} Borrar</button>` : ''}
        <span class="grow"></span>
        <button class="btn primary">Guardar</button>
      </div>
    </form>`);
  const f = $('form', s.el);
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      if (c) await call(`/api/staff/category/${c.id}`, { method: 'PUT', body: { name: f.name.value.trim(), active: f.active.checked } });
      else await call('/api/staff/category', { method: 'POST', body: { name: f.name.value.trim() } });
      s.close();
      VIEWS.carta($('#view'));
    } catch (ex) { toast(ex.message, 'err'); }
  };
  if (c) $('#delCat', s.el).onclick = async () => {
    if (!await confirmBox(`¿Borrar la categoría ${c.name}?`, 'Borrar')) return;
    try { await call(`/api/staff/category/${c.id}`, { method: 'DELETE' }); s.close(); VIEWS.carta($('#view')); } catch (ex) { toast(ex.message, 'err'); }
  };
}

const slug = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 20) || 'x';

function editProduct(p) {
  const cats = P.menu.categories;
  const st = {
    image: p?.image || '',
    groups: JSON.parse(JSON.stringify(p?.options || [])),
  };
  const s = openSheet(`
    <form class="sheet-body prod-form" novalidate>
      <button type="button" class="sheet-x" data-close>${icon('x')}</button>
      <h2>${p ? 'Editar plato' : 'Nuevo plato'}</h2>
      <div class="pf-grid">
        <div class="pf-img">
          <div class="img-drop" id="imgBox"></div>
          <label class="btn sm block">${icon('image', 16)} Subir foto<input type="file" accept="image/*" id="imgFile" hidden></label>
          <button type="button" class="btn link block" id="imgDel">Quitar foto</button>
        </div>
        <div>
          <label class="field"><span>Nombre</span><input name="name" value="${esc(p?.name || '')}" required></label>
          <div class="row gap">
            <label class="field grow"><span>Precio</span><input name="price" type="number" min="0" step="50" value="${p?.price ?? ''}" required></label>
            <label class="field grow"><span>Categoría</span><select name="category">${cats.map((c) => `<option value="${c.id}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
          </div>
          <label class="field"><span>Descripción</span><textarea name="description" rows="2">${esc(p?.description || '')}</textarea></label>
          <label class="field"><span>Ejemplo para las aclaraciones (opcional)</span><input name="hint" value="${esc(p?.hint || '')}" placeholder="Ej: punto de la carne, sin cebolla"></label>
          <div class="row gap">
            <label class="field grow"><span>Etiqueta (opcional)</span><input name="tag" value="${esc(p?.tag || '')}" placeholder="Ej: Más pedido, Nuevo"></label>
            <label class="check grow"><input type="checkbox" name="active" ${p?.active === 0 ? '' : 'checked'}><span>Disponible</span></label>
          </div>
        </div>
      </div>
      <div class="row between"><p class="label">Opciones para elegir</p><button type="button" class="btn sm" id="addGroup">${icon('plus', 16)} Agregar grupo</button></div>
      <p class="muted small">Ej: punto de la carne, guarnición, sacar ingredientes, agregados con precio.</p>
      <div id="groups"></div>
      <div class="row gap stack-row">
        ${p ? `<button type="button" class="btn ghost" id="delProd">${icon('trash', 16)} Borrar</button>` : ''}
        <span class="grow"></span>
        <button class="btn primary lg">Guardar</button>
      </div>
    </form>`, { wide: true });
  const el = s.el;
  const f = $('form', el);
  const paintImg = () => { $('#imgBox', el).innerHTML = st.image ? `<img src="${esc(st.image)}" alt="">` : `<span>${icon('image', 28)}<small>Sin foto</small></span>`; };
  const paintGroups = () => {
    $('#groups', el).innerHTML = st.groups.map((g, gi) => `
      <div class="grp" data-gi="${gi}">
        <div class="row gap wrap">
          <input class="input grow" data-k="name" value="${esc(g.name)}" placeholder="Nombre del grupo (ej: Guarnición)">
          <select class="input w-auto" data-k="type"><option value="single" ${g.type === 'single' ? 'selected' : ''}>Elige una</option><option value="multi" ${g.type === 'multi' ? 'selected' : ''}>Puede elegir varias</option></select>
          <label class="check inline"><input type="checkbox" data-k="required" ${g.required ? 'checked' : ''}><span>Obligatorio</span></label>
          ${g.type === 'multi' ? `<label class="inline small">Máximo <input class="input xs" type="number" min="0" data-k="max" value="${g.max || ''}" placeholder="-"></label>` : ''}
          <button type="button" class="icon-btn sm" data-delg="${gi}" title="Quitar grupo">${icon('trash', 16)}</button>
        </div>
        ${g.options.map((o, oi) => `
          <div class="row gap opt-row" data-oi="${oi}">
            <input class="input grow" data-ok="name" value="${esc(o.name)}" placeholder="Opción (ej: Puré)">
            <label class="inline small">+ $<input class="input sm-num" type="number" min="0" step="50" data-ok="price" value="${o.price || 0}"></label>
            <button type="button" class="icon-btn sm" data-delo="${oi}" title="Quitar">${icon('x', 16)}</button>
          </div>`).join('')}
        <button type="button" class="btn link" data-addo="${gi}">${icon('plus', 14)} Agregar opción</button>
      </div>`).join('') || '<p class="muted small">Este plato no tiene opciones.</p>';
  };
  el.addEventListener('input', (e) => {
    const grp = e.target.closest('.grp');
    if (!grp) return;
    const g = st.groups[Number(grp.dataset.gi)];
    const k = e.target.dataset.k;
    const ok = e.target.dataset.ok;
    if (k === 'name') g.name = e.target.value;
    if (k === 'max') g.max = Number(e.target.value) || undefined;
    if (k === 'required') g.required = e.target.checked;
    if (k === 'type') { g.type = e.target.value; paintGroups(); }
    if (ok) {
      const o = g.options[Number(e.target.closest('.opt-row').dataset.oi)];
      if (ok === 'name') o.name = e.target.value;
      if (ok === 'price') o.price = Math.max(0, Number(e.target.value) || 0);
    }
  });
  el.addEventListener('change', (e) => { if (e.target.dataset.k === 'type' || e.target.dataset.k === 'required') e.target.dispatchEvent(new Event('input', { bubbles: true })); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const grp = t.closest('.grp');
    if (t.id === 'addGroup') { st.groups.push({ id: 'g' + Date.now().toString(36), name: '', type: 'single', required: true, options: [{ id: 'o1', name: '', price: 0 }] }); paintGroups(); }
    else if (t.dataset.delg !== undefined) { st.groups.splice(Number(t.dataset.delg), 1); paintGroups(); }
    else if (t.dataset.addo !== undefined) { const g = st.groups[Number(t.dataset.addo)]; g.options.push({ id: 'o' + Date.now().toString(36), name: '', price: 0 }); paintGroups(); }
    else if (t.dataset.delo !== undefined && grp) { const g = st.groups[Number(grp.dataset.gi)]; g.options.splice(Number(t.dataset.delo), 1); paintGroups(); }
  });
  $('#imgFile', el).onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = await resizeImage(file, 1000);
      const r = await call('/api/staff/image', { method: 'POST', body: { data } });
      st.image = r.url;
      paintImg();
    } catch (ex) { toast(ex.message, 'err'); }
  };
  $('#imgDel', el).onclick = () => { st.image = ''; paintImg(); };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const groups = st.groups.map((g) => ({
      ...g,
      name: g.name.trim(),
      options: g.options.filter((o) => o.name.trim()).map((o) => ({ ...o, name: o.name.trim(), id: o.id && !/^o\d$|^o[a-z0-9]{6,}$/.test(o.id) ? o.id : slug(o.name) + Math.random().toString(36).slice(2, 5) })),
    })).filter((g) => g.name || g.options.length);
    for (const g of groups) {
      if (!g.name) return toast('Ponele nombre a cada grupo de opciones', 'err');
      if (!g.options.length) return toast(`El grupo ${g.name} necesita al menos una opción`, 'err');
      if (g.type === 'multi' && g.required && !g.min) g.min = 1;
      if (g.type === 'single') { delete g.max; delete g.min; }
    }
    const body = {
      name: f.name.value.trim(), price: Number(f.price.value), category_id: Number(f.category.value),
      description: f.description.value.trim(), hint: f.hint.value.trim(), tag: f.tag.value.trim(), active: f.active.checked, image: st.image, options: groups,
    };
    if (!body.name) return toast('Falta el nombre', 'err');
    if (!(body.price >= 0) || f.price.value === '') return toast('Falta el precio', 'err');
    try {
      await call(p ? `/api/staff/product/${p.id}` : '/api/staff/product', { method: p ? 'PUT' : 'POST', body });
      s.close();
      toast('Guardado');
      VIEWS.carta($('#view'));
    } catch (ex) { toast(ex.message, 'err'); }
  };
  if (p) $('#delProd', el).onclick = async () => {
    if (!await confirmBox(`¿Borrar ${p.name} de la carta? Si solo está agotado, mejor desactivalo.`, 'Borrar')) return;
    await call(`/api/staff/product/${p.id}`, { method: 'DELETE' }).catch((ex) => toast(ex.message, 'err'));
    s.close();
    VIEWS.carta($('#view'));
  };
  paintImg();
  paintGroups();
}

/* ---------- Mesas y QR ---------- */

function qrSvg(text, size = 220) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }).replace('<svg ', `<svg width="${size}" height="${size}" `);
}

VIEWS.mesas = async (el) => {
  const tables = (await call('/api/staff/tables')).filter((t) => t.active);
  const origin = LOC;
  const name = P.info?.restaurant?.name || '';
  el.innerHTML = `
    <header class="vh row between no-print"><div><h1>Mesas y QR</h1><p class="muted">Imprimí un QR por mesa. Al escanearlo, el cliente pide y paga desde esa mesa.</p></div>
      <button class="btn primary" id="print">${icon('print', 18)} Imprimir todos</button></header>
    <div class="two no-print">
      <section class="card">
        <h2>Link para Instagram</h2>
        <p class="muted small">Ponelo en la bio. Sirve para pedir con retiro, delivery o reservar mesa con el pedido pago.</p>
        <div class="link-box"><input class="input" readonly value="${esc(origin)}/" id="igLink"><button class="btn" id="copyLink">${icon('copy', 16)} Copiar</button></div>
        <div class="row gap mt"><div class="qr-mini">${qrSvg(origin + '/', 120)}</div><p class="muted small">Este QR también sirve para flyers, la vidriera o el mostrador.</p></div>
      </section>
      <section class="card">
        <h2>Cantidad de mesas</h2>
        <div class="row gap"><input class="input" type="number" min="1" max="200" id="tCount" value="${tables.length}"><button class="btn" id="tSave">Guardar</button></div>
        <p class="muted small mt">Al sumar mesas se generan sus QR. Los QR ya impresos siguen funcionando.</p>
      </section>
    </div>
    <div class="qr-grid">
      ${tables.map((t) => `
        <div class="qr-card">
          <p class="qr-name">${esc(name)}</p>
          ${qrSvg(`${origin}/mesa/${t.number}`)}
          <p class="qr-table">Mesa ${t.number}</p>
          <p class="qr-hint">Escaneá para ver la carta, pedir y pagar</p>
          <a class="no-print small" href="${origin}/mesa/${t.number}" target="_blank" rel="noopener">Probar</a>
        </div>`).join('')}
    </div>`;
  $('#print', el).onclick = () => window.print();
  $('#copyLink', el).onclick = () => { navigator.clipboard?.writeText($('#igLink', el).value); toast('Link copiado'); };
  $('#tSave', el).onclick = async () => {
    try { await call('/api/staff/tables', { method: 'PUT', body: { count: Number($('#tCount', el).value) } }); toast('Mesas actualizadas'); VIEWS.mesas(el); } catch (ex) { toast(ex.message, 'err'); }
  };
};

/* ---------- Clientes ---------- */

VIEWS.clientes = async (el) => {
  let group = 'todos';
  el.innerHTML = `
    <header class="vh row between"><div><h1>Clientes</h1><p class="muted">Se guardan solos la primera vez que entran por el link o el QR.</p></div>
      <input class="input search" id="q" placeholder="Buscar por nombre o teléfono"></header>
    <div class="tabs" id="cgroups"></div>
    <section class="card flush"><div id="clist"><div class="loading"><span class="spinner"></span></div></div></section>`;
  const load = async () => {
    const all = await call('/api/staff/customers?q=' + encodeURIComponent($('#q', el).value));
    const L = P.info?.loyalty || { visits: 5 };
    const month = new Date().toISOString().slice(5, 7);
    const old = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const G = { todos: ['Todos', () => true], nuevos: ['Nuevos', (c) => c.visits <= 1], frecuentes: ['Frecuentes', (c) => c.visits >= 3], dormidos: ['Dormidos (+30 días)', (c) => c.last_visit_date && c.last_visit_date < old], cumple: ['Cumplen este mes', (c) => (c.birthday || '').startsWith(month)] };
    $('#cgroups', el).innerHTML = Object.entries(G).map(([k, [l, f]]) => `<button data-g="${k}" class="${group === k ? 'on' : ''}">${l} <span>${all.filter(f).length}</span></button>`).join('');
    const rows = all.filter(G[group][1]);
    $('#clist', el).innerHTML = rows.length ? `<table class="tbl click"><thead><tr><th>Nombre</th><th>WhatsApp</th><th class="r">Visitas</th><th class="r">Gastado</th><th>Última visita</th><th>Fidelidad</th></tr></thead><tbody>
      ${rows.map((c) => `<tr data-c="${c.id}"><td><b>${esc(c.name)}</b>${c.sample ? ' <span class="pill">Muestra</span>' : ''}</td><td>+${esc(c.phone)}</td><td class="r">${c.visits}</td><td class="r">${money(c.total_spent)}</td><td>${c.last_visit_date ? esc(fmtDay(c.last_visit_date)) : '<span class="muted">-</span>'}</td>
        <td>${c.reward_available ? `<span class="pill ok">${L.discount}% off listo</span>` : `<span class="muted small">${c.visits % L.visits} de ${L.visits}</span>`}</td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">Todavía no hay clientes.</p>';
  };
  let t;
  $('#q', el).oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
  el.onclick = (e) => { const g = e.target.closest('[data-g]'); if (g) { group = g.dataset.g; return load(); } const r = e.target.closest('[data-c]'); if (r) openCustomer(Number(r.dataset.c)); };
  await load();
};

const MSG_KIND = { resena: 'Pedido de reseña', vuelta: 'Volvé al local', fidelidad: 'Descuento por visitas', campana: 'Promo', prueba: 'Prueba', confirmado: 'Pedido confirmado', listo: 'Pedido listo', reserva: 'Reserva confirmada', recordatorio: 'Recordatorio de reserva', cumple: 'Cumpleaños', queja: 'Queja al dueño', cancelacion: 'Reserva cancelada', informe: 'Informe', demo: 'Mostrar en vivo' };
const MSG_ST = { programado: 'Programado', enviando: 'Enviando', enviado: 'Enviado', error: 'Error', cancelado: 'Cancelado', omitido: 'Omitido' };

async function openCustomer(id) {
  const s = openSheet('<div class="sheet-body"><div class="loading"><span class="spinner"></span></div></div>', { wide: true });
  const c = await call('/api/staff/customer/' + id);
  const L = P.info?.loyalty || { visits: 5, discount: 10 };
  s.el.innerHTML = `
    <div class="sheet-body">
      <button class="sheet-x" data-close>${icon('x')}</button>
      <h2>${esc(c.name)}</h2>
      <p class="muted">+${esc(c.phone)} · Cliente desde ${esc(fmtDateTime(c.created_at, TZ()).split(',')[0])}</p>
      <div class="kpis sm">
        <div class="kpi"><small>Visitas</small><b>${c.visits}</b></div>
        <div class="kpi"><small>Gastado</small><b>${money(c.total_spent)}</b></div>
        <div class="kpi"><small>Premios usados</small><b>${c.rewards_used}</b></div>
      </div>
      <div class="row gap wrap mt">
        <a class="btn" href="https://wa.me/${esc(c.phone)}" target="_blank" rel="noopener">${icon('chat', 16)} Abrir WhatsApp</a>
        <label class="check inline"><input type="checkbox" id="cRew" ${c.reward_available ? 'checked' : ''}><span>Tiene ${L.discount}% off para la próxima</span></label>
        <label class="check inline"><input type="checkbox" id="cMkt" ${c.marketing ? 'checked' : ''}><span>Acepta mensajes</span></label>
      </div>
      <div class="two mt">
        <section><p class="label">Pedidos</p>${c.orders.length ? c.orders.map((o) => `<div class="mini"><span>#${o.id} · ${esc(TYPE[o.type])} · ${esc(fmtDateTime(o.created_at, TZ()))}</span><b>${money(o.total)}</b><small class="muted">${esc(o.items.map((i) => `${i.qty} ${i.name}`).join(', '))}</small></div>`).join('') : '<p class="muted small">Sin pedidos.</p>'}</section>
        <section><p class="label">WhatsApp</p>${c.messages.length ? c.messages.map((m) => `<div class="mini"><span>${esc(MSG_KIND[m.kind] || m.kind)} · ${esc(fmtDateTime(m.sent_at || m.send_at, TZ()))}</span><span class="pill ${m.status}">${esc(MSG_ST[m.status] || m.status)}</span>${m.body ? `<small class="muted pre">${esc(m.body)}</small>` : ''}${m.error ? `<small class="err">${esc(m.error)}</small>` : ''}</div>`).join('') : '<p class="muted small">Sin mensajes.</p>'}</section>
      </div>
    </div>`;
  $('#cRew', s.el).onchange = (e) => call('/api/staff/customer/' + id, { method: 'PUT', body: { reward_available: e.target.checked } }).then(() => toast('Guardado'));
  $('#cMkt', s.el).onchange = (e) => call('/api/staff/customer/' + id, { method: 'PUT', body: { marketing: e.target.checked } }).then(() => toast('Guardado'));
}

/* ---------- Fidelización y seguimiento ---------- */

const VARS = ['nombre', 'restaurante', 'carta', 'promo', 'visitas', 'faltan', 'descuento', 'progreso'];
const CARD_VARS = {
  confirm: ['nombre', 'restaurante', 'pedido', 'total', 'detalle', 'link_pedido'],
  ready: ['nombre', 'restaurante', 'pedido'],
  readyDelivery: ['nombre', 'pedido', 'direccion'],
  reminder: ['nombre', 'restaurante', 'hora', 'personas', 'link_cancelar'],
  review: ['nombre', 'restaurante', 'link_opinion', 'progreso'],
};
const DAYS = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']];

VIEWS.seguimiento = async (el) => {
  const s = await call('/api/staff/settings');
  P.settings = s;
  const A = s.automations;
  const L = s.loyalty;
  el.innerHTML = `
    <header class="vh"><h1>Fidelización</h1><p class="muted">Mensajes automáticos por WhatsApp desde el número del restaurante.</p></header>
    <section class="card demo-card ${A.demo ? 'on' : ''}">
      <label class="switch-row"><div><b>Modo demostración</b><small class="muted">Para mostrar en vivo: usa estas demoras cortas en lugar de las reales (horas y días).</small></div><label class="switch"><input type="checkbox" id="demo" ${A.demo ? 'checked' : ''}><span></span></label></label>
      <div class="row gap wrap"><label class="field grow"><span>Pedido de reseña (minutos)</span><input type="number" min="1" max="60" id="dRev" value="${A.demoReview || 2}"></label><label class="field grow"><span>Volvé al local (minutos)</span><input type="number" min="1" max="60" id="dBack" value="${A.demoComeback || 3}"></label></div>
    </section>
    <h2 class="sec">Pedidos y reservas</h2>
    <div class="flow">
      ${autoCard('confirm', 'Pedido confirmado', 'Se manda apenas el cliente paga. Incluye el link para seguir el pedido.', A.confirm)}
      ${autoCard('ready', 'Pedido listo (para llevar)', 'Se manda cuando lo marcás como listo en Pedidos.', A.ready)}
      ${autoCard('readyDelivery', 'Pedido listo (delivery)', 'Se manda cuando el pedido sale para la casa del cliente.', { enabled: A.ready.enabled, text: A.ready.textDelivery }, true)}
      ${autoCard('reminder', 'Recordatorio de reserva', 'Se manda el mismo día de la reserva a las 10 (en modo demostración, a los 2 minutos). Trae el botón para liberar la mesa.', A.reminder)}
    </div>
    <h2 class="sec">Después de la visita</h2>
    <div class="flow">
      ${autoCard('review', 'Pedido de reseña en Google', `Se manda <input class="input xs" type="number" min="5" id="revDelay" value="${A.review.delayMinutes}"> minutos después de entregar el pedido. Con 4 o 5 estrellas lo invita a Google; con 3 o menos, la queja te llega solo a vos.`, A.review)}
      ${autoCard('comeback', 'Invitación a volver', `Se manda <input class="input xs" type="number" min="1" id="cbDays" value="${A.comeback.delayDays}"> días después de la visita, con la promo de ese día. Si el cliente volvió antes, no se manda.`, A.comeback)}
      ${autoCard('reward', 'Descuento por visitas', `Se manda cuando el cliente completa sus visitas.`, A.reward)}
      ${autoCard('birthday', 'Cumpleaños', 'Se manda el día del cumpleaños a las 10, si el cliente lo cargó.', A.birthday)}
    </div>
    <div class="two">
      <section class="card">
        <h2>Programa de visitas</h2>
        <label class="switch-row"><span>Activo</span><label class="switch"><input type="checkbox" id="lEn" ${L.enabled ? 'checked' : ''}><span></span></label></label>
        <div class="row gap wrap mt">
          <label class="field grow"><span>Cada cuántas visitas</span><input type="number" min="1" id="lVisits" value="${L.visits}"></label>
          <label class="field grow"><span>Descuento %</span><input type="number" min="1" max="100" id="lDisc" value="${L.discount}"></label>
        </div>
        <p class="muted small mt">Se cuenta una visita por día con pedido pago. Al completar, la próxima compra tiene el descuento y se aplica solo.</p>
      </section>
      <section class="card">
        <h2>Promo de cada día</h2>
        <p class="muted small">Se usa en el mensaje de volver ({promo}) y se muestra en la carta.</p>
        ${DAYS.map(([d, n]) => `<label class="day-row"><span>${n}</span><input class="input" data-day="${d}" value="${esc(s.promos[d] || '')}" placeholder="Sin promo"></label>`).join('')}
        <label class="day-row"><span>Sin promo</span><input class="input" id="pFallback" value="${esc(s.promos.fallback || '')}" placeholder="Texto si ese día no hay promo"></label>
      </section>
    </div>
    <div class="savebar"><button class="btn primary lg" id="saveAuto">Guardar cambios</button></div>`;
  el.onclick = (e) => {
    const v = e.target.closest('[data-var]');
    if (!v) return;
    const ta = $(`#t_${v.dataset.for}`, el);
    const pos = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, pos) + `{${v.dataset.var}}` + ta.value.slice(ta.selectionEnd ?? pos);
    ta.focus();
    ta.dispatchEvent(new Event('input'));
  };
  el.oninput = (e) => {
    const ta = e.target.closest('textarea[id^="t_"]');
    if (ta) $(`#pv_${ta.id.slice(2)}`, el).textContent = preview(ta.value, s);
  };
  $('#demo', el).onchange = (e) => e.target.closest('.demo-card').classList.toggle('on', e.target.checked);
  $('#saveAuto', el).onclick = async () => {
    const promos = { ...s.promos, fallback: $('#pFallback', el).value.trim() };
    $$('[data-day]', el).forEach((i) => (promos[i.dataset.day] = i.value.trim()));
    const body = {
      automations: {
        demo: $('#demo', el).checked, demoReview: Math.max(1, Number($('#dRev', el).value) || 2), demoComeback: Math.max(1, Number($('#dBack', el).value) || 3),
        review: { enabled: $('#en_review', el).checked, delayMinutes: Math.max(5, Number($('#revDelay', el).value) || 90), text: $('#t_review', el).value },
        comeback: { enabled: $('#en_comeback', el).checked, delayDays: Math.max(1, Number($('#cbDays', el).value) || 14), text: $('#t_comeback', el).value },
        reward: { enabled: $('#en_reward', el).checked, text: $('#t_reward', el).value },
        birthday: { enabled: $('#en_birthday', el).checked, text: $('#t_birthday', el).value },
        confirm: { enabled: $('#en_confirm', el).checked, text: $('#t_confirm', el).value },
        ready: { enabled: $('#en_ready', el).checked, text: $('#t_ready', el).value, textDelivery: $('#t_readyDelivery', el).value },
        reminder: { enabled: $('#en_reminder', el).checked, text: $('#t_reminder', el).value },
      },
      loyalty: { enabled: $('#lEn', el).checked, visits: Math.max(1, Number($('#lVisits', el).value) || 5), discount: Math.min(100, Math.max(1, Number($('#lDisc', el).value) || 10)) },
      promos,
    };
    try {
      await call('/api/staff/settings', { method: 'PUT', body });
      P.info = await api('/api/public/menu');
      toast('Guardado');
    } catch (ex) { toast(ex.message, 'err'); }
  };
};

function autoCard(key, title, desc, cfg, noSwitch = false) {
  return `
    <section class="card auto">
      <label class="switch-row"><b>${title}</b>${noSwitch ? '' : `<label class="switch"><input type="checkbox" id="en_${key}" ${cfg.enabled ? 'checked' : ''}><span></span></label>`}</label>
      <p class="muted small desc">${desc}</p>
      <textarea class="input ta" id="t_${key}" rows="4">${esc(cfg.text)}</textarea>
      <div class="vars">${(CARD_VARS[key] || VARS).map((v) => `<button type="button" data-var="${v}" data-for="${key}">{${v}}</button>`).join('')}</div>
      <div class="bubble"><small>Vista previa</small><p id="pv_${key}">${esc(preview(cfg.text, P.settings))}</p></div>
    </section>`;
}

function preview(text, s) {
  const L = s.loyalty;
  const day = new Date().getDay();
  const vars = {
    nombre: 'Lucía', restaurante: s.restaurant.name, link_resena: s.restaurant.reviewUrl, link: LOC + '/?m=ab12cd', carta: LOC + '/?m=ab12cd',
    link_opinion: LOC + '/opinar/ab12cd', promo: s.promos[day] || s.promos.fallback, visitas: L.visits, faltan: 2, descuento: L.discount,
    progreso: `Te faltan 2 visitas para tu ${L.discount}% de descuento.`, pedido: 128, total: '$34.800',
    detalle: `Lo tenés listo en unos ${s.ordering?.prepMinutes || 25} minutos.`, link_pedido: LOC + '/pedido/128',
    direccion: 'Av. Santa Fe 2450, 3° B', hora: '21:00', personas: '4 personas', link_cancelar: LOC + '/reserva/ab12cd',
  };
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m)).replace(/\n{2,}/g, '\n').trim();
}

/* ---------- Mensajes de WhatsApp ---------- */

VIEWS.mensajes = async (el) => {
  const [rows, wa, camp, set] = await Promise.all([call('/api/staff/messages'), call('/api/staff/whatsapp/status').catch(() => ({ ok: false, state: 'error' })), call('/api/staff/campaign'), call('/api/staff/settings')]);
  P.settings = set;
  const counts = rows.reduce((a, m) => ((a[m.status] = (a[m.status] || 0) + 1), a), {});
  el.innerHTML = `
    <header class="vh row between"><div><h1>WhatsApp</h1><p class="muted">Todo lo que se manda y lo que está programado. Las respuestas de los clientes llegan a Chatwoot.</p></div>
      <div class="row gap">
        <span class="pill ${wa.ok ? 'ok' : 'error'}">${wa.ok ? 'Conectado' : 'Desconectado'} · ${esc(wa.state)}</span>
        ${P.settings?.whatsapp?.chatwootUrl ? `<a class="btn" href="${esc(P.settings.whatsapp.chatwootUrl)}" target="_blank" rel="noopener">${icon('chat', 16)} Abrir Chatwoot</a>` : ''}
        <button class="btn primary" id="newCamp">${icon('send', 16)} Enviar promo</button>
      </div></header>
    ${liveBox(camp)}
    <div class="tabs" id="mtabs">
      ${[['all', 'Todos', rows.length], ['programado', 'Programados', counts.programado || 0], ['enviado', 'Enviados', counts.enviado || 0], ['error', 'Con error', counts.error || 0]].map(([k, l, n], i) => `<button data-f="${k}" class="${i === 0 ? 'on' : ''}">${l} <span>${n}</span></button>`).join('')}
    </div>
    <section class="card flush"><div id="mlist"></div></section>`;
  const paint = (flt) => {
    const list = flt === 'all' ? rows : rows.filter((m) => m.status === flt);
    $('#mlist', el).innerHTML = list.length ? `<table class="tbl"><thead><tr><th>Cliente</th><th>Tipo</th><th>Cuándo</th><th>Estado</th><th>Mensaje</th><th></th></tr></thead><tbody>
      ${list.map((m) => `<tr><td><b>${esc(m.customer_name || '+' + m.phone)}</b><small class="muted block">+${esc(m.phone)}</small></td><td>${esc(MSG_KIND[m.kind] || m.kind)}</td>
        <td>${esc(fmtDateTime(m.sent_at || m.send_at, TZ()))}${m.status === 'programado' ? `<small class="muted block">${new Date(m.send_at) > new Date() ? 'en ' + until(m.send_at) : 'en cola'}</small>` : ''}</td>
        <td><span class="pill ${m.status}">${esc(MSG_ST[m.status] || m.status)}</span>${m.error ? `<small class="err block">${esc(m.error)}</small>` : ''}</td>
        <td class="msg">${m.body ? esc(m.body) : '<span class="muted">Se arma al enviarse</span>'}${resultLine(m)}</td>
        <td class="nowrap">${['programado', 'error'].includes(m.status) ? `<button class="btn sm" data-now="${m.id}">Enviar ya</button> <button class="icon-btn sm" data-cancel="${m.id}" title="Cancelar">${icon('x', 14)}</button>` : ''}</td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">No hay mensajes.</p>';
  };
  paint('all');
  $('#mtabs', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('#mtabs button', el).forEach((x) => x.classList.toggle('on', x === b));
    paint(b.dataset.f);
  };
  $('#mlist', el).onclick = async (e) => {
    const n = e.target.closest('[data-now]');
    const c = e.target.closest('[data-cancel]');
    if (n) {
      n.disabled = true;
      const r = await call(`/api/staff/messages/${n.dataset.now}/now`, { method: 'POST' }).catch((ex) => ({ status: 'error', error: ex.message }));
      toast(r.status === 'enviado' ? 'Mensaje enviado' : `No se pudo enviar: ${r.error || r.status}`, r.status === 'enviado' ? '' : 'err');
      VIEWS.mensajes(el);
    }
    if (c) { await call(`/api/staff/messages/${c.dataset.cancel}/cancel`, { method: 'POST' }); VIEWS.mensajes(el); }
  };
  $('#newCamp', el).onclick = () => openCampaign(camp, () => VIEWS.mensajes(el));
  bindLive(el, camp);

};

function until(iso) {
  const m = Math.round((new Date(iso) - Date.now()) / 60000);
  if (m < 60) return `${Math.max(1, m)} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} días`;
}

const CAMP_VARS = ['nombre', 'restaurante', 'visitas', 'faltan', 'descuento', 'promo', 'carta'];

function openCampaign(camp, done) {
  const promo = P.info?.promo || '';
  const s = openSheet(`
    <form class="sheet-body camp">
      <button type="button" class="sheet-x" data-close>${icon('x')}</button>
      <h2>Enviar promo</h2>
      <p class="muted">Sale al instante por WhatsApp. Cada mensaje lleva su propio link a la carta para saber quién volvió.</p>
      <div class="seg" id="cmMode"><button type="button" data-m="grupo" class="on">A un grupo</button><button type="button" data-m="personas">Elegir personas</button></div>
      <div id="cmGrupo">
        <label class="field"><span>A quiénes</span><select name="seg">
          <option value="todos">Todos los clientes que aceptan mensajes</option>
          <option value="inactivos">Los que no vienen hace más de 30 días</option>
          <option value="frecuentes">Frecuentes (3 visitas o más)</option>
          <option value="nuevos">Nuevos (1 visita)</option>
          <option value="premio">Los que tienen el descuento sin usar</option>
        </select></label>
      </div>
      <div id="cmPersonas" hidden>
        <input class="input" id="cmSearch" placeholder="Buscar cliente">
        <div class="pick" id="cmList">${camp.customers.length ? camp.customers.map((c) => `<label class="check" data-name="${esc(c.name.toLowerCase())}"><input type="checkbox" data-cid="${c.id}"><span>${esc(c.name)} <small class="muted">+${esc(c.phone)}</small></span></label>`).join('') : '<p class="muted small">Todavía no hay clientes reales.</p>'}</div>
        ${camp.contacts.length ? `<p class="label">Contactos de avisos</p>${camp.contacts.map((c, i) => `<label class="check"><input type="checkbox" data-ct="${i}"><span>${esc(c.name)} <small class="muted">+${esc(c.phone)}</small></span></label>`).join('')}` : ''}
        <p class="label">Otra persona</p>
        <div class="row gap"><input class="input grow" id="cmOName" placeholder="Nombre"><input class="input grow" id="cmOPhone" inputmode="tel" placeholder="WhatsApp, ej: 5491123456789"></div>
      </div>
      <label class="field"><span>Mensaje</span><textarea name="text" id="cmText" rows="4">Hola {nombre}, hoy en {restaurante}: ${esc(promo || 'el postre va de regalo')}. Pedí o reservá acá: {carta}</textarea></label>
      <div class="vars">${CAMP_VARS.map((v) => `<button type="button" data-v="${v}">{${v}}</button>`).join('')}</div>
      <div class="bubble"><small>Vista previa</small><p id="cmPv"></p></div>
      <p class="sample-note">${icon('people', 16)} Los ${camp.sample} clientes de muestra nunca reciben mensajes.</p>
      <button class="btn primary block lg">Enviar ahora</button>
    </form>`);
  const f = $('form', s.el);
  let mode = 'grupo';
  const pv = () => { $('#cmPv', s.el).textContent = preview($('#cmText', s.el).value, P.settings); };
  pv();
  $('#cmText', s.el).oninput = pv;
  $('.vars', s.el).onclick = (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    const ta = $('#cmText', s.el);
    const pos = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, pos) + `{${b.dataset.v}}` + ta.value.slice(ta.selectionEnd ?? pos);
    ta.focus();
    pv();
  };
  $('#cmMode', s.el).onclick = (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    mode = b.dataset.m;
    $$('#cmMode button', s.el).forEach((x) => x.classList.toggle('on', x === b));
    $('#cmGrupo', s.el).hidden = mode !== 'grupo';
    $('#cmPersonas', s.el).hidden = mode !== 'personas';
  };
  $('#cmSearch', s.el).oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    $$('#cmList [data-name]', s.el).forEach((l) => (l.hidden = q && !l.dataset.name.includes(q)));
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const body = { text: f.text.value, mode };
    if (mode === 'grupo') body.segment = f.seg.value;
    else {
      body.customerIds = $$('[data-cid]:checked', s.el).map((i) => Number(i.dataset.cid));
      body.others = $$('[data-ct]:checked', s.el).map((i) => camp.contacts[Number(i.dataset.ct)]);
      const on = $('#cmOName', s.el).value.trim(), op = $('#cmOPhone', s.el).value.trim();
      if (op) body.others.push({ name: on, phone: op });
      if (!body.customerIds.length && !body.others.length) return toast('Elegí al menos una persona', 'err');
    }
    if (!await confirmBox('¿Enviar este mensaje ahora?', 'Enviar')) return;
    const btn = $('button.primary', f);
    btn.disabled = true;
    try {
      const r = await call('/api/staff/campaign', { method: 'POST', body });
      toast(r.count ? `Enviado a ${r.sent} de ${r.count} ${r.count === 1 ? 'persona' : 'personas'}` : 'No hay nadie en ese grupo', r.count && r.sent < r.count ? 'err' : '');
      s.close();
      done && done();
    } catch (ex) { toast(ex.message, 'err'); btn.disabled = false; }
  };
}

/* ---------- Ajustes ---------- */

VIEWS.ajustes = async (el) => {
  const s = await call('/api/staff/settings');
  P.settings = s;
  const r = s.restaurant, o = s.ordering, w = s.whatsapp;
  const img = { logo: r.logo, hero: r.hero };
  el.innerHTML = `
    <header class="vh"><h1>Ajustes</h1></header>
    <div class="two">
      <section class="card">
        <h2>Restaurante</h2>
        <label class="field"><span>Nombre</span><input id="rName" value="${esc(r.name)}"></label>
        <label class="field"><span>Bajada</span><input id="rTag" value="${esc(r.tagline)}" placeholder="Ej: Bodegón porteño"></label>
        <label class="field"><span>Dirección</span><input id="rAddr" value="${esc(r.address)}"></label>
        <label class="field"><span>Link para dejar reseña en Google</span><input id="rRev" value="${esc(r.reviewUrl)}" placeholder="https://g.page/r/.../review"></label>
        <p class="muted small">En Google Maps, en la ficha del restaurante: "Pedir reseñas" y copiá el link.</p>
        <div class="row gap mt">
          <label class="field"><span>Color</span><input type="color" id="rColor" value="${esc(r.color)}" class="color"></label>
          <div class="up"><span class="label">Logo</span><div class="up-box" id="logoBox"></div><label class="btn sm">${icon('image', 14)} Cambiar<input type="file" accept="image/*" data-up="logo" hidden></label></div>
          <div class="up"><span class="label">Foto de portada</span><div class="up-box wide" id="heroBox"></div><label class="btn sm">${icon('image', 14)} Cambiar<input type="file" accept="image/*" data-up="hero" hidden></label></div>
        </div>
      </section>
      <section class="card">
        <h2>Pedidos y reservas</h2>
        <label class="switch-row"><span>Retiro en el local</span><label class="switch"><input type="checkbox" id="oTake" ${o.takeaway ? 'checked' : ''}><span></span></label></label>
        <label class="switch-row"><span>Delivery</span><label class="switch"><input type="checkbox" id="oDel" ${o.delivery ? 'checked' : ''}><span></span></label></label>
        <label class="switch-row"><span>Reservas con pedido previo</span><label class="switch"><input type="checkbox" id="oRes" ${o.reservations ? 'checked' : ''}><span></span></label></label>
        <div class="row gap wrap">
          <label class="field grow"><span>Costo de envío</span><input type="number" min="0" id="oFee" value="${o.deliveryFee}"></label>
          <label class="field grow"><span>Minutos de preparación</span><input type="number" min="5" id="oPrep" value="${o.prepMinutes}"></label>
        </div>
        <label class="field"><span>Propinas que se ofrecen al pagar (%)</span><input id="oTips" value="${esc((o.tips || [10, 15, 20]).join(', '))}" placeholder="10, 15, 20"></label>
        <div class="row gap wrap">
          <label class="field grow"><span>Horario mediodía</span><input id="oLunch" value="${esc(o.lunch)}" placeholder="12:00-15:30"></label>
          <label class="field grow"><span>Horario noche</span><input id="oDinner" value="${esc(o.dinner)}" placeholder="20:00-23:30"></label>
        </div>
        <p class="label">Días cerrado</p>
        <div class="daychips">${[[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']].map(([d, n]) => `<label><input type="checkbox" data-closed="${d}" ${(o.closedDays || []).map(Number).includes(d) ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
        <label class="switch-row mt"><div><span>Retiro y delivery solo en horario</span><small class="muted">Fuera de horario solo se puede reservar. Desactivalo para hacer demos a cualquier hora.</small></div><label class="switch"><input type="checkbox" id="oOnlyOpen" ${o.onlyOpen !== false ? 'checked' : ''}><span></span></label></label>
        <div class="row gap wrap">
          <label class="field grow"><span>Máximo de personas por reserva</span><input type="number" min="1" id="oMax" value="${o.maxPeople}"></label>
          <label class="field grow"><span>Alias para transferencias</span><input id="oAlias" value="${esc(o.transferAlias)}"></label>
        </div>
      </section>
      <section class="card">
        <h2>Conexión de WhatsApp</h2>
        <label class="field"><span>Cómo se envían</span><select id="wMode">
          <option value="evolution" ${w.mode !== 'chatwoot' ? 'selected' : ''}>Evolution API: a cada cliente</option>
          <option value="chatwoot" ${w.mode === 'chatwoot' ? 'selected' : ''}>Chatwoot: todo a una conversación (pruebas)</option>
        </select></label>
        <div id="wEvo">
          <p class="muted small mt">Evolution API conectada al número del restaurante. Si la instancia tiene Chatwoot integrado, las respuestas quedan ahí.</p>
          <label class="field"><span>URL de Evolution API</span><input id="wUrl" value="${esc(w.url)}" placeholder="https://evolution.tudominio.com"></label>
          <div class="row gap wrap">
            <label class="field grow"><span>Instancia</span><input id="wInst" value="${esc(w.instance)}"></label>
            <label class="field grow"><span>Versión</span><select id="wVer"><option value="v2" ${w.version !== 'v1' ? 'selected' : ''}>v2</option><option value="v1" ${w.version === 'v1' ? 'selected' : ''}>v1</option></select></label>
          </div>
          <label class="field"><span>API key</span><input id="wKey" type="password" value="${esc(w.apikey)}" autocomplete="off"></label>
        </div>
        <label class="field"><span>Link de Chatwoot</span><input id="wCw" value="${esc(w.chatwootUrl)}" placeholder="https://chatwoot.tudominio.com"></label>
        <div id="wCwBox">
          <p class="muted small mt">Todos los mensajes de la app llegan a esta conversación, para probar sin escribirle a clientes reales.</p>
          <div class="row gap wrap">
            <label class="field grow"><span>Cuenta</span><input id="wCwAcc" inputmode="numeric" value="${esc(w.cwAccount)}" placeholder="4"></label>
            <label class="field grow"><span>Conversación</span><input id="wCwConv" inputmode="numeric" value="${esc(w.cwConversation)}" placeholder="5"></label>
          </div>
          <label class="field"><span>Token de acceso</span><input id="wCwTok" type="password" value="${esc(w.cwToken)}" autocomplete="off"></label>
        </div>
        <div class="row gap mt wrap"><button class="btn" id="wCheck">Probar conexión</button><span id="wState" class="muted small"></span></div>
        <div class="row gap mt"><input class="input" id="wTestPhone" placeholder="Número para prueba, ej: 5491123456789"><button class="btn" id="wTest">${icon('send', 14)} Enviar prueba</button></div>
      </section>
      ${contactsCard(s.alerts?.contacts || [])}
      <section class="card">
        <h2>Acceso al panel</h2>
        <div class="row gap wrap">
          <label class="field grow"><span>PIN de mozos</span><input id="pMozo" inputmode="numeric" value="${esc(s.pins.mozo)}"></label>
          <label class="field grow"><span>PIN del dueño</span><input id="pAdmin" inputmode="numeric" value="${esc(s.pins.admin)}"></label>
        </div>
        <p class="muted small mt">Los mozos ven pedidos, llamados y reservas. El dueño ve todo.</p>
      </section>
    </div>
    <div class="savebar"><button class="btn primary lg" id="saveSet">Guardar cambios</button></div>`;
  const paintUp = () => {
    $('#logoBox', el).innerHTML = img.logo ? `<img src="${esc(img.logo)}" alt="">` : icon('image', 20);
    $('#heroBox', el).innerHTML = img.hero ? `<img src="${esc(img.hero)}" alt="">` : icon('image', 20);
  };
  bindContacts(el);
  const readContacts = () => readContactsFrom(el);
  paintUp();
  el.onchange = async (e) => {
    const up = e.target.closest('[data-up]');
    if (!up || !up.files[0]) return;
    try {
      const data = await resizeImage(up.files[0], up.dataset.up === 'logo' ? 400 : 1600);
      img[up.dataset.up] = (await call('/api/staff/image', { method: 'POST', body: { data } })).url;
      paintUp();
    } catch (ex) { toast(ex.message, 'err'); }
  };
  const paintMode = () => {
    const cw = $('#wMode', el).value === 'chatwoot';
    $('#wEvo', el).hidden = cw;
    $('#wCwBox', el).hidden = !cw;
  };
  $('#wMode', el).onchange = paintMode;
  paintMode();
  const wa = () => ({
    mode: $('#wMode', el).value, url: $('#wUrl', el).value.trim(), instance: $('#wInst', el).value.trim(), apikey: $('#wKey', el).value.trim(), version: $('#wVer', el).value, chatwootUrl: $('#wCw', el).value.trim(),
    cwAccount: $('#wCwAcc', el).value.trim(), cwConversation: $('#wCwConv', el).value.trim(), cwToken: $('#wCwTok', el).value.trim(),
  });
  const save = async (silent) => {
    const body = {
      restaurant: { name: $('#rName', el).value.trim() || r.name, tagline: $('#rTag', el).value.trim(), address: $('#rAddr', el).value.trim(), reviewUrl: $('#rRev', el).value.trim(), color: $('#rColor', el).value, logo: img.logo, hero: img.hero },
      ordering: {
        takeaway: $('#oTake', el).checked, delivery: $('#oDel', el).checked, reservations: $('#oRes', el).checked,
        deliveryFee: Math.max(0, Number($('#oFee', el).value) || 0), prepMinutes: Math.max(5, Number($('#oPrep', el).value) || 25),
        lunch: $('#oLunch', el).value.trim(), dinner: $('#oDinner', el).value.trim(),
        closedDays: [...el.querySelectorAll('[data-closed]')].filter((i) => i.checked).map((i) => Number(i.dataset.closed)), onlyOpen: $('#oOnlyOpen', el).checked,
        maxPeople: Math.max(1, Number($('#oMax', el).value) || 12), tips: $('#oTips', el).value.split(/[,\s]+/).map(Number).filter((n) => n > 0 && n <= 50).slice(0, 4), transferAlias: $('#oAlias', el).value.trim(),
      },
      whatsapp: wa(),
      alerts: { contacts: readContacts() },
      pins: { mozo: $('#pMozo', el).value.trim(), admin: $('#pAdmin', el).value.trim() },
    };
    await call('/api/staff/settings', { method: 'PUT', body });
    P.info = await api('/api/public/menu');
    setBrand(P.info.restaurant.color);
    if (!silent) toast('Guardado');
  };
  $('#saveSet', el).onclick = () => save().catch((ex) => toast(ex.message, 'err'));
  $('#wCheck', el).onclick = async () => {
    const st = $('#wState', el);
    st.textContent = 'Probando...';
    try {
      await save(true);
      const r2 = await call('/api/staff/whatsapp/status');
      st.innerHTML = r2.ok ? '<span class="ok-text">Conectado</span>' : `<span class="err">No conectado: ${esc(r2.state)}</span>`;
    } catch (ex) { st.innerHTML = `<span class="err">${esc(ex.message)}</span>`; }
  };
  $('#wTest', el).onclick = async () => {
    try {
      await save(true);
      await call('/api/staff/whatsapp/test', { method: 'POST', body: { phone: $('#wTestPhone', el).value } });
      toast('Mensaje de prueba enviado');
    } catch (ex) { toast(ex.message, 'err'); }
  };
};

/* ---------- Volvieron por WhatsApp ---------- */

function waCard(st) {
  const w = st.whatsapp || { byKind: [] };
  const k = (kind) => w.byKind.find((x) => x.via_kind === kind) || { clientes: 0, n: 0, total: 0 };
  const sure = k('seguro'), maybe = k('probable');
  const total = sure.total + maybe.total;
  const share = w.total30 ? Math.round((total / w.total30) * 100) : 0;
  return `
    <section class="card wa-back">
      <div class="row between"><h2>Volvieron por WhatsApp</h2><span class="muted small">Últimos 30 días</span></div>
      <div class="kpis sm">
        <div class="kpi"><small>Clientes</small><b>${w.clientes}</b></div>
        <div class="kpi"><small>Pedidos</small><b>${sure.n + maybe.n}</b></div>
        <div class="kpi"><small>Plata</small><b>${money(total)}</b><span>${share}% de las ventas</span></div>
      </div>
      <p class="muted small">Seguro: ${money(sure.total)} en ${sure.n} pedidos que entraron desde el link del mensaje. Probable: ${money(maybe.total)} en ${maybe.n} pedidos dentro de los 14 días de recibir un mensaje.</p>
    </section>`;
}

function resultLine(m) {
  const out = [];
  if (m.opened_at) out.push('Abrió el link');
  if (m.back_sure) out.push(`Volvió y compró ${money(m.back_sure)}, entrando desde este mensaje`);
  else if (m.back_maybe) out.push(`Volvió y compró ${money(m.back_maybe)}, probablemente por este mensaje`);
  return out.length ? `<small class="result">${out.join(' · ')}</small>` : '';
}

/* ---------- Mostrar en vivo ---------- */

const LIVE = [['confirmado', 'Pedido confirmado'], ['listo', 'Pedido listo'], ['reserva', 'Confirmar reserva'], ['resena', 'Pedido de reseña'], ['vuelta', 'Volvé al local'],
  ['fidelidad', 'Descuento por visitas'], ['cumple', 'Cumpleaños'], ['queja', 'Queja al dueño'], ['semanal', 'Informe semanal'], ['mensual', 'Resumen del mes']];

function liveBox(camp) {
  const cw = P.settings?.whatsapp?.mode === 'chatwoot';
  return `
    <section class="card live">
      <h2>Mostrar en vivo</h2>
      <p class="muted small">Elegí un celular y tocá un mensaje: llega al instante, armado con los datos reales del panel.</p>
      <div class="row gap wrap live-to">
        <select class="input" id="lvWho">
          ${camp.contacts.map((c, i) => `<option value="${i}">${esc(c.name)} · +${esc(c.phone)}</option>`).join('')}
          <option value="otro">Otro número</option>
        </select>
        <input class="input" id="lvName" placeholder="Nombre">
        <input class="input" id="lvPhone" inputmode="tel" placeholder="WhatsApp, ej: 5491123456789">
      </div>
      ${cw ? '<p class="note small">Modo de pruebas: todos los mensajes llegan a la conversación de Chatwoot de Ajustes.</p>' : ''}
      <div class="live-btns">${LIVE.map(([k, l]) => `<button class="btn" data-live="${k}">${icon('send', 14)}<span>${l}</span></button>`).join('')}</div>
    </section>
    <p class="sample-note">${icon('people', 16)} Los ${camp.sample} clientes de muestra nunca reciben mensajes.</p>`;
}

function bindLive(el, camp) {
  const who = $('#lvWho', el);
  const paint = () => {
    const other = who.value === 'otro';
    $('#lvName', el).hidden = !other;
    $('#lvPhone', el).hidden = !other;
  };
  who.onchange = paint;
  paint();
  $('.live-btns', el).onclick = async (e) => {
    const b = e.target.closest('[data-live]');
    if (!b) return;
    let name, phone;
    if (who.value === 'otro') { name = $('#lvName', el).value.trim(); phone = $('#lvPhone', el).value.trim(); }
    else ({ name, phone } = camp.contacts[Number(who.value)]);
    b.disabled = true;
    try {
      await call('/api/staff/demo', { method: 'POST', body: { kind: b.dataset.live, name, phone } });
      toast(`Enviado: ${b.textContent.trim()}`);
    } catch (ex) { toast(ex.message, 'err'); }
    b.disabled = false;
  };
}

/* ---------- A quién le llegan los avisos ---------- */

const contactRow = (c) => `<div class="row gap ct-row"><input class="input" data-ct-name value="${esc(c.name || '')}" placeholder="Nombre"><input class="input" data-ct-phone inputmode="tel" value="${esc(c.phone || '')}" placeholder="WhatsApp, ej: 5491123456789"><button type="button" class="icon-btn sm" data-ct-del title="Quitar">${icon('x', 14)}</button></div>`;

function contactsCard(list) {
  return `
      <section class="card">
        <h2>A quién le llegan estos avisos</h2>
        <p class="muted small">Informe de los lunes, resumen del mes, quejas y reservas canceladas van a cada persona de la lista (hasta 10). Por ejemplo: vos y el dueño del local.</p>
        <div id="ctList">${(list.length ? list : [{}]).map(contactRow).join('')}</div>
        <button type="button" class="btn sm mt" id="ctAdd">${icon('plus', 14)} Agregar persona</button>
      </section>`;
}

function bindContacts(el) {
  $('#ctAdd', el).onclick = () => {
    if ($$('.ct-row', el).length >= 10) return toast('Hasta 10 personas', 'err');
    $('#ctList', el).insertAdjacentHTML('beforeend', contactRow({}));
  };
  $('#ctList', el).onclick = (e) => {
    const d = e.target.closest('[data-ct-del]');
    if (d) d.closest('.ct-row').remove();
  };
}

function readContactsFrom(el) {
  return $$('.ct-row', el).map((r) => ({ name: $('[data-ct-name]', r).value.trim(), phone: $('[data-ct-phone]', r).value.trim() })).filter((c) => c.name || c.phone);
}

/* ---------- Agotados ---------- */

VIEWS.agotados = async (el) => {
  const rows = await call('/api/staff/stock');
  const cats = [...new Set(rows.map((r) => r.category))];
  const out = rows.filter((r) => r.sold_out);
  el.innerHTML = `
    <header class="vh"><h1>Agotados</h1><p class="muted">Marcá lo que se terminó. Desaparece de la carta al instante y vuelve cuando lo desmarcás.</p></header>
    ${out.length ? `<div class="soldout-now">${icon('x', 16)}<span>Agotado ahora: <b>${out.map((r) => esc(r.name)).join(', ')}</b></span></div>` : ''}
    ${cats.map((cat) => `
      <section class="card">
        <h2>${esc(cat || 'Sin categoría')}</h2>
        ${rows.filter((r) => r.category === cat).map((r) => `
          <label class="mrow so ${r.sold_out ? 'off' : ''}">
            ${r.image ? `<img src="${esc(r.image)}" alt="">` : `<span class="noimg">${icon('image', 18)}</span>`}
            <div class="grow"><b>${esc(r.name)}</b><small class="muted">${r.sold_out ? 'Agotado' : 'Disponible'}</small></div>
            <span class="so-label">Agotado</span>
            <span class="switch"><input type="checkbox" data-so="${r.id}" ${r.sold_out ? 'checked' : ''}><span></span></span>
          </label>`).join('')}
      </section>`).join('')}`;
  el.onchange = async (e) => {
    const t = e.target.closest('[data-so]');
    if (!t) return;
    try {
      await call(`/api/staff/stock/${t.dataset.so}`, { method: 'PUT', body: { sold_out: t.checked } });
      toast(t.checked ? 'Marcado como agotado' : 'Disponible de nuevo');
      VIEWS.agotados(el);
    } catch (ex) { toast(ex.message, 'err'); }
  };
};

/* ---------- Opiniones ---------- */

const starsHtml = (n) => `<span class="stars-sm">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}">${icon('star', 14)}</i>`).join('')}</span>`;

VIEWS.opiniones = async (el) => {
  const d = await call('/api/staff/reviews');
  const f = d.funnel;
  const p = (n) => (f.sent ? Math.round((n / f.sent) * 100) : 0);
  const steps = [['Pedidos de reseña enviados', f.sent], ['Abrieron el link', f.opened], ['Calificaron', f.rated], ['Pusieron 4 o 5 estrellas', f.good], ['Tocaron "Dejar reseña en Google"', f.google]];
  el.innerHTML = `
    <header class="vh"><h1>Opiniones</h1><p class="muted">${d.total ? `Promedio ${(d.avg || 0).toFixed(1).replace('.', ',')} de 5 en ${d.total} opiniones. ` : ''}Con 4 o 5 estrellas los invitamos a Google; con 3 o menos, la queja te llega solo a vos.</p></header>
    <section class="card">
      <div class="row between"><h2>Del mensaje a Google</h2><span class="muted small">Últimos 30 días</span></div>
      <div class="funnel">${steps.map(([l, n]) => `<div class="fn-row"><span class="fn-label">${l}</span><div class="fn-bar"><i style="width:${f.sent ? Math.max(2, p(n)) : 0}%"></i></div><b>${n}</b><small class="muted">${p(n)}%</small></div>`).join('')}</div>
      <p class="muted small mt">Google no avisa cuándo se publica una reseña, así que contamos el toque en el botón.</p>
    </section>
    <div class="tabs" id="rtabs">
      ${[['all', 'Todas'], ['bad', 'Quejas (3 o menos)'], ['good', '4 y 5 estrellas']].map(([k, l], i) => `<button data-f="${k}" class="${i === 0 ? 'on' : ''}">${l} <span>${d.rows.filter((r) => k === 'all' || (k === 'bad' ? r.stars <= 3 : r.stars >= 4)).length}</span></button>`).join('')}
    </div>
    <section class="card flush"><div id="rlist"></div></section>`;
  const paint = (k) => {
    const list = d.rows.filter((r) => k === 'all' || (k === 'bad' ? r.stars <= 3 : r.stars >= 4));
    $('#rlist', el).innerHTML = list.length ? list.map((r) => `
      <div class="rev ${r.stars <= 3 ? 'bad' : ''}">
        <div class="row between wrap"><div class="row gap">${starsHtml(r.stars)}<b>${esc(r.customer_name || r.to_name || 'Cliente')}</b></div><span class="muted small">${esc(fmtDateTime(r.created_at, TZ()))}</span></div>
        ${r.comment ? `<p>${esc(r.comment)}</p>` : ''}
        <div class="row gap wrap small">${r.google_at ? '<span class="pill ok">Fue a Google</span>' : ''}${r.stars <= 3 && r.customer_phone ? `<a href="https://wa.me/${esc(r.customer_phone)}" target="_blank" rel="noopener">Escribirle por WhatsApp</a>` : ''}</div>
      </div>`).join('') : '<p class="empty">Todavía no hay opiniones.</p>';
  };
  paint('all');
  $('#rtabs', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('#rtabs button', el).forEach((x) => x.classList.toggle('on', x === b));
    paint(b.dataset.f);
  };
};

boot();
