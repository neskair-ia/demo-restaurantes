# Scripts de prueba y datos de muestra

Se corren desde la carpeta del proyecto con Node.

## Pruebas
- `node scripts/e2e.mjs <url>`: prueba general (pedidos, reservas, panel, fidelización).
- `node scripts/mockevo.mjs wa.log`: WhatsApp simulado en el puerto 9911. Dejalo corriendo en otra terminal.
- `node scripts/new.mjs <url>`: prueba los mensajes, opiniones, promos, "Mostrar en vivo" y el bloqueo de clientes de muestra. Usa el WhatsApp simulado.
- `hours.mjs`, `flow.mjs` y `loyal.mjs`: pruebas puntuales de horarios, flujo y fidelización.

Usá estas pruebas solo contra la app local (`npx wrangler dev`, `http://127.0.0.1:8787`), nunca contra la app en vivo: cambian los ajustes.

## Datos de muestra (de cero)
1. `curl -s https://mesaya.app-neskair-personal.workers.dev/api/public/menu > livemenu.json`
2. `node scripts/gensample.cjs`: genera `sample.sql`. Borra clientes, pedidos, reservas, mensajes y opiniones, y carga 30 clientes con el prefijo `549000`.
3. `npx wrangler d1 execute mesaya --remote --file sample.sql -y`
4. Borrá `livemenu.json` y `sample.sql`. No se suben a GitHub.
