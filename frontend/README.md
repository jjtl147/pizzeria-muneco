# Frontend de Pizzería Muñeco

React 19 + Vite + JavaScript, Bootstrap y React Bootstrap, React Router, Axios y
Context API. Node y pnpm son necesarios.

1. Ejecutar `pnpm install` dentro de `frontend/`.
2. La configuración de desarrollo funciona sin `.env`: Vite reenvía `/api` a
   Flask en `http://127.0.0.1:5000`. Si se usa `.env`, `VITE_API_URL=/` conserva
   ese comportamiento. Reiniciar Vite después de cambiar esa variable.
3. Ejecutar `pnpm dev` y abrir la dirección que imprime Vite.

`pnpm lint` revisa el código; `pnpm build` genera `dist/`.

Para abrir desde el celular, mantener Flask iniciado y ejecutar, dentro de
`frontend/`, `VITE_API_URL=/ pnpm run dev --host 0.0.0.0`. En la misma red se usa
la dirección Network que indica Vite; con un enlace público de VS Code basta
exponer el puerto de Vite. El navegador solicita `/api` en ese mismo enlace y
Vite lo reenvía a Flask; no usar `localhost:5000` ni una IP privada como URL de
API en el celular que accede por el enlace público.

Si el acceso se hace por Dev Tunnels y el inicio de sesión queda detenido en la
verificación de seguridad, agregar el hostname exacto del túnel (sin `https://`
ni `/`) al widget Turnstile configurado en `backend/.env`. No agregar el dominio
general `devtunnels.ms`, porque autorizaría túneles ajenos. Reiniciar el navegador
de la tablet y comprobar que `/api/auth/config` responde por el mismo enlace.
Si se usa registro o recuperación por correo, configurar además `FRONTEND_URL`
con el enlace HTTPS del túnel y permitir sus rutas `/auth/callback` y
`/restablecer` en Supabase Auth. Para una prueba sin Turnstile, usar únicamente
claves de prueba en el entorno local; nunca en producción.

El proxy solo funciona en el servidor de desarrollo de Vite. Al desplegar
`dist/`, el hosting debe reenviar `/api` al backend, o la compilación debe usar
`VITE_API_URL` con la URL pública del backend. Para probar confirmación y
recuperación de correo desde el enlace público, configurar también
`FRONTEND_URL` y las URLs de retorno permitidas en Supabase Auth.

Rutas públicas: inicio, catálogo, carrito, login, registro, `/recuperar`,
`/restablecer` y `/auth/callback`. El registro puede requerir confirmar correo.
Antes de usar Auth, completar [SUPABASE_ACTIVACION.md](../SUPABASE_ACTIVACION.md).
React no necesita claves de Supabase; utiliza las rutas Auth de Flask.
CLIENTE tiene `/mis-pedidos` y confirmación de compra desde el carrito.
VENDEDOR y ADMINISTRADOR acceden a `/operacion` y `/operacion/ventas`.
Las demás secciones del panel requieren ADMINISTRADOR.

La sesión y el carrito se conservan en `sessionStorage` durante la pestaña.
Cerrar sesión elimina el token y vacía el carrito. Los access/refresh tokens provienen de Supabase Auth y se renuevan antes del
vencimiento. Un 401 intenta renovar una vez cuando corresponde; si Auth rechaza
la renovación, se cierra la sesión. Un fallo de red conserva la sesión; un 403 actualiza los permisos. Flask decide el acceso a cada operación,
aunque alguien cambie el JavaScript o los datos almacenados del navegador.

El tamaño elegido identifica una opción de producto con precio/stock propios.
El total del carrito es estimado: PostgreSQL recalcula el pedido con precios reales.
Los pagos son registros operativos; la aplicación no cobra mediante pasarelas.

Las pruebas de navegador están en `tests/`; instrucciones en `backend/README.md`.

Usuarios y roles tiene búsqueda por correo completo o parcial. Ventas y reportes
solo consultan y muestran el historial después de elegir ambas fechas y pulsar
Consultar. Limpiar fechas oculta resultados y detiene la consulta. Los listados
conservan la paginación de 50 registros y los permisos vigentes de cada rol.
