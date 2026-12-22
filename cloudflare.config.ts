import { defineConfig, exports } from 'cf/config';

// One Worker serves the page and runs the match rooms.
export default defineConfig({
  worker: {
    name: 'hexcuse-me', compatibilityDate: '2026-12-01', entrypoint: './server/index.ts',
    exports: { MatchRoom: exports.durableObject({ storage: 'sqlite' }) },   // rooms save nothing, but the free plan asks for this kind
  },
});
