import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { readdirSync, readFileSync, statSync } from 'node:fs';

const root = resolve(import.meta.dirname, '..');
const skill = join(root, '.agents', 'skills', 'software-requirements');

function files(directory) {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter(item => item.isFile())
    .map(item => join(item.parentPath, item.name));
}

// These handbooks use only inline Markdown links, including when read offline.
function checkLinks(start, boundary) {
  const seen = new Set();
  const pending = [start];
  while (pending.length) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(file, 'utf8');
    for (const [, href] of source.matchAll(/\]\(([^()\s]+)\)/gu)) {
      if (href.startsWith('https://')) {
        assert.ok(new URL(href).hostname);
        continue;
      }
      const [local] = href.split('#');
      if (!local) continue;
      const target = resolve(dirname(file), decodeURIComponent(local));
      assert.ok(target.startsWith(boundary + sep), `${file} 越界引用 ${href}`);
      assert.ok(statSync(target).isFile(), `${file} 的引用应为文件 ${href}`);
      for (let path = target; path !== boundary; path = dirname(path)) {
        const parent = dirname(path);
        assert.ok(readdirSync(parent).includes(relative(parent, path)), `路径大小写不匹配 ${href}`);
      }
      if (target.endsWith('.md')) pending.push(target);
    }
  }
  return seen;
}

test('技能单独复制后可以从入口访问所有指南和模板', () => {
  const docs = files(skill).filter(path => path.endsWith('.md'));
  const seen = checkLinks(join(skill, 'SKILL.md'), skill);
  assert.deepEqual([...seen].sort(), docs.sort());
});

test('使用说明、维护入口、示例和评测中的本地链接有效', () => {
  const seen = checkLinks(join(root, 'README.md'), root);
  const all = ['AGENTS.md', 'README.md'].map(name => join(root, name));
  for (const dir of ['examples', 'evals']) {
    all.push(...files(join(root, dir)).filter(path => path.endsWith('.md')));
  }
  for (const page of all) {
    if (page === join(root, 'evals', 'results.md')) {
      // A local evaluation may link to published material, never the reverse.
      assert.ok(!seen.has(page), '分发文档不能依赖本地评测记录');
      checkLinks(page, root);
    } else {
      assert.ok(seen.has(page), `未能从 README 找到 ${page}`);
    }
  }
});

function checkCoverage(example) {
  const rows = example.split('\n').filter(line => /^\| [AF]\d+ \|/.test(line))
    .map(line => line.split('|').slice(1,-1).map(field => field.trim()));
  const byId = new Map(rows.map(row => [row[0],row]));
  assert.equal(byId.size,rows.length,'条件或功能编号重复');
  const used = new Set();
  for (const row of rows) {
    const id = row[0];
    assert.ok(row.every(Boolean),id + ' 有空字段');
    if (id.startsWith('F')) {
      assert.equal(row.length,4);
      for (const ref of row[3].split('、')) {
        assert.ok(/^A\d+$/.test(ref) && byId.has(ref),id + ' 缺少对应验收 ' + ref);
        used.add(ref);
      }
    } else {
      assert.equal(row.length,5);
    }
  }
  const acceptance = [...byId.keys()].filter(id => id.startsWith('A'));
  assert.ok(acceptance.length && acceptance.length < rows.length);
  assert.deepEqual([...used].sort(),acceptance.sort(),'存在没有功能依据的验收条件');
}

test('工作坊样例的每项功能都能追到验收，验收也能追到范围', () => {
  const example = readFileSync(join(root,'examples/workshop.md'),'utf8');
  checkCoverage(example);
  assert.throws(() => checkCoverage(example.replace('A1、A2','A1、A8')),/缺少对应验收/);
  assert.throws(() => checkCoverage(example.replace('A1、A2','A1')),/没有功能依据/);
  assert.throws(() => checkCoverage(example.replace('| A2 |','| A1 |')),/编号重复/);
});
