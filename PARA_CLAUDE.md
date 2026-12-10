# DEC Tracker — instrucciones para Claude

Sos el encargado de instalar, publicar y dejar funcionando DEC Tracker en esta computadora.
Hablale al usuario en español rioplatense (voseo), simple y sin jerga técnica. El usuario no programa.

## Qué es

Panel web para una agencia (DEC Performance) que maneja Meta Ads y Mercado Libre de varias marcas.
Tiene una lista de marcas; al elegir una se abre su panel con:
- **Resumen**: tarjetas de métricas con comparación contra el período anterior y objetivos, gráfico diario y el camino de la facturación a la ganancia neta.
- **Anuncios Meta**: por campaña, conjunto o anuncio, con las columnas que se elijan.
- **Órdenes de Mercado Libre**: comisión real, envío, costo y margen de cada una, con exportación a CSV.
- **Productos**: margen por SKU, stock y días de stock.
- **Costos**: porcentajes, costo por orden, tipo de cambio de Meta y gastos fijos por mes.
- **Conexiones** y **Métricas**: las métricas son fórmulas editables y se pueden crear nuevas.

Hay usuarios con login y tres roles:
- **admin**: todo.
- **equipo**: todas las marcas, edita.
- **cliente**: solo sus marcas, solo lectura.

El usuario quiere que funcione **en internet, desde cualquier computadora**, no solo local.

## Cómo está hecho

- Node.js 24 o más nuevo, **sin dependencias de npm**. Usa `node:http`, `node:sqlite` y `fetch`.
- Base SQLite en `DATA_DIR` (por defecto `./data/tracker.db`).
- Archivos:
  - `server.js`: rutas de la API, permisos y archivos estáticos.
  - `lib/db.js`: esquema de la base.
  - `lib/auth.js`: usuarios, sesiones por cookie, scrypt y freno a intentos de login.
  - `lib/metrics.js`: variables base, métricas por defecto y parser seguro de fórmulas (sin eval).
  - `lib/meta.js`: Meta Marketing API. Cada marca se conecta con "Conectar con Facebook" (OAuth, token de unos 60 días) o pegando un token; si no tiene, usa el de la agencia.
  - `lib/ml.js`: Mercado Libre, con OAuth por marca (app de la marca o de la agencia), órdenes, `/shipments/{id}/costs` e ítems.
  - `lib/sync.js`: sincronización manual y automática cada hora (3 días; la primera vez, 90).
  - `lib/demo.js`: marca de ejemplo con datos inventados.
  - `public/`: interfaz (HTML, CSS y JS sin frameworks).
  - `Dockerfile`: listo para Railway o cualquier servicio con Docker.
- Variables de entorno:

  | Variable | Para qué |
  |---|---|
  | `PORT` | Puerto (lo pone el host) |
  | `HOST` | `0.0.0.0` en servidor |
  | `DATA_DIR` | Carpeta del disco persistente (`/data`) |
  | `PUBLIC_URL` | Dirección pública con https, sin barra final |
  | `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Crean el primer admin si no hay usuarios |
  | `SETUP_KEY` | Opcional. Deja crear el primer admin desde la web con esa clave |

## Paso 1 — Probarla en esta computadora

1. Verificá `node --version`. Tiene que ser 24 o más nuevo. Si no, pedile al usuario que instale Node 24 LTS desde nodejs.org.
2. Copiá la carpeta del proyecto a un lugar fijo y corré `node server.js`. En Windows también sirve `INICIAR.bat`.
3. Abrí http://localhost:4321. La primera vez pide crear el administrador; lo crea el usuario con su email y su clave.
4. En **Ajustes de agencia → Crear marca de ejemplo** se puede ver el panel con datos inventados.
5. Revisá que ande:
   - las pestañas Resumen, Anuncios, Órdenes, Productos, Costos, Conexiones y Métricas;
   - **Editar tablero**;
   - crear una métrica, por ejemplo `profit - spend * 0.1`;
   - crear un usuario cliente con una sola marca, entrar con él y confirmar que no ve otras marcas ni puede editar.

## Paso 2 — Publicarla en internet (Railway)

Railway cuesta unos USD 5 por mes (plan Hobby) y permite un disco persistente para SQLite.
Si el usuario prefiere otro servicio con Docker y disco persistente (Render con disk, Fly.io con volume, un VPS), adaptá los mismos pasos.

1. **El usuario** crea la cuenta en https://railway.com y activa el plan Hobby. Vos no creás cuentas ni cargás datos de pago.
2. Instalá la CLI con `npm install -g @railway/cli`, o con `--prefix` en una carpeta de herramientas si el usuario no quiere instalaciones globales. Pedí permiso antes de instalar.
3. `railway login`. Se abre el navegador y el usuario inicia sesión él mismo.
4. Desde la carpeta del proyecto:
   - `railway init`: crea el proyecto con el nombre `dec-tracker`.
   - `railway up`: sube y construye con el Dockerfile.
   - `railway domain`: genera la dirección pública `https://….up.railway.app`.
   - Agregá un volumen montado en `/data`. Puede ser con `railway volume add` (mirá `railway volume --help`) o desde el panel web: servicio → Settings → Volumes.
   - Variables: `PUBLIC_URL` con la dirección del paso anterior, `ADMIN_EMAIL` y `ADMIN_PASSWORD`. Pedile al usuario que escriba él la clave, en la terminal o en el panel de Railway (servicio → Variables), no en el chat. Usá `railway variables --help` para ver la sintaxis vigente.
   - Volvé a desplegar con `railway up` o `railway redeploy`.
