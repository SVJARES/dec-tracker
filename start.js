// Arranque de DEC Tracker.
// En servidores gratis el disco se borra al reiniciar: si no hay base, se recupera la última copia guardada en GitHub
// y recién después se abre la app. Si GitHub no responde, no arranca (así nunca se pisa la copia buena con una base vacía).
const path = require('node:path');
const backup = require('./lib/backup');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

(async () => {
  for (let i = 1; i <= 5; i++) {
    try {
      console.log('Copias de datos:', await backup.restore(path.join(DATA_DIR, 'tracker.db')));
      break;
    } catch (e) {
      console.error(`No se pudo recuperar la copia de datos (intento ${i} de 5): ${e.message}`);
      if (i === 5) { console.error('No arranco para no pisar los datos guardados. Revisá BACKUP_REPO y BACKUP_TOKEN.'); process.exit(1); }
      await new Promise((r) => setTimeout(r, 5000 * i));
    }
  }
  require('./server');
})();
