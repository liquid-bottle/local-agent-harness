import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isUtf8 } from 'node:buffer';

// 与测试、发布和其他项目的排除词分开。配置损坏或经过链接时不能悄悄回退。
export function readOutboundPolicy() {
  try {
    const folder = join(process.cwd(),'.harness');
    const directory = lstatSync(folder,{throwIfNoEntry:false});
    if (!directory) return {};
    if (!directory.isDirectory() || relative(folder,realpathSync(folder)) !== '') throw Error();
    const file = join(folder,'outbound.local.json');
    const info = lstatSync(file,{throwIfNoEntry:false});
    if (!info) return {};
    if (!info.isFile() || info.nlink !== 1 || info.size > 65536) throw Error();
    const bytes = readFileSync(file);
    if (!isUtf8(bytes)) throw Error();
    const policy = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
    if (!Array.isArray(policy?.terms)) throw Error();
    return policy;
  } catch {
    throw new Error('当前项目的外发检查配置不可读取，请核对普通文件、路径和 JSON。');
  }
}

const rules = [
  ['凭据', /(?:gh[pousr]_|github_pat_|(?<![a-z0-9_])sk-|AKIA|xox[baprs]-)[\w-]{10,}|-----BEGIN [\w ]*PRIVATE KEY|\bBearer\s+[\w.~+\/-]{8,}/i],
  ['敏感赋值', /(?:\b(?:api[_-]?key|(?:access|refresh)[_-]?token|token|password|secret)|密钥|密码|口令)["']?\s*[:=：]\s*["']?[^\s"',}\]]+/i],
  ['本机路径', /(?:\b[a-z]:[\\/]|\/(?:Users|home|private|mnt|root|tmp|var\/folders)\/|(?<![\w.\\/-])\\\\[\w.-]+\\|(?:~|%userprofile%)\/)/i],
  ['带凭据的地址', /https?:\/\/[^\s/]+@|[?&](?:access_token|key|signature|token)=/i],
];

function normalize(value) {
  return value.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'');
}

export function outboundCheck(policy = {}, keys = []) {
  const terms = policy?.terms ?? [];
  if (!policy || typeof policy !== 'object' || Array.isArray(policy) ||
      Object.keys(policy).some(k => k !== 'terms') || (Object.hasOwn(policy,'terms') && policy.terms == null) ||
      !Array.isArray(terms) || terms.length > 256 ||
      terms.some(t => typeof t !== 'string' || !normalize(t).trim() || t.length > 256 || /[\0\r\n]/.test(t)))
    throw new Error('外发检查配置仅接受 terms 字符串列表，请核对数量、长度及空项。');
  const blocked = terms.map(t => normalize(t).trim().toLowerCase());
  const credentials = keys.filter(k => typeof k === 'string' && k.trim().length >= 6).map(k => normalize(k.trim()));
  // 只返回原因，不回显匹配值。先看原字段，再看组装后的实际文本。
  return (...values) => {
    for (const value of values) {
      if (typeof value !== 'string') continue;
      const raw = normalize(value);
      const lower = raw.toLowerCase();
      if (blocked.some(t => lower.includes(t))) return '项目排除词';
      if (credentials.some(k => raw.includes(k))) return '凭据';
      for (const [label, pattern] of rules) if (pattern.test(raw)) return label;
    }
    return null;
  };
}
