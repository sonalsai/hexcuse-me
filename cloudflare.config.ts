import { defineConfig } from 'cf/config';

// Only the page for now. The match rooms (a Durable Object) join here in part 2.
export default defineConfig({
  worker: { name: 'hexcuse-me', compatibilityDate: '2026-12-01' },
});
