import { SEED_CATEGORIES, SEED_PRODUCTS, SEED_SETTINGS, SEED_TABLES, SAMPLE_PREFIX } from './seed.js';

/* ---------- Base de datos ---------- */

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT '', price INTEGER NOT NULL DEFAULT 0, image TEXT DEFAULT '', active INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, options TEXT DEFAULT '[]', tag TEXT DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS images (id INTEGER PRIMARY KEY AUTOINCREMENT, mime TEXT NOT NULL, data TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS mesas (number INTEGER PRIMARY KEY, label TEXT DEFAULT '', active INTEGER DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL UNIQUE, token TEXT NOT NULL, marketing INTEGER DEFAULT 1, visits INTEGER DEFAULT 0, total_spent INTEGER DEFAULT 0, last_visit_date TEXT, reward_available INTEGER DEFAULT 0, rewards_used INTEGER DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, type TEXT NOT NULL, table_number INTEGER, reservation_id INTEGER, address TEXT DEFAULT '', items TEXT NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER DEFAULT 0, delivery_fee INTEGER DEFAULT 0, total INTEGER NOT NULL, payment_method TEXT, payment_status TEXT, status TEXT NOT NULL, notes TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reservations (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, date TEXT NOT NULL, time TEXT NOT NULL, people INTEGER NOT NULL, notes TEXT DEFAULT '', status TEXT NOT NULL, table_number INTEGER, order_id INTEGER, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS calls (id INTEGER PRIMARY KEY AUTOINCREMENT, table_number INTEGER NOT NULL, reason TEXT DEFAULT '', customer_id INTEGER, status TEXT NOT NULL, created_at TEXT NOT NULL, attended_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, phone TEXT NOT NULL, kind TEXT NOT NULL, body TEXT DEFAULT '', send_at TEXT NOT NULL, status TEXT NOT NULL, error TEXT DEFAULT '', sent_at TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, role TEXT NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_due ON messages(status, send_at)`,
  `CREATE INDEX IF NOT EXISTS idx_res_date ON reservations(date)`,
];

let ready = null;
function ensureDb(env) {
  if (!ready) ready = init(env).catch((e) => { ready = null; throw e; });
  return ready;
}

// Columnas agregadas después de la primera versión. Cada una se intenta una sola vez.
const MIGRATIONS = [
  `ALTER TABLE products ADD COLUMN sold_out INTEGER DEFAULT 0`,
  `ALTER TABLE products ADD COLUMN hint TEXT DEFAULT ''`,
  `ALTER TABLE products ADD COLUMN name_en TEXT DEFAULT ''`,
  `ALTER TABLE products ADD COLUMN desc_en TEXT DEFAULT ''`,
  `ALTER TABLE customers ADD COLUMN birthday TEXT DEFAULT ''`,
  `ALTER TABLE customers ADD COLUMN sample INTEGER DEFAULT 0`,
  `ALTER TABLE orders ADD COLUMN via_message INTEGER`,
  `ALTER TABLE orders ADD COLUMN via_kind TEXT DEFAULT ''`,
  `ALTER TABLE messages ADD COLUMN code TEXT`,
  `ALTER TABLE messages ADD COLUMN opened_at TEXT`,
  `ALTER TABLE messages ADD COLUMN to_name TEXT DEFAULT ''`,
  `ALTER TABLE messages ADD COLUMN ref_id INTEGER`,
  `ALTER TABLE messages ADD COLUMN demo INTEGER DEFAULT 0`,
  `ALTER TABLE reservations ADD COLUMN code TEXT`,
  `CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, message_id INTEGER, stars INTEGER NOT NULL, comment TEXT DEFAULT '', google_at TEXT, demo INTEGER DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_code ON messages(code)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_via ON orders(via_message)`,
  `ALTER TABLE orders ADD COLUMN tip INTEGER DEFAULT 0`,
];
const SCHEMA_VERSION = '3';

async function migrate(env) {
  const v = await env.DB.prepare(`SELECT value FROM settings WHERE key='schema_v'`).first();
  if (v?.value === SCHEMA_VERSION) return;
  for (const sql of MIGRATIONS) {
    try { await env.DB.prepare(sql).run(); } catch { /* ya existe */ }
  }
  await syncSeedProducts(env);
  // El pedido de reseña ahora pasa por la calificación con estrellas.
  const a = await env.DB.prepare(`SELECT value FROM settings WHERE key='automations'`).first();
  if (a) {
    const cur = JSON.parse(a.value);
    if (cur.review && /link_resena/.test(cur.review.text || '')) cur.review.text = SEED_SETTINGS.automations.review.text;
    for (const k of ['confirm', 'ready', 'reminder', 'birthday']) if (!cur[k]) cur[k] = SEED_SETTINGS.automations[k];
    await setSetting(env, 'automations', cur);
  }
  // PIN del equipo de la demo: 0000.
  const pins = await env.DB.prepare(`SELECT value FROM settings WHERE key='pins'`).first();
  if (pins) { const p = JSON.parse(pins.value); if (String(p.mozo) === '1111') { p.mozo = '0000'; await setSetting(env, 'pins', p); } }
  await setSetting(env, 'schema_v', SCHEMA_VERSION);
}

// "Suele pedirse con…": los platos que más aparecen juntos en los últimos pedidos.
async function pairsOf(env, prods) {
  const ok = new Set(prods.map((p) => p.id));
  const rows = (await env.DB.prepare(`SELECT items FROM orders WHERE status != 'cancelado' ORDER BY id DESC LIMIT 400`).all()).results;
  const n = {};
  for (const r of rows) {
    let ids;
    try { ids = [...new Set(JSON.parse(r.items).map((i) => i.productId))].filter((id) => ok.has(id)); } catch { continue; }
    for (const a of ids) for (const b of ids) if (a !== b) { n[a] = n[a] || {}; n[a][b] = (n[a][b] || 0) + 1; }
  }
  return Object.fromEntries(Object.entries(n).map(([a, m]) => [a, Object.entries(m).filter(([, c]) => c >= 2).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([b]) => Number(b))]));
}

// Completa traducciones, ejemplos de aclaración y fotos; suma los platos nuevos de la carta de ejemplo.
async function syncSeedProducts(env) {
  const cats = (await env.DB.prepare(`SELECT id, name FROM categories`).all()).results;
  const catId = Object.fromEntries(cats.map((c) => [c.name, c.id]));
  const existing = (await env.DB.prepare(`SELECT id, name, image FROM products`).all()).results;
  const byName = new Map(existing.map((p) => [p.name, p]));
  const stmts = [];
  SEED_PRODUCTS.forEach(([cat, name, desc, price, img, opts, tag, extra = {}], i) => {
    const p = byName.get(name);
    if (p) {
      stmts.push(env.DB.prepare(`UPDATE products SET hint=?, name_en=?, desc_en=?, image=CASE WHEN image='' THEN ? ELSE image END WHERE id=?`)
        .bind(extra.hint || '', extra.en || '', extra.descEn || '', img, p.id));
    } else if (catId[cat]) {
      stmts.push(env.DB.prepare(`INSERT INTO products (category_id, name, description, price, image, options, sort, tag, hint, name_en, desc_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(catId[cat], name, desc, price, img, JSON.stringify(opts), i, tag || '', extra.hint || '', extra.en || '', extra.descEn || ''));
    }
  });
  if (stmts.length) await env.DB.batch(stmts);
}

