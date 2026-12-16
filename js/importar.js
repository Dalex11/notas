// Importa tu Excel "Finanzas.xlsx" (Historial, Gastos Mensuales, Gastos Anuales, Balance Cuentas, Listas).
import { store, batchSet, saveAjustes, DEFAULT_AJUSTES } from './store.js';
import { openSheet, toast, money, esc, $ } from './ui.js';

const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const norm = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export async function parseWorkbook(buf, XLSX) {
  XLSX = XLSX.read ? XLSX : XLSX.default;
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const sheet = (kw) => { const n = wb.SheetNames.find((x) => norm(x).includes(kw)); return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null }) : null; };
  const toDate = (v, h = 12) => {
    if (v == null || v === '') return null;
    if (typeof v === 'number') { const u = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 864e5)); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), h).getTime(); }
    const m = String(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1], h).getTime();
    const t = Date.parse(v); return isNaN(t) ? null : t;
  };
  const header = (rows, ...need) => {
    const i = rows.findIndex((r) => need.every((n) => r.some((c) => norm(c) === n)));
    if (i < 0) return null;
    const idx = {}; rows[i].forEach((c, j) => { if (c != null) idx[norm(c)] = j; });
    return { i, idx };
  };
  const out = { movimientos: [], fijos: [], anuales: [], cuentas: [], categorias: [], metaAhorro: null };

  // ---- Gastos mensuales
  const gm = sheet('gastos mensuales');
  if (gm) {
    const h = header(gm, 'descripcion', 'valor esperado');
    const year = Number((gm.flat().find((c) => /20\d\d/.test(String(c ?? ''))) + '').match(/20\d\d/)?.[0]) || new Date().getFullYear();
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    if (h) for (const r of gm.slice(h.i + 1)) {
      const nombre = r[h.idx['descripcion']]; if (!nombre) continue;
      const estados = {}; let desde = null;
      meses.forEach((m, k) => { const col = h.idx[m]; const v = norm(r[col]); const key = `${year}-${String(k + 1).padStart(2, '0')}`; if (v) { desde = desde || key; if (v === 'pagado') estados[key] = 'pagado'; } });
      out.fijos.push({ id: 'xlf_' + slug(nombre), nombre: String(nombre).trim(), categoria: r[h.idx['categoria']] || 'Otros', cuenta: r[h.idx['cuenta']] || 'Bancolombia',
        valor: Number(r[h.idx['valor esperado']]) || 0, dia: Number(r[h.idx['dia de pago']]) || 1, estados, ...(desde ? { desde } : {}) });
    }
  }
  // ---- Gastos anuales
  const ga = sheet('gastos anuales');
  if (ga) {
    const h = header(ga, 'descripcion', 'fecha vencimiento');
    if (h) for (const r of ga.slice(h.i + 1)) {
      const nombre = r[h.idx['descripcion']]; if (!nombre) continue;
      const pagado = norm(r[h.idx['estado']]) === 'pagado';
      const a = { id: 'xla_' + slug(nombre), nombre: String(nombre).trim(), categoria: r[h.idx['categoria']] || 'Otros', cuenta: r[h.idx['cuenta']] || 'Bancolombia',
        valor: Number(r[h.idx['valor']]) || 0, vence: toDate(r[h.idx['fecha vencimiento']], 9) || Date.now(), estado: pagado ? 'pagado' : 'pendiente' };
      if (pagado && r[h.idx['fecha de pago']]) a.fechaPago = toDate(r[h.idx['fecha de pago']]);
      if (pagado && r[h.idx['valor pagado']]) a.valorPagado = Number(r[h.idx['valor pagado']]);
      out.anuales.push(a);
    }
  }
  // ---- Historial
  const hi = sheet('historial');
  if (hi) {
    const h = header(hi, 'fecha', 'tipo', 'valor');
    const byName = (list, n) => n && list.find((x) => norm(x.nombre) === norm(n))?.id;
    if (h) hi.slice(h.i + 1).forEach((r, k) => {
      const fecha = toDate(r[h.idx['fecha']]); const monto = Number(r[h.idx['valor']]); if (!fecha || !monto) return;
      const tipo = norm(r[h.idx['tipo']]).startsWith('ing') ? 'ingreso' : 'gasto';
      const concepto = String(r[h.idx['descripcion']] ?? '').trim();
      const m = { fecha, tipo, monto: Math.abs(monto), concepto, categoria: r[h.idx['categoria']] || 'Otros', cuenta: r[h.idx['cuenta']] || 'Bancolombia', fuente: 'excel' };
      const fijoId = byName(out.fijos, r[h.idx['gasto mensual']]); if (fijoId) m.fijoId = fijoId;
      const anualId = byName(out.anuales, r[h.idx['gasto anual']]); if (anualId) m.anualId = anualId;
      m.id = 'xl_' + hash(`${k}|${fecha}|${monto}|${concepto}`);
      out.movimientos.push(m);
    });
  }
  // ---- Cuentas
  const bc = sheet('balance cuentas');
  const corte = out.movimientos.length ? Math.min(...out.movimientos.map((m) => m.fecha)) - 1 : 0;
  if (bc) {
    const h = header(bc, 'cuenta', 'saldo inicial');
    if (h) for (const r of bc.slice(h.i + 1)) {
      const n = r[h.idx['cuenta']]; if (!n || norm(n) === 'total') continue;
      const def = DEFAULT_AJUSTES.cuentas.find((c) => norm(c.nombre) === norm(n));
      out.cuentas.push({ id: def?.id || slug(n), nombre: String(n).trim(), emoji: def?.emoji || '🏦', saldoBase: Number(r[h.idx['saldo inicial']]) || 0, corte });
    }
  }
  // ---- Categorías (pestaña Listas)
  const li = sheet('listas');
  if (li) {
    const h = header(li, 'categorias');
    if (h) li.slice(h.i + 1).map((r) => r[h.idx['categorias']]).filter(Boolean).forEach((n) => {
      out.categorias.push({ nombre: String(n).trim(), emoji: DEFAULT_AJUSTES.categorias.find((c) => norm(c.nombre) === norm(n))?.emoji || '🏷️' });
    });
  }
  // ---- Meta de ahorro (celda "Ahorro" en Registro)
  const rg = sheet('registro');
  if (rg) for (let i = 0; i < rg.length - 1 && out.metaAhorro == null; i++) {
    const j = rg[i].findIndex((c) => norm(c) === 'ahorro'); if (j >= 0 && typeof rg[i + 1][j] === 'number') out.metaAhorro = rg[i + 1][j];
  }
  return out;
}

