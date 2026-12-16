/**
 * MI PANEL — Lector de Gmail + notificador push
 * ------------------------------------------------------------
 * Instálalo en CADA cuenta de Google que quieras leer (script.google.com → Nuevo proyecto).
 *  - En la cuenta donde llegan las alertas de Bancolombia:  LEER_BANCO: true
 *  - En la cuenta donde llegan las invitaciones a reuniones: LEER_REUNIONES: true
 *    y LEER_CALENDARIO: true (trae también las reuniones que TÚ creas en Google Calendar, que no llegan por correo)
 *  - En UNA sola de ellas (la que quieras):                 NOTIFICADOR: true  (envía los avisos push)
 * Luego ejecuta la función  instalar()  una vez y acepta los permisos.
 * Corre solo cada minuto, aunque tengas el PC apagado. Funciona aunque borres los correos
 * (los busca también en la Papelera).
 */
const CONFIG = {
  PROJECT_ID: 'TU-PROYECTO-FIREBASE',      // Consola Firebase → Configuración del proyecto → ID del proyecto
  UID: 'TU-ID-DE-USUARIO',                 // En la app: Ajustes → "Tu ID de usuario" → Copiar
  APP_URL: 'https://TU-USUARIO.github.io/mi-panel/',

  LEER_BANCO: true,
  LEER_REUNIONES: false,
  LEER_CALENDARIO: false,                  // Lee tu Google Calendar (reuniones que tú organizas)
  CALENDARIO: 'mias',                      // 'mias' = solo eventos que tú creas · 'todas' = todo tu calendario
  CALENDARIO_DIAS: 60,                     // Cuántos días hacia adelante revisar
  NOTIFICADOR: false,

  // Bancos que se leen. "cuenta" = nombre EXACTO de la cuenta en la app (Finanzas → Cuentas) donde se registra el movimiento.
  // Puedes borrar los que no uses o agregar otros (remitentes = dominios o correos del banco).
  BANCOS: [
    { nombre: 'Bancolombia', cuenta: 'Bancolombia', remitentes: ['notificacionesbancolombia.com', 'bancolombia.com.co'] },
    { nombre: 'Nequi', cuenta: 'Nequi', remitentes: ['nequi.com.co', 'nequi.co'] },
    { nombre: 'Davivienda', cuenta: 'Davivienda', remitentes: ['davivienda.com'] },
    { nombre: 'Daviplata', cuenta: 'Daviplata', remitentes: ['daviplata.com'] },
    { nombre: 'Nu', cuenta: 'Nu', remitentes: ['nu.com.co', 'nubank.com.co'] },
    { nombre: 'AV Villas', cuenta: 'AV Villas', remitentes: ['avvillas.com.co'] },
    { nombre: 'Banco de Bogotá', cuenta: 'Banco de Bogotá', remitentes: ['bancodebogota.com.co'] },
    { nombre: 'BBVA', cuenta: 'BBVA', remitentes: ['bbva.com.co', 'bbvanet.com.co'] },
    { nombre: 'Banco de Occidente', cuenta: 'Banco de Occidente', remitentes: ['bancodeoccidente.com.co'] },
    { nombre: 'Banco Popular', cuenta: 'Banco Popular', remitentes: ['bancopopular.com.co'] },
    { nombre: 'Scotiabank Colpatria', cuenta: 'Scotiabank Colpatria', remitentes: ['scotiabankcolpatria.com'] },
    { nombre: 'Banco Caja Social', cuenta: 'Banco Caja Social', remitentes: ['bancocajasocial.com'] },
    { nombre: 'Falabella', cuenta: 'Falabella', remitentes: ['bancofalabella.com.co'] },
    { nombre: 'Lulo Bank', cuenta: 'Lulo Bank', remitentes: ['lulobank.com'] },
    { nombre: 'RappiPay', cuenta: 'RappiPay', remitentes: ['rappipay.co', 'rappicard.co'] },
    { nombre: 'Itaú', cuenta: 'Itaú', remitentes: ['itau.co'] }
  ],
  // Opcional: últimos 4 dígitos de una cuenta o tarjeta → cuenta de la app (útil para separar la tarjeta de crédito de la de ahorros)
  // Ejemplo: { '4261': 'Bancolombia', '3958': 'Bancolombia', '1234': 'Tarjeta Bancolombia' }
  CUENTAS_POR_NUMERO: {},
  RECORDATORIO_REUNION_MIN: 15,            // Aviso por defecto antes de cada reunión
  ZONA: 'America/Bogota',
  DIAS_ATRAS: 3,                           // Cuántos días hacia atrás revisar (correos que no se hayan procesado)
  CADA_MINUTOS: 1                          // 1 = casi tiempo real. Si Google avisa "Service using too much computer time", usa 5
};
// La llave de la cuenta de servicio (JSON) va en: Configuración del proyecto (⚙️) → Propiedades del script → SA_KEY

// ======================================================================
// Instalación
// ======================================================================
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('ejecutar').timeBased().everyMinutes(CONFIG.CADA_MINUTOS).create();
  ejecutar();
  Logger.log('✅ Instalado. Se ejecutará cada ' + CONFIG.CADA_MINUTOS + ' min. Revisa en la app: Ajustes → Lectura de correos.');
}
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  Logger.log('Detenido.');
}

function ejecutar() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  const modulos = [];
  let error = '';
  try {
    if (CONFIG.LEER_BANCO) { modulos.push('Banco'); leerBanco_(); }
    if (CONFIG.LEER_REUNIONES) { modulos.push('Reuniones'); leerReuniones_(); }
    if (CONFIG.LEER_CALENDARIO) { modulos.push('Calendario'); leerCalendario_(); }
    if (CONFIG.NOTIFICADOR) { modulos.push('Avisos'); notificar_(); }
  } catch (e) {
    error = String(e && e.message || e).slice(0, 200);
    console.error(e);
  } finally {
    try { reportarEstado_(modulos, error); } catch (e2) { console.error(e2); }
    lock.releaseLock();
  }
}

