import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function rows(entries) {
  return entries.filter(entry => entry.score)
    .map(({ id, score }) => [id, score]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(rows(JSON.parse(readFileSync(0, 'utf8')))));
}