async function init(env) {
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  const seeded = await env.DB.prepare(`SELECT value FROM settings WHERE key='seeded'`).first();
  if (seeded) return migrate(env);
  const stmts = [];
  for (const [k, v] of Object.entries(SEED_SETTINGS)) stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`).bind(k, JSON.stringify(v)));
  SEED_CATEGORIES.forEach((c, i) => stmts.push(env.DB.prepare(`INSERT INTO categories (name, sort) VALUES (?, ?)`).bind(c, i)));
  await env.DB.batch(stmts);
  const cats = (await env.DB.prepare(`SELECT id, name FROM categories`).all()).results;
  const byName = Object.fromEntries(cats.map((c) => [c.name, c.id]));
  const ps = SEED_PRODUCTS.map(([cat, name, desc, price, img, opts, tag], i) =>
    env.DB.prepare(`INSERT INTO products (category_id, name, description, price, image, options, sort, tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(byName[cat], name, desc, price, img, JSON.stringify(opts), i, tag || ''));
  for (let n = 1; n <= SEED_TABLES; n++) ps.push(env.DB.prepare(`INSERT OR IGNORE INTO mesas (number) VALUES (?)`).bind(n));
  ps.push(env.DB.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded', '1')`));
  await env.DB.batch(ps);
  await migrate(env);
}

/* ---------- Utilidades ---------- */

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const fail = (msg, status = 400) => json({ error: msg }, status);
const nowIso = () => new Date().toISOString();
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
const addMinutes = (min) => new Date(Date.now() + min * 60000).toISOString();

async function getSettings(env, keys) {
  const rows = (await env.DB.prepare(`SELECT key, value FROM settings`).all()).results;
  const s = {};
  for (const r of rows) { try { s[r.key] = JSON.parse(r.value); } catch { s[r.key] = r.value; } }
  for (const [k, v] of Object.entries(SEED_SETTINGS)) {
    if (s[k] === undefined) s[k] = v;
    else if (typeof v === 'object' && !Array.isArray(v)) s[k] = { ...v, ...s[k] };
  }
  if (s.origin) s.origin = `${s.origin}/${s.restaurant?.slug || 'dontito'}`;
  if (keys) return Object.fromEntries(keys.map((k) => [k, s[k]]));
  return s;
}
const setSetting = (env, key, value) => env.DB.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)`).bind(key, JSON.stringify(value)).run();

function localDate(tz, d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function localMinutes(tz, d = new Date()) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t) => Number(p.find((x) => x.type === t).value);
  return get('hour') * 60 + get('minute');
}
const weekday = (dateStr) => new Date(dateStr + 'T12:00:00Z').getUTCDay();

// Turnos en minutos desde las 00:00. Si cierra después de medianoche, el fin pasa de 1440.
function ranges(ordering) {
  const out = [];
  for (const range of [ordering.lunch, ordering.dinner]) {
    const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(String(range || '').trim());
    if (!m) continue;
    const start = +m[1] * 60 + +m[2];
    let end = +m[3] * 60 + +m[4];
    if (end <= start) end += 1440;
    out.push([start, end]);
  }
  return out;
}
const closedDays = (ordering) => (Array.isArray(ordering.closedDays) ? ordering.closedDays.map(Number) : []);
const hhmm = (t) => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
const addDays = (dateStr, n) => new Date(new Date(dateStr + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

function openState(ordering, tz) {
  const today = localDate(tz);
  const now = localMinutes(tz);
  const closed = closedDays(ordering);
  const rs = ranges(ordering);
  // Turno de hoy, o turno de ayer que sigue después de medianoche.
  const todayOpen = !closed.includes(weekday(today)) && rs.some(([a, b]) => now >= a && now < b);
  const yesterday = addDays(today, -1);
  const lateOpen = !closed.includes(weekday(yesterday)) && rs.some(([a, b]) => b > 1440 && now + 1440 < b);
  if (todayOpen || lateOpen) return { now: true };
  const names = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  for (let i = 0; i < 8; i++) {
    const d = addDays(today, i);
    if (closed.includes(weekday(d))) continue;
    const starts = rs.map(([a]) => a).filter((a) => i > 0 || a > now).sort((x, y) => x - y);
    if (starts.length) return { now: false, next: `${i === 0 ? 'hoy' : i === 1 ? 'mañana' : 'el ' + names[weekday(d)]} a las ${hhmm(starts[0])}` };
  }
  return { now: false, next: '' };
}

function slotsFor(ordering, date, tz) {
  if (closedDays(ordering).includes(weekday(date))) return [];
  const out = [];
  for (const [start, end] of ranges(ordering)) {
    for (let t = start; t <= end; t += 30) out.push(t);
  }
  const today = localDate(tz);
  const cut = date === today ? localMinutes(tz) + 30 : -1;
  return out.filter((t) => t > cut).map((t) => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
}

function normPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  return d.length >= 10 && d.length <= 15 ? d : null;
}

async function readBody(req) {
  try { return await req.json(); } catch { return {}; }
}

/* ---------- WhatsApp (Evolution API) ---------- */

// Modo Chatwoot: igual que el flujo de n8n, publica el mensaje en una conversación fija.
function chatwootBase(wa) {
  try { return new URL(wa.chatwootUrl).origin; } catch { return ''; }
}
function chatwootReady(wa) {
  return wa.mode === 'chatwoot' && chatwootBase(wa) && wa.cwAccount && wa.cwConversation && wa.cwToken;
}
function chatwootConv(wa) {
  return `${chatwootBase(wa)}/api/v1/accounts/${encodeURIComponent(wa.cwAccount)}/conversations/${encodeURIComponent(wa.cwConversation)}`;
}

async function sendWhatsApp(wa, phone, text) {
  // Última barrera: los números de muestra nunca reciben WhatsApp.
  if (String(phone || '').startsWith(SAMPLE_PREFIX)) throw new Error('Cliente de muestra: nunca recibe mensajes');
  if (wa.mode === 'chatwoot') {
    if (!chatwootReady(wa)) throw new Error('Chatwoot sin configurar');
    const r = await fetch(`${chatwootConv(wa)}/messages`, {
      method: 'POST', headers: { 'content-type': 'application/json', api_access_token: wa.cwToken }, body: JSON.stringify({ content: text, message_type: 'outgoing' }),
    });
    if (!r.ok) {
      const t = await r.text().catch(() => '');
      throw new Error(`Chatwoot respondió ${r.status} ${t.slice(0, 180)}`);
    }
    return true;
  }
  if (!wa.url || !wa.instance || !wa.apikey) throw new Error('WhatsApp sin configurar');
  const base = wa.url.replace(/\/+$/, '');
  const body = wa.version === 'v1'
    ? { number: phone, options: { delay: 1200, presence: 'composing' }, textMessage: { text } }
    : { number: phone, text, delay: 1200 };
  const r = await fetch(`${base}/message/sendText/${encodeURIComponent(wa.instance)}`, {
    method: 'POST', headers: { 'content-type': 'application/json', apikey: wa.apikey }, body: JSON.stringify(body),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`Evolution respondió ${r.status} ${t.slice(0, 180)}`);
  }
  return true;
}

async function whatsappState(wa) {
  if (wa.mode === 'chatwoot') {
    if (!chatwootReady(wa)) return { ok: false, state: 'sin configurar' };
    try {
      const r = await fetch(chatwootConv(wa), { headers: { api_access_token: wa.cwToken } });
      return { ok: r.ok, state: r.ok ? `Chatwoot, conversación ${wa.cwConversation}` : `error ${r.status}` };
    } catch { return { ok: false, state: 'sin conexión' }; }
  }
  if (!wa.url || !wa.instance || !wa.apikey) return { ok: false, state: 'sin configurar' };
  try {
    const r = await fetch(`${wa.url.replace(/\/+$/, '')}/instance/connectionState/${encodeURIComponent(wa.instance)}`, { headers: { apikey: wa.apikey } });
    const d = await r.json().catch(() => ({}));
    const state = d?.instance?.state || d?.state || (r.ok ? 'desconocido' : `error ${r.status}`);
    return { ok: state === 'open', state };
  } catch (e) {
    return { ok: false, state: 'sin conexión' };
  }
}

function renderTemplate(text, vars) {
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m)).replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
}

const isSample = (phone) => String(phone || '').startsWith(SAMPLE_PREFIX);
const newCode = () => randomToken().slice(0, 12);
const moneyAr = (n) => '$' + Math.round(Number(n) || 0).toLocaleString('es-AR');
const firstName = (n) => String(n || '').trim().split(' ')[0];
const panelUrl = (s, view = 'resumen') => `${s.origin || ''}/panel#${view}`;
const peopleTxt = (n) => `${n} ${Number(n) === 1 ? 'persona' : 'personas'}`;

function dayTxt(dateStr) {
  const d = new Date(dateStr + 'T12:00:00Z');
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(d);
}

async function messageVars(env, s, customer, msg = {}) {
  const tz = s.restaurant.timezone;
  const promos = s.promos || {};
  const today = promos[weekday(localDate(tz))] || promos.fallback || '';
  const L = s.loyalty;
  const per = Math.max(1, Number(L.visits) || 5);
  const visits = Number(customer.visits) || 0;
  const done = visits % per;
  const faltan = per - done;
  let progreso = '';
  if (L.enabled) {
    progreso = customer.reward_available
      ? `Tu próxima visita tiene ${L.discount}% de descuento.`
      : `Te ${faltan === 1 ? 'falta 1 visita' : `faltan ${faltan} visitas`} para tu ${L.discount}% de descuento.`;
  }
  const origin = s.origin || '';
  const carta = msg.code ? `${origin}/?m=${msg.code}` : origin;
  return {
    nombre: firstName(customer.name),
    restaurante: s.restaurant.name,
    link_resena: s.restaurant.reviewUrl,
    link_opinion: msg.code ? `${origin}/opinar/${msg.code}` : origin,
    link: carta,
    carta,
    promo: today,
    visitas: visits,
    faltan,
    descuento: L.discount,
    progreso,
  };
}

// Mensaje al cliente. El texto se arma al enviarse si body queda vacío.
// Los mensajes con más de una hora de demora no salen de noche (22 a 10 h, hora de Argentina): pasan a las 10.
function notAtNight(sendAt) {
  const t = Date.parse(sendAt);
  if (!(t - Date.now() > 3600000)) return sendAt;
  const local = new Date(t - 3 * 3600000);
  const h = local.getUTCHours();
  if (h >= 10 && h < 22) return sendAt;
  if (h >= 22) local.setUTCDate(local.getUTCDate() + 1);
  local.setUTCHours(10, 0, 0, 0);
  return new Date(local.getTime() + 3 * 3600000).toISOString();
}

async function scheduleMessage(env, customer, kind, sendAt, body = '', extra = {}) {
  sendAt = notAtNight(sendAt);
  const code = extra.code || newCode();
  const r = await env.DB.prepare(`INSERT INTO messages (customer_id, phone, kind, body, send_at, status, created_at, code, to_name, ref_id, demo) VALUES (?, ?, ?, ?, ?, 'programado', ?, ?, ?, ?, ?)`)
    .bind(customer?.id || null, customer?.phone || extra.phone, kind, body, sendAt, nowIso(), code, extra.toName || customer?.name || '', extra.refId || null, extra.demo ? 1 : 0).run();
  return { id: r.meta.last_row_id, code };
}

// Personas que reciben los avisos del dueño. En modo de pruebas con Chatwoot va todo a una sola conversación.
function ownerContacts(s) {
  const list = (s.alerts?.contacts || []).filter((c) => c && normPhone(c.phone)).map((c) => ({ name: String(c.name || '').trim() || 'Dueño', phone: normPhone(c.phone) }));
  if (s.whatsapp.mode === 'chatwoot') return [list[0] || { name: 'Dueño', phone: 'chatwoot' }];
  return list;
}

async function notifyOwners(env, s, kind, body, sendAt = nowIso()) {
  const list = ownerContacts(s);
  for (const c of list) await scheduleMessage(env, null, kind, sendAt, body, { phone: c.phone, toName: c.name });
  return list.length;
}

// Al entregar un pedido: reseña y vuelta. Evita duplicados reprogramando el pendiente.
async function scheduleAfterVisit(env, customerId) {
  const s = await getSettings(env);
  const c = await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(customerId).first();
  if (!c || !c.marketing) return;
  const A = s.automations;
  const demo = !!A.demo;
  if (A.review.enabled) {
    const recent = await env.DB.prepare(`SELECT id FROM messages WHERE customer_id=? AND kind='resena' AND status='enviado' AND sent_at > ?`)
      .bind(c.id, new Date(Date.now() - 30 * 86400000).toISOString()).first();
    if (!recent) {
      const at = notAtNight(addMinutes(demo ? Number(A.demoReview) || 2 : Number(A.review.delayMinutes) || 120));
      const pending = await env.DB.prepare(`SELECT id FROM messages WHERE customer_id=? AND kind='resena' AND status='programado'`).bind(c.id).first();
      if (pending) await env.DB.prepare(`UPDATE messages SET send_at=? WHERE id=?`).bind(at, pending.id).run();
      else await scheduleMessage(env, c, 'resena', at);
    }
  }
  if (A.comeback.enabled) {
    const at = notAtNight(addMinutes(demo ? Number(A.demoComeback) || 3 : (Number(A.comeback.delayDays) || 14) * 1440));
    const pending = await env.DB.prepare(`SELECT id FROM messages WHERE customer_id=? AND kind='vuelta' AND status='programado'`).bind(c.id).first();
    if (pending) await env.DB.prepare(`UPDATE messages SET send_at=?, created_at=? WHERE id=?`).bind(at, nowIso(), pending.id).run();
    else await scheduleMessage(env, c, 'vuelta', at);
  }
}

/* Textos con datos de un pedido o una reserva */

function orderDetail(s, o, r) {
  if (o.type === 'retiro') return `Lo tenés listo en unos ${s.ordering.prepMinutes} minutos en ${s.restaurant.address || s.restaurant.name}.`;
  if (o.type === 'delivery') return `Lo llevamos a ${o.address}.`;
  if (o.type === 'mesa') return `Te lo llevamos a la mesa ${o.table_number}.`;
  if (o.type === 'reserva' && r) return `Te esperamos el ${dayTxt(r.date)} a las ${r.time}, mesa para ${peopleTxt(r.people)}. Llegás y comés: ya está pago.\nSi al final no podés venir, liberá la mesa acá: ${s.origin || ''}/reserva/${r.code}`;
  return '';
}

