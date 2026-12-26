import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  realpathSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

function fixture(t) {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent,'harness-version-'));
  t.after(() => {
    assert.equal(realpathSync(root),root);
    assert.equal(dirname(root),parent);
    assert.ok(basename(root).startsWith('harness-version-'));
    rmSync(root,{recursive:true});
  });
  const path = name => join(root,name);
  const write = (name,text) => {
    mkdirSync(dirname(path(name)),{recursive:true});
    writeFileSync(path(name),text);
  };
  const read = name => readFileSync(path(name),'utf8');
  mkdirSync(path('scripts'));
  const script = path('scripts/rule-version.mjs');
  copyFileSync(new URL('../scripts/rule-version.mjs',import.meta.url),script);
  const flags = [];
  function link(target,name,folder = false) {
    try {
      if (folder) symlinkSync(path(target),path(name),'junction');
      else linkSync(path(target),path(name));
    } catch (error) {
      if (!['EPERM','EACCES','ENOTSUP'].includes(error.code)) throw error;
      // 受限环境下只模拟这个文件的 lstat，仍走同一个命令行入口。
      t.diagnostic('无法创建链接，使用临时副本的链接属性模拟 ' + name);
      write(name,'');
      write('metadata.cjs',[
        'const fs = require("node:fs"), stat = fs.lstatSync;',
        'fs.lstatSync = (file, ...args) => {',
        '  const info = stat(file,...args);',
        '  if (info && file === ' + JSON.stringify(path(name)) + ') {',
        folder ? '    info.isSymbolicLink = () => true; info.isFile = () => false;' : '    info.nlink = 2;',
        '  }',
        '  return info;',
        '};',
        'require("node:module").syncBuiltinESMExports();',
      ].join('\n'));
      flags.splice(0,flags.length,'--require',path('metadata.cjs'));
    }
  }
  function run(command, ...args) {
    const {status,stdout,stderr} = spawnSync(process.execPath,[...flags,script,command,'--id','rev-1',...args],{encoding:'utf8',cwd:root});
    assert.ok(status === 0 || status === 1,stderr);
    if (status !== 0) throw new Error(stderr);
    return stdout;
  }
  return {path,read,write,run,link};
}

test('还原修改、新增与删除，保留 BOM、换行和空文件，重跑不改结果', t => {
  const {path,write,read,run} = fixture(t);
  const skill = '.agents/skills/new-skill/SKILL.md';
  const original = '\ufeff# 中文原文\r\n';
  write('AGENTS.md',original);
  write('prompts/test.md','');
  write('HARNESS.md','未改');
  assert.ok(!run('save','./AGENTS.md',skill,'prompts/test.md','HARNESS.md').includes('中文原文'));
  write('AGENTS.md','新版');
  write(skill,'新增');
  unlinkSync(path('prompts/test.md'));
  assert.throws(() => run('save','AGENTS.md'));
  assert.throws(() => run('restore'));
  assert.throws(() => run('check'));
  assert.throws(() => run('restored'));
  run('seal');
  assert.throws(() => run('restored'));
  assert.deepEqual(JSON.parse(run('check')),{
    before:Buffer.byteLength(original+'未改'),after:Buffer.byteLength('新版新增未改'),
    changed:['AGENTS.md',skill,'prompts/test.md']
  });
  assert.throws(() => run('seal'));
  for (let i=0; i<2; i++) {
    run('restore');
    assert.equal(read('AGENTS.md'),original);
    assert.equal(read('prompts/test.md'),'');
    assert.equal(existsSync(dirname(path(skill))),false);
    assert.throws(() => run('check'));
    run('restored');
  }
});

test('回退中断可继续，有其他改动时保留现场',t=>{
  const {run,read,write} = fixture(t);
  const files = ['AGENTS.md','HARNESS.md','DISPATCH.md'];
  for (const name of files) write(name,'原版');
  run('save',...files);
  for (const name of files) write(name,'候选');
  run('seal');
  write(files[0],'原版');
  write(files[2],'别人的改动');
  assert.throws(()=>run('restore'),/冲突/);
  assert.equal(read(files[1]),'候选');
  write(files[2],'候选');
  assert.throws(()=>run('check'));
  assert.throws(()=>run('restored'));
  run('restore');
  run('restored');
  assert.deepEqual(files.map(read),['原版','原版','原版']);
});

