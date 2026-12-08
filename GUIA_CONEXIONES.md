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

## 1. Meta Ads (una sola vez para toda la agencia)

Necesitás una app de Meta y un "usuario del sistema" del Business Manager de la agencia.

1. Entrá a https://developers.facebook.com/apps y tocá **Crear app** → tipo **Empresa (Business)** → asociala al Business Manager de la agencia.
   Dentro de la app, agregá el producto **API de marketing**.
2. Andá a **Configuración del negocio** (business.facebook.com/settings) → **Usuarios → Usuarios del sistema** → **Agregar**.
   Ponele un nombre (por ejemplo "DEC Tracker") y el rol **Administrador**.
3. Con ese usuario elegido, tocá **Asignar activos** → **Cuentas publicitarias** → marcá todas las cuentas de los clientes con el permiso **Ver rendimiento**.
   Las cuentas de los clientes tienen que estar compartidas con el Business Manager de la agencia (si ya se las manejan, ya lo están).
4. Tocá **Generar token** → elegí la app del paso 1 → vencimiento **Nunca** → permisos **ads_read** y **business_management** → generar.
5. Copiá el token y pegalo en la app, en **Ajustes de agencia → Meta Ads → Token de acceso**. Tocá **Probar conexión**: tiene que decir cuántas cuentas ve.

Cuando entre un cliente nuevo, solo hay que repetir el paso 3 con su cuenta publicitaria.

### Opción B: cada cliente con su propio Business Manager (token por marca)

Si el cliente tiene su propio Business Manager y ustedes entran con su Facebook, se hace lo mismo **adentro del Business del cliente**:

1. Con el Facebook del cliente: https://developers.facebook.com/apps → **Crear app** → tipo **Empresa (Business)** → asociala al **Business Manager del cliente** → agregá **API de marketing**.
2. business.facebook.com/settings (del cliente) → **Usuarios del sistema** → **Agregar** → "DEC Tracker", rol **Administrador**.
3. **Asignar activos** → **Cuentas publicitarias** → la del cliente → **Ver rendimiento**.
4. **Generar token** → la app del paso 1 → vencimiento **Nunca** → permisos **ads_read** y **business_management** → copiarlo.
5. En el Tracker: la marca → **Conexiones → Meta Ads → Token de Meta de esta marca** → pegarlo → **Guardar**.
   La app lo prueba con Meta antes de guardarlo: si Meta lo rechaza, avisa y no lo guarda.
6. **+ Elegir cuenta publicitaria** → la del cliente → **Conectar**.

Si la marca tiene token propio usa ese; si no, usa el de Ajustes de agencia. El token nunca se muestra entero (solo sus últimos 6 caracteres).

## 2. Mercado Libre (una sola vez para toda la agencia)

1. Entrá a https://developers.mercadolibre.com.ar/devcenter con la cuenta de Mercado Libre de la agencia y tocá **Crear aplicación**.
2. Completá nombre, nombre corto, descripción y logo.
3. En **URIs de redirección** poné la dirección pública de la app seguida de `/api/ml/callback`, por ejemplo:
   `https://dec-tracker.onrender.com/api/ml/callback`
   (Es la misma que muestra la app en Ajustes de agencia → URL de redirección.)
4. **PKCE**: dejalo desactivado.
5. En **Permisos / scopes** marcá: lectura (**read**), acceso sin conexión (**offline_access**) y los temas de **Usuarios**, **Ventas / Órdenes**, **Publicaciones** y **Envíos**.
   Sin offline_access la conexión se corta a las 6 horas.
6. Guardá. Copiá el **App ID** y la **Clave secreta**.
7. En la app: **Ajustes de agencia → Mercado Libre**: pegá App ID, Clave secreta, y en URL de redirección la misma del paso 3. Guardar.

## 3. Agregar una marca

1. **+ Agregar marca** → nombre, país de Mercado Libre y moneda.
2. En **Conexiones**:
   - **Meta Ads**: **Elegir cuenta publicitaria** → buscás la del cliente → Conectar. Trae 90 días de historia.
   - **Mercado Libre**: **Conectar cuenta de Mercado Libre** → entrás con la cuenta **de la marca** → Permitir → vuelve sola a la app.
     Si no tenés la clave del cliente, tocá **Copiar enlace** y mandáselo: cuando él toque Permitir, la cuenta queda conectada.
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
