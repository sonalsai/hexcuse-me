import { defineConfig, exports } from 'cf/config';

// One Worker serves the page and runs the match rooms.
export default defineConfig({
  worker: {
    name: 'hexcuse-me', compatibilityDate: '2026-12-01', entrypoint: './server/index.ts',
    exports: { MatchRoom: exports.durableObject({ storage: 'sqlite' }), Matchmaker: exports.durableObject({ storage: 'sqlite' }), DayScores: exports.durableObject({ storage: 'sqlite' }) },   // the free plan asks for this kind. The matchmaker saves one room code, a daily room the last day played, and each day its scores
  },
});
