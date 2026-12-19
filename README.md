# AgentTrace

A local-first flight recorder for AI agents: record every model and tool call, replay runs, and diff them. Nothing leaves your machine. No dependencies.

![AgentTrace viewer](docs/screenshot.png)

## Try it

Needs Node 22 or newer. No API key: the example uses a scripted stand-in model.

```sh
npm run example   # records two runs into ./runs
npm run view      # http://localhost:3000
npm test
node bin/agenttrace.js diff runs/1-success.jsonl runs/2-tool-failure.jsonl
```

## Instrument your agent

```js
import { Tracer } from './src/tracer.js';

const trace = new Tracer();
await trace.agent('support-bot', { question }, async () => {
  const plan = await trace.llm('plan', { messages }, input => yourModel(input));
  return trace.tool('search', { q: plan.query }, input => search(input));
});
```

Token totals are read from `output.usage.total_tokens` when your model client returns it.

## Replay

```js
const trace = new Tracer({ replay: 'runs/1-success.jsonl' });
```

Model and tool calls now return their recorded results instead of running, so you can debug the agent's own logic offline and for free. A call with an input that was never recorded fails with `replay miss`, which shows exactly where behaviour diverged.

## Limits

Redaction covers common secret field names and key formats only. It is a safety net, not a guarantee, so treat run files as sensitive. Outputs must be JSON-serialisable, streaming responses need to be collected before returning, and the viewer is meant for localhost.
