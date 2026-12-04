/*
 * PLANTILLA: copia este archivo como  js/config.js  y llénalo con tus datos.
 * (Las actualizaciones de la app ya no traen config.js, para no borrar tu configuración.)
 *
 * CONFIGURACIÓN — es el único archivo que debes editar.
 * Copia aquí los datos de tu proyecto de Firebase (Consola > Configuración del proyecto > Tus apps > Web).
 * Mientras "apiKey" esté vacío, la app funciona en MODO DEMO (guarda solo en este navegador).
 */
self.APP_CONFIG = {
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    messagingSenderId: "",
    appId: ""
  },
  // Consola de Firebase > Configuración del proyecto > Cloud Messaging > Certificados push web > "Par de claves"
  vapidKey: "",
  // Versión del SDK de Firebase que se carga desde el CDN de Google
  firebaseVersion: "10.14.1"
};
