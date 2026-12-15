// Datos iniciales: restaurante de ejemplo, carta, mesas y textos de WhatsApp.

const g = (id, name, type, options, extra = {}) => ({ id, name, type, options, ...extra });
const o = (id, name, price = 0) => ({ id, name, price });

const PUNTO = g('punto', 'Punto de la carne', 'single', [o('jugoso', 'Jugoso'), o('apunto', 'A punto'), o('cocido', 'Cocido')], { required: true });
const GUARNICION = g('guarnicion', 'Guarnición', 'single', [o('papas', 'Papas fritas'), o('pure', 'Puré de papas'), o('ensalada', 'Ensalada mixta'), o('provenzal', 'Papas a la provenzal', 1500)], { required: true });
const SALSA = g('salsa', 'Salsa', 'single', [o('fileto', 'Fileto'), o('crema', 'Crema'), o('mixta', 'Mixta'), o('bolognesa', 'Bolognesa', 2000), o('manteca', 'Manteca y queso')], { required: true });
const RALLADO = g('extras', 'Agregados', 'multi', [o('rallado', 'Queso rallado extra', 800)]);

export const SEED_CATEGORIES = ['Entradas', 'Principales', 'Pastas', 'Ensaladas', 'Guarniciones', 'Bebidas', 'Postres'];

