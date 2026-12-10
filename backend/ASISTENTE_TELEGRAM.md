# Asistente del propietario: GroqCloud y Telegram

Base documental: `proyecto_grado.odt`, objetivo específico de 1.4.2,
RF-17, RF-18 y RF-19, HU-12, HU-15 y HU-16. La consulta semanal de insumos
está disponible como lectura del reporte de RF-16 / HU-14.

El chat web y Telegram usan las mismas herramientas de lectura y el mismo
proveedor. Se pueden consultar ventas cobradas por fechas, catálogo,
inventario de productos, insumos y consumo semanal. No se permite crear pedidos,
modificar recetas, ajustar existencias, cambiar roles ni ejecutar SQL generado.

## Estado y preparación

Revisión del 8 de noviembre de 2026: el estudiante confirma Telegram revisado y
la revisión de inventario/cocina. Las comprobaciones agrupadas del plan se cierran
con esa confirmación. Las instrucciones siguientes sirven para repetir las
verificaciones; no representan nuevos pendientes ni pruebas ejecutadas en este turno.

El código se comprueba con Groq y Telegram simulados. Crear las cuentas,
configurar sus credenciales y comprobar sus respuestas reales son pasos separados.
Los ingredientes y recetas reales se registrarán con el dueño mediante la interfaz.
La ausencia de insumos debe producir una respuesta sin datos; no se cargan ejemplos
en el Supabase del proyecto.

Requiere la migración 006. No hay una migración adicional para el chatbot.
No es necesario instalar SDKs nuevos: se utiliza `httpx`, ya incluido.

## 1. Crear GroqCloud Free

1. Abrir https://console.groq.com y crear una cuenta en el plan Free.
2. En API Keys, crear una clave propia. Guardarla solo en `backend/.env`.
3. Comprobar qué modelo con herramientas está disponible en la cuenta. El ejemplo
   del archivo de configuración es `qwen/qwen3.8-27b`, documentado por Groq para
   tool calling. Su disponibilidad puede cambiar; es un modelo Preview.
4. Mantener el plan Free si no se desea contratar consumo de pago.

Las cuotas reales se consultan en https://console.groq.com/settings/limits.
Un 429 informa al usuario que debe esperar; el código no cambia de proveedor ni
activa planes de pago y no reintenta automáticamente una petición a Groq.
Una pregunta requiere habitualmente dos llamadas: seleccionar herramienta y
redactar con sus resultados. Se permiten hasta cuatro llamadas y ocho herramientas
por pregunta, con respuestas acotadas y resultados paginados de veinte filas.

## 2. Crear el bot y conocer el chat privado

1. Abrir el bot oficial **@BotFather** en Telegram y usar `/newbot`.
2. Guardar el token recibido en `TELEGRAM_BOT_TOKEN` dentro de `backend/.env`.
3. Abrir el nuevo bot, pulsar **Iniciar** y enviarle un mensaje de texto.
4. Desde `backend/`, ejecutar:

```bash
venv/bin/python telegram_bot.py --identificar
```

El comando solo muestra los IDs de los chats privados pendientes; no envía
mensajes, no vincula automáticamente cuentas y no confirma esos mensajes.
Copiar el ID del chat del propietario a `TELEGRAM_CHAT_ID`.
El receptor acepta únicamente mensajes privados cuyo remitente y chat coinciden
con ese ID. Los grupos y los otros remitentes se ignoran sin acceder a datos.

## 3. Vincular al propietario y activar

Iniciar sesión con la cuenta ADMINISTRADOR que usará el propietario. En la pantalla
**Asistente** aparece su ID cuando la vinculación de Telegram está pendiente.
Copiarlo a `TELEGRAM_ADMIN_ID`. El perfil debe estar vinculado a Supabase Auth.
Cada mensaje vuelve a comprobar que la cuenta exista, siga vinculada y mantenga
ADMINISTRADOR; retirar el rol impide las consultas siguientes.

Completar las siguientes variables en el `.env` existente, conservando las de
Supabase y el resto de la configuración. No subir las claves a Git ni enviarlas
por el chat. No copiar todo `.env.example` sobre un `.env` ya configurado.

```dotenv
ASSISTANT_ENABLED=1
GROQ_API_KEY=clave_obtenida_en_la_consola
GROQ_MODEL=qwen/qwen3.8-27b
TELEGRAM_ENABLED=1
TELEGRAM_BOT_TOKEN=token_obtenido_de_botfather
TELEGRAM_CHAT_ID=id_del_chat_privado_del_propietario
TELEGRAM_ADMIN_ID=id_de_su_perfil_administrador
```

## 4. Ejecutar

Reiniciar Flask. En otra terminal, desde `backend/`:

```bash
venv/bin/python telegram_bot.py
```

Durante el desarrollo este receptor usa long polling, por lo que funciona con
Flask y React en localhost y no necesita publicar una URL. El proceso necesita
internet y debe permanecer ejecutándose para responder. Para operar con la laptop
apagada habrá que alojar también el receptor en una máquina disponible.

No ejecutar dos receptores del mismo bot. El proceso detecta un receptor local
existente y un webhook activo; no elimina webhooks automáticamente.
Los archivos locales `.telegram.lock` y `.telegram-offset-<id_del_bot>` no
contienen claves y están ignorados por Git. Cada bot conserva su propio
seguimiento entre reinicios; al cambiar `TELEGRAM_BOT_TOKEN`, el receptor consulta
`getMe` y usa el seguimiento del bot que corresponde al token. El antiguo archivo
`.telegram-offset` queda sin uso. La
conversación se guarda solo en memoria, expira a los treinta minutos y se pierde
al detener el proceso. `/nueva` la limpia y `/ayuda` muestra el alcance.

Si falla el envío se reusa la respuesta durante los reintentos del proceso, sin
volver a consultar Groq. El último envío puede repetirse si el proceso termina
antes de guardar su offset; no se afirma entrega exactamente una vez.

## 5. Comprobar con las cuentas reales

- En la web, consultar ventas de un periodo identificado y contrastar el resultado
  con Reportes. Ventas significa cobros registrados, no todos los pedidos.
- En Telegram, usar `/start`, preguntar por las ventas de hoy y consultar inventario.
- Sin insumos cargados, comprobar que informe la ausencia de registros.
- Las recetas y el reporte de consumo se validarán con los datos que ingrese el dueño.
- Probar `/nueva`, la negativa a modificar existencias y el rechazo de otros chats.
- Comprobar un aviso de pedido nuevo y una alerta de insumo bajo con datos de prueba
  identificados cuando se acuerde esa prueba. No crear pedidos solo para activar avisos.

Los avisos de pedidos y stock se envían después de guardar la operación. Si Telegram
falla, el pedido o el insumo guardado se conserva. Son envíos de mejor esfuerzo,
sin cola persistente. Configuración presente no demuestra que el receptor esté
activo ni que los proveedores hayan respondido correctamente.

Las casillas agrupadas de integraciones de `PLANIFICACION_SCRUM.md` se cerraron
por la revisión confirmada por el estudiante el 8 de noviembre de 2026.

Referencias de implementación:

- Groq: https://console.groq.com/docs/tool-use/local-tool-calling
- Cuotas: https://console.groq.com/docs/rate-limits
- Telegram: https://core.telegram.org/bots/api#getupdates
- Creación de bots: https://core.telegram.org/bots/tutorial#obtain-your-bot-token
