import { isUtf8 } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { collectionFiles, moduleFiles, organize } from './collection.mjs';

const author = 'Local Agent Harness contributors';
const email = 'contributors' + '@local-agent-harness.invalid';
const allowed = [
  /^(?:AGENTS|CLAUDE|GEMINI|COLLABORATION|DISPATCH|FEATURES|HARNESS|LEARNING|README|PUBLISH)\.md$/,
  /^(?:scripts\/(?:lib\/)?|tests\/)[a-zA-Z0-9-]+(?:\.test)?\.(?:ps1|mjs)$/,
  /^\.agents\/skills\/[a-z0-9-]+\/(?:SKILL\.md|agents\/openai\.yaml)$/,
  /^(?:knowledge\/(?:README|(?:architecture|decision|lesson)\/[a-z0-9-]+)|templates\/CodexGlobal|prompts\/[a-z0-9-]+)\.md$/,
  /^(?:evals\/(?:README\.md|cases\.json)|examples\/(?:models\.example|report\.task)\.json)$/,
];
const allowedName = name => !/[\r\n]/.test(name) && allowed.some(pattern => pattern.test(name));
const ensure = (condition, message) => { if (!condition) throw new Error(message); };
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

function ordinary(path, directory = false) {
  const stat = lstatSync(path, {throwIfNoEntry:false});
  ensure(directory ? stat?.isDirectory() : stat?.isFile() && stat.nlink === 1 && stat.size <= 256 * 1024,
    '缺少文件、记录过大或路径含链接。');
}
function checkRoot(path) {
  ensure(isAbsolute(path) && relative(path, realpathSync(path)) === '', '请使用未经过链接的项目绝对路径。');
  for (let here = path; ; here = dirname(here)) {
    ordinary(here, true);
    if (dirname(here) === here) break;
  }
}
export function localText(root, name) {
  checkRoot(root);
  let here = root;
  for (const part of name.split('/').slice(0,-1)) {
    here = join(here, part);
    ordinary(here, true);
  }
  const path = join(root, name);
  ordinary(path);
  const bytes = readFileSync(path);
  ensure(isUtf8(bytes) && !bytes.includes(0), '仅接受 UTF-8 文本。');
  return bytes.toString('utf8');
}

// 只报告类别和行号，不在错误或日志中重复命中内容。
const sensitive = [
  ['本机路径', /(?:\b[a-z]:[\\/]|\/(?:home|Users|private|mnt|var\/folders)\/|\\\\[\w.-]+\\)/i],
  ['邮箱', /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i],
  ['联系方式', /(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/],
  ['凭据', /(?:gh[pousr]_|github_pat_|sk-|AKIA|xox[baprs]-)[\w-]{10,}|-----BEGIN [\w ]*PRIVATE KEY|\bBearer\s+[\w.~+\/-]{12,}/i],
  ['敏感赋值', /(?:api[_-]?key|token|password|secret|密钥|密码|口令)["']?\s*[:=：]\s*["']?[\w./+=-]{8,}/i],
  ['访问地址', /https?:\/\/[^\s/]+@|[?&](?:access_token|key|signature|token)=|\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/i],
  ['会话或设备标识', /<(?:app-context|environment_context)>|\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/i],
  ['隐藏字符', /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/],
  ['长串编码', /[a-zA-Z0-9_+=-]{56,}/],
];

function inspect(name, text, terms) {
  const lines = [name, ...text.split('\n')];
  for (const [i, original] of lines.entries()) {
    const normalized = original.normalize('NFKC').toLowerCase();
    ensure(!terms.some(t => normalized.includes(t.normalize('NFKC').toLowerCase())), '命中本地排除词，请先脱敏。');
    const line = original.normalize('NFKC');
    for (const [kind, re] of sensitive) ensure(!re.test(line), `${name} 第 ${i} 行疑似${kind}，已拦截。`);
  }
}

function render(root, name) {
  const text = localText(root, name).replaceAll('\r\n','\n').replace(/\n*$/, '\n');
  return name.startsWith('knowledge/') ? text.replace(/ · 最近复核 \d{4}-\d{2}-\d{2}$/gm, '') : text;
}

function run(cwd, bin, args, error, identity = {}, input) {
  // 子进程独立跑回归。继承外层 Node 测试上下文会让内层测试被跳过却返回成功。
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:GIT_|NODE_TEST_CONTEXT$)/i.test(k)));
  // Git 单次命令和完整回归的耗时量级不同。回归包含隔离仓库、子进程及多套测试。
  const timeout = bin === 'git' ? 300_000 : 900_000;
  const result = spawnSync(bin, args, { cwd, windowsHide:true, timeout, maxBuffer: 8388608,
    input, encoding:'utf8', env:{ ...env, ...identity, GIT_TERMINAL_PROMPT:'0', GCM_INTERACTIVE:'never' } });
  if (result.error?.code === 'ETIMEDOUT') throw new Error(error + '已超时（' + timeout/1000 + ' 秒）。');
  ensure(result.status === 0, error);
  return result.stdout;
}
const git = (dir, ...args) => run(dir, 'git', args, 'Git 操作失败，核对工作区、远端和权限。').trimEnd();

