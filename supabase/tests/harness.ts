/**
 * Test harness: a real Postgres (PGlite, in-process — no Docker) bootstrapped to
 * mimic Supabase (anon/authenticated/service_role roles, auth.users, auth.uid(),
 * default privileges), then loaded with OUR migrations + seed exactly as shipped.
 */
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SUPABASE_DIR = join(__dirname, '..');

const SUPABASE_BOOTSTRAP = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create schema auth;
  create schema extensions;
  create table auth.users (
    id uuid primary key,
    email text,
    phone text,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;
  -- Minimal Supabase Storage: the bucket table and objects (RLS on, as on the hosted project).
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
    name text not null, owner uuid, created_at timestamptz default now(), unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
  grant usage on schema public, auth, extensions to anon, authenticated, service_role;
  grant execute on function auth.uid(), auth.role() to anon, authenticated, service_role;
  -- Supabase's defaults: new public tables/functions are granted to the API roles.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function createTestDb(): Promise<TestDb> {
  const pg = new PGlite({ extensions: { pg_trgm } });
  await pg.exec(SUPABASE_BOOTSTRAP);
  const migrations = readdirSync(join(SUPABASE_DIR, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const f of migrations) {
    await pg.exec(readFileSync(join(SUPABASE_DIR, 'migrations', f), 'utf8'));
  }
  await pg.exec(readFileSync(join(SUPABASE_DIR, 'seed.sql'), 'utf8'));
  return new TestDb(pg);
}

export class TestDb {
  constructor(readonly pg: PGlite) {}

  /** Run as the migration owner (bypasses RLS) — used for test setup, like the Edge Functions' service role. */
  async asOwner<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.pg.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);`);
    return (await this.pg.query<T>(sql, params)).rows;
  }

  async asAnon<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.run<T>('anon', '', sql, params);
  }

  async asUser<T = Record<string, unknown>>(userId: string, sql: string, params: unknown[] = []): Promise<T[]> {
    return this.run<T>('authenticated', userId, sql, params);
  }

  async asServiceRole<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.run<T>('service_role', '', sql, params);
  }

  private async run<T>(role: string, sub: string, sql: string, params: unknown[]): Promise<T[]> {
    await this.pg.exec(
      `reset role; select set_config('request.jwt.claim.sub', '${sub}', false), set_config('request.jwt.claim.role', '${role}', false); set role ${role};`,
    );
    try {
      return (await this.pg.query<T>(sql, params)).rows;
    } finally {
      await this.pg.exec('reset role;');
    }
  }

  async createUser(id: string, opts: { email?: string; phone?: string; fullName?: string } = {}): Promise<string> {
    await this.asOwner(`insert into auth.users (id, email, phone, raw_user_meta_data) values ($1, $2, $3, $4)`, [
      id,
      opts.email ?? null,
      opts.phone ?? null,
      JSON.stringify(opts.fullName ? { full_name: opts.fullName } : {}),
    ]);
    return id;
  }
}
