// A small agent with a scripted stand-in model, so it runs without any API key.
// Records two runs: a good one, then one where a tool fails.
import { Tracer } from '../src/tracer.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fakeModel({ messages }) {
  await sleep(40);
  const last = messages.at(-1);
  const content = last.role === 'user' ? { tool: 'get_weather', city: 'Kochi' }
    : last.content.error ? 'Sorry, the weather service is unavailable.'
    : `It is ${last.content.temp} °C and ${last.content.sky} in Kochi.`;
  return { content, usage: { total_tokens: 20 + JSON.stringify(messages).length / 4 | 0 } };
}

async function agent(trace, question, weather) {
  return trace.agent('weather-agent', { question }, async () => {
    const messages = [{ role: 'user', content: question }];
    const plan = await trace.llm('plan', { messages: [...messages] }, fakeModel);
    let result;
    try {
      result = await trace.tool(plan.content.tool, { city: plan.content.city }, weather);
    } catch (err) {
      result = { error: err.message };
    }
    messages.push({ role: 'tool', content: result });
    return (await trace.llm('answer', { messages }, fakeModel)).content;
  });
}

const question = 'What is the weather in Kochi?';
console.log(await agent(new Tracer({ run: '1-success' }), question,
  async () => { await sleep(60); return { temp: 31, sky: 'humid' }; }));
console.log(await agent(new Tracer({ run: '2-tool-failure' }), question,
  async () => { await sleep(90); throw new Error('503 from weather API'); }));
