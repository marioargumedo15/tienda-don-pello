# Tienda Don Pello — Guía para publicarla en internet

Esta es la aplicación de tu tienda: los clientes ven el catálogo, piden
lo que quieren, llevan su cuenta y pagan en la quincena en efectivo o por
transferencia. Tú, como administrador, ves el inventario, los pedidos y
todas las cuentas.

**Importante antes de empezar:**

- La tienda arranca **vacía**: hay que cargar los productos y los clientes
  se registran solos con su celular y su PIN. Los datos de la versión que
  tienes dentro de Muse **no se pasan automáticamente**; hay que volver a
  cargar los productos en el Inventario.
- La aplicación necesita **internet** para funcionar (es una página web).
- Esto **no es un .APK** de Play Store: es una app web que se instala en el
  celular desde Chrome con "Agregar a pantalla principal" (paso 8). Un
  .APK real es un paso aparte (con herramientas como Capacitor o
  PWABuilder) y no está incluido aquí.

Todo lo que necesitas es gratis para empezar: una cuenta de GitHub y una
cuenta de Vercel.

---

## Paso 1. Crea una cuenta en GitHub (si no tienes)

1. Entra a **github.com** y crea una cuenta con tu correo.
2. Confirma tu correo si te lo pide.

## Paso 2. Sube estos archivos a GitHub

1. En GitHub, haz clic en **New repository** (o el botón **+** arriba a la derecha → **New repository**).
2. Ponle de nombre, por ejemplo, `tienda-don-pello`.
3. Déjalo en **Public** y haz clic en **Create repository**.
4. En la página del repositorio vacío, busca el enlace **"uploading an existing file"** (subir un archivo existente) y haz clic ahí.
5. Arrastra **todos los archivos y carpetas de este proyecto** (`public`, `api`, `scripts`, `package.json`, `README_DEPLOY.md`, etc.) a esa página. No subas la carpeta `node_modules` si la ves (no hace falta; Vercel la instala sola).
6. Abajo, haz clic en el botón verde **Commit changes**.

> Consejo: si el navegador te pregunta, sube los archivos tal cual, sin
> cambiarles el nombre ni moverlos de carpeta.

## Paso 3. Crea una cuenta en Vercel y publica la tienda

1. Entra a **vercel.com** y haz clic en **Sign Up**. Elige **Continue with GitHub** (entrar con GitHub) y autoriza con tu cuenta de GitHub.
2. Ya dentro, haz clic en **Add New… → Project** (o **Import Project**).
3. Busca el repositorio `tienda-don-pello` en la lista y haz clic en **Import**.
4. No cambies nada de la configuración. Haz clic en **Deploy** (Publicar).
5. Espera un minuto. Cuando termine, Vercel te mostrará una dirección
   parecida a `tiendadonpello.vercel.app`. **Anótala**: esa es la dirección
   de tu tienda.

## Paso 4. Conecta la base de datos (MUY importante)

Sin este paso, los productos, pedidos y cuentas **se borrarían** cada vez
que Vercel reinicia el servidor. La base de datos es lo que guarda todo.

1. En Vercel, entra a tu proyecto (`tienda-don-pello`).
2. Arriba, haz clic en la pestaña **Storage**.
3. Haz clic en **Create Database** (o **Create**), elige **KV** (es la
   base de datos de llave-valor de Vercel) y haz clic en **Continue**.
4. Ponle un nombre (por ejemplo `tienda-kv`) y haz clic en **Create**.
5. Cuando te pregunte a qué proyecto conectarla, elige
   `tienda-don-pello` y confirma. Esto agrega solas dos variables
   (`KV_REST_API_URL` y `KV_REST_API_TOKEN`) a tu proyecto.
6. Vuelve a la pestaña **Deployments**, abre el último despliegue, haz
   clic en los tres puntos (⋯) y elige **Redeploy** (volver a publicar).
   Esto es necesario para que la tienda empiece a usar la base de datos.

> El plan gratuito de KV alcanza de sobra para una tiendita: guarda
> miles de productos, pedidos y pagos.

## Paso 5. Entra por primera vez como administrador

1. Abre la dirección de tu tienda (por ejemplo `tiendadonpello.vercel.app`).
2. En **Usuario o celular** escribe `@ARGUMEDO`.
3. En **Clave o PIN** escribe cualquier cosa y toca **Iniciar sesión**.
4. Como es la primera vez, te pedirá **crear tu clave**: escríbela dos
   veces (mínimo 6 caracteres) y toca **Crear mi clave y entrar**.
5. **No compartas esa clave con nadie**: es la única que abre el panel
   de administrador. Si algún día la quieres cambiar, lo haces dentro
   del panel, en **Ajustes → Cambiar mi clave**.

## Paso 6. Carga tus productos

1. Ya dentro del panel, ve a **Inventario**.
2. Llena el formulario: nombre, categoría, precio (en pesos, sin puntos
   ni comas; por ejemplo `2500`), inventario (cuántas unidades tienes) y
   foto (opcional, máximo ~500 KB).
