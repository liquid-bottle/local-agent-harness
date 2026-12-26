// One population and observation window per file, with a final outcome per unit.
import { readFileSync } from 'node:fs';

const valid = new Set(['success', 'failure', 'unknown']);

export function summarize(rows) {
  if (!Array.isArray(rows)) throw new Error('需要一组已判定资格的观察。');
  const units = new Map();
  const counts = { success: 0, failure: 0, unknown: 0 };
  for (const [index, row] of rows.entries()) {
    const where = '第 ' + (index + 1) + ' 项';
    if (!row || typeof row !== 'object' || Object.keys(row).length !== 2 ||
        typeof row.unit !== 'string' || !row.unit || row.unit !== row.unit.trim() ||
        !valid.has(row.outcome)) {
      throw new Error(where + ' 需要非空文本 unit 和有效 outcome，不能含多余字段。');
    }
    if (units.has(row.unit)) {
      if (units.get(row.unit) !== row.outcome) throw new Error(where + ' 与同一单位已有结果冲突。');
      continue;
    }
    units.set(row.unit, row.outcome);
    counts[row.outcome]++;
  }
  const total = units.size;
  const observed = total - counts.unknown;
  return {
    total, duplicateRows: rows.length - total, ...counts,
    observedRate: observed ? counts.success / observed : null,
    lowerBound: total ? counts.success / total : null,
    upperBound: total ? (counts.success + counts.unknown) / total : null,
  };
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3) throw new Error('用法 node outcomes.mjs observations.json');
    let rows;
    try {
      const input = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(process.argv[2]));
      rows = JSON.parse(input);
    } catch {
      throw new Error('无法读取 UTF-8 JSON，请检查文件和格式。');
    }
    console.log(JSON.stringify(summarize(rows), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
