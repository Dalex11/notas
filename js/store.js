// Capa de datos: Firestore (nube, tiempo real) o localStorage (modo demo) con la misma API.
import { uid as newId, startOfMonth, addMonths } from './ui.js';

export const COLS = ['movimientos', 'reuniones', 'tareas', 'notas', 'fijos', 'anuales', 'deudas', 'noLeidos'];
export const DEL = Symbol('delete');

export const DEFAULT_AJUSTES = {
  cuentas: [
    { id: 'bancolombia', nombre: 'Bancolombia', emoji: '🏦', saldoBase: 0, corte: 0 },
    { id: 'nequi', nombre: 'Nequi', emoji: '📱', saldoBase: 0, corte: 0 },
    { id: 'efectivo', nombre: 'Efectivo', emoji: '💵', saldoBase: 0, corte: 0 },
    { id: 'credito-nu', nombre: 'Crédito NU', emoji: '💳', saldoBase: 0, corte: 0 }
  ],
  categorias: [
    ['Salario', '💼'], ['Ingreso Extra', '✨'], ['Ahorro/Inversiones', '🐷'], ['Reembolso', '↩️'],
    ['Comida', '🍔'], ['Transporte/Gasolina', '⛽'], ['Vehiculo', '🏍️'], ['Vivienda', '🏠'], ['Suscripciones', '🔁'],
    ['Deudas/Créditos', '💳'], ['Plan Celular', '📶'], ['Prestaciones', '🧾'], ['Salud', '🩺'], ['Educación', '🎓'],
    ['Entretenimiento', '🎬'], ['Cuidado Personal', '🧴'], ['Ropa', '👕'], ['Mascotas', '🐾'], ['Viajes', '✈️'],
    ['Seguros', '🛡️'], ['Impuestos', '🏛️'], ['Gasto Extraordinario', '🎁'], ['Otros', '📦']
  ].map(([nombre, emoji]) => ({ nombre, emoji })),
  metaAhorro: 2000000,
  recReunion: 15,
  recTarea: 60,
  tema: 'auto'
};

const listeners = new Set();
export const store = {
  mode: 'local', user: null, uid: null, ready: false,
  data: Object.fromEntries(COLS.map((c) => [c, []])),
  ajustes: structuredClone(DEFAULT_AJUSTES),
  pending: 0, online: navigator.onLine, olderLoaded: false,
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  emit(col) { listeners.forEach((fn) => fn(col)); }
};
addEventListener('online', () => { store.online = true; store.emit('_sync'); });
addEventListener('offline', () => { store.online = false; store.emit('_sync'); });

let impl; // implementación activa

export const isCloudConfigured = () => !!self.APP_CONFIG?.firebase?.apiKey;
export const isDemo = () => /[?&]demo=1/.test(location.search) || sessionStorage.getItem('mipanel:demo') === '1';
if (/[?&]demo=1/.test(location.search)) sessionStorage.setItem('mipanel:demo', '1');

export async function initStore() {
  impl = isCloudConfigured() && !isDemo() ? await cloudImpl() : localImpl();
  return impl.start();
}
export const signIn = () => impl.signIn?.();
export const signOut = () => impl.signOut?.();
export const add = (col, obj) => { const id = obj.id || newId(); const { id: _, ...d } = obj; track(impl.set(col, id, { ...d, creado: Date.now() }, false)); return id; };
export const set = (col, id, obj, merge = true) => track(impl.set(col, id, obj, merge));
export const update = (col, id, patch) => track(impl.update(col, id, patch));
export const remove = (col, id) => track(impl.remove(col, id));
export const batchSet = (col, items) => track(impl.batchSet(col, items));
/** Actualiza muchos documentos a la vez: items = [{ id, patch }] */
export const batchUpdate = (col, items) => (items.length ? track(impl.batchUpdate(col, items)) : Promise.resolve());
export const saveAjustes = (patch) => { store.ajustes = { ...store.ajustes, ...patch }; store.emit('ajustes'); return track(impl.saveAjustes(patch)); };
export const loadOlder = () => impl.loadOlder?.();
export const getFirebase = () => impl.fb;
export const get = (col, id) => store.data[col].find((x) => x.id === id);