// ======================================================================
// 1) Alertas de Bancolombia → movimientos
// ======================================================================
/** Busca hilos y devuelve solo los que tienen mensajes nuevos desde la última revisión (ahorra cuota de Gmail). */
function hilosNuevos_(clave, consulta) {
  const props = PropertiesService.getScriptProperties();
  const ultima = Number(props.getProperty('ult_' + clave)) || 0;
  const inicio = Date.now();
  const hilos = GmailApp.search(consulta, 0, 50).filter(function (th) { return th.getLastMessageDate().getTime() > ultima - 15 * 60000; });
  return { hilos: hilos, listo: function () { props.setProperty('ult_' + clave, String(inicio)); } };
}

function leerBanco_() {
  const doms = []; CONFIG.BANCOS.forEach(function (b) { b.remitentes.forEach(function (d) { doms.push(d); }); });
  const r = hilosNuevos_('banco', 'in:anywhere from:(' + doms.join(' OR ') + ') newer_than:' + CONFIG.DIAS_ATRAS + 'd');
  r.hilos.forEach(function (th) {
    th.getMessages().forEach(function (msg) {
      const id = msg.getId();
      if (yaProcesado_(id)) return;
      const de = String(msg.getFrom() || '').toLowerCase();
      const banco = CONFIG.BANCOS.filter(function (b) { return b.remitentes.some(function (d) { return de.indexOf(d.toLowerCase()) >= 0; }); })[0];
      if (!banco) { marcarProcesado_(id); return; }
      const texto = msg.getPlainBody() || msg.getBody().replace(/<[^>]+>/g, ' ');
      const res = leerAlerta(texto, banco.nombre, msg.getDate().getTime(), msg.getSubject());
      if (res && res.mov) {
        const mov = res.mov;
        const cuenta = (mov.ultimos && CONFIG.CUENTAS_POR_NUMERO[mov.ultimos]) || banco.cuenta || banco.nombre;
        crearDoc_('movimientos', 'gm_' + id, {
          fecha: mov.fecha, tipo: mov.tipo, monto: mov.monto, concepto: mov.concepto,
          cuenta: cuenta, categoria: '', fuente: 'gmail', banco: banco.nombre, revisar: true, creado: Date.now()
        });
      } else if (res && res.dudoso) {
        // Parece un movimiento pero no se pudo leer: queda en la app para registrarlo a mano y para mejorar el lector
        crearDoc_('noLeidos', 'nl_' + id, { banco: banco.nombre, cuenta: banco.cuenta || banco.nombre, asunto: msg.getSubject() || '', fecha: msg.getDate().getTime(), extracto: res.extracto, creado: Date.now() });
      }
      marcarProcesado_(id);
    });
  });
  r.listo();
}

/**
 * Lee la alerta de cualquier banco. Devuelve { mov } si encontró un movimiento, { dudoso, extracto } si parece
 * un movimiento pero no lo entendió, o null si es publicidad / códigos / avisos sin plata.
 */