// [categoría, nombre, descripción, precio, foto, opciones, etiqueta, { hint: ejemplo de aclaración, en, descEn }]
export const SEED_PRODUCTS = [
  ['Entradas', 'Provoleta a la parrilla', 'Con orégano, ají molido y aceite de oliva.', 9800, '/img/provoleta.jpg', [
    g('extras', 'Agregados', 'multi', [o('tomate', 'Tomates asados', 1200), o('morron', 'Morrón asado', 1200)])], '',
    { hint: 'Ej: bien dorada, sin ají molido', en: 'Grilled provolone', descEn: 'With oregano, chili flakes and olive oil.' }],
  ['Entradas', 'Empanadas de carne (2 u.)', 'Carne cortada a cuchillo, como las de la abuela.', 5600, '/img/empanadas.jpg', [
    g('coccion', 'Cocción', 'single', [o('horno', 'Al horno'), o('fritas', 'Fritas')], { required: true })], '',
    { hint: 'Ej: una de cada cocción', en: 'Beef empanadas (2)', descEn: 'Hand-cut beef, just like grandma made them.' }],
  ['Entradas', 'Choripán', 'Chorizo a la parrilla en pan casero, con chimichurri.', 6900, '/img/choripan.jpg', [], '',
    { hint: 'Ej: chimichurri aparte', en: 'Choripán', descEn: 'Grilled sausage on homemade bread, with chimichurri.' }],
  ['Entradas', 'Rabas', 'Con limón y salsa alioli.', 14500, '/img/rabas.jpg', [], '',
    { hint: 'Ej: alioli aparte', en: 'Fried calamari', descEn: 'With lemon and aioli.' }],

  ['Principales', 'Milanesa napolitana', 'De ternera, con jamón, salsa de tomate y muzzarella gratinada.', 18900, '/img/napolitana.jpg', [
    GUARNICION,
    g('sacar', 'Sacar', 'multi', [o('sinjamon', 'Sin jamón'), o('sinsalsa', 'Sin salsa'), o('sinoregano', 'Sin orégano')]),
    g('extras', 'Agregados', 'multi', [o('huevo', 'Huevo frito', 1500), o('dobleqs', 'Doble muzzarella', 2000)])], 'Más pedido',
    { hint: 'Ej: bien gratinada, cortada en tiras para compartir', en: 'Milanesa napolitana', descEn: 'Breaded veal with ham, tomato sauce and melted mozzarella.' }],
  ['Principales', 'Milanesa de pollo', 'Pechuga empanada y crocante.', 15900, '/img/milanesa.jpg', [
    GUARNICION,
    g('extras', 'Agregados', 'multi', [o('huevo', 'Huevo frito', 1500), o('napo', 'Hacela napolitana', 3000)])], '',
    { hint: 'Ej: limón aparte, cortada para un chico', en: 'Chicken milanesa', descEn: 'Crispy breaded chicken breast.' }],
  ['Principales', 'Bife de chorizo 400 g', 'A la parrilla, con chimichurri casero.', 24900, '/img/bife.jpg', [
    PUNTO, GUARNICION,
    g('sacar', 'Sacar', 'multi', [o('sinchimi', 'Sin chimichurri'), o('sinsal', 'Sin sal')])], '',
    { hint: 'Ej: la grasa bien crocante', en: 'Sirloin steak 400 g', descEn: 'Grilled, with homemade chimichurri.' }],
  ['Principales', 'Vacío a la parrilla', 'Tierno y jugoso, 350 g.', 22900, '/img/vacio.jpg', [PUNTO, GUARNICION], '',
    { hint: 'Ej: bien crocante por fuera', en: 'Grilled flank steak', descEn: 'Tender and juicy, 350 g.' }],
  ['Principales', 'Hamburguesa de la casa', 'Doble carne, cheddar, panceta, lechuga y tomate. Con papas.', 16500, '/img/hamburguesa.jpg', [
    PUNTO,
    g('sacar', 'Sacar', 'multi', [o('sincebolla', 'Sin cebolla'), o('sintomate', 'Sin tomate'), o('sinlechuga', 'Sin lechuga'), o('sinpanceta', 'Sin panceta')]),
    g('extras', 'Agregados', 'multi', [o('huevo', 'Huevo frito', 1500), o('cheddar', 'Cheddar extra', 1500)])], '',
    { hint: 'Ej: pan sin tostar, papas bien crocantes', en: 'House burger', descEn: 'Double patty, cheddar, bacon, lettuce and tomato. With fries.' }],
  ['Principales', 'Pollo grillé', 'Suprema a la plancha con limón y hierbas.', 14900, '/img/pollo.jpg', [GUARNICION], '',
    { hint: 'Ej: sin sal, bien cocido', en: 'Grilled chicken', descEn: 'Grilled chicken breast with lemon and herbs.' }],

  ['Pastas', 'Sorrentinos de jamón y queso', 'Pasta casera rellena.', 15500, '/img/sorrentinos.jpg', [SALSA, RALLADO], '',
    { hint: 'Ej: salsa aparte', en: 'Ham and cheese sorrentinos', descEn: 'Homemade stuffed pasta.' }],
  ['Pastas', 'Ravioles de verdura', 'Rellenos de acelga y ricota.', 13500, '/img/ravioles.jpg', [SALSA, RALLADO], '',
    { hint: 'Ej: poca salsa', en: 'Spinach ravioli', descEn: 'Filled with chard and ricotta.' }],
  ['Pastas', 'Ñoquis de papa', 'Hechos en casa todos los días.', 12900, '/img/noquis.jpg', [SALSA, RALLADO], '',
    { hint: 'Ej: bien de salsa', en: 'Potato gnocchi', descEn: 'Made fresh every day.' }],
  ['Pastas', 'Tallarines caseros', 'Al huevo, cortados a mano.', 12500, '/img/tallarines.jpg', [SALSA, RALLADO], '',
    { hint: 'Ej: poca salsa', en: 'Homemade tagliatelle', descEn: 'Egg pasta, cut by hand.' }],

  ['Ensaladas', 'Ensalada mixta', 'Lechuga, tomate y cebolla.', 7900, '/img/mixta.jpg', [
    g('sacar', 'Sacar', 'multi', [o('sincebolla', 'Sin cebolla'), o('sintomate', 'Sin tomate')]),
    g('aderezo', 'Aderezo', 'single', [o('aceite', 'Aceite y vinagre'), o('limon', 'Aceite y limón'), o('sin', 'Sin aderezo')], { required: true })], '',
    { hint: 'Ej: agregale zanahoria rallada', en: 'Mixed salad', descEn: 'Lettuce, tomato and onion.' }],
  ['Ensaladas', 'Ensalada César', 'Lechuga, pollo grillé, croutons, parmesano y aderezo césar.', 13900, '/img/caesar.jpg', [
    g('sacar', 'Sacar', 'multi', [o('sincroutons', 'Sin croutons'), o('sinpollo', 'Sin pollo'), o('aderezoaparte', 'Aderezo aparte')])], '',
    { hint: '', en: 'Caesar salad', descEn: 'Lettuce, grilled chicken, croutons, parmesan and Caesar dressing.' }],

  ['Guarniciones', 'Papas fritas', 'Porción grande.', 6500, '/img/papas.jpg', [
    g('extras', 'Agregados', 'multi', [o('cheddar', 'Cheddar y panceta', 2500), o('provenzal', 'A la provenzal', 1000)])], '',
    { hint: 'Ej: bien crocantes, sin sal', en: 'French fries', descEn: 'Large portion.' }],
  ['Guarniciones', 'Puré de papas', 'Con manteca y nuez moscada.', 5900, '/img/pure.jpg', [], '',
    { hint: '', en: 'Mashed potatoes', descEn: 'With butter and nutmeg.' }],

  ['Bebidas', 'Gaseosa 500 ml', '', 3500, '/img/gaseosa.jpg', [
    g('sabor', 'Elegí', 'single', [o('coca', 'Coca-Cola'), o('cocazero', 'Coca-Cola Zero'), o('sprite', 'Sprite'), o('fanta', 'Fanta')], { required: true }),
    g('vaso', 'Vaso', 'multi', [o('hielo', 'Con hielo'), o('limon', 'Con limón')])], '',
    { hint: '', en: 'Soda 500 ml', descEn: '' }],
  ['Bebidas', 'Agua mineral 500 ml', '', 2800, '/img/agua.jpg', [
    g('tipo', 'Elegí', 'single', [o('singas', 'Sin gas'), o('congas', 'Con gas')], { required: true })], '',
    { hint: '', en: 'Mineral water 500 ml', descEn: '' }],
  ['Bebidas', 'Limonada', 'Con menta y jengibre.', 4900, '/img/limonada.jpg', [
    g('tam', 'Tamaño', 'single', [o('vaso', 'Vaso'), o('jarra', 'Jarra 1 litro', 5000)], { required: true })], '',
    { hint: 'Ej: con poca azúcar', en: 'Lemonade', descEn: 'With mint and ginger.' }],
  ['Bebidas', 'Cerveza tirada (pinta)', '', 5200, '/img/cerveza.jpg', [
    g('estilo', 'Estilo', 'single', [o('rubia', 'Rubia'), o('roja', 'Roja'), o('negra', 'Negra')], { required: true })], '',
    { hint: '', en: 'Draft beer (pint)', descEn: '' }],
  ['Bebidas', 'Copa de vino', '', 6200, '/img/vino.jpg', [
    g('varietal', 'Varietal', 'single', [o('malbec', 'Malbec'), o('cabernet', 'Cabernet Sauvignon'), o('torrontes', 'Torrontés')], { required: true })], '',
    { hint: '', en: 'Glass of wine', descEn: '' }],

  ['Postres', 'Flan casero', '', 5900, '/img/flan.jpg', [
    g('con', 'Acompañado con', 'single', [o('ddl', 'Dulce de leche'), o('crema', 'Crema'), o('mixto', 'Mixto', 800), o('solo', 'Solo')], { required: true })], '',
    { hint: '', en: 'Homemade flan', descEn: '' }],
  ['Postres', 'Panqueque con dulce de leche', 'Recién hecho, con azúcar quemada por arriba.', 6400, '/img/panqueque.jpg', [], '',
    { hint: '', en: 'Dulce de leche crêpe', descEn: 'Made to order, with caramelized sugar on top.' }],
  ['Postres', 'Tiramisú', 'Receta de la casa.', 7200, '/img/tiramisu.jpg', [], '',
    { hint: '', en: 'Tiramisu', descEn: 'House recipe.' }],
  ['Postres', 'Helado (2 bochas)', '', 5500, '/img/helado.jpg', [
    g('sabores', 'Sabores', 'multi', [o('ddl', 'Dulce de leche'), o('choco', 'Chocolate'), o('frutilla', 'Frutilla'), o('limon', 'Limón'), o('vainilla', 'Vainilla')], { required: true, min: 1, max: 2 })], '',
    { hint: '', en: 'Ice cream (2 scoops)', descEn: '' }],
];

