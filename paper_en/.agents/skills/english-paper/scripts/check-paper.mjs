import { isUtf8 } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { InputError, localFile, requireInput } from './project-files.mjs';
import { parseArgs } from 'node:util';
import { bibliography, differences, scan } from './markers.mjs';

const usage = [
  'node check-paper.mjs DRAFT [--before ORIGINAL] [--bib LIBRARY] [--limit N] [--keep TEXT] [--json]',
  'Run at the paper project root with relative UTF-8 files (.txt, .md, .tex, .bib).',
  'Use --limit only on a plain English excerpt. Repeat --keep for literal terms.',
  '0 no mechanical flags, 1 review flags, 2 invalid input. No semantic or source verification.'
].join('\n');

function read(name, bib = false) {
  const ext = extname(name).toLowerCase();
  requireInput(bib ? ext === '.bib' : ['.txt', '.tex', '.md'].includes(ext), 'Unsupported file type.');
  const {path} = localFile(name,1024 * 1024);
  const bytes = readFileSync(path);
  requireInput(isUtf8(bytes) && !bytes.includes(0), 'Expected UTF-8 text.');
  const text = bytes.toString('utf8').replace(/^\uFEFF/, '');
  requireInput(text.trim(), 'File is empty.');
  return text;
}

function settings(args) {
  const options = {
    before: { type: 'string' }, bib: { type: 'string' }, limit: { type: 'string' },
    keep: { type: 'string', multiple: true }, json: { type: 'boolean' }, help: { type: 'boolean' }
  };
  const { values, positionals } = parseArgs({ args, options, allowPositionals: true });
  for (const flag of ['before', 'bib', 'limit', 'json', 'help']) {
    requireInput(args.filter(arg => arg.split('=')[0] === '--' + flag).length <= 1, 'Duplicate option.');
  }
  if (values.help) return { help: true };
  requireInput(positionals.length === 1, 'Supply one draft.');
  for (const flag of ['before', 'bib']) {
    requireInput(values[flag] === undefined || values[flag].trim(), 'Missing file name.');
  }
  if (values.limit !== undefined) {
    requireInput(/^[1-9]\d{0,6}$/.test(values.limit), 'Use a positive integer word limit.');
    requireInput(!/\.tex$/i.test(positionals[0]), 'For a word limit, use plain text without TeX markup.');
  }
  const terms = [...new Set(values.keep ?? [])];
  requireInput(terms.length <= 32 && terms.every(t => t.trim() && t.length <= 256 && !/[\r\n]/.test(t)),
    'Use up to 32 nonempty single-line terms, at most 256 characters each.');
  return { ...values, terms, draft: positionals[0] };
}

function occurrences(text, term) {
  let count = 0;
  for (let i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + term.length)) count++;
  return count;
}

function inspect(options) {
  const draft = read(options.draft);
  const current = scan(draft, /\.tex$/i.test(options.draft));
  const issues = [...current.issues];
  const original = options.before && read(options.before);
  if (original) {
    const base = scan(original, /\.tex$/i.test(options.before));
    issues.push(...differences(base.marks, current.marks));
  }
  for (const term of options.terms) {
    const before = original ? occurrences(original, term) : null;
    const after = occurrences(draft, term);
    if (!after || (original && before !== after)) issues.push({ kind: 'term', token: term, before, after });
  }
  if (options.bib) issues.push(...bibliography(read(options.bib, true), current.keys));
  if (options.limit) {
    requireInput(current.words > 0, 'No words to count in this excerpt.');
    if (current.words > Number(options.limit)) {
      issues.push({ kind: 'word-limit', words: current.words, limit: Number(options.limit) });
    }
  }
  return {
    status: issues.length ? 'review' : 'unflagged',
    checks: { comparison: Boolean(original), bibliography: Boolean(options.bib),
      limit: options.limit ? Number(options.limit) : null, terms: options.terms.length },
    wordEstimate: current.words, marks: current.marks.length, keyOccurrences: current.keys.length,
    issueCount: issues.length, issues: issues.slice(0, 50), omitted: Math.max(0, issues.length - 50),
    scope: 'Mechanical checks only. Verify meaning, attribution and submission rules separately.'
  };
}

function human(report) {
  const lines = [
    report.status + ' | words (estimate) ' + report.wordEstimate + ' | markers ' + report.marks
      + ' | citation keys ' + report.keyOccurrences + ' | flags ' + report.issueCount
  ];
  for (const { kind, ...item } of report.issues) lines.push(kind + ' ' + JSON.stringify(item));
  if (report.omitted) lines.push('More flags omitted: ' + report.omitted);
  return [...lines, report.scope].join('\n');
}

try {
  const opts = settings(process.argv.slice(2));
  if (opts.help) {
    console.log(usage);
  } else {
    const report = inspect(opts);
    console.log(opts.json ? JSON.stringify(report) : human(report));
    process.exitCode = report.issueCount ? 1 : 0;
  }
} catch (error) {
  console.error(error instanceof InputError ? error.message : 'Check arguments, file names and permissions.');
  console.error(usage);
  process.exitCode = 2;
}