function leerAlerta(texto, banco, fechaCorreo, asunto) {
  if (banco === 'Bancolombia') { const m = parseBancolombia(texto, fechaCorreo); if (m) return { mov: m }; }
  const plano = String(texto).replace(/https?:\/\/\S+/g, ' ').replace(/\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (/c[oó]digo (de )?(verificaci|seguridad|otp)|clave din[aá]mica|token|inicio de sesi[oó]n|ingreso a (tu|su) (app|banca)|actualiza(r)? (tus|sus) datos/i.test(plano) && !/\$\s?[\d.,]+\d/.test(plano)) return null;
  const mov = parseGenerico(plano, banco, fechaCorreo);
  if (mov) return { mov: mov };
  // ¿Parecía un movimiento? (habla de plata + palabras de transacción)
  if (/\$\s?[\d.,]+\d|COP\s?[\d.,]+\d/i.test(plano) && /compra|pag|transfer|retir|recib|abono|consign|d[eé]bito|cargo|envi|movimiento|transacci/i.test(plano + ' ' + asunto)) {
    const i = plano.search(/\$\s?[\d.,]+\d|COP\s?[\d.,]+\d/i);
    return { dudoso: true, extracto: plano.slice(Math.max(0, i - 220), i + 280) };
  }
  return null;
}

/** Lector genérico para alertas de bancos colombianos (Davivienda, Nu, Nequi, AV Villas, BBVA, etc.) */
function parseGenerico(plano, banco, fechaCorreo) {
  if (/rechazad|declinad|no (fue|pudo ser) (aprobad|exitos)|fallid|no se pudo|intento de compra/i.test(plano)) return null;
  // Busca la frase que tiene el monto y palabras de transacción
  const frases = plano.split(/(?<=[.!])\s+(?=[A-ZÁÉÍÓÚÑ¡¿])/);
  const re$ = /(?:\$|COP|COL\$)\s?([\d][\d.,]*\d)/i;
  const KW_ING = /recib|te (enviaron|lleg|consignaron|abonaron|transfirieron)|abono|consignaci[oó]n|dep[oó]sito|ingres(o|ó)|reintegro|devoluci|reverso|te pagaron|entr[oó] plata/i;
  const KW_GAS = /compr|pagaste|pago (de|a|en|por)|realiz(aste|ó)? un pago|retir|transferiste|enviaste|env[ií]o de|d[eé]bito|cargo|avance|cobro|se (debit|descont)/i;
  let f = frases.filter(function (x) { return re$.test(x) && (KW_ING.test(x) || KW_GAS.test(x)); })[0];
  if (!f) return null;
  const monto = parseMonto(f.match(re$)[1]); if (!monto) return null;
  // El tipo: lo que pase primero en la frase manda ("Recibiste una transferencia" vs "Transferiste")
  const iI = f.search(KW_ING), iG = f.search(KW_GAS);
  const tipo = iI >= 0 && (iG < 0 || iI < iG) ? 'ingreso' : 'gasto';
  const limpiar = function (x) { return tituloBonito_(String(x).replace(/\s+(con|desde|por|el|la|a las|en tu|en su|de tu|de su|con tu|con su)\b.*$/i, '').replace(/[.,;:*]+$/, '').trim()).slice(0, 60); };
  let concepto = '', m;
  if (tipo === 'gasto') {
    if ((m = f.match(/(?:compra|compraste|pagaste|pago)[^$]*?\$\s?[\d.,]+\d\s+(?:en|a)\s+([A-Za-zÁÉÍÓÚÑáéíóúñ0-9*&'.\- ]{3,50})/i)) || (m = f.match(/\ben\s+([A-ZÁÉÍÓÚÑ0-9*&'.\- ]{3,50})/))) concepto = 'Compra en ' + limpiar(m[1]);
    else if ((m = f.match(/(?:transferiste|enviaste|env[ií]o)[^$]*?(?:\$\s?[\d.,]+\d)?[^.]*?\ba\s+([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-zÁÉÍÓÚÑáéíóúñ .]{2,40}|\*?\d{3,})/i))) concepto = 'Envío a ' + limpiar(m[1]);
    else if (/retir/i.test(f)) concepto = 'Retiro de efectivo';
    else if (/avance/i.test(f)) concepto = 'Avance';
    else concepto = 'Pago ' + banco;
  } else {
    if ((m = f.match(/\bde\s+([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ .]{2,45})/))) concepto = 'De ' + limpiar(m[1]);
    else concepto = 'Ingreso ' + banco;
  }
  // Fecha: 30/11/2026, 2026/11/30, 2026-11-30 o 30-11-26; hora 12:55
  let fecha = fechaCorreo, d;
  const h = f.match(/(\d{1,2}):(\d{2})/);
  if ((d = f.match(/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/))) fecha = bogotaMs_(+d[1], +d[2], +d[3], h ? +h[1] : 12, h ? +h[2] : 0);
  else if ((d = f.match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/))) { let y = +d[3]; if (y < 100) y += 2000; fecha = bogotaMs_(y, +d[2], +d[1], h ? +h[1] : 12, h ? +h[2] : 0); }
  if (Math.abs(fecha - fechaCorreo) > 3 * 864e5) fecha = fechaCorreo;
  const ult = (f.match(/(?:\*|terminad[ao] en|finalizad[ao] en|final)\s?(\d{4})\b/i) || [])[1];
  return { tipo: tipo, monto: monto, concepto: concepto || ('Movimiento ' + banco), fecha: fecha, ultimos: ult || '' };
}

/**
 * Extrae monto, tipo (ingreso/gasto), concepto y fecha de una alerta de Bancolombia.
 * Devuelve null si el correo no es un movimiento (p. ej. publicidad).
 */
function parseBancolombia(textoCompleto, fechaCorreo) {
  const plano = String(textoCompleto).replace(/\s+/g, ' ');
  const m0 = plano.match(/Bancolombia:\s*(.+?)(?=\s*(?:Si tienes dudas|¿Tienes dudas|¿Dudas|Dudas al|Con llaves|Con c[oó]digo QR|Estamos cerca|Icon|icon1)|$)/i);
  const t = (m0 ? m0[1] : plano).trim();
  const montoM = t.match(/\$\s?([\d.,]+\d)/);
  if (!montoM) return null;
  const monto = parseMonto(montoM[1]);
  if (!monto) return null;

  let tipo = null, concepto = '', m;
  const N = '\\$\\s?[\\d.,]+';
  if ((m = t.match(/recibiste una transferencia de (.+?) por \$/i))) { tipo = 'ingreso'; concepto = 'Transferencia de ' + m[1]; }
  else if ((m = t.match(new RegExp('recibiste un pago (?:por ' + N + ' )?de (.+?)(?: a tu cuenta| en tu cuenta|,|$)', 'i')))) { tipo = 'ingreso'; concepto = 'Pago de ' + m[1]; }
  else if ((m = t.match(new RegExp('(?:te consignaron|consignaron|recibiste)\\s*' + N + '(?:.*? de (.+?)(?: en | a |,|$))?', 'i')))) { tipo = 'ingreso'; concepto = m[1] ? 'Consignación de ' + m[1] : 'Consignación recibida'; }
  else if ((m = t.match(new RegExp('compraste ' + N + ' en (.+?)(?: con tu| desde|,|$)', 'i')))) { tipo = 'gasto'; concepto = 'Compra en ' + m[1]; }
  else if ((m = t.match(new RegExp('pagaste ' + N + ' por c[oó]digo QR.*?\\b(?:a la llave|a) (\\S+)', 'i')))) { tipo = 'gasto'; concepto = 'Pago QR a llave ' + m[1]; }
  else if ((m = t.match(new RegExp('pagaste ' + N + ' (?:a|en) (.+?)(?: desde| con tu|,|$)', 'i')))) { tipo = 'gasto'; concepto = 'Pago a ' + m[1]; }
  else if ((m = t.match(new RegExp('transferiste ' + N + '.*? a (?:la cuenta|la llave|tu cuenta|) ?\\*?([\\w@.]+)', 'i')))) { tipo = 'gasto'; concepto = 'Transferencia a ' + (/^\d/.test(m[1]) ? 'cuenta *' : '') + m[1]; }
  else if (/retiraste|retiro/i.test(t)) { tipo = 'gasto'; concepto = 'Retiro de efectivo'; }
  else if (/compraste|pagaste|transferiste|pago de|d[eé]bito|cobro|avance/i.test(t)) { tipo = 'gasto'; concepto = t.slice(0, 60); }
  else if (/recibiste|abono|consignaci|reintegro|devoluci/i.test(t)) { tipo = 'ingreso'; concepto = t.slice(0, 60); }
  if (!tipo) return null;

  concepto = tituloBonito_(concepto.replace(/[.,;]+$/, '').trim()).slice(0, 80);
  // Fecha y hora (acepta 30/11/2026, 30/11/26 y el formato invertido "el 13:21 a las 09/11/2026")
  let fecha = fechaCorreo;
  const d = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  const h = t.match(/(\d{1,2}):(\d{2})/);
  if (d) {
    let y = +d[3]; if (y < 100) y += 2000;
    fecha = bogotaMs_(y, +d[2], +d[1], h ? +h[1] : 12, h ? +h[2] : 0);
    if (Math.abs(fecha - fechaCorreo) > 3 * 864e5) fecha = fechaCorreo; // por si el banco mezcla día/mes
  }
  const ult = (t.match(/\*(\d{4})\b/) || [])[1] || '';
  return { tipo: tipo, monto: monto, concepto: concepto, fecha: fecha, ultimos: ult };
}

