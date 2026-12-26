import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { localText, release } from './lib/publish.mjs';
import { moduleRoot } from './resolve-skill.mjs';

function main() {
  const root = process.cwd();
  if (relative(root,join(import.meta.dirname,'..'))) throw new Error('只在 Harness 源目录运行发布工具。');
  const path = '.harness/publish.local.json';
  if (!existsSync(join(root,path))) throw new Error('未设置本机发布目标，默认关闭。');
  let config, original;
  try {
    original = localText(root,path);
    config = JSON.parse(original);
  }
  catch { throw new Error('请检查本机发布配置，拒绝链接和无效文件。'); }
  const {repository,checkout,terms,enabled,source} = config;
  if (enabled !== true || source !== root || typeof checkout !== 'string' ||
      typeof repository !== 'string' || !/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_-]+$/.test(repository) ||
      !Array.isArray(terms) || terms.some(t => typeof t !== 'string' || !t.trim())) {
    throw new Error('发布未启用、源目录不匹配或设置无效。');
  }
  const {values,positionals} = parseArgs({allowPositionals:true,
    options:{publish:{type:'string'},diff:{type:'boolean'},collection:{type:'boolean'},
      module:{type:'string',multiple:true}}});
  if (values.publish !== undefined && (values.diff || !/^[a-f0-9]{64}$/.test(values.publish))) {
    throw new Error('使用预演给出的完整摘要，发布时不加 --diff。');
  }
  const remote = 'https://github.com/' + repository + '.git';
  const ids = [...new Set(values.module ?? [])].sort();
  const modules = Object.fromEntries(ids.map(id => [id,moduleRoot(id)]));
  const settings = {root,checkout,remote,modules,collection:values.collection,terms:[...terms,repository.split('/')[0]],
    unchanged: () => localText(root,path) === original && ids.every(id => modules[id] === moduleRoot(id))};
  const {diff,...result} = release(settings,positionals,values);
  if (diff) console.log(diff);
  console.log(JSON.stringify(result));
}

try { main(); }
catch (error) {
  console.error(error.code || error instanceof TypeError ? '发布参数、文件或目录异常，请核对本机设置。' : error.message);
  process.exitCode = 1;
}
