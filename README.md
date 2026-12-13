# Carta, pedidos y fidelización para restaurantes

App web en Cloudflare (Workers + D1). Una sola URL sirve todo:

| Dirección | Para qué |
|---|---|
| `/` | Link de Instagram: carta, retiro, delivery y reserva con pedido pago |
| `/mesa/2` | QR de cada mesa: pedir, pagar y llamar al mozo |
| `/panel` | Mozos y dueño. PIN mozo `1111`, PIN dueño `1234` (cambialos en Ajustes) |

## Publicar (GitHub → Cloudflare)

1. Subí esta carpeta a un repositorio de GitHub.
2. Cloudflare → Storage & Databases → D1 → Create database → nombre `mesaya`. Copiá el **Database ID** y pegalo en `wrangler.toml` (`database_id`).
3. Cloudflare → Workers & Pages → Create → Import a repository → elegí el repo.
   Deploy command: `npx wrangler deploy`. Lo demás, como viene.
4. Abrí `https://TU-URL/panel`, entrá con `1234` y en **Ajustes** cargá:
   - Link de reseña de Google Maps
   - Evolution API: URL, instancia y API key (botón "Probar conexión")
   - Link de Chatwoot (opcional)

La base se crea sola con el restaurante de ejemplo en el primer ingreso.

## Para la demo en vivo

- **Fidelización → Modo demostración** (viene activado): la reseña llega 1 minuto después de marcar el pedido como entregado y la invitación a volver a los 3 minutos. Desactivalo para un restaurante real (90 minutos y 14 días, editables).
- En el panel tocá **Activar sonido** para escuchar los pedidos y llamados.
- Los pagos son simulados: no se cobra nada.

## Cómo funciona el seguimiento

- Cliente nuevo: se le piden nombre y WhatsApp una sola vez; quedan guardados en el teléfono.
- Pedido entregado → mensaje de reseña (máximo uno por mes por cliente).
- Días después → invitación a volver con la promo del día. Si volvió antes, no se manda.
- Cada 5 visitas (una por día) → la siguiente compra tiene 10% off, se aplica sola y se avisa por WhatsApp.
- Los mensajes salen por Evolution API desde el número del restaurante; las respuestas llegan a Chatwoot si la instancia lo tiene integrado.

## Desarrollo local

```
npm install
npm run dev
```

Fotos de ejemplo: ver `CREDITOS-FOTOS.md`.
