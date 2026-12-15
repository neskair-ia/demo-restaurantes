const APP = 'https://mesaya.app-neskair-personal.workers.dev';
const req = async (path, { method = 'GET', body, tk } = {}) => {
  const r = await fetch(APP + path, { method, headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, d: await r.json().catch(() => ({})) };
};
const adm = (await req('/api/staff/login', { method: 'POST', body: { pin: '1234' } })).d.token;
const me = (await req('/api/public/customer', { method: 'POST', body: { name: 'Giuliano', phone: '5490000000001' } })).d;
const menu = (await req('/api/public/menu')).d;
const napo = menu.products.find((p) => p.name === 'Milanesa napolitana');
const o = (await req('/api/public/order', { method: 'POST', body: { token: me.token, type: 'mesa', table: 2, items: [{ productId: napo.id, qty: 1, options: { guarnicion: ['papas'] } }] } })).d;
await req(`/api/staff/order/${o.id}`, { method: 'PATCH', tk: adm, body: { status: 'entregado' } });
console.log('pedido', o.id, 'entregado; esperando el envío automático...');
for (let i = 0; i < 16; i++) {
  await new Promise((x) => setTimeout(x, 15000));
  const ms = (await req('/api/staff/messages', { tk: adm })).d.filter((m) => m.customer_id === me.id);
  const r = ms.find((m) => m.kind === 'resena');
  if (r && r.status !== 'programado' && r.status !== 'enviando') { console.log('reseña:', r.status, r.error || ''); console.log(r.body); console.log('cliente id', me.id); break; }
}