function orderVars(s, c, o, r) {
  return {
    nombre: firstName(c.name), restaurante: s.restaurant.name, pedido: o.id, total: moneyAr(o.total),
    detalle: orderDetail(s, o, r), link_pedido: `${s.origin || ''}/pedido/${o.id}`, direccion: o.address || '',
  };
}

function reservationVars(s, c, r) {
  return {
    nombre: firstName(c.name), restaurante: s.restaurant.name, hora: r.time, personas: peopleTxt(r.people),
    fecha: dayTxt(r.date), link_cancelar: `${s.origin || ''}/reserva/${r.code}`,
  };
}

async function sendOrderConfirmation(env, orderId) {
  const s = await getSettings(env);
  if (!s.automations.confirm?.enabled) return;
  const o = await env.DB.prepare(`SELECT * FROM orders WHERE id=?`).bind(orderId).first();
  const c = o && await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(o.customer_id).first();
  if (!c) return;
  const r = o.reservation_id ? await env.DB.prepare(`SELECT * FROM reservations WHERE id=?`).bind(o.reservation_id).first() : null;
  await scheduleMessage(env, c, 'confirmado', nowIso(), renderTemplate(s.automations.confirm.text, orderVars(s, c, o, r)), { refId: o.id });
  await processQueue(env, true);
}

async function sendOrderReady(env, o) {
  const s = await getSettings(env);
  if (!s.automations.ready?.enabled || !['retiro', 'delivery'].includes(o.type)) return;
  const c = await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(o.customer_id).first();
  if (!c) return;
  const tpl = o.type === 'delivery' ? s.automations.ready.textDelivery : s.automations.ready.text;
  await scheduleMessage(env, c, 'listo', nowIso(), renderTemplate(tpl, orderVars(s, c, o, null)), { refId: o.id });
  await processQueue(env, true);
}

// Confirmación (si no hay pedido previo) y recordatorio el mismo día de la reserva.
async function afterReservation(env, s, c, rid, withOrder) {
  const r = await env.DB.prepare(`SELECT * FROM reservations WHERE id=?`).bind(rid).first();
  if (!r) return;
  if (!withOrder && s.automations.confirm?.enabled) {
    const v = reservationVars(s, c, r);
    const body = `Hola ${v.nombre}, tu reserva en ${v.restaurante} quedó confirmada: ${v.fecha} a las ${v.hora}, mesa para ${v.personas}.\nSi al final no podés venir, liberá la mesa acá: ${v.link_cancelar}`;
    await scheduleMessage(env, c, 'reserva', nowIso(), body, { refId: r.id });
  }
  if (s.automations.reminder?.enabled) {
    const tz = s.restaurant.timezone;
    const dayStart = new Date(zonedStart(r.date, tz)).getTime();
    const [hh, mm] = r.time.split(':').map(Number);
    const resAt = dayStart + (hh * 60 + mm) * 60000;
    let at = s.automations.demo ? Date.now() + 2 * 60000 : Math.max(dayStart + 10 * 3600000, Date.now() + 60000);
    if (s.automations.demo || at < resAt - 45 * 60000) await scheduleMessage(env, c, 'recordatorio', new Date(at).toISOString(), '', { refId: r.id });
  }
  await processQueue(env, true);
}

/* Informes para el dueño */

async function periodStats(env, from, to) {
  const q = (sql, ...b) => env.DB.prepare(sql).bind(...b).first();
  const sales = await q(`SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total, COUNT(DISTINCT customer_id) AS clientes FROM orders WHERE created_at >= ? AND created_at < ? AND status != 'cancelado'`, from, to);
  const nuevos = await q(`SELECT COUNT(*) AS n FROM customers WHERE created_at >= ? AND created_at < ?`, from, to);
  const wa = await q(`SELECT COUNT(DISTINCT customer_id) AS clientes, COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM orders WHERE via_message IS NOT NULL AND created_at >= ? AND created_at < ? AND status != 'cancelado'`, from, to);
  const rev = await q(`SELECT COUNT(*) AS n, AVG(stars) AS avg, SUM(CASE WHEN stars <= 3 THEN 1 ELSE 0 END) AS quejas FROM reviews WHERE demo=0 AND created_at >= ? AND created_at < ?`, from, to);
  const res = await q(`SELECT COUNT(*) AS n FROM reservations WHERE created_at >= ? AND created_at < ? AND status != 'cancelada'`, from, to);
  const rows = (await env.DB.prepare(`SELECT items FROM orders WHERE created_at >= ? AND created_at < ? AND status != 'cancelado'`).bind(from, to).all()).results;
  const count = {};
  for (const o of rows) for (const it of JSON.parse(o.items)) count[it.name] = (count[it.name] || 0) + it.qty;
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
  return { sales, nuevos: nuevos.n, wa, rev, reservas: res.n, top };
}

const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);

async function reportText(env, s, kind) {
  const tz = s.restaurant.timezone;
  const today = localDate(tz);
  let fromDay, toDay, title, prevFrom;
  if (kind === 'mensual') {
    const [y, m] = today.split('-').map(Number);
    const py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1;
    fromDay = `${py}-${String(pm).padStart(2, '0')}-01`;
    toDay = `${y}-${String(m).padStart(2, '0')}-01`;
    const qy = pm === 1 ? py - 1 : py, qm = pm === 1 ? 12 : pm - 1;
    prevFrom = `${qy}-${String(qm).padStart(2, '0')}-01`;
    const mes = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', month: 'long' }).format(new Date(fromDay + 'T12:00:00Z'));
    title = `Resumen de ${mes} en ${s.restaurant.name}`;
  } else {
    toDay = addDays(today, -((weekday(today) + 6) % 7));
    fromDay = addDays(toDay, -7);
    prevFrom = addDays(fromDay, -7);
    const f = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
    title = `Informe semanal de ${s.restaurant.name} (${f(fromDay)} al ${f(addDays(toDay, -1))})`;
  }
  const from = zonedStart(fromDay, tz), to = zonedStart(toDay, tz), pFrom = zonedStart(prevFrom, tz);
  const st = await periodStats(env, from, to);
  const prev = await periodStats(env, pFrom, from);
  const ch = pct(st.sales.total, prev.sales.total);
  const avg = st.sales.n ? st.sales.total / st.sales.n : 0;
  const lines = [
    title,
    '',
    `Ventas: ${moneyAr(st.sales.total)} en ${st.sales.n} pedidos${ch !== null ? ` (${ch >= 0 ? '+' : ''}${ch}% contra el período anterior)` : ''}. Ticket promedio: ${moneyAr(avg)}.`,
    `Clientes atendidos: ${st.sales.clientes} (${st.nuevos} nuevos). Reservas: ${st.reservas}.`,
    `Volvieron por WhatsApp: ${st.wa.clientes} clientes, ${st.wa.n} pedidos, ${moneyAr(st.wa.total)}.`,
    st.rev.n ? `Opiniones: ${st.rev.n}, promedio ${(st.rev.avg || 0).toFixed(1).replace('.', ',')} de 5. Quejas: ${st.rev.quejas || 0}.` : 'Opiniones: todavía ninguna en este período.',
    st.top.length ? `Lo más pedido: ${st.top.join(', ')}.` : '',
    '',
    `Mirá todo completo acá: ${panelUrl(s, 'resumen')}`,
  ];
  return lines.filter((l, i) => l !== '' || (i > 0 && lines[i - 1] !== '')).join('\n');
}

// Tareas del día: cumpleaños, informe de los lunes y resumen del mes.
async function dailyJobs(env) {
  const s = await getSettings(env);
  const tz = s.restaurant.timezone;
  const today = localDate(tz);
  const min = localMinutes(tz);
  const jobs = s.jobs && typeof s.jobs === 'object' ? { ...s.jobs } : {};
  let changed = false;
  if (min >= 600 && jobs.birthday !== today) {
    jobs.birthday = today; changed = true;
    if (s.automations.birthday?.enabled) {
      const md = today.slice(5);
      const cs = (await env.DB.prepare(`SELECT * FROM customers WHERE birthday=? AND marketing=1 AND sample=0`).bind(md).all()).results;
      for (const c of cs) {
        const sent = await env.DB.prepare(`SELECT id FROM messages WHERE customer_id=? AND kind='cumple' AND created_at > ?`).bind(c.id, new Date(Date.now() - 300 * 86400000).toISOString()).first();
        if (!sent) await scheduleMessage(env, c, 'cumple', nowIso());
      }
    }
  }
  if (weekday(today) === 1 && min >= 540 && jobs.weekly !== today) {
    jobs.weekly = today; changed = true;
    await notifyOwners(env, s, 'informe', await reportText(env, s, 'semanal'));
  }
  if (today.endsWith('-01') && min >= 545 && jobs.monthly !== today) {
    jobs.monthly = today; changed = true;
    await notifyOwners(env, s, 'informe', await reportText(env, s, 'mensual'));
  }
  if (changed) await setSetting(env, 'jobs', jobs);
}

let lastQueueRun = 0;
async function processQueue(env, force = false) {
  if (!force && Date.now() - lastQueueRun < 15000) return;
  lastQueueRun = Date.now();
  let s = null;
  for (let round = 0; round < 10; round++) {
    const due = (await env.DB.prepare(`SELECT * FROM messages WHERE status='programado' AND send_at <= ? ORDER BY send_at LIMIT 25`).bind(nowIso()).all()).results;
    if (!due.length) return;
    s = s || await getSettings(env);
    await Promise.all(due.map((m) => sendOne(env, s, m)));
  }
}

async function sendOne(env, s, m) {
  // Marca para que otro proceso no lo mande dos veces.
  const lock = await env.DB.prepare(`UPDATE messages SET status='enviando' WHERE id=? AND status='programado'`).bind(m.id).run();
  if (!lock.meta.changes) return;
  const skip = (why) => env.DB.prepare(`UPDATE messages SET status='omitido', error=? WHERE id=?`).bind(why, m.id).run();
  try {
    if (isSample(m.phone)) return await skip('Cliente de muestra: nunca recibe mensajes');
    const c = m.customer_id ? await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(m.customer_id).first() : null;
    if (c?.sample) return await skip('Cliente de muestra: nunca recibe mensajes');
    let body = m.body;
    if (!body && c) {
      if (m.kind === 'vuelta') {
        const back = await env.DB.prepare(`SELECT id FROM orders WHERE customer_id=? AND created_at > ? AND status != 'cancelado'`).bind(c.id, m.created_at).first();
        if (back) return await skip('Volvió antes');
      }
      if (m.kind === 'recordatorio') {
        const r = await env.DB.prepare(`SELECT * FROM reservations WHERE id=?`).bind(m.ref_id).first();
        if (!r || r.status !== 'confirmada') return await skip('La reserva ya no está activa');
        body = renderTemplate(s.automations.reminder.text, reservationVars(s, c, r));
      } else {
        const tpl = { resena: s.automations.review.text, vuelta: s.automations.comeback.text, fidelidad: s.automations.reward.text, cumple: s.automations.birthday?.text }[m.kind] || '';
        body = renderTemplate(tpl, await messageVars(env, s, c, m));
      }
    }
    if (!body) throw new Error('Mensaje vacío');
    await sendWhatsApp(s.whatsapp, m.phone, body);
    await env.DB.prepare(`UPDATE messages SET status='enviado', body=?, sent_at=?, error='' WHERE id=?`).bind(body, nowIso(), m.id).run();
  } catch (e) {
    await env.DB.prepare(`UPDATE messages SET status='error', error=? WHERE id=?`).bind(String(e.message || e).slice(0, 300), m.id).run();
  }
}


