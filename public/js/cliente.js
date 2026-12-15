import { $, $$, esc, money, api, toast, icon, openSheet, setBrand, store, fmtDay, fmtTime } from './lib.js';
import { startI18n, setLang, getLang, setExtra } from './i18n.js';

const RESERVED = ['mesa', 'pedido', 'opinar', 'reserva', 'panel'];
const BASE = (() => { const f = location.pathname.split('/')[1]; return f && !RESERVED.includes(f) ? '/' + f : ''; })();
const path = () => location.pathname.slice(BASE.length) || '/';

// El carrito guardado se borra solo a las 3 horas.
const CART_TTL = 3 * 3600 * 1000;
function loadCart() {
  store.del('mx_cart');
  const v = store.get('mx_cart2');
  return v && Date.now() - v.at < CART_TTL && Array.isArray(v.items) ? v.items : [];
}

const app = $('#app');
const S = {
  data: null,
  me: store.get('mx_me'),
  cart: loadCart(),
  type: null, // mesa | reserva | retiro | delivery
  table: null,
  reservation: store.get('mx_res'),
  address: store.get('mx_addr', ''),
  notes: '',
  pay: 'mercadopago',
  call: null,
};

const TYPE_LABEL = { mesa: 'En la mesa', reserva: 'Comer en el local', retiro: 'Retiro en el local', delivery: 'Delivery' };
const saveCart = () => (S.cart.length ? store.set('mx_cart2', { at: Date.now(), items: S.cart }) : store.del('mx_cart2'));
const tz = () => S.data?.restaurant?.timezone || 'America/Argentina/Buenos_Aires';

/* ---------- Arranque ---------- */

