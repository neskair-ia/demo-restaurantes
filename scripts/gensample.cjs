const fs = require('fs');
const menu = JSON.parse(fs.readFileSync(process.cwd() + '/livemenu.json', 'utf8'));
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const q = (s) => s == null ? 'NULL' : typeof s === 'number' ? String(s) : `'${String(s).replace(/'/g, "''")}'`;
const hex = (n) => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
const NOW = Date.parse('2026-12-14T23:00:00Z');
const DAY = 864e5;
const iso = (t) => new Date(t).toISOString();
const names = ['Martina Gómez','Juan Pérez','Sofía Fernández','Mateo Rodríguez','Valentina López','Santiago Díaz','Camila Martínez','Benjamín Romero','Lucía Sosa','Tomás Álvarez','Julieta Torres','Facundo Ruiz','Agustina Ramírez','Nicolás Flores','Florencia Acosta','Lautaro Benítez','Micaela Medina','Joaquín Herrera','Carolina Suárez','Franco Aguirre','Rocío Pereyra','Ignacio Castro','Paula Giménez','Federico Molina','Antonella Silva','Gonzalo Rojas','Belén Ortiz','Diego Núñez','Milagros Luna','Ezequiel Cabrera'];
const P = menu.products;
const mains = P.filter((p) => /Principales|Pastas|Parrilla|Minutas/i.test(p.category || ''));
const sql = ['DELETE FROM reviews', 'DELETE FROM messages', 'DELETE FROM calls', 'DELETE FROM orders', 'DELETE FROM reservations', 'DELETE FROM customers',
  "DELETE FROM sqlite_sequence WHERE name IN ('reviews','messages','calls','orders','reservations','customers')"];
