// Notificaciones: permiso, token push (FCM) por dispositivo y avisos locales mientras la app está abierta.
import { store, set, getFirebase, add } from './store.js';
import { toast, fmtTime, relTime } from './ui.js';

let swReg = null;
const LS_PUSH = 'mipanel:push', LS_SENT = 'mipanel:avisados', LS_DEV = 'mipanel:device';

export const notifState = () => (!('Notification' in self) ? 'unsupported' : Notification.permission);
export const pushEnabledHere = () => localStorage.getItem(LS_PUSH) === '1';
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const iosNeedsInstall = () => isIOS && !isStandalone();

export async function initNotify() {
  if ('serviceWorker' in navigator) {
    try { swReg = await navigator.serviceWorker.register('sw.js'); } catch (e) { console.warn('SW', e); }
  }
  if (notifState() === 'granted' && store.mode === 'cloud') registerPush().catch(() => {});
  setInterval(localTick, 30000); setTimeout(localTick, 3000);
}

export async function askNotifications() {
  if (notifState() === 'unsupported') {
    toast(iosNeedsInstall() ? 'En iPhone primero instala la app: Compartir → "Agregar a inicio".' : 'Este navegador no soporta notificaciones.', { ms: 8000 });
    return false;
  }
  const p = await Notification.requestPermission();
  store.emit('_notif');
  if (p !== 'granted') { toast('Sin permiso no podremos avisarte. Puedes activarlo en la configuración del navegador.', { ms: 7000 }); return false; }
  if (store.mode === 'cloud') {
    try { await registerPush(); toast('🔔 Listo: te avisaremos aunque la app esté cerrada.'); }
    catch (e) { console.error(e); toast('Avisos activos solo con la app abierta (' + (e.code || e.message) + ').', { ms: 7000 }); }
  } else toast('🔔 Notificaciones activadas (modo demo: solo con la app abierta).');
  return true;
}

async function registerPush() {
  const cfg = self.APP_CONFIG; if (!cfg.vapidKey) throw new Error('falta vapidKey en config.js');
  const fb = getFirebase(); const m = await import(fb.base + 'firebase-messaging.js');
  if (!(await m.isSupported())) throw new Error('push no soportado aquí');
  const messaging = m.getMessaging(fb.app);
  const reg = swReg || (await navigator.serviceWorker.ready);
  const token = await m.getToken(messaging, { vapidKey: cfg.vapidKey, serviceWorkerRegistration: reg });
  if (!token) throw new Error('sin token');
  let dev = localStorage.getItem(LS_DEV); if (!dev) { dev = 'd' + Math.random().toString(36).slice(2, 10); localStorage.setItem(LS_DEV, dev); }
  const fsM = fb.fsM;
  await fsM.setDoc(fsM.doc(fb.db, 'users', store.uid, 'dispositivos', dev), { token, ua: navigator.userAgent.slice(0, 180), nombre: deviceName(), actualizado: Date.now() });
  localStorage.setItem(LS_PUSH, '1');
  m.onMessage(messaging, (p) => toast(`🔔 ${p.notification?.title || ''} — ${p.notification?.body || ''}`, { ms: 8000 }));
}
const deviceName = () => { const u = navigator.userAgent; return /android/i.test(u) ? 'Android' : /iphone|ipad/i.test(u) ? 'iPhone' : /windows/i.test(u) ? 'PC Windows' : /mac/i.test(u) ? 'Mac' : 'Navegador'; };

/** Prueba: crea una tarea con aviso en ~1 minuto (llega por push si el Apps Script notificador está activo). */
export function testPush() {
  const vence = Date.now() + 2 * 6e4;
  add('tareas', { texto: '🔔 Prueba de notificación (puedes borrarla)', vence, aviso: 1, remindAt: vence - 6e4, hecha: false });
  toast('Creé una tarea de prueba: el aviso debería llegar en 1–2 minutos.', { ms: 7000 });
}

export async function showLocal(title, body, tag, url = './#/hoy') {
  if (notifState() !== 'granted') { toast(`🔔 ${title} — ${body}`, { ms: 10000 }); return; }
  const reg = swReg || (await navigator.serviceWorker?.getRegistration());
  const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url }, renotify: true };
  if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
  if (document.visibilityState === 'visible') toast(`🔔 ${title} — ${body}`, { ms: 8000 });
}

/** Avisos locales (si este dispositivo no tiene push, o en modo demo). */
function localTick() {
  if (!store.ready || (store.mode === 'cloud' && pushEnabledHere())) return;
  const now = Date.now(); let sent;
  try { sent = JSON.parse(localStorage.getItem(LS_SENT) || '{}'); } catch { sent = {}; }
  const fire = (key, title, body, url) => { if (sent[key]) return; sent[key] = now; showLocal(title, body, key, url); };
  for (const r of store.data.reuniones) {
    if (r.remindAt && r.remindAt <= now && r.inicio > now - 5 * 6e4 && r.estado !== 'cancelada' && !r.oculta)
      fire('r' + r.id + r.inicio, `📅 ${r.titulo}`, `${relTime(r.inicio)} · ${fmtTime(r.inicio)}${r.lugar ? ' · ' + r.lugar : ''}`, './#/calendario');
  }
  for (const t of store.data.tareas) {
    if (t.remindAt && t.remindAt <= now && !t.hecha && t.remindAt > now - 6 * 36e5)
      fire('t' + t.id + t.vence, `✅ ${t.lista ? t.lista + ' · ' : ''}${t.texto}`, t.vence > now ? `Vence ${relTime(t.vence)}` : 'Vence ahora', './#/tareas');
  }
  for (const k of Object.keys(sent)) if (now - sent[k] > 7 * 864e5) delete sent[k];
  localStorage.setItem(LS_SENT, JSON.stringify(sent));
}
