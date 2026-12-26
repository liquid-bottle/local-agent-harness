import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';

// 共享脚本只认调用者的工作目录。即使本地没有记录，也不回读工具自己的项目。
const root = process.cwd();
const inHarness = relative(root,join(import.meta.dirname,'..')) === '';
const home = join(root, '.harness');
const dir = join(home, 'learning');
const ledger = join(dir, 'state.json');
const suites = 'config config-offline catalog context review knowledge skills capture note projects design dispatch model-http learning rule-version resolve-skill publish'.split(' ');
const changes = ['add', 'edit', 'remove'];
const now = new Date().toISOString();
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 20);
const empty = () => ({ schema: 1, signals: [], cases: [], reviews: [] });

function ensure(ok, message) {
  if (!ok) throw new Error(message);
}
function slug(value) {
  return typeof value === 'string' && value.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);
}
function fields(row, names) {
  ensure(row && typeof row === 'object' && !Array.isArray(row) &&
    Object.keys(row).every(k => names.includes(k)), '只接受规定的 JSON 字段');
}
function note(value) {
  ensure(typeof value === 'string' && value.trim().length >= 4 && value.length <= 240 &&
    !/[\x00-\x1f\x7f]|[a-z]:[\\/]|[\\/](?:home|users)[\\/]|https?:\/\/|[\w.+-]+@[\w.-]+\.\w+|(?:api[_-]?key|token|secret|password|密码|密钥)\s*[:=：]|bearer\s+|(?:sk-|ghp_|github_pat_|AKIA)[\w-]{8,}|-----BEGIN |1[3-9]\d{9}/i.test(value),
    '摘要须为 4 至 240 字的脱敏单行文字，请勿放入日志、联系方式、私有路径或凭据');
}
function parse(text) {
  try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch { throw new Error('JSON 无效，请检查输入或本地记录，未覆盖原文件'); }
}
function checked(path, folder) {
  const info = fs.lstatSync(path, {throwIfNoEntry:false});
  if (!info) return false;
  ensure(folder ? info.isDirectory() : info.isFile() && info.nlink === 1, '记录位置异常，拒绝读写链接或特殊文件');
  return true;
}
function load() {
  if (!checked(home,true) || !checked(dir,true) || !checked(ledger,false)) return empty();
  const db = parse(fs.readFileSync(ledger, 'utf8'));
  fields(db, ['schema','signals','cases','reviews']);
  ensure(db.schema === 1 && [db.signals,db.cases,db.reviews].every(Array.isArray),
    '记录格式不受支持，未覆盖原文件');
  return db;
}

function ignoreLocalData() {
  const file = join(home,'.gitignore');
  if (!checked(file,false)) {
    const entries = ['memory/','tasks/','closed/','learning/','versions/','models.local.json','outbound.local.json','jobs/'];
    fs.writeFileSync(file,entries.join('\n')+'\n',{flag:'wx',mode:0o600});
    return;
  }
  const text = fs.readFileSync(file,'utf8');
  if (text.includes('\0')) throw new Error('无法安全追加到当前 .gitignore，请使用 UTF-8。');
  const rules = text.replace(/^\uFEFF/,'').split(/\r?\n/);
  if (rules.slice(rules.findLastIndex(line=>line.startsWith('!'))+1)
    .some(line=>line === 'learning/' || line === '/learning/')) return;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  fs.appendFileSync(file,(text && !text.endsWith('\n') ? eol : '')+'learning/'+eol);
}

// 同时写入时宁可提示重试，也不让后来的进程覆盖先前的工作。
function update(fn) {
  for (const path of [home,dir]) if (!checked(path,true)) fs.mkdirSync(path);
  const lock = join(dir, 'writing.lock');
  try { fs.mkdirSync(lock); }
  catch { throw new Error('记录正被占用，稍后重试。若上次进程意外退出，请核查 writing.lock'); }
  const tmp = join(dir, randomUUID() + '.tmp');
  try {
    const db = load();
    const before = JSON.stringify(db);
    const result = fn(db);
    if (before !== JSON.stringify(db)) {
      ignoreLocalData();
      fs.writeFileSync(tmp, JSON.stringify(db,null,2) + '\n', {flag:'wx',mode:0o600,flush:true});
      fs.renameSync(tmp, ledger);
    }
    return result;
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    fs.rmdirSync(lock);
  }
}