export function importSheet() {
  openSheet({
    title: 'Importar desde Excel',
    body: `<p class="muted" style="margin-top:0">Elige tu archivo <strong>Finanzas.xlsx</strong>. Se importan el historial, los gastos mensuales y anuales, los saldos iniciales y las categorías. Puedes repetirlo sin crear duplicados.</p>
      <label class="btn block" style="margin-bottom:12px"><input type="file" id="xf" accept=".xlsx,.xls" class="sr">📂 Elegir archivo</label>
      <div id="xprev"></div>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="xgo" disabled>Importar</button>`,
    onMount(el, api) {
      let data;
      $('#xf', el).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        $('#xprev', el).innerHTML = '<div class="boot" style="min-height:80px"><div class="spinner"></div></div>';
        try {
          const XLSX = await import(XLSX_URL);
          data = await parseWorkbook(await f.arrayBuffer(), XLSX);
          const ing = data.movimientos.filter((m) => m.tipo === 'ingreso').reduce((a, m) => a + m.monto, 0), gas = data.movimientos.filter((m) => m.tipo === 'gasto').reduce((a, m) => a + m.monto, 0);
          $('#xprev', el).innerHTML = `<div class="list">
            <div class="row"><span class="avatar">📒</span><span class="grow"><span class="title">${data.movimientos.length} movimientos</span><span class="sub">+${money(ing)} · −${money(gas)}</span></span></div>
            <div class="row"><span class="avatar">📅</span><span class="grow"><span class="title">${data.fijos.length} gastos mensuales</span><span class="sub">${esc(data.fijos.map((x) => x.nombre).slice(0, 4).join(', '))}…</span></span></div>
            <div class="row"><span class="avatar">📆</span><span class="grow"><span class="title">${data.anuales.length} gastos anuales</span></span></div>
            <div class="row"><span class="avatar">💰</span><span class="grow"><span class="title">${data.cuentas.length} cuentas · ${data.categorias.length} categorías</span>${data.metaAhorro ? `<span class="sub">Meta de ahorro: ${money(data.metaAhorro)}</span>` : ''}</span></div></div>`;
          $('#xgo', el).disabled = !data.movimientos.length && !data.fijos.length;
        } catch (err) { console.error(err); $('#xprev', el).innerHTML = `<p class="neg">No pude leer el archivo: ${esc(err.message)}</p>`; }
      };
      $('#xgo', el).onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = 'Importando…';
        try {
          const patch = {};
          if (data.cuentas.length) patch.cuentas = data.cuentas;
          if (data.categorias.length) patch.categorias = data.categorias;
          if (data.metaAhorro) patch.metaAhorro = data.metaAhorro;
          await saveAjustes(patch);
          const strip = (a) => a.map((x) => ({ ...x, creado: Date.now() }));
          await batchSet('fijos', strip(data.fijos)); await batchSet('anuales', strip(data.anuales)); await batchSet('movimientos', strip(data.movimientos));
          api.close(); toast(`✓ Importados ${data.movimientos.length} movimientos`); location.hash = '#/fin';
        } catch (err) { toast('Error al importar: ' + err.message); e.target.disabled = false; e.target.textContent = 'Reintentar'; }
      };
    }
  });
}

