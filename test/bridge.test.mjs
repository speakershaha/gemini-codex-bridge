import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { Tasks } from '../src/tasks.mjs';
import { catalogResult, loginEnvironment, sdkSettings, select, codexBinary } from '../src/executor.mjs';
import { Codex } from '../src/sdk.mjs';

const fresh = () => mkdtempSync(join(tmpdir(), 'bridge-test-'));
function store(t, opts={}) {
  const tasks = new Tasks({ directory: fresh(), ...opts });
  t.after(() => tasks.db.close());
  return tasks;
}

test('amend the pending task, reject changed input, reuse a reviewed receipt after restart', async t => {
  const tasks = store(t);
  const id = 'unique', request = 'Count cards.';
  await tasks.plan(id,request,{effort:'low'});
  await tasks.amend(id,{effort:'medium'});
  assert.equal((await tasks.plan(id,request,{effort:'low'})).selection.effort,'medium');
  await assert.rejects(tasks.plan(id,'Other request',{}),/ID_CONFLICT/);
  const job = await tasks.run(id);
  assert.equal(job.status,'awaiting_review');
  assert.equal(job.initial.effort,'low');
  await assert.rejects(tasks.amend(id,{effort:'low'}),/ALREADY_STARTED/);
  tasks.review(id,'Checked.');
  const reopened = store(t,{directory:tasks.directory});
  assert.equal((await reopened.run(id)).receipt,job.receipt);
  assert.equal(reopened.get(id).review,'Checked.');
});

test('cross-client single execution and cancellation', async t => {
  const first=store(t), second=store(t,{directory:first.directory});
  for (const id of ['a','b']) await first.plan(id,'Sample.',{});
  const running=first.run('a');
  await assert.rejects(second.run('b'),/BUSY/);
  second.cancel('a');
  assert.equal((await running).status,'cancelled');
  assert.equal((await second.run('a')).status,'cancelled');
});

test('timeout is terminal, review requires a result',async t => {
  const tasks=store(t,{timeout:15, executor:({signal})=>wait(500,undefined,{signal})});
  await tasks.plan('slow','Sample.',{});
  assert.equal((await tasks.run('slow')).status,'timeout');
  assert.throws(()=>tasks.review('slow','OK'),/NOT_AWAITING_REVIEW/);
  assert.equal((await tasks.run('slow')).status,'timeout');
});

test('mode is controlled by host; the rolling limit blocks before execution', async t => {
  const mock=store(t);
  await mock.plan('day-limit','Sample.',{});
  const live=store(t,{directory:mock.directory,mode:'codex',executor:()=>assert.fail('unexpected execution')});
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

test('official SDK passes the exact model, effort and login constraints to an offline recorder',async () => {
  const dir=fresh(), recorder=join(dir,'record.cjs'), captured=join(dir,'capture.json');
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
  assert.match(input,/Offline input/);
});
