import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';

const root = dirname(import.meta.dirname);
const checker = join(root,'.agents/skills/english-paper/scripts/check-latex.mjs');
const prepare = join(root,'examples/prepare-plos.mjs');
const run = (cwd,script,...argv) => spawnSync(process.execPath,[script,...argv],{cwd,encoding:'utf8',windowsHide:true});

// A file envelope tests the log checks. It is deliberately not a real rendered PDF.
const envelope = '%PDF-1.5\nexample\n%%EOF\n';
const summary = 'Output written on article.pdf (2 pages, ' + envelope.length + ' bytes).';

function workspace(t) {
  const parent = realpathSync(tmpdir());
  const dir = mkdtempSync(join(parent,'latex-trial-'));
  const cwd = join(dir,'paper');
  mkdirSync(cwd);
  t.after(() => {
    assert.equal(dirname(realpathSync(dir)),parent);
    assert.ok(basename(dir).startsWith('latex-trial-'));
    rmSync(dir,{recursive:true,maxRetries:3});
  });
  const put = (name,data) => writeFileSync(join(cwd,name),data);
  const inspect = (exit,...flags) => {
    const result = run(cwd,checker,'article.tex',...flags);
    assert.equal(result.status,exit,result.stderr+result.stdout);
    assert.equal(result.stderr,'');
    return JSON.parse(result.stdout);
  };
  put('article.tex','TeX example');
  return {dir,cwd,put,inspect};
}

test('output directory, spaces, multi-pass bibliography and inclusive timestamps', t => {
  const {cwd,put,inspect} = workspace(t);
  mkdirSync(join(cwd,'paper proof'));
  put('refs.bib','source');
  put('paper proof/article.blg','Database file #1');
  put('paper proof/article.bbl','bibliography');
  put('paper proof/article.log',summary.replace('article.pdf','paper proof/article.pdf'));
  put('paper proof/article.pdf',envelope);
  const args = ['--out','paper proof','--bib','--input','refs.bib'];
  const ok = inspect(0,...args);
  assert.equal(ok.pages,2);
  assert.equal(ok.inputCount,2);
  assert.deepEqual(ok.issues,[]);
  const future = Date.now()/1000+120;
  utimesSync(join(cwd,'refs.bib'),future,future);
  assert.deepEqual(inspect(1,...args).issues,[
    {kind:'older-than-input',file:'pdf'}, {kind:'older-than-input',file:'log'},
    {kind:'older-than-bibliography-input',file:'bbl'}
  ]);
  assert.deepEqual(inspect(0,'--out','paper proof','--bib').issues,[]);
});

test('XeTeX can report a valid page count without the PDF size', t => {
  const {put,inspect} = workspace(t);
  put('article.pdf',envelope);
  const line = 'Output written on article.pdf (1 page).';
  put('article.log','This is XeTeX, Version 3.14\n' + line);
  const out = inspect(0);
  assert.equal(out.pages,1);
  assert.equal(out.bytesChecked,false);
  put('article.log','This is pdfTeX\n' + line);
  assert.equal(inspect(1).issues[0].kind,'no-pdf-summary');
  put('article.log',summary);
  assert.equal(inspect(0).bytesChecked,true);
});

test('missing, empty and mismatched results cannot pass as a fresh PDF', t => {
  const {put,inspect} = workspace(t);
  const flags = () => inspect(1).issues.map(i => i.kind);
  assert.deepEqual(inspect(1,'--bib').issues.map(i => i.file),['pdf','log','bbl','blg']);
  put('article.pdf','');
  put('article.log','No pages of output.');
  assert.deepEqual(flags(),['empty-output','pdf-envelope','tex-error','no-pdf-summary']);
  put('article.pdf',envelope);
  put('article.log',summary.replace('article.pdf','old.pdf'));
  assert.deepEqual(flags(),['different-output']);
  put('article.log',summary);
  put('article.pdf',envelope.slice(0,-6));
  assert.deepEqual(flags(),['pdf-envelope','byte-count']);
});

