// Genera firebase/firestore.rules dal template inserendo la SPACE_KEY.
// Uso: node firebase/make-rules.mjs <SPACE_KEY>
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const key = process.argv[2];
if (!key || !/^[A-Za-z0-9_-]{16,}$/.test(key)) {
  console.error('Chiave mancante o non valida: servono almeno 16 caratteri tra A-Z a-z 0-9 _ -');
  process.exit(1);
}
const dir = dirname(fileURLToPath(import.meta.url));
const rules = readFileSync(join(dir, 'firestore.rules.template'), 'utf8').replaceAll('__SPACE_KEY__', key);
writeFileSync(join(dir, 'firestore.rules'), rules);
console.log('Scritto firebase/firestore.rules: incollalo in Firestore → Regole e pubblica.');
