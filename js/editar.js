// Edición de categorías y cuentas (con cambio en todo lo ya registrado) + selector de íconos.
import { store, saveAjustes, batchUpdate, loadOlder } from './store.js';
import { esc, openSheet, toast, confirmSheet, $, $$ } from './ui.js';

export const EMOJIS = ['💼', '✨', '💰', '🐷', '🏦', '💵', '💳', '🧾', '↩️', '📈', '🍔', '🍕', '🍗', '🥗', '☕', '🍺', '🛒', '🥖', '🍦', '⛽',
  '🚕', '🚌', '🏍️', '🚗', '🅿️', '🔧', '🏠', '💡', '💧', '🔥', '📶', '📱', '💻', '🌐', '🔁', '🎬', '🎮', '🎵', '📺', '🎟️',
  '🩺', '💊', '🦷', '🏋️', '🧴', '💇', '👕', '👟', '👜', '🐾', '✈️', '🏖️', '🏨', '🎓', '📚', '✏️', '🛡️', '🏛️', '🎁', '🎂',
  '❤️', '👶', '🧸', '⚽', '🛠️', '🧹', '📦', '🏷️', '❔', '🙏'];

/** Abre un selector de íconos. Devuelve el emoji elegido (o null si se cancela). */
export function pickEmoji(actual = '🏷️') {
  return new Promise((resolve) => {
    let elegido = null;
    openSheet({
      title: 'Elige un ícono',
      body: `<div class="emoji-grid" role="listbox" aria-label="Íconos">${EMOJIS.map((e) => `<button type="button" role="option" data-em="${e}" aria-selected="${e === actual}">${e}</button>`).join('')}</div>
        <div class="field" style="margin-top:14px"><label for="emOtro">¿Otro? Escríbelo o pégalo (en el celular, usa el teclado de emojis)</label>
        <div class="two" style="grid-template-columns:1fr auto"><input class="input" id="emOtro" maxlength="8" value="${EMOJIS.includes(actual) ? '' : esc(actual)}" style="font-size:1.4rem;text-align:center"><button class="btn primary" id="emOk">Usar</button></div></div>`,
      onMount(el, api) {
        $$('[data-em]', el).forEach((b) => b.onclick = () => { elegido = b.dataset.em; api.close(); });
        $('#emOk', el).onclick = () => { const v = $('#emOtro', el).value.trim(); if (v) { elegido = [...v].slice(0, 2).join(''); api.close(); } };
      },
      onClose: () => resolve(elegido)
    });
  });
}

const usosCategoria = (n) => store.data.movimientos.filter((m) => m.categoria === n).length + store.data.fijos.filter((f) => f.categoria === n).length + store.data.anuales.filter((a) => a.categoria === n).length;
const usosCuenta = (n) => store.data.movimientos.filter((m) => m.cuenta === n || m.destino === n).length + store.data.fijos.filter((f) => f.cuenta === n).length + store.data.anuales.filter((a) => a.cuenta === n).length;
async function asegurarTodo() { if (store.mode === 'cloud' && !store.olderLoaded) await loadOlder(); }

/** Cambia un nombre de categoría (o lo reemplaza por otra) en todo lo registrado */
async function reemplazarCategoria(de, a) {
  await asegurarTodo();
  const p = [];
  for (const col of ['movimientos', 'fijos', 'anuales']) {
    const items = store.data[col].filter((x) => x.categoria === de).map((x) => ({ id: x.id, patch: { categoria: a } }));
    p.push(batchUpdate(col, items));
  }
  await Promise.all(p);
}
export async function reemplazarCuenta(de, a) {
  await asegurarTodo();
  await Promise.all([
    batchUpdate('movimientos', store.data.movimientos.filter((m) => m.cuenta === de || m.destino === de)
      .map((m) => ({ id: m.id, patch: { ...(m.cuenta === de ? { cuenta: a } : {}), ...(m.destino === de ? { destino: a } : {}) } }))),
    batchUpdate('fijos', store.data.fijos.filter((f) => f.cuenta === de).map((f) => ({ id: f.id, patch: { cuenta: a } }))),
    batchUpdate('anuales', store.data.anuales.filter((x) => x.cuenta === de).map((x) => ({ id: x.id, patch: { cuenta: a } })))
  ]);
}

