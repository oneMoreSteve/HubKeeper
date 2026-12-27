#!/usr/bin/env node
/**
 * Génère server/src/i18n/frNames.ts : nom anglais du jeu → nom français officiel,
 * à partir des liens interlangues du wiki officiel (satisfactory.wiki.gg, titres de pages
 * uniquement). Le serveur dédié ne livre que les noms anglais ; le portail les traduit avec
 * cette table et garde le nom d'origine quand une traduction manque.
 *
 *   node scripts/build-fr-names.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EN = 'https://satisfactory.wiki.gg/api.php';
const FR = 'https://satisfactory.wiki.gg/fr/api.php';
const UA = { 'User-Agent': 'satisfactory-admin-i18n/1.0 (outil auto-hébergé)' };

async function api(base, params) {
  const url = `${base}?${new URLSearchParams({ format: 'json', ...params })}`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function* paged(base, params) {
  let cont = {};
  for (;;) {
    const d = await api(base, { ...params, ...cont });
    yield d;
    if (!d.continue) return;
    cont = d.continue;
  }
}

const map = new Map();
const add = (en, fr, source) => {
  if (!en || !fr || en.includes('/') || fr.includes('/')) return;
  if (!map.has(en)) map.set(en, { fr, source });
};

// 1. Pages anglaises par catégorie → lien français
for (const cat of ['Items', 'Buildings', 'Fluids', 'Equipment', 'Vehicles', 'Ores', 'Resources']) {
  for await (const d of paged(EN, { action: 'query', generator: 'categorymembers', gcmtitle: `Category:${cat}`, gcmlimit: '200', gcmtype: 'page', prop: 'langlinks', lllang: 'fr', lllimit: '500' })) {
    for (const p of Object.values(d.query?.pages ?? {})) for (const l of p.langlinks ?? []) add(p.title, l['*'], `en:${cat}`);
  }
}
// 2. Toutes les pages du wiki français → lien anglais (complète les liens absents côté anglais)
for await (const d of paged(FR, { action: 'query', generator: 'allpages', gapnamespace: '0', gaplimit: '200', gapfilterredir: 'nonredirects', prop: 'langlinks', lllang: 'en', lllimit: '500' })) {
  for (const p of Object.values(d.query?.pages ?? {})) for (const l of p.langlinks ?? []) add(l['*'], p.title, 'fr:allpages');
}

const out = Object.fromEntries([...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([en, v]) => [en, v.fr]));
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'src', 'i18n', 'frNames.ts');
writeFileSync(
  target,
  `// Fichier généré par scripts/build-fr-names.mjs le ${new Date().toISOString().slice(0, 10)} — ne pas modifier à la main.\n` +
    `// Source : titres de pages du wiki officiel Satisfactory (satisfactory.wiki.gg), liens interlangues en ↔ fr.\n` +
    `export const FR_NAMES: Record<string, string> = ${JSON.stringify(out, null, 1)};\n`,
);
console.log(`${Object.keys(out).length} noms → ${target}`);
