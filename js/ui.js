// Utilidades de interfaz: formato, toasts, hojas (modales), helpers de fecha.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Dinero siempre con centavos: $ 16.426,00 (redondea para evitar errores de suma con decimales) */
export const money = (n) => nf.format(Math.round((Number(n) || 0) * 100) / 100 || 0).replace(/\u00a0/g, ' ');
/** Igual que money(), pero los centavos van un poco más pequeños (para cifras grandes) */
export const moneyHTML = (n) => money(n).replace(/,(\d{2})$/, '<span class="cents">,$1</span>');
export const moneyShort = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' M';
  if (a >= 1e3) return Math.round(n / 1e3).toLocaleString('es-CO') + ' mil';
  return Math.round(n).toLocaleString('es-CO');
};
/** Convierte "1.234.567,50" o "1,234,567.50" o "1234567" a número */
export function parseMonto(s) {
  if (typeof s === 'number') return s;
  s = String(s || '').replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  if (last >= 0 && s.length - last - 1 <= 2 && s.length - last - 1 > 0) {
    return Number(s.slice(0, last).replace(/[.,]/g, '') + '.' + s.slice(last + 1));
  }
  return Number(s.replace(/[.,]/g, ''));
}

// ===== Fechas (zona del dispositivo) =====
export const DAY = 864e5;
export const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const startOfMonth = (t = Date.now()) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
export const addMonths = (t, n) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };
export const ym = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const sameDay = (a, b) => startOfDay(a) === startOfDay(b);
export const fmtTime = (t) => new Date(t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }).replace(/\s?([ap])\.?\s?m\.?/i, ' $1m');
export const fmtDate = (t, o = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('es-CO', o);
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtDayLong = (t) => cap(new Date(t).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }));
export const monthName = (t) => cap(new Date(t).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }));
export function relDay(t) {
  const d = Math.round((startOfDay(t) - startOfDay()) / DAY);
  if (d === 0) return 'Hoy'; if (d === 1) return 'Mañana'; if (d === -1) return 'Ayer';
  if (d > 1 && d < 7) return cap(new Date(t).toLocaleDateString('es-CO', { weekday: 'long' }));
  return cap(fmtDate(t, { weekday: 'short', day: 'numeric', month: 'short' }));
}
export function relTime(t) {
  const m = Math.round((t - Date.now()) / 6e4);
  if (Math.abs(m) < 1) return 'ahora';
  if (m > 0 && m < 60) return `en ${m} min`;
  if (m < 0 && m > -60) return `hace ${-m} min`;
  const h = Math.round(m / 60);
  if (m > 0 && h < 24) return `en ${h} h`;
  if (m < 0 && h > -24) return `hace ${-h} h`;
  return relDay(t);
}
// <input type="date"> y "datetime-local" helpers
const pad = (n) => String(n).padStart(2, '0');
export const toDateInput = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const toTimeInput = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fromInputs = (date, time) => { if (!date) return null; const [y, m, d] = date.split('-').map(Number); const [hh, mm] = (time || '00:00').split(':').map(Number); return new Date(y, m - 1, d, hh, mm).getTime(); };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const debounce = (fn, ms = 400) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : s);

