import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const installer = resolve(import.meta.dirname, '../scripts/install.mjs');
const skill = join('.agents', 'skills', 'software-engineering');

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'se-harness-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, '现有 project');
  mkdirSync(project);
  writeFileSync(join(project, 'AGENTS.md'), '原有规则\r\n');
  function run(...args) {
    const result = spawnSync(process.execPath, [installer, ...args], {
      cwd: root, encoding: 'utf8', windowsHide: true,
    });
    assert.ifError(result.error);
    return result;
  }
  return { root, project, run };
}

test('预览不写，接入只复制技能，再次接入不会覆盖', t => {
  const { project, run } = fixture(t);
  const preview = run(project);
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /--apply/);
  assert.deepEqual(readdirSync(project), ['AGENTS.md']);

  const installed = run(project, '--apply');
  assert.equal(installed.status, 0, installed.stderr);
  const output = join(project, skill);
  assert.deepEqual(readdirSync(output).sort(), ['SKILL.md', 'agents', 'assets', 'references']);
  assert.equal(readFileSync(join(project, 'AGENTS.md'), 'utf8'), '原有规则\r\n');
  assert.deepEqual(readdirSync(join(project, '.agents', 'skills')), ['software-engineering']);
  assert.equal(existsSync(join(output, 'assets', 'spec-kit-LICENSE.txt')), true);

  const same = run('--apply', project);
  assert.equal(same.status, 0, same.stderr);
  assert.match(same.stdout, /无需写入/);
  const userFile = join(output, 'SKILL.md');
  writeFileSync(userFile, '本地修改');
  assert.equal(run(project, '--apply').status, 1);
  assert.equal(readFileSync(userFile, 'utf8'), '本地修改');
});

test('拒绝不存在的目录、多余参数和非目录目标', t => {
  const { project, run } = fixture(t);
  for (const args of [[], ['missing'], ['--unknown'], [project, 'extra'], [' ']]) {
    assert.equal(run('--apply', ...args).status, 1);
  }
  writeFileSync(join(project, '.agents'), '原样');
  assert.equal(run(project, '--apply').status, 1);
  assert.equal(readFileSync(join(project, '.agents'), 'utf8'), '原样');
});

test('目标的中间目录是链接时停止，链接外的文件保持不变', t => {
  const { root, project, run } = fixture(t);
  const other = join(root, 'other');
  mkdirSync(other);
  mkdirSync(join(project, '.agents'));
  symlinkSync(other, join(project, '.agents', 'skills'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(run(project, '--apply').status, 1);
  assert.deepEqual(readdirSync(other), []);
});
