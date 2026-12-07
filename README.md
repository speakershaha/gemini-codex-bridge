English | [简体中文](README_CN.md)

# Gemini Codex Bridge

[![CI](https://github.com/speakershaha/gemini-codex-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/speakershaha/gemini-codex-bridge/actions/workflows/ci.yml)

Gemini plans and reviews. Codex carries out the assigned work. Gemini then explains what changed, what it verified, and what still needs a decision.

v2.0.1 supports two ways to run that workflow. Start with native delegation in T3 Code when both providers are available there. The standalone MCP bridge provides a local SQLite task ledger and an offline mock demo.

![Architecture](docs/images/architecture.svg)

| | Mode 1: T3 Code Native (recommended) | Mode 2: Standalone MCP Bridge |
| --- | --- | --- |
| How it runs | Gemini delegates directly to a Codex child with `delegate_task`. | Gemini calls a local MCP server, which uses the Codex SDK or a mock executor. |
| Scope | This repository ships zero-code workflow rules and checklists. File edits and command runs use T3 Code's native delegation. | Single-step, read-only text tasks on supplied material (`sandboxMode: 'read-only'`, `shell_tool: false`) for safety and quota control. |
| What to install | T3 Code and signed-in Gemini and Codex providers. | Node.js 24+ and the bridge dependencies. A Codex login is needed for real execution. |
| What to verify | Parent and child trace, exact files and checks, and the final review. | SQLite task record, execution receipt, and stored review. |
| Start here | [Native setup and smoke test](t3-code/README.md) | [Standalone installation and configuration](SETUP.md) |

## What you get

1. **Difficulty-based routing.** The Gemini template uses the models reported by T3 Code, picks an effort level for the job, and defaults to Standard speed within the agreed budget.
2. **A summary you can act on.** Gemini turns the Codex receipt into a short verdict, key changes, verification steps, and any decisions still open. Exact paths and test outcomes stay in the summary.
3. **Research skills with explicit boundaries.** Screen sources first, then draft and audit against the approved evidence. The [academic workflow](t3-code/ACADEMIC_WORKFLOW.md) and [review checklist](t3-code/REVIEW_CHECKLIST.md) ship as documentation. Third-party skills and tools are optional upstream installs.
4. **The standalone MCP bridge.** SQLite stores tasks and receipts, and deduplication prevents repeat execution. The 10-test suite covers the bridge offline. The SDK adapter in `src/sdk.mjs` uses pinned `@openai/codex-sdk@0.173.0` and adjusts CLI flags in memory, with an offline recorder test covering the effective arguments.

## Three-minute quick start

### T3 Code Native

1. Open a project in T3 Code and start a Supervised Gemini thread with a signed-in Codex provider available.
2. Add the [Gemini lead](t3-code/AGENTS.gemini.template.md) and [Codex worker](t3-code/AGENTS.codex.template.md) instructions to your project rules. Ask Gemini to call `orchestrator_capabilities` and map the available options to the tiers in the [native guide](t3-code/README.md).
3. Run the guide's paper-card smoke test. Check the completed Codex child trace and Gemini's independent calculation: **7 + 11 + 12 = 30**, **30 ÷ 3 = 10**. Live delegation uses the signed-in providers' quotas.

### Standalone MCP Bridge

From the repository root with Node.js 24 or newer:

```sh
npm ci && npm test && npm run demo
```

The demo runs a structured read-only code-review fixture through MCP. Expect `executor: mock`, `status: reviewed`, three findings (one medium and two low), and zero model tokens. See the [setup guide](SETUP.md) for Antigravity configuration and real Codex execution.

## Mode 1 T3 Code smoke test

![A delegated Codex child thread returns the paper-card table and calculations in T3 Code](docs/images/01-t3-delegation.png)

*A delegated Codex child thread returns the paper-card table and calculations in T3 Code*

![Gemini summarizes its independent verification of the paper-card results](docs/images/02-human-summary.png)

*Gemini summarizes its independent verification of the paper-card results*

## Safety, quotas and permissions

- Use Standard speed and an explicit call and retry budget. Stop on account, quota or required-setting errors and report the blocker. Account, API or billing changes need user direction.
- Use one writer per directory and separate T3-managed Git worktrees for concurrent writes. Keep the child within the agreed paths and permissions.
- Send only authorized material to each provider. Local task records can contain prompt content. Keep them private, and have a human approve research evidence and any external release.

## Credits

Native delegation is provided by [T3 Code](https://github.com/pingdotgg/t3code). The academic workflow references K-Dense's MIT-licensed `literature-review` and `scientific-writing` skills, with optional prompt refinement and regression tools. [K-Dense Scientific Agent Skills](https://github.com/K-Dense-AI/scientific-agent-skills) · [Prompt Optimizer](https://github.com/linshenkx/prompt-optimizer) · [Promptfoo](https://github.com/promptfoo/promptfoo).

Project license is [MIT](LICENSE).
