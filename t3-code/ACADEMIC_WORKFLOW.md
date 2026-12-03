# Academic writing and review in T3 Code

Start with the [T3 Code roles and setup](README.md). A research skill supplies domain guidance. Gemini retains routing, Codex executes authorized writes and commands, and the researcher approves the evidence and any release.

## Brief the task

Write down five things: **materials, deliverable, acceptance criteria, call and retry budget, and file-write permission**. For example, supply an approved reading list, request a claim-to-source table, require a source locator per claim, cap the work at one child run with no retries, and allow writing only to a new review file. [Prompt Optimizer](https://github.com/linshenkx/prompt-optimizer) is optional for refining a sanitized brief. Keep sensitive text out of any tool or provider that lacks authorization.

## Give each stage one owner

These are project routing rules for the upstream K-Dense skills. Enable the matching skill for the current stage, even if both upstream descriptions mention citations or review writing.

| Trigger | Skill and output | Handoff |
| --- | --- | --- |
| Find or screen evidence | K-Dense [`literature-review`](https://github.com/K-Dense-AI/scientific-agent-skills/tree/main/skills/literature-review) (MIT). Record databases, queries, dates and eligibility decisions. Deduplicate search records by normalized DOI first, with bibliographic checks when the DOI is absent. Link related reports by study and trial identifiers or documented matching evidence. | Deliver a screened evidence table, source locators and separate counts for records, reports, studies and registered trials where applicable. Record inaccessible full text and unresolved matches. |
| Draft or audit a manuscript from an approved evidence set | K-Dense [`scientific-writing`](https://github.com/K-Dense-AI/scientific-agent-skills/tree/main/skills/scientific-writing) (MIT). Draft within the evidence and audit every substantive claim against its source and locator. | Flag unsupported claims and return discovery gaps to the literature stage. Keep the approved evidence table as the source of record. |

If a task spans both stages, finish screening and obtain approval of the evidence table before drafting. Run the [review checklist](REVIEW_CHECKLIST.md) against the draft or research artifact. Project authorization and T3 Code delegation rules still govern file writes, shell commands, budgets, and external requests, even if a skill offers scripts or paid integrations.

## Check before adding a skill

- Confirm the upstream owner, reviewed revision, per-skill license, dependencies and any network services. Install only the components needed for the task.
- Compare activation descriptions with installed skills. Give each activity a single owner and define what the next stage accepts. If two skills still activate for the same job, enable one for that stage.
- Check tool access and file-write authority. Keep draft and review outputs in approved locations, preserve the original inputs and route writes and shell commands through the delegated Codex worker. Review any required external access before using restricted material.

## Optional regression checks

Use [Promptfoo](https://github.com/promptfoo/promptfoo) separately to replay sanitized prompt fixtures or check captured responses. Pin the evaluation inputs, tool version and assertions. For the paper-card fixture, assert the three ordered counts, total 30 and mean 10. Include a captured response with mean 9 to check that the assertion fails. Start with deterministic checks of saved outputs. Live evaluation needs its own approved provider and budget. Treat passing checks as evidence about those fixtures only.

The skills, Prompt Optimizer and Promptfoo are upstream tools. This project includes the routing instructions and review checklist.
