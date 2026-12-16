# Mi Panel — Finanzas + Agenda

App web instalable (PWA) para PC y celular:

- **💰 Finanzas**: plan del mes (ingresos − fijos − provisión de anuales − meta de ahorro = lo que puedes gastar), movimientos, gastos fijos mensuales con estado por mes (🟥 vencido · 🟧 vence en ≤ 5 días · 🟩 pagado), gastos anuales, saldos por cuenta. Es la misma lógica que tu Excel.
- **🗓️ Agenda**: Hoy, calendario, tareas (checklist con fechas y prioridad) y notas.
- **✉️ Lee tus correos**: las alertas de Bancolombia se vuelven movimientos (monto, ingreso/gasto, concepto y fecha) y las invitaciones de Google Calendar se vuelven reuniones (con Meet, lugar, invitados y quién aceptó). Funciona aunque borres los correos, porque también busca en la Papelera.
- **🔔 Avisos push** antes de reuniones, tareas por vencer y pagos fijos, aunque la app esté cerrada.
- **☁️ Sincronización en tiempo real** entre dispositivos y **funciona sin conexión** (guarda y sube cuando vuelve el internet).

Si no configuras nada, abre en **modo demo** con datos de ejemplo guardados solo en el navegador. Así puedes probarla antes de configurarla.

---

## Cómo funciona

```
 GitHub Pages (la app)  ⇄  Firebase (base de datos en tiempo real + login con Google + push)
                                   ▲
       Apps Script en tu Gmail personal ── lee las alertas de Bancolombia y envía los avisos
       Apps Script en tu Gmail Univalle ─── lee las invitaciones (.ics) de reuniones
```

¿Por qué Apps Script y no leer Gmail desde la página? Una página en GitHub Pages solo puede leer el correo mientras está abierta, y tú borras los correos. Apps Script corre en los servidores de Google **cada minuto, aunque tu PC y tu celular estén apagados**. Es gratis y puedes tener uno en cada cuenta al mismo tiempo.

Todo cabe en los planes gratuitos: Firebase Spark y Apps Script. Ninguno pide tarjeta.

---

## Paso 1 · Subir a GitHub Pages (5 min)

1. Crea un repositorio en GitHub, por ejemplo `mi-panel`.
2. Sube **todo el contenido** de esta carpeta (que `index.html` quede en la raíz del repo).
3. En el repo ve a **Settings → Pages → Build and deployment**, elige *Deploy from a branch*, rama `main` y carpeta `/ (root)`. Guarda.
4. En 1 o 2 minutos tendrás la app en `https://TU-USUARIO.github.io/mi-panel/`. Abrirá en modo demo.

## Paso 2 · Crear Firebase (10 min)

1. Entra a <https://console.firebase.google.com> → **Agregar proyecto** (puedes desactivar Analytics).
2. **Authentication** → Comenzar → **Google** → Habilitar → Guardar.
   Luego, en **Authentication → Configuración → Dominios autorizados**, agrega `TU-USUARIO.github.io`.
3. **Firestore Database** → Crear base de datos → modo **producción** → región `southamerica-east1` (São Paulo, la más cercana).
   En la pestaña **Reglas**, pega el contenido de `firestore.rules` y publica.
4. **Configuración del proyecto (⚙️) → General → Tus apps → Web (`</>`)**: registra la app y copia el objeto `firebaseConfig`.
5. **Configuración del proyecto → Cloud Messaging → Configuración web → Certificados push web → Generar par de claves** y copia la clave.
6. Copia `js/config.ejemplo.js` como **`js/config.js`** y pega ahí lo que copiaste:

```js
self.APP_CONFIG = {
  firebase: { apiKey: "AIza…", authDomain: "mi-panel-xxx.firebaseapp.com", projectId: "mi-panel-xxx",
              storageBucket: "…", messagingSenderId: "…", appId: "…" },
  vapidKey: "BEl…",
  firebaseVersion: "10.14.1"
};
```

