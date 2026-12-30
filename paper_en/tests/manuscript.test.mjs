import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { bibliography, differences, scan } from '../.agents/skills/english-paper/scripts/markers.mjs';

const root = dirname(import.meta.dirname);
const script = join(root,'.agents/skills/english-paper/scripts/check-paper.mjs');
const changes = (a, b) => differences(scan(a).marks, scan(b).marks);
const flags = rows => rows.map(row => row.kind);
const run = (cwd, ...args) => spawnSync(process.execPath,[script,...args],{cwd,encoding:'utf8',windowsHide:true});

function report(exit, cwd, ...args) {
  const result = run(cwd,...args,'--json');
  assert.equal(result.status, exit, result.stderr + result.stdout);
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

function workspace(t) {
  const parent = realpathSync(tmpdir());
  const base = mkdtempSync(join(parent,'paper-fixture-'));
  const cwd = join(base,'文章 draft');
  mkdirSync(cwd);
  t.after(() => {
    assert.equal(dirname(realpathSync(base)), parent);
    assert.ok(basename(base).startsWith('paper-fixture-'));
    rmSync(base,{recursive:true,maxRetries:3});
  });
  return { cwd, base, put: (name, value) => writeFileSync(join(cwd,name),value) };
}

test('the published examples distinguish a copyedit from dropped denominators, a wrong key and a query', () => {
  const inputs = ['--before','examples/original.tex','--bib','examples/sample.bib'];
  const ok = report(0,root,'examples/revised.tex',...inputs,'--keep','requested edition');
  assert.equal(ok.keyOccurrences,1);
  assert.equal(ok.marks,8);
  const bad = report(1,root,'examples/problem.tex',...inputs);
  assert.equal(bad.issues.find(i => i.kind === 'missing-key').token,'horowitz199B');
  assert.equal(bad.issues.find(i => i.kind === 'placeholder').line,3);
  assert.equal(bad.issues.find(i => i.token === '30').before,2);
  assert.equal(bad.issues.find(i => i.token === '40').after,0);
});

test('a limit is inclusive, compounds and the possessive count once', () => {
  const draft = 'examples/abstract.txt';
  assert.equal(report(0,root,draft,'--limit','77').wordEstimate,77);
  assert.deepEqual(report(1,root,draft,'--limit','76').issues,[{kind:'word-limit', words:77, limit:76}]);
  assert.equal(scan("Readers’ first-click time fell by 2.5 seconds.").words,7);
});

test('quantities retain sign, bound, exponent, unit, percentage and precision', () => {
  for (const [a,b] of [
    ['p < .05','p = .05'],['p ≤ 0.01','p < 0.01'],['−0.4','0.4'],['2.0','2'],
    ['2e-3','2e3'],['1,250.50','1,250.05'],['5 mg','5 g'],['15%','15 percentage points'],
    ['350 ms','350 s'],['95% CI [−2.4, 0.2]','95% CI [−2.4, 2.0]']
  ]) assert.ok(changes(a,b).length > 0,a);
  assert.deepEqual(changes('p < .05, 10\\% and −4 ms','p<.05, 10% and -4ms'),[]);
});

test('swaps and missing duplicate observations are visible even when totals match', () => {
  const swap = changes('A 42\nB 25','A 25\nB 42');
  assert.equal(swap[0].kind,'order');
  assert.equal(swap[0].line,1);
  const diff = changes('12\n12\n17','12\n17\n17');
  assert.deepEqual(diff[0].beforeLines,[1,2]);
  assert.deepEqual(diff[0].afterLines,[1]);
  assert.deepEqual(diff.map(m => [m.before,m.after]),[[2,1],[1,2]]);
});

test('TeX optional arguments, escaped percent, repeated keys and ordinary comments', () => {
  const body = String.raw`8\% \citep[see][p. 12]{A,B2} % \cite{skip}
\textcite{A} \ref{tab:age} \nocite{*}
\\% \cite{skip}`;
  const parsed = scan(body,true);
  assert.deepEqual(parsed.keys.map(k => k.key),['A','B2','A']);
  assert.deepEqual(parsed.marks.map(m => m.type),['quantity','citation','citation','reference','citation']);
  assert.deepEqual(parsed.issues,[]);
  assert.ok(changes('\\autoref{fig:old}','\\autoref{fig:new}').length);
  assert.ok(changes('\\citep[p. 3]{A}','\\citep[p. 5]{A}').length);
  assert.ok(changes('\\cite{A} \\cite{A}','\\cite{A}').length);
});

test('BibTeX lookup is exact and reports the two duplicate lines, one missing key and no unused items', () => {
  const {keys} = scan('[@One-2, p. 18; @B_20].\nSee @one-2.');
  assert.deepEqual(keys.map(k => k.key),['One-2','B_20','one-2']);
  const bib = '@book{One-2,\n}\n@misc(B_20,\n)\n@inbook{One-2,\n}\n@article{other,\n}';
  const issues = bibliography(bib,keys);
  assert.deepEqual(flags(issues),['duplicate-key','missing-key']);
  assert.equal(issues[0].first,1);
  assert.equal(issues[0].line,5);
  assert.equal(issues[1].line,2);
});

test('a request to match a bibliography with no parseable keys cannot silently pass', () => {
  assert.deepEqual(flags(bibliography('@comment{Ignore,}\\n',[])),['no-citation-keys','no-bibliography-keys']);
  assert.deepEqual(flags(scan('\\cite{} \\cite{broken\n\\ref{}').issues),['citation-syntax','citation-syntax','empty-reference']);
  assert.deepEqual(flags(scan('TODO: check [citation needed] and ??').issues),['placeholder','placeholder','placeholder']);
  assert.ok(changes('10.12345/demo.abc','10.12345/demo.xyz').length);
  assert.ok(changes('[2, 6–9]','[2, 6–8]').length);
});

test('case-sensitive terms are checked in a different working directory without touching the source', t => {
  const {cwd,put} = workspace(t);
  put('原 文.md','AUC, AUC and IO');
  put('定稿.md','AUC, auc and IO');
  const out = report(1,cwd,'定稿.md','--before','原 文.md','--keep','AUC','--keep','IO');
  assert.deepEqual(out.issues,[{kind:'term',token:'AUC',before:2,after:1}]);
  assert.deepEqual(flags(report(1,cwd,'定稿.md','--keep','ROC').issues),['term']);
  assert.equal(readFileSync(join(cwd,'定稿.md'),'utf8'),'AUC, auc and IO');
  assert.deepEqual(readdirSync(cwd).sort(),['原 文.md','定稿.md'].sort());
});

test('invalid options, missing files, invalid text, oversized files and out-of-project files fail closed', t => {
  const {cwd,put,base} = workspace(t);
  put('note.txt','Three words here');
  put('paper.tex','Some text');
  put('empty.txt',' ');
  put('bad.txt', Buffer.from([0xc0,0xff]));
  put('large.md',Buffer.alloc(1024*1024+1,65));
  put('raw.txt', Buffer.from('a\0b'));
  writeFileSync(join(base,'outside.txt'),'not part of the project');
  for (const argv of [
    [],['missing.txt'],['bad.txt'],['empty.txt'],['raw.txt'],['large.md'],['../outside.txt'],
    [join(base,'outside.txt')],['note.txt','--bad'],['note.txt','--keep',' '],
    ['note.txt','--before','../outside.txt'],['note.txt','--bib','note.txt'],
    ['note.txt','--limit','1.5'],['note.txt','--limit','3','--limit','4'],['paper.tex','--limit','3']
  ]) {
    const result = run(cwd,...argv);
    assert.equal(result.status,2,JSON.stringify(argv));
    assert.equal(result.stdout,'');
    assert.ok(!result.stderr.includes(base));
  }
  assert.equal(run(cwd,'--help').status,0);
});

test('a linked directory cannot pull a file in from the next project', t => {
  const {cwd,base} = workspace(t);
  const next = join(base,'next');
  mkdirSync(next);
  writeFileSync(join(next,'a.txt'),'private');
  symlinkSync(next,join(cwd,'linked'),process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(run(cwd,'linked/a.txt').status,2);
  assert.equal(readFileSync(join(next,'a.txt'),'utf8'),'private');
});

test('counts do not certify attribution or a causal inference', () => {
  assert.deepEqual(changes('A 12, B 4','B 12, A 4'),[]);
  assert.deepEqual(changes('X tracked Y.','X caused Y.'),[]);
});

test('long lists are explicitly abbreviated and the total is retained', t => {
  const {cwd,put} = workspace(t);
  put('draft.txt','TBD\n'.repeat(90));
  const out = report(1,cwd,'draft.txt');
  assert.equal(out.issues.length,50);
  assert.equal(out.omitted,40);
  assert.equal(out.issueCount,90);
});
