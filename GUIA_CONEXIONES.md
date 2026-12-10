# DEC Tracker: cómo dejarlo andando

## Dónde vive

La app va en un servidor en internet (Railway) con su propia dirección `https://…`, para que el equipo y los clientes entren desde cualquier computadora o celular con usuario y clave.
Los datos quedan en un disco del servidor (`/data`), no en esta PC.

Variables que se cargan en el servidor:

| Variable | Valor |
|---|---|
| `ADMIN_EMAIL` | email del primer administrador |
| `ADMIN_PASSWORD` | su clave inicial (mínimo 8 caracteres; después se cambia desde la app) |
| `PUBLIC_URL` | la dirección pública, p. ej. `https://dec-tracker.up.railway.app` |

Disco (volumen) montado en `/data`. El puerto lo pone Railway solo.

## Usuarios

- **Administrador**: todo, incluidos tokens de Meta / Mercado Libre y usuarios.
- **Equipo**: ve y edita todas las marcas.
- **Cliente**: solo ve las marcas que se le asignan, sin poder cambiar nada.

Se crean en **Usuarios** (menú de la izquierda, solo administradores).

## Probarla en esta PC (opcional)

Doble clic en `INICIAR.bat` → http://localhost:4321. La primera vez pide crear el administrador.

## Conectar una marca (lo de todos los días)

Cada marca se conecta sola, desde **la marca → Conexiones**. No hace falta conectar nada de la agencia.

- **Meta Ads:** tocá **Conectar con Facebook** → entrá con el Facebook que administra la cuenta publicitaria de la marca → **Continuar**.
  Vuelve sola. Si ese Facebook ve una sola cuenta publicitaria, la conecta; si ve varias, elegís cuál.
- **Mercado Libre:** tocá **Conectar Mercado Libre** → entrá con la cuenta de Mercado Libre de la marca → **Permitir**. Vuelve sola.
- Si no tenés el acceso del cliente, tocá **Copiar enlace para el cliente** y mandáselo. Cuando toque "Continuar" o "Permitir", ve una pantalla de "Listo" y la marca queda conectada.

La conexión de Mercado Libre se renueva sola. La de Meta dura unos 60 días: la app avisa con la fecha ("renovar antes del…") y se renueva tocando **Volver a conectar con Facebook**.

Los botones aparecen cuando hay una "app" de Meta y una de Mercado Libre cargadas, **en la marca** (Conexiones → Datos de la app) **o una sola vez para todas en Ajustes de agencia**. Abajo está cómo crearlas.

## 1. App de Meta (una vez)

Se crea con el Facebook que va a tocar "Conectar con Facebook". Si es el de la agencia, sirve para todas las marcas y se carga en **Ajustes de agencia**. Si es el del cliente, se carga en la marca.

1. https://developers.facebook.com/apps → **Crear app** → caso de uso **Otro** → tipo **Empresa (Business)**.
2. Agregá el producto **Inicio de sesión con Facebook para empresas** → **Configuraciones** → **Crear configuración**:
   tipo de token **Token de acceso de usuario**, permisos **ads_read** y **business_management**. Copiá el **ID de configuración**.
3. En **Inicio de sesión con Facebook para empresas → Configuración**, en **URI de redireccionamiento de OAuth válidos**, pegá la dirección que muestra el Tracker (termina en `/api/meta/callback`).
4. **Configuración de la app → Básica:** copiá **Identificador de la app** y **Clave secreta**.
5. En el Tracker pegá App ID, Clave secreta e ID de configuración → **Guardar**. Listo: aparece **Conectar con Facebook**.

Importante: mientras la app no pase la revisión de Meta, el botón funciona **solo con Facebooks que tienen un rol en la app** (administrador, desarrollador o evaluador).
Si conecta el Facebook de la agencia que creó la app, no hay que hacer nada más. Si conecta el cliente con su Facebook, agregalo como **evaluador** en la app (Roles de la app → Roles) y que acepte la invitación.

## 2. App de Mercado Libre (una vez)

Igual que con Meta: con la cuenta de la agencia sirve para todas las marcas (Ajustes de agencia); con la cuenta de la marca, se carga en la marca.

1. https://developers.mercadolibre.com.ar/devcenter → **Crear aplicación**. Completá nombre, descripción y logo.
2. En **URIs de redirección** pegá la dirección que muestra el Tracker (termina en `/api/ml/callback`). **PKCE** desactivado.
3. Permisos: **read**, **offline_access** y los temas de Usuarios, Ventas / Órdenes, Publicaciones y Envíos. Sin offline_access la conexión se corta a las 6 horas.
4. Copiá **App ID** y **Clave secreta**, pegalos en el Tracker → **Guardar**. Listo: aparece **Conectar Mercado Libre**.

## Otra forma para Meta: pegar un token

Si ya tenés un token de un usuario del sistema (no vence), en la marca → Conexiones → **Otra forma: pegar un token de Meta**. Si ve una sola cuenta publicitaria, la conecta sola.

## 3. Agregar una marca

1. **+ Agregar marca** → nombre, país de Mercado Libre y moneda.
2. En **Conexiones**: **Conectar con Facebook** y **Conectar Mercado Libre** (ver arriba). Trae 90 días de historia.
3. En **Costos**:
   - % de impuestos, % de cuotas, otros % y costo por orden.
   - **Tipo de cambio de Meta**: si la cuenta publicitaria factura en USD, cuánto vale 1 USD en la moneda de la marca.
   - Gastos fijos del mes: sueldos, fee de agencia, depósito, etc.
4. En **Productos**: cargá el **costo unitario** de cada SKU. Sin eso, la ganancia sale inflada (la app te avisa cuáles faltan).

## Qué trae cada conexión

- **Meta**, por día, por campaña, conjunto y anuncio: gasto, impresiones, alcance, clics, clics en el enlace, visitas, compras y valor, carritos, pagos iniciados, conversaciones, reproducciones de 3 s, ThruPlays, 25/50/75/100 % del video, estado, presupuesto y miniatura.
- **Mercado Libre**: órdenes con la comisión real de cada venta (cargo por venta + cargo fijo), envío a cargo del vendedor, tipo de logística (FULL, Flex, etc.), cuotas, cancelaciones, productos por SKU, publicaciones con stock, precio y tipo (Clásica/Premium).

## Métricas

Todas salen de fórmulas que se pueden editar o crear en la pestaña **Métricas** (valen para todas las marcas).
El tablero de cada marca se arma en **Resumen → Editar tablero**: qué métricas, en qué orden y con qué objetivo.
Las columnas de la tabla de anuncios se eligen en **Anuncios Meta → Columnas**.

## Lo que falta para la etapa 2

- Mercado Ads (Product Ads) como gasto publicitario automático. Por ahora se puede cargar como gasto fijo.
- Liquidación exacta de Mercado Libre (percepciones, retenciones, costo de almacenamiento FULL): por ahora va como % en Costos.
- Google Ads y TikTok Ads, si algún cliente los usa.
