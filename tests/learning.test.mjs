import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import * as fs from 'node:fs';
import {join,dirname,resolve,basename} from 'node:path';
import {tmpdir} from 'node:os';

const entry = {task:'weekly-1',topic:'wrong-grain',area:'prompt',kind:'rework',
  issue:'只按订单汇总，漏掉同单的商品差异',evidence:'样本中两边行数相同，一条重复一条消失',repair:'改为逐个明细键计数'};
const memo = {reason:'核对同条件下两份答复及正常场景',evidence:'按原始判据检查独立试跑结果'};

function fixture(t) {
  const parent = fs.realpathSync(tmpdir());
  const dir = fs.mkdtempSync(join(parent,'harness-learning-'));
  t.after(()=>{
    const target = fs.realpathSync(dir);
    assert.equal(target,dir);
    assert.equal(dirname(target),parent);
    assert.match(basename(target),/^harness-learning-/);
    // Windows 上子进程退出后，目录句柄可能尚未释放。短暂重试，仍失败就报错。
    fs.rmSync(target,{recursive:true,maxRetries:8,retryDelay:100});
  });
  for (const path of ['scripts/learn.mjs','scripts/rule-version.mjs','scripts/Test-HarnessTrial.ps1',
    'scripts/Measure-HarnessSkills.ps1','evals/cases.json']) {
    fs.mkdirSync(dirname(join(dir,path)),{recursive:true});
    fs.copyFileSync(resolve(import.meta.dirname,'..',path),join(dir,path));
  }
  const execute = (args,input,cwd=dir) => spawnSync(process.execPath,args,{
    input:JSON.stringify(input) || '', cwd,encoding:'utf8',windowsHide:true});
  function call(command,input,pattern,cwd) {
    const r = execute([join(dir,'scripts/learn.mjs'),...command.split(' ')],input,cwd);
    if (pattern) {
      assert.equal(r.status,1,r.stdout);
      assert.match(r.stderr,pattern);
      return r.stderr;
    }
    assert.equal(r.status,0,r.stderr);
    return JSON.parse(r.stdout);
  }
  function version(op) {
    const args = ['scripts/rule-version.mjs',op,'--id','trial-1'];
    if (op === 'save') args.push('AGENTS.md');
    const r = execute(args);
    assert.equal(r.status,0,r.stderr);
  }
  const ledger = join(dir,'.harness','learning','state.json');
  const group = () => call('report --topic '+entry.topic);
  const decide = (action,extra={}) => call('review',{topic:entry.topic,rev:group().rev,action,...memo,...extra});
  return {dir,call,ledger,group,decide,version};
}

test('同一脚本按工作目录隔离案例、测试线索和复盘，外部项目不能改共享规则',t=>{
  const {dir,call,ledger} = fixture(t);
  const project = name => {
    const cwd = join(dir,name);
    fs.mkdirSync(cwd);
    return (cmd,input,pattern)=>call(cmd,input,pattern,cwd);
  };
  const a = project('项目 甲');
  const b = project('项目 乙');
  const topic = 'report --topic '+entry.topic;
  a('record',entry);
  const id = a('signal --suite context --result fail').id;
  assert.equal(b('report').confirmed,0);
  assert.deepEqual(b('index'),[]);
  assert.equal(b('signal --suite context --result pass').status,'unchanged');
  assert.ok(!fs.existsSync(join(dir,'项目 乙','.harness')));
  assert.equal(a('report').signals[0].id,id);
  b('record',{...entry,issue:'另一项目只差一个字段'});
  assert.equal(b(topic).cases[0].issue,'另一项目只差一个字段');
  assert.equal(a(topic).cases[0].issue,entry.issue);
  const decide = (action)=>({...memo,action,topic:entry.topic,rev:a(topic).rev});
  for (const action of ['add','edit','remove','rollback']) a('review',decide(action),/共享规则/);
  assert.equal(a('review',decide('watch')).action,'watch');
  assert.equal(a('review',decide('keep')).action,'keep');
  assert.equal(b(topic).reviews.length,0);
  assert.ok(!fs.existsSync(ledger));
});

test('首次写入补充本地忽略项，不覆盖自定义规则或反复追加',t=>{
  const {dir,call} = fixture(t);
  const ignore = join(dir,'.harness','.gitignore');
  call('record',entry);
  const lines = fs.readFileSync(ignore,'utf8').split(/\r?\n/);
  for (const item of ['memory/','tasks/','closed/','learning/','versions/','models.local.json','jobs/'])
    assert.ok(lines.includes(item),item);
  const custom = '# 手工配置\r\nlocal.json';
  fs.writeFileSync(ignore,custom);
  call('signal --suite context --result fail');
  const updated = fs.readFileSync(ignore,'utf8');
  assert.ok(updated.startsWith(custom));
  assert.deepEqual(updated.slice(custom.length).trim().split(/\r?\n/),['learning/']);
  call('signal --suite context --result pass');
  assert.equal(fs.readFileSync(ignore,'utf8'),updated);
});

