// Recognise only the documented, single-line forms. Never evaluate a manuscript.
const citation = /(?<cite>\\(?:[cC]ite(?:p|t|alp|alt|author|year|yearpar)?|[pP]arencite|[tT]extcite|[aA]utocite|footcite|nocite|supercite)\*?)(?![a-zA-Z])(?:[ \t]*(?:\[[^\]\n]*\][ \t]*){0,2}\{(?<keys>[^{}\n]*)\})?/;
const pointer = /\\(?:[cC]ref|[aA]utoref|eqref|pageref|ref|label)\*?[ \t]*\{(?<target>[^{}\n]*)\}/;
const pandoc = /(?<![\p{L}\p{N}_])@(?<key>[\p{L}\p{N}_]+(?:[.:+/-][\p{L}\p{N}_-]+)*)/u;
const doi = /\b10\.\d{4,9}\/[-._;()/:a-zA-Z0-9]+/;
const numbered = /\[\d+(?:\s*[,–-]\s*\d+)*\]/;
const quantity = /(?<number>(?:(?:[<>]=?|[=≈≤≥±]|\\(?:leq?|geq?|approx|pm|lt|gt)\b)\s*)?[+−-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+−-]?\d+)?(?:[ \t~]*(?:\\?%|‰|(?:[mμµn]?s|mins?|hours?|seconds?|minutes?|h|[mμµnk]?g|[cmμµnk]?m|[mμµ]?L|[kMGT]?B|[kMG]?Hz|°C|percentage points?|percent)\b))?)/;
const tokens = new RegExp(
  [citation, pointer, pandoc, doi, numbered, quantity].map(x => x.source).join('|'), 'gu'
);
const gaps = /\b(?:TODO|FIXME|TBD)\b|\[(?:citation needed|ref(?:erence)? needed|insert [^\]]*)\]|\?{2,}|\\(?:todo|missingcite)\b/ig;

function content(line, tex) {
  if (!tex) return line;
  // An even number of preceding backslashes leaves a TeX comment marker active.
  for (let i = line.indexOf('%'); i !== -1; i = line.indexOf('%', i + 1)) {
    let slash = i;
    while (slash > 0 && line[slash - 1] === '\\') slash--;
    if ((i - slash) % 2 === 0) return line.slice(0, i);
  }
  return line;
}

function inspectLine(line, n, out) {
  for (const match of line.matchAll(tokens)) {
    const { cite, keys, target, key, number } = match.groups;
    const value = match[0];
    const type = cite || key ? 'citation' : target !== undefined ? 'reference'
      : number ? 'quantity' : value.startsWith('[') ? 'brackets' : 'doi';
    const token = number
      ? number.replace(/[\s~]/g, '').replace('\\%', '%').replaceAll('−', '-')
      : type === 'doi' ? value.replace(/[.;]+$/, '') : value;
    out.marks.push({ type, token, line: n });
    if (key) out.keys.push({ key, line: n });
    if (cite) {
      const list = (keys ?? '').split(',').map(k => k.trim());
      if (list.some(k => !k || /\s|\\/.test(k))) {
        out.issues.push({ kind: 'citation-syntax', line: n, token: cite });
      } else {
        for (const k of list) {
          if (cite !== '\\nocite' || k !== '*') out.keys.push({ key: k, line: n });
        }
      }
    }
    if (target !== undefined && !target.trim()) out.issues.push({ kind: 'empty-reference', line: n });
  }
  for (const m of line.matchAll(gaps)) {
    out.issues.push({ kind: 'placeholder', line: n, token: m[0].slice(0, 40) });
  }
}

export function scan(text, tex = false) {
  const out = { marks: [], keys: [], issues: [], words: 0 };
  const lines = text.split(/\r\n?|\n/);
  for (const [i, raw] of lines.entries()) {
    const line = content(raw, tex);
    inspectLine(line, i + 1, out);
    out.words += (line.match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+|(?<=\d)[.,]\d+)*/gu) ?? []).length;
  }
  return out;
}

export function bibliography(text, citations) {
  const known = new Map();
  const issues = [];
  for (const [i, line] of text.split(/\r\n?|\n/).entries()) {
    const head = /^\s*@([a-z]+)\s*[{(]\s*([^\s,{}()]+)\s*,/i.exec(line);
    if (!head || /^(?:string|preamble|comment)$/i.test(head[1])) continue;
    const key = head[2];
    if (known.has(key)) issues.push({ kind: 'duplicate-key', file: 'bib', token: key, line: i + 1, first: known.get(key) });
    else known.set(key, i + 1);
  }
  if (!citations.length) issues.push({ kind: 'no-citation-keys' });
  if (!known.size) issues.push({ kind: 'no-bibliography-keys', file: 'bib' });
  for (const { key, line } of citations) {
    if (!known.has(key)) issues.push({ kind: 'missing-key', token: key, line });
  }
  return issues;
}

const id = m => m.type + ':' + m.token;
function counts(marks) {
  const map = new Map();
  for (const m of marks) {
    const key = id(m);
    if (!map.has(key)) map.set(key, { type: m.type, token: m.token, lines: [] });
    map.get(key).lines.push(m.line);
  }
  return map;
}

// Retain repeated occurrences. Identical totals can hide a swap or a dropped citation.
export function differences(before, after) {
  const a = counts(before), b = counts(after);
  const issues = [];
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    const oldLines = a.get(key)?.lines ?? [];
    const newLines = b.get(key)?.lines ?? [];
    if (oldLines.length === newLines.length) continue;
    const { type, token } = a.get(key) ?? b.get(key);
    issues.push({ kind: 'count', type, token, before: oldLines.length, after: newLines.length,
      beforeLines: oldLines.slice(0, 6), afterLines: newLines.slice(0, 6) });
  }
  if (!issues.length) {
    const i = after.findIndex((mark, i) => id(mark) !== id(before[i]));
    if (i >= 0) issues.push({ kind: 'order', beforeLine: before[i].line, line: after[i].line,
      was: before[i].token, token: after[i].token });
  }
  return issues;
}
