import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { InputError, localFile, requireInput } from './project-files.mjs';

const help = [
  'node check-latex.mjs PAPER.tex [--bib] [--input FILE ...] [--out DIR]',
  'Read a completed local build. Use --bib for BibTeX or Biber and repeat --input for dependencies.',
  '0 no targeted issues, 1 review the build, 2 invalid or inaccessible input. No compilation or upload.'
].join('\n');
const MiB = 1024 * 1024;
const checks = [
  ['class-warning', /^Class \S+ Warning:/i],
  ['tex-error', /^!|^.*:\d+:\s*(?:.*Error:|Undefined control sequence)|Emergency stop|Fatal error occurred|No pages of output/i],
  ['missing-glyph', /Missing character:|Font shape .* undefined|Some font shapes were not available/i],
  ['overflow', /Overfull \\[hv]box/],
  ['cross-reference', /(?:Citation|Reference)\s+.*undefined|undefined (?:references|citations)|multiply[- ]defined|Label\(s\) may have changed/i],
  ['rerun', /Rerun to get|please \(?re\)?run (?:Biber|BibTeX|LaTeX)|rerun LaTeX/i]
];

function scanLog(text, rules, kind, report, otherWarnings) {
  const rows = text.split(/\r?\n/);
  for (const [index,row] of rows.entries()) {
    const rule = rules.find(([,pattern]) => pattern.test(row));
    if (rule) report(rule[0],kind,index + 1);
    else if (otherWarnings && /\bWarning:/i.test(row)) otherWarnings.push(index + 1);
  }
}

function inspect(args) {
  const {values,positionals} = parseArgs({args,allowPositionals:true,options:{
    bib:{type:'boolean'},input:{type:'string',multiple:true},out:{type:'string'}
  }});
  const [main] = positionals;
  requireInput(positionals.length === 1 && /\.tex$/i.test(main),'Specify one main TeX file.');
  const stem = main.slice(0,-4);
  const base = values.out === undefined ? stem : values.out + '/' + basename(stem);
  const inputs = [main,...(values.input ?? [])];
  const modified = inputs.map(name => localFile(name,256 * MiB).info.mtimeMs);
  const newest = Math.max(...modified);
  const otherWarnings = [];
  const issues = [];
  const report = (kind,file,line) => issues.push({kind,file,line});
  function output(ext,max) {
    try {
      const file = localFile(base + '.' + ext,max);
      if (!file.info.size) report('empty-output',ext);
      return file;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      report('missing-output',ext);
    }
  }

  const pdf = output('pdf',256 * MiB);
  const log = output('log',16 * MiB);
  let pages = null;
  let bytesChecked = false;
  if (pdf) {
    if (pdf.info.mtimeMs < newest) report('older-than-input','pdf');
    const bytes = readFileSync(pdf.path);
    if (bytes.subarray(0,5).toString() !== '%PDF-' || !bytes.subarray(-1024).includes('%%EOF')) {
      report('pdf-envelope','pdf');
    }
  }
  if (log) {
    if (log.info.mtimeMs < newest) report('older-than-input','log');
    const text = readFileSync(log.path,'utf8');
    scanLog(text,checks,'log',report,otherWarnings);
    // XeTeX normally reports the page count without a byte count.
    const line = text.match(/Output written on (.+?) \((\d+) pages?(?:,\s*([\d,]+) bytes)?\)\./s);
    if (!line || (!line[3] && !/^This is XeTeX\b/m.test(text))) {
      report('no-pdf-summary','log');
    } else {
      const name = line[1].replace(/["\r\n]/g,'').split(/[\\/]/).at(-1);
      pages = Number(line[2]);
      if (!pages || name !== basename(stem) + '.pdf') report('different-output','log');
      if (pdf && line[3]) {
        bytesChecked = true;
        if (pdf.info.size !== Number(line[3].replaceAll(',',''))) report('byte-count','pdf');
      }
    }
  }
  if (values.bib) {
    const bbl = output('bbl',16 * MiB);
    const blg = output('blg',16 * MiB);
    if (bbl && inputs.some((name,i) => /\.(?:bib|bst|bbx|cbx)$/i.test(name) && modified[i] > bbl.info.mtimeMs)) {
      report('older-than-bibliography-input','bbl');
    }
    if (bbl && pdf && bbl.info.mtimeMs > pdf.info.mtimeMs) report('rerun-after-bibliography','bbl');
    if (blg) scanLog(readFileSync(blg.path,'utf8'),[
      ['bibliography-warning',/Warning--|\bWARN\s+-/i],
      ['bibliography-error',/\bERROR\s+-|There (?:was|were) \d+ error message|I couldn't open/i]
    ],'blg',report);
  }
  return {status:issues.length ? 'review' : 'ok',pages,bytesChecked,inputCount:inputs.length,
    issueCount:issues.length,issues:issues.slice(0,50),
    otherWarningCount:otherWarnings.length,otherWarningLines:otherWarnings.slice(0,50),
    scope:'Selected log checks and file metadata only. Verify dependencies, warnings and rendered pages.'};
}

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(help);
  else {
    const report = inspect(args);
    console.log(JSON.stringify(report));
    process.exitCode = report.issueCount ? 1 : 0;
  }
} catch (error) {
  console.error(error instanceof InputError ? error.message : 'Check arguments, file names and permissions.');
  console.error(help);
  process.exitCode = 2;
}
