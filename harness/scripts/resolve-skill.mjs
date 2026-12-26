import { isUtf8 } from 'node:buffer';
import { lstatSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

const harness = dirname(import.meta.dirname);
export const skills = Object.freeze({
  soft_req: 'software-requirements',
  soft_dev: 'software-engineering',
  soft_insight: 'software-insight',
});

const stat = path => lstatSync(path,{throwIfNoEntry:false});
function read(path) {
  const info = stat(path);
  if (!info?.isFile() || info.size > 256 * 1024) throw new Error('缺少普通文本文件或文件过大。');
  const bytes = readFileSync(path);
  if (!isUtf8(bytes) || bytes.includes(0)) throw new Error('需要 UTF-8 文本。');
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

function checkId(id) {
  if (!Object.hasOwn(skills,id)) throw new Error('请选择 ' + Object.keys(skills).join(' 或 ') + '。');
}

// 只读通用 Harness 自己的配置。按登记名直接定位，不遍历项目的上层目录。
export function moduleRoot(id) {
  checkId(id);
  const config = join(harness,'harnesses.local.json');
  const sibling = join(dirname(harness),id);
  if (!stat(config)) return sibling;
  let paths;
  try { paths = JSON.parse(read(config)); }
  catch { throw new Error('请检查通用 Harness 的 harnesses.local.json。'); }
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) throw new Error('harnesses.local.json 应为目录映射。');
  if (!Object.hasOwn(paths,id)) return sibling;
  const path = paths[id];
  if (typeof path !== 'string' || !isAbsolute(path) || /[\r\n\0]/.test(path)) {
    throw new Error('harnesses.local.json 中 ' + id + ' 需要独立目录的绝对路径。');
  }
  return resolve(path);
}

export function openSkill(id,project) {
  checkId(id);
  const skill = join('.agents','skills',skills[id]);
  const root = stat(join(project,skill)) ? project : moduleRoot(id);
  const path = join(root,skill,'SKILL.md');
  let body;
  try { body = read(path); }
  catch { throw new Error('请检查 ' + id + ' 的入口 ' + path); }
  if (!body.trim()) throw new Error(id + ' 的入口为空 ' + path);
  return {path,body};
}

if (import.meta.main) {
  try {
    const {path,body} = openSkill(process.argv.length === 3 ? process.argv[2] : '',process.cwd());
    process.stdout.write(path + '\n\n' + body);
  } catch (error) {
    console.error(error.code ? '无法访问技能，请检查目录权限。' : error.message);
    process.exitCode = 1;
  }
}
