# Setup del prototipo Edric

Guida passo-passo per chi gestisce il prototipo. Le sezioni seguono l'ordine in cui servono.

## 1. Progetto Firebase

1. Vai su <https://console.firebase.google.com> → **Aggiungi progetto** (es. `edric-proto`). Google Analytics: **disattivato**.
2. **Build → Firestore Database → Crea database**: modalità **produzione**, località **`eur3 (europe-west)`**.
3. **Build → Authentication → Inizia → Metodo di accesso → Anonimo → Abilita**.
4. **Impostazioni progetto → Le tue app → Android**: package `it.tdnet.edric.tracker`, nessun SHA richiesto. Scarica **`google-services.json`** e conservalo (non va nel repository).
5. **Impostazioni progetto → Le tue app → Web** (`</>`), nome `edric-mappa`, senza Hosting. Copia l'oggetto `firebaseConfig` mostrato: serve nella sezione 4.

## 2. Chiave di accesso (`SPACE_KEY`)

Genera una chiave casuale e conservala come una password:

```bash
node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))"
```

La chiave è parte del percorso dei dati (`spaces/{SPACE_KEY}/...`), è inserita nell'APK e nel link della mappa (`...?k=SPACE_KEY`). Chi la possiede può leggere i dati: condividerla solo con i partecipanti.

## 3. Repository GitHub

1. Crea un repository **privato** su GitHub (es. `edric-tracker`), senza README.
2. Collega e pubblica:

```bash
git remote add origin https://github.com/<utente>/edric-tracker.git
git push -u origin main
```
