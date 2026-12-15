import fs from 'node:fs';
const A = process.argv[2] || 'http://127.0.0.1:8787';
const LOG = 'wa.log'; const PH = '54911' + String(Date.now()).slice(-8);
const j = async (p, o = {}) => { const r = await fetch(A + p, { method: o.m || 'GET', headers: { 'content-type': 'application/json', ...(o.t ? { authorization: 'Bearer ' + o.t } : {}) }, body: o.b ? JSON.stringify(o.b) : undefined }); return { s: r.status, d: await r.json().catch(() => null) }; };
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const sent = () => fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.u.includes('sendText')).map((x) => JSON.parse(x.b)) : [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const adm = (await j('/api/staff/login', { m: 'POST', b: { pin: '1234' } })).d.token;
const mozo = (await j('/api/staff/login', { m: 'POST', b: { pin: '0000' } })).d.token;
const set0 = (await j('/api/staff/settings', { t: adm })).d;
await j('/api/staff/settings', { m: 'PUT', t: adm, b: { whatsapp: { mode: 'evolution', url: 'http://127.0.0.1:9911', instance: 'dontito', apikey: 'k', version: 'v2' }, alerts: { contacts: [{ name: 'Giuliano', phone: '5491111111111' }, { name: 'Dueño', phone: '5491122222222' }] }, automations: { ...set0.automations, demo: true } } });
let r = await j('/api/staff/settings', { m: 'PUT', t: adm, b: { alerts: { contacts: [{ name: 'X', phone: '5490001234567' }] } } });
ok(r.s === 400, 'no deja cargar un número de muestra en avisos');

// Bloqueo de muestra
const smp = (await j('/api/public/customer', { m: 'POST', b: { name: 'Muestra Uno', phone: '5490001112223' } })).d;
const menu = (await j('/api/public/menu')).d;
ok(menu.products.some((p) => p.name === 'Choripán') && menu.products.find((p) => p.name === 'Choripán').image, 'platos nuevos con foto');
ok(menu.products.find((p) => p.name.startsWith('Bife')).hint.includes('grasa'), 'aclaración con ejemplo propio');
ok(menu.products.find((p) => p.name === 'Rabas').name_en === 'Fried calamari', 'nombre en inglés');
const rabas = menu.products.find((p) => p.name === 'Rabas');
const before = sent().length;
r = await j('/api/public/order', { m: 'POST', b: { token: smp.token, type: 'retiro', items: [{ productId: rabas.id, qty: 1, options: {} }] } });
await wait(1500);
ok(r.s === 200 && sent().length === before, 'cliente de muestra: pedido sí, WhatsApp no');
const msgs = (await j('/api/staff/messages', { t: adm })).d;
ok(msgs.some((m) => m.phone === '5490001112223' && m.status === 'omitido'), 'queda como omitido en el historial');

// Pedido confirmado y listo
const me = (await j('/api/public/customer', { m: 'POST', b: { name: 'Lucía Test', phone: PH, birthday: '05-20' } })).d;
ok(me.birthday === '05-20', 'guarda el cumpleaños');
r = await j('/api/public/order', { m: 'POST', b: { token: me.token, type: 'retiro', items: [{ productId: rabas.id, qty: 1, options: {} }] } });
await wait(1500);
let last = sent().filter((x) => x.number === PH);
ok(last.some((x) => x.text.includes(`#${r.d.id}`) && x.text.includes('/pedido/')), 'llega pedido confirmado');
await j(`/api/staff/order/${r.d.id}`, { m: 'PATCH', t: mozo, b: { status: 'listo' } });
await wait(1500);
last = sent().filter((x) => x.number === PH);
ok(last.some((x) => x.text.includes('ya está listo')), 'llega pedido listo');

// Agotados en vivo
await j(`/api/staff/stock/${rabas.id}`, { m: 'PUT', t: mozo, b: { sold_out: true } });
let st = (await j('/api/public/stock')).d.ids;
ok(!st.includes(rabas.id), 'el mozo marca agotado y sale de la carta');
r = await j('/api/public/order', { m: 'POST', b: { token: me.token, type: 'retiro', items: [{ productId: rabas.id, qty: 1, options: {} }] } });
ok(r.s === 400 && /agotó/.test(r.d.error), 'no se puede pedir un agotado');
await j(`/api/staff/stock/${rabas.id}`, { m: 'PUT', t: mozo, b: { sold_out: false } });

// Reserva: confirmación, recordatorio y cancelación con aviso a la lista
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const slots = (await j('/api/public/slots?date=' + tomorrow)).d.slots;
r = await j('/api/public/reservation', { m: 'POST', b: { token: me.token, reservation: { date: tomorrow, time: slots[0], people: 4 } } });
await wait(1500);
last = sent().filter((x) => x.number === PH);
const conf = last.findLast((x) => x.text.includes('quedó confirmada'));
ok(!!conf, 'llega confirmación de reserva');
const code = /\/reserva\/(\w+)/.exec(conf?.text || '')?.[1];
ok((await j('/api/public/res/' + code)).d.status === 'confirmada', 'el link de la reserva funciona');
const nOwner = sent().filter((x) => ['5491111111111', '5491122222222'].includes(x.number)).length;
r = await j(`/api/public/res/${code}/cancel`, { m: 'POST' });
await wait(1500);
const owners = sent().filter((x) => ['5491111111111', '5491122222222'].includes(x.number));
ok(r.d.status === 'cancelada' && owners.length - nOwner === 2 && owners.at(-1).text.includes('canceló'), 'cancelación: aviso a las 2 personas de la lista');

// Reseña con estrellas
const o2 = (await j('/api/public/order', { m: 'POST', b: { token: me.token, type: 'mesa', table: 3, items: [{ productId: rabas.id, qty: 1, options: {} }] } })).d;
await j(`/api/staff/order/${o2.id}`, { m: 'PATCH', t: mozo, b: { status: 'entregado' } });
let rm = (await j('/api/staff/messages', { t: adm })).d.find((m) => m.kind === 'resena' && m.phone === PH);
await j(`/api/staff/messages/${rm.id}/now`, { m: 'POST', t: adm });
const rtxt = sent().filter((x) => x.number === PH).findLast((x) => x.text.includes('/opinar/'));
ok(!!rtxt, 'pedido de reseña con link para calificar');
const rcode = /\/opinar\/(\w+)/.exec(rtxt.text)[1];
const op = (await j('/api/public/op/' + rcode)).d;
ok(op.name === 'Lucía' && op.stars === 0, 'página de calificación');
r = await j('/api/public/op/' + rcode, { m: 'POST', b: { stars: 2, comment: 'Tardó mucho la comida' } });
ok(r.d.google === null, 'con 2 estrellas no manda a Google');
const rv = (await j('/api/staff/reviews', { t: adm })).d;
ok(rv.rows.some((x) => x.comment === 'Tardó mucho la comida') && rv.funnel.sent >= 1 && rv.funnel.opened >= 1 && rv.funnel.rated >= 1, 'opinión y embudo en el panel');
const q = (await j('/api/staff/messages', { t: adm })).d.filter((m) => m.kind === 'queja' && m.body.includes('Tardó') && m.status === 'programado');
ok(q.length === 2 && q.every((m) => m.status === 'programado' && new Date(m.send_at) - Date.now() > 60000), 'la queja al dueño queda para los 2 minutos');

// Vino por el mensaje
const vuelta = (await j('/api/staff/messages', { t: adm })).d.find((m) => m.kind === 'vuelta' && m.phone === PH);
await j(`/api/staff/messages/${vuelta.id}/now`, { m: 'POST', t: adm });
const vcode = /\?m=(\w+)/.exec(sent().filter((x) => x.number === PH).at(-1).text)?.[1];
ok(!!vcode, 'el mensaje de volver trae link propio a la carta');
await j('/api/public/open', { m: 'POST', b: { code: vcode } });
r = await j('/api/public/order', { m: 'POST', b: { token: me.token, type: 'retiro', via: vcode, items: [{ productId: rabas.id, qty: 2, options: {} }] } });
const hist = (await j('/api/staff/messages', { t: adm })).d.find((m) => m.code === vcode);
ok(hist.opened_at && hist.back_sure > 0, 'historial: abrió el link y volvió a comprar (seguro)');
const st2 = (await j('/api/staff/stats', { t: adm })).d;
ok(st2.whatsapp.byKind.some((x) => x.via_kind === 'seguro' && x.total > 0), 'resumen: volvieron por WhatsApp');

// Promo al instante, por grupo y elegida
const nb = sent().length;
r = await j('/api/staff/campaign', { m: 'POST', t: adm, b: { mode: 'grupo', segment: 'todos', text: 'Hola {nombre}, promo en {restaurante}: {carta}' } });
ok(r.d.count >= 1 && r.d.sent === r.d.count && !sent().slice(nb).some((x) => x.number.startsWith('549000')), `promo a un grupo al instante (${r.d.sent}), sin muestras`);
r = await j('/api/staff/campaign', { m: 'POST', t: adm, b: { mode: 'personas', customerIds: [me.id, smp.id], others: [{ name: 'Otro', phone: '5491155556666' }, { name: 'M', phone: '5490009998887' }], text: 'Hola {nombre}' } });
ok(r.d.count === 2 && r.d.sent === 2, 'elegir personas: cliente real + otro número, excluye muestras');
const info = (await j('/api/staff/campaign', { t: adm })).d;
ok(info.sample >= 1 && !info.customers.some((c) => c.phone.startsWith('549000')), 'la lista para elegir no muestra clientes de muestra');

// Mostrar en vivo
for (const k of ['confirmado', 'listo', 'reserva', 'resena', 'vuelta', 'fidelidad', 'cumple', 'queja', 'semanal', 'mensual']) {
  r = await j('/api/staff/demo', { m: 'POST', t: adm, b: { kind: k, name: 'Carlos', phone: '5491177778888' } });
  ok(r.s === 200 && r.d.body.length > 20, `en vivo: ${k}`);
}
const rep = sent().filter((x) => x.number === '5491177778888').map((x) => x.text);
ok(rep.some((t) => t.startsWith('Informe semanal') && t.includes('Mirá todo completo acá: ')), 'informe semanal termina con el link al panel');
ok(rep.some((t) => t.startsWith('Resumen de') && t.trim().endsWith('/panel#resumen')), 'resumen del mes termina con el link al panel');
r = await j('/api/staff/demo', { m: 'POST', t: adm, b: { kind: 'vuelta', name: 'X', phone: '5490001112223' } });
ok(r.s === 400, 'en vivo no deja mandar a un número de muestra');
// Restaurar
await j('/api/staff/settings', { m: 'PUT', t: adm, b: { whatsapp: set0.whatsapp, alerts: { contacts: [] } } });
