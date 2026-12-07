import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Tasks } from '../src/tasks.mjs';
import { validate } from '../src/server.mjs';
import { catalogResult, loginEnvironment, mockAnswer, sdkSettings, select, codexBinary } from '../src/executor.mjs';
import { Codex } from '../src/sdk.mjs';

const fresh = () => mkdtempSync(join(tmpdir(), 'bridge-test-'));
const remove = directory => rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
function storage(t) {
  const directory = fresh();
  const handles = [];
  t.after(() => {
    for (const tasks of handles) tasks.close();
    remove(directory);
  });
  return (options = {}) => {
    const tasks = new Tasks({ directory, ...options });
    handles.push(tasks);
    return tasks;
  };
}

async function connect(t) {
  const directory = fresh();
  const client = new Client({ name: 'bridge-test', version: '1' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/server.mjs', import.meta.url))],
    env: { BRIDGE_EXECUTOR: 'mock', BRIDGE_STATE_DIR: directory }
  });
  t.after(async () => {
    try {
      await client.close();
    } finally {
      remove(directory);
    }
  });
  await client.connect(transport);
  return client;
}

test('amend the pending task, reject changed input, reuse a reviewed receipt after restart', async t => {
  const open = storage(t);
  const tasks = open();
  const id = 'unique', request = 'Review the saved code example.';
  await tasks.plan(id,request,{effort:'low'});
  await tasks.amend(id,{effort:'medium'});
  assert.equal((await tasks.plan(id,request,{effort:'low'})).selection.effort,'medium');
  await assert.rejects(tasks.plan(id,'Other request',{}),/ID_CONFLICT/);
  const job = await tasks.run(id);
  assert.equal(job.status,'awaiting_review');
  assert.equal(job.initial.effort,'low');
  await assert.rejects(tasks.amend(id,{effort:'low'}),/ALREADY_STARTED/);
  tasks.review(id,'Checked.');
  tasks.close();
  const reopened = open();
  assert.equal((await reopened.run(id)).receipt,job.receipt);
  assert.equal(reopened.get(id).review,'Checked.');
});

test('cross-client single execution and cancellation', async t => {
  const open=storage(t), first=open(), second=open();
  for (const id of ['a','b']) await first.plan(id,'Sample.',{});
  const running=first.run('a');
  await assert.rejects(second.run('b'),/BUSY/);
  second.cancel('a');
  assert.equal((await running).status,'cancelled');
  assert.equal((await second.run('a')).status,'cancelled');
});

test('timeout is terminal, review requires a result',async t => {
  const tasks=storage(t)({timeout:15, executor:({signal})=>wait(500,undefined,{signal})});
  await tasks.plan('slow','Sample.',{});
  assert.equal((await tasks.run('slow')).status,'timeout');
  assert.throws(()=>tasks.review('slow','OK'),/NOT_AWAITING_REVIEW/);
  assert.equal((await tasks.run('slow')).status,'timeout');
});

test('mode is controlled by host; the rolling limit blocks before execution', async t => {
  const open=storage(t), mock=open();
  await mock.plan('day-limit','Sample.',{});
  const live=open({mode:'codex',executor:()=>assert.fail('unexpected execution')});
  assert.throws(()=>live.get('day-limit'),/TASK_NOT_FOUND/);
  live.db.prepare("UPDATE tasks SET mode='codex' WHERE id=?").run('day-limit');
  for (let n=0;n<6;n++) live.db.prepare("INSERT INTO tasks(id,mode,request,initial,selection,status,started) VALUES(?,'codex','sample','{}','{}','failed',?)").run('prior-'+n, Date.now());
  await assert.rejects(live.run('day-limit'),/DAILY_START_LIMIT/);
  assert.equal(live.get('day-limit').status,'planned');
});

test('account safeguards and model options fail closed', () => {
  const limits={primary:{usedPercent:20}};
  const rows=[{model:'example',isDefault:true,defaultReasoningEffort:'low',supportedReasoningEfforts:[{reasoningEffort:'low'}]}];
  assert.throws(()=>catalogResult({type:'apiKey'},limits,rows),/CHATGPT_LOGIN_REQUIRED/);
  assert.throws(()=>catalogResult({type:'chatgpt'},{},rows),/HEADROOM/);
  assert.throws(()=>catalogResult({type:'chatgpt'},{primary:{usedPercent:99}},rows),/HEADROOM/);
  const models=catalogResult({type:'chatgpt'},limits,rows);
  assert.deepEqual(select(models),{model:'example',effort:'low'});
  assert.throws(()=>select(models,{model:'unavailable'}),/MODEL_UNAVAILABLE/);
  assert.throws(()=>select(models,{effort:'unsupported'}),/EFFORT_UNAVAILABLE/);
  assert.deepEqual(loginEnvironment({PATH:'bin',OPENAI_API_KEY:'example',OPENAI_BASE_URL:'example',CODEX_API_KEY:'example'}),{PATH:'bin'});
});

