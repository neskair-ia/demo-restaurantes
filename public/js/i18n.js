// Traducción de la carta al inglés en vivo: recorre la página (y las ventanas que se abren)
// y cambia cada texto por su versión en inglés. Guarda el original para volver al español.

const DICT = {
  // Pantalla principal
  'Reintentar': 'Try again', 'Nombre': 'Name', 'WhatsApp': 'WhatsApp',
  'Código de área sin 0 y número sin 15.': 'Area code without 0 and number without 15.',
  'Quiero recibir novedades y promos por WhatsApp': 'Send me news and offers on WhatsApp',
  'Estás en la': 'You are at', 'Llamar al mozo': 'Call the waiter', '¿Cómo querés tu pedido?': 'How do you want your order?',
  'Hoy:': 'Today:', 'Tenés': 'You have', 'en este pedido. Se aplica solo.': 'on this order. Applied automatically.',
  'Cambiar': 'Change', 'Reservar mesa': 'Book a table', 'Retiro': 'Pickup', 'Delivery': 'Delivery',
  'Cerrado ahora': 'Closed now', 'Pedís y pagás antes': 'Order and pay ahead', 'Envío gratis': 'Free delivery',
  'Mi cuenta': 'My account', 'Volver': 'Back', 'Menos': 'Less', 'Más': 'More', 'País': 'Country',
  'Tu nombre': 'Your name', 'Ver pedido': 'View order', 'Desarrollado por Neskair': 'Powered by Neskair',
  'Cumpleaños (opcional)': 'Birthday (optional)', 'Día': 'Day', 'Mes': 'Month',
  'Te mandamos un regalo ese día.': 'We send you a gift on that day.',
  // Datos del cliente
  'Tus datos': 'Your details', 'Se guardan en este teléfono.': 'Saved on this phone.',
  'Dejanos tus datos una sola vez. La próxima vez ya quedan guardados.': 'Leave your details once. Next time they are already saved.',
  'Guardar': 'Save', 'Ver la carta': 'See the menu', 'Escribí tu nombre.': 'Write your name.',
  'Revisá el número de WhatsApp.': 'Check your WhatsApp number.',
  // Reservas
  'Elegí día, hora y cuántos son.': 'Choose day, time and number of people.', 'Personas': 'People', 'Hora': 'Time',
  'Algo que debamos saber (opcional)': 'Anything we should know (optional)', 'Cumpleaños, silla para bebé, etc.': 'Birthday, high chair, etc.',
  'Elegir platos y pagar': 'Choose dishes and pay', 'Reservar sin pedir antes': 'Book without ordering ahead',
  'No quedan horarios para este día.': 'No times left for this day.', 'Hoy': 'Today', 'Mañana': 'Tomorrow',
  'Elegí un horario': 'Choose a time', 'Ahora elegí los platos': 'Now choose your dishes', 'Reserva confirmada': 'Booking confirmed',
  'Te esperamos.': 'See you soon.', 'persona': 'person', 'personas': 'people',
  // Producto
  'Elegí 1': 'Choose 1', 'Opcional': 'Optional', 'Aclaraciones': 'Special requests', 'Agregar': 'Add',
  'Escribí si necesitás algo especial': 'Tell us if you need anything special',
  // Carrito y pago
  'Tu pedido': 'Your order', 'Modificar': 'Edit', 'Agregar más': 'Add more', 'Modalidad': 'Order type',
  'Aclaraciones para la cocina (opcional)': 'Notes for the kitchen (optional)', 'Ej: somos alérgicos al maní': 'E.g.: we are allergic to peanuts',
  'Subtotal': 'Subtotal', 'Envío': 'Delivery fee', 'Total': 'Total', 'Dirección de entrega': 'Delivery address',
  'Calle, número, piso y depto': 'Street, number, floor and apartment', 'Comer en el local': 'Eat in',
  'Llegás, te sentás y te lo servimos. Ya queda pago.': 'You arrive, sit down and we serve it. Already paid.',
  'Elegir día y hora': 'Choose day and time', 'Pagar': 'Pay', 'Modo demostración: no se realiza ningún cobro real.': 'Demo mode: no real charge is made.',
  'Número de tarjeta': 'Card number', 'Vencimiento': 'Expiry', 'Código': 'Code', 'Titular': 'Cardholder',
  'Tarjeta de prueba cargada para la demo.': 'Test card loaded for the demo.', 'Alias': 'Alias', 'Copiar': 'Copy', 'Alias copiado': 'Alias copied',
  'Mercado Pago': 'Mercado Pago', 'Dinero en cuenta, tarjetas guardadas o cuotas': 'Account balance, saved cards or installments',
  'Tarjeta de crédito o débito': 'Credit or debit card', 'Visa, Mastercard, American Express': 'Visa, Mastercard, American Express',
  'Transferencia o billetera': 'Bank transfer or wallet', 'Desde cualquier banco o app': 'From any bank or app',
  'Ya transferí': 'I already transferred', 'Verificando la transferencia': 'Checking the transfer', 'Procesando el pago': 'Processing payment',
  'Elegí si comés en el local, retirás o delivery': 'Choose eat in, pickup or delivery', 'Elegí día y hora de la reserva': 'Choose the booking day and time',
  'Escribí la dirección de entrega': 'Write the delivery address', 'Descuento por visitas': 'Loyalty discount',
  // Seguimiento
  'Volver a la carta': 'Back to the menu', 'Total pagado': 'Total paid', 'Listo': 'Done', 'Pagado': 'Paid', 'En cocina': 'In the kitchen',
  'En tu mesa': 'At your table', 'En preparación': 'Being prepared', 'Listo para retirar': 'Ready for pickup', 'Retirado': 'Picked up',
  'En camino': 'On the way', 'Entregado': 'Delivered', 'Llegaste': 'You arrived', 'Servido': 'Served', 'Buen provecho': 'Enjoy your meal',
  'Pedido confirmado': 'Order confirmed', 'Tu pedido está listo': 'Your order is ready', 'Pasá a retirarlo por el mostrador.': 'Pick it up at the counter.',
  'Tu pedido va en camino': 'Your order is on the way', 'Está todo pago.': 'Everything is paid.', 'Pedido cancelado': 'Order cancelled',
  'Si tenés dudas, hablá con el personal.': 'If you have questions, talk to the staff.', 'Tarjeta': 'Card', 'Transferencia': 'Transfer',
  'Pedir algo más': 'Order something else',
  // Mozo
  'Que venga el mozo': 'Ask the waiter to come', 'Cubiertos o servilletas': 'Cutlery or napkins', 'Algo para tomar': 'Something to drink',
  'Ayuda con el pedido': 'Help with the order', 'Pedir la cuenta': 'Ask for the bill', 'Avisar al mozo': 'Notify the waiter',
  'Avisamos al mozo': 'We notified the waiter', 'Ya le llegó el aviso. En un momento se acerca.': 'The waiter got the message and will be right with you.',
  'Cerrar': 'Close', 'El mozo está en camino.': 'The waiter is on the way.',
  // Perfil
  'Visitas': 'Visits', 'Tus reservas': 'Your bookings', 'Últimos pedidos': 'Recent orders', 'Cambiar mis datos': 'Change my details',
  'Reservado': 'Booked', 'Recibido': 'Received', 'Cancelado': 'Cancelled', 'En la mesa': 'At the table', 'Retiro en el local': 'Pickup',
  // Opinión y reserva desde WhatsApp
  '¿Cómo estuvo todo?': 'How was everything?', 'Tocá las estrellas para calificar.': 'Tap the stars to rate us.',
  '¡Gracias!': 'Thank you!', 'Nos ayudás muchísimo dejando tu reseña en Google.': 'You help us a lot by leaving a Google review.',
  'Dejar reseña en Google': 'Leave a Google review', 'Contanos qué pasó': 'Tell us what happened',
  'Lo lee el dueño y nos sirve para mejorar.': 'The owner reads it and it helps us improve.', 'Enviar': 'Send',
  'Gracias por contarnos. El dueño ya lo está leyendo.': 'Thanks for telling us. The owner is reading it.',
  'Tu reserva': 'Your booking', 'No puedo ir, liberar la mesa': "I can't make it, free the table",
  'Reserva cancelada': 'Booking cancelled', 'Listo, liberamos la mesa. ¡Te esperamos otro día!': 'Done, we freed the table. See you another day!',
  'Esta reserva ya no está activa.': 'This booking is no longer active.', 'Ir a la carta': 'Go to the menu',
  'Enero': 'January', 'Febrero': 'February', 'Marzo': 'March', 'Abril': 'April', 'Mayo': 'May', 'Junio': 'June', 'Julio': 'July', 'Agosto': 'August',
  'Septiembre': 'September', 'Octubre': 'October', 'Noviembre': 'November', 'Diciembre': 'December', 'Bodegón porteño': 'Classic Buenos Aires bodegón',
  // Categorías y opciones de la carta de ejemplo
  'Entradas': 'Starters', 'Principales': 'Mains', 'Pastas': 'Pasta', 'Ensaladas': 'Salads', 'Guarniciones': 'Sides', 'Bebidas': 'Drinks', 'Postres': 'Desserts',
  'Más pedido': 'Most ordered', 'Punto de la carne': 'Meat doneness', 'Jugoso': 'Medium rare', 'A punto': 'Medium', 'Cocido': 'Well done',
  'Guarnición': 'Side', 'Papas fritas': 'French fries', 'Puré de papas': 'Mashed potatoes', 'Ensalada mixta': 'Mixed salad', 'Papas a la provenzal': 'Garlic parsley fries',
  'Salsa': 'Sauce', 'Fileto': 'Tomato sauce', 'Crema': 'Cream', 'Mixta': 'Pink sauce', 'Bolognesa': 'Bolognese', 'Manteca y queso': 'Butter and cheese',
  'Agregados': 'Extras', 'Tomates asados': 'Roasted tomatoes', 'Morrón asado': 'Roasted pepper', 'Cocción': 'Cooking', 'Al horno': 'Baked', 'Fritas': 'Fried',
  'Sacar': 'Leave out', 'Sin jamón': 'No ham', 'Sin salsa': 'No sauce', 'Sin orégano': 'No oregano', 'Huevo frito': 'Fried egg', 'Doble muzzarella': 'Double mozzarella',
  'Hacela napolitana': 'Make it napolitana', 'Sin chimichurri': 'No chimichurri', 'Sin sal': 'No salt', 'Sin cebolla': 'No onion', 'Sin tomate': 'No tomato',
  'Sin lechuga': 'No lettuce', 'Sin panceta': 'No bacon', 'Cheddar extra': 'Extra cheddar', 'Queso rallado extra': 'Extra grated cheese',
  'Aderezo': 'Dressing', 'Aceite y vinagre': 'Oil and vinegar', 'Aceite y limón': 'Oil and lemon', 'Sin aderezo': 'No dressing',
  'Sin croutons': 'No croutons', 'Sin pollo': 'No chicken', 'Aderezo aparte': 'Dressing on the side', 'Cheddar y panceta': 'Cheddar and bacon', 'A la provenzal': 'Garlic and parsley',
  'Elegí': 'Choose', 'Vaso': 'Glass', 'Con hielo': 'With ice', 'Con limón': 'With lemon', 'Tipo': 'Type', 'Sin gas': 'Still', 'Con gas': 'Sparkling',
  'Tamaño': 'Size', 'Jarra 1 litro': '1 liter pitcher', 'Estilo': 'Style', 'Rubia': 'Blonde', 'Roja': 'Red ale', 'Negra': 'Stout', 'Varietal': 'Grape',
  'Acompañado con': 'Served with', 'Dulce de leche': 'Dulce de leche', 'Mixto': 'Both', 'Solo': 'Plain', 'Sabores': 'Flavors', 'Chocolate': 'Chocolate',
  'Frutilla': 'Strawberry', 'Limón': 'Lemon', 'Vainilla': 'Vanilla',
};

