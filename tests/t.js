// A very small test harness that runs the same tests in Node (run.mjs, on GitHub on each upload)
// and in a browser (tests/index.html).
const tests = [];
export const inBrowser = typeof window !== 'undefined' && typeof indexedDB !== 'undefined';
export const test = (name, fn, { browser = false } = {}) => tests.push({ name, fn, browser });
// Objects are compared with their keys in sorted order: { a, b } equals { b, a }.
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const show = v => JSON.stringify(sortKeys(v));
export function eq(got, want, what = '') {
  if (show(got) !== show(want)) throw new Error(`${what ? what + ': ' : ''}got ${show(got)}, want ${show(want)}`);
}
export function ok(cond, what = 'expected true') { if (!cond) throw new Error(what); }
/** Run every test: [{ name, pass, skipped, error }]. Browser-only tests are skipped elsewhere. */
export async function run() {
  const out = [];
  for (const t of tests) {
    if (t.browser && !inBrowser) { out.push({ name: t.name, pass: true, skipped: true }); continue; }
    // A test that never finishes fails after 20 s instead of stopping the whole run.
    try { await Promise.race([t.fn(), new Promise((_, no) => setTimeout(() => no(new Error('timed out after 20 s')), 20000))]); out.push({ name: t.name, pass: true }); }
    catch (e) { out.push({ name: t.name, pass: false, error: String(e?.stack || e) }); }
  }
  return out;
}
/** A data file of the site, as JSON (path relative to the tests folder), in Node or a browser. */
export async function load(path) {
  const url = new URL(path, import.meta.url);
  if (typeof window !== 'undefined' && typeof fetch === 'function' && url.protocol !== 'file:') return (await fetch(url)).json();
  const { readFileSync } = await import('node:fs');
  return JSON.parse(readFileSync(url, 'utf8'));
}
