import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { summarize } from '../.agents/skills/software-insight/scripts/outcomes.mjs';

const root = resolve(import.meta.dirname, '..');
const script = join(root, '.agents/skills/software-insight/scripts/outcomes.mjs');
const cli = (cwd, ...args) => spawnSync(process.execPath, [script, ...args],
  {cwd, encoding: 'utf8', windowsHide: true});

test('从其他目录复算工作坊原始记录，文本编号分开、同一观察去重、缺失保留', () => {
  const {status, stdout, stderr} = cli(import.meta.dirname, '../examples/observations.json');
  assert.equal(status, 0, stderr);
  assert.equal(stderr, '');
  assert.deepEqual(JSON.parse(stdout), {
    total: 5, duplicateRows: 1, success: 3, failure: 1, unknown: 1,
    observedRate: 3 / 4, lowerBound: 3 / 5, upperBound: 4 / 5,
  });
});

test('没有样本、全部未知与确实都未完成产生不同结果', () => {
  const rates = rows => {
    const {observedRate, lowerBound, upperBound} = summarize(rows);
    return [observedRate, lowerBound, upperBound];
  };
  assert.deepEqual(rates([]), [null, null, null]);
  assert.deepEqual(rates([{unit:'01', outcome:'unknown'}]), [null, 0, 1]);
  assert.deepEqual(rates([{unit:'01', outcome:'failure'}]), [0, 0, 0]);
  assert.deepEqual(rates([{unit:'01', outcome:'success'}]), [1, 1, 1]);
});

test('拒绝冲突、缺字段、额外字段和非文本编号，不能悄悄修剪或取最后一次', () => {
  const first = {unit:'01', outcome:'success'};
  const second = {...first, outcome:'unknown'};
  for (const rows of [[first, second], [second, first]]) assert.throws(() => summarize(rows), /冲突/);
  for (const unit of ['', ' ', 1, null, ' 01']) {
    assert.throws(() => summarize([{unit, outcome:'success'}]), /unit/);
  }
  for (const row of [null, {}, {unit:'01'}, {unit:'01', outcome:'ok'}, {...first, note:'omit'}]) {
    assert.throws(() => summarize([row]), /第 1 项/);
  }
  assert.throws(() => summarize({}), /一组/);
});

test('命令行失败不回显原文、不输出部分结果或改写输入', t => {
  const dir = mkdtempSync(join(tmpdir(), 'insight-'));
  const path = join(dir, 'sample.json');
  t.after(() => rmSync(dir, {recursive: true, maxRetries: 4}));
  const bad = 'private-sample';
  for (const input of [bad, JSON.stringify([{unit:bad, outcome:'invalid'}]),
    JSON.stringify(['success', 'failure'].map(outcome => ({unit:bad, outcome})))]) {
    writeFileSync(path, input);
    const {status, stdout, stderr} = cli(dir, 'sample.json');
    assert.equal(status, 1);
    assert.equal(stdout, '');
    assert.ok(stderr && !stderr.includes(bad));
    assert.equal(readFileSync(path, 'utf8'), input);
    assert.deepEqual(readdirSync(dir), ['sample.json']);
  }
  assert.equal(cli(dir).status, 1);
  assert.equal(cli(dir, 'a', 'b').status, 1);
});