test('其他项目不能用共享版本命令读写 Harness 的备份', t => {
  const {path} = fixture(t);
  const r = spawnSync(process.execPath,[path('scripts/rule-version.mjs'),'save','--id','rev-2','AGENTS.md'],{encoding:'utf8'});
  assert.equal(r.status,1);
  assert.match(r.stderr,/根目录/);
  assert.equal(existsSync(path('.harness')),false);
});

test('原样封版不能当成已修改的证据', t => {
  const {write,run} = fixture(t);
  write('AGENTS.md','原文');
  run('save','AGENTS.md');
  run('seal');
  assert.throws(() => run('check'),/变更/);
  assert.throws(() => run('restored'));
});

test('新技能有其他人添加的材料时保留技能，清理本轮暂存文件', t => {
  const {write,read,path,run} = fixture(t);
  const skill = '.agents/skills/demo/SKILL.md';
  write('AGENTS.md','初版');
  run('save','AGENTS.md',skill);
  write('AGENTS.md','修改');
  write(skill,'技能正文');
  run('seal');
  write('.agents/skills/demo/notes.md','用户资料');
  const before = readdirSync(path('.'));
  assert.throws(() => run('restore'),/冲突/);
  assert.deepEqual(readdirSync(path('.')),before);
  assert.equal(read('AGENTS.md'),'修改');
  assert.equal(read(skill),'技能正文');
  assert.equal(read('.agents/skills/demo/notes.md'),'用户资料');
});

test('一项有后续修改时整批拒绝，拒绝损坏的备份', t => {
  const {write,read,run} = fixture(t);
  write('AGENTS.md','原文');
  run('save','AGENTS.md','evals/cases.json');
  write('AGENTS.md','候选');
  write('evals/cases.json','[]');
  run('seal');
  write('evals/cases.json','[1]');
  assert.throws(() => run('check'),/冲突/);
  assert.throws(() => run('restore'),/冲突/);
  assert.equal(read('AGENTS.md'),'候选');
  assert.equal(read('evals/cases.json'),'[1]');
  write('evals/cases.json','[]');
  write('.harness/versions/rev-1.json','{}');
  assert.throws(() => run('restore'));
  assert.equal(read('AGENTS.md'),'候选');
});

test('只接受清单内的独立小文本，不读取脚本、配置、越界路径或硬链接', t => {
  const {write,run,link} = fixture(t);
  for (const bad of ['../AGENTS.md','.harness/memory/user.md','scripts/learn.mjs','prompts/aux.md',
    '.agents/skills/../SKILL.md','evals/runs/real.json','examples/models.example.json']) {
    assert.throws(() => run('save',bad),/范围/);
  }
  write('AGENTS.md','x'.repeat(256*1024+1));
  assert.throws(() => run('save','AGENTS.md'),/大小/);
  write('AGENTS.md',Buffer.from([0xff]));
  assert.throws(() => run('save','AGENTS.md'),/UTF-8/);
  write('AGENTS.md','原文');
  link('AGENTS.md','HARNESS.md');
  assert.throws(() => run('save','HARNESS.md'),/链接/);
});

test('备份目录和恢复路径均拒绝目录联接', t => {
  const {path,write,read,run,link} = fixture(t);
  write('other/info.md','保留');
  link('other','.harness',true);
  assert.throws(() => run('save','prompts/info.md'),/链接/);
  unlinkSync(path('.harness'));
  run('save','prompts/info.md');
  write('prompts/info.md','保留');
  run('seal');
  unlinkSync(path('prompts/info.md'));
  rmdirSync(path('prompts'));
  link('other','prompts',true);
  assert.throws(() => run('restore'),/链接/);
  assert.equal(read('other/info.md'),'保留');
});