test('official SDK passes the exact model, effort and login constraints to an offline recorder',async t => {
  const dir=fresh(), recorder=join(dir,'record.cjs'), captured=join(dir,'capture.json');
  t.after(() => remove(dir));
  writeFileSync(recorder,[
    "const fs=require('node:fs');",
    "const input=fs.readFileSync(0,'utf8');",
    "fs.writeFileSync(process.env.RECORDER,JSON.stringify({args:process.argv.slice(1),input}));",
    "console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'ok'}}));",
    "console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:0,output_tokens:0}}));",
    "process.exit(0);"
  ].join('\n'));
  assert.ok(codexBinary());
  const effective={model:'fixture-model',effort:'medium'};
  const {client,thread}=sdkSettings(dir,effective);
  const env={...client.env, NODE_OPTIONS:'--require '+JSON.stringify(recorder), RECORDER:captured};
  const sdk=new Codex({...client,env,codexPathOverride:process.execPath});
  assert.equal((await sdk.startThread(thread).run('Offline input.')).finalResponse,'ok');
  const {args,input}=JSON.parse(readFileSync(captured));
  assert.equal(args[args.indexOf('--model')+1],effective.model);
  assert.ok(args.some(v=>/model_reasoning_effort.*medium/.test(v)));
  assert.ok(args.some(v=>/forced_login_method.*chatgpt/.test(v)));
  assert.ok(args.includes('--ignore-user-config'));
  assert.ok(args.includes('read-only'));
  assert.ok(args.some(v=>/features\.shell_tool.*false/.test(v)));
  assert.match(input,/Offline input/);
});

test('MCP stdio completes the mock task lifecycle and reuses the receipt', async t => {
  const client = await connect(t);
  assert.deepEqual(client.getServerVersion(), { name: 'task-bridge', version: '2.0.1' });
  async function call(name, args = {}) {
    const response = await client.callTool({ name, arguments: args });
    assert.notEqual(response.isError, true, response.content[0].text);
    return JSON.parse(response.content[0].text);
  }
  const id = 'stdio-review';
  assert.equal((await call('models'))[0].model, 'mock');
  assert.equal((await call('plan', { id, request: 'Review the saved code example.' })).status, 'planned');
  assert.deepEqual((await call('amend', { id, effort: 'medium' })).selection, { model: 'mock', effort: 'medium' });
  const job = await call('run', { id });
  assert.equal(job.status, 'awaiting_review');
  assert.equal(job.selection.effort, 'medium');
  assert.ok(job.receipt);
  assert.deepEqual(JSON.parse(job.output), mockAnswer);
  assert.equal((await call('run', { id })).receipt, job.receipt);
  assert.equal((await call('status', { id })).status, 'awaiting_review');
  const note = 'Verified the findings against the fixture.';
  assert.equal((await call('review', { id, note })).status, 'reviewed');
  const saved = await call('status', { id });
  assert.equal(saved.review, note);
  assert.equal(saved.receipt, job.receipt);
});

test('validation errors are returned as MCP tool errors', async t => {
  const client = await connect(t);
  for (const [name, args, code] of [
    ['unknown', {}, 'INVALID_TOOL'],
    ['plan', { id: 'sample' }, 'MISSING_FIELD'],
    ['run', { id: 'bad/id' }, 'INVALID_FIELD'],
    ['plan', { id: 'sample', request: '   ' }, 'INVALID_FIELD'],
    ['status', { id: 'sample', extra: 'field' }, 'INVALID_FIELD'],
    ['amend', { id: 'sample' }, 'NO_SETTING']
  ]) {
    assert.throws(() => validate(name, args), { message: code });
    const result = await client.callTool({ name, arguments: args });
    assert.equal(result.isError, true);
    assert.deepEqual(result.content, [{ type: 'text', text: code }]);
  }
});

test('recover interrupts dead and stale live PIDs and unblocks execution', async t => {
  const tasks = storage(t)();
  const exited = spawnSync(process.execPath, ['-e', 'process.exit(0)']);
  assert.equal(exited.status, 0);
  assert.throws(() => process.kill(exited.pid, 0), { code: 'ESRCH' });
  const markRunning = tasks.db.prepare("UPDATE tasks SET status='running',pid=?,started=? WHERE id=?");
  for (const [id, pid, started] of [
    ['dead', exited.pid, Date.now()],
    ['stale', process.pid, Date.now() - tasks.timeout - 31000]
  ]) {
    const next = `after-${id}`;
    await tasks.plan(id, 'Simulate an interrupted execution.', {});
    await tasks.plan(next, 'Review the saved code example.', {});
    markRunning.run(pid, started, id);
    assert.equal((await tasks.run(next)).status, 'awaiting_review');
    const interrupted = tasks.get(id);
    assert.equal(interrupted.status, 'interrupted');
    assert.ok(interrupted.finished >= started);
  }
});

test('run removes job directories after success and failure', async t => {
  const tasks = storage(t)({
    executor: ({ id, directory }) => {
      writeFileSync(join(directory, 'scratch.txt'), 'Temporary work');
      if (id === 'failure') throw Error('fixture failure');
      return { output: 'completed' };
    }
  });
  for (const [id, status] of [['success', 'awaiting_review'], ['failure', 'failed']]) {
    await tasks.plan(id, 'Check job directory cleanup.', {});
    assert.equal((await tasks.run(id)).status, status);
    assert.deepEqual(readdirSync(tasks.directory).filter(name => name.startsWith('job-')), []);
  }
});