export const SEED_SETTINGS = {
  restaurant: {
    name: 'Don Tito',
    slug: 'dontito',
    tagline: 'Bodegón porteño',
    address: 'Av. Corrientes 1234, CABA',
    phone: '',
    instagram: '',
    logo: '',
    hero: '/img/hero.jpg',
    color: '#B8432F',
    reviewUrl: 'https://www.google.com/maps',
    timezone: 'America/Argentina/Buenos_Aires',
  },
  ordering: {
    takeaway: true,
    delivery: true,
    reservations: true,
    deliveryFee: 1800,
    prepMinutes: 25,
    maxPeople: 12,
    lunch: '12:00-15:30',
    dinner: '20:00-23:30',
    transferAlias: 'DONTITO.BODEGON',
    onlyOpen: true,
    tips: [10, 15, 20],
    closedDays: [],
  },
  loyalty: { enabled: true, visits: 5, discount: 10 },
  automations: {
    demo: true,
    demoReview: 2,
    demoComeback: 3,
    confirm: {
      enabled: true,
      text: 'Hola {nombre}, recibimos tu pedido #{pedido} en {restaurante}. Total pagado: {total}.\n{detalle}\nSeguilo acá: {link_pedido}',
    },
    ready: {
      enabled: true,
      text: '{nombre}, tu pedido #{pedido} ya está listo. Pasá a retirarlo por {restaurante}.',
      textDelivery: '{nombre}, tu pedido #{pedido} ya salió para {direccion}. En un rato lo tenés.',
    },
    reminder: {
      enabled: true,
      text: 'Hola {nombre}, te esperamos hoy a las {hora} en {restaurante}, mesa para {personas}.\nSi al final no podés venir, liberá la mesa acá: {link_cancelar}',
    },
    review: {
      enabled: true,
      delayMinutes: 120,
      text: 'Hola {nombre}, gracias por venir a {restaurante}. ¿Cómo estuvo todo? Calificanos en un toque: {link_opinion}\n{progreso}',
    },
    comeback: {
      enabled: true,
      delayDays: 14,
      text: 'Hola {nombre}, ¿cómo andás? Hoy en {restaurante}: {promo}. Te esperamos. Pedí o reservá acá: {carta}',
    },
    reward: {
      enabled: true,
      text: '{nombre}, ya sumaste {visitas} visitas en {restaurante}. Tu próxima visita tiene {descuento}% de descuento y se aplica solo cuando pagás desde {carta}',
    },
    birthday: {
      enabled: true,
      text: '¡Feliz cumpleaños, {nombre}! En {restaurante} te regalamos el postre en tu próxima visita de este mes. Pedí o reservá acá: {carta}',
    },
  },
  promos: {
    1: '2x1 en pastas',
    2: 'el postre va de regalo con tu plato principal',
    3: '15% off en milanesas',
    4: '2x1 en pintas de cerveza',
    5: 'limonada de regalo con tu plato',
    6: '',
    0: 'el postre va de regalo con tu plato principal',
    fallback: 'tenemos los platos de siempre recién hechos',
  },
  alerts: { contacts: [] },
  whatsapp: { mode: 'evolution', url: '', instance: '', apikey: '', version: 'v2', chatwootUrl: '', cwAccount: '', cwConversation: '', cwToken: '' },
  pins: { mozo: '0000', admin: '1234' },
};

export const SEED_TABLES = 12;

// Los clientes de muestra usan este prefijo: nunca se les manda WhatsApp.
export const SAMPLE_PREFIX = '549000';
