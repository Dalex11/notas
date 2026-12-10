// Deudas: quién te debe y a quién le debes, con abonos y relación opcional con movimientos.
import { store, add, set, update, remove, get, DEL } from './store.js';
import { esc, money, moneyHTML, parseMonto, openSheet, confirmSheet, toast, emptyState, moneyInput, toDateInput, fromInputs, fmtDate, relDay, startOfDay, DAY, uid, $, $$ } from './ui.js';

export const saldo = (d) => Math.round(((+d.monto || 0) - (d.abonos || []).reduce((a, x) => a + (+x.monto || 0), 0)) * 100) / 100;
export const pendientes = () => store.data.deudas.filter((d) => saldo(d) > 0.004);
export const totales = () => {
  const p = pendientes();
  return { meDeben: p.filter((d) => d.tipo === 'meDeben').reduce((a, d) => a + saldo(d), 0), debo: p.filter((d) => d.tipo === 'debo').reduce((a, d) => a + saldo(d), 0), n: p.length };
};
/** Deuda ligada a un movimiento (como origen o como abono) */
export const deudaDeMov = (movId) => store.data.deudas.find((d) => d.movId === movId || (d.abonos || []).some((a) => a.movId === movId));
const inicial = (n) => (n || '?').trim().charAt(0).toUpperCase();
const venceTag = (d) => {
  if (!d.vence || saldo(d) <= 0) return '';
  const days = Math.round((startOfDay(d.vence) - startOfDay()) / DAY);
  return days < 0 ? `<span class="tag bad">Venció hace ${-days} d</span>` : days <= 5 ? `<span class="tag warn">${days === 0 ? 'Vence hoy' : `Vence en ${days} d`}</span>` : `<span class="tag">Vence ${fmtDate(d.vence)}</span>`;
};
const personas = () => [...new Set(store.data.deudas.map((d) => d.persona).filter(Boolean))].sort();
const catEx = (n, alt) => (store.ajustes.categorias.some((c) => c.nombre === n) ? n : alt);

// ====================== Vista ======================
const ui = { ver: 'pendientes' };
export function viewDeudas(main) {
  const t = totales();
  const lista = store.data.deudas.filter((d) => (ui.ver === 'pendientes' ? saldo(d) > 0.004 : saldo(d) <= 0.004))
    .sort((a, b) => (a.vence || 9e15) - (b.vence || 9e15) || (b.fecha || 0) - (a.fecha || 0));
  const fila = (d) => {
    const s = saldo(d); const pagado = (+d.monto || 0) - s;
    return `<button class="row" data-deuda="${esc(d.id)}"><span class="avatar dav ${d.tipo}">${esc(inicial(d.persona))}</span>
      <span class="grow"><span class="title">${esc(d.persona)}</span>
        <span class="sub">${[esc(d.concepto || ''), fmtDate(d.fecha)].filter(Boolean).join(' · ')} ${venceTag(d)}</span>
        ${pagado > 0 && s > 0 ? `<span class="dbar"><i style="width:${(pagado / d.monto) * 100}%"></i></span>` : ''}</span>
      <span style="text-align:right"><span class="amt num ${d.tipo === 'meDeben' ? 'pos' : 'neg'}">${money(ui.ver === 'pendientes' ? s : d.monto)}</span>
        ${pagado > 0 && s > 0 ? `<br><span class="small faint">de ${money(d.monto)}</span>` : ''}</span></button>`;
  };
  const meDeben = lista.filter((d) => d.tipo === 'meDeben'), debo = lista.filter((d) => d.tipo === 'debo');
  main.innerHTML = `
  <div class="page-head"><div><h1>Deudas</h1><p>Quién te debe y a quién le debes.</p></div></div>
  <div class="grid kpis">
    <div class="card kpi"><div class="lbl">🤝 Te deben</div><div class="val num pos">${moneyHTML(t.meDeben)}</div><div class="small muted">${((n) => `${n} pendiente${n === 1 ? '' : 's'}`)(pendientes().filter((d) => d.tipo === 'meDeben').length)}</div></div>
    <div class="card kpi"><div class="lbl">💸 Debes</div><div class="val num neg">${moneyHTML(t.debo)}</div><div class="small muted">${((n) => `${n} pendiente${n === 1 ? '' : 's'}`)(pendientes().filter((d) => d.tipo === 'debo').length)}</div></div>
  </div>
  <div class="seg" style="max-width:360px;margin:14px 0 4px"><button data-ver="pendientes" aria-pressed="${ui.ver === 'pendientes'}">Pendientes</button><button data-ver="saldadas" aria-pressed="${ui.ver === 'saldadas'}">Saldadas</button></div>
  ${!lista.length ? emptyState(ui.ver === 'pendientes' ? '🤝' : '📭', ui.ver === 'pendientes' ? 'No hay deudas pendientes' : 'Aún no hay deudas saldadas', ui.ver === 'pendientes' ? 'Toca + para anotar a quién le prestaste o quién te prestó. Puedes relacionarla con un gasto o ingreso.' : 'Cuando una deuda quede en $0 aparecerá aquí.')
    : `${meDeben.length ? `<div class="section"><h2>Te deben</h2><span class="small num pos">${money(meDeben.reduce((a, d) => a + (ui.ver === 'pendientes' ? saldo(d) : d.monto), 0))}</span></div><div class="list">${meDeben.map(fila).join('')}</div>` : ''}
       ${debo.length ? `<div class="section"><h2>Le debes a</h2><span class="small num neg">${money(debo.reduce((a, d) => a + (ui.ver === 'pendientes' ? saldo(d) : d.monto), 0))}</span></div><div class="list">${debo.map(fila).join('')}</div>` : ''}`}
  <div style="margin-top:14px"><button class="btn block" id="addDeuda">+ Anotar deuda</button></div>`;
  $$('[data-ver]', main).forEach((b) => b.onclick = () => { ui.ver = b.dataset.ver; viewDeudas(main); });
  $$('[data-deuda]', main).forEach((b) => b.onclick = () => deudaSheet(get('deudas', b.dataset.deuda)));
  $('#addDeuda', main).onclick = () => deudaEdit(null);
}

