// Run the tests in Node: node tests/run.mjs   (exits with 1 if any fail)
// The site's modules expect a browser; a small in-memory localStorage (and window) is enough for them here.
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.has(k) ? mem.get(k) : null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), clear: () => mem.clear() };
globalThis.window ??= globalThis;

const { run } = await import('./all.js');
const results = await run();
for (const r of results) console.log(`${r.skipped ? 'skip' : r.pass ? 'pass' : 'FAIL'}  ${r.name}${r.error ? '\n      ' + r.error.split('\n').slice(0, 3).join('\n      ') : ''}`);
const failed = results.filter(r => !r.pass).length;
console.log(`\n${results.length - failed} of ${results.length} passed${failed ? `, ${failed} failed` : ''}`);
if (process.env.GITHUB_ACTIONS) for (const r of results.filter(r => !r.pass)) console.log(`::error::${r.name}: ${(r.error || '').split('\n')[0]}`);
process.exit(failed ? 1 : 0);