/* ---------- Pedidos ---------- */

function priceItems(rawItems, products) {
  const byId = new Map(products.map((p) => [p.id, p]));
  if (!Array.isArray(rawItems) || !rawItems.length) throw new Error('El pedido está vacío');
  const items = [];
  let subtotal = 0;
  for (const it of rawItems) {
    const p = byId.get(Number(it.productId));
    if (!p || !p.active) throw new Error('Un producto ya no está disponible');
    if (p.sold_out) throw new Error(`${p.name} se agotó. Sacalo del pedido para seguir.`);
    const qty = Math.min(50, Math.max(1, Math.floor(Number(it.qty) || 1)));
    const groups = JSON.parse(p.options || '[]');
    const chosen = [];
    let unit = p.price;
    for (const gr of groups) {
      const sel = Array.isArray(it.options?.[gr.id]) ? it.options[gr.id] : [];
      const opts = sel.map((id) => gr.options.find((x) => x.id === id)).filter(Boolean);
      const min = gr.type === 'single' ? (gr.required ? 1 : 0) : (gr.min || (gr.required ? 1 : 0));
      const max = gr.type === 'single' ? 1 : (gr.max || gr.options.length);
      if (opts.length < min) throw new Error(`Falta elegir ${gr.name.toLowerCase()} en ${p.name}`);
      if (opts.length > max) throw new Error(`Demasiadas opciones en ${p.name}`);
      for (const x of opts) { unit += Number(x.price) || 0; chosen.push({ group: gr.name, name: x.name, price: Number(x.price) || 0 }); }
    }
    const note = String(it.note || '').slice(0, 200);
    items.push({ productId: p.id, name: p.name, qty, unit, options: chosen, note, total: unit * qty });
    subtotal += unit * qty;
  }
  return { items, subtotal };
}

async function customerByToken(env, token) {
  if (!token) return null;
  return env.DB.prepare(`SELECT * FROM customers WHERE token=?`).bind(String(token)).first();
}

const publicCustomer = (c, s) => c && ({
  id: c.id, name: c.name, phone: c.phone, token: c.token, visits: c.visits, rewardAvailable: !!c.reward_available, birthday: c.birthday || '',
  loyalty: s?.loyalty,
});

async function registerVisit(env, s, c, orderTotal) {
  const today = localDate(s.restaurant.timezone);
  const L = s.loyalty;
  if (c.last_visit_date === today) {
    await env.DB.prepare(`UPDATE customers SET total_spent=total_spent+? WHERE id=?`).bind(orderTotal, c.id).run();
    return;
  }
  const visits = c.visits + 1;
  const per = Math.max(1, Number(L.visits) || 5);
  const unlock = L.enabled && visits % per === 0 && !c.reward_available;
  await env.DB.prepare(`UPDATE customers SET visits=?, last_visit_date=?, total_spent=total_spent+?, reward_available=? WHERE id=?`)
    .bind(visits, today, orderTotal, unlock ? 1 : c.reward_available, c.id).run();
  if (unlock && s.automations.reward.enabled && c.marketing) {
    await scheduleMessage(env, { ...c, visits }, 'fidelidad', addMinutes(s.automations.demo ? 0.5 : 5));
  }
}

async function createOrder(env, body) {
  const s = await getSettings(env);
  const c = await customerByToken(env, body.token);
  if (!c) throw new Error('Primero completá tus datos');
  const type = String(body.type);
  if (!['mesa', 'retiro', 'delivery', 'reserva'].includes(type)) throw new Error('Tipo de pedido inválido');
  if (type === 'retiro' && !s.ordering.takeaway) throw new Error('El retiro no está disponible');
  if (type === 'delivery' && !s.ordering.delivery) throw new Error('El delivery no está disponible');
  if ((type === 'retiro' || type === 'delivery') && s.ordering.onlyOpen !== false) {
    const st = openState(s.ordering, s.restaurant.timezone);
    if (!st.now) throw new Error(`Ahora estamos cerrados.${st.next ? ` Abrimos ${st.next}.` : ''} Podés reservar para más tarde.`);
  }
  let table = null;
  if (type === 'mesa') {
    table = Number(body.table);
    const t = await env.DB.prepare(`SELECT number FROM mesas WHERE number=? AND active=1`).bind(table).first();
    if (!t) throw new Error('Mesa inválida');
  }
  const address = type === 'delivery' ? String(body.address || '').trim().slice(0, 200) : '';
  if (type === 'delivery' && address.length < 5) throw new Error('Falta la dirección de entrega');
  const products = (await env.DB.prepare(`SELECT * FROM products`).all()).results;
  const { items, subtotal } = priceItems(body.items, products);
  const discount = s.loyalty.enabled && c.reward_available ? Math.round(subtotal * (Number(s.loyalty.discount) || 0) / 100) : 0;
  const fee = type === 'delivery' ? Number(s.ordering.deliveryFee) || 0 : 0;
  const tips = (s.ordering.tips || []).map(Number);
  const tipPct = tips.includes(Number(body.tip)) ? Number(body.tip) : 0;
  const tip = Math.round(((subtotal - discount) * tipPct) / 100);
  const total = subtotal - discount + fee + tip;
  const method = ['mercadopago', 'tarjeta', 'transferencia'].includes(body.paymentMethod) ? body.paymentMethod : 'mercadopago';
  const ts = nowIso();
  let reservationId = null;
  if (type === 'reserva') {
    reservationId = await createReservation(env, s, c, body.reservation);
  }
  const res = await env.DB.prepare(`INSERT INTO orders (customer_id, type, table_number, reservation_id, address, items, subtotal, discount, delivery_fee, total, payment_method, payment_status, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'aprobado', ?, ?, ?, ?)`)
    .bind(c.id, type, table, reservationId, address, JSON.stringify(items), subtotal, discount, fee, total, method, type === 'reserva' ? 'programado' : 'nuevo', String(body.notes || '').slice(0, 300), ts, ts).run();
  const orderId = res.meta.last_row_id;
  const via = await whichMessage(env, c, body.via);
  if (tip) await env.DB.prepare(`UPDATE orders SET tip=? WHERE id=?`).bind(tip, orderId).run();
  if (via) await env.DB.prepare(`UPDATE orders SET via_message=?, via_kind=? WHERE id=?`).bind(via.id, via.kind, orderId).run();
  if (reservationId) await env.DB.prepare(`UPDATE reservations SET order_id=? WHERE id=?`).bind(orderId, reservationId).run();
  if (discount) await env.DB.prepare(`UPDATE customers SET reward_available=0, rewards_used=rewards_used+1 WHERE id=?`).bind(c.id).run();
  const fresh = await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(c.id).first();
  await registerVisit(env, s, fresh, total);
  if (reservationId) await afterReservation(env, s, fresh, reservationId, true);
  return orderId;
}

// Seguro: entró por el link del mensaje. Probable: recibió un seguimiento en los últimos 14 días.
const FOLLOW_UPS = ['vuelta', 'cumple', 'fidelidad', 'campana', 'resena'];
async function whichMessage(env, c, code) {
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  if (code) {
    const m = await env.DB.prepare(`SELECT id, customer_id FROM messages WHERE code=? AND status='enviado' AND sent_at > ?`).bind(String(code), since).first();
    if (m) return { id: m.id, kind: 'seguro' };
  }
  const m = await env.DB.prepare(`SELECT id FROM messages WHERE customer_id=? AND status='enviado' AND sent_at > ? AND kind IN ('${FOLLOW_UPS.join("','")}') ORDER BY sent_at DESC LIMIT 1`).bind(c.id, since).first();
  return m ? { id: m.id, kind: 'probable' } : null;
}

async function createReservation(env, s, c, r) {
  if (!s.ordering.reservations) throw new Error('Las reservas no están disponibles');
  const date = String(r?.date || '');
  const time = String(r?.time || '');
  const people = Math.floor(Number(r?.people));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Fecha inválida');
  if (date < localDate(s.restaurant.timezone)) throw new Error('La fecha ya pasó');
  if (!slotsFor(s.ordering, date, s.restaurant.timezone).includes(time)) throw new Error('Ese horario no está disponible');
  if (!(people >= 1 && people <= (Number(s.ordering.maxPeople) || 12))) throw new Error('Cantidad de personas inválida');
  const res = await env.DB.prepare(`INSERT INTO reservations (customer_id, date, time, people, notes, status, created_at, code) VALUES (?, ?, ?, ?, ?, 'confirmada', ?, ?)`)
    .bind(c.id, date, time, people, String(r?.notes || '').slice(0, 200), nowIso(), newCode()).run();
  return res.meta.last_row_id;
}

function shapeOrder(o) {
  return { ...o, items: JSON.parse(o.items || '[]') };
}

async function sendComplaint(env, m, stars, comment) {
  const s = await getSettings(env);
  const c = m.customer_id ? await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(m.customer_id).first() : null;
  const name = c?.name || m.to_name || 'Un cliente';
  const body = `Queja de ${name}: ${stars} de 5 estrellas.\n${comment ? `"${comment}"` : 'No dejó comentario.'}${c ? `\nWhatsApp del cliente: +${c.phone}` : ''}\nMirá todas las opiniones acá: ${panelUrl(s, 'opiniones')}`;
  await notifyOwners(env, s, 'queja', body, addMinutes(2));
}

