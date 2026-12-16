// Grupos de tareas (SRA, SEDOC, Admisiones…): etiquetas de color, selección, detección automática y editor.
import { store, saveAjustes, batchUpdate } from './store.js';
import { esc, openSheet, toast, $, $$ } from './ui.js';

export const COLORES = ['#257de0', '#f47230', '#00a38a', '#8a5cf5', '#d69e00', '#e0457b', '#2f9e44', '#5b6b7b'];
export const DEFAULT_GRUPOS = [
  { nombre: 'SRA', color: '#257de0' }, { nombre: 'SEDOC', color: '#f47230' }, { nombre: 'ADMISIONES PREGRADO', color: '#00a38a' },
  { nombre: 'ADMISIONES POSGRADO', color: '#8a5cf5' }, { nombre: 'OITEL', color: '#d69e00' }, { nombre: 'PERSONAL', color: '#e0457b' }, { nombre: 'OTROS', color: '#5b6b7b' }
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const compact = (s) => norm(s).replace(/ /g, '');

export const grupos = () => store.ajustes.gruposTareas?.length ? store.ajustes.gruposTareas : DEFAULT_GRUPOS;
export const grupoDe = (nombre) => (nombre ? grupos().find((g) => norm(g.nombre) === norm(nombre)) : null);
export const colorDe = (nombre) => grupoDe(nombre)?.color || '#8a8580';

/** Etiqueta de color del grupo (el texto va en color normal; el punto de color identifica el grupo) */
export function gtag(nombre, extra = '') {
  if (!nombre) return '';
  const g = grupoDe(nombre);
  return `<span class="gtag" ${extra}><i style="background:${g?.color || '#8a8580'}"></i>${esc(g?.nombre || nombre)}</span>`;
}

/** Adivina el grupo si el texto menciona su nombre (ej. "Revisar avance SEDOC" → SEDOC) */
export function autoGrupo(...textos) {
  const t = ' ' + norm(textos.filter(Boolean).join(' ')) + ' ';
  const gs = grupos().filter((g) => !/^(otros|personal)$/.test(norm(g.nombre))).sort((a, b) => b.nombre.length - a.nombre.length);
  for (const g of gs) if (t.includes(' ' + norm(g.nombre) + ' ')) return g.nombre;
  // "pregrado" / "posgrado" solos
  for (const g of gs) { const last = norm(g.nombre).split(' ').at(-1); if (last.length > 5 && t.includes(' ' + last + ' ')) return g.nombre; }
  return '';
}

/** Grupo de una nota o reunión: el que elegiste, o el que se detecta por su título ('' = sin grupo a propósito) */
const plano = (h) => String(h || '').replace(/⟦[^⟧]*⟧/g, ' ').replace(/<[^>]+>/g, ' ').slice(0, 400);
export const grupoNota = (n) => (n.grupo !== undefined ? (grupoDe(n.grupo)?.nombre || '') : autoGrupo(n.titulo, plano(n.contenido)));
export const grupoReunion = (r) => (r.grupo !== undefined ? (grupoDe(r.grupo)?.nombre || '') : autoGrupo(r.titulo, r.descripcion));

/** Saca "#sedoc", "#pregrado"… del texto y devuelve el grupo */
export function hashGrupo(texto) {
  let grupo = '';
  const out = String(texto).replace(/(^|\s)#([\wáéíóúñÁÉÍÓÚÑ]+)/g, (m, pre, tag) => {
    const c = compact(tag); if (grupo || c.length < 2) return m;
    const g = grupos().find((x) => compact(x.nombre) === c) || grupos().find((x) => compact(x.nombre).startsWith(c)) || grupos().find((x) => norm(x.nombre).split(' ').some((w) => w.startsWith(c) && c.length >= 3));
    if (!g) return m; grupo = g.nombre; return pre;
  }).replace(/\s+/g, ' ').trim();
  return { texto: out, grupo };
}

