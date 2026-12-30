import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

export function workspace(t, label) {
  assert.match(label, /^[a-z-]+$/);
  const base = realpathSync(tmpdir());
  const prefix = 'harness-' + label + '-';
  const dir = mkdtempSync(join(base, prefix));
  t.after(() => {
    assert.equal(realpathSync(dir), dir);
    assert.equal(dirname(dir), base);
    assert.ok(basename(dir).startsWith(prefix));
    // Windows 子进程退出后，目录句柄可能短暂占用。
    rmSync(dir, {recursive: true, maxRetries: 8, retryDelay: 100});
  });
  return dir;
}

// 测试只复制列出的依赖，保留相对路径，缺少依赖时让真实入口报错。
export function copyFiles(root, ...names) {
  for (const name of names) {
    const target = join(root, name);
    mkdirSync(dirname(target), {recursive: true});
    copyFileSync(join(import.meta.dirname, '..', name), target);
  }
}
