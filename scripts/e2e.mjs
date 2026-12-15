// Prueba de punta a punta contra el servidor local.
const B = process.argv[2] || 'http://127.0.0.1:8789';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const req = async (path, { method = 'GET', body, token } = {}) => {
  const r = await fetch(B + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  return { s: r.status, d };
};

const menu = (await req('/api/public/menu')).d;
ok(menu.products.length >= 20 && menu.tablesCount === 12, 'carta y mesas');
const napo = menu.products.find((p) => p.name === 'Milanesa napolitana');
const gas = menu.products.find((p) => p.name.startsWith('Gaseosa'));
const hel = menu.products.find((p) => p.name.startsWith('Helado'));

// Validaciones de cliente
ok((await req('/api/public/customer', { method: 'POST', body: { name: 'A', phone: '123' } })).s === 400, 'rechaza datos inválidos');
const phone = '54911' + String(Date.now()).slice(-8);
const me = (await req('/api/public/customer', { method: 'POST', body: { name: 'Prueba Uno', phone } })).d;
ok(me.token && me.visits === 0, 'cliente creado');
const again = (await req('/api/public/customer', { method: 'POST', body: { name: 'Prueba Uno', phone } })).d;
ok(again.id === me.id, 'mismo teléfono = mismo cliente');

// Precios recalculados en el servidor y validación de opciones
let r = await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'retiro', paymentMethod: 'tarjeta', items: [{ productId: hel.id, qty: 1, options: { sabores: [] } }] } });
ok(r.s === 400, 'falta elegir sabores: ' + r.d.error);
r = await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'retiro', paymentMethod: 'tarjeta', items: [{ productId: hel.id, qty: 1, options: { sabores: ['ddl', 'choco', 'limon'] } }] } });
ok(r.s === 400, 'demasiados sabores: ' + r.d.error);
r = await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'retiro', paymentMethod: 'tarjeta', items: [
  { productId: napo.id, qty: 2, options: { guarnicion: ['provenzal'], extras: ['huevo'], sacar: ['sinjamon'] }, note: 'bien cocida', price: 1 },
  { productId: gas.id, qty: 1, options: { sabor: ['sprite'], vaso: ['hielo'] } },
] } });
ok(r.s === 200, 'pedido de retiro creado');
const o1 = (await req(`/api/public/order/${r.d.id}?token=${me.token}`)).d;
ok(o1.subtotal === (18900 + 1500 + 1500) * 2 + 3500, 'subtotal calculado en servidor: ' + o1.subtotal);
ok(o1.status === 'nuevo' && o1.payment_status === 'aprobado', 'pedido pago y nuevo');
ok((await req(`/api/public/order/${r.d.id}?token=otro`)).s === 404, 'otro cliente no ve el pedido');

// Mesa y llamado
ok((await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'mesa', table: 99, items: [{ productId: gas.id, qty: 1, options: { sabor: ['coca'] } }] } })).s === 400, 'mesa inexistente rechazada');
const c1 = (await req('/api/public/call', { method: 'POST', body: { table: 3, reason: 'Pedir la cuenta', token: me.token } })).d;
const c2 = (await req('/api/public/call', { method: 'POST', body: { table: 3, reason: 'Que venga el mozo' } })).d;
ok(c1.id && c1.id === c2.id, 'no duplica llamados de la misma mesa');

// Delivery
ok((await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'delivery', address: '', items: [{ productId: gas.id, qty: 1, options: { sabor: ['coca'] } }] } })).s === 400, 'delivery sin dirección rechazado');
r = await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'delivery', address: 'Av. Santa Fe 1000, 3B', items: [{ productId: gas.id, qty: 1, options: { sabor: ['coca'] } }] } });
const od = (await req(`/api/public/order/${r.d.id}?token=${me.token}`)).d;
ok(od.delivery_fee === 1800 && od.total === 3500 + 1800, 'delivery con envío');

// Reserva con pedido
const slots = (await req('/api/public/slots?date=' + new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10))).d;
ok(slots.slots.length > 5, 'horarios disponibles: ' + slots.slots.length);
ok((await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'reserva', reservation: { date: slots.date, time: '03:17', people: 4 }, items: [{ productId: gas.id, qty: 1, options: { sabor: ['coca'] } }] } })).s === 400, 'horario inválido rechazado');
r = await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'reserva', reservation: { date: slots.date, time: slots.slots[2], people: 4, notes: 'Cumpleaños' }, items: [{ productId: napo.id, qty: 4, options: { guarnicion: ['papas'] } }] } });
const ores = (await req(`/api/public/order/${r.d.id}?token=${me.token}`)).d;
ok(ores.status === 'programado' && ores.reservation?.people === 4, 'reserva con pedido programado');
r = await req('/api/public/reservation', { method: 'POST', body: { token: me.token, reservation: { date: slots.date, time: slots.slots[3], people: 2 } } });
ok(r.s === 200, 'reserva sin pedido');

