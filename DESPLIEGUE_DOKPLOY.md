# Despliegue de Pizzería Muñeco con Dokploy

Esta configuración separa el entorno publicado del entorno de demostración:
`frontend/vite.config.js`, `frontend/.env.example` y `backend/.env` siguen sirviendo
para ejecutar Vite y Flask en la computadora. El archivo `compose.yaml` construye
tres servicios: React servido por Nginx, Flask servido por Gunicorn y, si se activa,
el receptor privado de Telegram. Dokploy debe apuntar a un proyecto Supabase nuevo;
`backend/.env` conserva el proyecto Supabase anterior para desarrollo. Ambos
proyectos son bases alojadas en Supabase, aunque uno se use desde localhost.
No se instala PostgreSQL en este Compose.

## Separar desarrollo y producción sin copiar los datos de prueba

1. Crear un proyecto **nuevo y vacío** en Supabase para producción. No clonar
   el proyecto actual: se quiere un esquema limpio y no transportar ventas,
   cuentas, fotografías ni pedidos de prueba. Conservar sin cambios el proyecto
   al que apunta `backend/.env`.
2. En el SQL Editor del proyecto **nuevo**, ejecutar `backend/schema.sql` y luego
   los catorce archivos de `backend/migrations/`, una vez cada uno y en orden
   numérico. `004` crea el bucket de imágenes. El proyecto nuevo ya tiene los
   esquemas `auth` y `storage`; no ejecutar `backend/tests/e2e/auth_schema.sql`.
   Ejecutar `backend/diagnosticos/verificar_migraciones.sql` en el proyecto nuevo:
   las filas 001–014 deben indicar `OK`.
3. En **Supabase Auth → URL Configuration** del proyecto nuevo, configurar Site URL
   `https://pizzeriamuneco.sociest.org` y permitir las redirecciones exactas
   `https://pizzeriamuneco.sociest.org/auth/callback` y
   `https://pizzeriamuneco.sociest.org/restablecer`. Revisar el correo de Auth
   antes de abrir el registro al público.
4. Crear con **@BotFather** un bot distinto para producción. El dueño debe abrir
   ese bot, pulsar **Iniciar** y enviar `/start`. Conservar el bot y el token
   actuales solo en `backend/.env` para localhost. Un token compartido haría
   competir a ambos receptores por los mismos mensajes.
5. En **Dokploy → app → Environment**, sustituir únicamente `SUPABASE_URL` y
   `SUPABASE_KEY` por la URL y la clave **secret** del proyecto nuevo. No cambiar
   las de `backend/.env` ni subir secretos a Git. Dejar `COMPOSE_PROFILES` sin
   `bot` y `TELEGRAM_ENABLED=0` durante el alta inicial. Guardar y pulsar
   **Deploy**. El backend y el frontend usarán ya la base nueva vacía.
6. En **Dokploy → Containers → backend → Terminal**, ejecutar
   `python seed_admin.py` y crear el perfil inicial del dueño. El script solicita
   nombre, correo y contraseña en la terminal, y se niega si ya existe un
   administrador. No escribir esas credenciales en este documento o en Git.
   Anotar el **ID del perfil** que imprime el script; será
   `TELEGRAM_ADMIN_ID` de producción. Iniciar sesión en la web publicada con
   esa cuenta para verificar el acceso.
7. Configurar `TELEGRAM_BOT_TOKEN` en Dokploy con el token del bot nuevo.
   Mientras `telegram` aún esté detenido, ejecutar en la terminal de `backend`
   `python telegram_bot.py --identificar` para leer el ID del chat privado del
   dueño. Establecer ese número como `TELEGRAM_CHAT_ID` en Dokploy y el ID de
   perfil del paso anterior como `TELEGRAM_ADMIN_ID`. Finalmente establecer
   `TELEGRAM_ENABLED=1`, `ASSISTANT_ENABLED=1` y `COMPOSE_PROFILES=bot`; guardar
   y pulsar **Deploy**. La clave y el modelo de Groq se configuran solo en
   Dokploy; pueden ser distintos de los locales para separar cuotas.
8. Comprobar que la web publicada usa la base vacía y que Telegram de producción
   responde únicamente al dueño. Luego, en localhost, comprobar que la cuenta
   local y el bot anterior siguen leyendo el proyecto antiguo. Solo después
   de verificar esta separación se puede ejecutar
   `backend/diagnosticos/cargar_demo_local.sql` en el **proyecto antiguo** para
   añadir registros ficticios de demostración. El archivo incluye una guarda
   para reconocer el estado de esa base y una transacción para revertir errores.

Las claves `sb_secret_...` se colocan únicamente en `SUPABASE_KEY` del servidor.
Si se usa una clave nueva de ese tipo, el backend envía `apikey` a Auth Admin sin
intentar tratar la clave como JWT. No es necesario modificar el frontend ni el
esquema para cambiar de proyecto Supabase.

## Antes de desplegar

1. Obtener acceso al proyecto de Dokploy, el subdominio final y confirmar que su
   registro DNS apunta al servidor. El dominio debe admitir HTTPS.
2. Preparar el proyecto Supabase nuevo según la sección anterior. No volver a
   ejecutar migraciones sobre el proyecto antiguo, donde ya están aplicadas.
3. Crear en Dokploy un proyecto **Docker Compose**, conectado a este repositorio,
   con `compose.yaml` en la raíz. Usar Compose normal, no Docker Stack.