function signal(db,suite,result) {
  const active = db.signals.find(s => s.suite === suite && !s.recovered);
  if (result === 'pass') {
    if (active) active.recovered = now;
    return {status:active ? 'recovered' : 'unchanged'};
  }
  if (active) return {status:'duplicate',id:active.id};
  const entry = {id:randomUUID(),suite,at:now};
  db.signals.push(entry);
  return {status:'pending',id:entry.id};
}

function consume(db,id) {
  const i = db.signals.findIndex(s => s.id === id);
  ensure(i >= 0,'没有对应的待核实测试记录');
  return db.signals.splice(i,1)[0];
}

function record(db,row) {
  fields(row,['task','topic','kind','area','issue','evidence','repair','signal']);
  ensure(slug(row.task) && slug(row.topic),'任务和问题编号须为小写英文、数字或中间的连字符');
  ensure(['failure','rework'].includes(row.kind) &&
    ['rule','prompt','skill','check','tool'].includes(row.area),'不支持的案例类型或归属');
  note(row.issue);
  note(row.evidence);
  if ('repair' in row) note(row.repair);
  const {signal:source, ...data} = row;
  const old = db.cases.find(c => c.task === row.task && c.topic === row.topic);
  if (old) {
    const before = digest(old);
    ensure(!source || !old.source || old.source.id === source,'来源冲突，请核对待查线索');
    if (source && !old.source) old.source = consume(db,source);
    if (row.repair && !old.repair) old.repair = row.repair;
    for (const detail of [row.evidence,row.repair]) {
      if (detail && ![old.evidence,old.repair,...(old.additional || [])].includes(detail)) {
        (old.additional ??= []).push(detail);
      }
    }
    if (digest(old) === before) return {status:'duplicate',id:old.id};
    old.updated = now;
    return {status:'supplemented',id:old.id};
  }
  const entry = {id:randomUUID(),at:now,...data};
  if (source) entry.source = consume(db,source);
  db.cases.push(entry);
  return {status:'recorded',id:entry.id};
}

function group(db,topic) {
  const cases = db.cases.filter(c => c.topic === topic);
  ensure(cases.length,'未找到这个问题的案例');
  const reviews = db.reviews.filter(r => r.topic === topic);
  const last = reviews.at(-1);
  const fresh = cases.filter((c,i)=>i >= (last?.count || 0) || c.updated > last?.at);
  const due = !!last?.checkAfter && last.checkAfter <= now;
  return {topic, rev:digest([cases,last]), total:cases.length, fresh:fresh.length,
    repeated:cases.length >= 2, due, last, examples:(fresh.length ? fresh : cases).slice(-3)};
}

function report(db,topic) {
  if (topic && !db.cases.some(c=>c.topic === topic)) return {topic,total:0,cases:[],reviews:[]};
  if (topic) return {...group(db,topic), cases:db.cases.filter(c=>c.topic===topic),
    reviews:db.reviews.filter(r=>r.topic===topic)};
  const topics = [...new Set(db.cases.map(c => c.topic))].map(t => group(db,t))
    .filter(g => g.fresh || g.due)
    .sort((a,b) => Number(b.due)-Number(a.due) || b.total-a.total);
  return {confirmed:db.cases.length, reviews:db.reviews.length, signals:db.signals, topics};
}

function verifyVersion(command,version) {
  ensure(slug(version),'无效的备份编号');
  const seal = spawnSync(process.execPath,['scripts/rule-version.mjs',command,'--id',version],
    {cwd:root,encoding:'utf8',timeout:15000,windowsHide:true});
  ensure(seal.status === 0,'变更未封版、没有实际改动或文件与指定版本不符');
  if (command === 'check') return parse(seal.stdout);
}

function evaluate(row) {
  ensure(slug(row.version),'缺少有效的备份编号');
  const sets = [row.target,row.control,row.holdout];
  for (const list of sets) {
    ensure(Array.isArray(list) && list.length > 0 && list.every(id =>
      typeof id === 'string' && /^[A-Z][A-Z0-9-]{0,39}$/.test(id)), '需要目标题、正常对照题和留出题');
  }
  ensure(new Set(sets.flat()).size === sets.flat().length,'目标题、正常对照题和留出题须互不重复');
  const trial = join(dir,'trials',row.version);
  ensure(checked(join(dir,'trials'),true) && checked(trial,true) &&
    checked(join(trial,'before.json'),false) && checked(join(trial,'after.json'),false),'缺少本次前后对照文件');
  const snapshot = () => ['before','after'].map(key => digest(fs.readFileSync(join(trial,key+'.json'),'utf8')));
  const [before,after] = snapshot();
  const proc = spawnSync('pwsh',['-NoProfile','-NonInteractive','-File','scripts/Test-HarnessTrial.ps1'],
    {cwd:root,input:JSON.stringify({version:row.version,target:row.target,control:row.control,holdout:row.holdout,
      simplify:row.action === 'remove'}),encoding:'utf8',timeout:30000,windowsHide:true});
  ensure(proc.status === 0,'无法核对评测记录，请检查题号、判据和前后两份文件');
  const decision = parse(proc.stdout);
  ensure(decision.Status === (row.action === 'remove' ? 'simplified' : 'improved'),
    '未满足采纳条件，请检查退步、缺测或无改善，并撤回本次试改');
  const version = verifyVersion('check',row.version);
  ensure(row.action !== 'remove' || version.after < version.before,'没有实际精简，不能登记为删除');
  ensure(snapshot().every((value,i)=>value === [before,after][i]),'评测文件已变化，请重验');
  return {outcome:decision.Status, before, after, version};
}

