import { isUtf8 } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync,
  unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';

const root = dirname(import.meta.dirname);
const limit = 256 * 1024;
const docs = new Set(['AGENTS.md','README.md','FEATURES.md','HARNESS.md','COLLABORATION.md','DISPATCH.md',
  'LEARNING.md','evals/README.md','evals/cases.json']);
const slug = s => typeof s === 'string' && s.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s)
  && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(s);
const hash = text => text === null ? null : createHash('sha256').update(text).digest('hex');
const stat = path => lstatSync(path,{throwIfNoEntry:false});

function validate(names) {
  if (!names.length || names.length > 16 || new Set(names).size !== names.length)
    throw new Error('每次只接受 1 至 16 个不同文件。');
  for (const name of names) {
    const short = /^(?:\.agents\/skills\/([^/]+)\/SKILL\.md|prompts\/([^/]+)\.md)$/.exec(name);
    if (!(docs.has(name) || (short && slug(short[1] ?? short[2]))))
      throw new Error('文件不在可备份范围内。');
  }
}

// 路径来自命令行或已重新验证的清单。读写前逐段检查，含备份目录。
function parents(name,create = false) {
  let path = root;
  for (const part of name.split('/').slice(0,-1)) {
    path = join(path,part);
    if (!stat(path)) {
      if (!create) return false;
      mkdirSync(path,{mode:0o700});
    }
    if (!stat(path).isDirectory()) throw new Error('目录异常或经过链接。');
  }
  return true;
}

function read(name,max = limit) {
  if (!parents(name)) return null;
  const file = join(root,name);
  const info = stat(file);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) throw new Error('不接受链接或特殊文件。');
  if (info.size > max) throw new Error('文件大小超过限制。');
  const bytes = readFileSync(file);
  if (!isUtf8(bytes) || bytes.includes(0)) throw new Error('只接受 UTF-8 文本。');
  return bytes.toString('utf8');
}

// 新建后不再覆盖。摘要用于检查误改，不能替代对本地文件来源的核实。
function keep(name,data) {
  parents(name,true);
  const record = JSON.stringify({data,digest:hash(JSON.stringify(data))});
  writeFileSync(join(root,name),record,{flag:'wx',mode:0o600});
}

function load(name,id) {
  const content = read(name, 100 * limit);
  if (content === null) throw new Error('缺少备份或封版记录。');
  const {data,digest} = JSON.parse(content);
  if (data.id !== id || digest !== hash(JSON.stringify(data))) throw new Error('备份校验失败。');
  return data;
}

function restore(rows,current) {
  // 先在每个目标目录备好文件，尽早发现目录写权限不足或内容冲突。
  const staged = [];
  try {
    for (const [i,{name,text,newSkill}] of rows.entries()) {
      if (hash(text) === current[i]) continue;
      parents(name,true);
      const path = join(root,name);
      const removeDir = text === null && newSkill && name.startsWith('.agents/skills/');
      if (removeDir && readdirSync(dirname(path)).some(p => p !== 'SKILL.md'))
        throw new Error('版本冲突，新增技能目录还有其他内容。');
      const temp = path + '.' + randomUUID();
      writeFileSync(temp,text ?? '',{flag:'wx',mode:stat(path)?.mode ?? 0o600});
      staged.push({path,temp,remove:text === null,removeDir});
    }
    if (rows.some(({name},i) => hash(read(name)) !== current[i]))
      throw new Error('版本冲突，已停止恢复。');
    for (const entry of staged) {
      if (entry.remove) {
        unlinkSync(entry.temp);
        entry.temp = null;
        unlinkSync(entry.path);
        if (entry.removeDir) rmdirSync(dirname(entry.path));
      } else {
        renameSync(entry.temp,entry.path);
        entry.temp = null;
      }
    }
  } finally {
    for (const {temp} of staged) if (temp) unlinkSync(temp);
  }
}

function main() {
  if (relative(root,process.cwd()) !== '') throw new Error('仅能在 Harness 自身根目录操作规则版本。');
  const {values:{id},positionals:[op,...paths]} = parseArgs({allowPositionals:true,options:{id:{type:'string'}}});
  if (!slug(id) || !['save','seal','check','restore','restored'].includes(op) || (op !== 'save' && paths.length))
    throw new Error('用法 node scripts/rule-version.mjs save|seal|check|restore|restored --id <编号>，仅 save 需附文件名。');
  const base = '.harness/versions/' + id;
  const backup = base + '.json';
  const seal = base + '.seal.json';
  if (op === 'save') {
    const names = paths.map(name => name.replaceAll('\\','/').replace(/^\.\//,''));
    validate(names);
    if (parents(seal) && stat(join(root,seal))) throw new Error('编号已封版。');
    const rows = names.map(name => ({name,text:read(name),newSkill:name.startsWith('.agents/') && !parents(name)}));
    keep(backup,{id,rows});
    return;
  }

  const data = load(backup,id);
  const {rows} = data;
  validate(rows.map(r => r.name));
  const before = rows.map(({text}) => {
    if (text !== null && (typeof text !== 'string' || text.includes('\0') || Buffer.byteLength(text) > limit))
      throw new Error('备份文本无效。');
    return hash(text);
  });
  const texts = rows.map(r => read(r.name));
  const current = texts.map(hash);
  const source = hash(JSON.stringify(data));
  if (op === 'seal') return keep(seal,{id,source,after:current});
  const sealed = load(seal,id);
  if (sealed.source !== source || !Array.isArray(sealed.after) || sealed.after.length !== rows.length ||
      sealed.after.some(d => d !== null && !/^[a-f0-9]{64}$/.test(d))) throw new Error('备份与封版记录不匹配。');
  const same = (a,b) => a.length === b.length && a.every((value,i) => value === b[i]);
  if (same(current,before)) {
    if (op === 'restore' || (op === 'restored' && !same(before,sealed.after))) return;
    throw new Error('未发现仍然生效的变更。');
  }
  // 恢复可能在两个文件之间中断。只容许已经恢复的原文与本轮候选共存。
  const resumable = op === 'restore' && current.every((v,i) => v === before[i] || v === sealed.after[i]);
  if (!same(current,sealed.after) && !resumable) throw new Error('版本冲突，未改动任何文件。');
  if (op === 'restored') throw new Error('文件尚未恢复至备份版本。');
  if (op === 'check') {
    const size = list => list.reduce((n,s) => n + Buffer.byteLength(s ?? ''),0);
    const changed = rows.filter((_,i) => before[i] !== current[i]).map(r => r.name);
    return JSON.stringify({before:size(rows.map(r => r.text)),after:size(texts),changed});
  }
  restore(rows,current);
  if (!same(rows.map(r => hash(read(r.name))),before)) throw new Error('恢复后复核失败。');
}

try {
  console.log(main() ?? '版本操作完成。');
} catch (error) {
  const reason = error.code === 'EEXIST' ? '已有记录，不能覆盖。' :
    error instanceof SyntaxError ? '备份无法解析。' : error.message;
  console.error(reason);
  process.exitCode = 1;
}
