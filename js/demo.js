// Datos de ejemplo para el modo demo (solo se cargan si no hay nube configurada).
export function seed(store, write) {
  const now = new Date();
  const Y = now.getFullYear(), M = now.getMonth();
  const at = (d, h = 12, mi = 0, m = M) => new Date(Y, m, d, h, mi).getTime();
  const today = now.getDate();
  const day = (off, h, mi = 0) => { const d = new Date(); d.setDate(d.getDate() + off); d.setHours(h, mi, 0, 0); return d.getTime(); };
  const ymNow = `${Y}-${String(M + 1).padStart(2, '0')}`;
  const prevYm = (n) => { const d = new Date(Y, M - n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const paidPrev = { [prevYm(1)]: 'pagado', [prevYm(2)]: 'pagado', [prevYm(3)]: 'pagado' };

  store.data.fijos = [
    ['FNA', 'Ahorro/Inversiones', 310000, 7], ['Spotify', 'Suscripciones', 30500, 20], ['Prestamo Bancolombia', 'Deudas/Créditos', 109000, 9],
    ['Tigo', 'Plan Celular', 53900, 15], ['Energía', 'Vivienda', 400000, 7], ['Parqueadero Moto', 'Vehiculo', 65000, 31],
    ['Pago tarjeta NU', 'Deudas/Créditos', 567000, 25], ['Claude', 'Suscripciones', 70000, 4]
  ].map(([nombre, categoria, valor, dia], i) => ({ id: 'f' + i, nombre, categoria, valor, dia, cuenta: i === 7 ? 'Crédito NU' : 'Bancolombia', estados: i < 3 ? { ...paidPrev, [ymNow]: 'pagado' } : paidPrev }));

  store.data.anuales = [
    ['SOAT Moto', 'Vehiculo', 761400, new Date(Y + 1, 2, 4)], ['Google ONE', 'Suscripciones', 129000, new Date(Y + 1, 8, 3)],
    ['Impuestos Moto', 'Vehiculo', 206600, new Date(Y + 1, 3, 28)], ['PlayStation Online', 'Suscripciones', 226635, new Date(Y, M, Math.min(28, today + 6))]
  ].map(([nombre, categoria, valor, vence], i) => ({ id: 'a' + i, nombre, categoria, valor, vence: vence.getTime(), cuenta: 'Bancolombia', estado: 'pendiente' }));

  const mv = [
    [3, 'ingreso', 3085500, 'Pago Univalle SeDoc', 'Salario'], [3, 'gasto', 310000, 'Pago FNA', 'Ahorro/Inversiones', 'f0'],
    [4, 'gasto', 39000, 'Hamburguesa en Sin Arrepentimientos', 'Comida'], [5, 'gasto', 55863, 'Gasolina moto', 'Transporte/Gasolina'],
    [6, 'gasto', 30500, 'Pago Spotify', 'Suscripciones', 'f1'], [7, 'gasto', 109000, 'Cuota préstamo', 'Deudas/Créditos', 'f2'],
    [8, 'ingreso', 3179000, 'Pago Sira', 'Salario'], [9, 'gasto', 58850, 'Mercado', 'Comida'], [10, 'gasto', 48200, 'Entradas cine', 'Entretenimiento']
  ].map(([d, ...r]) => [Math.max(1, Math.ceil((d * today) / 10)), ...r]).map(([d, tipo, monto, concepto, categoria, fijoId], i) => ({ id: 'm' + i, fecha: at(d, 10 + i % 8), tipo, monto, concepto, categoria, cuenta: 'Bancolombia', fuente: 'manual', ...(fijoId ? { fijoId } : {}) }));
  // Movimientos que llegaron "desde Gmail" y esperan categoría
  mv.push(
    { id: 'gm_demo1', fecha: day(0, 12, 55), tipo: 'gasto', monto: 16426, concepto: 'Compra en Surtifamiliar Caney', categoria: '', cuenta: 'Bancolombia', fuente: 'gmail', revisar: true },
    { id: 'gm_demo2', fecha: day(0, 12, 46), tipo: 'gasto', monto: 33500, concepto: 'Transferencia a cuenta *3207347089', categoria: '', cuenta: 'Bancolombia', fuente: 'gmail', revisar: true },
    { id: 'gm_demo3', fecha: day(-1, 0, 57), tipo: 'ingreso', monto: 83000, concepto: 'Transferencia de Nicole Dayana Chavez Florez', categoria: '', cuenta: 'Bancolombia', fuente: 'gmail', revisar: true }
  );
  // Historia de meses anteriores (para los reportes)
  let seedR = 7; const rnd = () => (seedR = (seedR * 16807) % 2147483647) / 2147483647;
  const gastosTipo = [['Comida', 'Mercado', 9, 60000], ['Comida', 'Almuerzo', 6, 30000], ['Transporte/Gasolina', 'Gasolina moto', 4, 50000], ['Transporte/Gasolina', 'Uber', 3, 15000],
    ['Entretenimiento', 'Cine', 2, 45000], ['Cuidado Personal', 'Farmacia', 1, 60000], ['Ropa', 'Ropa', 1, 120000], ['Salud', 'Cita médica', 1, 50000], ['Otros', 'Varios', 3, 20000]];
  const fijosPago = [['FNA', 'Ahorro/Inversiones', 310000, 'f0'], ['Pago Spotify', 'Suscripciones', 30500, 'f1'], ['Cuota préstamo', 'Deudas/Créditos', 109000, 'f2'], ['Tigo', 'Plan Celular', 53900, 'f3'], ['Energía', 'Vivienda', 400000, 'f4'], ['Parqueadero', 'Vehiculo', 65000, 'f5'], ['Tarjeta NU', 'Deudas/Créditos', 567000, 'f6']];
  for (let k = 1; k <= 11; k++) {
    const mm = M - k; const dim = new Date(Y, mm + 1, 0).getDate(); const dd = (d) => new Date(Y, mm, Math.min(d, dim), 9 + Math.floor(rnd() * 10)).getTime();
    mv.push({ id: `h${k}i1`, fecha: dd(9), tipo: 'ingreso', monto: 3085500, concepto: 'Pago Univalle SeDoc', categoria: 'Salario', cuenta: 'Bancolombia', fuente: 'manual' });
    if (k % 4 !== 0) mv.push({ id: `h${k}i2`, fecha: dd(23), tipo: 'ingreso', monto: 3179000, concepto: 'Pago Sira', categoria: 'Salario', cuenta: 'Bancolombia', fuente: 'manual' });
    if (rnd() > .5) mv.push({ id: `h${k}i3`, fecha: dd(15), tipo: 'ingreso', monto: Math.round(50000 + rnd() * 200000), concepto: 'Ingreso extra', categoria: 'Ingreso Extra', cuenta: 'Nequi', fuente: 'manual' });
    const ymK = `${new Date(Y, mm, 1).getFullYear()}-${String(new Date(Y, mm, 1).getMonth() + 1).padStart(2, '0')}`;
    store.data.fijos.forEach((f) => { if (k !== 5 || f.id !== 'f4') (f.estados ||= {})[ymK] = 'pagado'; });
    fijosPago.forEach(([c, cat, v, fid], j) => mv.push({ id: `h${k}f${j}`, fecha: dd(5 + j * 3), tipo: 'gasto', monto: v, concepto: c, categoria: cat, cuenta: 'Bancolombia', fuente: 'manual', fijoId: fid }));
    gastosTipo.forEach(([cat, c, n, base], j) => { const times = Math.max(0, Math.round(n * (0.6 + rnd() * 0.8))); for (let t = 0; t < times; t++)
      mv.push({ id: `h${k}g${j}_${t}`, fecha: dd(1 + Math.floor(rnd() * dim)), tipo: 'gasto', monto: Math.round(base * (0.5 + rnd()) / 100) * 100, concepto: c, categoria: cat, cuenta: rnd() > .8 ? 'Crédito NU' : 'Bancolombia', fuente: 'manual' }); });
    if (k === 4) mv.push({ id: `h${k}x`, fecha: dd(12), tipo: 'gasto', monto: 761400, concepto: 'SOAT moto', categoria: 'Vehiculo', cuenta: 'Bancolombia', fuente: 'manual' });
  }
  store.data.movimientos = mv;
  store.ajustes.cuentas = [
    { id: 'bancolombia', nombre: 'Bancolombia', emoji: '🏦', tipo: 'banco', saldoBase: 1250000, corte: new Date(Y, M, 1).getTime() },
    { id: 'viaje', nombre: 'Viaje', emoji: '✈️', tipo: 'bolsillo', padre: 'bancolombia', meta: 3000000, saldoBase: 800000, corte: new Date(Y, M, 1).getTime() },
    { id: 'nequi', nombre: 'Nequi', emoji: '📱', tipo: 'banco', saldoBase: 85000, corte: new Date(Y, M, 1).getTime() },
    { id: 'efectivo', nombre: 'Efectivo', emoji: '💵', tipo: 'efectivo', saldoBase: 120000, corte: new Date(Y, M, 1).getTime() },
    { id: 'credito-nu', nombre: 'Crédito NU', emoji: '💳', tipo: 'credito', banco: 'Nu', cuentaPago: 'bancolombia', diaCorte: 15, diaPago: 5, cupo: 4000000, saldoBase: 0, corte: new Date(Y, M - 2, 1).getTime() }
  ];
  store.ajustes.ingresosFijos = [{ id: 'if1', nombre: 'Pago Univalle SeDoc', valor: 3085500, dia: 9 }, { id: 'if2', nombre: 'Pago Sira', valor: 3179000, dia: 23 }];
  mv.push({ id: 'tc1', fecha: new Date(Y, M - 1, 20, 18).getTime(), tipo: 'gasto', monto: 1200000, concepto: 'Celular nuevo', categoria: 'Otros', cuenta: 'Crédito NU', cuotas: 6, fuente: 'manual' },
    { id: 'tc2', fecha: new Date(Y, M - 1, 28, 13).getTime(), tipo: 'gasto', monto: 89000, concepto: 'Restaurante', categoria: 'Comida', cuenta: 'Crédito NU', fuente: 'manual' },
    { id: 'tc3', fecha: Date.now() - 864e5, tipo: 'gasto', monto: 45000, concepto: 'Netflix y Spotify', categoria: 'Suscripciones', cuenta: 'Crédito NU', fuente: 'manual' },
    { id: 'bv1', fecha: Date.now() - 2 * 864e5, tipo: 'transferencia', monto: 200000, concepto: 'Guardar en Viaje', cuenta: 'Bancolombia', destino: 'Viaje', fuente: 'manual' });

  const guests = ['LUZ MILENA RIASCOS ERAZO', 'JAMES VALENCIA ESPINOSA', 'SECRETARIA MATRICULA FINANCIERA', 'INGRID LICETH SANCHEZ RAMOS', 'RAUL ANDRES RAMIREZ MUÑOZ', 'CESAR ALBERTO BECERRA RAMIREZ']
    .map((n, i) => ({ nombre: n, estado: ['ACCEPTED', 'DECLINED', 'ACCEPTED', 'NEEDS-ACTION', 'ACCEPTED', 'NEEDS-ACTION'][i] }));
  store.data.reuniones = [
    { id: 'demo-sedoc', titulo: 'Seguimiento SEDOC V2', inicio: day(1, 10), fin: day(1, 12), lugar: 'Registro Académico Univalle', meet: 'https://meet.google.com/fqt-tyeg-mux',
      organizador: 'Gestión de Proyectos Área de Registro Académico', invitados: guests, descripcion: 'Nos vemos este jueves en la sala de reuniones de registro académico para que revisemos el estado de Sedoc y los pendientes del proyecto.', fuente: 'gmail', estado: 'confirmada', miEstado: 'NEEDS-ACTION', cuentaCorreo: 'desarrollador4.oitel@correounivalle.edu.co' },
    { id: 'demo-sira', titulo: '[SIRA] Empalme sistemas Deiby', inicio: day(1, 9), fin: day(1, 12), lugar: 'Oficina OITEL', fuente: 'gmail', estado: 'confirmada', invitados: [] },
    { id: 'demo-cal', titulo: 'Revisión módulo de admisiones', inicio: day(2, 15), fin: day(2, 16), lugar: 'Sala OITEL', meet: 'https://meet.google.com/abc-defg-hij', organizador: 'Tú', miEstado: 'ORGANIZER', fuente: 'calendario', cuentaCorreo: 'desarrollador4.oitel@correounivalle.edu.co', estado: 'confirmada', invitados: [{ nombre: 'Cristian Morales', estado: 'ACCEPTED' }, { nombre: 'Ludmila Medina', estado: 'NEEDS-ACTION' }] },
    { id: 'demo-daily', titulo: 'Daily equipo desarrollo', inicio: day(0, Math.min(23, now.getHours() + 1), 0), fin: day(0, Math.min(23, now.getHours() + 1), 15), meet: 'https://meet.google.com/abc-defg-hij', fuente: 'manual', estado: 'confirmada', invitados: [] }
  ];
  store.data.tareas = [
    { id: 't1', texto: 'Preparar estado de avance de SEDOC', vence: day(1, 9), reunionId: 'demo-sedoc', hecha: false, prioridad: 'alta', notaId: 'n2' },
    { id: 't7', texto: 'Definir roles con Luz Milena', hecha: true, notaId: 'n2', lista: 'Notas' },
    { id: 't2', texto: 'Revisar pendientes de matrícula financiera', reunionId: 'demo-sedoc', hecha: false },
    { id: 't3', texto: 'Pagar Tigo', vence: day(2, 8), hecha: false, lista: 'Personal' },
    { id: 't4', texto: 'Cambio de aceite moto', vence: day(-1, 18), hecha: false, lista: 'Personal' },
    { id: 't5', texto: 'Cancelar Musixmatch', vence: new Date(Y + 1, 7, 15, 9).getTime(), hecha: false, lista: 'Personal' },
    { id: 't6', texto: 'Enviar informe semanal', hecha: true, hechaEn: Date.now() - 36e5 }
  ];
  store.data.notas = [
    { id: 'n1', titulo: 'Moto', contenido: 'Cambio de aceite: $35.600\nLa moto recorre 230 km con tanque lleno aprox.', color: 'amarillo', fijada: true, editado: Date.now() - 864e5 },
    { id: 'n2', titulo: 'Ideas SEDOC V2', contenido: '- Flujo de aprobación de documentos\n- Notificaciones por correo\n- Revisar permisos por rol\nPendientes:\n⟦t:t1⟧\n⟦t:t7⟧\nLo revisamos en:\n⟦r:demo-sedoc⟧\n', color: 'azul', editado: Date.now() - 2 * 864e5 }
  ];
  store.data.deudas = [
    { id: 'd1', tipo: 'meDeben', persona: 'Cristian', concepto: 'Almuerzo y taxi', monto: 85000, fecha: day(-6, 13), vence: day(3, 9), abonos: [{ id: 'a1', fecha: day(-2, 10), monto: 30000 }] },
    { id: 'd2', tipo: 'debo', persona: 'Mamá', concepto: 'Préstamo para el SOAT', monto: 400000, fecha: day(-20, 12), abonos: [] }
  ];
  ['fijos', 'anuales', 'movimientos', 'reuniones', 'tareas', 'notas', 'deudas'].forEach(write);
  localStorage.setItem('mipanel:ajustes', JSON.stringify(store.ajustes));
}