/** "$16.426,00" | "$33,500.00" | "$3,085,500.00" | "16426" → número */
function parseMonto(s) {
  s = String(s).replace(/[^\d.,]/g, '');
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const decs = last >= 0 ? s.length - last - 1 : 0;
  if (last >= 0 && decs > 0 && decs <= 2) return Number(s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1));
  return Number(s.replace(/[.,]/g, ''));
}

function tituloBonito_(s) {
  // Pone en "Tipo Título" las palabras en MAYÚSCULAS (nombres de comercios y personas)
  return s.replace(/(^|[^A-Za-zÁÉÍÓÚÑáéíóúñ])([A-ZÁÉÍÓÚÑ]{3,}(?:\s+[A-ZÁÉÍÓÚÑ]{2,})*)(?![A-Za-zÁÉÍÓÚÑáéíóúñ])/g, function (_, pre, w) {
    return pre + w.toLowerCase().replace(/(^|\s)(\S)/g, function (__, a, b) { return a + b.toUpperCase(); });
  });
}

// Colombia no tiene horario de verano: UTC-5 fijo
function bogotaMs_(y, mo, d, h, mi) { return Date.UTC(y, mo - 1, d, h + 5, mi); }

// ======================================================================
// 2) Invitaciones de Google Calendar → reuniones
// ======================================================================
function leerReuniones_() {
  const miCorreo = (Session.getActiveUser().getEmail() || '').toLowerCase();
  const r = hilosNuevos_('reuniones', 'in:anywhere filename:ics newer_than:' + Math.max(CONFIG.DIAS_ATRAS, 7) + 'd');
  r.hilos.forEach(function (th) {
    th.getMessages().forEach(function (msg) {
      const id = msg.getId();
      if (yaProcesado_(id)) return;
      msg.getAttachments().forEach(function (att) {
        const name = (att.getName() || '').toLowerCase();
        if (!/\.ics$/.test(name) && !/calendar/.test(att.getContentType())) return;
        const cal = parseIcs(att.getDataAsString('UTF-8'));
        if (!/^(REQUEST|PUBLISH|CANCEL|)$/.test(cal.method)) return; // ignora respuestas (REPLY)
        cal.eventos.forEach(function (ev) { guardarReunion_(ev, cal.method, miCorreo); });
      });
      marcarProcesado_(id);
    });
  });
  r.listo();
}

function guardarReunion_(ev, method, miCorreo, fuente) {
  if (!ev.uid || !ev.inicio) return;
  const docId = 'ics_' + ev.uid.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120);
  const cancelada = method === 'CANCEL' || ev.status === 'CANCELLED';
  const yo = ev.invitados.filter(function (i) { return i.email && i.email.toLowerCase() === miCorreo; })[0];
  const datos = {
    titulo: ev.titulo || '(Sin título)', inicio: ev.inicio, fin: ev.fin || ev.inicio + 3600000,
    lugar: ev.lugar || '', meet: ev.meet || '', descripcion: ev.descripcion || '',
    organizador: ev.organizador || '', invitados: ev.invitados.map(function (i) { return { nombre: i.nombre || i.email, email: i.email, estado: i.estado }; }),
    estado: cancelada ? 'cancelada' : 'confirmada', fuente: fuente || 'gmail', cuentaCorreo: miCorreo, miEstado: ev.soyOrganizador ? 'ORGANIZER' : (yo ? yo.estado : ''), secuencia: ev.secuencia || 0,
    actualizado: Date.now()
  };
  const at = ev.inicio - CONFIG.RECORDATORIO_REUNION_MIN * 60000;
  const campos = Object.keys(datos);
  if (!cancelada && at > Date.now()) { datos.remindAt = at; campos.push('remindAt'); }
  else campos.push('remindAt'); // sin valor = se borra (no avisar reuniones canceladas o pasadas)
  // Si editaste la reunión en la app, se respetan tus cambios: solo se actualiza la cancelación y quién asiste.
  const actual = req_('get', base_() + '/reuniones/' + encodeURIComponent(docId));
  const editada = actual.json && actual.json.fields && actual.json.fields.editadoManual && actual.json.fields.editadoManual.booleanValue;
  const finales = editada ? campos.filter(function (c) { return ['invitados', 'miEstado', 'actualizado', 'secuencia'].indexOf(c) >= 0 || (c === 'estado' && cancelada) || (c === 'remindAt' && cancelada); }) : campos;
  // Solo actualiza los campos del correo: tus notas y pendientes de la reunión se conservan.
  actualizarDoc_('reuniones', docId, datos, finales);
}