test('a success summary can coexist with broken citations, glyphs, boxes and bibliography', t => {
  const {put,inspect} = workspace(t);
  const log = [
    "LaTeX Warning: Citation 'private-identifier' on page 1 undefined",
    'LaTeX Warning: There were multiply-defined labels.',
    'Missing character: There is no x in font!',
    'LaTeX Font Warning: Some font shapes were not available, defaults substituted.',
    String.raw`Overfull \hbox (8.0pt too wide)`,
    String.raw`Overfull \vbox (4.0pt too high)`,
    'Rerun to get cross-references right.',
    'Package biblatex Warning: Please (re)run Biber on the file',
    summary
  ];
  put('article.blg','Warning--empty author in private-identifier\n[127] WARN - Warning\n[184] ERROR - Error');
  put('article.bbl','bibliography');
  put('article.pdf',envelope);
  put('article.log',log.join('\r\n'));
  const out = inspect(1,'--bib');
  assert.deepEqual(out.issues.map(i => i.kind),[
    'cross-reference','cross-reference','missing-glyph','missing-glyph','overflow','overflow',
    'rerun','rerun','bibliography-warning','bibliography-warning','bibliography-error'
  ]);
  assert.deepEqual(out.issues.map(i => i.line),[1,2,3,4,5,6,7,8,1,2,3]);
  assert.ok(!JSON.stringify(out).includes('private-identifier'));
});

test('journal class warnings need review even with a valid summary, other warnings keep line numbers', t => {
  const {put,inspect} = workspace(t);
  put('article.pdf',envelope);
  const packageNotice = 'Package dependency Warning: Optional conversion disabled.';
  put('article.log',[packageNotice,'Class example Warning: Required publication details missing.',summary].join('\n'));
  const report = inspect(1);
  assert.deepEqual(report.issues,[{kind:'class-warning',file:'log',line:2}]);
  assert.deepEqual(report.otherWarningLines,[1]);
  put('article.log',[packageNotice,summary].join('\n'));
  assert.equal(inspect(0).otherWarningCount,1);
});

test('Biber output newer than the PDF still needs a TeX pass', t => {
  const {cwd,put,inspect} = workspace(t);
  put('article.pdf',envelope);
  put('article.log',summary);
  put('article.blg','INFO - OK');
  put('article.bbl','updated');
  const future = Date.now()/1000+120;
  utimesSync(join(cwd,'article.bbl'),future,future);
  assert.deepEqual(inspect(1,'--bib').issues,[{kind:'rerun-after-bibliography',file:'bbl'}]);
});

test('inputs, outputs and template assembly reject links, traversal and unknown versions', t => {
  const {dir,cwd,put} = workspace(t);
  const sibling = join(dir,'sibling');
  mkdirSync(sibling);
  symlinkSync(sibling,join(cwd,'linked'),process.platform === 'win32' ? 'junction' : 'dir');
  for (const args of [[],['wrong.md'],['../outside.tex'],['article.tex','--out','linked'],
    ['article.tex','--input','linked/source.tex'],['article.tex','--bogus']]) {
    const r = run(cwd,checker,...args);
    assert.equal(r.status,2,args.join(' '));
    assert.equal(r.stdout,'');
    assert.ok(!r.stderr.includes(dir));
  }
  mkdirSync(join(cwd,'sample'));
  put('sample/plos_latex_template.tex','unconfirmed');
  put('sample/plos2025.bst','unconfirmed');
  put('sample/preserve.tex','existing');
  for (const out of ['fresh','sample','linked/out','../out']) {
    const r = run(cwd,prepare,'sample',out);
    assert.equal(r.status,2);
    assert.ok(!r.stderr.includes(dir));
    if (out === 'fresh') assert.match(r.stderr,/publisher version/);
    if (out === 'sample') assert.match(r.stderr,/new output/);
  }
  assert.equal(readFileSync(join(cwd,'sample/preserve.tex'),'utf8'),'existing');
  assert.equal(run(cwd,checker,'--help').status,0);
});

test('sample keeps the journal break, article sections, bibliography and four navigable replies', () => {
  const read = name => readFileSync(join(root,'examples',name),'utf8');
  const body = read('research-note.tex').replace('\\input{revised.tex}',read('revised.tex'));
  assert.ok(body.includes('\\clearpage'));
  assert.ok(body.includes('\\newgeometry{'));
  assert.ok(body.includes('\\linenumbers'));
  assert.ok(body.includes('\\bibliography{sample}'));
  assert.ok(body.includes('\\cite{horowitz1998}'));
  assert.ok(!/\\(?:input|include|includegraphics)\b/.test(body));
  const headings = body.split(/\r?\n/).filter(line => line.startsWith('\\section'));
  const names = ['Abstract','Introduction','Materials and methods','Results','Discussion'];
  assert.deepEqual(headings,names.map(name => '\\section*{' + name + '}'));
  const replies = read('response.tex').split('\\item ').slice(1);
  assert.equal(replies.length,4);
  const expected = [['Results','Table~1'],['Results','Discussion'],['Abstract','Discussion'],['Materials and methods']];
  replies.forEach((reply,i) => {
    const location = reply.split('\\textit{')[1]?.split('}')[0];
    for (const target of expected[i]) assert.ok(location?.includes(target),target);
  });
});
