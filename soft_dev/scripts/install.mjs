// Copy this skill only. The destination project's instructions stay under its control.
import {
  cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  renameSync, rmSync,
} from 'node:fs';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

const skill = 'software-engineering';
const source = resolve(import.meta.dirname, '..', '.agents', 'skills', skill);
const usage = 'node scripts/install.mjs <已有的项目根目录> [--apply]';

function directory(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return false;
  if (entry.isSymbolicLink() || !entry.isDirectory()) {
    throw new Error(`请使用普通目录，无法接入 ${path}`);
  }
  return true;
}

function filesIn(root) {
  const files = new Map();
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const path = join(entry.parentPath, entry.name);
    if (!entry.isFile()) throw new Error(`发现链接或特殊文件，无法复制 ${path}`);
    files.set(relative(root, path), readFileSync(path));
  }
  return files;
}

function identical(expected, path) {
  const actual = filesIn(path);
  return expected.size === actual.size &&
    [...expected].every(([file, bytes]) => actual.get(file)?.equals(bytes));
}

function install(project, apply) {
  const root = resolve(project);
  if (root === parse(root).root || !directory(root)) {
    throw new Error('请指定已经存在的项目根目录。');
  }
  const agents = join(root, '.agents');
  const skills = join(agents, 'skills');
  const destination = join(skills, skill);
  const inSkill = relative(source, root);
  if (!isAbsolute(inSkill) && inSkill !== '..' && !inSkill.startsWith('..' + sep)) {
    throw new Error('请指定业务项目根目录，不能安装到技能自身内部。');
  }
  const files = filesIn(source);
  if (!files.has('SKILL.md')) throw new Error('缺少 SKILL.md，停止复制。');
  console.log(destination);
  if (directory(agents) && directory(skills) && directory(destination)) {
    if (!identical(files, destination)) {
      throw new Error('目标已有不同内容，未覆盖。请先比较两个版本。');
    }
    console.log('内容相同，无需写入。');
    return;
  }
  if (!apply) {
    console.log(`预览，将复制 ${files.size} 个文件。加 --apply 执行。不会修改 AGENTS.md。`);
    return;
  }

  mkdirSync(skills, { recursive: true });
  const stage = mkdtempSync(join(skills, '.se-install-'));
  try {
    const copy = join(stage, skill);
    cpSync(source, copy, { recursive: true, force: false, errorOnExist: true });
    if (!identical(files, copy)) throw new Error('副本与原文件不符。');
    if (directory(destination)) throw new Error('安装期间目标已出现，已停止。');
    renameSync(copy, destination);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  console.log(`已复制并核对 ${files.size} 个文件。可从新会话指明 $software-engineering。`);
}

try {
  const { values, positionals } = parseArgs({
    options: { apply: { type: 'boolean' }, help: { type: 'boolean' } },
    allowPositionals: true,
  });
  if (values.help) console.log(usage);
  else if (positionals.length !== 1 || !positionals[0].trim()) throw new Error(usage);
  else install(positionals[0], values.apply);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