const custs = names.map((n, i) => ({ id: i + 1, name: n, phone: '549000' + String(1100000 + i * 3713).padStart(7, '0'), created: NOW - (40 + rnd() * 110) * DAY, orders: [] }));
let oid = 0, mid = 0, rid = 0, rvid = 0;
const msgs = [], orders = [], resv = [], revs = [];
const addMsg = (c, kind, t, body, extra = {}) => { const m = { id: ++mid, c, kind, t, body, code: hex(12), status: 'enviado', opened: null, ...extra }; msgs.push(m); return m; };
// ~180 pedidos
for (let k = 0; k < 182; k++) {
  const c = custs[Math.floor(Math.pow(rnd(), 1.6) * custs.length)];
  const t = Math.max(c.created + DAY * rnd() * 3, NOW - rnd() * 120 * DAY);
  const hour = rnd() < 0.45 ? 13 + rnd() * 2 : 20.5 + rnd() * 2.5;
  const d = new Date(t); d.setUTCHours(Math.floor(hour) + 3, Math.floor((hour % 1) * 60));
  const items = []; const n = 1 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) { const p = i === 0 && mains.length ? pick(mains) : pick(P); const qty = 1 + (rnd() < 0.2 ? 1 : 0); items.push({ productId: p.id, name: p.name, qty, unit: p.price, options: [], note: '', total: p.price * qty }); }
  const sub = items.reduce((a, b) => a + b.total, 0);
  const type = rnd() < 0.6 ? 'mesa' : rnd() < 0.6 ? 'retiro' : 'delivery';
  const fee = type === 'delivery' ? 1500 : 0;
  orders.push({ id: ++oid, c, t: d.getTime(), type, table: type === 'mesa' ? 1 + Math.floor(rnd() * 12) : null, items, sub, fee, total: sub + fee, via: null });
}
orders.sort((a, b) => a.t - b.t); orders.forEach((o, i) => (o.id = i + 1)); oid = orders.length;
// mensajes después de cada pedido: reseña y, a algunos, volvé/fidelidad/cumple; atribución ~1/3
const praise = ['Pedir desde la mesa con el QR es lo más, cero espera.', 'Me encantó que me avise por WhatsApp cuando estaba listo.', 'Pagué desde el celular y me fui sin esperar la cuenta. Genial.', 'La milanesa napolitana, una locura. Volvemos seguro.', 'Muy rica la comida y la atención de diez.', 'Reservé por la app en un minuto, súper práctico.', 'Las empanadas tremendas. El sistema para pedir, comodísimo.', 'Todo excelente, el vacío en su punto.', ''];
const meh = ['Rico pero tardó un poco la comida.', 'Las papas llegaron frías.', 'Mucho ruido el sábado, la comida bien.'];
for (const o of orders) {
  if (rnd() < 0.55) {
    const m = addMsg(o.c, 'resena', o.t + 90 * 60000, `Hola ${o.c.name.split(' ')[0]}, gracias por venir a Don Tito. ¿Cómo estuvo todo? Calificanos en un toque: /opinar/`);
    if (rnd() < 0.7) { m.opened = m.t + rnd() * 3 * 3600000;
      if (rnd() < 0.85) { const stars = rnd() < 0.82 ? (rnd() < 0.65 ? 5 : 4) : (rnd() < 0.6 ? 3 : 2); revs.push({ id: ++rvid, c: o.c, m: m.id, stars, comment: stars >= 4 ? pick(praise) : pick(meh), google: stars >= 4 && rnd() < 0.6 ? m.opened + 60000 : null, t: m.opened + 30000 }); } }
  }
  if (rnd() < 0.5) {
    const kind = pick(['vuelta', 'vuelta', 'fidelidad', 'campana', 'cumple']);
    const txt = { vuelta: 'Hola {n}, ¿cómo andás? Hoy en Don Tito: 2x1 en pastas. Te esperamos. Pedí o reservá acá: /?m=', fidelidad: '{n}, ya sumaste 5 visitas en Don Tito. Tu próxima visita tiene 10% de descuento: /?m=', campana: 'Hola {n}, este finde hay vacío a la parrilla con papas a $19.900. Pedí acá: /?m=', cumple: '¡Feliz cumpleaños, {n}! En Don Tito te regalamos el postre este mes: /?m=' }[kind];
    const m = addMsg(o.c, kind, o.t + (5 + rnd() * 20) * DAY, txt.replace('{n}', o.c.name.split(' ')[0]));
    if (m.t > NOW) { m.status = 'programado'; continue; }
    m.body += m.code;
    if (rnd() < 0.55) m.opened = m.t + rnd() * 6 * 3600000;
    const next = orders.find((x) => x.c === o.c && x.t > m.t && x.t < m.t + 14 * DAY && !x.via);
    if (next) next.via = { id: m.id, kind: m.opened && next.t - m.opened < 2 * DAY ? 'seguro' : 'probable' };
  }
}
// completar atribución hasta ~1/3 de ventas
const totalAll = orders.reduce((a, o) => a + o.total, 0);
for (const o of orders) {
  if (orders.filter((x) => x.via).reduce((a, x) => a + x.total, 0) > totalAll / 3) break;
  if (o.via || o.t < NOW - 110 * DAY) continue;
  const m = addMsg(o.c, 'vuelta', o.t - (1 + rnd() * 3) * DAY, `Hola ${o.c.name.split(' ')[0]}, te extrañamos en Don Tito. Pedí o reservá acá: /?m=`);
  m.body += m.code; m.opened = o.t - 3600000; o.via = { id: m.id, kind: 'seguro' };
}
// reservas pasadas y próximas
for (let k = 0; k < 40; k++) {
  const c = pick(custs); const past = k < 28;
  const day = past ? NOW - (1 + rnd() * 90) * DAY : NOW + (k - 27) * DAY * 0.7;
  const date = new Date(day - 3 * 3600000).toISOString().slice(0, 10);
  const time = pick(['13:00', '13:30', '20:30', '21:00', '21:30', '22:00']);
  resv.push({ id: ++rid, c, date, time, people: 2 + Math.floor(rnd() * 5), status: past ? (rnd() < 0.9 ? 'llego' : 'cancelada') : 'confirmada', code: hex(12), t: day - 3 * DAY });
}
for (const r of resv.filter((r) => r.status === 'confirmada')) addMsg(r.c, 'recordatorio', Date.parse(r.date + 'T13:00:00Z'), `Hola ${r.c.name.split(' ')[0]}, te esperamos hoy a las ${r.time} en Don Tito. Si no podés venir, liberá la mesa acá: /reserva/${r.code}`, { status: 'programado', ref: r.id });
// clientes
for (const c of custs) {
  const os = orders.filter((o) => o.c === c);
  c.visits = os.length; c.spent = os.reduce((a, o) => a + o.total, 0);
  c.last = os.length ? new Date(os.at(-1).t - 3 * 3600000).toISOString().slice(0, 10) : null;
  c.bday = `${String(1 + Math.floor(rnd() * 12)).padStart(2, '0')}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`;
  sql.push(`INSERT INTO customers (id,name,phone,token,marketing,visits,total_spent,last_visit_date,reward_available,rewards_used,created_at,birthday,sample) VALUES (${c.id},${q(c.name)},${q(c.phone)},${q(hex(32))},1,${c.visits},${c.spent},${q(c.last)},${c.visits >= 5 && rnd() < 0.4 ? 1 : 0},${c.visits >= 6 ? 1 : 0},${q(iso(c.created))},${q(rnd() < 0.6 ? c.bday : null)},1)`);
}
for (const o of orders) sql.push(`INSERT INTO orders (id,customer_id,type,table_number,address,items,subtotal,discount,delivery_fee,total,payment_method,payment_status,status,created_at,updated_at,via_message,via_kind) VALUES (${o.id},${o.c.id},${q(o.type)},${q(o.table)},${q(o.type === 'delivery' ? 'Av. Rivadavia ' + (1000 + Math.floor(rnd() * 8000)) : '')},${q(JSON.stringify(o.items))},${o.sub},0,${o.fee},${o.total},'mercadopago','aprobado','entregado',${q(iso(o.t))},${q(iso(o.t + 40 * 60000))},${o.via ? o.via.id : 'NULL'},${q(o.via ? o.via.kind : '')})`);
for (const r of resv) sql.push(`INSERT INTO reservations (id,customer_id,date,time,people,status,created_at,code) VALUES (${r.id},${r.c.id},${q(r.date)},${q(r.time)},${r.people},${q(r.status)},${q(iso(r.t))},${q(r.code)})`);
for (const m of msgs) { if (m.kind === 'resena') m.body += m.code; sql.push(`INSERT INTO messages (id,customer_id,phone,kind,body,send_at,status,sent_at,created_at,code,opened_at,to_name,ref_id) VALUES (${m.id},${m.c.id},${q(m.c.phone)},${q(m.kind)},${q(m.body)},${q(iso(m.t))},${q(m.status)},${m.status === 'enviado' ? q(iso(m.t)) : 'NULL'},${q(iso(m.t - 60000))},${q(m.code)},${q(m.opened ? iso(m.opened) : null)},${q(m.c.name)},${m.ref || 'NULL'})`); }
for (const r of revs) sql.push(`INSERT INTO reviews (id,customer_id,message_id,stars,comment,google_at,created_at) VALUES (${r.id},${r.c.id},${r.m},${r.stars},${q(r.comment)},${q(r.google ? iso(r.google) : null)},${q(iso(r.t))})`);
fs.writeFileSync(process.cwd() + '/sample.sql', sql.join(';\n') + ';\n');
const via = orders.filter((o) => o.via).reduce((a, o) => a + o.total, 0);
console.log({ clientes: custs.length, pedidos: orders.length, reservas: resv.length, mensajes: msgs.length, programados: msgs.filter((m) => m.status === 'programado').length, opiniones: revs.length, buenas: revs.filter((r) => r.stars >= 4).length, atribuido: Math.round(via / totalAll * 100) + '%' });
