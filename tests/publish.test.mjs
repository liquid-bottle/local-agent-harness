import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { release } from '../scripts/lib/publish.mjs';

const file = 'HARNESS.md';
const selected = [file];
const privateTerm = 'fixture-internal-only';
const email = ['fixture', 'private.tld'].join('@');

function git(cwd, ...args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  return execFileSync('git', args, {cwd, encoding:'utf8', stdio:'pipe',
    env:{...env, GIT_ALLOW_PROTOCOL:'file', GIT_TERMINAL_PROMPT:'0'}}).trim();
}

function fixture(t) {
  const base = fs.realpathSync(tmpdir());
  const dir = fs.mkdtempSync(join(base, 'harness-publish-'));
  t.after(() => {
    assert.equal(fs.realpathSync(dir), dir);
    assert.equal(dirname(dir), base);
    assert.ok(basename(dir).startsWith('harness-publish-'));
    fs.rmSync(dir, {recursive:true, maxRetries:8});
  });
  const [root, checkout, remote] = ['source', 'public', 'upstream.git'].map(name => join(dir,name));
  const config = {root, checkout, remote, terms:[privateTerm]};
  fs.mkdirSync(root);
  git(dir, 'init', '--bare', '-b', 'main', remote);
  git(dir, 'init', '-b', 'main', checkout);
  git(checkout, 'config', 'user.name', 'Sample Author');
  git(checkout, 'config', 'user.email', email);
  git(checkout, 'config', 'commit.gpgsign', 'false');
  git(checkout, 'remote', 'add', 'origin', remote);
  fs.mkdirSync(join(checkout,'tests'));
  fs.writeFileSync(join(checkout,'tests/Run.ps1'), [
    'param([switch] $Offline, [switch] $NoRecord)',
    'if (!$Offline -or !$NoRecord) { exit 2 }',
    'if ((Get-Content -Raw HARNESS.md) -match "BROKEN") { exit 3 }',
  ].join('\n'));
  fs.writeFileSync(join(checkout,file), 'Original\n');
  fs.writeFileSync(join(checkout,'README.md'), 'Published\n');
  git(checkout, 'add', file, 'README.md', 'tests/Run.ps1');
  git(checkout, 'commit', '-m', 'Base');
  git(checkout, 'push', '-u', 'origin', 'main');
  fs.writeFileSync(join(root,file), 'Revised\n');
  fs.writeFileSync(join(root,'README.md'), privateTerm);
  const head = () => git(remote, 'rev-parse', 'main');
  const publish = digest => release(config, selected, {publish:digest});
  return {config, root, checkout, remote, head, publish, initial:head()};
}

test('预演无改动，只发布核对过的文件，提交使用公开署名，重复执行不追加提交', t => {
  const {config, checkout, remote, head, initial, publish} = fixture(t);
  const plan = release(config, selected, {diff:true});
  assert.equal(plan.status, 'preview');
  assert.deepEqual(plan.files, selected);
  assert.match(plan.diff, /^\+Revised$/m);
  assert.ok(!plan.diff.includes(privateTerm));
  assert.ok(plan.digest);
  assert.equal(head(), initial);
  assert.equal(git(checkout, 'status', '--porcelain'), '');
  const sent = publish(plan.digest);
  assert.equal(sent.status, 'published');
  assert.equal(head(), sent.commit);
  assert.equal(git(remote, 'rev-parse', 'main^'), initial);
  assert.equal(git(remote, 'show', 'main:' + file), 'Revised');
  assert.equal(git(remote, 'show', 'main:README.md'), 'Published');
  assert.equal(git(remote, 'diff', '--name-only', initial, 'main'), file);
  const identity = git(remote, 'log', '-1', '--format=%an <%ae> %cn <%ce>');
  assert.ok(!identity.includes('Sample Author') && !identity.includes(email));
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), sent.commit);
  assert.equal(git(checkout, 'status', '--porcelain'), '');
  assert.equal(release(config, selected).status, 'noop');
  assert.equal(head(), sent.commit);
});

