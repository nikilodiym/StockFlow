import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../src/features/dashboard/hooks/useDashboardActivity.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export default function', 'function');
function mount(request, warehouse = '') {
  let cleanup, refresh, data = {}, error;
  const listeners = new Map();
  const factory = new Function('useEffect', 'useState', 'request', 'document', 'window', 'setInterval', 'clearInterval',
    source + '\nreturn useDashboardActivity;');
  const events = { addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) };
  const hook = factory(effect => { cleanup = effect(); }, () => ['', value => { error = value; }], request,
    { ...events, visibilityState: 'visible' }, events, fn => { refresh = fn; return 1; }, () => {});
  hook({ preview: false, user: { id: 1 }, warehouse, setData: update => { data = update(data); } });
  return { cleanup, refresh: () => refresh(), data: () => data, error: () => error, listeners };
}
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

test('dashboard statistics refresh independently and show new server counts', async () => {
  let count = 0;
  const session = mount(async () => ({ activity: { scans_today: ++count, workers: [{ id: 7, scans_today: count }] } }));
  await flush();
  assert.equal(session.data().dashboard.activity.scans_today, 1);
  await session.refresh();
  assert.equal(session.data().dashboard.activity.workers[0].scans_today, 2);
  session.cleanup();
});
test('refresh keeps the selected warehouse and requests fresh data', async () => {
  const calls = [];
  const session = mount(async (...args) => { calls.push(args); return { activity: {} }; }, '2');
  await flush();
  assert.equal(calls[0][0], '/dashboard/?warehouse=2');
  assert.equal(calls[0][1].cache, 'no-store');
  session.cleanup();
});
test('a failed refresh retains previous statistics and announces the failure', async () => {
  let fail = false;
  const session = mount(async () => { if (fail) throw Error('offline'); return { activity: { scans_today: 4 } }; });
  await flush();
  fail = true;
  await session.refresh();
  assert.equal(session.data().dashboard.activity.scans_today, 4);
  assert.match(session.error(), /тимчасово не оновлюється/);
  fail = false;
  await session.refresh();
  assert.equal(session.error(), '');
  session.cleanup();
});
test('an old warehouse response cannot replace new statistics after cleanup', async () => {
  let resolve;
  const session = mount(() => new Promise(done => { resolve = done; }));
  session.cleanup();
  resolve({ activity: { scans_today: 99 } });
  await flush();
  assert.equal(session.data().dashboard, null);
});
