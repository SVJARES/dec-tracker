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

- **Administrador**: todo, incluidas las conexiones de cada marca y los usuarios.
- **Equipo**: ve y edita todas las marcas.
- **Cliente**: solo ve las marcas que se le asignan, sin poder cambiar nada.

Se crean en **Usuarios** (menú de la izquierda, solo administradores).

## Probarla en esta PC (opcional)

Doble clic en `INICIAR.bat` → http://localhost:4321. La primera vez pide crear el administrador.

## Conexiones: cada cliente conecta lo suyo

La agencia **no conecta ninguna cuenta propia**. Cada marca conecta **su** Meta Ads y **su** Mercado Libre desde **la marca → Conexiones**. Son dos pasos por plataforma y se hacen una sola vez.

### Meta Ads

**Paso 1, la app de Meta del cliente (una vez, con el Facebook del cliente):**
1. https://developers.facebook.com/apps → **Crear app** → caso de uso **Otro** → tipo **Empresa (Business)**.
2. Agregá el producto **Inicio de sesión con Facebook para empresas** → **Configuraciones** → **Crear configuración**: tipo de token **Token de acceso de usuario**, permisos **ads_read** y **business_management**. Copiá el **ID de configuración**.
3. En **Inicio de sesión con Facebook para empresas → Configuración**, en **URI de redireccionamiento de OAuth válidos**, pegá la dirección que muestra el Tracker en la marca (termina en `/api/meta/callback`).
4. **Configuración de la app → Básica:** en **Dominios de la app** poné el dominio del Tracker (por ejemplo `dec-tracker.onrender.com`, sin https). Abajo, **Agregar plataforma → Sitio web** con la dirección del Tracker. Guardá. Copiá **Identificador de la app** y **Clave secreta**.
   Si no, Meta muestra "El dominio de esta URL no está incluido en los dominios de la app".
5. En el Tracker: la marca → Conexiones → **Datos de la app de Meta del cliente** → pegá los tres datos → **Guardar**.

**Paso 2, conectar:** tocá **Conectar con Facebook** → entrá con el Facebook del cliente → **Continuar**. Vuelve sola. Si ve una sola cuenta publicitaria la conecta; si ve varias, elegís cuál.
Si quien toca "Continuar" es el cliente desde su compu, usá **Copiar enlace para el cliente** y mandáselo: ve una pantalla de "Listo" y la marca queda conectada.

La conexión de Meta dura unos 60 días. El Tracker muestra "renovar antes del…" y se renueva tocando **Volver a conectar con Facebook**.
Como la app es del cliente y se conecta con su mismo Facebook, no hace falta ninguna revisión de Meta.

También se puede pegar un token del cliente (por ejemplo de un usuario del sistema de su Business Manager, que no vence) en **Otra forma: pegar un token de Meta**.

### Mercado Libre

**Paso 1, la app de Mercado Libre del cliente (una vez, con la cuenta de Mercado Libre del cliente):**
1. https://developers.mercadolibre.com.ar/devcenter → **Crear aplicación**. Completá nombre, descripción y logo.
2. En **URIs de redirección** pegá la dirección que muestra el Tracker en la marca (termina en `/api/ml/callback`). **PKCE** desactivado.
3. Permisos: **read**, **offline_access** y los temas de Usuarios, Ventas / Órdenes, Publicaciones y Envíos. Sin offline_access la conexión se corta a las 6 horas.
4. Copiá **App ID** y **Clave secreta** → en el Tracker: la marca → Conexiones → **Datos de la app de Mercado Libre del cliente** → **Guardar**.

**Paso 2, conectar:** tocá **Conectar Mercado Libre** → entrá con la cuenta del cliente → **Permitir**. Vuelve sola y se renueva sola.

## 3. Agregar una marca

1. **+ Agregar marca** → nombre, país de Mercado Libre y moneda.
2. En **Conexiones**: los dos pasos de Meta y de Mercado Libre (ver arriba). Trae 90 días de historia.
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