// ====================== Detalle ======================
export function deudaSheet(d) {
  if (!d) return;
  let off;
  openSheet({
    title: 'Deuda', body: '<div id="dd"></div>',
    onMount(el, api) {
      const render = () => {
        d = get('deudas', d.id); if (!d) { api.close(); return; }
        const s = saldo(d); const orig = d.movId && get('movimientos', d.movId);
        const abonos = (d.abonos || []).slice().sort((a, b) => a.fecha - b.fecha);
        $('#dd', el).innerHTML = `
          <div class="card flat" style="text-align:center;margin-bottom:12px">
            <div class="small muted">${d.tipo === 'meDeben' ? `<strong>${esc(d.persona)}</strong> te debe` : `Le debes a <strong>${esc(d.persona)}</strong>`}</div>
            <div class="kpi"><div class="val num ${s <= 0 ? '' : d.tipo === 'meDeben' ? 'pos' : 'neg'}" style="font-size:2rem">${s <= 0 ? '✓ Saldada' : moneyHTML(s)}</div></div>
            <div class="small muted">${esc(d.concepto || '')}${d.concepto ? ' · ' : ''}desde ${fmtDate(d.fecha, { day: 'numeric', month: 'short', year: 'numeric' })} ${venceTag(d)}</div>
            ${(+d.monto || 0) !== s ? `<div class="dbar" style="margin:10px auto 0;max-width:260px"><i style="width:${Math.min(100, ((d.monto - s) / d.monto) * 100)}%"></i></div><div class="small faint" style="margin-top:4px">Pagado ${money(d.monto - s)} de ${money(d.monto)}</div>` : ''}
          </div>
          ${d.movId ? `<button class="row card flat" data-mov="${esc(d.movId)}" style="margin-bottom:10px"><span class="avatar">${orig ? (orig.tipo === 'ingreso' ? '💰' : '💸') : '❔'}</span>
            <span class="grow"><span class="title">${orig ? esc(orig.concepto || orig.categoria) : 'Movimiento eliminado'}</span><span class="sub">Movimiento relacionado${orig ? ' · ' + fmtDate(orig.fecha) + ' · ' + esc(orig.cuenta) : ''}</span></span>
            ${orig ? `<span class="amt num">${money(orig.monto)}</span>` : ''}</button>` : ''}
          <div class="section" style="margin-top:6px"><h2>Pagos y abonos</h2></div>
          ${abonos.length ? `<div class="list">${abonos.map((a) => { const m = a.movId && get('movimientos', a.movId); return `<div class="row" style="cursor:default"><span class="avatar">${a.movId ? '🔗' : '✓'}</span>
            <span class="grow"><span class="title num">${money(a.monto)}</span><span class="sub">${fmtDate(a.fecha, { day: 'numeric', month: 'short', year: 'numeric' })}${m ? ' · ' + esc(m.concepto) + ' · ' + esc(m.cuenta) : a.movId ? ' · movimiento eliminado' : ''}</span></span>
            <button class="icon-btn" data-rmab="${esc(a.id)}" aria-label="Quitar este abono">✕</button></div>`; }).join('')}</div>` : '<p class="small muted">Aún no hay pagos.</p>'}
          ${d.notas ? `<p style="white-space:pre-wrap;background:var(--surface-2);padding:10px 12px;border-radius:12px;margin-top:12px">${esc(d.notas)}</p>` : ''}
          <div class="btn-row" style="margin-top:14px">${s > 0 ? `<button class="btn primary" data-abono>${d.tipo === 'meDeben' ? '💰 Me pagó' : '💸 Pagué'}</button>` : ''}
            <button class="btn" data-edit>✏️ Editar</button><button class="btn danger" data-del aria-label="Eliminar deuda">🗑</button></div>`;
        $('[data-abono]', el)?.addEventListener('click', () => abonoSheet(d));
        $('[data-edit]', el).onclick = () => { api.close(); deudaEdit(d); };
        $('[data-mov]', el)?.addEventListener('click', (e) => { const m = get('movimientos', e.currentTarget.dataset.mov); if (m) import('./finanzas.js').then((f) => f.movSheet(m)); });
        $$('[data-rmab]', el).forEach((b) => b.onclick = () => {
          const prev = d.abonos || []; update('deudas', d.id, { abonos: prev.filter((x) => x.id !== b.dataset.rmab) });
          toast('Abono quitado (el movimiento, si había, se conserva)', { action: 'Deshacer', onAction: () => update('deudas', d.id, { abonos: prev }) });
        });
        $('[data-del]', el).onclick = async () => {
          if (!(await confirmSheet('¿Eliminar deuda?', 'Los movimientos relacionados se conservan en Finanzas.', 'Eliminar'))) return;
          const { id, ...data } = d; api.close(); remove('deudas', id); toast('Deuda eliminada', { action: 'Deshacer', onAction: () => set('deudas', id, data, false) });
        };
      };
      render();
      off = store.on((c) => (c === 'deudas' || c === 'movimientos') && render());
    },
    onClose() { off?.(); }
  });
}