function baseline({root, checkout, remote, modules = {}}) {
  checkRoot(root);
  checkRoot(checkout);
  ordinary(join(checkout,'.git'),true);
  const separate = (a,b) => relative(a,b).startsWith('..' + sep) || isAbsolute(relative(a,b));
  ensure(separate(root,checkout) && separate(checkout,root), '公开副本必须独立。');
  for (const [id,path] of Object.entries(modules)) {
    ensure(Object.hasOwn(moduleFiles,id), '没有登记该 Harness 的发布清单。');
    checkRoot(path);
    ensure(separate(path,checkout) && separate(checkout,path), '独立来源不能是公开副本。');
  }
  ensure(relative(checkout,git(checkout,'rev-parse','--show-toplevel')) === '' &&
    git(checkout,'branch','--show-current') === 'main', '发布副本或分支有误。');
  for (const flags of [[],['--push']]) {
    const url = git(checkout,'remote','get-url',...flags,'--all','origin');
    ensure(url === remote || (isAbsolute(remote) && resolve(remote) === resolve(url)), '发布目标不匹配。');
  }
  ensure(!git(checkout,'status','--porcelain','--untracked-files=all'), '公开副本有未提交改动。');
  return git(checkout,'rev-parse','HEAD');
}
function remoteHead({checkout,remote}) {
  const ref = git(checkout,'ls-remote','--refs', remote, 'refs/heads/main');
  ensure(/^[a-f0-9]{40,64}\trefs\/heads\/main$/.test(ref), '未找到目标 main。');
  return ref.split('\t')[0];
}

function prepare(options, names) {
  const {root, checkout, remote, terms, modules = {}, collection = false} = options;
  const base = baseline(options);
  const tracked = new Set(git(checkout,'ls-files','-z').split('\0').filter(Boolean));
  const grouped = tracked.has('harness/AGENTS.md');
  const prefix = grouped || collection ? 'harness/' : '';
  const selected = Object.entries(modules);
  if (!names.length && !selected.length && !collection) {
    const files = [], skipped = [];
    for (const path of tracked) {
      if (!path.startsWith(prefix)) continue;
      const name = path.slice(prefix.length);
      if (!allowedName(name)) continue;
      try {
        if (render(root,name) !== render(checkout,path)) files.push(name);
      } catch { skipped.push(name); }
    }
    return {status:'inventory',files,skipped};
  }
  ensure(!selected.length || prefix, '请先用 --collection 整理为并列目录。');
  const sources = new Map();
  if (collection) {
    if (!grouped) organize(tracked,allowedName,checkout,sources);
    for (const name of collectionFiles) sources.set(name,[root,'templates/collection/'+name]);
  }
  for (const name of names) {
    ensure(allowedName(name), '清单以外的文件不能发布。');
    sources.set(prefix+name,[root,name]);
  }
  for (const [id,path] of selected) {
    for (const name of moduleFiles[id]) sources.set(id+'/'+name,[path,name]);
  }

  const changes = [];
  for (const name of [...sources.keys()].sort()) {
    const source = sources.get(name);
    if (!source) {
      changes.push([name,null]);
      continue;
    }
    const text = source[0] === checkout ? localText(...source).replaceAll('\r\n','\n') : render(...source);
    if (tracked.has(name) && render(checkout,name) === text) continue;
    inspect(name,text,terms);
    changes.push([name,text]);
  }
  const files = changes.map(([name]) => name);
  if (!files.length) return {status:'noop',files};
  const digestInput = [root,checkout,remote,terms,base,changes,selected,collection];
  return {status:'preview',base,files,changes,prefix,digest:digest(digestInput)};
}

function verifyStage(dir, changes) {
  const staged = git(dir,'diff','--cached','--no-renames','--name-status','-z').split('\0');
  const entries = new Map();
  for (let i = 0; i + 1 < staged.length; i += 2) entries.set(staged[i+1],staged[i]);
  ensure(entries.size === changes.length, '暂存区数量不符。');
  // 逐份核对索引里的原文。一次读完，避免搬迁时为每一个文件启动 Git。
  const requests = changes.filter(([,text]) => text !== null).map(([name]) => ':'+name+'\n').join('');
  const batch = run(dir,'git',['cat-file','--batch'],'读取暂存区失败。',{},requests);
  let offset = 0;
  for (const [name,text] of changes) {
    if (text === null) {
      ensure(entries.get(name) === 'D', '原版本路径仍在暂存区。');
      continue;
    }
    const start = batch.indexOf('\n',offset)+1;
    const header = /^[a-f0-9]+ blob (\d+)$/.exec(batch.slice(offset,start-1));
    ensure(['A','M'].includes(entries.get(name)) && header && Number(header[1]) === Buffer.byteLength(text) &&
      batch.startsWith(text+'\n',start), '暂存内容偏离预演。');
    offset = start+text.length+1;
  }
  ensure(offset === batch.length, '暂存区存在额外内容。');
  git(dir,'diff','--cached','--check');
  return git(dir,'write-tree');
}