const PATTERNS = [
  [/^Bienvenidos a (.+)$/, 'Welcome to $1'],
  [/^Hola, (.+)$/, 'Hi, $1'],
  [/^Mesa (\d+)$/, 'Table $1'],
  [/^Listo en (\d+) min$/, 'Ready in $1 min'],
  [/^Envío (\$\s?[\d.]+)$/, 'Delivery $1'],
  [/^(\d+) de (\d+) visitas\. Al completarlas, tu próxima visita tiene (\d+)% off\.$/, '$1 of $2 visits. When you complete them, your next visit gets $3% off.'],
  [/^(\d+)% de descuento$/, '$1% off'],
  [/^Agregar · (.+)$/, 'Add · $1'],
  [/^Guardar · (.+)$/, 'Save · $1'],
  [/^Ir a pagar · (.+)$/, 'Go to payment · $1'],
  [/^Pagar (\$.+)$/, 'Pay $1'],
  [/^Hasta (\d+)$/, 'Up to $1'],
  [/^Podés elegir hasta (\d+)$/, 'You can choose up to $1'],
  [/^Elegí (.+)$/, (m, x) => `Choose ${tr(x.charAt(0).toUpperCase() + x.slice(1)).toLowerCase()}`],
  [/^(.+) agregado$/, (m, x) => `${tr(x)} added`],
  [/^(\d+) (persona|personas)$/, (m, n) => `${n} ${n === '1' ? 'person' : 'people'}`],
  [/^Mesa (\d+)\. ¿Qué necesitás\?$/, 'Table $1. What do you need?'],
  [/^Mesa (\d+)\. Te lo llevamos a la mesa\.$/, 'Table $1. We bring it to your table.'],
  [/^Mesa (\d+)\. Está pago, el mozo te lo lleva\.$/, 'Table $1. It is paid, the waiter will bring it.'],
  [/^Pedido (\d+)$/, 'Order $1'],
  [/^Pedido (\d+) · (.+)$/, (m, n, x) => `Order ${n} · ${tr(x)}`],
  [/^Listo para retirar en unos (\d+) minutos\.(.*)$/, 'Ready for pickup in about $1 minutes.$2'],
  [/^Está pago\. Lo tenemos listo en unos (\d+) minutos\.$/, 'It is paid. Ready in about $1 minutes.'],
  [/^Está pago\. Lo llevamos a (.+)\.$/, 'It is paid. We deliver it to $1.'],
  [/^Ahora estamos cerrados\. Abrimos (.+)\.(.*)$/, (m, when, rest) => `We are closed now. We open ${when.replace('hoy', 'today').replace('mañana', 'tomorrow').replace('a las', 'at')}.${rest ? ' You can book a table with your order paid.' : ''}`],
  [/^Ahora estamos cerrados\.(.*)$/, 'We are closed now.'],
  [/^Descuento por visitas \((\d+)%\)$/, 'Loyalty discount ($1%)'],
  [/^Te (falta 1 visita|faltan (\d+) visitas) para tu (\d+)% de descuento\.$/, (m, a, n, d) => `${n ? `${n} visits` : '1 visit'} left for your ${d}% discount.`],
  [/^Tu próxima compra tiene (\d+)% de descuento\.$/, 'Your next purchase has $1% off.'],
  [/^No soy (.+)$/, 'Not $1'],
  [/^Hola, (.+)\. ¿Cómo estuvo todo\?$/, 'Hi, $1. How was everything?'],
];

