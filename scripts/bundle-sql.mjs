#!/usr/bin/env node
/**
 * Concatenates all migrations (in order) + seed.sql into supabase/dist/apply-all.sql,
 * for pasting into the Supabase Dashboard SQL editor when the CLI is not used.
 * Usage: npm run db:bundle
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase');
const migrations = readdirSync(join(root, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
const parts = migrations.map((f) => `-- >>> migrations/${f}\n${readFileSync(join(root, 'migrations', f), 'utf8')}`);
parts.push(`-- >>> seed.sql\n${readFileSync(join(root, 'seed.sql'), 'utf8')}`);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'apply-all.sql'), `begin;\n\n${parts.join('\n\n')}\n\ncommit;\n`);
console.log(`supabase/dist/apply-all.sql written (${migrations.length} migrations + seed).`);