3. Toca **Guardar producto**. Repite con cada producto.
4. Si un producto no tiene foto, se muestra una ilustración según su
   categoría (dulces, papas, bebidas, galletas u otros).

## Paso 7. Tus clientes se registran solos

1. Cada cliente abre la dirección de la tienda en su celular.
2. Toca **Crear mi cuenta**, escribe su nombre, su celular y un PIN de
   4 a 6 números.
3. Después entra con su **celular + PIN** y ve solo su catálogo, sus
   pedidos y su cuenta. **Nadie ve la cuenta de otro**: solo tú, como
   administrador, ves todas las cuentas.

## Paso 8. Instalarla en el celular como si fuera una app

En el celular, con Chrome:

1. Abre la dirección de la tienda.
2. Toca los **tres puntos** (⋮) arriba a la derecha.
3. Toca **Agregar a pantalla principal** (o **Instalar app**).
4. Acepta. Quedará un ícono de "Don Pello" en la pantalla principal,
   igual que cualquier aplicación.

---

## Cómo funciona el día a día

- **Un cliente pide:** elige productos, hace el pedido, el inventario
  baja solo y el valor se suma a su cuenta. Gana 1 punto por cada
  $1.000 comprados.
- **Repetir último pedido:** en el catálogo hay un botón para volver a
  pedir lo mismo de la última vez.
- **Combo del día:** en **Ajustes** eliges un producto y un precio
  promocional; aparece destacado en el catálogo.
- **El cliente paga en la quincena:** puede registrar un abono (pago
  parcial) desde su cuenta, en efectivo o por transferencia.
  - **Efectivo:** queda confirmado de inmediato.
  - **Transferencia:** queda **pendiente** hasta que tú la confirmes
    en **Cuentas → Ver cuenta → Confirmar transferencia**.
- **Poner al día:** en **Cuentas**, junto a cada cliente que debe, hay
  un botón **Poner al día**. Eliges efectivo o transferencia y se
  registra el pago total: el saldo queda en $0 y el cliente queda
  **Al día**. Si el cliente tiene una transferencia pendiente, la
  aplicación te avisa antes para que no cobres dos veces lo mismo.
- **Si un pago fue un error:** en el historial de pagos de ese cliente
  puedes **Anularlo** y el saldo se recalcula solo.
- **Pedidos:** en **Pedidos** puedes marcar cada pedido como
  **Entregado** o **Cancelado** (al cancelar, el inventario vuelve).
- **Resumen:** arriba verás 4 tarjetas: total por cobrar, clientes que
  deben, pedidos de hoy y productos con poco inventario. Abajo, los
  pedidos recientes y los más vendidos.

---

## Si algo sale mal

- **"La tienda no guarda los productos / se borra todo":** casi seguro
  falta el paso 4 (base de datos KV). Revisa en Vercel que el proyecto
  tenga la base KV conectada y haz un **Redeploy**.
- **"No puedo entrar como administrador":** revisa que escribas
  `@ARGUMEDO` tal cual (con la arroba). La clave distingue mayúsculas
  de minúsculas. Si la olvidaste, entra con la clave actual… y si ya no
  la recuerdas, tendrás que borrar la base de datos KV en Vercel y
  crearla de nuevo (se pierden los datos y se empieza de cero: es el
  único modo, porque las claves se guardan cifradas y nadie, ni
  Vercel, puede recuperarlas).
- **"Un cliente no puede entrar":** que revise que escribe su celular
  sin espacios y el PIN correcto. Si olvidó el PIN, tú no puedes verlo
  (está cifrado); por ahora, el cliente debe crear una cuenta nueva
  con otro celular, o avisar para que se le registre el pago
  manualmente en **Cuentas**.
- **"La foto no sube":** la foto debe pesar menos de ~500 KB. Tómala
  con menos calidad o recórtala antes de subirla.
- **"La página se ve rara o no carga":** revisa que estés en la
  dirección correcta (`*.vercel.app`) y que tengas internet. Prueba
  cerrar y volver a abrir el navegador.
- **"El pedido dice que no hay inventario":** revisa en **Inventario**
  cuántas unidades quedan de ese producto y súbele el número si ya
  repusiste.

---

## Qué hay en cada carpeta (por si alguien te ayuda con el código)

- `public/` — lo que se ve en el navegador: `index.html`, `app.js`,
  `styles.css` y `manifest.json` (para instalarla en el celular).
- `api/` — el servidor: una ruta por archivo (`auth/*`, `products.js`,
  `orders.js`, `accounts.js`, `payments.js`, `pay-settle.js`,
  `settings.js`, `stats.js`) y dos archivos compartidos: `_store.js`
  (dónde se guardan los datos: KV o memoria) y `_auth.js` (sesiones y
  claves). `_lib.js` tiene las cuentas, los puntos y la quincena.
- `scripts/` — herramientas: `smoke-test.mjs` (prueba automática del
  flujo completo, se corre con `npm test`) y `make-icons.mjs` (genera
  los íconos de la app).
- `package.json` — la única dependencia es `@vercel/kv`.
