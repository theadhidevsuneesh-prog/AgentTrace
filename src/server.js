// Local web viewer for recorded runs.
import http from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readRun } from './tracer.js';
import { summary, diffRuns } from './analyse.js';

const page = readFileSync(new URL('./viewer.html', import.meta.url));

export function createServer(dir = 'runs') {
  const names = () => existsSync(dir)
    ? readdirSync(dir).filter(f => f.endsWith('.jsonl')).map(f => f.slice(0, -6)).sort().reverse() : [];
  const load = name => names().includes(name) ? readRun(join(dir, `${name}.jsonl`)) : null;

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (url.pathname === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
    if (url.pathname === '/api/runs') return send(200, names().map(n => ({ name: n, ...summary(load(n)) })));
    if (url.pathname === '/api/run') {
      const run = load(url.searchParams.get('name'));
      return run ? send(200, run) : send(404, { error: 'unknown run' });
    }
    if (url.pathname === '/api/diff') {
      const a = load(url.searchParams.get('a')), b = load(url.searchParams.get('b'));
      return a && b ? send(200, diffRuns(a, b)) : send(404, { error: 'unknown run' });
    }
    send(404, { error: 'not found' });
  });
}