// Ejemplos para "Mostrar en vivo", armados con los datos reales del panel.
async function demoMessage(env, s, kind, name) {
  const code = newCode();
  const A = s.automations;
  const fake = { name, visits: 3, reward_available: 0 };
  const lastOrder = (type) => env.DB.prepare(`SELECT * FROM orders WHERE status != 'cancelado'${type ? ' AND type=?' : ''} ORDER BY id DESC LIMIT 1`).bind(...(type ? [type] : [])).first();
  const sampleOrder = (type) => ({ id: 128, type, total: 34800, address: 'Av. Santa Fe 2450, 3° B', table_number: 4 });
  if (kind === 'confirmado') {
    const o = (await lastOrder('retiro')) || sampleOrder('retiro');
    return { code, body: renderTemplate(A.confirm.text, { ...orderVars(s, fake, { ...o, type: 'retiro' }, null), link_pedido: `${s.origin || ''}/?m=${code}` }) };
  }
  if (kind === 'listo') {
    const o = (await lastOrder('retiro')) || sampleOrder('retiro');
    return { code, body: renderTemplate(A.ready.text, orderVars(s, fake, o, null)) };
  }
  if (kind === 'reserva') {
    let r = await env.DB.prepare(`SELECT * FROM reservations WHERE status='confirmada' AND date >= ? AND code IS NOT NULL ORDER BY date, time LIMIT 1`).bind(localDate(s.restaurant.timezone)).first();
    if (!r) r = { date: localDate(s.restaurant.timezone), time: '21:00', people: 4, code: 'ejemplo' };
    return { code, body: renderTemplate(A.reminder.text, reservationVars(s, fake, { ...r, date: localDate(s.restaurant.timezone) })) };
  }
  if (kind === 'resena') return { code, body: renderTemplate(A.review.text, await messageVars(env, s, fake, { code })) };
  if (kind === 'vuelta') return { code, body: renderTemplate(A.comeback.text, await messageVars(env, s, fake, { code })) };
  if (kind === 'fidelidad') {
    const per = Math.max(1, Number(s.loyalty.visits) || 5);
    return { code, body: renderTemplate(A.reward.text, await messageVars(env, s, { ...fake, visits: per, reward_available: 1 }, { code })) };
  }
  if (kind === 'cumple') return { code, body: renderTemplate(A.birthday.text, await messageVars(env, s, fake, { code })) };
  if (kind === 'queja') {
    const r = await env.DB.prepare(`SELECT r.*, c.name, c.phone FROM reviews r LEFT JOIN customers c ON c.id=r.customer_id WHERE r.stars <= 3 AND r.comment != '' ORDER BY r.created_at DESC LIMIT 1`).first();
    const who = r?.name || 'Martín Gómez';
    const body = `Queja de ${who}: ${r?.stars || 2} de 5 estrellas.
"${r?.comment || 'La milanesa llegó fría y tardaron mucho en traer la cuenta.'}"
Mirá todas las opiniones acá: ${panelUrl(s, 'opiniones')}`;
    return { code, body };
  }
  if (kind === 'semanal') return { code, body: await reportText(env, s, 'semanal') };
  if (kind === 'mensual') return { code, body: await reportText(env, s, 'mensual') };
  throw new Error('Mensaje desconocido');
}

/* ---------- Rutas públicas ---------- */

