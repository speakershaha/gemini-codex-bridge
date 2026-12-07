import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { Tasks } from './tasks.mjs';

const defaultDirectory = fileURLToPath(new URL('../.task-bridge', import.meta.url));
const id = { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,80}$' };
const setting = { type: 'string', pattern: '^[a-zA-Z0-9._-]{1,100}$' };
const bounded = maxLength => ({ type: 'string', minLength: 1, maxLength });
const specs = [];
function tool(name, description, properties, required) {
  specs.push({ name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false } });
}
tool('models', 'List available model and effort settings. Does not start inference.', {}, []);
tool('plan', 'Save a plan. Reuse the same id for retries. No inference.', {id,request:bounded(12000),model:setting,effort:setting}, ['id','request']);
tool('amend', 'Update the pending step before it starts.', {id,model:setting,effort:setting}, ['id']);
tool('run', 'Execute the saved task once. In codex mode this uses subscription quota.', {id}, ['id']);
tool('status', 'Read status, receipt, result, usage and review.', {id}, ['id']);
tool('cancel', 'Request cancellation. Check status until it stops.', {id}, ['id']);
tool('review', 'Record an assessment after inspecting the result. No model call.', {id,note:bounded(4000)}, ['id','note']);

export function validate(name, args) {
  const schema = specs.find(s => s.name === name)?.inputSchema;
  if (!schema || !args || typeof args !== 'object' || Array.isArray(args)) throw Error('INVALID_TOOL');
  if (schema.required.some(k => !Object.hasOwn(args,k))) throw Error('MISSING_FIELD');
  for (const [k,v] of Object.entries(args)) {
    const rule = Object.hasOwn(schema.properties,k) && schema.properties[k];
    if (!rule || typeof v !== 'string' || !v.trim() || v.length > (rule.maxLength ?? 100) ||
        (rule.pattern && !new RegExp(rule.pattern).test(v))) throw Error('INVALID_FIELD');
  }
  if (name === 'amend' && !args.model && !args.effort) throw Error('NO_SETTING');
}
export function createBridgeServer({ directory = defaultDirectory, mode, timeout } = {}) {
  const tasks = new Tasks({ directory: resolve(directory), mode, timeout });
  const server = new Server({ name: 'task-bridge', version: '2.0.1' }, { capabilities: { tools: {} } });
  let activeCalls = 0;
  let closed = false;
  server.onclose = () => {
    closed = true;
    if (!activeCalls) tasks.close();
  };
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: specs }));
  server.setRequestHandler(CallToolRequestSchema, async ({params}, extra) => {
    activeCalls++;
    try {
      const {name,arguments:args = {}} = params;
      validate(name, args);
      const {id,request,note,...settings} = args;
      tasks.recover();
      let value;
      switch (name) {
        case 'models': value = await tasks.models(extra.signal); break;
        case 'plan': value = await tasks.plan(id, request, settings, extra.signal); break;
        case 'amend': value = await tasks.amend(id, settings, extra.signal); break;
        case 'run': value = await tasks.run(id, extra.signal); break;
        case 'status': value = tasks.get(id); break;
        case 'cancel': value = tasks.cancel(id); break;
        case 'review': value = tasks.review(id, note); break;
      }
      return { content: [{ type: 'text', text: JSON.stringify(value) }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error.message }] };
    } finally {
      activeCalls--;
      if (closed && !activeCalls) tasks.close();
    }
  });
  return { server, tasks };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { server, tasks } = createBridgeServer({
    directory: process.env.BRIDGE_STATE_DIR || defaultDirectory,
    mode: process.env.BRIDGE_EXECUTOR
  });
  const transport = new StdioServerTransport();
  const shutdown = () => { void server.close(); };
  transport.onclose = () => {
    process.off('SIGINT', shutdown);
    process.off('SIGTERM', shutdown);
    process.stdin.off('end', shutdown);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  process.stdin.once('end', shutdown);
  try {
    await server.connect(transport);
  } catch (error) {
    tasks.close();
    throw error;
  }
}