export function exportar(kind) {
  const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const d = new Date().toISOString().slice(0, 10);
  if (kind === 'json') dl(`mi-panel-respaldo-${d}.json`, JSON.stringify({ ajustes: store.ajustes, ...store.data }, null, 1), 'application/json');
  else {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Fecha', 'Tipo', 'Cuenta', 'Destino', 'Categoría', 'Descripción', 'Valor', 'Origen']].concat(store.data.movimientos.slice().sort((a, b) => a.fecha - b.fecha)
      .map((m) => [new Date(m.fecha).toLocaleString('es-CO'), m.tipo, m.cuenta, m.destino || '', m.categoria, m.concepto, String(m.monto).replace('.', ','), m.fuente]));
    dl(`movimientos-${d}.csv`, '﻿' + rows.map((r) => r.map(q).join(';')).join('\r\n'), 'text/csv');
  }
}

// =====================================================================
// Exportar agenda (notas, tareas, reuniones) para leer con una IA
// =====================================================================
const iso = (t) => (t ? new Date(t).toISOString() : '');
const legible = (t) => (t ? new Date(t).toLocaleString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
const fecha2 = (t) => (t ? `${legible(t)} (${iso(t)})` : '—');

/** Convierte el HTML de una nota a Markdown, reemplazando tareas/reuniones incrustadas por su referencia */
function notaAMarkdown(n, refs) {
  const parts = String(n.contenido || '').split('\n');
  const html = n.formato === 'html';
  const out = [];
  const md = (h) => {
    const t = document.createElement('template'); t.innerHTML = h;
    const w = (node, ctx = {}) => {
      let s = '';
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { s += c.textContent.replace(/​/g, ''); continue; }
        if (c.nodeType !== 1) continue;
        const tg = c.tagName; const inner = () => w(c, ctx);
        if (tg === 'H2') s += `\n#### ${inner().trim()}\n`;
        else if (tg === 'H3') s += `\n##### ${inner().trim()}\n`;
        else if (tg === 'B' || tg === 'STRONG') s += `**${inner()}**`;
        else if (tg === 'I' || tg === 'EM') s += `*${inner()}*`;
        else if (tg === 'MARK') s += `==${inner()}== (resaltado)`;
        else if (tg === 'A') s += `[${inner()}](${c.getAttribute('href')})`;
        else if (tg === 'BR') s += '\n';
        else if (tg === 'LI') s += `\n- ${inner().trim()}`;
        else if (tg === 'UL' || tg === 'OL') s += inner() + '\n';
        else if (tg === 'TABLE') {
          const rows = [...c.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => w(td).replace(/\n/g, ' ').replace(/\|/g, '/').trim()));
          if (rows.length) { const cols = Math.max(...rows.map((r) => r.length)); const pad = (r) => [...r, ...Array(cols - r.length).fill('')];
            s += '\n\n| ' + pad(rows[0]).join(' | ') + ' |\n|' + ' --- |'.repeat(cols) + '\n' + rows.slice(1).map((r) => '| ' + pad(r).join(' | ') + ' |').join('\n') + '\n\n'; }
        } else if (tg === 'DIV' || tg === 'P') s += inner() + '\n';
        else s += inner();
      }
      return s;
    };
    return w(t.content);
  };
  let buf = [];
  const flush = () => { if (buf.length) { out.push(html ? md(buf.join('')) : buf.join('\n')); buf = []; } };
  for (const line of parts) {
    const m = line.match(/^⟦(t|r|m):([^⟧]+)⟧$/);
    if (!m) { buf.push(line); continue; }
    flush();
    out.push('\n' + (refs[m[1]]?.(m[2]) || `[elemento ${m[1]}:${m[2]} eliminado]`) + '\n');
  }
  flush();
  return out.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export async function exportarAgendaIA(kind = 'md') {
  const { grupos, grupoNota, grupoReunion, grupoDe } = await import('./grupos.js');
  const D = store.data; const gById = (n) => grupoDe(n)?.nombre || '';
  const T = (id) => D.tareas.find((x) => x.id === id), R = (id) => D.reuniones.find((x) => x.id === id), N = (id) => D.notas.find((x) => x.id === id);
  const estadoT = (t) => (t.hecha ? `hecha${t.hechaEn ? ' el ' + legible(t.hechaEn) : ''}` : t.vence && t.vence < Date.now() ? 'pendiente (vencida)' : 'pendiente');
  const resp = { ACCEPTED: 'aceptó', DECLINED: 'rechazó', TENTATIVE: 'tal vez', 'NEEDS-ACTION': 'sin responder', ORGANIZER: 'organizador' };
  const refs = {
    t: (id) => { const t = T(id); return t ? `[TAREA tarea:${id}] ${t.hecha ? '☑' : '☐'} ${t.texto}${t.vence ? ' — vence ' + legible(t.vence) : ''}${t.lista ? ' — grupo ' + t.lista : ''} (${estadoT(t)})` : null; },
    r: (id) => { const r = R(id); return r ? `[REUNIÓN reunion:${id}] ${r.titulo} — ${legible(r.inicio)}${r.lugar ? ' — ' + r.lugar : ''}` : null; },
    m: (id) => { const m = D.movimientos.find((x) => x.id === id); return m ? `[MOVIMIENTO ${id}] ${m.tipo} ${m.monto} ${m.concepto}` : null; }
  };
  const stamp = new Date().toISOString().slice(0, 10);
  const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500); };

  const notas = D.notas.slice().sort((a, b) => (a.creado || 0) - (b.creado || 0));
  const tareas = D.tareas.slice().sort((a, b) => (a.creado || 0) - (b.creado || 0));
  const reuniones = D.reuniones.slice().sort((a, b) => (a.inicio || 0) - (b.inicio || 0));

  if (kind === 'json') {
    const data = {
      _descripcion: 'Exportación de Mi Panel (agenda). Las relaciones usan IDs: tarea.notaId → nota.id, tarea.reunionId → reunion.id, reunion.notaId → nota.id. En nota.contenido las líneas ⟦t:ID⟧ / ⟦r:ID⟧ son tareas/reuniones incrustadas en ese punto del texto. Fechas en milisegundos (campos *_iso en ISO 8601, zona America/Bogota UTC-5). grupoEfectivo = grupo elegido o detectado automáticamente por el título.',
      generado: new Date().toISOString(), usuario: store.user?.email || '',
      grupos: grupos(),
      notas: notas.map((n) => ({ ...n, creado_iso: iso(n.creado), editado_iso: iso(n.editado), grupoEfectivo: grupoNota(n), grupoAutomatico: n.grupo === undefined, contenidoMarkdown: notaAMarkdown(n, refs),
        tareasIncrustadas: D.tareas.filter((t) => t.notaId === n.id).map((t) => t.id), reunionesIncrustadas: D.reuniones.filter((r) => r.notaId === n.id).map((r) => r.id) })),
      tareas: tareas.map((t) => ({ ...t, creado_iso: iso(t.creado), vence_iso: iso(t.vence), hechaEn_iso: iso(t.hechaEn), remindAt_iso: iso(t.remindAt), grupoEfectivo: gById(t.lista), estadoTexto: estadoT(t),
        notaTitulo: t.notaId ? N(t.notaId)?.titulo || '(nota eliminada)' : null, reunionTitulo: t.reunionId ? R(t.reunionId)?.titulo || '(reunión eliminada)' : null })),
      reuniones: reuniones.map((r) => ({ ...r, inicio_iso: iso(r.inicio), fin_iso: iso(r.fin), creado_iso: iso(r.creado), grupoEfectivo: grupoReunion(r), grupoAutomatico: r.grupo === undefined,
        pendientes: D.tareas.filter((t) => t.reunionId === r.id).map((t) => ({ id: t.id, texto: t.texto, hecha: !!t.hecha })), notaTitulo: r.notaId ? N(r.notaId)?.titulo || '(nota eliminada)' : null }))
    };
    dl(`mi-panel-agenda-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json');
    return;
  }

  const L = [];
  L.push(`# Mi Panel — exportación de la agenda`, '', `Generado: ${legible(Date.now())} · Usuario: ${store.user?.email || 'local'} · Zona horaria: America/Bogota (UTC-5)`, '',
    '> Cómo leer este archivo: contiene TODAS las notas, tareas y reuniones con sus datos y relaciones. Cada elemento tiene un ID entre corchetes',
    '> (ej. `[tarea:abc123]`). Las relaciones se indican con esos IDs: una tarea puede pertenecer a una nota y/o a una reunión; una reunión puede estar',
    '> dentro de una nota. Dentro del contenido de cada nota, las líneas que empiezan con [TAREA …] o [REUNIÓN …] están incrustadas en ese punto exacto del texto.',
    '> "Grupo (auto)" significa que la app lo detectó por el título; "Grupo" a secas es el que el usuario eligió.', '');
  L.push(`## Resumen`, '', `- Notas: ${notas.length}`, `- Tareas: ${tareas.length} (${tareas.filter((t) => !t.hecha).length} pendientes, ${tareas.filter((t) => !t.hecha && t.vence && t.vence < Date.now()).length} vencidas)`,
    `- Reuniones: ${reuniones.length} (${reuniones.filter((r) => r.inicio > Date.now() && r.estado !== 'cancelada').length} próximas)`, '');
  L.push(`## Grupos`, '', ...grupos().map((g) => `- **${g.nombre}** — ${tareas.filter((t) => gById(t.lista) === g.nombre).length} tareas, ${notas.filter((n) => grupoNota(n) === g.nombre).length} notas, ${reuniones.filter((r) => grupoReunion(r) === g.nombre).length} reuniones`), '');

  L.push(`## Notas (${notas.length})`, '');
  for (const n of notas) {
    const g = grupoNota(n);
    L.push(`### [nota:${n.id}] ${n.titulo || '(sin título)'}`, '',
      `- Grupo${n.grupo === undefined && g ? ' (auto)' : ''}: ${g || 'sin grupo'}`, `- Creada: ${fecha2(n.creado)}`, `- Última edición: ${fecha2(n.editado)}`,
      `- Fijada: ${n.fijada ? 'sí' : 'no'} · Color: ${n.color || 'ninguno'}`);
    const ti = D.tareas.filter((t) => t.notaId === n.id), ri = D.reuniones.filter((r) => r.notaId === n.id);
    if (ti.length) L.push(`- Tareas dentro de esta nota: ${ti.map((t) => `[tarea:${t.id}] ${t.texto}`).join('; ')}`);
    if (ri.length) L.push(`- Reuniones dentro de esta nota: ${ri.map((r) => `[reunion:${r.id}] ${r.titulo}`).join('; ')}`);
    L.push('', '**Contenido:**', '', notaAMarkdown(n, refs) || '(vacía)', '', '---', '');
  }

  L.push(`## Tareas (${tareas.length})`, '');
  for (const t of tareas) {
    const nota = t.notaId && N(t.notaId), reu = t.reunionId && R(t.reunionId);
    L.push(`### [tarea:${t.id}] ${t.texto}`, '', `- Estado: ${estadoT(t)}`, `- Grupo: ${gById(t.lista) || 'sin grupo'}`, `- Prioridad: ${t.prioridad === 'alta' ? 'alta' : 'normal'}`,
      `- Fecha límite: ${fecha2(t.vence)}`, `- Aviso: ${t.aviso === -1 ? 'sin aviso' : t.aviso != null ? t.aviso + ' min antes' : 'el predeterminado'}${t.remindAt ? ' · programado para ' + legible(t.remindAt) : ''}`,
      `- Creada: ${fecha2(t.creado)}`);
    if (t.notaId) L.push(`- Pertenece a la nota: [nota:${t.notaId}] ${nota?.titulo || '(nota eliminada)'}`);
    if (t.reunionId) L.push(`- Pendiente de la reunión: [reunion:${t.reunionId}] ${reu?.titulo || '(reunión eliminada)'}`);
    if (t.notas) L.push(`- Notas de la tarea: ${t.notas.replace(/\n/g, ' / ')}`);
    L.push('');
  }

  L.push(`## Reuniones (${reuniones.length})`, '');
  for (const r of reuniones) {
    const g = grupoReunion(r); const pend = D.tareas.filter((t) => t.reunionId === r.id);
    L.push(`### [reunion:${r.id}] ${r.titulo}`, '', `- Inicio: ${fecha2(r.inicio)}`, `- Fin: ${fecha2(r.fin)}`, `- Estado: ${r.estado || 'confirmada'}${r.oculta ? ' (oculta por el usuario)' : ''}`,
      `- Grupo${r.grupo === undefined && g ? ' (auto)' : ''}: ${g || 'sin grupo'}`,
      `- Origen: ${r.fuente === 'gmail' ? 'invitación por correo' : r.fuente === 'calendario' ? 'Google Calendar' : 'creada a mano'}${r.cuentaCorreo ? ' (' + r.cuentaCorreo + ')' : ''}${r.editadoManual ? ' · editada por el usuario' : ''}`,
      `- Organizador: ${r.organizador || '—'} · Mi respuesta: ${resp[r.miEstado] || r.miEstado || '—'}`, `- Lugar: ${r.lugar || '—'} · Videollamada: ${r.meet || '—'}`);
    if (r.invitados?.length) L.push(`- Invitados (${r.invitados.length}): ${r.invitados.map((i) => `${i.nombre || i.email}${i.email && i.nombre !== i.email ? ' <' + i.email + '>' : ''} (${resp[i.estado] || i.estado || '?'})`).join('; ')}`);
    if (r.notaId) L.push(`- Está dentro de la nota: [nota:${r.notaId}] ${N(r.notaId)?.titulo || '(nota eliminada)'}`);
    if (pend.length) L.push(`- Pendientes: ${pend.map((t) => `${t.hecha ? '☑' : '☐'} [tarea:${t.id}] ${t.texto}`).join('; ')}`);
    if (r.descripcion) L.push('', '**Descripción:**', '', r.descripcion);
    if (r.notas) L.push('', '**Notas de la reunión:**', '', r.notas);
    L.push('', '---', '');
  }
  dl(`mi-panel-agenda-${stamp}.md`, L.join('\n'), 'text/markdown');
}
