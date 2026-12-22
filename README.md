# Ivy Donas

La tienda de [ivydonas.com](https://ivydonas.com/) está en public/ y usa el Worker ivy-donas de Cloudflare Free. El index.html en la raíz corresponde al sitio anterior de GitHub Pages. No publicar la raíz como tienda.

## Producción

Los pedidos se coordinan por WhatsApp. El Worker usa la base D1 ivy-orders-produccion y CARD_MODE=live para pagos con tarjeta. WhatsApp no crea filas en D1. Cada push a `main` ejecuta [Publicar Ivy Donas](https://github.com/andresfunes/ivydonas/actions/workflows/production.yml) en GitHub Actions.

El flujo instala las dependencias con Node 24 y ejecuta `npm run check:production`. Solo si pasan las pruebas y la simulación de Wrangler se publica `ivy-donas` con `wrangler.production.jsonc`. El archivo predeterminado apunta a la tienda de prueba.

El paso de publicación recibe el secreto de Actions `CLOUDFLARE_API_TOKEN` con Individual Workers Editor solo para `ivy-donas`, sin permisos de rutas. Para rotarlo, crear otro token con el mismo alcance desde Settings → Builds → API token for external CI/CD y actualizar el secreto en GitHub. Las credenciales de Mercado Pago permanecen en el Worker.

### Publicación manual de respaldo

1. Ejecutar `npm ci` y `npm run check:production`.
2. Para una publicación autorizada ejecutar `npx wrangler deploy --config wrangler.production.jsonc`.
3. Comprobar ambas variantes del dominio y la redirección de www. Controlar que la portada de producción se pueda indexar y que la URL workers.dev devuelva noindex.

El registro sigue en DonWeb. La zona usa dell.ns.cloudflare.com y ray.ns.cloudflare.com. Las rutas ivydonas.com/* y www.ivydonas.com/* se gestionan en Workers Routes del panel de Cloudflare. Ambas apuntan a ivy-donas. Los cuatro registros A de GitHub Pages y el alias www a andresfunes.github.io tienen el proxy activado para que el Worker sirva la tienda. Conservar el sitio anterior durante la propagación. Para volver temporalmente al sitio anterior mientras esté disponible, se pueden desactivar las dos rutas manteniendo los registros. Para revertir solo el código, usar una versión previa de ivy-donas en Cloudflare.

## Desarrollo

Con Node 24, ejecutar `npm start` para ver http://127.0.0.1:4173 y `npm test` para probar la API con SQLite en memoria y respuestas de pago simuladas. La vista local solo arma mensajes de WhatsApp. No envía mensajes por su cuenta ni registra esas consultas como ventas.

## Entregas

Las tarifas, mínimos y polígonos se definen en `public/delivery.mjs`. El perímetro es una aproximación del mapa de referencia. El navegador consulta calle y número en [IDE Uruguay](https://direcciones.ide.uy/swagger-ui.html) después de 450 ms sin escribir. El apartamento tiene un campo separado y queda fuera de la consulta. Solo las sugerencias con puerta y coordenadas en Montevideo colocan el pin. El cliente puede corregirlo o marcar la ubicación manualmente si falla el servicio. La tarifa se determina por el pin, sin medir recorridos por calle. Confirmar por WhatsApp que el pin y la dirección coincidan. La zona cercana cuesta $100 y es gratis desde $900, la intermedia $150 desde $1.350 y la extendida $200 desde $1.800. El retiro en Pocitos es gratuito. Los mínimos se aplican al subtotal de las cajas.

En bases creadas antes del mapa, aplicar `migrations/0001_delivery.sql` una sola vez antes de publicar. Las bases nuevas usan directamente `schema.sql`. Los pedidos con tarjeta guardan la zona o retiro, el importe de envío y, para envíos, la dirección y el punto [latitud, longitud]. Los pedidos por WhatsApp incluyen el enlace al pin en el mensaje.

## Catálogo

La [publicación de Navidad](https://www.instagram.com/p/Df701Sivx14/) ofrece 12 mini donas por $450 UYU hasta el 23/12 de 2026 inclusive en Uruguay. La fecha y precio están en public/catalog.mjs. Actualizar también las etiquetas, descripción de pago y textos de la tienda para cada campaña. Al vencer, solo quedan consultas. Se usó un máximo provisional de 12 cajas por pedido. No hay control de cupos de producción. Confirmar disponibilidad, entrega, política de cancelaciones, privacidad y fotos antes del lanzamiento. Las imágenes de portada y Navidad son ilustraciones generadas, las otras provienen del sitio anterior.

## Cloudflare Workers Free

La [tienda de prueba](https://ivy-donas-prueba.ivydonas.workers.dev/) usa el Worker ivy-donas-prueba y D1 ivy-orders-prueba. La tabla orders y el índice ya están creados. No repetir el alta de la base. Para validar cambios ejecutar npm test y npx wrangler deploy --dry-run. El comando npx wrangler deploy actualiza la versión pública de prueba.

PREVIEW=true deshabilita el cobro incluso si hay credenciales. El sitio de prueba incluye una indicación noindex en public/_headers. Los enlaces a WhatsApp abren el contacto real. Los pedidos por WhatsApp no se guardan en D1.

## Prueba local de tarjetas

Ejecutar `./Probar-Mercado-Pago.command` en Terminal con Node 24. Usar las credenciales de prueba de Ivy Donas (Checkout API, Orders). La clave pública se entrega al SDK. El token solo se usa en el servidor para consultar Mercado Pago. El servidor comprueba que la cuenta sea de prueba de Uruguay y escucha en http://127.0.0.1:4175. Usar únicamente tarjetas y datos ficticios de prueba. Al cerrar con Ctrl+C se pierde la base SQLite en memoria. La producción y el Worker público de prueba siguen sin cobros.

## Preparación de Mercado Pago

En el simulador se verificó el rechazo OTHE y el reintento aprobado APRO para una caja de 450 UYU. El modo local exige un vendedor de prueba MLU. El servidor vuelve a cargar worker.mjs al cambiar el archivo. Recargar la página para actualizar el cliente.

La base ivy-orders-produccion ya tiene la tabla orders y el índice por fecha. El Worker tiene un límite de 15 solicitudes de checkout por IP por minuto. El código publicado bloquea ventas con tarjeta mientras CARD_MODE sea off. No se debe vincular la base de pruebas a producción.

1. Ya se configuró Order (Mercado Pago) en https://ivydonas.com/api/notify. Para repetir la prueba con CARD_MODE=off, usar Simular notificación en el panel de producción con Data ID ORDIVYCONFIGCHECK. Este identificador reservado comprueba la firma y consulta al vendedor sin crear una venta. Se validó la entrega desde el simulador oficial. Una venta real y su conciliación siguen sin probarse.
2. MP_ACCESS_TOKEN, MP_PUBLIC_KEY, MP_WEBHOOK_SECRET y MP_SELLER_ID ya están en los secretos del Worker ivy-donas. Para rotarlos, usar Conectar-Produccion.command con los cobros apagados. Usar el identificador del vendedor, distinto del identificador de aplicación. No publicar valores en Git, capturas ni chat.
3. Revisar stock, precio, vencimiento y entrega. Acordar quién consulta pedidos, plazos de conservación y seguimiento de estados pendientes. Preparar solo pedidos approved tras corroborar la operación en Mercado Pago.
4. Producción usa CARD_MODE=live. Comprobar que la clave pública corresponde a la misma cuenta y que el cobro se ofrece solo en ivydonas.com. Para detener ventas, volver a off y desplegar. Conservar las claves mientras se procesan notificaciones pendientes.

## Panel privado de pedidos

En una base nueva aplicá schema.sql y migrations/0002_admin.sql antes de desplegar. Para producción configurá el secreto ADMIN_CONFIG con email verificado, salt aleatoria, publicKey y privateKey VAPID en base64url y subject HTTPS. Conservá las claves para que sigan funcionando las suscripciones. Email Sending requiere el remitente configurado en wrangler.production.jsonc.

En cada iPhone agregá /pedidos/ a Inicio desde Safari, abrí el ícono e ingresá con un código propio. Los códigos duran 10 minutos y admiten cinco intentos. Las sesiones duran 90 días. Al vencer, ingresá de nuevo y reactivá los avisos. Si perdés un teléfono, cerrá las otras sesiones desde el que conservás. Probá los avisos en ambos.

Solo la transición a pago aprobado genera trabajo de preparación y avisos. WhatsApp sigue por su canal. El panel prioriza pedidos en curso y muestra hasta 100 pedidos. Cada canal se reintenta independientemente cada cinco minutos hasta 12 intentos. Para revisar fallos persistentes consultá SELECT count(*) FROM alerts WHERE attempts>=12. No registres suscripciones ni códigos en logs.