// ======================================================================
// 2b) Google Calendar → reuniones que tú organizas (no llegan por correo)
// ======================================================================
function leerCalendario_() {
  const cache = CacheService.getScriptCache();
  if (cache.get('calRev')) return;            // revisa el calendario cada 3 minutos
  cache.put('calRev', '1', 170);
  const miCorreo = (Session.getActiveUser().getEmail() || '').toLowerCase();
  const desde = new Date(Date.now() - 864e5), hasta = new Date(Date.now() + CONFIG.CALENDARIO_DIAS * 864e5);
  const props = PropertiesService.getScriptProperties();
  let eventos = [];
  if (typeof Calendar !== 'undefined' && Calendar.Events) { // servicio avanzado (trae el enlace de Meet)
    let token;
    do {
      const r = Calendar.Events.list('primary', { timeMin: desde.toISOString(), timeMax: hasta.toISOString(), singleEvents: true, showDeleted: true, maxResults: 250, pageToken: token });
      (r.items || []).forEach(function (e) { const ev = eventoApi_(e); if (ev) eventos.push(ev); });
      token = r.nextPageToken;
    } while (token);
  } else {
    CalendarApp.getDefaultCalendar().getEvents(desde, hasta).forEach(function (e) { const ev = eventoCalApp_(e); if (ev) eventos.push(ev); });
  }
  let n = 0;
  eventos.forEach(function (ev) {
    if (CONFIG.CALENDARIO === 'mias' && !ev.soyOrganizador) return;
    const k = 'c_' + ev.uid.replace(/[^A-Za-z0-9_]/g, '').slice(-90);
    if (props.getProperty(k) === ev.version) return; // sin cambios desde la última vez
    guardarReunion_(ev, ev.status === 'CANCELLED' ? 'CANCEL' : 'REQUEST', miCorreo, 'calendario');
    props.setProperty(k, ev.version); n++;
  });
  return n;
}
const ESTADOS_API_ = { accepted: 'ACCEPTED', declined: 'DECLINED', tentative: 'TENTATIVE', needsAction: 'NEEDS-ACTION' };
function eventoApi_(e) {
  if (!e.start || !e.start.dateTime) return null; // ignora eventos de todo el día y borrados sin fecha
  const inicio = Date.parse(e.start.dateTime), fin = e.end && e.end.dateTime ? Date.parse(e.end.dateTime) : inicio + 3600000;
  let meet = e.hangoutLink || '';
  if (!meet && e.conferenceData && e.conferenceData.entryPoints) { const v = e.conferenceData.entryPoints.filter(function (p) { return p.entryPointType === 'video'; })[0]; if (v) meet = v.uri; }
  const desc = limpiarHtml_(e.description || '');
  if (!meet) { const m = (desc + ' ' + (e.location || '')).match(/https:\/\/(?:meet\.google\.com|[\w.]*zoom\.us|teams\.microsoft\.com)\/[^\s<>"]+/); if (m) meet = m[0]; }
  const soy = !!((e.organizer && e.organizer.self) || (e.creator && e.creator.self && !e.organizer));
  return {
    uid: e.recurringEventId ? e.iCalUID + '_' + inicio : (e.iCalUID || e.id), titulo: e.summary || '(Sin título)', inicio: inicio, fin: fin,
    lugar: (e.location || '').replace(/https?:\/\/\S+/g, '').replace(/[;,\s]+$/, '').trim(), meet: meet, descripcion: desc.slice(0, 2000),
    organizador: soy ? 'Tú' : (e.organizer && (e.organizer.displayName || e.organizer.email)) || '',
    invitados: (e.attendees || []).filter(function (a) { return !a.resource; }).map(function (a) { return { nombre: a.displayName || a.email, email: a.email, estado: ESTADOS_API_[a.responseStatus] || 'NEEDS-ACTION' }; }),
    status: e.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED', soyOrganizador: soy, version: String(e.updated) + e.status
  };
}
const ESTADOS_APP_ = { YES: 'ACCEPTED', NO: 'DECLINED', MAYBE: 'TENTATIVE', INVITED: 'NEEDS-ACTION', OWNER: 'ACCEPTED' };
function eventoCalApp_(e) {
  if (e.isAllDayEvent()) return null;
  const inicio = e.getStartTime().getTime();
  const desc = limpiarHtml_(e.getDescription() || '');
  const m = (desc + ' ' + e.getLocation()).match(/https:\/\/(?:meet\.google\.com|[\w.]*zoom\.us|teams\.microsoft\.com)\/[^\s<>"]+/);
  const soy = e.isOwnedByMe();
  return {
    uid: e.isRecurringEvent() ? e.getId() + '_' + inicio : e.getId(), titulo: e.getTitle() || '(Sin título)', inicio: inicio, fin: e.getEndTime().getTime(),
    lugar: (e.getLocation() || '').replace(/https?:\/\/\S+/g, '').trim(), meet: m ? m[0] : '', descripcion: desc.slice(0, 2000),
    organizador: soy ? 'Tú' : (e.getCreators()[0] || ''),
    invitados: e.getGuestList(false).map(function (g) { return { nombre: g.getName() || g.getEmail(), email: g.getEmail(), estado: ESTADOS_APP_[String(g.getGuestStatus())] || 'NEEDS-ACTION' }; }),
    status: 'CONFIRMED', soyOrganizador: soy, version: String(e.getLastUpdated().getTime())
  };
}
function limpiarHtml_(h) { return String(h).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim(); }

/** Lee un archivo .ics (iCalendar) y devuelve { method, eventos: [...] } */
function parseIcs(txt) {
  const lines = String(txt).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const out = { method: '', eventos: [] };
  let ev = null;
  const unesc = function (v) { return v.replace(/\\n/gi, '\n').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\'); };
  lines.forEach(function (line) {
    if (!line) return;
    // separa "NOMBRE;PARAM=..:VALOR" en el primer ":" que no esté entre comillas
    let i = 0, q = false;
    for (; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ':' && !q) break; }
    const left = line.slice(0, i), value = line.slice(i + 1);
    const parts = left.split(';'); const name = parts[0].toUpperCase();
    const params = {}; parts.slice(1).forEach(function (p) { const k = p.split('='); params[k[0].toUpperCase()] = (k[1] || '').replace(/^"|"$/g, ''); });
    if (name === 'METHOD' && !ev) out.method = value.trim().toUpperCase();
    else if (name === 'BEGIN' && value === 'VEVENT') ev = { invitados: [] };
    else if (name === 'END' && value === 'VEVENT') { if (ev) out.eventos.push(ev); ev = null; }
    else if (ev) {
      switch (name) {
        case 'UID': ev.uid = value.trim(); break;
        case 'SUMMARY': ev.titulo = unesc(value).trim(); break;
        case 'DTSTART': ev.inicio = icsFecha_(value, params); ev.todoElDia = params.VALUE === 'DATE'; break;
        case 'DTEND': ev.fin = icsFecha_(value, params); break;
        case 'STATUS': ev.status = value.trim().toUpperCase(); break;
        case 'SEQUENCE': ev.secuencia = Number(value) || 0; break;
        case 'X-GOOGLE-CONFERENCE': ev.meet = value.trim(); break;
        case 'ORGANIZER': ev.organizador = params.CN || value.replace(/^mailto:/i, ''); break;
        case 'ATTENDEE':
          ev.invitados.push({ nombre: params.CN || '', email: value.replace(/^mailto:/i, '').trim(), estado: (params.PARTSTAT || 'NEEDS-ACTION').toUpperCase() });
          break;
        case 'LOCATION': {
          const loc = unesc(value);
          const url = loc.match(/https?:\/\/\S+/);
          if (url && !ev.meet && /meet\.google|zoom\.us|teams\.microsoft/.test(url[0])) ev.meet = url[0];
          ev.lugar = loc.split(/[;,]\s*(?=https?:)/)[0].replace(/https?:\/\/\S+/g, '').replace(/[;,\s]+$/, '').trim();
          break;
        }
        case 'DESCRIPTION': {
          let d = unesc(value);
          const link = d.match(/https:\/\/(?:meet\.google\.com|[\w.]*zoom\.us|teams\.microsoft\.com)\/[^\s<>"]+/);
          if (link && !ev.meet) ev.meet = link[0];
          d = d.replace(/-::~[\s\S]*~::-/g, '').replace(/<[^>]+>/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
          ev.descripcion = d.slice(0, 2000);
          break;
        }
      }
    }
  });
  return out;
}

function icsFecha_(v, params) {
  v = v.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3], h = +(m[4] || 0), mi = +(m[5] || 0);
  if (m[7]) return Date.UTC(y, mo - 1, d, h, mi);
  let tz = params.TZID || CONFIG.ZONA;
  if (tz.indexOf('/') < 0) tz = CONFIG.ZONA; // zonas tipo Windows ("SA Pacific Standard Time")
  if (typeof Utilities !== 'undefined') {
    return Utilities.parseDate(y + '-' + mo + '-' + d + ' ' + h + ':' + mi, tz, 'yyyy-M-d H:m').getTime();
  }
  return bogotaMs_(y, mo, d, h, mi);
}

// ======================================================================
// 3) Notificador push (reuniones, tareas y gastos fijos por vencer)
// ======================================================================
function notificar_() {
  const ahora = Date.now();
  const cache = CacheService.getScriptCache();
  let tokens = JSON.parse(cache.get('dispositivos') || 'null');
  if (!tokens) { tokens = listarDocs_('dispositivos'); cache.put('dispositivos', JSON.stringify(tokens), 120); }
  if (!tokens.length) return;

  ['reuniones', 'tareas'].forEach(function (col) {
    const docs = consultarPorVencer_(col, ahora);
    docs.forEach(function (d) {
      const f = d.fields;
      let titulo, cuerpo, link;
      if (col === 'reuniones') {
        if (f.estado === 'cancelada' || f.oculta || f.inicio < ahora - 5 * 60000) { borrarCampo_(col, d.id, 'remindAt'); return; }
        titulo = '📅 ' + f.titulo;
        cuerpo = cuando_(f.inicio, ahora) + ' · ' + horaBonita_(f.inicio) + (f.lugar ? ' · ' + f.lugar : '');
        link = CONFIG.APP_URL + '#/calendario';
      } else {
        if (f.hecha) { borrarCampo_(col, d.id, 'remindAt'); return; }
        titulo = '✅ ' + (f.lista ? f.lista + ' · ' : '') + f.texto;
        cuerpo = f.vence > ahora ? 'Vence ' + cuando_(f.vence, ahora) + ' (' + horaBonita_(f.vence) + ')' : 'Vence ahora';
        link = CONFIG.APP_URL + '#/tareas';
      }
      enviarATodos_(tokens, titulo, cuerpo, link, col + '-' + d.id);
      borrarCampo_(col, d.id, 'remindAt');
    });
  });

  // Resumen diario de gastos fijos (una vez al día, desde las 8 a. m.)
  const hoy = Utilities.formatDate(new Date(), CONFIG.ZONA, 'yyyy-MM-dd');
  const hora = +Utilities.formatDate(new Date(), CONFIG.ZONA, 'H');
  const props = PropertiesService.getScriptProperties();
  if (hora >= 8 && props.getProperty('fijosDia') !== hoy) {
    props.setProperty('fijosDia', hoy);
    const ym = hoy.slice(0, 7), dia = +hoy.slice(8, 10);
    const pend = listarDocs_('fijos').map(function (d) { return d.fields; }).filter(function (f) {
      return f.activo !== false && !(f.estados && f.estados[ym]) && f.dia >= dia && f.dia <= dia + 2; // ni pagados ni 'no se paga'
    });
    // Deudas que vencen hoy o en los próximos 2 días
    const hoyMs = Date.parse(hoy + 'T00:00:00-05:00');
    listarDocs_('deudas').map(function (d) { return d.fields; }).forEach(function (d) {
      const saldo = (d.monto || 0) - (d.abonos || []).reduce(function (a, x) { return a + (x.monto || 0); }, 0);
      if (d.vence && saldo > 0 && d.vence >= hoyMs && d.vence < hoyMs + 3 * 864e5)
        enviarATodos_(tokens, d.tipo === 'debo' ? '💸 Le debes a ' + d.persona : '🤝 ' + d.persona + ' te debe',
          '$' + saldo.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (d.concepto ? ' · ' + d.concepto : '') + ' · vence ' + Utilities.formatDate(new Date(d.vence), CONFIG.ZONA, 'EEE d MMM'), CONFIG.APP_URL + '#/fin/deudas', 'deuda-' + hoy);
    });
    if (pend.length) {
      const total = pend.reduce(function (a, f) { return a + (f.valor || 0); }, 0);
      enviarATodos_(tokens, '💸 Pagos por vencer', pend.map(function (f) { return f.nombre + (f.dia === dia ? ' (hoy)' : ' (día ' + f.dia + ')'); }).join(', ') +
        ' · $' + total.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), CONFIG.APP_URL + '#/fin/fijos', 'fijos-' + hoy);
    }
  }
}
function cuando_(t, ahora) {
  const min = Math.round((t - ahora) / 60000);
  if (min <= 0) return 'ahora';
  if (min < 60) return 'en ' + min + ' min';
  if (min < 1440) return 'en ' + Math.round(min / 60) + ' h';
  return 'en ' + Math.round(min / 1440) + ' días';
}
function horaBonita_(t) { return Utilities.formatDate(new Date(t), CONFIG.ZONA, "EEE d MMM, h:mm a"); }

function enviarATodos_(tokens, titulo, cuerpo, link, tag) {
  tokens.forEach(function (d) {
    const token = d.fields.token;
    const res = UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/' + CONFIG.PROJECT_ID + '/messages:send', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + tokenServicio_() },
      payload: JSON.stringify({ message: {
        token: token,
        notification: { title: titulo, body: cuerpo },
        webpush: { fcm_options: { link: link }, notification: { icon: CONFIG.APP_URL + 'icons/icon-192.png', tag: tag, renotify: true }, headers: { Urgency: 'high', TTL: '3600' } },
        data: { url: link }
      } })
    });
    const code = res.getResponseCode();
    if (code === 404 || (code === 400 && /UNREGISTERED|not a valid FCM registration token/.test(res.getContentText()))) { borrarDoc_('dispositivos', d.id); CacheService.getScriptCache().remove('dispositivos'); } // dispositivo ya no existe
    else if (code >= 300) console.warn('FCM ' + code + ': ' + res.getContentText());
  });
}

// ======================================================================
// Firestore (REST) con cuenta de servicio
// ======================================================================
function base_() { return 'https://firestore.googleapis.com/v1/projects/' + CONFIG.PROJECT_ID + '/databases/(default)/documents/users/' + CONFIG.UID; }
function req_(method, url, body) {
  const res = UrlFetchApp.fetch(url, {
    method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + tokenServicio_() }, payload: body ? JSON.stringify(body) : undefined
  });
  const code = res.getResponseCode();
  if (code >= 300 && code !== 409 && code !== 404) throw new Error('Firestore ' + code + ': ' + res.getContentText().slice(0, 300));
  return { code: code, json: code < 300 ? JSON.parse(res.getContentText() || '{}') : null };
}
function crearDoc_(col, id, data) { return req_('post', base_() + '/' + col + '?documentId=' + encodeURIComponent(id), { fields: aFs_(data).mapValue.fields }); }
function actualizarDoc_(col, id, data, campos) {
  const mask = campos.map(function (c) { return 'updateMask.fieldPaths=' + encodeURIComponent(c); }).join('&');
  const fields = {}; Object.keys(data).forEach(function (k) { fields[k] = aFs_(data[k]); });
  return req_('patch', base_() + '/' + col + '/' + encodeURIComponent(id) + '?' + mask, { fields: fields });
}
function borrarCampo_(col, id, campo) { return req_('patch', base_() + '/' + col + '/' + encodeURIComponent(id) + '?updateMask.fieldPaths=' + campo + '&currentDocument.exists=true', { fields: {} }); }
function borrarDoc_(col, id) { return req_('delete', base_() + '/' + col + '/' + encodeURIComponent(id)); }
function listarDocs_(col) {
  const r = req_('get', base_() + '/' + col + '?pageSize=300');
  return ((r.json && r.json.documents) || []).map(function (d) { return { id: d.name.split('/').pop(), fields: deFs_({ mapValue: { fields: d.fields || {} } }) }; });
}
function consultarPorVencer_(col, ahora) {
  const r = req_('post', base_() + ':runQuery', { structuredQuery: {
    from: [{ collectionId: col }],
    where: { fieldFilter: { field: { fieldPath: 'remindAt' }, op: 'LESS_THAN_OR_EQUAL', value: { integerValue: String(ahora) } } },
    limit: 30
  } });
  return (r.json || []).filter(function (x) { return x.document; }).map(function (x) {
    return { id: x.document.name.split('/').pop(), fields: deFs_({ mapValue: { fields: x.document.fields || {} } }) };
  });
}
function reportarEstado_(modulos, error) {
  const cache = CacheService.getScriptCache();
  if (!error && cache.get('reportado')) return; // reporta cada 5 min (o enseguida si hay error)
  cache.put('reportado', '1', 300);
  const email = (Session.getActiveUser().getEmail() || 'cuenta').toLowerCase();
  actualizarDoc_('config', 'gmail_' + email.replace(/[^a-z0-9]/g, '_'), { email: email, modulos: modulos, ultimo: Date.now(), error: error }, ['email', 'modulos', 'ultimo', 'error']);
}

function aFs_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aFs_) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'object') { const f = {}; Object.keys(v).forEach(function (k) { f[k] = aFs_(v[k]); }); return { mapValue: { fields: f } }; }
  return { stringValue: String(v) };
}
function deFs_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(deFs_);
  if ('mapValue' in v) { const o = {}; const f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = deFs_(f[k]); }); return o; }
  return null;
}