/** Selector en forma de chips (para formularios) */
export function grupoChips(sel, { name = 'grp', allowNone = true } = {}) {
  return `<div class="chips gchips" role="radiogroup" aria-label="Grupo">${allowNone ? `<button type="button" class="chip" data-${name}="" aria-pressed="${!sel}">Sin grupo</button>` : ''}
    ${grupos().map((g) => `<button type="button" class="chip" data-${name}="${esc(g.nombre)}" aria-pressed="${!!sel && norm(sel) === norm(g.nombre)}"><i class="gdot" style="background:${g.color}"></i>${esc(g.nombre)}</button>`).join('')}</div>`;
}
export function bindGrupoChips(root, name, onPick) {
  $$(`[data-${name}]`, root).forEach((b) => b.onclick = () => { $$(`[data-${name}]`, root).forEach((x) => x.setAttribute('aria-pressed', x === b)); onPick(b.dataset[name]); });
}

/** Hoja para elegir grupo. Devuelve el nombre, '' (sin grupo) o null (canceló) */
export function pickGrupo(actual = '') {
  return new Promise((resolve) => {
    let r = null;
    openSheet({
      title: '¿De qué grupo es?',
      body: `<div class="list">${[{ nombre: '', color: 'transparent' }, ...grupos()].map((g) => `<button class="row" data-pg="${esc(g.nombre)}"><span class="avatar"><i class="gdot big" style="background:${g.color};${g.nombre ? '' : 'border:2px dashed var(--line)'}"></i></span>
        <span class="grow title">${g.nombre ? esc(g.nombre) : 'Sin grupo'}</span>${norm(actual) === norm(g.nombre) ? '<span aria-hidden="true">✓</span>' : ''}</button>`).join('')}</div>
        <button class="btn sm ghost" id="editG" style="margin-top:10px">✏️ Editar grupos</button>`,
      onMount(el, api) {
        $$('[data-pg]', el).forEach((b) => b.onclick = () => { r = b.dataset.pg; api.close(); });
        $('#editG', el).onclick = () => { api.close(); setTimeout(() => gruposSheet(), 60); };
      },
      onClose: () => resolve(r)
    });
  });
}

/** Normaliza las tareas que ya existían (una sola vez): "Personal" → PERSONAL, detecta SEDOC, etc. */
export async function migrarGrupos() {
  if (store.ajustes.gruposMigrado) return;
  const items = [];
  for (const t of store.data.tareas) {
    const g = grupoDe(t.lista);
    let nuevo = g ? g.nombre : '';
    if (!nuevo) { const reu = t.reunionId && store.data.reuniones.find((r) => r.id === t.reunionId); const nota = t.notaId && store.data.notas.find((n) => n.id === t.notaId); nuevo = autoGrupo(t.texto, t.notas, reu?.titulo, nota?.titulo); }
    if ((nuevo || '') !== (t.lista || '')) items.push({ id: t.id, patch: { lista: nuevo || (t.lista && !g ? t.lista : '') } });
  }
  // listas viejas que no son grupos (ej. "Notas") se quitan si no se detectó nada
  items.forEach((it) => { if (it.patch.lista && !grupoDe(it.patch.lista)) it.patch.lista = ''; });
  if (items.length) await batchUpdate('tareas', items);
  await saveAjustes({ gruposMigrado: true, gruposTareas: grupos() });
}