// Personal
ok((await req('/api/staff/login', { method: 'POST', body: { pin: '9999' } })).s === 401, 'PIN incorrecto rechazado');
const mozo = (await req('/api/staff/login', { method: 'POST', body: { pin: '0000' } })).d.token;
const adm = (await req('/api/staff/login', { method: 'POST', body: { pin: '1234' } })).d.token;
ok((await req('/api/staff/settings', { token: mozo })).s === 403, 'mozo no entra a ajustes');
const feed = (await req('/api/staff/feed', { token: mozo })).d;
ok(feed.calls.some((c) => c.table_number === 3), 'llamado visible en el panel');
ok(feed.orders.some((o) => o.id === o1.id), 'pedido visible en el panel');
ok(!feed.orders.some((o) => o.id === ores.id), 'pedido de reserva no va a cocina antes de llegar');
const resv = feed.reservations.find((x) => x.order_id === ores.id);
ok(!!resv, 'reserva visible');
await req(`/api/staff/call/${c1.id}/attend`, { method: 'POST', token: mozo });
ok((await req('/api/public/call/' + c1.id)).d.status === 'atendido', 'cliente ve que el mozo va');

await req(`/api/staff/reservation/${resv.id}`, { method: 'PATCH', token: mozo, body: { status: 'llego', table: 7 } });
const feed2 = (await req('/api/staff/feed', { token: mozo })).d;
const oresNow = feed2.orders.find((o) => o.id === ores.id);
ok(oresNow && oresNow.status === 'nuevo' && oresNow.table_number === 7, 'al llegar, el pedido pasa a cocina en la mesa 7');

// Entregar -> mensajes programados
for (const st of ['preparando', 'listo', 'entregado']) await req(`/api/staff/order/${o1.id}`, { method: 'PATCH', token: mozo, body: { status: st } });
await req(`/api/staff/order/${ores.id}`, { method: 'PATCH', token: mozo, body: { status: 'entregado' } });
await new Promise((res) => setTimeout(res, 800));
const cust = (await req('/api/staff/customers?q=' + phone, { token: adm })).d[0];
const det = (await req('/api/staff/customer/' + cust.id, { token: adm })).d;
const kinds = det.messages.map((m) => m.kind + ':' + m.status);
ok(det.messages.filter((m) => m.kind === 'resena').length === 1, 'una sola reseña programada: ' + kinds.join(', '));
ok(det.messages.filter((m) => m.kind === 'vuelta').length === 1, 'una sola invitación a volver');
ok(cust.visits === 1, 'una visita por día: ' + cust.visits);
ok(det.reservations.some((x) => x.status === 'finalizada'), 'reserva finalizada al servir');

// Fidelización: forzar 5 visitas y verificar descuento
const st = (await req('/api/staff/settings', { token: adm })).d;
ok(st.whatsapp.apikey === '', 'api key no se expone');
ok(st.loyalty.visits === 5 && st.loyalty.discount === 10, 'fidelidad 5 visitas / 10%');
await req('/api/staff/customer/' + cust.id, { method: 'PUT', token: adm, body: { reward_available: true } });
r = await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'retiro', items: [{ productId: napo.id, qty: 1, options: { guarnicion: ['papas'] } }] } });
const od2 = (await req(`/api/public/order/${r.d.id}?token=${me.token}`)).d;
ok(od2.discount === 1890 && od2.total === 17010, 'descuento 10% aplicado: ' + od2.discount);
const me2 = (await req('/api/public/me?token=' + me.token)).d;
ok(me2.rewardAvailable === false, 'descuento consumido');

// Envío de WhatsApp sin configurar -> error controlado
const msgs = (await req('/api/staff/messages', { token: adm })).d;
const one = msgs.find((m) => m.customer_id === cust.id && m.status === 'programado');
const sent = (await req(`/api/staff/messages/${one.id}/now`, { method: 'POST', token: adm })).d;
ok(sent.status === 'error' && /configurar/.test(sent.error), 'sin conexión: queda en error con motivo: ' + sent.error);

// Campaña y estadísticas
const camp = (await req('/api/staff/campaign', { method: 'POST', token: adm, body: { text: 'Hola {nombre}, hoy 2x1', segment: 'todos' } })).d;
ok(camp.count >= 1, 'campaña programada para ' + camp.count);
const stats = (await req('/api/staff/stats', { token: adm })).d;
ok(stats.today.n >= 4 && stats.topItems.length, 'estadísticas: ' + stats.today.n + ' pedidos hoy');
const hist = (await req('/api/staff/orders', { token: adm })).d;
ok(hist.orders.length >= 4, 'historial del día');

// Carta: alta, edición, baja
r = await req('/api/staff/product', { method: 'POST', token: adm, body: { name: 'Plato test', price: 1000, category_id: menu.categories[0].id, options: [{ id: 'g1', name: 'Punto', type: 'single', required: true, options: [{ id: 'a', name: 'A', price: 0 }] }] } });
ok(r.s === 200, 'plato creado');
const all = (await req('/api/staff/menu', { token: adm })).d;
const pt = all.products.find((p) => p.name === 'Plato test');
await req('/api/staff/product/' + pt.id, { method: 'PUT', token: adm, body: { active: false } });
ok(!(await req('/api/public/menu')).d.products.some((p) => p.id === pt.id), 'plato desactivado no se ve');
await req('/api/staff/product/' + pt.id, { method: 'DELETE', token: adm });
ok((await req('/api/staff/settings', { method: 'PUT', token: adm, body: { pins: { mozo: '1234', admin: '1234' } } })).s === 400, 'PIN iguales rechazados');

console.log(fails ? `\n${fails} FALLAS` : '\nTODO OK');