5. Probá `https://…/health`: tiene que responder `{"ok":true}`. Después entrá con el admin y pedile al usuario que cambie la clave desde **Cambiar mi clave**.
6. Confirmá que los datos sobreviven a un redeploy. Para eso, creá la marca de ejemplo, volvé a desplegar y fijate que siga ahí. Si se borra, el volumen no está montado en `/data`.
7. Si el usuario tiene dominio propio, por ejemplo `tracker.decperformance.com`, se agrega en Railway (Settings → Domains) y se cambia `PUBLIC_URL`.

## Paso 3 — Conectar Meta y Mercado Libre (una sola vez para toda la agencia)

Seguí `GUIA_CONEXIONES.md` junto con el usuario, paso a paso.

- **Meta:** app de tipo Business con el producto Marketing API, y un usuario del sistema en el Business Manager. Hay que asignarle las cuentas publicitarias de los clientes con "Ver rendimiento" y generar un token que no vence con `ads_read` y `business_management`.
- **Mercado Libre:** app en el devcenter de Mercado Libre. La URI de redirección es exactamente `PUBLIC_URL + /api/ml/callback`, con PKCE apagado y los scopes read y offline_access.
- **Los tokens y las claves los pega el usuario en la app** (Ajustes de agencia), nunca en el chat.
- Para cada marca: **+ Agregar marca → Conexiones**, elegir la cuenta publicitaria y conectar Mercado Libre. Después cargar **Costos** y el costo de cada producto en **Productos**.
- Si una API cambió (versiones de Meta Graph, endpoints de Mercado Libre), revisá la documentación oficial actual y ajustá `lib/meta.js` o `lib/ml.js`.
  - Meta usa `meta_api_version`, que se cambia en Ajustes y por defecto es `v24.0`. Si Meta la dio de baja, subila.
  - Mercado Libre: `/orders/search`, `/shipments/{id}/costs`, `/users/{id}/items/search` y `/items?ids=`.

## Personalización (lo que el usuario puede pedir)

- **Nombre y marca de la app:** el texto "DEC Tracker" está en `public/index.html` (logo y `<title>`) y en el login de `public/app.js` (función `showLogin`). Los colores están en `public/styles.css`, en las variables de `:root`. Para poner el logo de la agencia, va en `public/` y se reemplaza `.logo-mark`.
- **Métricas:** se editan desde la app (pestaña Métricas). Las de fábrica están en `DEFAULT_METRICS` de `lib/metrics.js`. Para agregar un dato base nuevo, por ejemplo uno más de Meta, hay que hacer tres cambios:
  1. agregarlo en la tabla y en el sync;
  2. agregarlo en `BASE_INFO` y en `META_VARS` o `ML_VARS`;
  3. sumarlo en `dailyBase` y en `adsTable`.
- **Tablero por defecto:** `DEFAULT_LAYOUT` y `DEFAULT_ADS_COLUMNS` en `lib/metrics.js`. Cada marca puede cambiarlo desde la app.
- **Roles y permisos:**
  - En `server.js`, el mapa `PERMS` y `PUBLIC_ROUTES`. Por defecto, GET lo puede hacer cualquier usuario con acceso a la marca y escribir es para admin y equipo.
  - En `public/app.js`, `CLIENT_TABS` define qué pestañas ve un cliente. Las clases `edit-only` y `admin-only` esconden botones; el servidor igual valida.
- **Pendiente para una etapa 2:**
  - gasto de Mercado Ads automático (API de advertising de Mercado Libre);
  - liquidación exacta de Mercado Libre (percepciones, retenciones, almacenamiento FULL);
  - Google Ads y TikTok Ads;
  - alertas por email o WhatsApp;
  - reportes programados.

Después de cada cambio, corré `node --check` sobre los archivos tocados, probalo local y volvé a desplegar con `railway up`.

## Reglas

- No inventes resultados: probá cada cosa antes de decir que anda.
- No publiques el código en repositorios públicos.
- No guardes tokens ni claves en archivos del proyecto ni en el chat. Van en la app o en las variables del servidor.
- La base del servidor tiene los datos de los clientes. Antes de cualquier cambio de esquema o migración, hacé una copia, por ejemplo con `railway volume` o descargando `/data/tracker.db`.