// ======================= Editor de categorías =======================
export function categoriasSheet({ onDone } = {}) {
  // Cada fila recuerda su nombre original para saber si se renombró
  let rows = store.ajustes.categorias.map((c) => ({ ...c, orig: c.nombre }));
  const borradas = [];
  openSheet({
    title: 'Categorías',
    body: `<p class="small muted" style="margin:0 0 10px">Toca el ícono para cambiarlo y el nombre para editarlo. Si renombras una categoría, se actualiza en todos tus movimientos, gastos fijos y anuales.</p>
      <div class="list" id="cl"></div>
      <div class="cat-new"><button type="button" class="avatar emo-btn" id="ne" aria-label="Ícono de la nueva categoría">🏷️</button>
        <input class="input" id="nn" placeholder="Nueva categoría…" aria-label="Nombre de la nueva categoría" enterkeyhint="done"><button class="btn" id="na">Agregar</button></div>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar cambios</button>`,
    onMount(el, api) {
      const render = (focusIdx) => {
        $('#cl', el).innerHTML = rows.map((c, i) => {
          const n = c.orig ? usosCategoria(c.orig) : 0;
          return `<div class="row cat-row" style="cursor:default">
            <button type="button" class="avatar emo-btn" data-emo="${i}" aria-label="Cambiar ícono de ${esc(c.nombre)}">${c.emoji}</button>
            <span class="grow"><input class="cat-name" data-name="${i}" value="${esc(c.nombre)}" aria-label="Nombre de la categoría">
              <span class="sub">${n ? `${n} registro${n > 1 ? 's' : ''}` : 'Sin uso'}${c.orig && c.nombre.trim() !== c.orig ? ` · <span class="warn-t">se renombrará «${esc(c.orig)}»</span>` : ''}</span></span>
            <button type="button" class="icon-btn" data-up="${i}" aria-label="Subir ${esc(c.nombre)}" ${i ? '' : 'disabled style="opacity:.25"'}>↑</button>
            <button type="button" class="icon-btn" data-rm="${i}" aria-label="Eliminar ${esc(c.nombre)}">🗑</button></div>`;
        }).join('');
        $$('[data-name]', el).forEach((inp) => inp.oninput = () => { rows[+inp.dataset.name].nombre = inp.value; const sub = inp.nextElementSibling; const c = rows[+inp.dataset.name];
          const n = c.orig ? usosCategoria(c.orig) : 0;
          sub.innerHTML = `${n ? `${n} registro${n > 1 ? 's' : ''}` : 'Sin uso'}${c.orig && c.nombre.trim() !== c.orig ? ` · <span class="warn-t">se renombrará «${esc(c.orig)}»</span>` : ''}`; });
        $$('[data-emo]', el).forEach((b) => b.onclick = async () => { const i = +b.dataset.emo; const e = await pickEmoji(rows[i].emoji); if (e) { rows[i].emoji = e; render(); } });
        $$('[data-up]', el).forEach((b) => b.onclick = () => { const i = +b.dataset.up; if (i) { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; render(); } });
        $$('[data-rm]', el).forEach((b) => b.onclick = () => {
          const [c] = rows.splice(+b.dataset.rm, 1);
          if (c.orig) borradas.push(c);
          render(); toast(`«${c.nombre}» se eliminará al guardar`, { action: 'Deshacer', onAction: () => { rows.splice(+b.dataset.rm, 0, c); const k = borradas.indexOf(c); if (k >= 0) borradas.splice(k, 1); render(); } });
        });
        if (focusIdx != null) $(`[data-name="${focusIdx}"]`, el)?.focus();
      };
      render();
      let nuevoEmoji = '🏷️';
      $('#ne', el).onclick = async () => { const e = await pickEmoji(nuevoEmoji); if (e) { nuevoEmoji = e; $('#ne', el).textContent = e; } };
      const agregar = () => {
        const n = $('#nn', el).value.trim(); if (!n) return $('#nn', el).focus();
        if (rows.some((r) => r.nombre.trim().toLowerCase() === n.toLowerCase())) return toast('Ya existe una categoría con ese nombre');
        rows.push({ nombre: n, emoji: nuevoEmoji }); $('#nn', el).value = ''; nuevoEmoji = '🏷️'; $('#ne', el).textContent = '🏷️'; render();
        $('#cl', el).lastElementChild?.scrollIntoView({ block: 'nearest' });
      };
      $('#na', el).onclick = agregar;
      $('#nn', el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } };

      $('[data-ok]', el).onclick = async () => {
        rows.forEach((r) => (r.nombre = r.nombre.trim()));
        if (rows.some((r) => !r.nombre)) return toast('Hay una categoría sin nombre');
        const dup = rows.find((r, i) => rows.findIndex((x) => x.nombre.toLowerCase() === r.nombre.toLowerCase()) !== i);
        if (dup) return toast(`«${dup.nombre}» está repetida. Si quieres unirlas, elimina una y elige pasar sus registros a la otra.`, { ms: 7000 });
        // Categorías eliminadas que estaban en uso: ¿a dónde pasan sus registros?
        const enUso = borradas.filter((c) => usosCategoria(c.orig) > 0);
        let destinos = {};
        if (enUso.length) {
          destinos = await elegirDestinos(enUso, rows);
          if (!destinos) return; // canceló
        }
        const btn = $('[data-ok]', el); btn.disabled = true; btn.textContent = 'Guardando…';
        try {
          const renombres = rows.filter((r) => r.orig && r.orig !== r.nombre);
          for (const r of renombres) await reemplazarCategoria(r.orig, r.nombre);
          for (const [de, a] of Object.entries(destinos)) await reemplazarCategoria(de, a);
          await saveAjustes({ categorias: rows.map(({ nombre, emoji }) => ({ nombre, emoji })) });
          const total = renombres.reduce((s, r) => s + usosCategoria(r.nombre), 0);
          api.close(); onDone?.();
          toast(total ? `Categorías guardadas · ${total} registros actualizados` : 'Categorías guardadas');
        } catch (e) { toast('No se pudo guardar: ' + e.message); btn.disabled = false; btn.textContent = 'Guardar cambios'; }
      };
    }
  });
}