Sube el cambio a GitHub. **Las actualizaciones futuras no traen `js/config.js`**, así que tu configuración no se borra al subirlas. La `apiKey` de Firebase **no es secreta**: está hecha para ir en la página. Lo que protege tus datos son las reglas del paso 3.

## Paso 3 · Primer uso (2 min)

1. Abre la app → **Continuar con Google**. Usa siempre la misma cuenta en el PC y en el celular.
2. **Ajustes → Importar desde Excel** → elige tu `Finanzas.xlsx`. Se importan el historial (318 movimientos), los 12 gastos mensuales con su estado por mes, los 6 gastos anuales, los saldos iniciales, las categorías y tu meta de ahorro de $2.000.000. Si lo importas otra vez no se duplica nada.
3. **Ajustes → Cuentas**: toca cada cuenta y usa **Ajustar al saldo real** con lo que dice tu banco hoy.
4. **Ajustes → Tu ID de usuario → Copiar**. Lo necesitas en el paso 4.

## Paso 4 · Conectar los correos (10 min por cuenta)

### 4.1 Llave de la cuenta de servicio (una sola vez)
Firebase → **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada**. Se descarga un `.json`.
⚠️ Ese archivo da acceso total a tu proyecto: **no lo subas a GitHub ni lo compartas**.

### 4.2 Gmail personal (alertas de Bancolombia + avisos push)
1. Con tu cuenta personal entra a <https://script.google.com> → **Nuevo proyecto**, ponle de nombre "Mi Panel".
2. Borra lo que trae y pega todo `apps-script/Code.gs`.
3. Edita el bloque `CONFIG`:
   ```js
   PROJECT_ID: 'mi-panel-xxx', UID: 'el ID que copiaste', APP_URL: 'https://TU-USUARIO.github.io/mi-panel/',
   LEER_BANCO: true, LEER_REUNIONES: false, NOTIFICADOR: true,
   ```
4. **⚙️ Configuración del proyecto → Propiedades del script → Agregar**: nombre `SA_KEY`, y como valor pega **todo** el contenido del `.json`.
5. Arriba elige la función `probarConexion` → **Ejecutar** → acepta los permisos.
   Google dirá *"Google no verificó esta app"*: es tu propio script. Toca **Configuración avanzada → Ir a Mi Panel**.
6. Elige `probarLectura` → Ejecutar. En el registro verás tus 5 correos de ejemplo bien leídos.
7. Elige `instalar` → **Ejecutar**. Desde ahí corre solo cada minuto.

### 4.3 Gmail de Univalle (invitaciones a reuniones + tu Google Calendar)
Repite 4.2 con `desarrollador4.oitel@correounivalle.edu.co` y `LEER_BANCO: false, LEER_REUNIONES: true, LEER_CALENDARIO: true, NOTIFICADOR: false`.

**Reuniones que tú creas en Google Calendar** (no llegan por correo): con `LEER_CALENDARIO: true` el script revisa tu calendario cada 3 minutos (`CALENDARIO: 'mias'` trae solo los eventos que tú creas; `'todas'` trae todo el calendario).
Para que también traiga el **enlace de Meet**, en el editor del script toca **Servicios (+)** en la barra izquierda → **Google Calendar API** → **Agregar**. Luego ejecuta `probarCalendario` (pedirá permiso para ver tu calendario) y otra vez `instalar`.

**Si Univalle bloquea Apps Script** (las cuentas institucionales a veces lo tienen restringido), o si prefieres no guardar la llave en una cuenta que administra la universidad, usa el **plan B**:
en Gmail de Univalle → Configuración → **Reenvío** → reenvía a tu Gmail personal y crea un filtro `filename:ics` que reenvíe solo las invitaciones. Luego, en el script de tu cuenta personal, pon `LEER_REUNIONES: true`.

En la app, **Ajustes → Lectura de correos** muestra cada cuenta conectada y hace cuánto la revisó.

