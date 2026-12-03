// Node-side tests (database RLS + Edge Function handlers). Angular component/service
// specs run separately via `ng test`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['supabase/tests/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