// 预演与发布只共用摘要。每次从干净的公开基线重建，不推送工作副本里的其他分支或历史。
export function release(options, names, {publish, diff} = {}) {
  const {checkout,remote} = options;
  const {changes,prefix,...plan} = prepare(options,names);
  if (!changes) {
    ensure(!publish, '没有对应的预演。');
    return plan;
  }
  if (publish) {
    ensure(publish === plan.digest, '预演已变，请重新核对。');
    ensure(remoteHead(options) === plan.base, '远端和公开副本不一致，未发布。');
  } else if (!diff) return plan;
  const stage = mkdtempSync(join(tmpdir(),'harness-public-'));
  try {
    git(stage,'clone','--quiet','--no-local','--no-tags','--single-branch','--branch','main','--',checkout,'.');
    ensure(git(stage,'rev-parse','HEAD') === plan.base,'公开基线已改变。');
    for (const [name,text] of changes) {
      const path = join(stage,name);
      mkdirSync(dirname(path),{recursive:true});
      checkRoot(dirname(path));
      if (lstatSync(path,{throwIfNoEntry:false})) ordinary(path);
      if (text === null) rmSync(path);
      else writeFileSync(path,text);
    }
    git(stage,'add','--',...plan.files);
    const tree = verifyStage(stage,changes);
    if (!publish) return {...plan, diff:git(stage,'diff','--cached','--no-ext-diff','--no-textconv')};

    run(join(stage,prefix),'pwsh',['-NoProfile','-File','tests/Run.ps1','-Offline','-NoRecord'],'公开副本离线回归失败，未推送。');
    for (const id of Object.keys(options.modules ?? {})) {
      const suites = moduleFiles[id].filter(file => file.endsWith('.test.mjs'));
      run(join(stage,id),process.execPath,['--test',...suites],id + ' 离线回归失败，未推送。');
    }
    ensure(verifyStage(stage,changes) === tree && !git(stage,'diff','--name-only'), '测试期间文件发生变化。');
    ensure(prepare(options,names).digest === publish && remoteHead(options) === plan.base,
      '测试期间源文件或基线发生变化。');
    const identity = {GIT_AUTHOR_NAME:author,GIT_AUTHOR_EMAIL:email,GIT_COMMITTER_NAME:author,
      GIT_COMMITTER_EMAIL:email,GIT_AUTHOR_DATE:new Date().toISOString(),GIT_COMMITTER_DATE:new Date().toISOString()};
    const commit = run(stage,'git',['commit-tree',tree,'-p',plan.base,'-m',options.collection ? 'Organize independent harnesses and their entry points' : 'Update reviewed harness files'],
      '无法创建提交。',identity).trim();
    const header = git(stage,'cat-file','-p',commit).split('\n');
    ensure(header[0] === 'tree '+tree && header[1] === 'parent '+plan.base &&
      header[2].startsWith('author '+author+' <'+email+'> ') &&
      header[3].startsWith('committer '+author+' <'+email+'> ') && header[4] === '', '公开提交元数据不符。');
    ensure(git(stage,'ls-remote','--get-url',remote) === remote || isAbsolute(remote),'推送目标被重写。');
    if (options.unchanged) ensure(options.unchanged(),'本机发布设置已变化，未推送。');
    try {
      git(stage,'-c','push.followTags=false','push','--porcelain',remote,commit+':refs/heads/main');
    } catch {
      // 远端可能已接收但在回执之前断线。只读核对，不能盲目重试。
    }
    let observed;
    try { observed = remoteHead(options); }
    catch { throw new Error('推送结果不明，请先核对远端提交 ' + commit); }
    ensure(observed === commit,'远端未指向预期提交，请核对权限和分支状态。');
    // 远端已接收，后续失败仅提示修复副本，不能再生成一次发布。
    try {
      ensure(baseline(options) === plan.base, '公开副本已变化。');
      git(checkout,'fetch','--no-tags','origin','main');
      ensure(git(checkout,'rev-parse','FETCH_HEAD') === commit,'远端已变化。');
      git(checkout,'merge','--ff-only',commit);
      ensure(baseline(options) === commit,'工作副本与发布不符。');
    } catch {
      return {status:'published',commit,files:plan.files,warning:'远端已更新，公开副本需核对后快进。'};
    }
    return {status:'published',commit,files:plan.files};
  } finally {
    // Windows 上超时子进程可能短暂占用目录。清理失败不得掩盖回归错误或已推送的回执。
    try { rmSync(stage,{recursive:true,force:true,maxRetries:8,retryDelay:250}); }
    catch { console.warn('临时发布副本未完全清理，请核对临时目录中的 ' + relative(tmpdir(),stage)); }
  }
}
