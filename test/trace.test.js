import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Tracer, readRun, redact } from '../src/tracer.js';
import { summary, diffRuns, tree } from '../src/analyse.js';
import { createServer } from '../src/server.js';

const dir = mkdtempSync(join(tmpdir(), 'at-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const agent = (t, fns) => t.agent('a', { q: 1 }, async () => {
  const x = await t.llm('plan', { b: 2, a: 1 }, fns.llm);
  return t.tool('lookup', { x }, fns.tool);
});

let calls = 0;
const live = { llm: async () => { calls++; return 'kochi'; }, tool: async () => { calls++; return 31; } };

test('records nested steps', async () => {
  const t = new Tracer({ run: 'a', dir });
  assert.equal(await agent(t, live), 31);
  const spans = readRun(t.path);
  assert.deepEqual(spans.map(s => [s.name, s.parent]), [['a', null], ['plan', 1], ['lookup', 1]]);
  assert.equal(summary(spans).llmCalls, 1);
  assert.match(tree(spans), /^- agent:a.*\n {2}- llm:plan/);
});

test('replay returns recorded results without calling anything', async () => {
  const before = calls;
  const t = new Tracer({ run: 'b', dir, replay: join(dir, 'a.jsonl') });
  assert.equal(await agent(t, live), 31);
  assert.equal(calls, before);
  await assert.rejects(t.tool('other', {}, live.tool), /replay miss/);
});

test('records errors and diffs runs', async () => {
  const t = new Tracer({ run: 'c', dir });
  await assert.rejects(agent(t, { llm: live.llm, tool: async () => { throw new Error('boom'); } }), /boom/);
  await t.tool('extra', {}, async () => 1);
  const rows = diffRuns(readRun(join(dir, 'a.jsonl')), readRun(t.path));
  assert.deepEqual(rows.map(r => r.status), ['changed', 'same', 'changed', 'added']);
  assert.ok(rows[2].fields.includes('error'));
});

test('redacts secrets and survives a torn line', async () => {
  assert.deepEqual(redact({ apiKey: 'x', note: 'key sk-abcdefghijklmnopqrstuv', total_tokens: 5 }),
    { apiKey: '[redacted]', note: 'key [redacted]', total_tokens: 5 });
  appendFileSync(join(dir, 'a.jsonl'), '{"id":9,');
  assert.equal(readRun(join(dir, 'a.jsonl')).length, 3);
});

test('viewer API serves runs and refuses other paths', async () => {
  const server = createServer(dir).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await (await fetch(`${base}/api/runs`)).json()).length, 3);
    assert.equal((await fetch(`${base}/api/run?name=a`)).status, 200);
    assert.equal((await fetch(`${base}/api/run?name=../package`)).status, 404);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
