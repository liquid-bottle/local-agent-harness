import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { execFileSync } from 'node:child_process';
import { workspace } from './workspace.mjs';
import { basename, dirname, join } from 'node:path';
import { localText, release } from '../scripts/lib/publish.mjs';
import { collectionFiles, moduleFiles, organize } from '../scripts/lib/collection.mjs';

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
  const dir = workspace(t, 'publish');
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

test('公开文件只允许目录内的规范相对路径，逐层拒绝联接', t => {
  const dir = workspace(t, 'paths');
  const root = join(dir,'root');
  const other = join(dir,'other');
  fs.mkdirSync(root);
  fs.mkdirSync(other);
  fs.writeFileSync(join(dir,file),'outside');
  fs.writeFileSync(join(other,file),'unrelated');
  fs.writeFileSync(join(root,file),'\uFEFFinside\r\n');
  assert.equal(localText(root,file),'\uFEFFinside\r\n');
  for (const name of ['../','sub/../../','..\\','./','/','sub//']) {
    assert.throws(() => localText(root,name + file),/相对文件名/);
  }
  fs.symlinkSync(other,join(root,'alias'),'junction');
  assert.throws(() => localText(root,'alias/' + file),/链接/);
});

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

test('子进程超时不推送，副本被占用时保留原始错误', t => {
  const {config,head,initial,publish} = fixture(t);
  const plan = release(config,selected);
  const {spawnSync} = childProcess;
  const {rmSync} = fs;
  const warnings = [];
  let limit = 0;
  t.mock.method(childProcess,'spawnSync',(bin,args,options) => {
    if (bin !== 'pwsh') return spawnSync(bin,args,options);
    limit = options.timeout;
    return {status:null,error:{code:'ETIMEDOUT'}};
  });
  t.mock.method(fs,'rmSync',(dir,options) => {
    rmSync(dir,options);
    if (basename(dir).startsWith('harness-public-')) throw new Error('模拟临时目录占用');
  });
  t.mock.method(console,'warn',message => warnings.push(message));
  syncBuiltinESMExports();
  try {
    assert.throws(() => publish(plan.digest),/离线回归失败.*超时/);
    assert.ok(limit > 300_000 && Number.isFinite(limit));
    assert.equal(warnings.length,1);
    assert.match(warnings[0],/未完全清理.*harness-public-/);
    assert.equal(head(),initial);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test('首次整理仅搬运已识别的公开文件，未知目录必须先审查', () => {
  const known = new Set(['AGENTS.md','tests/Run.ps1','.gitignore','LICENSE','README.md','scripts/util.mjs']);
  const sources = new Map();
  const allowed = name => !name.startsWith('unknown/');
  organize(known,allowed,'public',sources);
  assert.deepEqual(sources.get('harness/scripts/util.mjs'),['public','scripts/util.mjs']);
  assert.equal(sources.get('scripts/util.mjs'),null);
  assert.ok(!sources.has('.gitignore') && !sources.has('LICENSE'));
  assert.throws(() => organize(new Set(),allowed,'public',new Map()),/原通用仓库/);
  known.add('unknown/local.md');
  assert.throws(() => organize(known,allowed,'public',new Map()),/清单外/);
});

test('真实搬迁、分开选入、脱敏和回归，普通发布继续更新通用子目录', t => {
  const {config,root,head,remote,checkout} = fixture(t);
  const put = (dir,name,text) => {
    const path = join(dir,name);
    fs.mkdirSync(dirname(path),{recursive:true});
    fs.writeFileSync(path,text);
  };
  put(checkout,'AGENTS.md','Public instructions\n');
  put(checkout,'LICENSE','Public license\n');
  git(checkout,'add','AGENTS.md','LICENSE');
  git(checkout,'commit','-m','Original instructions');
  git(checkout,'push','origin','main');
  const initial = head();
  put(root,'AGENTS.md',privateTerm);
  for (const name of collectionFiles) put(root,'templates/collection/'+name,'Root stub\n');

  const modules = {};
  for (const [id,files] of Object.entries(moduleFiles)) {
    const dir = modules[id] = join(dirname(checkout),id);
    for (const name of files) put(dir,name,name.endsWith('.mjs') ? '// test\n' : 'fixture\n');
    for (const name of ['.harness/private.md','evals/results.md','dist/build.zip','other.md']) put(dir,name,privateTerm);
  }
  const both = {...config,modules,collection:true};
  assert.throws(() => release({...config,modules},[]),/collection/);
  assert.throws(() => release(config,['soft_dev/README.md']),/清单/);
  assert.throws(() => release(both,['soft_req/other.md']),/清单/);
  assert.throws(() => release({...both,modules:{soft_req:checkout}},[]),/来源/);
  assert.throws(() => release({...both,modules:{other:root}},[]),/登记/);
  put(modules.soft_req,'README.md',privateTerm);
  assert.throws(() => release(both,[]),/排除词/);
  put(modules.soft_req,'README.md','Requirements\n');
  const preview = release(both,selected);
  put(modules.soft_dev,'tests/docs.test.mjs',"throw new Error('fixture');\n");
  assert.throws(() => release(both,selected,{publish:preview.digest}),/预演/);
  assert.throws(() => release(both,selected,{publish:release(both,selected).digest}),/soft_dev 离线回归/);
  assert.equal(head(),initial);
  put(modules.soft_dev,'tests/docs.test.mjs','// test\n');

  const plan = release(both,selected,{diff:true});
  for (const [id,files] of Object.entries(moduleFiles)) {
    assert.deepEqual(plan.files.filter(name => name.startsWith(id+'/')),files.map(name => id+'/'+name).sort());
  }
  assert.ok(!plan.diff.includes(privateTerm));
  const sent = release(both,selected,{publish:plan.digest});
  assert.equal(head(),sent.commit);
  assert.equal(git(remote,'rev-parse','main^'),initial);
  assert.equal(git(remote,'show','main:soft_req/README.md'),'Requirements');
  assert.equal(git(remote,'show','main:soft_dev/README.md'),'fixture');
  assert.equal(git(remote,'show','main:soft_insight/README.md'),'fixture');
  assert.equal(git(remote,'show','main:harness/AGENTS.md'),'Public instructions');
  assert.equal(git(remote,'show','main:AGENTS.md'),'Root stub');
  assert.equal(git(remote,'show','main:harness/'+file),'Revised');
  assert.equal(git(remote,'ls-tree','--name-only','main','--',file),'');
  assert.equal(git(remote,'show','main:LICENSE'),git(remote,'show','main:harness/LICENSE'));
  assert.equal(release(both,[]).status,'noop');
  const insightOnly = {...config,modules:{soft_insight:modules.soft_insight}};
  put(modules.soft_insight,'examples/observations.json',privateTerm);
  assert.throws(() => release(insightOnly,[]),/排除词/);
  put(modules.soft_insight,'examples/observations.json','[]\n');
  assert.deepEqual(release(insightOnly,[]).files,['soft_insight/examples/observations.json']);
  put(modules.soft_req,'README.md','Independent change\n');
  put(root,file,'Latest\n');
  const inventory = release(config,[]);
  assert.deepEqual(inventory.files,['AGENTS.md',file,'README.md']);
  assert.deepEqual(inventory.skipped,['tests/Run.ps1']);
  assert.deepEqual(release({...config,modules:{soft_dev:modules.soft_dev}},[]).status,'noop');
  assert.deepEqual(release({...config,modules:{soft_req:modules.soft_req}},[]).files,['soft_req/README.md']);
  const next = release(config,selected);
  assert.deepEqual(next.files,['harness/'+file]);
  assert.equal(release(config,selected,{publish:next.digest}).status,'published');
  assert.equal(git(remote,'show','main:harness/'+file),'Latest');
  assert.equal(git(remote,'show','main:soft_req/README.md'),'Requirements');
});
