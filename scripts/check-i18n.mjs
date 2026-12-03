#!/usr/bin/env node
/**
 * Enforces the i18n rule: every namespace exists in en, ta AND ml with the
 * exact same keys, no empty values, matching {{placeholders}}, and is
 * registered in src/i18n/index.ts. Exits 1 on any problem.
 *
 * Usage: npm run check:i18n
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n');
const LANGS = ['en', 'ta', 'ml'];
const errors = [];

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

const placeholders = (s) => [...String(s).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(',');

const namespaces = new Set();
for (const lang of LANGS) {
  const dir = join(root, lang);
  if (!existsSync(dir)) {
    errors.push(`missing folder src/i18n/${lang}`);
    continue;
  }
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) namespaces.add(f.replace(/\.json$/, ''));
}

const registry = readFileSync(join(root, 'index.ts'), 'utf8');

for (const ns of [...namespaces].sort()) {
  const dicts = {};
  for (const lang of LANGS) {
    const file = join(root, lang, `${ns}.json`);
    if (!existsSync(file)) {
      errors.push(`[${ns}] missing ${lang}/${ns}.json`);
      continue;
    }
    try {
      dicts[lang] = flatten(JSON.parse(readFileSync(file, 'utf8')));
    } catch (e) {
      errors.push(`[${ns}] ${lang}/${ns}.json is not valid JSON: ${e.message}`);
    }
    if (!registry.includes(`'./${lang}/${ns}.json'`)) {
      errors.push(`[${ns}] ${lang}/${ns}.json is not registered in src/i18n/index.ts`);
    }
  }
  const en = dicts.en;
  if (!en) continue;
  for (const lang of LANGS) {
    const d = dicts[lang];
    if (!d) continue;
    for (const key of Object.keys(en)) {
      if (!(key in d)) errors.push(`[${ns}] ${lang} is missing key "${key}"`);
      else if (typeof d[key] !== 'string' || !d[key].trim()) errors.push(`[${ns}] ${lang} has empty value for "${key}"`);
      else if (placeholders(d[key]) !== placeholders(en[key]))
        errors.push(`[${ns}] ${lang} "${key}" placeholders differ from en`);
    }
    for (const key of Object.keys(d)) {
      if (!(key in en)) errors.push(`[${ns}] ${lang} has extra key "${key}" not in en`);
    }
  }
}

if (errors.length) {
  console.error(`i18n check FAILED (${errors.length} problem${errors.length > 1 ? 's' : ''}):`);
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`i18n check passed: ${namespaces.size} namespace(s) × ${LANGS.length} languages, keys in sync.`);