test('禁词、邮箱、绝对路径、非公开目录与硬链接不能进入候选', t => {
  const {config, root, head, initial} = fixture(t);
  const source = join(root,file);
  for (const text of [privateTerm, email, ['C:', 'Users', 'fixture', 'notes.md'].join('/'),
    ['api_key', 'sample-only-value'].join('='), ['ghp', 'x'.repeat(35)].join('_'),
    '138'+'0'.repeat(8), 'hidden'+String.fromCodePoint(0x200b)+'marker']) {
    fs.writeFileSync(source, text);
    assert.throws(() => release(config, selected), error => !error.message.includes(text));
  }
  fs.mkdirSync(join(root,'.harness'));
  fs.writeFileSync(join(root,'.harness','private.md'), 'Not public');
  assert.throws(() => release(config, ['.harness/private.md']));
  assert.throws(() => release(config, ['evals/runs/internal.json']));
  assert.throws(() => release(config, ['scripts/../HARNESS.md']));
  fs.writeFileSync(source, 'Valid text');
  assert.equal(release(config, selected).status, 'preview');
  try {
    fs.linkSync(source, join(root,'alias.md'));
  } catch (error) {
    if (!['EPERM','EACCES','ENOTSUP'].includes(error.code)) throw error;
    t.diagnostic('环境禁止创建硬链接，模拟同一文件有两个链接。');
    for (const method of ['statSync','lstatSync']) {
      const stat = fs[method];
      t.mock.method(fs, method, (path, ...args) => {
        const info = stat(path,...args);
        if (path === source) info.nlink = 2;
        return info;
      });
    }
    syncBuiltinESMExports();
    t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  }
  assert.throws(() => release(config, selected));
  assert.equal(head(), initial);
});

test('预演后原文变化、离线回归失败、公开副本有暂存项时不推送', t => {
  const {config, root, checkout, head, initial, publish} = fixture(t);
  const plan = release(config, selected);
  fs.writeFileSync(join(root,file), 'Other revision\n');
  assert.throws(() => publish(plan.digest));
  fs.writeFileSync(join(root,file), 'BROKEN\n');
  const broken = release(config, selected);
  assert.throws(() => publish(broken.digest));
  assert.equal(head(), initial);
  assert.equal(git(checkout, 'status', '--porcelain'), '');
  fs.writeFileSync(join(root,file), 'Revised\n');
  const latest = release(config, selected);
  fs.writeFileSync(join(checkout,'README.md'), 'Pending edit\n');
  git(checkout, 'add', 'README.md');
  assert.throws(() => publish(latest.digest));
  assert.equal(git(checkout, 'show', ':README.md'), 'Pending edit');
  assert.equal(head(), initial);
});

test('远端在预演后前进时，保留远端和本地各自的版本', t => {
  const {config, checkout, remote, head, initial, publish} = fixture(t);
  const plan = release(config, selected);
  const other = join(dirname(checkout), 'another');
  git(checkout, 'clone', remote, other);
  git(other, '-c', 'user.name=Another Contributor', '-c', 'user.email=' + email,
    'commit', '--no-gpg-sign', '--allow-empty', '-m', 'Independent work');
  git(other, 'push', 'origin', 'main');
  const updated = head();
  assert.notEqual(updated, initial);
  assert.throws(() => publish(plan.digest));
  assert.equal(head(), updated);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), initial);
});

test('候选审核期间关闭发布或指定目标不符，不能推送', t => {
  const {config, head, initial, publish} = fixture(t);
  const plan = release(config,selected);
  assert.throws(() => release({...config,remote:config.remote+'.other'},selected), /目标/);
  config.unchanged = () => false;
  assert.throws(() => publish(plan.digest), /设置/);
  assert.equal(head(),initial);
});