async function publicRoutes(req, env, url, parts, ctx) {
  const [, , , what, id, action] = parts; // /api/public/<what>/<id>/<action>
  const method = req.method;

  if (what === 'menu' && method === 'GET') {
    const s = await getSettings(env);
    const cats = (await env.DB.prepare(`SELECT id, name FROM categories WHERE active=1 ORDER BY sort, id`).all()).results;
    const prods = (await env.DB.prepare(`SELECT id, category_id, name, description, price, image, options, tag, hint, name_en, desc_en FROM products WHERE active=1 AND sold_out=0 ORDER BY sort, id`).all()).results;
    const tz = s.restaurant.timezone;
    const promo = s.promos[weekday(localDate(tz))] || '';
    const tables = await env.DB.prepare(`SELECT COUNT(*) AS n FROM mesas WHERE active=1`).first();
    return json({
      pairs: await pairsOf(env, prods),
      tablesCount: tables.n,
      open: s.ordering.onlyOpen === false ? { now: true } : openState(s.ordering, tz),
      restaurant: s.restaurant,
      ordering: s.ordering,
      loyalty: s.loyalty,
      promo,
      categories: cats,
      products: prods.map((p) => ({ ...p, options: JSON.parse(p.options || '[]') })),
    });
  }

  if (what === 'customer' && method === 'POST') {
    const b = await readBody(req);
    const name = String(b.name || '').trim().slice(0, 60);
    const phone = normPhone(b.phone);
    if (name.length < 2) return fail('Escribí tu nombre');
    if (!phone) return fail('Revisá el número de WhatsApp');
    const marketing = b.marketing === false ? 0 : 1;
    const birthday = /^\d{2}-\d{2}$/.test(String(b.birthday || '')) ? String(b.birthday) : '';
    let c = await env.DB.prepare(`SELECT * FROM customers WHERE phone=?`).bind(phone).first();
    if (c) {
      await env.DB.prepare(`UPDATE customers SET name=?, marketing=?, birthday=CASE WHEN ?='' THEN birthday ELSE ? END WHERE id=?`).bind(name, marketing, birthday, birthday, c.id).run();
      c = { ...c, name, marketing, birthday: birthday || c.birthday };
    } else {
      const token = randomToken();
      const r = await env.DB.prepare(`INSERT INTO customers (name, phone, token, marketing, created_at, birthday, sample) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(name, phone, token, marketing, nowIso(), birthday, isSample(phone) ? 1 : 0).run();
      c = await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(r.meta.last_row_id).first();
    }
    const s = await getSettings(env, ['loyalty']);
    return json(publicCustomer(c, s));
  }

  if (what === 'me' && method === 'GET') {
    const c = await customerByToken(env, url.searchParams.get('token'));
    if (!c) return fail('No encontrado', 404);
    const s = await getSettings(env, ['loyalty']);
    const orders = (await env.DB.prepare(`SELECT id, type, table_number, total, status, created_at FROM orders WHERE customer_id=? ORDER BY id DESC LIMIT 10`).bind(c.id).all()).results;
    const reservations = (await env.DB.prepare(`SELECT * FROM reservations WHERE customer_id=? AND status IN ('confirmada','llego') ORDER BY date, time LIMIT 5`).bind(c.id).all()).results;
    return json({ ...publicCustomer(c, s), orders, reservations });
  }

  if (what === 'slots' && method === 'GET') {
    const s = await getSettings(env, ['ordering', 'restaurant']);
    const date = url.searchParams.get('date') || localDate(s.restaurant.timezone);
    return json({ date, today: localDate(s.restaurant.timezone), slots: slotsFor(s.ordering, date, s.restaurant.timezone) });
  }

  if (what === 'order' && method === 'POST') {
    const b = await readBody(req);
    try {
      const orderId = await createOrder(env, b);
      ctx.waitUntil(sendOrderConfirmation(env, orderId).catch(() => {}));
      return json({ id: orderId });
    } catch (e) {
      return fail(e.message);
    }
  }

  if (what === 'order' && method === 'GET' && id) {
    const c = await customerByToken(env, url.searchParams.get('token'));
    const o = await env.DB.prepare(`SELECT * FROM orders WHERE id=?`).bind(Number(id)).first();
    if (!o || !c || o.customer_id !== c.id) return fail('Pedido no encontrado', 404);
    const r = o.reservation_id ? await env.DB.prepare(`SELECT * FROM reservations WHERE id=?`).bind(o.reservation_id).first() : null;
    return json({ ...shapeOrder(o), reservation: r });
  }

  if (what === 'reservation' && method === 'POST') {
    const b = await readBody(req);
    const c = await customerByToken(env, b.token);
    if (!c) return fail('Primero completá tus datos');
    try {
      const s = await getSettings(env);
      const rid = await createReservation(env, s, c, b.reservation);
      ctx.waitUntil(afterReservation(env, s, c, rid, false).catch(() => {}));
      return json({ id: rid });
    } catch (e) {
      return fail(e.message);
    }
  }

  if (what === 'call' && method === 'POST') {
    const b = await readBody(req);
    const table = Number(b.table);
    const t = await env.DB.prepare(`SELECT number FROM mesas WHERE number=? AND active=1`).bind(table).first();
    if (!t) return fail('Mesa inválida');
    const c = await customerByToken(env, b.token);
    const reason = String(b.reason || 'Llamar al mozo').slice(0, 80);
    const open = await env.DB.prepare(`SELECT id FROM calls WHERE table_number=? AND status='pendiente'`).bind(table).first();
    if (open) {
      await env.DB.prepare(`UPDATE calls SET reason=?, created_at=? WHERE id=?`).bind(reason, nowIso(), open.id).run();
      return json({ id: open.id });
    }
    const r = await env.DB.prepare(`INSERT INTO calls (table_number, reason, customer_id, status, created_at) VALUES (?, ?, ?, 'pendiente', ?)`).bind(table, reason, c?.id || null, nowIso()).run();
    return json({ id: r.meta.last_row_id });
  }

  // Platos disponibles ahora: la carta los consulta cada pocos segundos.
  if (what === 'stock' && method === 'GET') {
    const rows = (await env.DB.prepare(`SELECT id FROM products WHERE active=1 AND sold_out=0`).all()).results;
    return json({ ids: rows.map((r) => r.id) });
  }

  // El cliente entró desde el link de un mensaje.
  if (what === 'open' && method === 'POST') {
    const b = await readBody(req);
    await env.DB.prepare(`UPDATE messages SET opened_at=? WHERE code=? AND opened_at IS NULL`).bind(nowIso(), String(b.code || '')).run();
    return json({ ok: true });
  }

  // Calificación después de la visita.
  if (what === 'op' && id) {
    const m = await env.DB.prepare(`SELECT m.*, c.name AS cname FROM messages m LEFT JOIN customers c ON c.id=m.customer_id WHERE m.code=? AND m.kind='resena'`).bind(String(id)).first();
    if (!m) return fail('Este link ya no es válido', 404);
    const s = await getSettings(env, ['restaurant']);
    const prev = await env.DB.prepare(`SELECT id, stars FROM reviews WHERE message_id=?`).bind(m.id).first();
    if (method === 'GET') {
      if (!m.opened_at) await env.DB.prepare(`UPDATE messages SET opened_at=? WHERE id=?`).bind(nowIso(), m.id).run();
      return json({ name: firstName(m.cname || m.to_name), restaurant: s.restaurant.name, color: s.restaurant.color, stars: prev?.stars || 0, google: prev && prev.stars >= 4 ? s.restaurant.reviewUrl : null });
    }
    if (method === 'POST' && action === 'google') {
      await env.DB.prepare(`UPDATE reviews SET google_at=COALESCE(google_at, ?) WHERE message_id=?`).bind(nowIso(), m.id).run();
      return json({ url: s.restaurant.reviewUrl });
    }
    if (method === 'POST') {
      const b = await readBody(req);
      const stars = Math.round(Number(b.stars));
      if (!(stars >= 1 && stars <= 5)) return fail('Elegí de 1 a 5 estrellas');
      if (prev) return json({ google: prev.stars >= 4 ? s.restaurant.reviewUrl : null });
      const comment = String(b.comment || '').trim().slice(0, 600);
      await env.DB.prepare(`INSERT INTO reviews (customer_id, message_id, stars, comment, demo, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(m.customer_id, m.id, stars, comment, m.demo ? 1 : 0, nowIso()).run();
      if (stars <= 3) ctx.waitUntil(sendComplaint(env, m, stars, comment).catch(() => {}));
      return json({ google: stars >= 4 ? s.restaurant.reviewUrl : null });
    }
  }

  // Reserva desde el link del WhatsApp: ver y liberar la mesa.
  if (what === 'res' && id) {
    const r = await env.DB.prepare(`SELECT r.*, c.name AS cname, c.phone AS cphone FROM reservations r LEFT JOIN customers c ON c.id=r.customer_id WHERE r.code=?`).bind(String(id)).first();
    if (!r) return fail('No encontramos esa reserva', 404);
    const s = await getSettings(env);
    if (method === 'GET') return json({ date: r.date, time: r.time, people: r.people, status: r.status, name: firstName(r.cname), restaurant: s.restaurant.name, paid: !!r.order_id });
    if (method === 'POST' && action === 'cancel') {
      if (r.status !== 'confirmada') return json({ status: r.status });
      await env.DB.prepare(`UPDATE reservations SET status='cancelada' WHERE id=?`).bind(r.id).run();
      if (r.order_id) await env.DB.prepare(`UPDATE orders SET status='cancelado', updated_at=? WHERE id=? AND status='programado'`).bind(nowIso(), r.order_id).run();
      await env.DB.prepare(`UPDATE messages SET status='cancelado' WHERE kind='recordatorio' AND ref_id=? AND status='programado'`).bind(r.id).run();
      const body = `${r.cname || 'Un cliente'} canceló su reserva del ${dayTxt(r.date)} a las ${r.time}, mesa para ${peopleTxt(r.people)}. La mesa quedó libre.${r.order_id ? ' Tenía el pedido pago: el pago de prueba queda anulado.' : ''}\nWhatsApp del cliente: +${r.cphone}\nMirá todo completo acá: ${panelUrl(s, 'reservas')}`;
      await notifyOwners(env, s, 'cancelacion', body);
      ctx.waitUntil(processQueue(env, true).catch(() => {}));
      return json({ status: 'cancelada' });
    }
  }

  if (what === 'call' && method === 'GET' && id) {
    const call = await env.DB.prepare(`SELECT id, status, attended_at FROM calls WHERE id=?`).bind(Number(id)).first();
    if (!call) return fail('No encontrado', 404);
    return json(call);
  }

  return fail('No encontrado', 404);
}

/* ---------- Rutas del personal ---------- */

async function auth(req, env) {
  const h = req.headers.get('authorization') || '';
  const token = h.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const s = await env.DB.prepare(`SELECT role FROM sessions WHERE token=?`).bind(token).first();
  return s?.role || null;
}

async function staffRoutes(req, env, url, parts, ctx) {
  const [, , , what, id, action] = parts; // /api/staff/<what>/<id>/<action>
  const method = req.method;

  if (what === 'login' && method === 'POST') {
    const b = await readBody(req);
    const s = await getSettings(env, ['pins']);
    const pin = String(b.pin || '');
    const role = pin && pin === String(s.pins.admin) ? 'admin' : pin && pin === String(s.pins.mozo) ? 'mozo' : null;
    if (!role) return fail('PIN incorrecto', 401);
    const token = randomToken();
    await env.DB.prepare(`INSERT INTO sessions (token, role, created_at) VALUES (?, ?, ?)`).bind(token, role, nowIso()).run();
    return json({ token, role });
  }

  const role = await auth(req, env);
  if (!role) return fail('Sesión vencida', 401);
  const admin = role === 'admin';
  ctx.waitUntil(processQueue(env).catch(() => {}));

  if (what === 'feed' && method === 'GET') {
    const s = await getSettings(env, ['restaurant']);
    const today = localDate(s.restaurant.timezone);
    const orders = (await env.DB.prepare(`SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, r.time AS res_time, r.date AS res_date, r.people AS res_people FROM orders o LEFT JOIN customers c ON c.id=o.customer_id LEFT JOIN reservations r ON r.id=o.reservation_id WHERE o.status IN ('nuevo','preparando','listo') OR (o.status='entregado' AND o.updated_at > ?) ORDER BY o.id`)
      .bind(new Date(Date.now() - 20 * 60000).toISOString()).all()).results.map(shapeOrder);
    const calls = (await env.DB.prepare(`SELECT * FROM calls WHERE status='pendiente' ORDER BY created_at`).all()).results;
    const reservations = (await env.DB.prepare(`SELECT r.*, c.name AS customer_name, c.phone AS customer_phone, o.total AS order_total, o.items AS order_items, o.status AS order_status FROM reservations r LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN orders o ON o.id=r.order_id WHERE r.date >= ? AND r.status IN ('confirmada','llego') ORDER BY r.date, r.time LIMIT 200`)
      .bind(today).all()).results.map((r) => ({ ...r, order_items: r.order_items ? JSON.parse(r.order_items) : null }));
    return json({ role, orders, calls, reservations, today, serverTime: nowIso() });
  }

  if (what === 'order' && id && method === 'PATCH') {
    const b = await readBody(req);
    const status = String(b.status);
    if (!['nuevo', 'preparando', 'listo', 'entregado', 'cancelado'].includes(status)) return fail('Estado inválido');
    const o = await env.DB.prepare(`SELECT * FROM orders WHERE id=?`).bind(Number(id)).first();
    if (!o) return fail('No encontrado', 404);
    await env.DB.prepare(`UPDATE orders SET status=?, updated_at=? WHERE id=?`).bind(status, nowIso(), o.id).run();
    if (status === 'listo' && o.status !== 'listo' && o.customer_id) ctx.waitUntil(sendOrderReady(env, o).catch(() => {}));
    if (status === 'entregado' && o.status !== 'entregado' && o.customer_id) ctx.waitUntil(scheduleAfterVisit(env, o.customer_id));
    if (status === 'entregado' && o.reservation_id) await env.DB.prepare(`UPDATE reservations SET status='finalizada' WHERE id=?`).bind(o.reservation_id).run();
    if (status === 'cancelado' && o.reservation_id) await env.DB.prepare(`UPDATE reservations SET status='cancelada' WHERE id=?`).bind(o.reservation_id).run();
    return json({ ok: true });
  }

  if (what === 'call' && id && action === 'attend' && method === 'POST') {
    await env.DB.prepare(`UPDATE calls SET status='atendido', attended_at=? WHERE id=?`).bind(nowIso(), Number(id)).run();
    return json({ ok: true });
  }

  if (what === 'reservation' && id && method === 'PATCH') {
    const b = await readBody(req);
    const r = await env.DB.prepare(`SELECT * FROM reservations WHERE id=?`).bind(Number(id)).first();
    if (!r) return fail('No encontrada', 404);
    const table = b.table === '' || b.table === null ? null : b.table !== undefined ? Number(b.table) : r.table_number;
    const status = b.status && ['confirmada', 'llego', 'cancelada', 'finalizada'].includes(b.status) ? b.status : r.status;
    await env.DB.prepare(`UPDATE reservations SET status=?, table_number=? WHERE id=?`).bind(status, table, r.id).run();
    if (r.order_id) {
      if (status === 'llego') await env.DB.prepare(`UPDATE orders SET status='nuevo', table_number=?, updated_at=? WHERE id=? AND status='programado'`).bind(table, nowIso(), r.order_id).run();
      else if (table !== r.table_number) await env.DB.prepare(`UPDATE orders SET table_number=? WHERE id=?`).bind(table, r.order_id).run();
      if (status === 'cancelada') await env.DB.prepare(`UPDATE orders SET status='cancelado', updated_at=? WHERE id=?`).bind(nowIso(), r.order_id).run();
    } else if (status === 'llego' && r.status !== 'llego' && r.customer_id) {
      // Reserva sin pedido previo: cuenta como visita igual.
      const s = await getSettings(env);
      const c = await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(r.customer_id).first();
      if (c) await registerVisit(env, s, c, 0);
    }
    if (status === 'finalizada' && r.customer_id && !r.order_id) ctx.waitUntil(scheduleAfterVisit(env, r.customer_id));
    return json({ ok: true });
  }

  if (what === 'stock') {
    if (method === 'GET') {
      const rows = (await env.DB.prepare(`SELECT p.id, p.name, p.image, p.sold_out, c.name AS category FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.active=1 ORDER BY c.sort, p.sort, p.id`).all()).results;
      return json(rows);
    }
    if (method === 'PUT' && id) {
      const b = await readBody(req);
      await env.DB.prepare(`UPDATE products SET sold_out=? WHERE id=?`).bind(b.sold_out ? 1 : 0, Number(id)).run();
      return json({ ok: true });
    }
  }

  if (!admin) return fail('Solo para el dueño', 403);
  return adminRoutes(req, env, url, parts, ctx);
}

/* ---------- Rutas del dueño ---------- */

async function adminRoutes(req, env, url, parts, ctx) {
  const [, , , what, id, action] = parts;
  const method = req.method;

  if (what === 'settings') {
    if (method === 'GET') {
      const s = await getSettings(env);
      return json({ ...s, whatsapp: { ...s.whatsapp, apikey: s.whatsapp.apikey ? '••••••••' : '', cwToken: s.whatsapp.cwToken ? '••••••••' : '' } });
    }
    if (method === 'PUT') {
      const b = await readBody(req);
      const cur = await getSettings(env);
      const allowed = ['restaurant', 'ordering', 'loyalty', 'automations', 'promos', 'whatsapp', 'pins', 'alerts'];
      for (const k of allowed) {
        if (b[k] === undefined) continue;
        let v = b[k];
        if (k === 'whatsapp' && (!v.apikey || v.apikey === '••••••••')) v = { ...v, apikey: cur.whatsapp.apikey };
        if (k === 'whatsapp' && (!v.cwToken || v.cwToken === '••••••••')) v = { ...v, cwToken: cur.whatsapp.cwToken };
        if (k === 'alerts') {
          const list = Array.isArray(v.contacts) ? v.contacts : [];
          if (list.length > 10) return fail('Hasta 10 personas para los avisos');
          const contacts = [];
          for (const c of list) {
            const name = String(c.name || '').trim().slice(0, 40);
            const phone = normPhone(c.phone);
            if (!name && !c.phone) continue;
            if (!name || !phone) return fail('Revisá los avisos: cada persona necesita nombre y un WhatsApp válido');
            if (isSample(phone)) return fail('Ese número es de muestra y nunca recibe mensajes');
            contacts.push({ name, phone });
          }
          v = { contacts };
        }
        if (k === 'pins') {
          const mozo = String(v.mozo || '').trim(); const ad = String(v.admin || '').trim();
          if (!/^\d{4,8}$/.test(mozo) || !/^\d{4,8}$/.test(ad) || mozo === ad) return fail('Los PIN deben tener de 4 a 8 números y ser distintos');
          v = { mozo, admin: ad };
        }
        await setSetting(env, k, typeof v === 'object' && !Array.isArray(v) ? { ...cur[k], ...v } : v);
      }
      return json({ ok: true });
    }
  }

  if (what === 'menu' && method === 'GET') {
    const cats = (await env.DB.prepare(`SELECT * FROM categories ORDER BY sort, id`).all()).results;
    const prods = (await env.DB.prepare(`SELECT * FROM products ORDER BY sort, id`).all()).results.map((p) => ({ ...p, options: JSON.parse(p.options || '[]') }));
    return json({ categories: cats, products: prods });
  }

  if (what === 'category') {
    const b = method === 'GET' ? {} : await readBody(req);
    if (method === 'POST') {
      const name = String(b.name || '').trim();
      if (!name) return fail('Falta el nombre');
      const max = await env.DB.prepare(`SELECT COALESCE(MAX(sort),0)+1 AS n FROM categories`).first();
      await env.DB.prepare(`INSERT INTO categories (name, sort) VALUES (?, ?)`).bind(name, max.n).run();
      return json({ ok: true });
    }
    if (method === 'PUT' && id) {
      await env.DB.prepare(`UPDATE categories SET name=COALESCE(?, name), sort=COALESCE(?, sort), active=COALESCE(?, active) WHERE id=?`)
        .bind(b.name ?? null, b.sort ?? null, b.active === undefined ? null : b.active ? 1 : 0, Number(id)).run();
      return json({ ok: true });
    }
    if (method === 'DELETE' && id) {
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM products WHERE category_id=?`).bind(Number(id)).first();
      if (n.n) return fail('Primero mové o borrá los platos de esta categoría');
      await env.DB.prepare(`DELETE FROM categories WHERE id=?`).bind(Number(id)).run();
      return json({ ok: true });
    }
  }

  if (what === 'product') {
    const b = method === 'DELETE' ? {} : await readBody(req);
    const clean = () => {
      const name = String(b.name || '').trim();
      if (!name) throw new Error('Falta el nombre');
      const price = Math.round(Number(b.price));
      if (!(price >= 0)) throw new Error('Precio inválido');
      const options = Array.isArray(b.options) ? b.options : [];
      for (const gr of options) {
        if (!gr.id || !gr.name || !['single', 'multi'].includes(gr.type) || !Array.isArray(gr.options) || !gr.options.length) throw new Error('Revisá las opciones: cada grupo necesita nombre y al menos una opción');
      }
      return [Number(b.category_id), name, String(b.description || ''), price, String(b.image || ''), b.active === false ? 0 : 1, JSON.stringify(options), String(b.tag || ''), String(b.hint || '').slice(0, 120)];
    };
    try {
      if (method === 'POST') {
        const v = clean();
        const max = await env.DB.prepare(`SELECT COALESCE(MAX(sort),0)+1 AS n FROM products`).first();
        await env.DB.prepare(`INSERT INTO products (category_id, name, description, price, image, active, options, tag, hint, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...v, max.n).run();
        return json({ ok: true });
      }
      if (method === 'PUT' && id) {
        if (Object.keys(b).length === 1 && 'active' in b) {
          await env.DB.prepare(`UPDATE products SET active=? WHERE id=?`).bind(b.active ? 1 : 0, Number(id)).run();
          return json({ ok: true });
        }
        const v = clean();
        await env.DB.prepare(`UPDATE products SET category_id=?, name=?, description=?, price=?, image=?, active=?, options=?, tag=?, hint=? WHERE id=?`).bind(...v, Number(id)).run();
        return json({ ok: true });
      }
      if (method === 'DELETE' && id) {
        await env.DB.prepare(`DELETE FROM products WHERE id=?`).bind(Number(id)).run();
        return json({ ok: true });
      }
    } catch (e) {
      return fail(e.message);
    }
  }

  if (what === 'image' && method === 'POST') {
    const b = await readBody(req);
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(b.data || ''));
    if (!m) return fail('Imagen inválida');
    if (m[2].length > 1_500_000) return fail('La imagen es muy pesada');
    const r = await env.DB.prepare(`INSERT INTO images (mime, data) VALUES (?, ?)`).bind(m[1], m[2]).run();
    return json({ url: `/api/img/${r.meta.last_row_id}` });
  }

  if (what === 'tables') {
    if (method === 'GET') return json((await env.DB.prepare(`SELECT * FROM mesas ORDER BY number`).all()).results);
    if (method === 'PUT') {
      const b = await readBody(req);
      const count = Math.floor(Number(b.count));
      if (!(count >= 1 && count <= 200)) return fail('Entre 1 y 200 mesas');
      const stmts = [env.DB.prepare(`UPDATE mesas SET active=0 WHERE number > ?`).bind(count), env.DB.prepare(`UPDATE mesas SET active=1 WHERE number <= ?`).bind(count)];
      for (let n = 1; n <= count; n++) stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO mesas (number) VALUES (?)`).bind(n));
      await env.DB.batch(stmts);
      return json({ ok: true });
    }
  }

  if (what === 'customers' && method === 'GET') {
    const q = `%${(url.searchParams.get('q') || '').trim()}%`;
    const rows = (await env.DB.prepare(`SELECT id, name, phone, visits, total_spent, last_visit_date, reward_available, rewards_used, marketing, created_at, sample, birthday FROM customers WHERE name LIKE ? OR phone LIKE ? ORDER BY COALESCE(last_visit_date, '') DESC, id DESC LIMIT 500`).bind(q, q).all()).results;
    return json(rows);
  }

  if (what === 'customer' && id) {
    if (method === 'GET') {
      const c = await env.DB.prepare(`SELECT * FROM customers WHERE id=?`).bind(Number(id)).first();
      if (!c) return fail('No encontrado', 404);
      const orders = (await env.DB.prepare(`SELECT * FROM orders WHERE customer_id=? ORDER BY id DESC LIMIT 50`).bind(c.id).all()).results.map(shapeOrder);
      const messages = (await env.DB.prepare(`SELECT * FROM messages WHERE customer_id=? ORDER BY send_at DESC LIMIT 50`).bind(c.id).all()).results;
      const reservations = (await env.DB.prepare(`SELECT * FROM reservations WHERE customer_id=? ORDER BY date DESC, time DESC LIMIT 20`).bind(c.id).all()).results;
      delete c.token;
      return json({ ...c, orders, messages, reservations });
    }
    if (method === 'PUT') {
      const b = await readBody(req);
      if (b.reward_available !== undefined) await env.DB.prepare(`UPDATE customers SET reward_available=? WHERE id=?`).bind(b.reward_available ? 1 : 0, Number(id)).run();
      if (b.marketing !== undefined) await env.DB.prepare(`UPDATE customers SET marketing=? WHERE id=?`).bind(b.marketing ? 1 : 0, Number(id)).run();
      return json({ ok: true });
    }
  }

  if (what === 'messages') {
    if (method === 'GET' && !id) {
      const rows = (await env.DB.prepare(`SELECT m.*, COALESCE(c.name, NULLIF(m.to_name, '')) AS customer_name, c.sample AS sample, (SELECT COALESCE(SUM(total),0) FROM orders WHERE via_message=m.id AND via_kind='seguro' AND status != 'cancelado') AS back_sure, (SELECT COALESCE(SUM(total),0) FROM orders WHERE via_message=m.id AND via_kind='probable' AND status != 'cancelado') AS back_maybe FROM messages m LEFT JOIN customers c ON c.id=m.customer_id ORDER BY CASE WHEN m.status IN ('programado','enviando') THEN 0 ELSE 1 END, CASE WHEN m.status IN ('programado','enviando') THEN m.send_at END ASC, COALESCE(m.sent_at, m.send_at) DESC LIMIT 300`).all()).results;
      return json(rows);
    }
    if (method === 'POST' && id && action === 'now') {
      await env.DB.prepare(`UPDATE messages SET send_at=?, status='programado', error='' WHERE id=? AND status IN ('programado','error')`).bind(nowIso(), Number(id)).run();
      await processQueue(env, true);
      const m = await env.DB.prepare(`SELECT status, error FROM messages WHERE id=?`).bind(Number(id)).first();
      return json(m || {});
    }
    if (method === 'POST' && id && action === 'cancel') {
      await env.DB.prepare(`UPDATE messages SET status='cancelado' WHERE id=? AND status IN ('programado','error')`).bind(Number(id)).run();
      return json({ ok: true });
    }
  }

  if (what === 'campaign' && method === 'GET') {
    const s = await getSettings(env, ['alerts']);
    const sample = await env.DB.prepare(`SELECT COUNT(*) AS n FROM customers WHERE sample=1`).first();
    const real = (await env.DB.prepare(`SELECT id, name, phone, visits, marketing FROM customers WHERE sample=0 ORDER BY name LIMIT 1000`).all()).results;
    return json({ sample: sample.n, customers: real, contacts: s.alerts?.contacts || [] });
  }

  if (what === 'campaign' && method === 'POST') {
    const b = await readBody(req);
    const text = String(b.text || '').trim();
    if (text.length < 5) return fail('Escribí el mensaje');
    const s = await getSettings(env);
    const people = [];
    if (b.mode === 'personas') {
      const ids = (Array.isArray(b.customerIds) ? b.customerIds : []).map(Number).filter(Boolean).slice(0, 1000);
      for (let k = 0; k < ids.length; k += 90) {
        const part = ids.slice(k, k + 90);
        const rows = (await env.DB.prepare(`SELECT * FROM customers WHERE sample=0 AND id IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results;
        people.push(...rows);
      }
      for (const x of Array.isArray(b.others) ? b.others.slice(0, 50) : []) {
        const phone = normPhone(x.phone);
        if (!phone || isSample(phone)) continue;
        people.push({ id: null, name: String(x.name || '').trim() || 'Cliente', phone, visits: 0, reward_available: 0 });
      }
    } else {
      const seg = String(b.segment || 'todos');
      let where = 'marketing=1 AND sample=0';
      if (seg === 'frecuentes') where += ' AND visits >= 3';
      if (seg === 'inactivos') where += ` AND (last_visit_date IS NULL OR last_visit_date < '${new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)}')`;
      if (seg === 'premio') where += ' AND reward_available=1';
      if (seg === 'nuevos') where += ' AND visits <= 1';
      people.push(...(await env.DB.prepare(`SELECT * FROM customers WHERE ${where} LIMIT 1000`).all()).results);
    }
    const seen = new Set();
    const list = people.filter((p) => !isSample(p.phone) && !seen.has(p.phone) && seen.add(p.phone));
    const stmts = [];
    const ts = nowIso();
    for (const c of list) {
      const code = newCode();
      const body = renderTemplate(text, await messageVars(env, s, c, { code }));
      stmts.push(env.DB.prepare(`INSERT INTO messages (customer_id, phone, kind, body, send_at, status, created_at, code, to_name) VALUES (?, ?, 'campana', ?, ?, 'programado', ?, ?, ?)`)
        .bind(c.id, c.phone, body, ts, ts, code, c.name || ''));
    }
    for (let k = 0; k < stmts.length; k += 50) await env.DB.batch(stmts.slice(k, k + 50));
    await processQueue(env, true);
    const sent = list.length ? (await env.DB.prepare(`SELECT COUNT(*) AS n FROM messages WHERE kind='campana' AND created_at=? AND status='enviado'`).bind(ts).first()).n : 0;
    return json({ count: list.length, sent });
  }

  // Mostrar en vivo: manda al instante un ejemplo real de cada mensaje.
  if (what === 'demo' && method === 'POST') {
    const b = await readBody(req);
    const s = await getSettings(env);
    let phone = normPhone(b.phone);
    if (!phone && s.whatsapp.mode === 'chatwoot') phone = 'chatwoot';
    if (!phone) return fail('Elegí a qué celular mandarlo');
    if (isSample(phone)) return fail('Ese número es de muestra y nunca recibe mensajes');
    const name = String(b.name || '').trim() || 'Cliente';
    try {
      const { body, code } = await demoMessage(env, s, String(b.kind), name);
      await sendWhatsApp(s.whatsapp, phone, body);
      await env.DB.prepare(`INSERT INTO messages (customer_id, phone, kind, body, send_at, status, sent_at, created_at, code, to_name, demo) VALUES (NULL, ?, ?, ?, ?, 'enviado', ?, ?, ?, ?, 1)`)
        .bind(phone, b.kind === 'resena' ? 'resena' : 'demo', body, nowIso(), nowIso(), nowIso(), code, name).run();
      return json({ ok: true, body });
    } catch (e) {
      return fail(e.message);
    }
  }

  if (what === 'reviews' && method === 'GET') {
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const rows = (await env.DB.prepare(`SELECT r.*, c.name AS customer_name, c.phone AS customer_phone, m.to_name FROM reviews r LEFT JOIN customers c ON c.id=r.customer_id LEFT JOIN messages m ON m.id=r.message_id WHERE r.demo=0 ORDER BY r.created_at DESC LIMIT 300`).all()).results;
    const q = (sql) => env.DB.prepare(sql).bind(since).first();
    const sent = await q(`SELECT COUNT(*) AS n, SUM(CASE WHEN opened_at IS NOT NULL THEN 1 ELSE 0 END) AS opened FROM messages WHERE kind='resena' AND status='enviado' AND demo=0 AND sent_at >= ?`);
    const rated = await q(`SELECT COUNT(*) AS n, SUM(CASE WHEN r.stars >= 4 THEN 1 ELSE 0 END) AS good, SUM(CASE WHEN r.google_at IS NOT NULL THEN 1 ELSE 0 END) AS google FROM reviews r JOIN messages m ON m.id=r.message_id WHERE r.demo=0 AND m.sent_at >= ?`);
    const all = await env.DB.prepare(`SELECT COUNT(*) AS n, AVG(stars) AS avg FROM reviews WHERE demo=0`).first();
    return json({ rows, funnel: { sent: sent.n || 0, opened: sent.opened || 0, rated: rated.n || 0, good: rated.good || 0, google: rated.google || 0 }, total: all.n, avg: all.avg || 0 });
  }

  if (what === 'whatsapp') {
    const s = await getSettings(env, ['whatsapp', 'restaurant']);
    if (id === 'status' && method === 'GET') return json(await whatsappState(s.whatsapp));
    if (id === 'test' && method === 'POST') {
      const b = await readBody(req);
      const phone = normPhone(b.phone) || (s.whatsapp.mode === 'chatwoot' ? 'chatwoot' : null);
      if (!phone) return fail('Número inválido');
      try {
        await sendWhatsApp(s.whatsapp, phone, String(b.text || `Prueba de ${s.restaurant.name}: la conexión de WhatsApp funciona.`));
        await env.DB.prepare(`INSERT INTO messages (customer_id, phone, kind, body, send_at, status, sent_at, created_at) VALUES (NULL, ?, 'prueba', ?, ?, 'enviado', ?, ?)`)
          .bind(phone, String(b.text || 'Prueba de conexión'), nowIso(), nowIso(), nowIso()).run();
        return json({ ok: true });
      } catch (e) {
        return fail(e.message);
      }
    }
  }

  if (what === 'orders' && method === 'GET') {
    const date = url.searchParams.get('date');
    const s = await getSettings(env, ['restaurant']);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : localDate(s.restaurant.timezone);
    // Rango del día local en UTC (Argentina no tiene horario de verano; se calcula igual para cualquier zona).
    const start = zonedStart(d, s.restaurant.timezone);
    const end = new Date(new Date(start).getTime() + 86400000).toISOString();
    const rows = (await env.DB.prepare(`SELECT o.*, c.name AS customer_name FROM orders o LEFT JOIN customers c ON c.id=o.customer_id WHERE o.created_at >= ? AND o.created_at < ? ORDER BY o.id DESC`).bind(start, end).all()).results.map(shapeOrder);
    return json({ date: d, orders: rows });
  }

  if (what === 'stats' && method === 'GET') {
    const s = await getSettings(env, ['restaurant']);
    const tz = s.restaurant.timezone;
    const today = localDate(tz);
    const start = zonedStart(today, tz);
    const weekStart = new Date(new Date(start).getTime() - 6 * 86400000).toISOString();
    const q = (sql, ...b) => env.DB.prepare(sql).bind(...b).first();
    const todayS = await q(`SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM orders WHERE created_at >= ? AND status != 'cancelado'`, start);
    const weekS = await q(`SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM orders WHERE created_at >= ? AND status != 'cancelado'`, weekStart);
    const customers = await q(`SELECT COUNT(*) AS n, SUM(CASE WHEN visits >= 2 THEN 1 ELSE 0 END) AS recurrentes, SUM(reward_available) AS premios FROM customers WHERE 1=?`, 1);
    const msgs = await q(`SELECT SUM(CASE WHEN status='enviado' THEN 1 ELSE 0 END) AS enviados, SUM(CASE WHEN status='programado' THEN 1 ELSE 0 END) AS programados, SUM(CASE WHEN kind='resena' AND status='enviado' THEN 1 ELSE 0 END) AS resenas FROM messages WHERE 1=?`, 1);
    const byType = (await env.DB.prepare(`SELECT type, COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM orders WHERE created_at >= ? AND status != 'cancelado' GROUP BY type`).bind(weekStart).all()).results;
    const days = (await env.DB.prepare(`SELECT created_at, total FROM orders WHERE created_at >= ? AND status != 'cancelado'`).bind(weekStart).all()).results;
    const perDay = {};
    for (let i = 6; i >= 0; i--) perDay[localDate(tz, new Date(new Date(start).getTime() - i * 86400000 + 43200000))] = 0;
    for (const o of days) { const k = localDate(tz, new Date(o.created_at)); if (k in perDay) perDay[k] += o.total; }
    const top = (await env.DB.prepare(`SELECT items FROM orders WHERE created_at >= ? AND status != 'cancelado'`).bind(weekStart).all()).results;
    const count = {};
    for (const o of top) for (const it of JSON.parse(o.items)) count[it.name] = (count[it.name] || 0) + it.qty;
    const topItems = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, qty }));
    const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
    const wa = (await env.DB.prepare(`SELECT via_kind, COUNT(DISTINCT customer_id) AS clientes, COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM orders WHERE via_message IS NOT NULL AND created_at >= ? AND status != 'cancelado' GROUP BY via_kind`).bind(since30).all()).results;
    const all30 = await q(`SELECT COALESCE(SUM(total),0) AS total FROM orders WHERE created_at >= ? AND status != 'cancelado'`, since30);
    const waAll = await q(`SELECT COUNT(DISTINCT customer_id) AS clientes FROM orders WHERE via_message IS NOT NULL AND created_at >= ? AND status != 'cancelado'`, since30);
    const sample = await q(`SELECT COUNT(*) AS n FROM customers WHERE sample=?`, 1);
    const monthStart = zonedStart(today.slice(0, 8) + '01', tz);
    const monthS = await q(`SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total, COALESCE(SUM(tip),0) AS tips FROM orders WHERE created_at >= ? AND status != 'cancelado'`, monthStart);
    const hrs = (await env.DB.prepare(`SELECT created_at FROM orders WHERE created_at >= ? AND status != 'cancelado'`).bind(since30).all()).results;
    const peak = {};
    for (const o of hrs) { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(o.created_at))); peak[h] = (peak[h] || 0) + 1; }
    return json({ month: monthS, peak, today: todayS, week: weekS, customers, messages: msgs, byType, perDay, topItems, sample: sample.n, whatsapp: { byKind: wa, clientes: waAll.clientes || 0, total30: all30.total } });
  }

  return fail('No encontrado', 404);
}

