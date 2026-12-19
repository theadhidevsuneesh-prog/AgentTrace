// Records each step of an agent run to a JSONL file, and replays recorded runs.
import { AsyncLocalStorage } from 'node:async_hooks';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SECRET_KEY = /^(authorization|api[-_]?key|password|secret|token|access[-_]?token)$/i;
const SECRET_VALUE = /\b(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g;

export function redact(value) {
  if (typeof value === 'string') return value.replace(SECRET_VALUE, '[redacted]');
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(
      ([k, v]) => [k, SECRET_KEY.test(k) ? '[redacted]' : redact(v)]));
  }
  return value;
}

/** JSON with sorted object keys, so equal inputs compare equal. */
export function stable(value) {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v) ?? 'null';
}

export function readRun(path) {
  return readFileSync(path, 'utf8').split('\n').flatMap(line => {
    try { return line ? [JSON.parse(line)] : []; } catch { return []; } // torn line after a crash
  }).sort((a, b) => a.id - b.id);
}

const signature = s => `${s.kind}\n${s.name}\n${stable(s.input)}`;

export class Tracer {
  constructor({ run = new Date().toISOString().replace(/[:.]/g, '-'), dir = 'runs', replay } = {}) {
    mkdirSync(dir, { recursive: true });
    this.path = join(dir, `${run}.jsonl`);
    this.nextId = 1;
    this.context = new AsyncLocalStorage();
    this.recorded = null;
    if (replay) {
      this.recorded = new Map();
      for (const span of readRun(replay)) {
        if (span.kind === 'agent') continue; // agent steps re-execute; their leaves are replayed
        const k = signature(span);
        this.recorded.set(k, [...(this.recorded.get(k) ?? []), span]);
      }
    }
  }

  /** Wraps one step. Nested calls become children of this span. */
  async span(kind, name, input, fn) {
    const span = { id: this.nextId++, parent: this.context.getStore() ?? null, kind, name,
      input: redact(input), start: Date.now() };
    const t0 = performance.now();
    try {
      let output;
      if (this.recorded && kind !== 'agent') {
        const match = this.recorded.get(signature(span))?.shift();
        if (!match) throw new Error(`replay miss: ${kind} "${name}" was not recorded with this input`);
        span.replayed = true;
        if (match.error) throw new Error(match.error);
        output = match.output;
      } else {
        output = await this.context.run(span.id, () => fn(input));
      }
      span.output = redact(output);
      return output;
    } catch (err) {
      span.error = redact(String(err?.message ?? err));
      throw err;
    } finally {
      span.ms = Math.round((performance.now() - t0) * 100) / 100;
      appendFileSync(this.path, `${JSON.stringify(span)}\n`);
    }
  }

  agent(name, input, fn) { return this.span('agent', name, input, fn); }
  llm(name, input, fn) { return this.span('llm', name, input, fn); }
  tool(name, input, fn) { return this.span('tool', name, input, fn); }
}
