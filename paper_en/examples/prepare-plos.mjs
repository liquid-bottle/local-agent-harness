import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { InputError, localFile, newDirectory, requireInput } from '../.agents/skills/english-paper/scripts/project-files.mjs';

function read(file) {
  return readFileSync(localFile(file,1024 * 1024).path,'utf8').replaceAll('\r\n','\n');
}

function templateFiles(folder) {
  const template = read(folder + '/plos_latex_template.tex');
  const style = read(folder + '/plos2025.bst');
  const required = [
    '% Version 3.8 Apr 2026',
    String.raw`\documentclass[10pt,letterpaper]{article}`,
    String.raw`\bibliographystyle{plos2025}`,
    String.raw`\begin{document}`,
    String.raw`\clearpage
\newgeometry{top=0.85in,left=1in,right=1in,footskip=0.75in}
\linenumbers`
  ];
  requireInput(required.every(line => template.includes(line))
    && style.startsWith('%% The plos2025.bst file is intended for use in PLOS submissions.'),
    'Check the publisher version and instructions. The exercise expects PLOS 3.8 and plos2025.bst.');
  return {template,style};
}

function prepare(args) {
  requireInput(args.length === 2,'Usage: node examples/prepare-plos.mjs TEMPLATE_DIR NEW_DIR');
  const [folder,target] = args;
  const out = newDirectory(target);
  const {template,style} = templateFiles(folder);
  const start = String.raw`\begin{document}`;
  const preamble = template.slice(0,template.indexOf(start));
  const marker = String.raw`\input{revised.tex}`;
  const body = read('examples/research-note.tex');
  requireInput(preamble && body.includes(start) && body.split(marker).length === 2,
    'Check the template and the exercise body.');
  const results = read('examples/revised.tex').trim();
  const files = {
    'manuscript.tex': preamble + body.replace(marker,() => results),
    'plos2025.bst': style,
    'sample.bib': read('examples/sample.bib'),
    'response.tex': read('examples/response.tex')
  };
  mkdirSync(out);
  for (const [name,text] of Object.entries(files)) writeFileSync(join(out,name),text,{flag:'wx'});
  for (const [name,text] of Object.entries({template,style})) {
    console.log(name + ' SHA-256 (LF) ' + createHash('sha256').update(text).digest('hex'));
  }
  console.log('Prepared the PLOS ONE exercise. Compile manuscript.tex and response.tex separately.');
}

try {
  prepare(process.argv.slice(2));
} catch (error) {
  console.error(error instanceof InputError ? error.message : 'Check local files, folders and permissions.');
  process.exitCode = 2;
}
