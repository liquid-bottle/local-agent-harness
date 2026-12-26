import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';

const entries = {
  soft_req:'.agents/skills/software-requirements/SKILL.md',
  soft_dev:'.agents/skills/software-engineering/SKILL.md',
  soft_insight:'.agents/skills/software-insight/SKILL.md',
};

function put(root,name,text) {
  const file = join(root,name);
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,text);
  return file;
}

function fixture(t) {
  const base = realpathSync(tmpdir());
  const dir = mkdtempSync(join(base,'harness-routing-'));
  t.after(() => {
    assert.equal(dirname(realpathSync(dir)),base);
    assert.ok(basename(dir).startsWith('harness-routing-'));
    rmSync(dir,{recursive:true,maxRetries:5});
  });
  const [h,project,independent] = ['harness','workspace/业务 项目','工程 独立版'].map(name => join(dir,name));
  const script = join(h,'scripts/resolve-skill.mjs');
  mkdirSync(project,{recursive:true});
  cpSync(join(import.meta.dirname,'../scripts/resolve-skill.mjs'),script);
  const run = (...ids) => spawnSync(process.execPath,[script,...ids],{cwd:project,encoding:'utf8',windowsHide:true});
  const config = paths => put(h,'harnesses.local.json',JSON.stringify(paths));
  function expect(id,path,text) {
    const {status,stdout,stderr} = run(id);
    assert.equal(status,0,stderr);
    assert.equal(stderr,'');
    assert.equal(stdout,path + '\n\n' + text);
  }
  function unavailable(...ids) {
    const {status,stderr,stdout} = run(...ids);
    assert.equal(status,1);
    assert.match(stderr,/soft_req|soft_dev|soft_insight|harnesses.local.json/);
    assert.equal(stdout,'');
  }
  return {dir,h,project,independent,config,expect,unavailable};
}

for (const [id,entry] of Object.entries(entries)) {
  test(id + ' 独立存在时只读同级入口，不需要其他目录', t => {
    const {dir,project,expect,unavailable} = fixture(t);
    const file = put(join(dir,id),entry,'入口 ' + id);
    put(dirname(file),'references/extra.md','不应一次加载全部主题');
    expect(id,file,'入口 ' + id);
    for (const other of Object.keys(entries)) if (other !== id) unavailable(other);
    assert.deepEqual(readdirSync(project),[]);
  });
}

test('独立来源按项设置，更新立即生效，项目指定的技能优先', t => {
  const {dir,project,independent,config,expect} = fixture(t);
  const req = put(join(dir,'soft_req'),entries.soft_req,'需求');
  put(join(dir,'soft_dev'),entries.soft_dev,'公开版');
  config({soft_dev:independent});
  const source = put(independent,entries.soft_dev,'本机版');
  expect('soft_dev',source,'本机版');
  expect('soft_req',req,'需求');
  put(independent,entries.soft_dev,'改进版');
  expect('soft_dev',source,'改进版');
  const local = put(project,entries.soft_dev,'项目版');
  config({soft_dev:'invalid'});
  expect('soft_dev',local,'项目版');
  expect('soft_req',req,'需求');
});

test('洞察入口优先按项目覆盖，独立配置不依赖开发或需求，损坏时不切换来源', t => {
  const {dir,project,independent,config,expect,unavailable} = fixture(t);
  const id = 'soft_insight';
  put(join(dir,id),entries[id],'并列版');
  const file = put(independent,entries[id],'独立版');
  config({soft_insight:independent,soft_req:'不可用',soft_dev:null});
  expect(id,file,'独立版');
  config({soft_insight:'invalid'});
  unavailable(id);
  const override = put(project,entries[id],'项目版');
  expect(id,override,'项目版');
  put(project,entries[id],'');
  unavailable(id);
  unavailable(id,'soft_req');
});

test('不读父项目，不接受业务项目的路径映射，拒绝未登记名称和批量加载', t => {
  const {dir,project,independent,expect,unavailable} = fixture(t);
  put(dirname(project),entries.soft_req,'父项目');
  put(independent,entries.soft_req,'其他来源');
  put(project,'harnesses.local.json',JSON.stringify({soft_req:independent}));
  const file = put(join(dir,'soft_req'),entries.soft_req,'同级需求');
  expect('soft_req',file,'同级需求');
  for (const args of [[],['../soft_req'],['constructor'],['soft_req','soft_dev']]) unavailable(...args);
  assert.deepEqual(readdirSync(project),['harnesses.local.json']);
});

test('明确配置异常或所选项目副本损坏时不静默更换版本', t => {
  const {dir,h,project,independent,config,unavailable} = fixture(t);
  put(join(dir,'soft_dev'),entries.soft_dev,'公开版');
  put(h,'harnesses.local.json','{');
  unavailable('soft_dev');
  for (const value of [null,2,'../other',independent]) {
    config({soft_dev:value});
    unavailable('soft_dev');
  }
  put(independent,entries.soft_dev,'独立版');
  put(project,entries.soft_dev,'  ');
  unavailable('soft_dev');
});
