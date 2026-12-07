import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'offline-demo', version: '1' });
const directory = mkdtempSync(join(tmpdir(), 'bridge-demo-'));
const transport = new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL('../src/server.mjs', import.meta.url))],
  env: { ...process.env, BRIDGE_EXECUTOR: 'mock', BRIDGE_STATE_DIR: directory }
});
async function call(name, args) {
  const reply = await client.callTool({ name, arguments: args });
  if (reply.isError) throw Error(reply.content[0].text);
  return JSON.parse(reply.content[0].text);
}
try {
  await client.connect(transport);
  const id = 'readonly-review-demo';
  await call('plan', {
    id,
    request: 'Review the saved src/tasks.mjs#run example for resource leaks, shutdown issues, and stale locks. Return findings and severity totals as JSON without editing files.'
  });
  await call('amend', { id, effort: 'medium' });
  const result = await call('run', { id });
  assert.equal(result.status, 'awaiting_review');
  assert.equal(result.selection.effort, 'medium');
  const answer = JSON.parse(result.output);
  assert.equal(answer.findings.length, 3);
  assert.equal(answer.findings.length, answer.summary.total);
  const counts = { high: 0, medium: 0, low: 0 };
  for (const { severity } of answer.findings) counts[severity]++;
  assert.deepEqual(counts, answer.summary.by_severity);
  assert.equal((await call('run', { id })).receipt, result.receipt);
  await call('review', { id, note: 'Checked all three mock findings and verified the severity totals.' });
  const saved = await call('status', { id });
  assert.equal(saved.status, 'reviewed');
  console.log(JSON.stringify({ executor:saved.mode, status:saved.status, receipt:saved.receipt, answer, usage:saved.usage }, null, 2));
} finally {
  try {
    await client.close();
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  }
}