/** Token OAuth de la cuenta de servicio (JWT firmado), guardado 50 min en caché */
function tokenServicio_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('sa_token'); if (c) return c;
  const raw = PropertiesService.getScriptProperties().getProperty('SA_KEY');
  if (!raw) throw new Error('Falta la propiedad SA_KEY (JSON de la cuenta de servicio). Mira el paso 4 del README.');
  const key = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const enc = function (o) { return Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, ''); };
  const input = enc({ alg: 'RS256', typ: 'JWT' }) + '.' + enc({
    iss: key.client_email, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging'
  });
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(input, key.private_key)).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true,
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: input + '.' + sig } });
  if (res.getResponseCode() !== 200) throw new Error('No se pudo autenticar la cuenta de servicio: ' + res.getContentText().slice(0, 200));
  const tok = JSON.parse(res.getContentText()).access_token;
  cache.put('sa_token', tok, 3000);
  return tok;
}

// ======================================================================
// Control de correos ya procesados (para no duplicar)
// ======================================================================
function yaProcesado_(id) { return PropertiesService.getScriptProperties().getProperty('p_' + id) !== null; }
function marcarProcesado_(id) {
  const props = PropertiesService.getScriptProperties();
  props.setProperty('p_' + id, String(Date.now()));
  // limpieza ocasional (> 15 días)
  if (Math.random() < 0.05) {
    const all = props.getProperties(); const lim = Date.now() - 15 * 864e5;
    Object.keys(all).forEach(function (k) { if (k.indexOf('p_') === 0 && +all[k] < lim) props.deleteProperty(k); });
  }
}

