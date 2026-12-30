import { isUtf8 } from 'node:buffer';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, parse, relative, resolve, sep } from 'node:path';

export const textLimit = 256 * 1024;
export const stat = path => lstatSync(path, {throwIfNoEntry: false});

export function isFullPath(path) {
  // Windows 的单个前导分隔符依赖当前盘符，不能用作跨项目的配置。
  return typeof path === 'string' && !/[\0\r\n]/.test(path) && isAbsolute(path) &&
    (process.platform !== 'win32' || parse(path).root.length > 1);
}

// 仅目录确实缺失时返回 false。遇到联接或同名文件立即停止，避免切换到另一份入口。
export function directoryExists(path) {
  if (!isFullPath(path)) throw new Error('请使用完整的绝对路径。');
  const absolute = resolve(path);
  const {root} = parse(absolute);
  let current = root;
  for (const part of absolute.slice(root.length).split(sep)) {
    current = join(current, part);
    const info = stat(current);
    if (!info) return false;
    if (!info.isDirectory()) throw new Error('目录异常或路径含链接。');
  }
  return true;
}

export function checkRoot(path) {
  if (!directoryExists(path) || relative(path, realpathSync(path)) !== '') {
    throw new Error('请使用未经过链接的项目绝对路径。');
  }
}

export function checkFile(path, limit = textLimit) {
  const info = stat(path);
  if (!info?.isFile() || info.nlink !== 1) throw new Error('缺少普通文件或路径含链接。');
  if (info.size > limit) throw new Error('文件大小超过限制。');
}

// 调用方按用途核对父目录，选择字节上限，并决定是否保留 BOM。
export function readText(path, limit = textLimit) {
  checkFile(path, limit);
  const bytes = readFileSync(path);
  if (bytes.length > limit) throw new Error('文件大小超过限制。');
  if (!isUtf8(bytes) || bytes.includes(0)) throw new Error('仅接受 UTF-8 文本。');
  return bytes.toString('utf8');
}