// ======================= Editor de grupos =======================
export function gruposSheet() {
  let rows = grupos().map((g) => ({ ...g, orig: g.nombre }));
  const borrados = [];
  const usos = (n) => store.data.tareas.filter((t) => norm(t.lista) === norm(n)).length;
  openSheet({
    title: 'Grupos',
    body: `<p class="small muted" style="margin:0 0 10px">Toca el círculo para cambiar el color y el nombre para editarlo. Los grupos sirven para tareas, notas y reuniones. Si renombras uno, todo lo que tenga ese grupo se actualiza.</p>
      <div class="list" id="gl"></div>
      <div class="cat-new"><button type="button" class="avatar emo-btn" id="gnC" aria-label="Color del nuevo grupo"><i class="gdot big"></i></button>
        <input class="input" id="gnN" placeholder="Nuevo grupo…" aria-label="Nombre del nuevo grupo"><button class="btn" id="gnA">Agregar</button></div>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar</button>`,
    onMount(el, api) {
      let nuevoColor = COLORES[grupos().length % COLORES.length];
      const paintNew = () => { $('#gnC i', el).style.background = nuevoColor; };
      paintNew();
      const render = () => {
        $('#gl', el).innerHTML = rows.map((g, i) => `<div class="row cat-row" style="cursor:default">
          <button type="button" class="avatar emo-btn" data-gc="${i}" aria-label="Cambiar color de ${esc(g.nombre)}"><i class="gdot big" style="background:${g.color}"></i></button>
          <span class="grow"><input class="cat-name" data-gn="${i}" value="${esc(g.nombre)}" aria-label="Nombre del grupo"><span class="sub">${g.orig ? `${usos(g.orig)} tareas` : 'Nuevo'}</span></span>
          <button type="button" class="icon-btn" data-gu="${i}" aria-label="Subir" ${i ? '' : 'disabled style="opacity:.25"'}>↑</button>
          <button type="button" class="icon-btn" data-gd="${i}" aria-label="Eliminar ${esc(g.nombre)}">🗑</button></div>`).join('');
        $$('[data-gn]', el).forEach((inp) => inp.oninput = () => (rows[+inp.dataset.gn].nombre = inp.value));
        $$('[data-gc]', el).forEach((b) => b.onclick = () => { const g = rows[+b.dataset.gc]; g.color = COLORES[(COLORES.indexOf(g.color) + 1) % COLORES.length]; render(); });
        $$('[data-gu]', el).forEach((b) => b.onclick = () => { const i = +b.dataset.gu; if (i) { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; render(); } });
        $$('[data-gd]', el).forEach((b) => b.onclick = () => { const [g] = rows.splice(+b.dataset.gd, 1); if (g.orig) borrados.push(g); render(); toast(`«${g.nombre}» se eliminará al guardar`); });
      };
      render();
      $('#gnC', el).onclick = () => { nuevoColor = COLORES[(COLORES.indexOf(nuevoColor) + 1) % COLORES.length]; paintNew(); };
      const agregar = () => {
        const n = $('#gnN', el).value.trim(); if (!n) return;
        if (rows.some((r) => norm(r.nombre) === norm(n))) return toast('Ya existe ese grupo');
        rows.push({ nombre: n, color: nuevoColor }); $('#gnN', el).value = ''; nuevoColor = COLORES[rows.length % COLORES.length]; paintNew(); render();
      };
      $('#gnA', el).onclick = agregar;
      $('#gnN', el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } };
      $('[data-ok]', el).onclick = async () => {
        rows.forEach((r) => (r.nombre = r.nombre.trim()));
        if (rows.some((r) => !r.nombre)) return toast('Hay un grupo sin nombre');
        if (rows.some((r, i) => rows.findIndex((x) => norm(x.nombre) === norm(r.nombre)) !== i)) return toast('Hay grupos repetidos');
        const items = [];
        for (const t of store.data.tareas) {
          const r = rows.find((x) => x.orig && norm(x.orig) === norm(t.lista));
          if (r && r.nombre !== t.lista) items.push({ id: t.id, patch: { lista: r.nombre } });
          else if (!r && borrados.some((b) => norm(b.orig) === norm(t.lista))) items.push({ id: t.id, patch: { lista: '' } });
        }
        await batchUpdate('tareas', items);
        for (const col of ['notas', 'reuniones']) {
          const its = [];
          for (const x of store.data[col]) {
            if (x.grupo === undefined || x.grupo === '') continue;
            const r = rows.find((y) => y.orig && norm(y.orig) === norm(x.grupo));
            if (r && r.nombre !== x.grupo) its.push({ id: x.id, patch: { grupo: r.nombre } });
            else if (!r && borrados.some((b) => norm(b.orig) === norm(x.grupo))) its.push({ id: x.id, patch: { grupo: '' } });
          }
          await batchUpdate(col, its);
        }
        await saveAjustes({ gruposTareas: rows.map(({ nombre, color }) => ({ nombre, color })) });
        api.close(); toast(items.length ? `Grupos guardados · ${items.length} tareas actualizadas` : 'Grupos guardados');
      };
    }
  });
}