// ====================== Relacionar con movimiento ======================
function movOpciones(tipoMov, actual) {
  const desde = Date.now() - 90 * DAY;
  const usados = new Set(store.data.deudas.flatMap((x) => [x.movId, ...(x.abonos || []).map((a) => a.movId)]).filter(Boolean));
  return store.data.movimientos.filter((m) => m.tipo === tipoMov && m.fecha >= desde && (!usados.has(m.id) || m.id === actual))
    .sort((a, b) => b.fecha - a.fecha).slice(0, 60);
}
function relacionHTML(tipoMov, { actual = '', crearLabel }) {
  const ops = movOpciones(tipoMov, actual);
  return `<div class="field"><span class="lbl-t">Relacionar con un ${tipoMov === 'gasto' ? 'gasto' : 'ingreso'} (opcional)</span>
    <label class="check"><input type="radio" name="rel" value="no" ${actual ? '' : 'checked'}> No relacionar</label>
    <label class="check"><input type="radio" name="rel" value="nuevo"> ${crearLabel}</label>
    ${ops.length ? `<label class="check"><input type="radio" name="rel" value="existe" ${actual ? 'checked' : ''}> Uno que ya registré:</label>
      <select class="input" id="relMov">${ops.map((m) => `<option value="${esc(m.id)}" ${m.id === actual ? 'selected' : ''}>${fmtDate(m.fecha)} · ${esc(m.concepto || m.categoria)} · ${money(m.monto)}</option>`).join('')}</select>` : ''}
    <div id="relCuenta" hidden style="margin-top:8px"><span class="lbl-t">Cuenta</span><div class="chips">${store.ajustes.cuentas.map((c, i) => `<button type="button" class="chip" data-rc="${esc(c.nombre)}" aria-pressed="${i === 0}">${c.emoji} ${esc(c.nombre)}</button>`).join('')}</div></div></div>`;
}
function bindRelacion(el) {
  let cuenta = store.ajustes.cuentas[0]?.nombre;
  const upd = () => { const v = $('input[name="rel"]:checked', el)?.value; $('#relCuenta', el).hidden = v !== 'nuevo'; if ($('#relMov', el)) $('#relMov', el).disabled = v !== 'existe'; };
  $$('input[name="rel"]', el).forEach((r) => r.onchange = upd); upd();
  $('#relMov', el)?.addEventListener('focus', () => { $('input[name="rel"][value="existe"]', el).checked = true; upd(); });
  $$('[data-rc]', el).forEach((b) => b.onclick = () => { cuenta = b.dataset.rc; $$('[data-rc]', el).forEach((x) => x.setAttribute('aria-pressed', x === b)); });
  return () => ({ modo: $('input[name="rel"]:checked', el)?.value || 'no', movId: $('#relMov', el)?.value || '', cuenta });
}

