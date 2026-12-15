const APP = process.argv[2];
const req = async (path, { method = 'GET', body, tk } = {}) => {
  const r = await fetch(APP + path, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, d: await r.json().catch(() => ({})) };
};
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const adm = (await req('/api/staff/login', { method: 'POST', body: { pin: '1234' } })).d.token;
const orig = (await req('/api/staff/settings', { tk: adm })).d.ordering;
const setO = (o) => req('/api/staff/settings', { method: 'PUT', tk: adm, body: { ordering: { ...orig, ...o } } });
const me = (await req('/api/public/customer', { method: 'POST', body: { name: 'Prueba Horario', phone: '5491100000099' } })).d;
const menu = (await req('/api/public/menu')).d;
const p = menu.products.find((x) => !x.options?.length) || menu.products[0];
const order = (type) => req('/api/public/order', { method: 'POST', body: { token: me.token, type, address: 'Calle Falsa 123', items: [{ productId: p.id, qty: 1, options: {} }] } });
try {
  await setO({ onlyOpen: true, closedDays: [0, 1, 2, 3, 4, 5, 6] });
  let m = (await req('/api/public/menu')).d;
  ok(m.open && m.open.now === false, 'todos los días cerrados: carta muestra cerrado');
  let r = await order('retiro');
  ok(r.s >= 400 && /cerrados/.test(r.d.error || ''), 'retiro rechazado: ' + r.d.error);
  r = await order('delivery');
  ok(r.s >= 400, 'delivery rechazado');
  const sl = (await req('/api/public/slots?date=' + new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10))).d;
  ok(!(sl.slots || sl).length, 'sin horarios de reserva en días cerrados');
  await setO({ onlyOpen: true, closedDays: [], lunch: '00:00-12:00', dinner: '12:00-23:59' });
  m = (await req('/api/public/menu')).d;
  ok(m.open.now === true, 'abierto todo el día: carta abierta');
  r = await order('retiro');
  ok(r.s === 200 || r.s === 201, 'retiro aceptado abierto');
  await setO({ onlyOpen: false, closedDays: [0, 1, 2, 3, 4, 5, 6] });
  m = (await req('/api/public/menu')).d;
  ok(m.open.now === true, 'con el interruptor apagado se puede pedir siempre');
  r = await order('retiro');
  ok(r.s === 200 || r.s === 201, 'retiro aceptado con interruptor apagado');
  await setO({ onlyOpen: true, closedDays: [], lunch: '03:00-03:01', dinner: '03:02-03:03' });
  m = (await req('/api/public/menu')).d;
  console.log('próxima apertura:', m.open.now, m.open.next);
} finally {
  await setO({});
}
