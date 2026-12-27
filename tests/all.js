// Every test file. They don't touch saved progress: the log tests use a key of their own.
await import('./store.test.js');
await import('./log.test.js');
await import('./insights.test.js');
await import('./zh.test.js');
await import('./data.test.js');
await import('./feedback.test.js');
export { run } from './t.js';