// ====================== Crear / editar ======================
export function deudaEdit(d, preset = {}) {
  const isNew = !d;
  d = d || { tipo: 'meDeben', persona: '', concepto: '', monto: '', fecha: Date.now(), abonos: [], ...preset };
  let tipo = d.tipo;
  const tipoMov = () => (tipo === 'meDeben' ? 'gasto' : 'ingreso'); // le presté = salió plata · me prestaron = entró plata
  openSheet({
    title: isNew ? 'Anotar deuda' : 'Editar deuda',
    body: `<div class="seg" role="group" style="margin-bottom:14px"><button type="button" data-t="meDeben" class="ingreso" aria-pressed="${tipo === 'meDeben'}">🤝 Me deben</button><button type="button" data-t="debo" class="gasto" aria-pressed="${tipo === 'debo'}">💸 Yo debo</button></div>
      <div class="field"><label for="dp" id="dpl">${tipo === 'meDeben' ? '¿Quién te debe?' : '¿A quién le debes?'}</label><input class="input" id="dp" list="dlPers" value="${esc(d.persona)}" placeholder="Nombre" autocomplete="off" ${isNew && !preset.persona ? 'autofocus' : ''}>
        <datalist id="dlPers">${personas().map((p) => `<option value="${esc(p)}">`).join('')}</datalist></div>
      <div class="field"><label for="dm">Valor</label><input class="input big num" id="dm" inputmode="decimal" placeholder="$ 0" value="${d.monto ? String(d.monto).replace('.', ',') : ''}"></div>
      <div class="field"><label for="dc">Concepto</label><input class="input" id="dc" value="${esc(d.concepto || '')}" placeholder="Ej: préstamo, almuerzo, boletas…"></div>
      <div class="two"><div class="field"><label for="df">Fecha</label><input class="input" type="date" id="df" value="${toDateInput(d.fecha)}"></div>
        <div class="field"><label for="dv">Fecha límite (opcional)</label><input class="input" type="date" id="dv" value="${d.vence ? toDateInput(d.vence) : ''}"></div></div>
      <div id="relBox">${relacionHTML(tipoMov(), { actual: d.movId || '', crearLabel: tipo === 'meDeben' ? 'Registrar ahora el gasto (le presté)' : 'Registrar ahora el ingreso (me prestaron)' })}</div>
      <div class="field"><label for="dn">Notas</label><textarea class="input" id="dn" style="min-height:70px">${esc(d.notas || '')}</textarea></div>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-save>Guardar</button>`,
    onMount(el, api) {
      moneyInput($('#dm', el));
      let rel = bindRelacion(el);
      $$('[data-t]', el).forEach((b) => b.onclick = () => {
        tipo = b.dataset.t; $$('[data-t]', el).forEach((x) => x.setAttribute('aria-pressed', x === b));
        $('#dpl', el).textContent = tipo === 'meDeben' ? '¿Quién te debe?' : '¿A quién le debes?';
        $('#relBox', el).innerHTML = relacionHTML(tipoMov(), { actual: '', crearLabel: tipo === 'meDeben' ? 'Registrar ahora el gasto (le presté)' : 'Registrar ahora el ingreso (me prestaron)' });
        rel = bindRelacion(el);
      });
      $('[data-save]', el).onclick = () => {
        const persona = $('#dp', el).value.trim(); const monto = parseMonto($('#dm', el).value);
        if (!persona) { toast('Escribe el nombre de la persona'); return $('#dp', el).focus(); }
        if (!monto || monto <= 0) { toast('Escribe el valor'); return $('#dm', el).focus(); }
        const fecha = fromInputs($('#df', el).value, '12:00') || Date.now(); const vence = fromInputs($('#dv', el).value, '09:00');
        const concepto = $('#dc', el).value.trim(); const r = rel();
        let movId = r.modo === 'existe' ? r.movId : r.modo === 'no' ? '' : '';
        if (r.modo === 'nuevo') {
          movId = add('movimientos', tipo === 'meDeben'
            ? { tipo: 'gasto', monto, concepto: `Préstamo a ${persona}${concepto ? ' · ' + concepto : ''}`, categoria: catEx('Deudas/Créditos', 'Otros'), cuenta: r.cuenta, fecha, fuente: 'manual' }
            : { tipo: 'ingreso', monto, concepto: `Préstamo de ${persona}${concepto ? ' · ' + concepto : ''}`, categoria: catEx('Deudas/Créditos', 'Otros'), cuenta: r.cuenta, fecha, fuente: 'manual' });
        }
        const rec = { tipo, persona, monto, concepto, fecha, vence: vence || DEL, movId: movId || DEL, notas: $('#dn', el).value.trim() || DEL };
        if (isNew) add('deudas', { ...Object.fromEntries(Object.entries(rec).filter(([, v]) => v !== DEL)), abonos: [] });
        else update('deudas', d.id, rec);
        api.close(); toast(isNew ? (tipo === 'meDeben' ? `Anotado: ${persona} te debe ${money(monto)}` : `Anotado: le debes ${money(monto)} a ${persona}`) : 'Deuda actualizada');
      };
    }
  });
}

