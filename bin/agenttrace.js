#!/usr/bin/env node
import { readRun } from '../src/tracer.js';
import { summary, diffRuns, tree } from '../src/analyse.js';
import { createServer } from '../src/server.js';

const [command, ...args] = process.argv.slice(2);
const usage = `usage:
  agenttrace show <run.jsonl>
  agenttrace diff <a.jsonl> <b.jsonl>
  agenttrace serve [runs-dir]`;

if (command === 'show' && args[0]) {
  const spans = readRun(args[0]);
  console.log(tree(spans));
  console.log(summary(spans));
} else if (command === 'diff' && args[1]) {
  const marks = { same: ' ', changed: '~', added: '+', removed: '-' };
  for (const row of diffRuns(readRun(args[0]), readRun(args[1]))) {
    const s = row.b ?? row.a;
    console.log(`${marks[row.status]} ${s.kind}:${s.name}${row.fields?.length ? `  (${row.fields.join(', ')})` : ''}`);
  }
} else if (command === 'serve') {
  const port = Number(process.env.PORT ?? 3000);
  createServer(args[0] ?? 'runs').listen(port, '127.0.0.1', () => console.log(`AgentTrace: http://localhost:${port}`));
} else {
  console.log(usage);
  process.exitCode = 1;
}