// ======================================================================
// Pruebas (ejecútalas desde el editor para ver el resultado en el registro)
// ======================================================================
function probarLectura() {
  const ejemplos = [
    'Bancolombia: Compraste $16.426,00 en SURTIFAMILIAR CANEY con tu T.Deb *4261, el 30/11/2026 a las 12:55. Si tienes dudas, encuentranos aqui: 6045109095',
    'Bancolombia: Transferiste $33,500.00 desde tu cuenta *3958 a la cuenta *3207347089 el 30/11/26 a las 12:46. ¿Dudas? Llamanos al 018000931987.',
    'Bancolombia: Deiby, recibiste una transferencia de NICOLE DAYANA CHAVEZ FLOREZ por $83,000.00 en tu cuenta *3958 conectada a la llave @deiby257 el 29/11/26 a las 00:57. Con llaves es de una y gratis.',
    'Bancolombia: DEIBY ALEXANDER RODRIGUEZ RODALLEGA pagaste $47,000.00 por codigo QR desde tu cuenta *3958 a la llave 0092354629 el 22/11/2026 a las 13:14. Con codigo QR es facil y de una.',
    'Bancolombia: Recibiste un pago por $3,085,500.00 de CONSORCIO FIDUB a tu cuenta AHORROS, el 13:21 a las 09/11/2026. ¿Tienes dudas? Encuentranos aqui:018000931987.'
  ];
  ejemplos.forEach(function (e) { const r = parseBancolombia(e, Date.now()); Logger.log(JSON.stringify(r) + '  →  ' + new Date(r.fecha)); });
}
function probarCalendario() {
  CacheService.getScriptCache().remove('calRev');
  const n = leerCalendario_();
  Logger.log('✅ Calendario leído ' + (typeof Calendar !== 'undefined' ? '(con enlaces de Meet)' : '(sin el servicio avanzado: el enlace de Meet solo sale si está en la descripción)') + '. Reuniones nuevas o actualizadas: ' + n);
}
function probarConexion() {
  tokenServicio_();
  Logger.log('✅ Cuenta de servicio OK. Dispositivos con push: ' + listarDocs_('dispositivos').length);
  Logger.log('Correo de este script: ' + Session.getActiveUser().getEmail());
}

// Para pruebas fuera de Apps Script (Node)
if (typeof module !== 'undefined') module.exports = { leerAlerta: leerAlerta, parseGenerico: parseGenerico, parseBancolombia: parseBancolombia, parseIcs: parseIcs, parseMonto: parseMonto, eventoApi_: eventoApi_, CONFIG: CONFIG };