// ====================== Registrar pago / abono ======================
export function abonoSheet(d) {
  const s = saldo(d);
  const tipoMov = d.tipo === 'meDeben' ? 'ingreso' : 'gasto'; // me pagan = entra plata · yo pago = sale plata
  openSheet({
    title: d.tipo === 'meDeben' ? `${esc(d.persona)} te pagó` : `Le pagaste a ${esc(d.persona)}`,
    body: `<div class="field"><label for="am">¿Cuánto? <span class="faint">(pendiente: ${money(s)})</span></label><input class="input big num" id="am" inputmode="decimal" value="${String(s).replace('.', ',')}" autofocus></div>
      <div class="chips" style="margin:-6px 0 12px"><button type="button" class="chip" data-q="1">Todo</button><button type="button" class="chip" data-q=".5">La mitad</button></div>
      <div class="field"><label for="af">Fecha</label><input class="input" type="date" id="af" value="${toDateInput(Date.now())}"></div>
      ${relacionHTML(tipoMov, { crearLabel: tipoMov === 'ingreso' ? 'Registrar el ingreso en Finanzas' : 'Registrar el gasto en Finanzas' })}`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>Guardar pago</button>`,
    onMount(el, api) {
      moneyInput($('#am', el));
      $('input[name="rel"][value="nuevo"]', el).checked = true;
      const rel = bindRelacion(el);
      $$('[data-q]', el).forEach((b) => b.onclick = () => { $('#am', el).value = String(Math.round(s * +b.dataset.q * 100) / 100).replace('.', ','); $('#am', el).dispatchEvent(new Event('input')); });
      $('[data-ok]', el).onclick = () => {
        const monto = parseMonto($('#am', el).value); if (!monto || monto <= 0) return toast('Escribe el valor');
        if (monto > s + 0.004) return toast(`Es más de lo pendiente (${money(s)})`);
        const fecha = fromInputs($('#af', el).value, '12:00') || Date.now(); const r = rel();
        let movId = r.modo === 'existe' ? r.movId : '';
        if (r.modo === 'nuevo') movId = add('movimientos', tipoMov === 'ingreso'
          ? { tipo: 'ingreso', monto, concepto: `Pago de ${d.persona}${d.concepto ? ' · ' + d.concepto : ''}`, categoria: catEx('Reembolso', 'Ingreso Extra'), cuenta: r.cuenta, fecha, fuente: 'manual' }
          : { tipo: 'gasto', monto, concepto: `Pago a ${d.persona}${d.concepto ? ' · ' + d.concepto : ''}`, categoria: catEx('Deudas/Créditos', 'Otros'), cuenta: r.cuenta, fecha, fuente: 'manual' });
        const ab = { id: uid(), fecha, monto, ...(movId ? { movId } : {}) };
        update('deudas', d.id, { abonos: [...(d.abonos || []), ab] });
        api.close();
        const queda = Math.round((s - monto) * 100) / 100;
        toast(queda <= 0 ? `🎉 Deuda con ${d.persona} saldada` : `Pago guardado · quedan ${money(queda)}`);
      };
    }
  });
}