test('案例目录和忽略文件拒绝联接、硬链接及错误的路径类型',t=>{
  const {dir,call,ledger} = fixture(t);
  const home = join(dir,'.harness');
  const peer = join(dir,'peer');
  fs.mkdirSync(peer);
  const protectedFile = join(peer,'keep.txt');
  fs.writeFileSync(protectedFile,'保留原文');
  const link = (path,to,isDir)=>{
    try {
      if (isDir) fs.symlinkSync(to,path,'junction');
      else fs.linkSync(to,path);
    } catch (error) {
      if (!['EPERM','EACCES','ENOTSUP'].includes(error.code)) throw error;
      t.diagnostic('当前环境无法创建链接，改用路径类型冲突验证 '+basename(path));
      if (isDir) fs.writeFileSync(path,'不是目录');
      else fs.mkdirSync(path);
    }
  };
  for (const path of [home,dirname(ledger)]) {
    link(path,peer,true);
    call('report',null,/链接或特殊文件/);
    call('record',entry,/链接或特殊文件/);
    fs.unlinkSync(path);
    fs.mkdirSync(path);
  }
  link(join(home,'.gitignore'),protectedFile,false);
  call('record',entry,/链接或特殊文件/);
  assert.ok(!fs.existsSync(ledger));
  assert.equal(fs.readFileSync(protectedFile,'utf8'),'保留原文');
  assert.deepEqual(fs.readdirSync(peer),['keep.txt']);
});

test('报告和顺利完成的测试不留痕，失败重试只算一条线索，恢复保留待核实记录',t=>{
  const {ledger,call} = fixture(t);
  const fail = 'signal --suite context --result fail';
  const pass = 'signal --suite context --result pass';
  assert.equal(call('report').confirmed,0);
  assert.equal(call('report --topic new-topic').total,0);
  assert.deepEqual(call('index'),[]);
  assert.equal(call(pass).status,'unchanged');
  assert.ok(!fs.existsSync(ledger));
  const {id} = call(fail);
  assert.equal(call(fail).id,id);
  assert.equal(call(pass).status,'recovered');
  const report = call('report');
  assert.equal(report.signals.length,1);
  assert.ok(report.signals[0].recovered);
  assert.equal(report.topics.length,0);
  call('signal --suite unknown --result fail',null,/无效/);
  call('dismiss',{id,reason:'environment'});
  assert.deepEqual(call('report').signals,[]);
  const {id:source} = call(fail);
  call('record',{...entry,signal:source});
  assert.equal(call('report').signals.length,0);
  assert.equal(call('report').confirmed,1);
});

test('相同任务不重复计数，另一个任务再次发生才回到复盘清单，旧报告不能覆盖新证据',t=>{
  const {call,group,decide} = fixture(t);
  call('record',entry);
  const {rev} = group();
  assert.equal(call('record',{...entry,kind:'failure'}).status,'duplicate');
  assert.equal(group().total,1);
  decide('watch');
  assert.equal(call('report').topics.length,0);
  call('record',{...entry,task:'weekly-2'});
  assert.equal(group().fresh,1);
  assert.ok(group().repeated);
  call('review',{...memo,action:'keep',topic:entry.topic,rev},/已更新/);
  decide('keep');
  assert.equal(group().reviews.length,2);
  assert.equal(call('report').topics.length,0);
  assert.deepEqual(call('index'),[{topic:entry.topic,total:2,issue:entry.issue}]);
});

test('补充证据不增加独立任务数，保留测试来源并重新进入复盘，冲突不丢线索',t=>{
  const {call,group,decide} = fixture(t);
  const {repair,...early} = entry;
  call('record',early);
  decide('keep');
  const signal = call('signal --suite skills --result fail').id;
  const updated = {...entry,signal,evidence:'核实缺少的是第二行的商品编码'};
  assert.equal(call('record',updated).status,'supplemented');
  assert.equal(call('record',updated).status,'duplicate');
  assert.equal(call('report').topics.length,1);
  assert.equal(group().total,1);
  assert.equal(group().cases[0].source.id,signal);
  assert.equal(group().cases[0].repair,repair);
  assert.ok(group().cases[0].additional.includes(updated.evidence));
  const other = call('signal --suite review --result fail').id;
  call('record',{...entry,signal:other},/冲突/);
  assert.equal(call('report').signals[0].id,other);
  decide('keep');
  assert.equal(call('report').topics.length,0);
});

