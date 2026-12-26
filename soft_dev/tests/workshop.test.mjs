import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { openWorkshop } from '../examples/workshop/booking.mjs';
import { listenAs } from '../examples/workshop/http.mjs';

test('独立连接争最后一个名额，重开数据库核对唯一的报名人', { timeout: 20_000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'se-workshop-'));
  const filename = join(dir, 'demo.sqlite');
  const gate = new Int32Array(new SharedArrayBuffer(4));
  const workers = [];
  t.after(async () => {
    await Promise.all(workers.map(worker => worker.terminate()));
    rmSync(dir, { recursive: true, force: true });
  });
  for (const member of ['A', 'B']) {
    workers.push(new Worker(new URL('./helpers/claim.mjs', import.meta.url), {
      workerData: { filename, member, gate },
    }));
  }
  const ready = await Promise.all(workers.map(worker => once(worker, 'message')));
  assert.deepEqual(ready, [['ready'], ['ready']]);
  const completed = workers.map(worker => once(worker, 'message'));
  Atomics.store(gate, 0, 1);
  Atomics.notify(gate, 0);
  const results = (await Promise.all(completed)).flat();
  assert.deepEqual(results.map(r => r.outcome).sort(), ['created', 'full']);
  const winner = results.find(r => r.outcome === 'created');
  assert.deepEqual(winner.state, { registered: true, remaining: 0 });
  assert.deepEqual(results.find(r => r !== winner).state, { registered: false, remaining: 0 });

  const db = new DatabaseSync(filename, { readOnly: true });
  try {
    const bookings = db.prepare('SELECT seat, member FROM bookings').all();
    assert.deepEqual(bookings.map(row => [row.seat, row.member]), [[1, winner.member]]);
  } finally {
    db.close();
  }
});

test('约束拒绝无效写入后，原名额仍可申请', t => {
  const workshop = openWorkshop();
  t.after(() => workshop.close());
  assert.throws(() => workshop.register(''), /CHECK/);
  assert.deepEqual(workshop.status('A'), { registered: false, remaining: 1 });
  assert.equal(workshop.register('B').outcome, 'created');
});

async function endpoints(t) {
  const workshop = openWorkshop();
  const sites = [];
  t.after(async () => {
    await Promise.all(sites.map(site => site.close()));
    workshop.close();
  });
  for (const member of ['A', 'B']) sites.push(await listenAs(workshop, member));
  return sites.map(site => site.url + '/api/registration');
}

test('HTTP 首次报名、忽略响应体后查询与重放、另一用户冲突', async t => {
  const [a, b] = await endpoints(t);
  const mine = { registered: true, remaining: 0 };
  assert.deepEqual(await (await fetch(a)).json(), { registered: false, remaining: 1 });
  const created = await fetch(a, { method: 'PUT' });
  assert.equal(created.status, 201);
  assert.equal(created.headers.get('location'), '/api/registration');
  await created.body.cancel();
  assert.deepEqual(await (await fetch(a)).json(), mine);

  const replay = await fetch(a, { method: 'PUT' });
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), mine);
  const conflict = await fetch(b, { method: 'PUT' });
  assert.equal(conflict.status, 409);
  assert.match(conflict.headers.get('content-type'), /^application\/problem\+json/);
  assert.deepEqual(await conflict.json(), {
    status: 409, type: 'urn:example:workshop-full', title: '名额已满',
  });
  assert.deepEqual(await (await fetch(b)).json(), { registered: false, remaining: 0 });
  assert.deepEqual(await (await fetch(a)).json(), mine);
});

test('HTTP 未支持的方法、主体覆盖和跨来源写请求不产生报名', async t => {
  const [a] = await endpoints(t);
  const unsupported = await fetch(a, { method: 'POST' });
  assert.equal(unsupported.status, 405);
  assert.equal(unsupported.headers.get('allow'), 'GET, PUT');
  const body = JSON.stringify({ member: 'B' });
  assert.equal((await fetch(a, { method: 'PUT', body })).status, 400);
  assert.equal((await fetch(a, { method: 'PUT', headers: { origin: 'https://example.org' } })).status, 403);
  assert.equal((await fetch(a + '?member=B', { method: 'PUT' })).status, 404);
  assert.deepEqual(await (await fetch(a)).json(), { registered: false, remaining: 1 });
});