async function boot() {
  try {
    S.data = await api('/api/public/menu');
  } catch (e) {
    app.innerHTML = `<div class="empty-state"><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Reintentar</button></div>`;
    return;
  }
  const r = S.data.restaurant;
  document.title = r.name;
  setBrand(r.color);
  setExtra(S.data.products);
  startI18n();
  trackMessage();
  window.addEventListener('popstate', route);
  route();
  watchStock();
  if (/^\/(opinar|reserva)\//.test(path())) return;
  if (S.me) refreshMe();
  else askIdentity();
}

// Si entró desde el link de un WhatsApp, se recuerda 14 días para saber qué mensaje lo trajo.
function trackMessage() {
  const u = new URL(location.href);
  const code = u.searchParams.get('m');
  if (!code) return;
  store.set('mx_via', { code, at: Date.now() });
  api('/api/public/open', { method: 'POST', body: { code } }).catch(() => {});
  u.searchParams.delete('m');
  history.replaceState({}, '', u.pathname + u.search + u.hash);
}
function viaCode() {
  const v = store.get('mx_via');
  return v && Date.now() - v.at < 14 * 86400000 ? v.code : null;
}

// Platos agotados: desaparecen de la carta sin recargar.
function watchStock() {
  setInterval(async () => {
    if (document.hidden) return;
    let ids;
    try { ids = new Set((await api('/api/public/stock')).ids); } catch { return; }
    const gone = S.data.products.filter((p) => !ids.has(p.id));
    const known = new Set(S.data.products.map((p) => p.id));
    const back = [...ids].some((id) => !known.has(id));
    if (!gone.length && !back) return;
    if (back) {
      try { S.data = { ...S.data, ...(await api('/api/public/menu')) }; setExtra(S.data.products); } catch { return; }
    } else {
      S.data.products = S.data.products.filter((p) => ids.has(p.id));
    }
    const inCart = gone.filter((p) => S.cart.some((it) => it.productId === p.id));
    if (inCart.length) {
      S.cart = S.cart.filter((it) => ids.has(it.productId));
      saveCart();
      toast(`Se agotó: ${inCart.map((p) => p.name).join(', ')}. Lo sacamos de tu pedido.`, 'err');
    }
    if ($('.menu')) refreshMenu();
  }, 6000);
}

function refreshMenu() {
  const y = window.scrollY;
  renderHome();
  window.scrollTo(0, y);
}

function route() {
  const p = path();
  const mesa = /^\/mesa\/(\d+)/.exec(p);
  const pedido = /^\/pedido\/(\d+)/.exec(p);
  const opinar = /^\/opinar\/([\w-]+)/.exec(p);
  const reserva = /^\/reserva\/([\w-]+)/.exec(p);
  stopTracking();
  if (opinar) return renderOpinion(opinar[1]);
  if (reserva) return renderReservationLink(reserva[1]);
  if (pedido) return renderTracking(Number(pedido[1]));
  if (mesa) {
    S.type = 'mesa';
    S.table = Number(mesa[1]);
    sessionStorage.setItem('mx_table', S.table);
  } else {
    S.table = null;
    if (S.type === 'mesa') S.type = null;
    if (!S.type) S.type = store.get('mx_type');
    if (S.type && (!typeAvailable(S.type) || isClosed(S.type))) S.type = null;
  }
  renderHome();
}

function go(path) {
  history.pushState({}, '', (BASE && path === '/' ? BASE : BASE + path));
  route();
  window.scrollTo(0, 0);
}

function typeAvailable(t) {
  const o = S.data.ordering;
  return (t === 'reserva' && o.reservations) || (t === 'retiro' && o.takeaway) || (t === 'delivery' && o.delivery);
}

async function refreshMe() {
  try {
    const me = await api('/api/public/me?token=' + encodeURIComponent(S.me.token));
    S.me = { ...S.me, ...me };
    store.set('mx_me', { id: me.id, name: me.name, phone: me.phone, token: me.token, visits: me.visits, rewardAvailable: me.rewardAvailable, birthday: me.birthday });
    updateGreeting();
    renderLoyalty();
    updateCartBar();
  } catch (e) {
    if (e.status === 404) { store.del('mx_me'); S.me = null; askIdentity(); }
  }
}

/* ---------- Datos del cliente ---------- */

const COUNTRIES = [['54', 'AR +54'], ['598', 'UY +598'], ['56', 'CL +56'], ['595', 'PY +595'], ['591', 'BO +591'], ['55', 'BR +55'], ['51', 'PE +51'], ['57', 'CO +57'], ['52', 'MX +52'], ['34', 'ES +34'], ['1', 'US +1']];

function askIdentity(editing = false) {
  const r = S.data.restaurant;
  const cur = S.me;
  let cc = '54';
  let local = '';
  if (cur?.phone) {
    const c = COUNTRIES.map((x) => x[0]).sort((a, b) => b.length - a.length).find((x) => cur.phone.startsWith(x)) || '54';
    cc = c;
    local = cur.phone.slice(c.length);
    if (c === '54' && local.startsWith('9')) local = local.slice(1);
  }
  const s = openSheet(`
    <form class="sheet-body identity" novalidate>
      ${editing ? `<button type="button" class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button>` : ''}
      <div class="id-head">
        ${r.logo ? `<img class="id-logo" src="${esc(r.logo)}" alt="">` : `<div class="id-logo mono">${esc(r.name.slice(0, 1))}</div>`}
        <h2>${editing ? 'Tus datos' : `Bienvenidos a ${esc(r.name)}`}</h2>
        <p class="muted">${editing ? 'Se guardan en este teléfono.' : 'Dejanos tus datos una sola vez. La próxima vez ya quedan guardados.'}</p>
      </div>
      <label class="field"><span>Nombre</span><input name="name" autocomplete="name" placeholder="Tu nombre" value="${esc(cur?.name || '')}" required></label>
      <label class="field"><span>WhatsApp</span>
        <div class="phone-row">
          <select name="cc" aria-label="País">${COUNTRIES.map(([v, l]) => `<option value="${v}" ${v === cc ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <input name="phone" inputmode="tel" autocomplete="tel-national" placeholder="11 2345 6789" value="${esc(local)}" required>
        </div>
        <small class="muted">Código de área sin 0 y número sin 15.</small>
      </label>
      <div class="field"><span>Cumpleaños (opcional)</span>
        <div class="bday-row">
          <select name="bd" aria-label="Día"><option value="">Día</option>${Array.from({ length: 31 }, (_, i) => `<option ${cur?.birthday?.slice(3) === String(i + 1).padStart(2, '0') ? 'selected' : ''}>${String(i + 1).padStart(2, '0')}</option>`).join('')}</select>
          <select name="bm" aria-label="Mes"><option value="">Mes</option>${['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}" ${cur?.birthday?.slice(0, 2) === String(i + 1).padStart(2, '0') ? 'selected' : ''}>${m}</option>`).join('')}</select>
        </div>
        <small class="muted">Te mandamos un regalo ese día.</small>
      </div>
      <label class="check"><input type="checkbox" name="marketing" checked><span>Quiero recibir novedades y promos por WhatsApp</span></label>
      <p class="form-error" hidden></p>
      <button class="btn primary block lg" type="submit">${editing ? 'Guardar' : 'Ver la carta'}</button>
    </form>`, { locked: !editing });
  const form = s.el.querySelector('form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const err = form.querySelector('.form-error');
    const name = form.name.value.trim();
    let num = form.phone.value.replace(/\D/g, '').replace(/^0+/, '');
    const code = form.cc.value;
    if (code === '54') {
      if (num.length === 12 && num.slice(2, 4) === '15') num = num.slice(0, 2) + num.slice(4);
      if (num.length === 11 && /^\d{3}15/.test(num)) num = num.slice(0, 3) + num.slice(5);
      if (!num.startsWith('9')) num = '9' + num;
    }
    const phone = code + num;
    err.hidden = true;
    if (name.length < 2) { err.textContent = 'Escribí tu nombre.'; err.hidden = false; return; }
    if (num.length < 8) { err.textContent = 'Revisá el número de WhatsApp.'; err.hidden = false; return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const birthday = form.bd.value && form.bm.value ? `${form.bm.value}-${form.bd.value}` : '';
      const me = await api('/api/public/customer', { method: 'POST', body: { name, phone, marketing: form.marketing.checked, birthday } });
      S.me = me;
      store.set('mx_me', me);
      s.close();
      updateGreeting();
      renderLoyalty();
      updateCartBar();
      if (path().startsWith('/pedido/')) route();
      if (!editing) toast(`Hola, ${me.name.split(' ')[0]}`);
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
    }
  };
}

/* ---------- Pantalla principal ---------- */

function renderHome() {
  const { restaurant: r, categories, products, promo, ordering } = S.data;
  const cats = categories.filter((c) => products.some((p) => p.category_id === c.id));
  const types = ['reserva', 'retiro', 'delivery'].filter(typeAvailable);
  app.innerHTML = `
    <header class="hero" style="${r.hero ? `--hero:url('${esc(r.hero)}')` : ''}">
      <div class="hero-top">
        ${r.logo ? `<img class="logo" src="${esc(r.logo)}" alt="">` : '<span></span>'}
<div class="hero-actions"><button class="lang" id="btnLang" data-no-tr aria-label="Idioma / Language"><span class="${getLang() === 'es' ? 'on' : ''}">ES</span><span class="${getLang() === 'en' ? 'on' : ''}">EN</span></button>
        <button class="avatar" id="btnMe" aria-label="Mi cuenta">${icon('user', 18)}<span id="greet"></span></button></div>
      </div>
      <div class="hero-text">
        <h1>${esc(r.name)}</h1>
        <p>${esc(r.tagline || '')}${r.address ? ` · ${esc(r.address)}` : ''}</p>
      </div>
    </header>

    ${S.type === 'mesa' ? `
      <section class="table-bar">
        <div><span class="eyebrow">Estás en la</span><strong>Mesa ${S.table}</strong></div>
        <button class="btn call-btn" id="btnCall">${icon('hand', 18)}<span>Llamar al mozo</span></button>
      </section>` : types.length ? `
      <section class="modes">
        <p class="section-label">¿Cómo querés tu pedido?</p>
        <div class="mode-grid n${types.length}">
          ${types.map((t) => `
            <button class="mode ${S.type === t ? 'on' : ''} ${isClosed(t) ? 'closed' : ''}" data-type="${t}">
              ${icon({ reserva: 'calendar', retiro: 'store', delivery: 'bike' }[t], 22)}
              <strong>${{ reserva: 'Reservar mesa', retiro: 'Retiro', delivery: 'Delivery' }[t]}</strong>
              <small>${isClosed(t) ? 'Cerrado ahora' : { reserva: 'Pedís y pagás antes', retiro: `Listo en ${ordering.prepMinutes} min`, delivery: ordering.deliveryFee ? `Envío ${money(ordering.deliveryFee)}` : 'Envío gratis' }[t]}</small>
            </button>`).join('')}
        </div>
        ${!S.data.open?.now && types.some((t) => t !== 'reserva') ? `<p class="closed-note">${icon('clock', 16)}<span>Ahora estamos cerrados${S.data.open?.next ? `. Abrimos ${esc(S.data.open.next)}` : ''}.${typeAvailable('reserva') ? ' Podés reservar mesa con el pedido pago.' : ''}</span></p>` : ''}
        <div id="resSummary"></div>
      </section>` : ''}

    ${promo ? `<section class="promo">${icon('gift', 18)}<span><b>Hoy:</b> ${esc(promo)}</span></section>` : ''}
    <section id="loyalty"></section>

    <nav class="cats" id="cats">
      ${cats.map((c, i) => `<a href="#c${c.id}" class="${i === 0 ? 'on' : ''}" data-cat="${c.id}">${esc(c.name)}</a>`).join('')}
    </nav>

    <main class="menu">
      ${cats.map((c) => `
        <section class="cat" id="c${c.id}">
          <h2>${esc(c.name)}</h2>
          ${products.filter((p) => p.category_id === c.id).map(productCard).join('')}
        </section>`).join('')}
      <footer class="foot">${esc(r.name)}${r.address ? ` · ${esc(r.address)}` : ''}</footer>
      <p class="made-by">Desarrollado por Neskair</p>
    </main>

    <div class="cartbar" id="cartbar" hidden></div>
  `;
  $('#btnMe').onclick = openProfile;
  $('#btnLang').onclick = () => {
    setLang(getLang() === 'es' ? 'en' : 'es');
    $$('#btnLang span').forEach((x) => x.classList.toggle('on', x.textContent.toLowerCase() === getLang()));
  };
  $$('.product').forEach((el) => (el.onclick = () => openProduct(Number(el.dataset.id))));
  $$('.mode').forEach((el) => (el.onclick = () => chooseType(el.dataset.type)));
  if ($('#btnCall')) $('#btnCall').onclick = openCall;
  setupCatNav();
  updateGreeting();
  renderLoyalty();
  renderResSummary();
  updateCartBar();
}

function productCard(p) {
  return `
    <button class="product" data-id="${p.id}">
      <div class="p-info">
        <h3>${esc(p.name)}${p.tag ? ` <span class="tag">${esc(p.tag)}</span>` : ''}</h3>
        ${p.description ? `<p>${esc(p.description)}</p>` : ''}
        <span class="price">${money(p.price)}</span>
      </div>
      ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : ''}
    </button>`;
}

function updateGreeting() {
  const g = $('#greet');
  if (g) g.textContent = S.me ? S.me.name.split(' ')[0] : '';
}

function renderLoyalty() {
  const el = $('#loyalty');
  const L = S.data.loyalty;
  if (!el) return;
  if (!L.enabled || !S.me) { el.innerHTML = ''; return; }
  const per = Math.max(1, L.visits);
  const done = (S.me.visits || 0) % per;
  if (S.me.rewardAvailable) {
    el.innerHTML = `<div class="loyal win">${icon('star', 18)}<span>Tenés <b>${L.discount}% de descuento</b> en este pedido. Se aplica solo.</span></div>`;
  } else {
    el.innerHTML = `<div class="loyal">
      <div class="dots">${Array.from({ length: per }, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</div>
      <span>${done} de ${per} visitas. Al completarlas, tu próxima visita tiene ${L.discount}% off.</span></div>`;
  }
}

function setupCatNav() {
  const nav = $('#cats');
  if (!nav) return;
  nav.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    const sec = $('#c' + a.dataset.cat);
    window.scrollTo({ top: sec.getBoundingClientRect().top + window.scrollY - nav.offsetHeight - 8, behavior: 'smooth' });
  });
  const obs = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const id = en.target.id.slice(1);
      $$('#cats a').forEach((a) => a.classList.toggle('on', a.dataset.cat === id));
      const on = $(`#cats a[data-cat="${id}"]`);
      if (on) nav.scrollTo({ left: on.offsetLeft - 16, behavior: 'smooth' });
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('.cat').forEach((s) => obs.observe(s));
}

const isClosed = (t) => (t === 'retiro' || t === 'delivery') && S.data.open && !S.data.open.now;

function chooseType(t) {
  if (isClosed(t)) { toast(`Ahora estamos cerrados${S.data.open.next ? `. Abrimos ${S.data.open.next}` : ''}`); return; }
  S.type = t;
  store.set('mx_type', t);
  $$('.mode').forEach((el) => el.classList.toggle('on', el.dataset.type === t));
  if (t === 'reserva' && !validReservation()) openReservation();
  renderResSummary();
  updateCartBar();
}

/* ---------- Reservas ---------- */

function validReservation() {
  const r = S.reservation;
  return r && r.date && r.time && r.people && r.date >= todayLocal();
}
function todayLocal() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function renderResSummary() {
  const el = $('#resSummary');
  if (!el) return;
  if (S.type === 'reserva' && validReservation()) {
    const r = S.reservation;
    el.innerHTML = `<button class="res-chip" id="resEdit">${icon('calendar', 16)}<span>${esc(fmtDay(r.date))} · ${esc(r.time)} · ${r.people} ${r.people === 1 ? 'persona' : 'personas'}</span><b>Cambiar</b></button>`;
    $('#resEdit').onclick = openReservation;
  } else el.innerHTML = '';
}

async function openReservation() {
  const max = S.data.ordering.maxPeople || 12;
  const today = todayLocal();
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
  const cur = validReservation() ? { ...S.reservation } : { date: today, time: '', people: 2 };
  const s = openSheet(`
    <div class="sheet-body">
      <button class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button>
      <h2>Reservar mesa</h2>
      <p class="muted">Elegí día, hora y cuántos son.</p>
      <p class="label">Personas</p>
      <div class="stepper big" id="ppl">
        <button type="button" data-d="-1" aria-label="Menos">${icon('minus')}</button><span></span><button type="button" data-d="1" aria-label="Más">${icon('plus')}</button>
      </div>
      <p class="label">Día</p>
      <div class="days" id="days">${days.map((d, i) => `<button type="button" data-date="${d}"><small>${i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : esc(fmtDay(d, { weekday: 'short' }))}</small><b>${Number(d.slice(8))}</b><small>${esc(fmtDay(d, { month: 'short' }))}</small></button>`).join('')}</div>
      <p class="label">Hora</p>
      <div class="slots" id="slots"><span class="spinner"></span></div>
      <label class="field"><span>Algo que debamos saber (opcional)</span><input id="resNotes" placeholder="Cumpleaños, silla para bebé, etc." value="${esc(cur.notes || '')}"></label>
      <div class="stack">
        <button class="btn primary block lg" id="resOrder">Elegir platos y pagar</button>
        <button class="btn ghost block" id="resOnly">Reservar sin pedir antes</button>
      </div>
    </div>`);
  const el = s.el;
  const paint = () => {
    $('#ppl span', el).textContent = `${cur.people} ${cur.people === 1 ? 'persona' : 'personas'}`;
    $$('#days button', el).forEach((b) => b.classList.toggle('on', b.dataset.date === cur.date));
  };
  const loadSlots = async () => {
    const box = $('#slots', el);
    box.innerHTML = '<span class="spinner"></span>';
    try {
      const d = await api('/api/public/slots?date=' + cur.date);
      if (!d.slots.length && cur.date === today && !cur.time) {
        cur.date = days[1];
        paint();
        return loadSlots();
      }
      if (!d.slots.includes(cur.time)) cur.time = '';
      box.innerHTML = d.slots.length ? d.slots.map((t) => `<button type="button" data-time="${t}" class="${t === cur.time ? 'on' : ''}">${t}</button>`).join('') : '<p class="muted">No quedan horarios para este día.</p>';
    } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  };
  $('#ppl', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    cur.people = Math.min(max, Math.max(1, cur.people + Number(b.dataset.d)));
    paint();
  };
  $('#days', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    cur.date = b.dataset.date;
    paint();
    loadSlots();
  };
  $('#slots', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    cur.time = b.dataset.time;
    $$('#slots button', el).forEach((x) => x.classList.toggle('on', x === b));
  };
  const check = () => {
    if (!cur.time) { toast('Elegí un horario'); return false; }
    cur.notes = $('#resNotes', el).value.trim();
    return true;
  };
  $('#resOrder', el).onclick = () => {
    if (!check()) return;
    S.reservation = cur;
    store.set('mx_res', cur);
    S.type = 'reserva';
    store.set('mx_type', 'reserva');
    s.close();
    $$('.mode').forEach((m) => m.classList.toggle('on', m.dataset.type === 'reserva'));
    renderResSummary();
    updateCartBar();
    toast('Ahora elegí los platos');
    const first = $('.cat');
    if (first) window.scrollTo({ top: first.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth' });
  };
  $('#resOnly', el).onclick = async (e) => {
    if (!check()) return;
    if (!S.me) return askIdentity();
    e.target.disabled = true;
    try {
      await api('/api/public/reservation', { method: 'POST', body: { token: S.me.token, reservation: cur } });
      s.close();
      store.del('mx_res');
      S.reservation = null;
      showDone({ title: 'Reserva confirmada', text: `${fmtDay(cur.date, { weekday: 'long', day: 'numeric', month: 'long' })} a las ${cur.time} · ${cur.people} ${cur.people === 1 ? 'persona' : 'personas'}.`, sub: 'Te esperamos.' });
    } catch (ex) { toast(ex.message, 'err'); e.target.disabled = false; }
  };
  paint();
  loadSlots();
}

/* ---------- Producto ---------- */

function openProduct(id, editIndex = null) {
  const p = S.data.products.find((x) => x.id === id);
  if (!p) return;
  const prev = editIndex !== null ? S.cart[editIndex] : null;
  const sel = {};
  for (const g of p.options) {
    if (prev?.options?.[g.id]) sel[g.id] = [...prev.options[g.id]];
    else sel[g.id] = g.type === 'single' && g.required ? [g.options[0].id] : [];
  }
  let qty = prev?.qty || 1;
  const s = openSheet(`
    <div class="product-sheet">
      <button class="sheet-x floating" data-close aria-label="Cerrar">${icon('x')}</button>
      ${p.image ? `<img class="ps-img" src="${esc(p.image)}" alt="">` : ''}
      <div class="sheet-body">
        <h2>${esc(p.name)}</h2>
        ${p.description ? `<p class="muted">${esc(p.description)}</p>` : ''}
        <p class="ps-price">${money(p.price)}</p>
        ${p.options.map((g) => `
          <fieldset class="opt-group" data-g="${esc(g.id)}">
            <legend><span>${esc(g.name)}</span><small>${g.type === 'single' ? (g.required ? 'Elegí 1' : 'Opcional') : g.max ? `Hasta ${g.max}` : 'Opcional'}</small></legend>
            ${g.options.map((o) => `
              <label class="opt">
                <input type="${g.type === 'single' ? 'radio' : 'checkbox'}" name="g_${esc(g.id)}" value="${esc(o.id)}" ${sel[g.id].includes(o.id) ? 'checked' : ''}>
                <span class="opt-mark"></span>
                <span class="opt-name">${esc(o.name)}</span>
                ${o.price ? `<span class="opt-price">+ ${money(o.price)}</span>` : ''}
              </label>`).join('')}
          </fieldset>`).join('')}
        <label class="field"><span>Aclaraciones</span><textarea id="pNote" rows="2" placeholder="${esc(p.hint || 'Escribí si necesitás algo especial')}">${esc(prev?.note || '')}</textarea></label>
      </div>
      <div class="ps-foot">
        <div class="stepper"><button type="button" data-q="-1" aria-label="Menos">${icon('minus')}</button><span id="pQty"></span><button type="button" data-q="1" aria-label="Más">${icon('plus')}</button></div>
        <button class="btn primary grow lg" id="pAdd"></button>
      </div>
    </div>`, { cls: 'has-foot' });
  const el = s.el;
  const unit = () => p.price + p.options.reduce((sum, g) => sum + g.options.filter((o) => sel[g.id].includes(o.id)).reduce((a, o) => a + (o.price || 0), 0), 0);
  const paint = () => {
    $('#pQty', el).textContent = qty;
    $('#pAdd', el).textContent = `${prev ? 'Guardar' : 'Agregar'} · ${money(unit() * qty)}`;
  };
  el.addEventListener('change', (e) => {
    const inp = e.target;
    const box = inp.closest('.opt-group');
    if (!box) return;
    const g = p.options.find((x) => x.id === box.dataset.g);
    if (g.type === 'single') sel[g.id] = [inp.value];
    else {
      const checked = $$('input:checked', box).map((i) => i.value);
      if (g.max && checked.length > g.max) { inp.checked = false; toast(`Podés elegir hasta ${g.max}`); return; }
      sel[g.id] = checked;
    }
    box.classList.remove('missing');
    paint();
  });
  $('.ps-foot .stepper', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    qty = Math.max(1, Math.min(30, qty + Number(b.dataset.q)));
    paint();
  };
  $('#pAdd', el).onclick = () => {
    for (const g of p.options) {
      const min = g.type === 'single' ? (g.required ? 1 : 0) : (g.min || (g.required ? 1 : 0));
      if (sel[g.id].length < min) {
        const box = $(`.opt-group[data-g="${g.id}"]`, el);
        box.classList.add('missing');
        box.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast(`Elegí ${g.name.toLowerCase()}`);
        return;
      }
    }
    const item = { productId: p.id, qty, options: sel, note: $('#pNote', el).value.trim() };
    if (prev) S.cart[editIndex] = item;
    else S.cart.push(item);
    saveCart();
    s.close();
    updateCartBar();
    if (!prev) toast(`${p.name} agregado`);
    else openCart();
  };
  paint();
}

/* ---------- Carrito ---------- */

function cartLines() {
  return S.cart.map((it, i) => {
    const p = S.data.products.find((x) => x.id === it.productId);
    if (!p) return null;
    const opts = [];
    let unit = p.price;
    for (const g of p.options) {
      for (const o of g.options.filter((o) => (it.options[g.id] || []).includes(o.id))) {
        unit += o.price || 0;
        opts.push(o.name);
      }
    }
    return { i, p, it, unit, total: unit * it.qty, opts };
  }).filter(Boolean);
}

function totals() {
  const lines = cartLines();
  const subtotal = lines.reduce((a, l) => a + l.total, 0);
  const L = S.data.loyalty;
  const discount = L.enabled && S.me?.rewardAvailable ? Math.round(subtotal * L.discount / 100) : 0;
  const fee = S.type === 'delivery' ? S.data.ordering.deliveryFee || 0 : 0;
  const tip = Math.round(((subtotal - discount) * (S.tip || 0)) / 100);
  return { lines, subtotal, discount, fee, tip, total: subtotal - discount + fee + tip, count: lines.reduce((a, l) => a + l.it.qty, 0) };
}

function updateCartBar() {
  const bar = $('#cartbar');
  if (!bar) return;
  // Limpia productos que ya no existen en la carta.
  const valid = S.cart.filter((it) => S.data.products.some((p) => p.id === it.productId));
  if (valid.length !== S.cart.length) { S.cart = valid; saveCart(); }
  const t = totals();
  if (!t.count) { bar.hidden = true; document.body.classList.remove('has-cart'); return; }
  bar.hidden = false;
  document.body.classList.add('has-cart');
  bar.innerHTML = `<button class="btn primary block lg cart-btn"><span class="count">${t.count}</span><span>Ver pedido</span><span>${money(t.total)}</span></button>`;
  bar.firstElementChild.onclick = openCart;
}

// "Suele pedirse con…": hasta 2 platos que la gente suele sumar a lo que ya está en el carrito.
function suggestHtml() {
  const inCart = new Set(S.cart.map((it) => it.productId));
  const ids = [];
  for (const id of inCart) for (const x of (S.data.pairs || {})[id] || []) if (!inCart.has(x) && !ids.includes(x)) ids.push(x);
  const list = ids.map((id) => S.data.products.find((p) => p.id === id)).filter(Boolean).slice(0, 2);
  if (!list.length) return '';
  return `<div class="suggest"><p class="label">Suele pedirse con</p>${list.map((p) => `<button class="sug" data-sug="${p.id}">${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}<span><b>${esc(p.name)}</b><small>${money(p.price)}</small></span>${icon('plus', 18)}</button>`).join('')}</div>`;
}

// Propina opcional para el equipo; los porcentajes vienen de Ajustes.
function tipsHtml() {
  const o = (S.data.ordering.tips || []).map(Number);
  if (!o.length) return '';
  return `<p class="label">Propina para el equipo</p><div class="seg tips">${[0, ...o].map((p) => `<button type="button" data-tip="${p}" class="${(S.tip || 0) === p ? 'on' : ''}">${p ? p + '%' : 'Sin propina'}</button>`).join('')}</div>`;
}

function openCart() {
  const t = totals();
  if (!t.count) return;
  const o = S.data.ordering;
  const needType = S.type !== 'mesa';
  const types = ['reserva', 'retiro', 'delivery'].filter(typeAvailable);
  const s = openSheet(`
    <div class="sheet-body cart">
      <button class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button>
      <h2>Tu pedido</h2>
      ${S.type === 'mesa' ? `<p class="where">${icon('plate', 16)} Mesa ${S.table}. Te lo llevamos a la mesa.</p>` : ''}
      <div class="lines">
        ${t.lines.map((l) => `
          <div class="line" data-i="${l.i}">
            <div class="l-main">
              <b>${esc(l.p.name)}</b>
              ${l.opts.length ? `<small>${esc(l.opts.join(' · '))}</small>` : ''}
              ${l.it.note ? `<small class="note">"${esc(l.it.note)}"</small>` : ''}
              <button class="link" data-edit="${l.i}">Modificar</button>
            </div>
            <div class="l-side">
              <span>${money(l.total)}</span>
              <div class="stepper sm"><button data-q="-1" data-i="${l.i}" aria-label="Menos">${l.it.qty === 1 ? icon('trash', 16) : icon('minus', 16)}</button><span>${l.it.qty}</span><button data-q="1" data-i="${l.i}" aria-label="Más">${icon('plus', 16)}</button></div>
            </div>
          </div>`).join('')}
      </div>
      ${suggestHtml()}
      <button class="btn ghost block" data-close>${icon('plus', 18)} Agregar más</button>

      ${needType ? `
        <p class="label">Modalidad</p>
        <div class="seg">${types.map((ty) => `<button data-type="${ty}" class="${S.type === ty ? 'on' : ''}">${{ reserva: 'Comer en el local', retiro: 'Retiro', delivery: 'Delivery' }[ty]}</button>`).join('')}</div>
        <div id="typeExtra"></div>` : ''}

      <label class="field"><span>Aclaraciones para la cocina (opcional)</span><input id="cNotes" value="${esc(S.notes)}" placeholder="Ej: somos alérgicos al maní"></label>

      <div class="sum">
        <div><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
        ${t.discount ? `<div class="disc"><span>Descuento por visitas (${S.data.loyalty.discount}%)</span><span>- ${money(t.discount)}</span></div>` : ''}
        ${t.fee ? `<div><span>Envío</span><span>${money(t.fee)}</span></div>` : ''}
        ${t.tip ? `<div><span>Propina (${S.tip}%)</span><span>${money(t.tip)}</span></div>` : ''}
        <div class="tot"><span>Total</span><span>${money(t.total)}</span></div>
      </div>
      <button class="btn primary block lg" id="goPay">Ir a pagar · ${money(t.total)}</button>
    </div>`);
  const el = s.el;
  const paintExtra = () => {
    const ex = $('#typeExtra', el);
    if (!ex) return;
    if (S.type === 'delivery') {
      ex.innerHTML = `<label class="field"><span>Dirección de entrega</span><input id="cAddr" autocomplete="street-address" placeholder="Calle, número, piso y depto" value="${esc(S.address)}"></label>`;
      $('#cAddr', ex).oninput = (e) => { S.address = e.target.value; store.set('mx_addr', S.address); };
    } else if (S.type === 'retiro') {
      ex.innerHTML = `<p class="where">${icon('clock', 16)} Listo para retirar en unos ${o.prepMinutes} minutos.${S.data.restaurant.address ? ` ${esc(S.data.restaurant.address)}.` : ''}</p>`;
    } else if (S.type === 'reserva') {
      ex.innerHTML = validReservation()
        ? `<button class="res-chip" id="cRes">${icon('calendar', 16)}<span>${esc(fmtDay(S.reservation.date))} · ${esc(S.reservation.time)} · ${S.reservation.people} ${S.reservation.people === 1 ? 'persona' : 'personas'}</span><b>Cambiar</b></button><p class="where small">Llegás, te sentás y te lo servimos. Ya queda pago.</p>`
        : `<button class="btn ghost block" id="cRes">${icon('calendar', 18)} Elegir día y hora</button>`;
      $('#cRes', ex).onclick = () => { s.close(); openReservation(); };
    } else ex.innerHTML = '';
  };
  el.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) {
      const i = Number(q.dataset.i);
      S.cart[i].qty += Number(q.dataset.q);
      if (S.cart[i].qty < 1) S.cart.splice(i, 1);
      saveCart();
      updateCartBar();
      s.close();
      if (S.cart.length) setTimeout(openCart, 230);
      return;
    }
    const ed = e.target.closest('[data-edit]');
    if (ed) {
      const i = Number(ed.dataset.edit);
      s.close();
      setTimeout(() => openProduct(S.cart[i].productId, i), 230);
      return;
    }
    const ty = e.target.closest('.seg [data-type]');
    if (ty) {
      S.type = ty.dataset.type;
      store.set('mx_type', S.type);
      s.close();
      setTimeout(() => { if ($('.mode')) $$('.mode').forEach((m) => m.classList.toggle('on', m.dataset.type === S.type)); renderResSummary(); updateCartBar(); openCart(); }, 230);
    }
  });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-sug]'); if (!b) return; s.close(); setTimeout(() => openProduct(Number(b.dataset.sug)), 230); });
  $('#cNotes', el).oninput = (e) => (S.notes = e.target.value);
  $('#goPay', el).onclick = () => {
    if (!S.me) { s.close(); return askIdentity(); }
    if (!S.type) return toast('Elegí si comés en el local, retirás o delivery');
    if (S.type === 'reserva' && !validReservation()) return toast('Elegí día y hora de la reserva');
    if (isClosed(S.type)) return toast(`Ahora estamos cerrados${S.data.open.next ? `. Abrimos ${S.data.open.next}` : ''}. Podés reservar mesa.`);
    if (S.type === 'delivery' && S.address.trim().length < 5) { toast('Escribí la dirección de entrega'); $('#cAddr', el)?.focus(); return; }
    s.close();
    setTimeout(openPay, 230);
  };
  paintExtra();
}

/* ---------- Pago (simulado) ---------- */

function openPay() {
  const t = totals();
  const alias = S.data.ordering.transferAlias || 'RESTAURANTE.PAGOS';
  const s = openSheet(`
    <div class="sheet-body pay">
      <button class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button>
      <h2>Pagar</h2>
      <p class="pay-total">${money(t.total)}</p>
      <div class="methods">
        ${[
          ['mercadopago', 'wallet', 'Mercado Pago', 'Dinero en cuenta, tarjetas guardadas o cuotas'],
          ['tarjeta', 'card', 'Tarjeta de crédito o débito', 'Visa, Mastercard, American Express'],
          ['transferencia', 'bank', 'Transferencia o billetera', 'Desde cualquier banco o app'],
        ].map(([id, ic, name, sub]) => `
          <label class="method ${S.pay === id ? 'on' : ''}">
            <input type="radio" name="pm" value="${id}" ${S.pay === id ? 'checked' : ''}>
            <span class="m-ic">${icon(ic, 22)}</span>
            <span class="m-txt"><b>${name}</b><small>${sub}</small></span>
            <span class="opt-mark"></span>
          </label>`).join('')}
      </div>
      ${tipsHtml()}
      <div id="payExtra"></div>
      <button class="btn primary block lg" id="doPay">Pagar ${money(t.total)}</button>
      <p class="demo-note">Modo demostración: no se realiza ningún cobro real.</p>
    </div>`);
  const el = s.el;
  const paint = () => {
    $$('.method', el).forEach((m) => m.classList.toggle('on', m.querySelector('input').value === S.pay));
    const ex = $('#payExtra', el);
    if (S.pay === 'tarjeta') {
      ex.innerHTML = `<div class="card-form">
        <label class="field"><span>Número de tarjeta</span><input value="4509 9535 6623 3704" readonly></label>
        <div class="row gap"><label class="field grow"><span>Vencimiento</span><input value="11/30" readonly></label><label class="field grow"><span>Código</span><input value="123" readonly></label></div>
        <label class="field"><span>Titular</span><input value="${esc((S.me?.name || '').toUpperCase())}" readonly></label>
        <small class="muted">Tarjeta de prueba cargada para la demo.</small></div>`;
    } else if (S.pay === 'transferencia') {
      ex.innerHTML = `<div class="alias"><small class="muted">Alias</small><b>${esc(alias)}</b><button class="btn ghost sm" id="cpAlias">${icon('copy', 16)} Copiar</button></div>`;
      $('#cpAlias', ex).onclick = () => { navigator.clipboard?.writeText(alias); toast('Alias copiado'); };
    } else ex.innerHTML = '';
    const t2 = totals();
    $('.pay-total', el).textContent = money(t2.total);
    $('#doPay', el).textContent = S.pay === 'transferencia' ? 'Ya transferí' : `Pagar ${money(t2.total)}`;
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-tip]'); if (!b) return; S.tip = Number(b.dataset.tip); $$('[data-tip]', el).forEach((x) => x.classList.toggle('on', x === b)); paint(); });
  el.addEventListener('change', (e) => { if (e.target.name === 'pm') { S.pay = e.target.value; paint(); } });
  $('#doPay', el).onclick = async () => {
    const btn = $('#doPay', el);
    btn.disabled = true;
    const overlay = document.createElement('div');
    overlay.className = 'paying';
    overlay.innerHTML = `<div><span class="spinner lg"></span><p>${S.pay === 'transferencia' ? 'Verificando la transferencia' : 'Procesando el pago'}</p></div>`;
    el.appendChild(overlay);
    try {
      const body = {
        token: S.me.token, type: S.type, table: S.table, address: S.address, notes: S.notes, paymentMethod: S.pay, tip: S.tip || 0, via: viaCode(),
        reservation: S.type === 'reserva' ? S.reservation : undefined,
        items: S.cart.map((it) => ({ productId: it.productId, qty: it.qty, options: it.options, note: it.note })),
      };
      const [res] = await Promise.all([api('/api/public/order', { method: 'POST', body }), new Promise((r) => setTimeout(r, 1500))]);
      S.cart = [];
      saveCart();
      S.notes = '';
      S.tip = 0;
      if (S.type === 'reserva') { store.del('mx_res'); S.reservation = null; }
      s.close();
      store.set('mx_lastOrder', res.id);
      store.del('mx_via');
      go('/pedido/' + res.id);
      refreshMe();
    } catch (ex) {
      overlay.remove();
      btn.disabled = false;
      toast(ex.message, 'err');
    }
  };
  paint();
}

/* ---------- Seguimiento del pedido ---------- */

let trackTimer = null;
function stopTracking() { clearTimeout(trackTimer); trackTimer = null; }

const STEPS = {
  mesa: [['nuevo', 'Pagado'], ['preparando', 'En cocina'], ['listo', 'Listo'], ['entregado', 'En tu mesa']],
  retiro: [['nuevo', 'Pagado'], ['preparando', 'En preparación'], ['listo', 'Listo para retirar'], ['entregado', 'Retirado']],
  delivery: [['nuevo', 'Pagado'], ['preparando', 'En preparación'], ['listo', 'En camino'], ['entregado', 'Entregado']],
  reserva: [['programado', 'Pagado'], ['nuevo', 'Llegaste'], ['preparando', 'En cocina'], ['entregado', 'Servido']],
};
const ORDER = ['programado', 'nuevo', 'preparando', 'listo', 'entregado'];

async function renderTracking(id, again = false) {
  if (!S.me) { app.innerHTML = '<div class="boot"><span class="spinner"></span></div>'; return; }
  let o;
  try {
    o = await api(`/api/public/order/${id}?token=${encodeURIComponent(S.me.token)}`);
  } catch (e) {
    if (!again) app.innerHTML = `<div class="empty-state"><p>${esc(e.message)}</p><button class="btn" id="bk">Volver a la carta</button></div>`;
    if ($('#bk')) $('#bk').onclick = backToMenu;
    return;
  }
  if (!path().startsWith('/pedido/' + id)) return;
  const steps = STEPS[o.type];
  const idx = steps.map((s) => s[0]);
  let cur = ORDER.indexOf(o.status);
  const reached = (k) => ORDER.indexOf(k) <= cur || (o.type === 'reserva' && k === 'nuevo' && cur >= 1);
  const r = o.reservation;
  const head = {
    mesa: { t: o.status === 'entregado' ? 'Buen provecho' : 'Pedido confirmado', s: `Mesa ${o.table_number}. Está pago, el mozo te lo lleva.` },
    retiro: { t: o.status === 'listo' ? 'Tu pedido está listo' : 'Pedido confirmado', s: o.status === 'listo' ? 'Pasá a retirarlo por el mostrador.' : `Está pago. Lo tenemos listo en unos ${S.data.ordering.prepMinutes} minutos.` },
    delivery: { t: o.status === 'listo' ? 'Tu pedido va en camino' : 'Pedido confirmado', s: `Está pago. Lo llevamos a ${o.address}.` },
    reserva: { t: 'Reserva confirmada', s: r ? `${fmtDay(r.date, { weekday: 'long', day: 'numeric', month: 'long' })} a las ${r.time} · ${r.people} ${r.people === 1 ? 'persona' : 'personas'}. Está todo pago: llegás y comés.` : 'Está todo pago.' },
  }[o.type];
  if (o.status === 'cancelado') { head.t = 'Pedido cancelado'; head.s = 'Si tenés dudas, hablá con el personal.'; }
  app.innerHTML = `
    <div class="track">
      <header class="track-head">
        <button class="icon-btn" id="bk" aria-label="Volver">${icon('back')}</button>
        <span>Pedido ${o.id}</span><span></span>
      </header>
      <div class="ok-badge ${o.status === 'cancelado' ? 'bad' : ''}">${icon(o.status === 'cancelado' ? 'x' : 'check', 30)}</div>
      <h1>${esc(head.t)}</h1>
      <p class="muted center">${esc(head.s)}</p>
      ${o.status !== 'cancelado' ? `
      <ol class="steps">
        ${steps.map(([k, label], i) => `<li class="${reached(k) ? 'done' : ''} ${idx[i] === o.status || (o.type === 'reserva' && o.status === 'listo' && k === 'preparando') ? 'now' : ''}"><i></i><span>${esc(label)}</span></li>`).join('')}
      </ol>` : ''}
      <section class="receipt">
        ${o.items.map((it) => `<div class="r-line"><span>${it.qty} × ${esc(it.name)}${it.options.length ? `<small>${esc(it.options.map((x) => x.name).join(' · '))}</small>` : ''}${it.note ? `<small>"${esc(it.note)}"</small>` : ''}</span><span>${money(it.total)}</span></div>`).join('')}
        ${o.discount ? `<div class="r-line disc"><span>Descuento por visitas</span><span>- ${money(o.discount)}</span></div>` : ''}
        ${o.delivery_fee ? `<div class="r-line"><span>Envío</span><span>${money(o.delivery_fee)}</span></div>` : ''}
        <div class="r-line tot"><span>Total pagado</span><span>${money(o.total)}</span></div>
        <p class="muted small">${{ mercadopago: 'Mercado Pago', tarjeta: 'Tarjeta', transferencia: 'Transferencia' }[o.payment_method] || ''} · ${esc(fmtTime(o.created_at, tz()))}</p>
      </section>
      <div class="stack">
        ${o.type === 'mesa' ? `<button class="btn call-btn block" id="tCall">${icon('hand', 18)} Llamar al mozo</button>` : ''}
        <button class="btn ghost block" id="bk2">${o.type === 'mesa' ? 'Pedir algo más' : 'Volver a la carta'}</button>
      </div>
    </div>`;
  $('#bk').onclick = backToMenu;
  $('#bk2').onclick = backToMenu;
  if ($('#tCall')) $('#tCall').onclick = () => { S.table = o.table_number; openCall(); };
  if (!['entregado', 'cancelado'].includes(o.status)) trackTimer = setTimeout(() => renderTracking(id, true), 5000);
}

function backToMenu() {
  const t = sessionStorage.getItem('mx_table');
  go(t ? '/mesa/' + t : '/');
}

function showDone({ title, text, sub }) {
  const s = openSheet(`
    <div class="sheet-body center">
      <div class="ok-badge">${icon('check', 30)}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(text)}</p>
      ${sub ? `<p class="muted">${esc(sub)}</p>` : ''}
      <button class="btn primary block lg" data-close>Listo</button>
    </div>`);
  return s;
}

/* ---------- Calificación (link del WhatsApp) ---------- */

async function renderOpinion(code) {
  app.innerHTML = '<div class="boot"><span class="spinner"></span></div>';
  let d;
  try { d = await api('/api/public/op/' + code); } catch (e) {
    app.innerHTML = `<div class="empty-state"><p>${esc(e.message)}</p><button class="btn" id="bk">Ir a la carta</button></div>`;
    $('#bk').onclick = () => go('/');
    return;
  }
  let stars = d.stars;
  if (stars && stars <= 3) d.sent = true;
  const paint = () => {
    app.innerHTML = `
      <div class="opinion">
        <p class="op-brand">${esc(d.restaurant)}</p>
        <h1>${d.name ? `Hola, ${esc(d.name)}. ¿Cómo estuvo todo?` : '¿Cómo estuvo todo?'}</h1>
        <p class="muted">Tocá las estrellas para calificar.</p>
        <div class="stars ${d.stars ? 'done' : ''}" id="stars">${[1, 2, 3, 4, 5].map((n) => `<button data-s="${n}" class="${n <= stars ? 'on' : ''}" aria-label="${n}">${icon('star', 36)}</button>`).join('')}</div>
        <div id="opNext"></div>
        <p class="made-by">Desarrollado por Neskair</p>
      </div>`;
    const next = $('#opNext');
    if (stars >= 4 && d.google) {
      next.innerHTML = '<h2>¡Gracias!</h2><p class="muted">Nos ayudás muchísimo dejando tu reseña en Google.</p><button class="btn primary block lg" id="goGoogle">Dejar reseña en Google</button><button class="btn ghost block" id="toMenu">Ir a la carta</button>';
      $('#goGoogle').onclick = async () => {
        try { await api(`/api/public/op/${code}/google`, { method: 'POST' }); } catch { /* sigue */ }
        location.href = d.google;
      };
    } else if (stars && stars <= 3 && d.sent) {
      next.innerHTML = '<h2>¡Gracias!</h2><p class="muted">Gracias por contarnos. El dueño ya lo está leyendo.</p><button class="btn ghost block" id="toMenu">Ir a la carta</button>';
    } else if (stars && stars <= 3) {
      next.innerHTML = '<label class="field"><span>Contanos qué pasó</span><textarea id="opText" rows="4"></textarea></label><p class="muted small">Lo lee el dueño y nos sirve para mejorar.</p><button class="btn primary block lg" id="opSend">Enviar</button>';
      $('#opSend').onclick = async (e) => {
        e.target.disabled = true;
        try {
          await api('/api/public/op/' + code, { method: 'POST', body: { stars, comment: $('#opText').value } });
          d.sent = true;
          d.stars = stars;
          paint();
        } catch (ex) { toast(ex.message, 'err'); e.target.disabled = false; }
      };
    }
    if ($('#toMenu')) $('#toMenu').onclick = () => go('/');
    $('#stars').onclick = async (e) => {
      const b = e.target.closest('[data-s]');
      if (!b || d.stars) return;
      stars = Number(b.dataset.s);
      if (stars >= 4) {
        try {
          const r = await api('/api/public/op/' + code, { method: 'POST', body: { stars } });
          d.google = r.google;
          d.stars = stars;
        } catch (ex) { toast(ex.message, 'err'); return; }
      }
      paint();
    };
  };
  paint();
}

/* ---------- Reserva (link del WhatsApp) ---------- */

async function renderReservationLink(code) {
  app.innerHTML = '<div class="boot"><span class="spinner"></span></div>';
  let r;
  try { r = await api('/api/public/res/' + code); } catch (e) {
    app.innerHTML = `<div class="empty-state"><p>${esc(e.message)}</p><button class="btn" id="bk">Ir a la carta</button></div>`;
    $('#bk').onclick = () => go('/');
    return;
  }
  const when = `${fmtDay(r.date, { weekday: 'long', day: 'numeric', month: 'long' })} · ${r.time} · ${r.people} ${r.people === 1 ? 'persona' : 'personas'}`;
  const paint = () => {
    const active = r.status === 'confirmada';
    app.innerHTML = `
      <div class="opinion">
        <p class="op-brand">${esc(r.restaurant)}</p>
        <div class="ok-badge ${active ? '' : 'bad'}">${icon(active ? 'calendar' : 'x', 30)}</div>
        <h1>${r.status === 'cancelada' ? 'Reserva cancelada' : 'Tu reserva'}</h1>
        <p class="res-when">${esc(when)}</p>
        ${active ? '<button class="btn danger block lg" id="resCancel">No puedo ir, liberar la mesa</button>' : `<p class="muted">${r.status === 'cancelada' ? 'Listo, liberamos la mesa. ¡Te esperamos otro día!' : 'Esta reserva ya no está activa.'}</p>`}
        <button class="btn ghost block" id="toMenu">Ir a la carta</button>
        <p class="made-by">Desarrollado por Neskair</p>
      </div>`;
    $('#toMenu').onclick = () => go('/');
    if ($('#resCancel')) $('#resCancel').onclick = async (e) => {
      e.target.disabled = true;
      try {
        r.status = (await api(`/api/public/res/${code}/cancel`, { method: 'POST' })).status;
        paint();
      } catch (ex) { toast(ex.message, 'err'); e.target.disabled = false; }
    };
  };
  paint();
}

/* ---------- Llamar al mozo ---------- */

let callTimer = null;
function openCall() {
  const reasons = ['Que venga el mozo', 'Cubiertos o servilletas', 'Algo para tomar', 'Ayuda con el pedido', 'Pedir la cuenta'];
  const s = openSheet(`
    <div class="sheet-body">
      <button class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button>
      <h2>Llamar al mozo</h2>
      <p class="muted">Mesa ${S.table}. ¿Qué necesitás?</p>
      <div class="reasons">${reasons.map((r, i) => `<button class="${i === 0 ? 'on' : ''}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>
      <button class="btn primary block lg" id="sendCall">Avisar al mozo</button>
    </div>`, { onClose: () => clearTimeout(callTimer) });
  const el = s.el;
  let reason = reasons[0];
  $('.reasons', el).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    reason = b.dataset.r;
    $$('.reasons button', el).forEach((x) => x.classList.toggle('on', x === b));
  };
  $('#sendCall', el).onclick = async (e) => {
    e.target.disabled = true;
    try {
      const r = await api('/api/public/call', { method: 'POST', body: { table: S.table, reason, token: S.me?.token } });
      const body = $('.sheet-body', el) || el;
      body.innerHTML = `
        <div class="center call-wait">
          <div class="pulse">${icon('bell', 28)}</div>
          <h2>Avisamos al mozo</h2>
          <p class="muted" id="callState">Ya le llegó el aviso. En un momento se acerca.</p>
          <button class="btn ghost block" data-close>Cerrar</button>
        </div>`;
      const poll = async () => {
        try {
          const c = await api('/api/public/call/' + r.id);
          if (c.status === 'atendido') {
            const st = $('#callState', el);
            if (st) { st.textContent = 'El mozo está en camino.'; st.classList.add('ok'); }
            $('.pulse', el)?.classList.add('done');
            return;
          }
        } catch { /* reintenta */ }
        callTimer = setTimeout(poll, 4000);
      };
      callTimer = setTimeout(poll, 3000);
    } catch (ex) {
      toast(ex.message, 'err');
      e.target.disabled = false;
    }
  };
}

/* ---------- Perfil ---------- */

async function openProfile() {
  if (!S.me) return askIdentity();
  const s = openSheet(`<div class="sheet-body"><button class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button><div class="center"><span class="spinner"></span></div></div>`);
  let me;
  try { me = await api('/api/public/me?token=' + encodeURIComponent(S.me.token)); } catch (e) { s.el.querySelector('.sheet-body').innerHTML = `<p>${esc(e.message)}</p>`; return; }
  S.me = { ...S.me, ...me };
  const L = S.data.loyalty;
  const per = Math.max(1, L.visits);
  const done = me.visits % per;
  const ST = { programado: 'Reservado', nuevo: 'Recibido', preparando: 'En preparación', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado' };
  s.el.querySelector('.sheet-body').innerHTML = `
    <button class="sheet-x" data-close aria-label="Cerrar">${icon('x')}</button>
    <h2>Hola, ${esc(me.name.split(' ')[0])}</h2>
    <p class="muted">+${esc(me.phone)}</p>
    ${L.enabled ? `
    <div class="loyal-card">
      <div><small>Visitas</small><b>${me.visits}</b></div>
      <div class="dots lg">${Array.from({ length: per }, (_, i) => `<i class="${i < done || me.rewardAvailable ? 'on' : ''}"></i>`).join('')}</div>
      <p>${me.rewardAvailable ? `Tu próxima compra tiene ${L.discount}% de descuento.` : `Te ${per - done === 1 ? 'falta 1 visita' : `faltan ${per - done} visitas`} para tu ${L.discount}% de descuento.`}</p>
    </div>` : ''}
    ${me.reservations.length ? `<p class="label">Tus reservas</p>${me.reservations.map((r) => `<div class="mini-row">${icon('calendar', 16)}<span>${esc(fmtDay(r.date))} · ${esc(r.time)} · ${r.people} pers.</span>${r.order_id ? `<a href="/pedido/${r.order_id}" data-link>Ver pedido</a>` : ''}</div>`).join('')}` : ''}
    ${me.orders.length ? `<p class="label">Últimos pedidos</p>${me.orders.map((o) => `<a class="mini-row" href="/pedido/${o.id}" data-link><span>Pedido ${o.id} · ${esc(TYPE_LABEL[o.type])}</span><span class="muted">${esc(ST[o.status] || o.status)}</span><b>${money(o.total)}</b></a>`).join('')}` : ''}
    <div class="stack">
      <button class="btn ghost block" id="pfEdit">Cambiar mis datos</button>
      <button class="btn link block" id="pfOut">No soy ${esc(me.name.split(' ')[0])}</button>
    </div>`;
  s.el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-link]');
    if (a) { e.preventDefault(); s.close(); go(a.getAttribute('href')); }
  });
  $('#pfEdit', s.el).onclick = () => { s.close(); setTimeout(() => askIdentity(true), 230); };
  $('#pfOut', s.el).onclick = () => {
    store.del('mx_me');
    S.me = null;
    s.close();
    renderLoyalty();
    updateGreeting();
    setTimeout(() => askIdentity(), 230);
  };
}

boot();
