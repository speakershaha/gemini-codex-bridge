# 安装与运行

> 使用 T3 Code 和已登录的 Gemini、Codex？参见 [T3 Code 原生委派指南](t3-code/README.md)。以下是独立 MCP 桥接服务的安装步骤。

本仓库附有可以运行的本地 MCP 服务。默认执行器会返回一组固定的纸卡样例，方便在没有账号、没有模型消耗的情况下先跑通全流程。真实执行器通过官方 Codex SDK 和随包安装的 CLI 工作。

## 下载后先跑一遍

需要 Node.js 24 或更高版本。在含有 `package.json` 的目录运行以下命令。首次安装需要网络；安装后，测试和演示可离线运行。

```sh
npm ci
npm test
npm run demo
```

演示会实际启动 MCP 服务并经过建单、改参、执行、审核和查询。输出中应看到 `executor: mock`、`status: reviewed`、总数 30、平均数 10，输入与输出 tokens 都为 0。每次演示使用临时任务库。

## 把它接到 Gemini

1. 在 Google Antigravity 打开此仓库作为项目。将 [MCP 配置示例](examples/mcp_config.example.json) 的 `task-bridge` 项合并到项目级 `.agents/mcp_config.json` 的 `mcpServers` 中，保留已有工具。把示例中的路径替换为当前电脑上 [server.mjs](src/server.mjs) 的绝对路径。Windows 的 JSON 路径可以用正斜杠。
2. 先保留 `BRIDGE_EXECUTOR=mock`，重新加载项目并新建项目会话。让 Gemini “用 task-bridge 的 models 查看当前执行器，然后对纸卡样例建单、执行和审核”。应看到模拟型号 `mock`。若找不到工具，请检查项目配置和 Node 路径；可把 `command` 填为本机 Node 可执行文件的绝对路径。
3. 希望使用订阅时，先在本机交互终端运行 `npx --no-install codex login status`。如需登录，由使用者自行完成 ChatGPT 登录。将项目 MCP 环境中的 `BRIDGE_EXECUTOR` 改为 `codex`，重载后先让 Gemini 调用 `models`。账号类型、订阅可用窗口或型号无法确认时会停止。
4. 选择当前账号目录里的型号和思考强度，以**新任务编号**执行下面的纸卡任务。真实模式会使用订阅额度。两个模式的任务隔离；相同编号重复运行只读回原任务状态。模型运行超时为 120 秒。若桌面端逐次要求批准工具，核对动作后再决定。

## 代码在哪里

| 文件 | 具体做什么 |
|---|---|
| [服务入口](src/server.mjs) | 向 Gemini 提供 models、plan、amend、run、status、cancel、review，并校验参数 |
| [任务管理](src/tasks.mjs) | 用 SQLite 保存原始请求、最终设置、成品、回执和审核；限制同时只运行一项，每项最多一次，每滚动 24 小时最多受理 6 次真实启动 |
| [执行器](src/executor.mjs) | 查询账号模型目录，核验订阅登录，将最终设置传给 Codex SDK；另含固定样例的模拟执行器 |
| [SDK 启动适配](src/sdk.mjs) | 对锁定版本的 SDK 在内存中适配 CLI 参数，跳过用户配置和执行规则，保留登录，使用临时会话。更换 SDK 版本须复核此处和离线参数测试 |
| [端到端演示](examples/demo.mjs) 和 [自动测试](test/bridge.test.mjs) | 验证通信、去重、改参、审核、取消、超时、预算，以及 SDK 实际传给执行进程的参数 |
| [Gemini 项目规则](AGENTS.md) | 指引 Gemini 何时只查询、何时执行、如何审核 |

公开版聚焦单步文本任务与审核。模型由 Gemini 参考账号目录选择，也可以由用户指定；省略型号时采用账号默认项。仅支持标准速度，每项最多执行一次。Promptfoo 可另接为项目断言；本仓库演示使用 Node 自带的断言。自动多阶段返工、第三方 Skills、私有项目注册和任意脚本执行均未打包。代码和文档采用 [MIT 许可证](LICENSE)。

默认状态库位于仓库下的 `.task-bridge/`，也可在 MCP 环境设置 `BRIDGE_STATE_DIR` 指向专用目录。运行记录含任务材料，应保存在本机；该目录已列入 `.gitignore`。模拟演示返回固定数据，其他问题请使用真实模式。

**验证范围。** 在 Windows 独立目录完成了依赖安装、六组自动测试、完整 MCP 模拟演示，以及只查询账号和模型目录的检查。SDK 启动参数由离线记录器捕获。公开版尚未单独在 Gemini 桌面端发起真实推理；其他操作系统也尚待实测。