// ===== Toasts (con Deshacer) =====
export function toast(text, { action, onAction, ms = 5000 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = `<span class="t">${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  box.appendChild(el);
  const close = () => el.remove();
  el.querySelector('button')?.addEventListener('click', () => { onAction?.(); close(); });
  setTimeout(close, ms);
  while (box.children.length > 3) box.firstChild.remove();
}

// ===== Hoja inferior / diálogo =====
let sheetStack = [];
export function openSheet({ title, body, foot = '', onMount, onClose, label }) {
  const root = document.getElementById('sheetRoot');
  const prevFocus = document.activeElement;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="scrim"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label || title)}">
      <div class="grab"></div>
      <div class="sheet-head"><h2>${title}</h2>
        <button class="icon-btn" data-close aria-label="Cerrar"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
      <div class="sheet-body">${body}</div>
      ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
    </div>`;
  root.appendChild(wrap);
  const sheet = wrap.querySelector('.sheet');
  let closed = false;
  const api = {
    el: sheet,
    close(fromPop = false) {
      if (closed) return; closed = true;
      wrap.remove(); sheetStack = sheetStack.filter((s) => s !== api);
      document.removeEventListener('keydown', onKey);
      onClose?.();
      prevFocus?.focus?.();
      if (!fromPop) setTimeout(() => { if (!sheetStack.length && history.state?.sheet && !ignorePop) { ignorePop++; history.back(); } }, 0);
    }
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && sheetStack.at(-1) === api) { e.preventDefault(); api.close(); }
    if (e.key === 'Tab') { // trampa de foco
      const f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', sheet).filter((x) => !x.disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  wrap.querySelector('.scrim').addEventListener('click', () => api.close());
  sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) api.close(); });
  const follow = () => requestAnimationFrame(() => keepCaretVisible(sheet));
  sheet.addEventListener('input', follow); sheet.addEventListener('focusin', () => setTimeout(follow, 250));
  sheetStack.push(api);
  if (!history.state?.sheet) history.pushState({ sheet: true }, '');
  onMount?.(sheet, api);
  if (matchMedia('(min-width:700px)').matches || !sheet.querySelector('[autofocus]')) {
    (sheet.querySelector('[autofocus]') || sheet.querySelector('[data-close]')).focus();
  } else sheet.querySelector('[autofocus]').focus();
  return api;
}
let ignorePop = 0;
addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  const top = sheetStack.at(-1);
  if (top) { top.close(true); if (sheetStack.length) history.pushState({ sheet: true }, ''); }
});
export const closeAllSheets = () => [...sheetStack].reverse().forEach((s) => s.close(true));

export function confirmSheet(title, text, okLabel = 'Eliminar') {
  return new Promise((res) => {
    let r = false;
    const s = openSheet({
      title, body: `<p class="muted">${esc(text)}</p>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>${esc(okLabel)}</button>`,
      onMount: (el, api) => el.querySelector('[data-ok]').onclick = () => { r = true; api.close(); },
      onClose: () => res(r)
    });
    return s;
  });
}

export function emptyState(icon, title, text, cta = '') {
  return `<div class="empty"><div class="big" aria-hidden="true">${icon}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${cta}</div>`;
}

/** Formatea un input de dinero mientras se escribe (1.234.567) */
export function moneyInput(input) {
  const f = () => {
    const raw = input.value.replace(/[^\d,]/g, '');
    const [ent, dec] = raw.split(',');
    const n = ent ? Number(ent).toLocaleString('es-CO') : '';
    input.value = n + (dec !== undefined ? ',' + dec.slice(0, 2) : '');
  };
  input.addEventListener('input', f); f();
}

/** Mantiene visible la línea donde estás escribiendo (no la tapa la barra ni el teclado) */
export function keepCaretVisible(sheet) {
  const sel = getSelection(); const a = document.activeElement;
  if (!sheet || !a || !sheet.contains(a)) return;
  let rect = null;
  if (a.isContentEditable && sel.rangeCount) {
    const r = sel.getRangeAt(0).cloneRange(); r.collapse(false);
    rect = r.getClientRects()[0];
    if (!rect || (!rect.height && !rect.top)) { const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement; rect = n?.getBoundingClientRect(); }
  } else rect = a.getBoundingClientRect();
  if (!rect) return;
  const foot = sheet.querySelector('.sheet-foot');
  const vv = window.visualViewport;
  const bottom = Math.min(foot ? foot.getBoundingClientRect().top : innerHeight, vv ? vv.offsetTop + vv.height : innerHeight) - 16;
  const top = sheet.getBoundingClientRect().top + 56;
  if (rect.bottom > bottom) sheet.scrollTop += rect.bottom - bottom;
  else if (rect.top < top) sheet.scrollTop -= top - rect.top;
}

