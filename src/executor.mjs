import { Codex } from './sdk.mjs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

// Use the same native executable for account discovery and for SDK execution.
export function codexBinary() {
  const fromSdk = createRequire(import.meta.resolve('@openai/codex-sdk'));
  const fromCli = createRequire(fromSdk.resolve('@openai/codex/package.json'));
  const pkg = '@openai/codex-' + process.platform + '-' + process.arch;
  const vendor = join(dirname(fromCli.resolve(pkg + '/package.json')), 'vendor');
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
  const suffix = { win32: 'pc-windows-msvc', linux: 'unknown-linux-musl', darwin: 'apple-darwin' }[process.platform];
  const name = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const root = join(vendor, arch + '-' + suffix);
  const binary = [join(root, 'bin', name), join(root, 'codex', name)].find(existsSync);
  if (!binary) throw Error('CODEX_BINARY_MISSING');
  return binary;
}

export function loginEnvironment(source = process.env) {
  const allowed = /^(PATH|PATHEXT|SystemRoot|WINDIR|SystemDrive|TEMP|TMP|TMPDIR|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|HOMEDRIVE|HOMEPATH|ProgramFiles|ProgramData|ComSpec|USERNAME|COMPUTERNAME)$/i;
  return Object.fromEntries(Object.entries(source).filter(([name]) => allowed.test(name)));
}

export function catalogResult(account, windows, rows) {
  if (account?.type !== 'chatgpt') throw Error('CHATGPT_LOGIN_REQUIRED');
  const used = [windows?.primary?.usedPercent, windows?.secondary?.usedPercent].filter(Number.isFinite);
  if (!used.length || used.some(n => n >= 99)) throw Error('SUBSCRIPTION_HEADROOM_UNAVAILABLE');
  const result = rows.filter(row => !row.hidden).map(row => ({
    model: row.model ?? row.id, default: row.isDefault === true,
    defaultEffort: row.defaultReasoningEffort,
    efforts: (row.supportedReasoningEfforts ?? []).map(item => item.reasoningEffort).filter(e => e && e !== 'ultra')
  })).filter(row => row.model && row.efforts.length);
  if (!result.length) throw Error('NO_SUPPORTED_MODELS');
  return result;
}

export async function catalog(signal) {
  const child = spawn(codexBinary(), ['app-server', '-c', 'features.plugins=false'], {
    env: loginEnvironment(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true
  });
  const lines = createInterface({ input: child.stdout });
  const stop = () => child.kill();
  const timeout = setTimeout(stop, 15000);
  signal?.addEventListener('abort', stop, { once: true });
  let account, limits, launchError;
  const rows = [], cursors = new Set();
  child.once('error', err => { launchError = err; lines.close(); });
  child.stdin.on('error', stop);
  const send = (method, id, params) => child.stdin.write(JSON.stringify({ method, id, params }) + '\n');
  try {
    signal?.throwIfAborted();
    send('initialize', 1, { clientInfo: { name: 'task_bridge', version: '2.0.1' }, capabilities: {} });
    for await (const line of lines) {
      const msg = JSON.parse(line);
      if (msg.error) throw Error('ACCOUNT_OR_MODEL_LOOKUP_FAILED');
      if (msg.id === 1) { send('initialized'); send('account/read', 2, { refreshToken: false }); }
      if (msg.id === 2) {
        account = msg.result?.account;
        if (account?.type !== 'chatgpt') throw Error('CHATGPT_LOGIN_REQUIRED');
        send('account/rateLimits/read', 3, {});
      }
      if (msg.id === 3) { limits = msg.result.rateLimits; send('model/list', 4, { limit: 100 }); }
      if (msg.id === 4) {
        rows.push(...msg.result.data);
        const cursor = msg.result.nextCursor;
        if (!cursor) return catalogResult(account, limits, rows);
        if (cursors.has(cursor)) throw Error('MODEL_PAGINATION_ERROR');
        cursors.add(cursor); send('model/list', 4, { limit: 100, cursor });
      }
    }
    throw launchError ?? Error('ACCOUNT_LOOKUP_INTERRUPTED');
  } finally {
    clearTimeout(timeout); signal?.removeEventListener('abort', stop); lines.close(); stop();
  }
}

export function select(models, requested = {}) {
  const model = requested.model ? models.find(m => m.model === requested.model) : models.find(m => m.default);
  if (!model) throw Error('MODEL_UNAVAILABLE');
  const effort = requested.effort ?? model.defaultEffort;
  if (!model.efforts.includes(effort)) throw Error('EFFORT_UNAVAILABLE');
  return { model: model.model, effort };
}

export function sdkSettings(directory, selection) {
  return {
    client: { env: loginEnvironment(), config: {
      forced_login_method: 'chatgpt', model_provider: 'openai',
      windows: { sandbox: 'unelevated' }, features: { shell_tool: false, unified_exec: false,
        plugins: false, hooks: false, multi_agent: false, multi_agent_v2: false, skill_mcp_dependency_install: false }
    }},
    thread: { workingDirectory: directory, model: selection.model, modelReasoningEffort: selection.effort,
      sandboxMode: 'read-only', approvalPolicy: 'never', skipGitRepoCheck: true, networkAccessEnabled: false,
      webSearchMode: 'disabled' }
  };
}

export const mockModels = [{ model: 'mock', default: true, defaultEffort: 'low', efforts: ['low', 'medium'] }];
export const mockAnswer = {
  target: 'src/tasks.mjs#run',
  verdict: 'changes_requested',
  findings: [
    { id: 'F1', severity: 'medium', category: 'resource-leak', summary: 'Temporary job directory is created without cleanup in finally.' },
    { id: 'F2', severity: 'low', category: 'lifecycle', summary: 'SQLite database handle is not explicitly closed on server shutdown.' },
    { id: 'F3', severity: 'low', category: 'recovery', summary: 'PID-only liveness checks can misclassify stale locks on PID reuse.' }
  ],
  summary: { total: 3, by_severity: { high: 0, medium: 1, low: 2 } }
};
export async function execute({ mode, request, selection, directory, signal }) {
  if (mode === 'mock') {
    await wait(200, undefined, { signal });
    return { output: JSON.stringify(mockAnswer), usage: { input_tokens: 0, output_tokens: 0 } };
  }
  // Recheck account and exact settings immediately before the model call.
  select(await catalog(signal), selection);
  signal.throwIfAborted();
  const { client, thread } = sdkSettings(directory, selection);
  const codex = new Codex({ ...client, codexPathOverride: codexBinary() });
  const prompt = ['Use the supplied material to produce the requested text. Do not call tools.',
    'The original request is retained as material. Its previous model settings are historical.',
    JSON.stringify({ original_request: request }), 'Effective model and effort for this step:',
    JSON.stringify(selection)].join('\n');
  const result = await codex.startThread(thread).run(prompt, { signal });
  if (!result.finalResponse.trim()) throw Error('EMPTY_DELIVERABLE');
  return { output: result.finalResponse, usage: result.usage };
}
