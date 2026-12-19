import { stable } from './tracer.js';

export function summary(spans) {
  const leaves = spans.filter(s => s.kind !== 'agent');
  return {
    steps: spans.length,
    llmCalls: leaves.filter(s => s.kind === 'llm').length,
    toolCalls: leaves.filter(s => s.kind === 'tool').length,
    errors: spans.filter(s => s.error).length,
    ms: Math.round(leaves.reduce((n, s) => n + (s.ms ?? 0), 0)),
    tokens: leaves.reduce((n, s) => n + (s.output?.usage?.total_tokens ?? 0), 0),
  };
}

/** Aligns two runs by step name (longest common subsequence) and reports what differs. */
export function diffRuns(a, b) {
  const same = (x, y) => x.kind === y.kind && x.name === y.name;
  const lcs = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = same(a[i], b[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(a[i], b[j])) {
      const fields = ['input', 'output', 'error'].filter(f => stable(a[i][f]) !== stable(b[j][f]));
      out.push({ status: fields.length ? 'changed' : 'same', fields, a: a[i++], b: b[j++] });
    } else if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) {
      out.push({ status: 'removed', a: a[i++] });
    } else {
      out.push({ status: 'added', b: b[j++] });
    }
  }
  return out;
}

export function tree(spans) {
  const children = new Map();
  for (const s of spans) children.set(s.parent, [...(children.get(s.parent) ?? []), s]);
  const lines = [];
  const walk = (parent, depth) => {
    for (const s of children.get(parent) ?? []) {
      lines.push(`${'  '.repeat(depth)}${s.error ? 'x' : '-'} ${s.kind}:${s.name} (${s.ms} ms)${s.error ? `  ${s.error}` : ''}`);
      walk(s.id, depth + 1);
    }
  };
  walk(null, 0);
  return lines.join('\n');
}
