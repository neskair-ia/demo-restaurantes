// Datos iniciales: restaurante de ejemplo, carta, mesas y textos de WhatsApp.

const g = (id, name, type, options, extra = {}) => ({ id, name, type, options, ...extra });
const o = (id, name, price = 0) => ({ id, name, price });

const PUNTO = g('punto', 'Punto de la carne', 'single', [o('jugoso', 'Jugoso'), o('apunto', 'A punto'), o('cocido', 'Cocido')], { required: true });
const GUARNICION = g('guarnicion', 'Guarnición', 'single', [o('papas', 'Papas fritas'), o('pure', 'Puré de papas'), o('ensalada', 'Ensalada mixta'), o('provenzal', 'Papas a la provenzal', 1500)], { required: true });
const SALSA = g('salsa', 'Salsa', 'single', [o('fileto', 'Fileto'), o('crema', 'Crema'), o('mixta', 'Mixta'), o('bolognesa', 'Bolognesa', 2000), o('manteca', 'Manteca y queso')], { required: true });

export const SEED_CATEGORIES = ['Entradas', 'Principales', 'Pastas', 'Ensaladas', 'Guarniciones', 'Bebidas', 'Postres'];

export const SEED_PRODUCTS = [
  ['Entradas', 'Provoleta a la parrilla', 'Con orégano, ají molido y aceite de oliva.', 9800, '/img/provoleta.jpg', [
    g('extras', 'Agregados', 'multi', [o('tomate', 'Tomates asados', 1200), o('morron', 'Morrón asado', 1200)])]],
  ['Entradas', 'Empanadas de carne (2 u.)', 'Carne cortada a cuchillo, como las de la abuela.', 5600, '/img/empanadas.jpg', [
    g('coccion', 'Cocción', 'single', [o('horno', 'Al horno'), o('fritas', 'Fritas')], { required: true })]],
  ['Entradas', 'Rabas', 'Con limón y salsa alioli.', 14500, '/img/rabas.jpg', []],

  ['Principales', 'Milanesa napolitana', 'De ternera, con jamón, salsa de tomate y muzzarella gratinada.', 18900, '/img/napolitana.jpg', [
    GUARNICION,
    g('sacar', 'Sacar', 'multi', [o('sinjamon', 'Sin jamón'), o('sinsalsa', 'Sin salsa'), o('sinoregano', 'Sin orégano')]),
    g('extras', 'Agregados', 'multi', [o('huevo', 'Huevo frito', 1500), o('dobleqs', 'Doble muzzarella', 2000)])], 'Más pedido'],
  ['Principales', 'Milanesa de pollo', 'Pechuga empanada y crocante.', 15900, '/img/milanesa.jpg', [
    GUARNICION,
    g('extras', 'Agregados', 'multi', [o('huevo', 'Huevo frito', 1500), o('napo', 'Hacela napolitana', 3000)])]],
  ['Principales', 'Bife de chorizo 400 g', 'A la parrilla, con chimichurri casero.', 24900, '/img/bife.jpg', [
    PUNTO, GUARNICION,
    g('sacar', 'Sacar', 'multi', [o('sinchimi', 'Sin chimichurri'), o('sinsal', 'Sin sal')])]],
  ['Principales', 'Hamburguesa de la casa', 'Doble carne, cheddar, panceta, lechuga y tomate. Con papas.', 16500, '/img/hamburguesa.jpg', [
    PUNTO,
    g('sacar', 'Sacar', 'multi', [o('sincebolla', 'Sin cebolla'), o('sintomate', 'Sin tomate'), o('sinlechuga', 'Sin lechuga'), o('sinpanceta', 'Sin panceta')]),
    g('extras', 'Agregados', 'multi', [o('huevo', 'Huevo frito', 1500), o('cheddar', 'Cheddar extra', 1500)])]],
  ['Principales', 'Pollo grillé', 'Suprema a la plancha con limón y hierbas.', 14900, '/img/pollo.jpg', [GUARNICION]],

  ['Pastas', 'Sorrentinos de jamón y queso', 'Pasta casera rellena.', 15500, '/img/sorrentinos.jpg', [
    SALSA, g('extras', 'Agregados', 'multi', [o('rallado', 'Queso rallado extra', 800)])]],
  ['Pastas', 'Ñoquis de papa', 'Hechos en casa todos los días.', 12900, '/img/noquis.jpg', [
    SALSA, g('extras', 'Agregados', 'multi', [o('rallado', 'Queso rallado extra', 800)])]],
  ['Pastas', 'Tallarines caseros', 'Al huevo, cortados a mano.', 12500, '/img/tallarines.jpg', [
    SALSA, g('extras', 'Agregados', 'multi', [o('rallado', 'Queso rallado extra', 800)])]],

  ['Ensaladas', 'Ensalada mixta', 'Lechuga, tomate y cebolla.', 7900, '/img/mixta.jpg', [
    g('sacar', 'Sacar', 'multi', [o('sincebolla', 'Sin cebolla'), o('sintomate', 'Sin tomate')]),
    g('aderezo', 'Aderezo', 'single', [o('aceite', 'Aceite y vinagre'), o('limon', 'Aceite y limón'), o('sin', 'Sin aderezo')], { required: true })]],
  ['Ensaladas', 'Ensalada César', 'Lechuga, pollo grillé, croutons, parmesano y aderezo césar.', 13900, '/img/caesar.jpg', [
    g('sacar', 'Sacar', 'multi', [o('sincroutons', 'Sin croutons'), o('sinpollo', 'Sin pollo'), o('aderezoaparte', 'Aderezo aparte')])]],

  ['Guarniciones', 'Papas fritas', 'Porción grande.', 6500, '/img/papas.jpg', [
    g('extras', 'Agregados', 'multi', [o('cheddar', 'Cheddar y panceta', 2500), o('provenzal', 'A la provenzal', 1000)])]],
  ['Guarniciones', 'Puré de papas', 'Con manteca y nuez moscada.', 5900, '/img/pure.jpg', []],

  ['Bebidas', 'Gaseosa 500 ml', '', 3500, '/img/gaseosa.jpg', [
    g('sabor', 'Elegí', 'single', [o('coca', 'Coca-Cola'), o('cocazero', 'Coca-Cola Zero'), o('sprite', 'Sprite'), o('fanta', 'Fanta')], { required: true }),
    g('vaso', 'Vaso', 'multi', [o('hielo', 'Con hielo'), o('limon', 'Con limón')])]],
  ['Bebidas', 'Agua mineral 500 ml', '', 2800, '/img/agua.jpg', [
    g('tipo', 'Elegí', 'single', [o('singas', 'Sin gas'), o('congas', 'Con gas')], { required: true })]],
  ['Bebidas', 'Limonada', 'Con menta y jengibre.', 4900, '/img/limonada.jpg', [
    g('tam', 'Tamaño', 'single', [o('vaso', 'Vaso'), o('jarra', 'Jarra 1 litro', 5000)], { required: true })]],
  ['Bebidas', 'Cerveza tirada (pinta)', '', 5200, '', [
    g('estilo', 'Estilo', 'single', [o('rubia', 'Rubia'), o('roja', 'Roja'), o('negra', 'Negra')], { required: true })]],
  ['Bebidas', 'Copa de vino', '', 6200, '/img/vino.jpg', [
    g('varietal', 'Varietal', 'single', [o('malbec', 'Malbec'), o('cabernet', 'Cabernet Sauvignon'), o('torrontes', 'Torrontés')], { required: true })]],

  ['Postres', 'Flan casero', '', 5900, '/img/flan.jpg', [
    g('con', 'Acompañado con', 'single', [o('ddl', 'Dulce de leche'), o('crema', 'Crema'), o('mixto', 'Mixto', 800), o('solo', 'Solo')], { required: true })]],
  ['Postres', 'Tiramisú', 'Receta de la casa.', 7200, '/img/tiramisu.jpg', []],
  ['Postres', 'Helado (2 bochas)', '', 5500, '/img/helado.jpg', [
    g('sabores', 'Sabores', 'multi', [o('ddl', 'Dulce de leche'), o('choco', 'Chocolate'), o('frutilla', 'Frutilla'), o('limon', 'Limón'), o('vainilla', 'Vainilla')], { required: true, min: 1, max: 2 })]],
];

export const SEED_SETTINGS = {
  restaurant: {
    name: 'Don Tito',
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
    closedDays: [],
  },
  loyalty: { enabled: true, visits: 5, discount: 10 },
  automations: {
    demo: true,
    review: {
      enabled: true,
      delayMinutes: 90,
      text: 'Hola {nombre}, gracias por venir a {restaurante}. ¿Cómo estuvo todo? Si te gustó, nos ayudás mucho dejando tu reseña en Google: {link_resena}\n{progreso}',
    },
    comeback: {
      enabled: true,
      delayDays: 14,
      text: 'Hola {nombre}, ¿cómo andás? Hoy en {restaurante}: {promo}. Te esperamos. Pedí o reservá acá: {link}',
    },
    reward: {
      enabled: true,
      text: '{nombre}, ya sumaste {visitas} visitas en {restaurante}. Tu próxima visita tiene {descuento}% de descuento y se aplica sola cuando pagás desde {link}',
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
  whatsapp: { mode: 'evolution', url: '', instance: '', apikey: '', version: 'v2', chatwootUrl: '', cwAccount: '', cwConversation: '', cwToken: '' },
  pins: { mozo: '1111', admin: '1234' },
};

export const SEED_TABLES = 12;