function track(p) {
  if (!p?.then) return p;
  store.pending++; store.emit('_sync');
  return p.catch((e) => { console.error(e); import('./ui.js').then((u) => u.toast('No se pudo guardar: ' + (e.code || e.message))); })
    .finally(() => { store.pending--; store.emit('_sync'); });
}

function windowStart() {
  const cortes = store.ajustes.cuentas.map((c) => c.corte || 0).filter(Boolean);
  const base = addMonths(startOfMonth(), -13);
  return cortes.length ? Math.min(base, ...cortes) : base;
}

// ================= Modo demo (localStorage) =================
function localImpl() {
  const K = (c) => 'mipanel:' + c;
  const bc = 'BroadcastChannel' in self ? new BroadcastChannel('mipanel') : null;
  const read = (c) => { try { return JSON.parse(localStorage.getItem(K(c))) || []; } catch { return []; } };
  const write = (c) => { localStorage.setItem(K(c), JSON.stringify(store.data[c])); bc?.postMessage(c); store.emit(c); };
  const apply = (obj, patch) => { for (const [k, v] of Object.entries(patch)) { if (v === DEL) delete obj[k]; else obj[k] = v; } return obj; };
  bc && (bc.onmessage = (e) => { if (e.data === 'ajustes') loadAj(); else store.data[e.data] = read(e.data); store.emit(e.data); });
  const loadAj = () => { try { store.ajustes = { ...structuredClone(DEFAULT_AJUSTES), ...JSON.parse(localStorage.getItem(K('ajustes')) || '{}') }; } catch {} };
  return {
    async start() {
      store.mode = 'local'; store.user = { displayName: 'Modo demo' }; store.uid = 'demo';
      loadAj();
      COLS.forEach((c) => (store.data[c] = read(c)));
      // Datos de ejemplo SOLO si se abre con ?demo=1 (para probar). Nunca se muestran datos inventados por defecto.
      if (isDemo() && !localStorage.getItem(K('seeded'))) { (await import('./demo.js')).seed(store, write); localStorage.setItem(K('seeded'), '1'); }
      store.ready = true; store.emit('*');
      return true;
    },
    set(c, id, obj, merge) {
      const arr = store.data[c]; const i = arr.findIndex((x) => x.id === id);
      const clean = Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== DEL));
      if (i >= 0) arr[i] = merge ? apply(arr[i], obj) : { id, ...clean }; else arr.push({ id, ...clean });
      write(c);
    },
    update(c, id, patch) { const o = store.data[c].find((x) => x.id === id); if (o) { apply(o, patch); write(c); } },
    remove(c, id) { store.data[c] = store.data[c].filter((x) => x.id !== id); write(c); },
    batchSet(c, items) { const map = new Map(store.data[c].map((x) => [x.id, x])); items.forEach((it) => map.set(it.id, it)); store.data[c] = [...map.values()]; write(c); },
    batchUpdate(c, items) { const map = new Map(store.data[c].map((x) => [x.id, x])); items.forEach(({ id, patch }) => { const o = map.get(id); if (o) apply(o, patch); }); write(c); },
    saveAjustes() { localStorage.setItem(K('ajustes'), JSON.stringify(store.ajustes)); bc?.postMessage('ajustes'); }
  };
}

