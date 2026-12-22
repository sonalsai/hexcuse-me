// The parts of the browser that can be missing or blocked, such as storage in a private window.
export const read = (key: string) => { try { return localStorage.getItem('hexcuse-' + key); } catch { return null; } };
export const save = (key: string, value: string) => { try { localStorage.setItem('hexcuse-' + key, value); } catch { /* it just won't be remembered */ } };
export const calm = globalThis.matchMedia?.('(prefers-reduced-motion:reduce)');
