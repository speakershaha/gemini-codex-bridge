# 安装与运行

> 模式一随仓库提供零代码工作流规则和检查清单。文件编辑和命令执行由 T3 Code 原生委派完成。参见 [T3 Code 原生委派指南](t3-code/README.md)。

以下是 v2.0.1 模式二的安装步骤。独立 MCP 桥接服务为控制权限和额度，仅处理基于所提供材料的单步只读文本任务（`sandboxMode: 'read-only'`、`shell_tool: false`）。默认执行器返回固定的结构化代码审查结果，整个演示无需账号或模型额度。真实执行器通过官方 Codex SDK 和随包安装的 CLI 工作。

## 下载后先跑一遍

需要 Node.js 24 或更高版本。在含有 `package.json` 的目录运行以下命令。首次安装需要网络；安装后，测试和演示可离线运行。

```sh
npm ci
npm test
npm run demo
```

演示会实际启动 MCP 服务并经过建单、改参、执行、审核和查询。输出中应看到 `executor: mock`、`status: reviewed`、3 条代码审查发现（1 条中等、2 条低严重程度），输入与输出 tokens 都为 0。演示还会核对重复执行的回执和各严重级别的计数，并在结束时清理临时任务库。

## 把它接到 Gemini

1. 在 Google Antigravity 打开此仓库作为项目。将 [MCP 配置示例](examples/mcp_config.example.json) 的 `task-bridge` 项合并到项目级 `.agents/mcp_config.json` 的 `mcpServers` 中，保留已有工具。把示例中的路径替换为当前电脑上 [server.mjs](src/server.mjs) 的绝对路径。Windows 的 JSON 路径可以用正斜杠。
2. 先保留 `BRIDGE_EXECUTOR=mock`，重新加载项目并新建项目会话。让 Gemini “用 task-bridge 的 models 查看当前执行器，然后对固定的只读代码审查样例建单、执行和审核”。应看到模拟型号 `mock`。若找不到工具，请检查项目配置和 Node 路径；可把 `command` 填为本机 Node 可执行文件的绝对路径。
3. 希望使用订阅时，先在本机交互终端运行 `npx --no-install codex login status`。如需登录，由使用者自行完成 ChatGPT 登录。将项目 MCP 环境中的 `BRIDGE_EXECUTOR` 改为 `codex`，重载后先让 Gemini 调用 `models`。账号类型、订阅可用窗口或型号无法确认时会停止。
4. 选择当前账号目录里的型号和思考强度，以**新任务编号**提交一段获准使用的代码和审查要求，例如请执行器按严重程度列出资源释放问题并返回 JSON。真实模式会使用订阅额度。两个执行器的任务隔离，同一编号重复运行只读回原任务状态。模型运行超时为 120 秒。若桌面端逐次要求批准工具，核对动作后再决定。

## 代码在哪里

| 文件 | 具体做什么 |
|---|---|
| [服务入口](src/server.mjs) | 向 Gemini 提供 models、plan、amend、run、status、cancel、review，并校验参数 |
| [任务管理](src/tasks.mjs) | 用 SQLite 保存原始请求、最终设置、成品、回执和审核；限制同时只运行一项，每项最多一次，每滚动 24 小时最多受理 6 次真实启动 |
| [执行器](src/executor.mjs) | 查询账号模型目录，核验订阅登录，将最终设置传给 Codex SDK；另含固定样例的模拟执行器 |
| [SDK 启动适配](src/sdk.mjs) | 对固定的 `@openai/codex-sdk@0.173.0` 在内存中适配 CLI 参数，跳过用户配置和执行规则，保留登录，使用临时会话。离线记录器测试核验实际传给 CLI 的参数 |
| [端到端演示](examples/demo.mjs) 和 [自动测试](test/bridge.test.mjs) | 验证 stdio 通信、参数校验、去重、改参、审核、取消、超时、预算、任务恢复、临时目录清理和 SDK 参数 |
| [Gemini 项目规则](AGENTS.md) | 指引 Gemini 何时只查询、何时执行、如何审核 |

公开版聚焦单步文本任务与审核。模型由 Gemini 参考账号目录选择，也可以由用户指定；省略型号时采用账号默认项。仅支持标准速度，每项最多执行一次。Promptfoo 可另接为项目断言；本仓库演示使用 Node 自带的断言。自动多阶段返工、第三方 Skills、私有项目注册和任意脚本执行均未打包。代码和文档采用 [MIT 许可证](LICENSE)。

默认状态库位于仓库下的 `.task-bridge/`，也可在 MCP 环境设置 `BRIDGE_STATE_DIR` 指向专用目录。运行记录含任务材料，应保存在本机；该目录已列入 `.gitignore`。模拟演示返回固定数据，其他问题请使用真实模式。

**验证范围。** v2.0.1 的 GitHub Actions 工作流使用 Windows 和 Ubuntu 运行 `npm ci`、10 项离线测试和 MCP 模拟演示。SDK 启动参数由离线记录器捕获。真实推理和 Gemini 桌面端集成仍待单独验证。