// ================= Nube (Firebase) =================
async function cloudImpl() {
  const v = self.APP_CONFIG.firebaseVersion || '10.14.1';
  const base = `https://www.gstatic.com/firebasejs/${v}/`;
  const [appM, authM, fsM] = await Promise.all([
    import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')
  ]);
  const app = appM.initializeApp(self.APP_CONFIG.firebase);
  const auth = authM.getAuth(app);
  let db;
  try {
    db = fsM.initializeFirestore(app, { localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }) });
  } catch { db = fsM.getFirestore(app); }
  const fb = { app, auth, db, base, authM, fsM };
  const { doc, collection, onSnapshot, setDoc, updateDoc, deleteDoc, deleteField, writeBatch, query, where, getDocs, orderBy } = fsM;
  let unsubs = [];
  const colRef = (c) => collection(db, 'users', store.uid, c);
  const conv = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === DEL ? deleteField() : v]));
  const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== DEL));

  function listenMovs() {
    const ws = windowStart();
    store._movWindow = ws;
    return onSnapshot(query(colRef('movimientos'), where('fecha', '>=', ws)), (snap) => {
      const older = store.data.movimientos.filter((m) => m.fecha < ws);
      store.data.movimientos = older.concat(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      store.emit('movimientos');
    }, (e) => console.error('movimientos', e));
  }
  let movUnsub;

  return {
    fb,
    start() {
      return new Promise((resolve) => {
        authM.getRedirectResult(auth).catch(() => {});
        authM.onAuthStateChanged(auth, (user) => {
          unsubs.forEach((u) => u()); unsubs = []; movUnsub?.();
          store.user = user; store.uid = user?.uid || null; store.mode = 'cloud';
          if (!user) { store.ready = true; store.emit('*'); return resolve(false); }
          let first = true;
          unsubs.push(onSnapshot(doc(db, 'users', user.uid, 'config', 'ajustes'), (s) => {
            const prevWs = store._movWindow;
            store.ajustes = { ...structuredClone(DEFAULT_AJUSTES), ...(s.data() || {}) };
            store.emit('ajustes');
            if (first) { first = false; movUnsub = listenMovs(); store.ready = true; store.emit('*'); resolve(true); }
            else if (windowStart() < prevWs) { movUnsub?.(); movUnsub = listenMovs(); }
          }, (e) => { console.error(e); resolve(true); }));
          for (const c of COLS.filter((c) => c !== 'movimientos')) {
            unsubs.push(onSnapshot(colRef(c), { includeMetadataChanges: false }, (snap) => {
              store.data[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
              store.emit(c);
            }, (e) => console.error(c, e)));
          }
          unsubs.push(() => movUnsub?.());
        });
      });
    },
    async signIn() {
      const p = new authM.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      try { await authM.signInWithPopup(auth, p); }
      catch (e) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) return authM.signInWithRedirect(auth, p);
        throw e;
      }
    },
    signOut: () => authM.signOut(auth),
    set: (c, id, obj, merge) => setDoc(doc(colRef(c), id), merge ? conv(obj) : strip(obj), { merge }),
    update: (c, id, patch) => updateDoc(doc(colRef(c), id), conv(patch)),
    remove: (c, id) => deleteDoc(doc(colRef(c), id)),
    async batchSet(c, items) {
      for (let i = 0; i < items.length; i += 400) {
        const b = writeBatch(db);
        items.slice(i, i + 400).forEach(({ id, ...d }) => b.set(doc(colRef(c), id), d));
        await b.commit();
      }
    },
    async batchUpdate(c, items) {
      for (let i = 0; i < items.length; i += 400) {
        const b = writeBatch(db);
        items.slice(i, i + 400).forEach(({ id, patch }) => b.update(doc(colRef(c), id), conv(patch)));
        await b.commit();
      }
    },
    saveAjustes: (patch) => setDoc(doc(db, 'users', store.uid, 'config', 'ajustes'), patch, { merge: true }),
    async loadOlder() {
      const ws = store._movWindow;
      const snap = await getDocs(query(colRef('movimientos'), where('fecha', '<', ws), orderBy('fecha', 'desc')));
      const have = new Set(store.data.movimientos.map((m) => m.id));
      store.data.movimientos.push(...snap.docs.filter((d) => !have.has(d.id)).map((d) => ({ id: d.id, ...d.data() })));
      store.olderLoaded = true; store.emit('movimientos');
      return snap.size;
    }
  };
}