function review(db,row) {
  const changing = changes.includes(row?.action);
  fields(row,['topic','rev','action','reason','evidence',...(changing ? ['version','target','control','holdout'] : [])]);
  ensure(slug(row.topic) && [...changes,'watch','keep','rollback'].includes(row.action),'复盘动作或编号无效');
  note(row.reason);
  note(row.evidence);
  const g = group(db,row.topic);
  ensure(row.rev === g.rev,'这组记录已更新，请重新查看报告');
  const result = {at:now,count:g.total,...row};
  if (changing) {
    ensure(!db.reviews.some(r=>r.version === row.version),'请为新改动使用单独的备份与对照');
    result.trial = evaluate(row);
    result.checkAfter = new Date(Date.parse(now) + 14*86400000).toISOString();
  }
  if (row.action === 'rollback') {
    const prior = db.reviews.findLast(r => r.topic === row.topic && (r.version || r.action === 'rollback'));
    ensure(prior?.version,'没有可回退的已采纳版本');
    verifyVersion('restored',prior.version);
    result.reverted = prior.version;
  }
  if (['keep','watch'].includes(row.action) && g.last?.checkAfter) {
    if (!g.due) result.checkAfter = g.last.checkAfter;
    else if (row.action === 'watch') result.checkAfter = new Date(Date.parse(now)+7*86400000).toISOString();
  }
  db.reviews.push(result);
  return result;
}

function main() {
  ensure(relative(root,fs.realpathSync(root)) === '', '请在实际项目目录运行，拒绝通过链接访问记录');
  const {values:v,positionals:[cmd,...rest]} = parseArgs({allowPositionals:true,options:{
    suite:{type:'string'},result:{type:'string'},topic:{type:'string'}}});
  ensure(!rest.length,'多余的参数');
  if (cmd === 'index' && !Object.keys(v).length) {
    const db = load();
    return [...new Set(db.cases.map(c=>c.topic))].map(topic=>{
      const {total,examples} = group(db,topic);
      return {topic,total,issue:examples.at(-1).issue};
    });
  }
  if (cmd === 'report' && !v.suite && !v.result) return report(load(),v.topic);
  if (cmd === 'signal') {
    ensure(!v.topic && suites.includes(v.suite) && ['fail','pass'].includes(v.result),'无效的套件名或结果');
    if (v.result === 'pass' && !load().signals.some(s => s.suite === v.suite && !s.recovered))
      return {status:'unchanged'};
    return update(db=>signal(db,v.suite,v.result));
  }
  ensure(!Object.keys(v).length && ['record','dismiss','review'].includes(cmd),
    '用法见 LEARNING.md。index 查旧主题，report [--topic 编号] 查看，record、dismiss、review 从标准输入读取 JSON');
  const data = parse(fs.readFileSync(0,'utf8'));
  if (cmd === 'record') return update(db=>record(db,data));
  if (cmd === 'review') {
    ensure(inHarness || ['keep','watch'].includes(data?.action),
      '仅在 Harness 项目根目录维护共享规则。当前项目仅支持 keep 和 watch。');
    return update(db=>review(db,data));
  }
  fields(data,['id','reason']);
  ensure(['environment','expected','duplicate','unconfirmed','unrelated'].includes(data.reason),'请给出排除依据分类');
  return update(db=>({status:'dismissed',suite:consume(db,data.id).suite,reason:data.reason}));
}

try { console.log(JSON.stringify(main())); }
catch (error) {
  console.error(error.code ? '记录命令或本地读写失败，请检查参数、路径和权限' : error.message);
  process.exitCode = 1;
}