function zonedStart(dateStr, tz) {
  // Busca el instante UTC en que empieza el día local.
  const guess = new Date(dateStr + 'T00:00:00Z');
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(guess);
  const v = (t) => Number(p.find((x) => x.type === t).value);
  const asLocal = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'));
  const offset = asLocal - guess.getTime();
  return new Date(guess.getTime() - offset).toISOString();
}

/* ---------- Entrada ---------- */

let knownOrigin = null;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      await ensureDb(env);
      if (knownOrigin !== url.origin && !/localhost|127.0.0.1/.test(url.hostname)) {
        knownOrigin = url.origin;
        ctx.waitUntil(setSetting(env, 'origin', url.origin));
      }
      const parts = url.pathname.split('/').filter(Boolean);
      parts.unshift('');
      if (parts[2] === 'img' && parts[3]) {
        const img = await env.DB.prepare(`SELECT mime, data FROM images WHERE id=?`).bind(Number(parts[3])).first();
        if (!img) return new Response('No encontrado', { status: 404 });
        const bin = Uint8Array.from(atob(img.data), (ch) => ch.charCodeAt(0));
        return new Response(bin, { headers: { 'content-type': img.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
      }
      if (parts[2] === 'public') return await publicRoutes(req, env, url, parts, ctx);
      if (parts[2] === 'staff') return await staffRoutes(req, env, url, parts, ctx);
      return fail('No encontrado', 404);
    } catch (e) {
      console.error(e);
      return fail('Error del servidor. Probá de nuevo.', 500);
    }
  },
  async scheduled(event, env, ctx) {
    await ensureDb(env);
    ctx.waitUntil(dailyJobs(env).catch((e) => console.error(e)).then(() => processQueue(env, true)));
  },
};
