/**
 * The shop config schema lives with the Edge Functions (supabase/functions/_shared) so the
 * admin-settings function validates owner edits with exactly the same rules the app uses.
 * Same server-only rule: browser code must use `import type` (keeps zod out of the bundle).
 */
export * from '../../../../supabase/functions/_shared/shop-config.schema';
