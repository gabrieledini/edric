# Edric Tracker — guida per i colleghi che partecipano al test

Grazie per partecipare. Per una settimana (lunedì–venerdì) registriamo i tuoi viaggi di lavoro in auto, per capire se uno smartphone riesce a tracciare un veicolo in modo affidabile.

## Cosa viene registrato

- **Solo quando avvii tu un viaggio** con il pulsante "Avvia viaggio", e **solo lunedì–venerdì tra le 07:00 e le 20:00**. Alle 20:00 la registrazione si ferma da sola.
- Una posizione al minuto (latitudine, longitudine, precisione, velocità, direzione, altitudine), più ogni 15 minuti lo stato del telefono (batteria, permessi).
- I percorsi sono **visibili a tutti i partecipanti** al test sulla mappa del prototipo.
- I dati servono solo alla verifica tecnica e vengono **cancellati a fine test**.

Prima di iniziare devi aver firmato il modulo di consenso.

## 1. Installazione

1. Apri dal telefono il link della **Release** che ti abbiamo mandato e scarica il file `edric-tracker-vX.Y.Z.apk`.
2. Aprilo: Android chiederà di consentire l'installazione da questa fonte (browser o app file). Consenti e installa.
3. Se avevi installato una versione di prova (debug), **disinstallala prima**: la firma è diversa e Android non installa sopra.

## 2. Primo avvio

1. Apri **Edric Tracker** con la rete attiva (serve al primo collegamento).
2. Scrivi il **nome visualizzato**, ad esempio "Auto Gabriele".
3. Premi uno dopo l'altro i pulsanti della lista **Impostazioni necessarie** finché tutti mostrano ✓:
   - **Posizione precisa** → "Mentre usi l'app" e "Posizione precisa" attiva.
   - **Posizione «Consenti sempre»** → nella pagina che si apre scegli **Consenti sempre**.
   - **Notifiche** → Consenti.
   - **Ottimizzazione batteria** → Consenti / Nessuna restrizione.
4. Completa le impostazioni per la tua marca (sezione 4).

## 3. Uso quotidiano

- Alla partenza: apri l'app e premi **Avvia viaggio**. Compare una notifica fissa "In registrazione".
- All'arrivo: premi **Ferma viaggio** (anche dalla notifica).
- Non chiudere l'app scorrendola via dalle app recenti: su molti telefoni questo ferma la registrazione.
- Se dimentichi di fermare, alle 20:00 si ferma da sola.

## 4. Impostazioni batteria per marca

I produttori chiudono le app in background per risparmiare batteria. Senza queste impostazioni la traccia avrà dei buchi.

| Marca | Impostazioni |
|-------|--------------|
| **Samsung** | Impostazioni → Batteria → Limiti utilizzo in background → togli Edric da "App in sospensione" e aggiungila ad **"App mai in sospensione"**. Impostazioni → App → Edric Tracker → Batteria → **Senza restrizioni**. |
| **Xiaomi / Redmi / POCO** (MIUI, HyperOS) | Impostazioni → App → Gestisci app → Edric Tracker → **Avvio automatico** attivo; **Risparmio batteria → Nessuna restrizione**. Nelle app recenti tieni premuta la scheda di Edric e tocca il **lucchetto**. |
| **Huawei / Honor** | Impostazioni → Batteria → Avvio app → Edric Tracker → disattiva "Gestisci automaticamente" e attiva **Avvio automatico, Avvio secondario, Esecuzione in background**. |
| **Oppo / Realme / OnePlus** | Impostazioni → App → Edric Tracker → Utilizzo batteria → **Consenti attività in background** e **Consenti avvio automatico**. |
| **Google Pixel / Motorola / Android One** | Impostazioni → App → Edric Tracker → Utilizzo batteria app → **Senza restrizioni**. |

Guida aggiornata per il tuo modello: <https://dontkillmyapp.com>.

## 5. Scheda giornaliera

Ogni giorno annota (va bene anche un messaggio):

- marca e modello del telefono (solo il primo giorno);
- **batteria % all'inizio e alla fine** di ogni viaggio;
- se il telefono era in carica in auto;
- anomalie: notifica sparita, app chiusa, "Ferma" non premuto, zone senza rete.