4. En la pestaña **Environment** de Dokploy, añadir las variables de abajo. No
   pegar `backend/.env` en Git ni poner secretos en el Dockerfile o en React.
5. Desplegar y agregar el dominio al servicio `frontend`, puerto interno **80**,
   con HTTPS/Let's Encrypt. No asignar dominio público ni puertos del host a
   `backend` ni a `telegram`. Las solicitudes `/api/` pasan por Nginx a Flask.

## Datos de demostración en el proyecto antiguo

El proyecto Supabase antiguo se conserva para localhost. Los scripts
`backend/diagnosticos/limpiar_datos_prueba.sql` y `eliminar_auth_prueba.py`
corresponden al plan anterior de limpieza; **no ejecutarlos** en este flujo.
Después de mover Dokploy al proyecto nuevo y verificar que ambos entornos
están separados, `backend/diagnosticos/cargar_demo_local.sql` añade datos
ficticios al proyecto antiguo. No se copian al nuevo.

Variables obligatorias en Dokploy (reemplazar los ejemplos por valores reales):

```dotenv
SUPABASE_URL=https://PROYECTO.supabase.co
SUPABASE_KEY=CLAVE_SECRETA_SOLO_EN_DOKPLOY
FRONTEND_URL=https://SUBDOMINIO_ASIGNADO
CAPTCHA_PROVIDER=turnstile
CAPTCHA_SITE_KEY=CLAVE_PUBLICA_DEL_WIDGET
CAPTCHA_SECRET_KEY=CLAVE_SECRETA_DEL_WIDGET
```

`FRONTEND_URL` debe ser la URL exacta, con `https://` y sin barra final. La
configuración de producción exige ambas claves CAPTCHA para evitar publicar los
formularios de acceso sin esa verificación. `CORS_ORIGINS` se fija a la misma
URL desde `compose.yaml`; en localhost conserva el comportamiento previo.

Para activar también el bot y el asistente, añadir:

```dotenv
COMPOSE_PROFILES=bot
TELEGRAM_ENABLED=1
TELEGRAM_BOT_TOKEN=TOKEN_DE_BOTFATHER
TELEGRAM_CHAT_ID=ID_DEL_CHAT_PRIVADO
TELEGRAM_ADMIN_ID=ID_DEL_USUARIO_ADMINISTRADOR_EN_LA_TABLA_USUARIOS
ASSISTANT_ENABLED=1
GROQ_API_KEY=CLAVE_DE_GROQ
GROQ_MODEL=MODELO_CON_HERRAMIENTAS_DISPONIBLE_EN_LA_CUENTA
```

El bot no usa el número de teléfono como credencial. El token identifica al bot;
`TELEGRAM_CHAT_ID` limita las respuestas al chat privado autorizado. Conviene
crear otro bot con BotFather y otra configuración para cada negocio. También
puede usarse otra clave de Groq para separar sus cuotas. Dokploy tiene un MCP
oficial (`@dokploy/mcp`) para administrar proyectos, despliegues y registros
desde un cliente compatible. Es opcional y no sustituye la API ni el bot.
Requiere una URL de Dokploy y una clave API con permisos limitados al proyecto;
no guardar esa clave en el repositorio.

Con `COMPOSE_PROFILES=bot`, Docker Compose incluye el servicio `telegram`.
Dokploy guarda el archivo de seguimiento del bot en el volumen
`telegram_state`, por lo que un reinicio no pierde el último mensaje procesado.
Cada entorno debe tener su propio bot y token: así pueden ejecutarse al mismo
tiempo sin competir por actualizaciones ni mezclar avisos. La aplicación web
local seguirá usando el proyecto antiguo indicado por `backend/.env`.

## Ajustes en los proveedores externos

- En el proyecto Supabase **nuevo**, configurar **Site URL** con `FRONTEND_URL`
  y permitir las redirecciones de producción. En el proyecto antiguo conservar
  o configurar las redirecciones locales que use la computadora.
- En Cloudflare Turnstile, agregar el hostname del subdominio al widget o crear
  otro widget para producción. La clave secreta solo va a Dokploy.
- Confirmar que la URL pública sirve la página, que `/api/status` responde,
  y probar registro, inicio de sesión, recuperación, pedido, cobro, nota de venta,
  imágenes, cupones y notificación del bot con cuentas de prueba.

## Alcance de una instalación

Una instalación con una base Supabase es para una pizzería: las tablas y los
permisos no separan datos por negocio. Otro restaurante puede alojarse en el
mismo servidor con otra instalación, otro subdominio, otro proyecto Supabase y
otro bot. Compartir una sola base entre negocios requeriría desarrollar
separación por restaurante en tablas, consultas, permisos y archivos.

## Verificación local de los contenedores

Si Docker Compose está instalado en la computadora, crear un archivo `.env`
**en la raíz del repositorio** con valores de prueba (este nombre está ignorado
por Git) y ejecutar `docker compose config` para revisar la configuración.
Después, `docker compose up --build -d` inicia la web en contenedores. Para
abrirla desde localhost durante esta prueba, se puede añadir temporalmente
`ports: ["127.0.0.1:8080:80"]` al servicio `frontend` en una copia local del
Compose y abrir `http://127.0.0.1:8080`. No añadir esa publicación de puerto
al despliegue de Dokploy: el dominio del panel ya enruta al puerto 80 interno.

El entorno local habitual no necesita Docker: ejecutar Flask y Vite como antes.
