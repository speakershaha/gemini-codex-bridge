# Gemini leads, Codex executes in T3 Code

Use [T3 Code](https://github.com/pingdotgg/t3code) to run both models from one interface. Gemini leads the conversation, plans, performs lightweight read-only checks, reviews the result and explains it in plain language. Codex edits code and files, runs commands and tests, and returns an execution receipt. T3 Code provides the native tools. This mode needs no bridge server, SDK setup or custom glue code.

## Three-minute setup

Once your providers are installed and signed in:

1. Open a project in T3 Code. Start a **Supervised** thread with a Gemini model from your signed-in Antigravity instance. Confirm that the target environment has a signed-in Codex instance and exposes `orchestrator_capabilities` and `delegate_task`.
2. Add the role-scoped instructions from the [Gemini template](AGENTS.gemini.template.md) and [Codex template](AGENTS.codex.template.md) to the project's `AGENTS.md`. Both blocks can share one file. Merge with existing rules, or use an empty scratch project for the smoke test. Keep the two roles distinct when resolving overlaps.
3. Ask Gemini to call `orchestrator_capabilities` before its first delegation. Use that response to identify the available provider instance, model IDs and supported options. Match the workload to the table below. Put the selected model in `target.model` and supported option IDs and values in `target.options` for `delegate_task`. Follow the tool's continuation and read the child result before reviewing it. [T3 Code's upstream orchestration instructions](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/orchestrationInstructions.ts).

## Model and quota routing

The names in angle brackets are placeholders. Map them to actual models returned by `orchestrator_capabilities`. Select `<gemini-main-model>` from your signed-in Gemini provider.

| Tier | When to use it | Codex model and supported effort | Speed |
| --- | --- | --- | --- |
| Lightweight | Small deterministic work, such as the smoke test | `<fast-codex-model>`, low | Standard |
| Routine | Scoped edits, routine scripts and tests | An available routine model, medium | Standard |
| Complex | Multi-file changes, difficult debugging or design tradeoffs | `<deep-codex-model>`, high | Standard |

Use the provider's Standard setting. Where exposed, this is `serviceTier: "default"`. If the provider has no speed option, use its default and report that. Use `priority` only when the user explicitly requests urgency and the provider offers it. User-selected supported values take precedence. Ask the user to choose if a required model or option is unavailable. Each provider draws from its own account limits. On authentication or quota errors, stop and report the blocker. Switching accounts, APIs or billing requires explicit user direction.

## Smoke test

1. Paste this into the Gemini thread:

   > Use native T3 Code delegation. Three batches contain 7, 11 and 12 paper cards. Discover the available settings and delegate once to a Lightweight Codex model at Standard speed. Ask it for a three-row table, total, mean and equations. Use only these fictional inputs, with no file writes or shell commands. No retries. Read the child result, check the rows and independently recompute both values. Give me the table, a plain-language verdict and the execution receipt or child trace.

2. In the parent/child trace, check that one Codex task completed with the selected settings. A tool request alone does not show completion. If the run stopped, look for the blocker and the child status.
3. Check each row against the input. The total is **7 + 11 + 12 = 30** and the mean is **30 ÷ 3 = 10** cards per batch. As a manual check, change the mean to 9 in a copy of the output and verify that recomputing from the original inputs catches it.

For manuscript work, see the [academic workflow](ACADEMIC_WORKFLOW.md) and the [review checklist](REVIEW_CHECKLIST.md). For the original task ledger and offline demo, see the [standalone setup](../SETUP.md).