function elegirDestinos(enUso, rows) {
  return new Promise((resolve) => {
    let ok = false; const out = {};
    openSheet({
      title: 'Categorías con registros',
      body: `<p class="muted" style="margin-top:0">Estas categorías tienen movimientos o gastos fijos. ¿A qué categoría los pasamos?</p>
        ${enUso.map((c, i) => `<div class="field"><label for="dst${i}">${c.emoji} ${esc(c.orig)} <span class="faint">(${usosCategoria(c.orig)} registros)</span> → pasar a:</label>
          <select class="input" id="dst${i}">${rows.map((r) => `<option ${r.nombre === 'Otros' ? 'selected' : ''}>${esc(r.nombre)}</option>`).join('')}</select></div>`).join('')}`,
      foot: `<button class="btn" data-close>Volver</button><button class="btn primary" data-go>Continuar</button>`,
      onMount(el, api) { $('[data-go]', el).onclick = () => { enUso.forEach((c, i) => (out[c.orig] = $(`#dst${i}`, el).value)); ok = true; api.close(); }; },
      onClose: () => resolve(ok ? out : null)
    });
  });
}

// ======================= Selección múltiple de movimientos =======================
export function cambiarCategoriaSheet(ids) {
  return new Promise((resolve) => {
    let elegido = null;
    openSheet({
      title: `Cambiar categoría (${ids.length})`,
      body: `<div class="cat-grid">${store.ajustes.categorias.map((c) => `<button type="button" data-cat="${esc(c.nombre)}"><span class="e">${c.emoji}</span>${esc(c.nombre).replace(/\//g, '/<wbr>')}</button>`).join('')}</div>`,
      onMount(el, api) { $$('[data-cat]', el).forEach((b) => b.onclick = () => { elegido = b.dataset.cat; api.close(); }); },
      onClose: () => resolve(elegido)
    });
  });
}
export function cambiarCuentaSheet(ids) {
  return new Promise((resolve) => {
    let elegido = null;
    openSheet({
      title: `Cambiar cuenta (${ids.length})`,
      body: `<div class="list">${store.ajustes.cuentas.map((c) => `<button class="row" data-cta="${esc(c.nombre)}"><span class="avatar">${c.emoji}</span><span class="grow title">${esc(c.nombre)}</span></button>`).join('')}</div>`,
      onMount(el, api) { $$('[data-cta]', el).forEach((b) => b.onclick = () => { elegido = b.dataset.cta; api.close(); }); },
      onClose: () => resolve(elegido)
    });
  });
}
export { usosCuenta, confirmSheet };