test('保护敏感信息和已有文件，阻止错误类型、原始日志、锁冲突和损坏的记录',t=>{
  const {ledger,call} = fixture(t);
  const samples = [
    ['token','demo-secret'].join('='), ['C:', 'users', 'private', 'raw.txt'].join('\\'),
    ['a','example.org'].join('@'), '日志\n第二行', ['sk','sample12345'].join('-')
  ];
  for (const issue of samples) {
    assert.ok(!call('record',{...entry,issue},/脱敏/).includes(issue));
  }
  call('record',{...entry,kind:'new-request'},/归属/);
  call('record',{...entry,raw:'日志原文'},/字段/);
  call('record',{...entry,task:'../path'},/任务/);
  assert.ok(!fs.existsSync(ledger));
  const lock = join(dirname(ledger),'writing.lock');
  fs.mkdirSync(lock,{recursive:true});
  call('record',entry,/占用/);
  fs.rmdirSync(lock);
  fs.writeFileSync(ledger,'{');
  call('record',entry,/JSON/);
  assert.equal(fs.readFileSync(ledger,'utf8'),'{');
});

function trial(t,oldText,newText) {
  const f = fixture(t);
  f.call('record',entry);
  const path = join(f.dir,'AGENTS.md');
  fs.writeFileSync(path,oldText);
  f.version('save');
  fs.writeFileSync(path,newText);
  f.version('seal');
  const trialDir = join(dirname(f.ledger),'trials','trial-1');
  fs.mkdirSync(trialDir,{recursive:true});
  const write = (run,plan,control=true,holdout=true) => fs.writeFileSync(join(trialDir,run+'.json'),
    JSON.stringify({run,results:[
      {id:'P01',checks:{scope:true,plan},evidence:'目标判据检查'},
      {id:'P02',checks:{scope:control,plan:true},evidence:'对照判据检查'},
      {id:'P03',checks:{scope:holdout,plan:true},evidence:'留出题判据检查'}
    ]}));
  const extra = {version:'trial-1',target:['P01'],control:['P02'],holdout:['P03']};
  const decision = {topic:entry.topic,rev:f.group().rev,action:'edit',...memo,...extra};
  return {...f,path,write,extra,decision};
}

test('只有配对改善、对照无损且实际文件符合封版才可采纳，14 天后再查，回退后复核',t=>{
  const {call,path,ledger,group,version,write,decision,decide} = trial(t,'原文','候选文');
  call('review',decision,/缺少/);
  call('review',{...decision,holdout:['P01']},/互不重复/);
  call('review',{...decision,holdout:[]},/留出题/);
  write('before',false,true,false);
  write('after',true,true,false);
  call('review',decision,/采纳条件/);
  write('before',false);
  write('after',true);
  call('review',{...decision,holdout:['P04']},/采纳条件/);
  write('after',true,false);
  call('review',decision,/采纳条件/);
  write('after',true);
  fs.writeFileSync(path,'其他改动');
  call('review',decision,/封版/);
  fs.writeFileSync(path,'候选文');
  const saved = call('review',decision);
  assert.equal(saved.trial.outcome,'improved');
  assert.equal(Date.parse(saved.checkAfter)-Date.parse(saved.at),14*86400000);
  assert.deepEqual(call('report').topics,[]);
  assert.equal(decide('keep').checkAfter,saved.checkAfter);
  const db = JSON.parse(fs.readFileSync(ledger,'utf8'));
  db.reviews.at(-1).checkAfter = '2000-01-01T00:00:00.000Z';
  fs.writeFileSync(ledger,JSON.stringify(db));
  assert.ok(call('report').topics[0].due);
  const later = decide('watch');
  assert.equal(Date.parse(later.checkAfter)-Date.parse(later.at),7*86400000);
  call('review',{topic:entry.topic,rev:group().rev,...memo,action:'rollback'},/封版/);
  version('restore');
  assert.equal(decide('rollback').reverted,'trial-1');
  assert.equal(fs.readFileSync(path,'utf8'),'原文');
  assert.equal(call('report').topics.length,0);
});

test('删除或合并时核对行为与实际删减，不能把同分且更长的文本当成精简',t=>{
  const a = trial(t,'旧句。旧句。','旧句。');
  a.write('before',true);
  a.write('after',true);
  assert.equal(a.decide('remove',a.extra).trial.outcome,'simplified');
  const b = trial(t,'旧句。','旧句。新句。');
  b.write('before',true);
  b.write('after',true);
  b.call('review',{...b.decision,action:'remove'},/精简/);
});
