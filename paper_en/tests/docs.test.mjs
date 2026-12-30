import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';

const root = dirname(import.meta.dirname);
const entry = '.agents/skills/english-paper/SKILL.md';
const read = file => readFileSync(join(root,file),'utf8');
function links(file) {
  const destinations = [];
  for (const match of read(file).matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)) {
    const [path] = match[1].split('#');
    if (!path || path.startsWith('https://')) continue;
    const target = resolve(root,dirname(file),decodeURIComponent(path));
    const name = relative(root,target);
    assert.ok(!name.startsWith('..') && !isAbsolute(name),file + ' links outside module');
    assert.ok(existsSync(target) && statSync(target).isFile(),file + ' -> ' + name);
    destinations.push(name.split(sep).join('/'));
  }
  return destinations;
}

test('the entry and reusable resources are available without a parent harness', () => {
  assert.ok(links('AGENTS.md').includes(entry));
  const reachable = new Set([entry]);
  for (const file of reachable) if (file.endsWith('.md')) for (const ref of links(file)) reachable.add(ref);
  for (const section of ['assets','references']) {
    const folder = '.agents/skills/english-paper/' + section;
    for (const name of readdirSync(join(root,folder))) assert.ok(reachable.has(folder+'/'+name),name);
  }
  for (const name of ['check-paper','check-latex']) assert.ok(reachable.has('.agents/skills/english-paper/scripts/'+name+'.mjs'));
  for (const file of ['README.md','examples/README.md','evals/README.md']) links(file);
});

test('the client prompt names the declared skill and the folder agrees', () => {
  const header = read(entry).split(/^---\s*$/m)[1];
  const name = header.match(/^name:\s*(\S+)/m)[1];
  assert.equal(name,'english-paper');
  assert.ok(header.match(/^description:\s*(.+)$/m)[1].length < 1025);
  assert.ok(read('.agents/skills/english-paper/agents/openai.yaml').includes('$'+name));
});

test('the abstract and simulated measurements agree across editable files', () => {
  const lines = read('examples/research-note.tex').replaceAll('\\%', '%');
  const abstract = read('examples/abstract.txt').trim();
  assert.ok(lines.includes(abstract));
  assert.ok(lines.includes('\\input{revised.tex}'));
  const letter = read('examples/response.tex');
  const results = read('examples/revised.tex').replaceAll('\\%','%');
  const table = lines.split('\n').filter(line => line.startsWith('Title ') && line.includes('&'));
  assert.equal(table.length,2);
  const values = table.map(r => r.split('&').slice(1).map(v => Number.parseInt(v.trim(),10)));
  assert.deepEqual(values,[[50,40,10,30,75],[50,50,0,30,60]]);
  for (const [total,observed,missing,correct,rate] of values) {
    assert.equal(observed + missing,total);
    assert.equal(correct / observed * 100,rate);
    const pair = correct + ' of ' + observed + ' (' + rate + '%)';
    for (const copy of [results,abstract]) assert.ok(copy.includes(pair),pair);
  }
  const [[total,,missing,correct,rate],[,,,,other]] = values;
  const min = correct * 100 / total - other;
  const max = (correct + missing) * 100 / total - other;
  assert.ok(lines.includes((rate - other)+' percentage points'));
  const bounds = min + ' to ' + max + ' percentage points';
  for (const copy of [lines,letter]) assert.ok(copy.includes(bounds),bounds);
  assert.equal((letter.match(/^\\item /gm) ?? []).length,4);
  assert.ok(lines.includes('no search times'));
  assert.ok(letter.includes('cannot compare search times'));
});
