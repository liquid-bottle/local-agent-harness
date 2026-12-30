import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, parse } from 'node:path';
import test from 'node:test';
import { copyFiles, workspace } from './workspace.mjs';
import { openSkill, skills } from '../scripts/resolve-skill.mjs';
import { moduleFiles } from '../scripts/lib/collection.mjs';

const entries = {
  soft_req:'.agents/skills/software-requirements/SKILL.md',
  soft_dev:'.agents/skills/software-engineering/SKILL.md',
  soft_insight:'.agents/skills/software-insight/SKILL.md',
  paper_en:'.agents/skills/english-paper/SKILL.md',
};

function put(root,name,text) {
  const file = join(root,name);
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,text);
  return file;
}

function fixture(t) {
  const dir = workspace(t, 'routing');
  const [h,project,independent] = ['harness','workspace/业务 项目','工程 独立版'].map(name => join(dir,name));
  const script = join(h,'scripts/resolve-skill.mjs');
  mkdirSync(project,{recursive:true});
  copyFiles(h, 'scripts/resolve-skill.mjs', 'scripts/lib/skills.mjs',
    'scripts/lib/collection.mjs', 'scripts/lib/local-files.mjs');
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
    assert.ok(stderr.includes('harnesses.local.json') || Object.keys(skills).some(id => stderr.includes(id)),stderr);
    assert.equal(stdout,'');
  }
  return {dir,h,project,independent,config,expect,unavailable,run};
}

test('列出登记项不读取本机配置或任何入口，路由与发布使用相同的技能', t => {
  const {h,run,unavailable} = fixture(t);
  put(h,'harnesses.local.json','{');
  const {status,stdout,stderr} = run('--list');
  assert.equal(status,0,stderr);
  assert.equal(stderr,'');
  assert.deepEqual(stdout.trim().split(/\r?\n/),Object.keys(skills));
  assert.deepEqual(Object.keys(moduleFiles),Object.keys(skills));
  assert.equal(new Set(Object.values(skills)).size,Object.keys(skills).length);
  for (const [id,files] of Object.entries(moduleFiles)) {
    assert.match(id,/^[a-z][a-z0-9_]*$/);
    assert.match(skills[id],/^[a-z][a-z0-9-]*$/);
    const entry = '.agents/skills/' + skills[id] + '/SKILL.md';
    assert.deepEqual(files.filter(name => name.endsWith('/SKILL.md')),[entry]);
    assert.equal(new Set(files.map(name => name.toLowerCase())).size,files.length);
    assert.ok(files.some(name => name.endsWith('.test.mjs')));
    assert.ok(Object.isFrozen(files));
  }
  unavailable('--list','soft_dev');
});

test('从项目根的别名打开时仍使用同一份项目技能', t => {
  const {dir,project} = fixture(t);
  const alias = join(dir,'opened');
  const path = put(project,entries.soft_dev,'项目版');
  symlinkSync(project,alias,'junction');
  assert.deepEqual(openSkill('soft_dev',alias),{path,body:'项目版'});
});

test('项目内部的目录联接不能借用另一份技能', t => {
  const {dir,project,independent,unavailable} = fixture(t);
  put(join(dir,'soft_dev'),entries.soft_dev,'同级');
  put(independent,entries.soft_dev,'其他项目');
  symlinkSync(join(independent,'.agents'),join(project,'.agents'),'junction');
  unavailable('soft_dev');
});

test('项目只要指定了技能目录，入口缺失也不能回退到可用的同级副本', t => {
  const {dir,project,unavailable} = fixture(t);
  put(join(dir,'soft_dev'),entries.soft_dev,'同级');
  mkdirSync(dirname(join(project,entries.soft_dev)),{recursive:true});
  unavailable('soft_dev');
});

test('显式来源经过目录联接或仅指定当前盘根时不可用', t => {
  const {dir,independent,config,unavailable} = fixture(t);
  const source = join(dir,'alias');
  put(independent,entries.soft_dev,'另一来源');
  symlinkSync(independent,source,'junction');
  config({soft_dev:source});
  unavailable('soft_dev');
  if (process.platform === 'win32') {
    config({soft_dev:independent.slice(parse(independent).root.length - 1)});
    unavailable('soft_dev');
  }
});

test('入口只接受有内容、大小合规的 UTF-8 文本，保留正文换行', t => {
  const {project,expect,unavailable} = fixture(t);
  const entry = entries.soft_dev;
  const file = put(project,entry,'\uFEFF工程\r\n');
  expect('soft_dev',file,'工程\r\n');
  for (const bad of ['\0正文',Buffer.from([0xff]),'x'.repeat(256 * 1024 + 1)]) {
    put(project,entry,bad);
    unavailable('soft_dev');
  }
});

for (const [id,skill] of Object.entries(skills)) {
  test(id + ' 独立存在时只读同级入口，不需要其他目录', t => {
    const {dir,project,expect,unavailable} = fixture(t);
    const file = put(join(dir,id),'.agents/skills/' + skill + '/SKILL.md','入口 ' + id);
    put(dirname(file),'references/extra.md','不应一次加载全部主题');
    expect(id,file,'入口 ' + id);
    for (const other of Object.keys(skills)) if (other !== id) unavailable(other);
    assert.deepEqual(readdirSync(project),[]);
  });
}

test('论文项目可覆盖独立分册，损坏时不降级到另一份', t => {
  const {dir,project,independent,config,expect,unavailable} = fixture(t);
  const id = 'paper_en';
  put(join(dir,id),entries[id],'合集版');
  config({paper_en:independent});
  unavailable(id);
  const file = put(independent,entries[id],'分册版');
  expect(id,file,'分册版');
  const local = put(project,entries[id],'期刊专用');
  expect(id,local,'期刊专用');
  put(project,entries[id],' ');
  unavailable(id);
});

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
