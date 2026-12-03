import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'offline-demo', version: '1' });
const transport = new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL('../src/server.mjs', import.meta.url))],
  env: { ...process.env, BRIDGE_EXECUTOR: 'mock', BRIDGE_STATE_DIR: mkdtempSync(join(tmpdir(), 'bridge-demo-')) }
});
async function call(name, args) {
  const reply = await client.callTool({ name, arguments: args });
  if (reply.isError) throw Error(reply.content[0].text);
  return JSON.parse(reply.content[0].text);
}
try {
  await client.connect(transport);
  const id = 'paper-cards';
  await call('plan', { id, request: 'Count three batches of cards: 7, 11 and 12.' });
  await call('amend', { id, effort: 'medium' });
  const result = await call('run', { id });
  assert.equal(result.status, 'awaiting_review');
  assert.equal(result.selection.effort, 'medium');
  const answer = JSON.parse(result.output);
  const total = [7,11,12].reduce((sum,n) => sum+n, 0);
  assert.deepEqual(answer, { batches:[7,11,12], total, average:total/3 });
  assert.equal((await call('run', { id })).receipt, result.receipt);
  await call('review', { id, note: 'Checked each batch, the sum, and the mean.' });
  const saved = await call('status', { id });
  assert.equal(saved.status, 'reviewed');
  console.log(JSON.stringify({ executor:saved.mode, status:saved.status, receipt:saved.receipt, answer, usage:saved.usage }, null, 2));
} finally { await client.close(); }
