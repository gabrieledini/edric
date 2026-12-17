// Configurazione web di Firebase (Impostazioni progetto → Le tue app → Web).
// Non è un segreto: la protezione dei dati è la chiave nell'URL e nelle regole Firestore.
// measurementId è presente perché il progetto ha Analytics attivo, ma la pagina non lo usa.
export const firebaseConfig = {
  apiKey: 'AIzaSyBl2tavSX_wZYe60WeUWkQx6ISl8dDjrRY',
  authDomain: 'edric-316f4.firebaseapp.com',
  projectId: 'edric-316f4',
  storageBucket: 'edric-316f4.firebasestorage.app',
  messagingSenderId: '752997787335',
  appId: '1:752997787335:web:58dd0fe220d70059ac00e2',
  measurementId: 'G-KGFV31VFE6',
};

// Server OSRM per agganciare le tracce alle strade. Per usare un server proprio basta cambiare questo indirizzo.
// Al server vanno solo coordinate, orari dei punti e raggi di ricerca: nessun dato identificativo.
export const osrmUrl = 'https://router.project-osrm.org';
