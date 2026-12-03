import { registerHooks } from 'node:module';

// The pinned npm SDK launches "exec --experimental-json". The CLI accepts
// "--json --ignore-user-config" so an execution can keep ChatGPT login without
// inheriting user-defined MCP services. Adapt just this argument list in memory.
const url = import.meta.resolve('@openai/codex-sdk');
const original = 'const commandArgs = ["exec", "--experimental-json"];';
const isolated = 'const commandArgs = ["exec", "--json", "--ignore-user-config", "--ignore-rules", "--ephemeral"];';
const hook = registerHooks({
  load(target, context, next) {
    const loaded = next(target, context);
    if (target !== url) return loaded;
    const source = typeof loaded.source === 'string' ? loaded.source : Buffer.from(loaded.source).toString('utf8');
    if (source.split(original).length !== 2) throw Error('UNRECOGNIZED_CODEX_SDK: verify CLI flags before upgrading.');
    return { ...loaded, source: source.replace(original, isolated) };
  }
});
let sdk;
try { sdk = await import('@openai/codex-sdk'); }
finally { hook.deregister(); }
export const Codex = sdk.Codex;
