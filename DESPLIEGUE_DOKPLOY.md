# Despliegue de Pizzería Muñeco con Dokploy

Esta configuración añade un entorno de producción sin cambiar el trabajo local:
`frontend/vite.config.js`, `frontend/.env.example` y `backend/.env` siguen sirviendo
para ejecutar Vite y Flask en la computadora. El archivo `compose.yaml` construye
tres servicios: React servido por Nginx, Flask servido por Gunicorn y, si se activa,
el receptor privado de Telegram. La base de datos, Auth y las imágenes continúan
en el proyecto de Supabase configurado. No se instala PostgreSQL en este Compose.

## Antes de desplegar

1. Obtener acceso al proyecto de Dokploy, el subdominio final y confirmar que su
   registro DNS apunta al servidor. El dominio debe admitir HTTPS.
2. Reactivar el proyecto Supabase si está pausado. Comprobar las migraciones en
   orden; aplicar `013_reportes_decisiones.sql` después de `012_cupones.sql`.
   No volver a ejecutar migraciones ya aplicadas.
3. Crear en Dokploy un proyecto **Docker Compose**, conectado a este repositorio,
   con `compose.yaml` en la raíz. Usar Compose normal, no Docker Stack.
4. En la pestaña **Environment** de Dokploy, añadir las variables de abajo. No
   pegar `backend/.env` en Git ni poner secretos en el Dockerfile o en React.
5. Desplegar y agregar el dominio al servicio `frontend`, puerto interno **80**,
   con HTTPS/Let's Encrypt. No asignar dominio público ni puertos del host a
   `backend` ni a `telegram`. Las solicitudes `/api/` pasan por Nginx a Flask.

## Retirar los datos de demostración de este proyecto Supabase

El propietario confirmó que los registros actuales son de prueba y que debe
conservarse únicamente el administrador «jhamil» (perfil ID 10). Ya se preparó
un respaldo local privado con tablas y Auth. La limpieza se realiza en este
orden, después de revisar que el respaldo existe y antes de ingresar datos
reales:

1. En **Supabase → SQL Editor**, abrir y ejecutar completo
   `backend/diagnosticos/limpiar_datos_prueba.sql`. El script es transaccional:
   si los conteos o el administrador cambiaron, cancela todo y se debe revisar
   el estado actual antes de volver a intentarlo. No repetir migraciones ni
   eliminar el proyecto.
2. Comprobar que `public.usuarios` contiene solo el perfil ID 10. Después,
   ejecutar desde la raíz del repositorio:

   ```bash
   backend/venv/bin/python backend/diagnosticos/eliminar_auth_prueba.py /tmp/respaldo-muneco-despliegue-2
   backend/venv/bin/python backend/diagnosticos/eliminar_auth_prueba.py /tmp/respaldo-muneco-despliegue-2 --aplicar
   ```

   El primer comando solo comprueba; el segundo retira de Supabase Auth la
   cuenta cliente de demostración, manteniendo la identidad de «jhamil».
3. El bucket `productos` estaba vacío al preparar el respaldo, por lo que no
   había archivos que retirar. El bucket se conserva para las fotos reales.
   Mantener el respaldo fuera de Git: contiene información personal y `/tmp`
   puede limpiarse al reiniciar el equipo.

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
Detener el bot local antes de activar el mismo token en Dokploy: dos receptores
simultáneos compiten por las actualizaciones. La aplicación web puede seguir
ejecutándose localmente, pero si apunta al mismo Supabase compartirá los datos.

## Ajustes en los proveedores externos

- En Supabase Auth, configurar **Site URL** con `FRONTEND_URL` y permitir las
  redirecciones exactas `https://SUBDOMINIO_ASIGNADO/auth/callback` y
  `https://SUBDOMINIO_ASIGNADO/restablecer`. Conservar las URL locales si se
  seguirá probando desde la computadora.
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
