# Resumen para seguir en un chat nuevo

## Qué es
App de restaurante (demo "Don Tito", bodegón porteño) para mostrarle a dueños de locales. Mobile-first, en español de Argentina con botón ES/EN.
- **Carta del cliente:** pedir desde la mesa (QR), para llevar, delivery o reservando. Pago **de prueba** con propina opcional, llamar al mozo, seguimiento en vivo, registro con cumpleaños, fidelización.
- **Panel del dueño y del equipo:** pedidos en vivo con sonido, comandas, llamados, reservas, agotados, resumen, clientes, opiniones, WhatsApp, promos y ajustes.
- **WhatsApp automático:** confirmado, listo, recordatorio de reserva, reseña, volvé, cumpleaños, descuento, informe semanal y resumen mensual, más "Mostrar en vivo" para demos.

## Links
- Carta (Instagram): https://mesaya.app-neskair-personal.workers.dev/dontito
- Mesa 2: https://mesaya.app-neskair-personal.workers.dev/dontito/mesa/2 (mesas 1 a 12)
- Panel: https://mesaya.app-neskair-personal.workers.dev/dontito/panel
- Los links viejos sin `/dontito` siguen funcionando.
- No hay alta de locales: es un solo local.

## PIN
- Dueño: `1234`. Equipo: `0000`. Se cambian en Ajustes.
- El panel pide el PIN siempre, cada vez que se abre o se recarga.

## Cómo está armada
- `src/worker.js`: todo el servidor.
  - API pública (`/api/public/...`) y del panel (`/api/staff/...`).
  - La base de datos se arma sola al arrancar: `SCHEMA` + `MIGRATIONS` y `SCHEMA_VERSION`. Para una columna nueva, sumá un `ALTER TABLE` a `MIGRATIONS` y subí `SCHEMA_VERSION`.
  - Cola de WhatsApp (`processQueue`, cron cada minuto), informes (`dailyJobs`) y atribución de mensajes (`whichMessage`).
- `src/seed.js`: carta de ejemplo, ajustes por defecto y `SAMPLE_PREFIX = '549000'`.
- `public/index.html`: carga el panel si la dirección tiene `/panel`; si no, la carta.
- `public/js/cliente.js`: la carta. `BASE` es el prefijo del local (`/dontito`).
- `public/js/panel.js`: el panel.
- `public/js/i18n.js`: traducción ES/EN en vivo.
- `public/js/lib.js`: utilidades.
- `public/css/*`: estilos.
- `public/img/*`: fotos de Wikimedia; los créditos están en `CREDITOS-FOTOS.md`.
- `wrangler.toml`: Worker `mesaya`, cuenta `525aa86c79af2c6ca88d7f42d5971349` y base D1 `mesaya`.

## Cómo se publica
- El código está en GitHub, en `neskair-ia/demo-restaurantes`, rama `main`.
- Con Cloudflare conectado a GitHub (Worker `mesaya` → Configuración → Compilaciones), cada push a `main` se publica solo en 1 o 2 minutos.
- A mano también se puede: `npx wrangler deploy` desde la carpeta del proyecto.
- Para comprobar qué versión está en vivo, mirá `/version.txt`.

## Claves (solo nombres)
- No hay secretos de Cloudflare en uso.
- La conexión de WhatsApp se carga desde el panel (Ajustes → WhatsApp) y queda guardada en la base de datos, nunca en el código. Hoy está en modo Chatwoot: todos los mensajes van a una conversación de prueba. Sus campos son: URL de Chatwoot, cuenta, conversación y token. Para Evolution API: URL, instancia y apikey.
- Mercado Pago: no está activo. El pago es de prueba.
- Chat con IA: esta app no tiene.
- `.dev.vars` (claves locales) está en `.gitignore`.

## Reglas
- **Nunca mandar WhatsApp a clientes de muestra (prefijo `549000`).** Está bloqueado en tres lugares:
  - en `sendWhatsApp`;
  - en `sendOne`, que los marca "omitido";
  - en grupos y listas, que los excluyen con `customers.sample = 1`.
- Nada de cobros reales. No activar Mercado Pago.
- No mostrar claves ni links privados en el chat. No regenerar claves que funcionan.
- Textos en español de Argentina, simples, sin la palabra "cafetería".
- "Desarrollado por Neskair" al pie de la carta y del menú del panel.

## Datos de muestra
- 30 clientes (`549000…`), unos 180 pedidos, 40 reservas, unos 235 mensajes y 69 opiniones, la mayoría de 4 y 5 estrellas.
- Alrededor de un tercio de las ventas vino por mensajes.
- Se generan con el script `gensample.cjs`, que está fuera del repositorio. Para empezar de cero, se borran las tablas de clientes, pedidos, reservas, mensajes y opiniones.

## Pendientes
- Conectar Cloudflare con GitHub (lo hace el dueño de la cuenta) y comprobar `/version.txt`.
- Opcional: pasar la conexión de WhatsApp a secretos de Cloudflare en lugar de la base de datos.
- Chat con IA por WhatsApp: no existe. Hay que verlo aparte.
