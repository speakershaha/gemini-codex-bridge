[English](README.md) | 简体中文

# Gemini Codex Bridge

[![CI](https://github.com/speakershaha/gemini-codex-bridge/actions/workflows/ci.yml/badge.svg)](https://github.com/speakershaha/gemini-codex-bridge/actions/workflows/ci.yml)

把任务交给 Gemini，由它先明确交付物和验收标准，再让 Codex 执行。Codex 交回结果和回执后，Gemini 逐项核对，用好懂的话说明改了什么、怎么验证、还有什么要你决定。

v2.0.1 提供两种协作方式。有 T3 Code 和已登录的 Gemini、Codex 时，推荐用原生委派。独立 MCP 桥接服务提供本地 SQLite 任务账本、任务去重、离线模拟演示和 10 项自动测试。

![Architecture](docs/images/architecture.svg)

| | 模式一：T3 Code 原生委派（推荐） | 模式二：独立 MCP 桥接 |
| --- | --- | --- |
| 怎么执行 | Gemini 通过 `delegate_task` 把任务交给 Codex 子线程。 | Gemini 调用本地 MCP 服务，由 Codex SDK 或模拟执行器执行。 |
| 能做什么 | 本仓库提供零代码工作流规则和检查清单。编辑文件和执行命令由 T3 Code 原生委派完成。 | 为控制权限与额度，服务只处理基于所提供材料的单步只读文本任务（`sandboxMode: 'read-only'`、`shell_tool: false`）。 |
| 需要什么 | T3 Code，以及已登录的 Gemini 和 Codex。 | Node.js 24+ 与仓库依赖，真实执行还需登录 Codex。 |
| 怎么验收 | 看主、子线程记录、具体文件和实际测试，再读 Gemini 的验收结论。 | 查 SQLite 任务记录、执行回执和保存的审核意见。 |
| 从哪里开始 | [原生配置和烟雾测试](t3-code/README.md) | [独立服务安装与配置](SETUP.md) |

## 三分钟上手

### T3 Code 原生委派

1. 打开项目，新建 **Supervised** 模式的 Gemini 主线程，确认 Codex 已登录。
2. 将 [Gemini 主线程规则](t3-code/AGENTS.gemini.template.md) 和 [Codex 执行规则](t3-code/AGENTS.codex.template.md) 合入项目规则。先调用 `orchestrator_capabilities`，再按[原生指南](t3-code/README.md)把可用型号和思考强度对应到轻量、常规、复杂三档。通常用标准速度，用户明确要求加急且当前实例支持时才用优先档。
3. 把下面的纸卡任务交给 Gemini。Gemini 负责规划、少量只读检查和验收，Codex 负责修改代码或文件、执行命令和测试。回执里保留确切路径、实际测试结果和未提交状态，摘要先给结论，再说主要改动和验证方式，最后列出需要处理的问题。

### 独立 MCP 桥接

在仓库根目录用 Node.js 24 或更高版本运行：

```sh
npm ci && npm test && npm run demo
```

模拟演示会走完建单、改参、执行、审核和查询。它使用固定的结构化只读代码审查样例，预期输出 `executor: mock`、`status: reviewed`、3 条发现（1 条中等、2 条低严重程度），模型 tokens 为 0。接入 Antigravity 或切换到真实 Codex 前，参照[安装与运行](SETUP.md)检查配置和登录方式。

## 试一道能当场验算的题

以下数据完全虚构。请在 T3 Code 原生模式下把任务直接发给 Gemini。

> 三批纸卡分别有 7、11、12 张。请交给 Codex 整理成三行表，并在表后写出总数、平均数和算式。你负责逐行核对数据并独立验算。自动选可用模型，标准速度，最多调用 Codex 一次，不返工，不写文件。完成后给我表格、执行回执和审核结论。

预期总数 **7 + 11 + 12 = 30 张**，平均每批 **30 ÷ 3 = 10 张**。把结果副本里的平均数改成 9，再用输入重算，检查验收能否抓出错误。查看 Codex 子线程的完成记录和 Gemini 的验收结论。

## 平时怎么派工

讲清五件事：**材料、交付物、验收标准、调用与返工预算、写入权限**。涉及代码，要求标注实际运行的测试。涉及研究，要求给出来源位置、算式和待核事项。

| 你的意图 | 可以这样说 |
| --- | --- |
| 先看方案 | “说明要交付什么、建议用哪个模型、最多调用几次。等我确认后再执行。” |
| 直接拿结果 | “只用这些材料做对照表，每行都要定位到原文。最多一次调用，不返工。核对后给我成品和回执。” |
| 固定模型和强度 | “先列出可用型号。用我选的型号、中等思考强度和标准速度。参数不支持时停下说明。” |
| 执行前改主意 | “沿用原任务编号或线程，把下一次获准执行的设置改成我指定的值，预算不变。先让我看最终设置。” MCP 模式用 `amend` 更新待执行任务。 |
| 只审核已有结果 | “按任务编号或子线程记录读取成品和回执，逐项核对并记录意见。不要再调用执行器。” |
| 接续长任务 | “把本次成品、已作决定、待办和下一步写进获准的交接文件。下次先读交接和原始记录。” |

## 科研写作和复核

先确定证据，再写稿。K-Dense 的 MIT 技能 `literature-review` 负责检索、筛选和 DOI 优先去重，分别记录检索记录、报告、独立研究和注册试验数。证据表获准使用后，由 `scientific-writing` 负责起草和逐条核查主张。发现需要补查的证据时，交回检索阶段。

[科研工作流](t3-code/ACADEMIC_WORKFLOW.md)列出了技能触发边界与安装前的冲突检查。用[审稿清单](t3-code/REVIEW_CHECKLIST.md)区分已核全文、仅看摘要和无法获取的来源，重算关键数值，另存审查报告，并记录 AI 使用与人工签核。可以用 Prompt Optimizer 打磨脱敏任务说明，或另接 Promptfoo 检查固定样例。本仓库提供规则和清单，第三方工具按需从上游获取。

## 独立 MCP 的执行链路

| 环节 | 职责 |
| --- | --- |
| Gemini（Antigravity） | 理解需求、预览计划、派工、验收。只有主线程发起下一步。 |
| [MCP 服务](src/server.mjs)和 [SQLite 任务管理](src/tasks.mjs) | 提供 `models`、`plan`、`amend`、`run`、`status`、`cancel` 和 `review`。保存原始任务、最终设置、预算、状态、回执和审核意见。同一任务重复提交时读取已有结果。 |
| [执行器](src/executor.mjs)和 [Codex SDK 适配](src/sdk.mjs) | 核验登录，按实际可用型号和强度执行一次，报告可取得的用量。适配层锁定 `@openai/codex-sdk@0.173.0`，在内存中调整 CLI 参数，由离线记录器测试核验。模拟模式返回固定的代码审查样例。 |
| 验收与交接 | 用公式、断言和测试核对可计算的结果。Gemini 结合源材料记录意见，把获准保存的成果写入指定位置。 |

先用模拟模式核对去重、回执、取消、超时和任务状态，再用虚构小任务试真实 Codex。保留原始业务请求和最终执行参数，便于复查实际用了什么设置。现有账号和 SDK 验证范围见[安装指南](SETUP.md)。

## 模式一 T3 Code 烟雾测试截图

![T3 Code 中受委派的 Codex 子线程返回纸卡表格和计算结果](docs/images/01-t3-delegation.png)

*T3 Code 中受委派的 Codex 子线程返回纸卡表格和计算结果*

![Gemini 独立验算纸卡结果并给出摘要](docs/images/02-human-summary.png)

*Gemini 独立验算纸卡结果并给出摘要*

## 额度、材料和权限

- Gemini 和 Codex 各用自己的额度。先查账号与可用参数，再执行。认证失败、额度用尽或指定参数不可用时，停下并报告。更换账号、提供商、API 或计费方式须由用户决定。
- 验证时最多一个子任务与主线程同跑。每个目录同时只允许一个写入者，并行写入使用 T3 管理的独立 Git worktree。独立 MCP 同时只运行一项任务，每项最多实际运行一次。
- 只发送获准使用的材料。本地任务记录可能保存原始请求，注意访问权限。取消后记录能获取的用量。科研结论、共享和正式提交由有权限的人核准。

## 致谢与许可

[T3 Code](https://github.com/pingdotgg/t3code) 提供原生委派。[K-Dense Scientific Agent Skills](https://github.com/K-Dense-AI/scientific-agent-skills) 提供上述 MIT 技能。[Prompt Optimizer](https://github.com/linshenkx/prompt-optimizer) 与 [Promptfoo](https://github.com/promptfoo/promptfoo) 是可选上游工具。

本项目采用 [MIT 许可证](LICENSE)。
