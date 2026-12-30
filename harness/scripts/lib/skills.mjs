import { realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { skills } from './collection.mjs';
import { checkRoot, directoryExists, isFullPath, readText, stat } from './local-files.mjs';

const harness = resolve(import.meta.dirname, '../..');
const read = path => readText(path).replace(/^\uFEFF/, '');

function checkId(id) {
  if (!Object.hasOwn(skills, id)) throw new Error('请选择 ' + Object.keys(skills).join(' 或 ') + '。');
}

// 发布和读取共用独立来源。只有读取技能时才考虑项目覆盖。
export function moduleRoot(id) {
  checkId(id);
  const config = join(harness, 'harnesses.local.json');
  const sibling = join(dirname(harness), id);
  if (!stat(config)) return sibling;
  let paths;
  try { paths = JSON.parse(read(config)); }
  catch { throw new Error('请检查通用 Harness 的 harnesses.local.json。'); }
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) throw new Error('harnesses.local.json 应为目录映射。');
  if (!Object.hasOwn(paths, id)) return sibling;
  if (!isFullPath(paths[id])) throw new Error('harnesses.local.json 中 ' + id + ' 需要独立目录的绝对路径。');
  return resolve(paths[id]);
}

export function openSkill(id, project) {
  checkId(id);
  const skill = join('.agents', 'skills', skills[id]);
  // 编辑器可能用目录联接打开项目。只解析用户选定的根，根内的技能路径仍逐层检查。
  let folder = join(realpathSync(project), skill);
  let local;
  try { local = directoryExists(folder); }
  catch { throw new Error('请检查 ' + id + ' 的项目目录 ' + folder); }
  if (!local) folder = join(moduleRoot(id), skill);
  const path = join(folder, 'SKILL.md');
  let body;
  try {
    if (!local) checkRoot(folder);
    body = read(path);
  } catch { throw new Error('请检查 ' + id + ' 的入口 ' + path); }
  if (!body.trim()) throw new Error(id + ' 的入口为空 ' + path);
  return {path, body};
}
