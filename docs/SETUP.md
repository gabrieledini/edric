# Setup del prototipo Edric

Guida passo-passo per chi gestisce il prototipo. Le sezioni seguono l'ordine in cui servono.

## 1. Progetto Firebase

1. Vai su <https://console.firebase.google.com> → **Aggiungi progetto** (es. `edric-proto`). Google Analytics: **disattivato**.
2. **Build → Firestore Database → Crea database**: modalità **produzione**, località dal menu a tendina: **`europe-west8 (Milano)`** o altra regione europea (non modificabile dopo); edizione **Standard**, ID `(default)`.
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

## 4. Pagina web (Netlify)

1. In `web/js/config.js` sostituisci i valori `__FILL__` con quelli dell'oggetto `firebaseConfig` (sezione 1, punto 5) e fai commit. La config web di Firebase non è un segreto: la protezione dei dati è la chiave.
2. Su <https://app.netlify.com> → **Add new site → Import an existing project** → GitHub → scegli il repository. Netlify legge `netlify.toml` (`publish = "web"`), nessun comando di build.
3. In **Site configuration → Build & deploy → Branches** puoi limitare il deploy al ramo `main`.
4. Link da condividere con i partecipanti: `https://<sito>.netlify.app/?k=<SPACE_KEY>`.
5. Senza dati reali puoi provare la pagina con `https://<sito>.netlify.app/?demo=1` (dati finti, nessun accesso a Firebase).

Prova in locale: `npx http-server web -p 8080 -c-1` e apri `http://localhost:8080/?demo=1`.

## 5. Regole di sicurezza Firestore

1. Genera le regole con la tua chiave (il file generato è ignorato da git):

```bash
node firebase/make-rules.mjs <SPACE_KEY>
```

2. Console Firebase → **Firestore Database → Regole**: sostituisci tutto con il contenuto di `firebase/firestore.rules` → **Pubblica**.
3. Verifica nel **Rules Playground** (stessa pagina), con *Authenticated* attivo:
   - `get` su `spaces/<SPACE_KEY>/devices/x` → **consentito**;
   - `get` su `spaces/altrachiave/devices/x` → **negato**;
   - `create` su `spaces/<SPACE_KEY>/devices/x` con dati `{"uid": "un-altro-uid"}` → **negato**;
   - `delete` su qualsiasi documento → **negato**.
4. Se cambi chiave: rigenera e ripubblica le regole, aggiorna il secret `SPACE_KEY` su GitHub, ricompila l'APK e invia il nuovo link della mappa.

## 6. Secret di GitHub per la build dell'app

Repository GitHub → **Settings → Secrets and variables → Actions → New repository secret**:

| Nome | Valore |
|------|--------|
| `GOOGLE_SERVICES_JSON_B64` | il file `google-services.json` codificato in base64 (vedi sotto) |
| `SPACE_KEY` | la chiave della sezione 2 |

Per ottenere il base64 su Windows (PowerShell), copiandolo negli appunti:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\percorso\google-services.json")) | Set-Clipboard
```

Ogni push lancia il workflow **CI** (scheda *Actions*): test della pagina web, test e build dell'app. L'APK di debug si scarica dall'artefatto **app-debug** della run.

## 7. Chiave di firma dell'APK (una volta sola)

La firma permette di installare gli aggiornamenti sopra la versione precedente senza perdere i dati. Con Java già installato:

```powershell
keytool -genkeypair -v -keystore edric-release.jks -keyalg RSA -keysize 2048 -validity 3650 -alias edric
```

Conserva `edric-release.jks` e le password **fuori dal repository** (es. password manager). Poi aggiungi i secret GitHub:

| Nome | Valore |
|------|--------|
| `KEYSTORE_B64` | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("edric-release.jks")) \| Set-Clipboard` |
| `KEYSTORE_PASSWORD` | password del keystore |
| `KEY_ALIAS` | `edric` |
| `KEY_PASSWORD` | password della chiave (uguale a quella del keystore se non ne hai data un'altra) |

## 8. Rilascio ai colleghi

```bash
git tag v0.1.0
git push origin v0.1.0
```

Il workflow **CI** compila l'APK firmato e crea la Release `v0.1.0` con il file `edric-tracker-v0.1.0.apk`. Manda ai colleghi il link della Release e `docs/COLLEGHI.md`. Per un aggiornamento usa un nuovo tag (`v0.1.1`): si installa sopra la versione precedente e il `deviceId` resta lo stesso.

## 9. Fine del test e cancellazione dei dati

1. Esporta il report CSV dalla mappa per ogni settimana di test e conserva le schede giornaliere dei colleghi.
2. Console Firebase → **Firestore Database → Dati** → documento `spaces` → `<SPACE_KEY>` → menu ⋮ → **Elimina documento** con l'opzione **elimina tutte le sottoraccolte**. Ripeti finché in `spaces` non resta nulla.
3. Chiedi ai colleghi di disinstallare l'app.
4. Se il progetto Firebase non serve più: Impostazioni progetto → **Elimina progetto**. Ferma o elimina anche il sito Netlify.