let lang = localStorage.getItem('mx_lang') === 'en' ? 'en' : 'es';
let extra = {};
const orig = new WeakMap(); // nodo de texto -> texto original en español
const shown = new WeakMap(); // nodo de texto -> lo último que escribimos
const attrOrig = new WeakMap();
const ATTRS = ['placeholder', 'aria-label', 'title'];
let busy = false;

function tr(text) {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  const core = m[2];
  if (!core) return text;
  let out = extra[core] ?? DICT[core];
  if (out === undefined) {
    for (const [re, rep] of PATTERNS) {
      if (re.test(core)) { out = core.replace(re, rep); break; }
    }
  }
  return out === undefined ? text : m[1] + out + m[3];
}

function applyText(node) {
  if (!orig.has(node) || shown.get(node) !== node.data) orig.set(node, node.data);
  const es = orig.get(node);
  const next = lang === 'en' ? tr(es) : es;
  if (node.data !== next) node.data = next;
  shown.set(node, next);
}

function applyAttrs(el) {
  let saved = attrOrig.get(el);
  if (!saved) { saved = {}; attrOrig.set(el, saved); }
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const cur = el.getAttribute(a);
    if (saved[a] === undefined || (saved[a + '_shown'] !== cur)) saved[a] = cur;
    const next = lang === 'en' ? tr(saved[a]) : saved[a];
    if (cur !== next) el.setAttribute(a, next);
    saved[a + '_shown'] = next;
  }
}

function walk(root) {
  if (root.nodeType === 3) return applyText(root);
  if (root.nodeType !== 1 || root.closest?.('[data-no-tr]')) return;
  applyAttrs(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === 3) { if (!n.parentElement?.closest('script,style,[data-no-tr]')) applyText(n); }
    else applyAttrs(n);
    n = tw.nextNode();
  }
}

export function translateAll() {
  busy = true;
  walk(document.body);
  document.documentElement.lang = lang;
  busy = false;
}

export function setExtra(products) {
  extra = {};
  for (const p of products || []) {
    if (p.name_en) extra[p.name] = p.name_en;
    if (p.desc_en && p.description) extra[p.description] = p.desc_en;
  }
}

export const getLang = () => lang;

export function setLang(l) {
  lang = l === 'en' ? 'en' : 'es';
  localStorage.setItem('mx_lang', lang);
  translateAll();
}

export function startI18n() {
  new MutationObserver((list) => {
    if (busy) return;
    busy = true;
    for (const m of list) {
      if (m.type === 'characterData') applyText(m.target);
      else if (m.type === 'attributes') applyAttrs(m.target);
      else m.addedNodes.forEach(walk);
    }
    busy = false;
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  translateAll();
}