## Paso 5 · Instalar en el celular y activar avisos

- **Android (Chrome)**: abre la URL → menú ⋮ → **Instalar app**. Después, en la app: **Ajustes → Notificaciones → Activar**.
- **iPhone (Safari, iOS 16.4 o más)**: botón Compartir → **Agregar a inicio**. Ábrela **desde el ícono** y activa las notificaciones. iOS solo permite avisos push a apps instaladas.
- **PC**: en Chrome o Edge, el ícono de instalar en la barra de direcciones.
- Toca **Probar**: se crea una tarea de prueba y el aviso llega en 1 o 2 minutos.

---

## Uso rápido (pensado para ser intuitivo)

| Quieres… | Haz esto |
|---|---|
| Anotar un gasto | Botón **+** → escribe el valor → toca la categoría (se sugiere sola según lo que escribas) → Guardar |
| Categorizar lo que llegó del banco | Tarjeta naranja *"N movimientos por categorizar"* → un toque por movimiento. Si fue a tu Nequi, toca *"Fue entre mis cuentas"* |
| Pagar un gasto fijo | Fijos → toca la factura → **Pagar** (se registra el gasto y queda en verde) |
| Crear una tarea | Escribe en lenguaje natural: *"Pagar Tigo mañana 8am"*, *"Llamar a Cristian viernes 3pm"*, *"Renovar SOAT 4/3"* |
| Tomar notas con pendientes | Dentro de una nota, pon el cursor donde quieras y toca **☐ Tarea** o **📅 Reunión** en la barra de abajo. Queda dentro del texto en ese punto y también aparece en Tareas o en el calendario. Enter crea otra tarea debajo, Enter en una vacía vuelve al texto y Borrar en una vacía la elimina |
| Editar categorías | **Ajustes → Categorías** (o *Ver todas → Editar / nueva* al registrar un gasto): toca el ícono para cambiarlo, el nombre para editarlo, ↑ para ordenar y 🗑 para borrar. Si renombras o borras, todo lo ya registrado se actualiza (o eliges a qué categoría pasa) |
| Cambiar algo ya registrado | Toca cualquier movimiento, gasto fijo, anual o cuenta para editarlo. En Movimientos, **☑ Seleccionar** permite cambiar la categoría o la cuenta de varios a la vez, o borrarlos |
| Gasto fijo que este mes no pagas | Fijos → tócalo → **No pagar este mes**: queda en gris, no sale vencido y no se descuenta de tu plan. *Volver a pendiente* lo deshace |
| Poner un enlace en una nota | Selecciona el texto → **🔗 Enlace** (o Ctrl+K) y pega la dirección. Si escribes o pegas una dirección (www… o https://…) se vuelve enlace sola. Toca el enlace para **Abrir**, editarlo o quitarlo |
| Anotar quién te debe o a quién le debes | Finanzas → **Deudas** → **+**. Opcional: relaciónala con un gasto/ingreso que ya registraste o créalo ahí mismo. Cuando te paguen (o pagues), **Me pagó / Pagué** registra abonos parciales o el total. Desde un movimiento también puedes tocar *"Le presté esta plata a alguien"* |
| Preparar una reunión | Toca la reunión → agrega pendientes y notas. Si se cruza con otra, verás ⚠ Cruce |
| Buscar cualquier cosa | Lupa (o tecla <kbd>/</kbd> en el PC) |
| Deshacer | Cada borrado o tarea completada muestra **Deshacer** por 5 segundos |

Atajos en PC: <kbd>N</kbd> nuevo · <kbd>/</kbd> buscar · <kbd>1</kbd>–<kbd>8</kbd> secciones · <kbd>Esc</kbd> cerrar.

## Principios de UX aplicados

- **Heurísticas de Nielsen**: estado visible (indicador *Sincronizado / Guardando / Sin conexión*, "✓ Guardado" en notas), lenguaje del usuario (en español, con tus categorías y cuentas), control y libertad (**Deshacer**, Esc o el botón Atrás cierran cualquier ventana), prevención de errores (validaciones y confirmación solo para lo destructivo en bloque), reconocer antes que recordar (sugerencias de categoría y autocompletado), estética minimalista.
- **Ley de Fitts**: botón **+** grande al alcance del pulgar y navegación inferior en el celular. Todo lo táctil mide al menos 44–48 px (Apple 44 pt, Material 48 dp, WCAG 2.5.8).
- **Ley de Hick**: en el formulario se ven solo las 8 categorías que más usas; las demás quedan en "Ver todas". La app se divide en 2 espacios con 4 secciones cada uno.
- **Ley de Jakob**: patrones conocidos (hoja inferior tipo app móvil, barra lateral en PC, colores verde/rojo/naranja como en tu Excel).
- Accesibilidad: foco visible, navegación con teclado, `aria-*`, contraste en tema claro y oscuro, y respeto a "reducir movimiento".

## Estructura

```
index.html, manifest.webmanifest, sw.js   → app instalable + funciona sin conexión + push
css/app.css                               → diseño (claro/oscuro, móvil/PC)
js/config.js                              → ⚙️ tu configuración de Firebase (único archivo a editar)
js/app.js                                 → navegación, búsqueda, atajos
js/store.js                               → datos: Firestore (nube) o localStorage (demo)
js/finanzas.js, js/agenda.js, js/ajustes.js, js/notify.js, js/importar.js
apps-script/Code.gs                       → lector de Gmail (Bancolombia + invitaciones) y notificador push
firestore.rules                           → reglas de seguridad
```

## Límites y notas

- Apps Script en cuentas gratuitas tiene **90 min/día** de ejecución de activadores. El script está optimizado (solo abre hilos con correos nuevos), pero si Google te avisa *"Service using too much computer time"*, cambia `CADA_MINUTOS: 5` y ejecuta `instalar()` de nuevo.
- Si un correo de Bancolombia tiene un formato nuevo y no se reconoce, no se pierde nada: simplemente no se registra. Avísame con el texto y ajustamos `parseBancolombia`.
- Los movimientos del correo se registran en la cuenta "Bancolombia" (`CUENTA_BANCO`). Si una transferencia fue a tu propia cuenta Nequi, márcala como **"Fue entre mis cuentas"** para que no cuente como gasto.
- Para no gastar lecturas de la base de datos, la app carga los últimos 13 meses. En Movimientos puedes **cargar los más antiguos** cuando los necesites.

## Novedades (diciembre 16)

- **Bancos:** `Code.gs` lee alertas de Bancolombia, Nequi, Davivienda, Daviplata, Nu, AV Villas, Banco de Bogotá, BBVA, Occidente, Popular, Colpatria, Caja Social, Falabella, Lulo, RappiPay e Itaú (lista `BANCOS` en CONFIG). El campo `cuenta` de cada banco debe llamarse igual que la cuenta en la app. Si tienes varias cuentas en un mismo banco, usa `CUENTAS_POR_NUMERO` (últimos 4 dígitos → nombre de la cuenta). Los correos que no se pueden leer bien llegan a Resumen como "movimientos por revisar".
- **Cuentas:** bancos, bolsillos (cajitas) dentro de cada banco, efectivo (fijo) y tarjetas de crédito con día de corte, día de pago, cupo y cuotas.
- **Resumen:** saldo total entre cuentas, "¿Cómo voy este mes?", próximos pagos. Los sueldos esperados se configuran en Ajustes → Sueldos e ingresos esperados.
- **Exportar para IA:** Ajustes → Datos → "Agenda para una IA (.md)" o "(.json)".
- **Modo demo:** solo con `?demo=1` al final de la dirección. Sin conexión ya no muestra datos de ejemplo.
- **Diseño:** `css/tema-magno.css` (se puede quitar borrando su línea en `index.html`).
