import { lstatSync } from 'node:fs';
import { join, win32 } from 'node:path';

export class InputError extends Error {}

export function requireInput(ok, message) {
  if (!ok) throw new InputError(message);
}

// Every component is relative to the paper project. Reject links even inside it.
function components(name) {
  const parts = name.split(/[\\/]/).filter(part => part !== '.');
  requireInput(!win32.isAbsolute(name) && !/[:\x00-\x1f]/.test(name) && parts.length
    && parts.every(part => part && part !== '..' && !/[. ]$/.test(part)),
    'Use a relative path under the current project.');
  return parts;
}

function location(name) {
  const parts = components(name);
  const leaf = parts.pop();
  let parent = process.cwd();
  for (const part of parts) {
    parent = join(parent,part);
    requireInput(lstatSync(parent).isDirectory(),'Directory links are not supported.');
  }
  return join(parent,leaf);
}

export function localFile(name, maxBytes) {
  const path = location(name);
  const info = lstatSync(path);
  requireInput(info.isFile() && info.nlink === 1,'Use a regular file without links.');
  requireInput(info.size <= maxBytes,'File exceeds size limit.');
  return {path, info};
}

export function newDirectory(name) {
  const path = location(name);
  requireInput(!lstatSync(path,{throwIfNoEntry:false}),'Choose a new output directory.');
  return path;
}
