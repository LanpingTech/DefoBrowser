# Defo智能浏览器

[English](README.en.md) · 中文

> 一个面向真实网页任务的单窗口桌面智能浏览器：顶栏切换浏览标签与会话标签，中间是真实网页视图，右侧是 Agent 对话区，左侧管理登录态、结果与产物；两侧分隔线可拖拽调整。

[![Release 0.0.9](https://img.shields.io/badge/release-0.0.9-2ea44f)](https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.9)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-2f6fdf)](#系统要求)

![Defo智能浏览器界面](docs/screenshot.png)

## 特性

**浏览与标签**

- **顶栏双组标签**：浏览标签与会话标签统一到顶栏，可新建、关闭、双击改名、右键复制会话 ID，滚轮横向滚动，标签状态在重启后保留。
- **垂直标签模式**：左栏可切成竖排标签栏，配合自动分组，标签多时不再需要横向滚动。
- **单窗口三栏布局**：会话、真实网页与 Agent 对话同屏，中间与两侧面板可拖拽调宽；支持隐藏左侧栏（`Ctrl+Shift+L`）与网页缩放（`Ctrl +/-`）。
- **页内查找**：`Ctrl+F` 在顶栏下方唤起查找条，支持命中计数、Enter 循环、Shift+Enter 上一个与 Esc 清除高亮；页内查找跟随当前标签，不抢 `Ctrl+K`。
- **下载管理**：人类页面下载自动保存到系统「下载」目录（重名加序号），左栏「本次下载」实时显示进度、来源标签与完成状态，可打开、定位文件、移除记录；清空记录不删除磁盘文件。
- **真实浏览器视图**：基于 Electron `WebContentsView` 和持久化分区，Agent 与人共享同一个页面，不做截图代理。
- **本地书签与历史**：从 Chrome / Edge / Firefox 导入书签和浏览历史，支持历史找回、历史片段引用与书签打开；不做云端同步或跨设备批量执行。
- **浏览器扩展**：可从本机 Chrome / Edge 扫描已安装扩展并导入（只读清单，不执行扩展代码），导入后可预览再决定是否启用。

**Agent 与自动化**

- **完整的页面执行原语**：导航、快照、ref / role / 文本 / CSS 定位、可操作性检查、点击、悬停、双击、拖拽、下拉、按键、滚动、等待与断言。
- **自然语言查询与断言**：页面问答和语句校验先走本地规则（标题、URL、包含文本、数量）；需要模型判断时明确返回 `needsModel`，不伪造结论。
- **Agent 空间与外部接入**：外部 Agent 通过本机 loopback token 接入，每个任务独立空间；提供 CLI、Skill 和 MCP stdio；空间有标签数与空闲回收上限，增量快照只返回变化元素；支持标准模式与 PTC（批量工具调用）模式。
- **站点工具包**：把一个站点上跑通过的操作序列保存成工具包，之后让 Agent 或自己一键重放；每一步仍走站点权限与人工审批，工具包不跨站执行。
- **方案文件导出 / 导入**：工具包与妙招可导出为 `.defo-plan.json`，导入时过工具白名单、站点归属与硬确认三道闸；同名冲突支持覆盖 / 改名 / 跳过。
- **定位失败的人工兜底**：DOM 定位失败时给出当前页面截图，人在截图里点一下目标，应用反解为选择器或坐标并继续任务；同一目标会写入站点缓存，下次不再指认。无人应答 30 秒后按原路径失败，回执带截图路径。
- **可选模型指认与安全重试**：开启后定位失败可让当前会话的视觉模型看截图给坐标建议；建议只用于找元素，点击仍走站点策略与硬确认。只对网络 / 超时类导航与只读工具重试，点击、填写、下载、提交、上传、脚本、妙招与工具包不自动重试。
- **妙招与任务步骤**：把重复任务保存为妙招，支持手动或定时运行；任务卡片展示已完成 / 当前 / 下一步，点击步骤可回看当时的截图与参数。

**上下文与记忆**

- **上下文入口**：`Ctrl+K` 命令栏、`@` 引用标签页 / 标签组 / 空间 / 历史会话 / 文件 / 当前截图，以及把当前页面作为对话上下文。
- **多来源引用**：支持多标签总结、标签组引用、历史片段和划词引用；上下文面板明确只发送用户勾选的内容。
- **自动出处校验**：回答完成后自动检查引用来源与未标注句子，左栏显示出处卡片，手动「校验最近答案出处」保留完整报告。
- **按会话切换模型**：从已配置提供商中选择模型，选择随会话持久化并在重启后恢复；无可用模型时给出明确提示。
- **模型预设与本地模型**：设置窗口内置 DeepSeek / OpenAI / Anthropic / Gemini / Ollama / LM Studio 预设，选中即填好协议、Base URL 与模型；自动探测本机 Ollama、LM Studio 是否在跑并列出已装模型；填完可以先「测试连接」，失败时直接说明是密钥不对、地址不对还是连不上。
- **数据去向可见**：左栏「数据去向」分区逐次记录"这次用了哪个模型、数据发到本机还是远端、引用了哪些来源、约多少 token"，可导出 JSON / CSV，也可一键清空；不记录提示词原文。
- **产物整理**：产物可加标签、备注与任务归档，左栏支持名称 / 类型 / 时间 / 标签过滤和中文备注搜索；元数据独立存放，不改下载文件本身。
- **深度索引开关**：把打开过的页面正文加入检索默认关闭；关闭后清除已有正文但保留网址与标题。全文检索查询放到 worker 线程，索引变更按 mtime 自动重载，失败时降级回主进程。

**安全与权限**

- **风险策略与审计**：按站点和动作类别（读取 / 导航 / 交互 / 脚本 / 下载 / 上传）设置允许、询问或阻止；审批带风险提示，审计记录策略结果，支持按站点 / 动作 / 结果筛选并导出当前筛选的 CSV / JSON。
- **提示词注入防护**：页面内容按不可信数据处理；检测到「忽略之前的指令 / 套取提示词 / 自动批准」等片段时，在顶栏、任务轨迹和 Agent 审计中记录，不执行页面指令。
- **硬确认与可恢复执行**：脚本、下载、上传和支付 / 提交 / 删除等敏感操作逐次确认；重复 `request-id` 返回原回执，选择器失效时按站点缓存自愈，长任务可保存断点。
- **崩溃恢复与会话续跑**：任务、审批、浏览标签、产物索引与深度索引开关定期快照；强杀后重启提示“上次异常退出”，未提交审批不重复弹；request-id 收据持久化，重启后同一写请求仍返回原收据。
- **删除回收站**：产物、书签、工作区、妙招与工具包删除先移入本机回收站，保留 30 天，支持单项恢复与一键清空；已删项不进搜索、列表与导出。
- **诊断与性能面板**：左栏显示当前页最近 100 条 console / network、worker 状态、检索耗时、索引大小与内存；内容脱敏，导出前再次扫描敏感字段。
- **全局单实例**：即使使用不同的 userData 目录，同一 Windows 用户也只能运行一个 Defo 进程。

**登录与迁移**

- **站点账号登录态**：左侧按“站点 + 账号”管理独立登录分区，可从 Chrome 按域名范围导入 Cookie，并显示账号 Cookie 状态。
- **站点批量清理**：按站点删除全部账号，登录态与账号记录一并清除，其他站点不受影响。
- **密码迁移与保险箱**：从 Chrome / Edge 导入已保存密码，写入本机系统加密库；界面只展示站点与用户名，日志与审计不出现明文。

**安装与更新**

- **左侧栏清理**：密码、书签、下载产物支持单条或批量删除；调用审计支持一键清空；操作轨迹清空会同时清除主进程记录与截图文件，所有删除均二次确认。
- **左栏删除按钮统一**：书签、登录账号、密码、妙招、站点工具包、产物、智能体任务、垂直标签、工作区、标签分组与站点策略的删除按钮全部同一套样式（透明底、灰字，悬停转红），删完立刻从列表消失。
- **左栏回归自测**：真实应用里逐个分区造数据、从界面点删除、再核对存储与磁盘确实清空，专门防「点了没反应」这类静默失效；跑测试时产物目录指向独立沙箱，不碰真正的下载文件。
- **空项清理**：一次清理空工作区、空标签分组和未定时的妙招；运行中或有定时的工作流不会被误删。
- **可访问性与 AI 说明**：首次使用在左栏展示 AI 能力与限制说明，上下文面板提示「回答由 AI 生成，请核对出处」；跟随系统深色模式，支持键盘焦点陷阱、减少动态效果和网页缩放。
- **API-only 模型配置**：设置 → 模型设置直接读写 dsh 的模型提供商与凭据，不需要 DeepSeek 账号登录。
- **桌面安装与在线更新**：Windows 中文安装包；客户端只接受官方 HTTPS 更新源，下载后校验版本、sha256 与一次性票据，经用户确认再启动安装程序。
- **升级可靠性**：升级前备份关键配置与加密保险箱（权限仅当前用户），失败时保留现场并给出回滚路径；`scripts/qa-upgrade-matrix.mjs` 用三条覆盖安装路径核对数据字节。

## 竞品对照

截至 2026-12-08，基于公开资料与本地实测；对方能力可能随版本变化。`—` 表示未提供或需自行搭建。

| 能力 | Defo 0.0.9 | Tabbit | ego lite | browser-use |
| --- | --- | --- | --- | --- |
| 形态 | 单窗口 Electron 真视图 + Agent 面板 | AI 原生 Chromium 浏览器 | Agent 专用浏览器 + SDK | Python 浏览器自动化库 |
| 人 / Agent 隔离 | 我的浏览与外部空间隔离，8 空间 / 8 标签 / 空闲回收 | 任务标签归属与回收 | 人 / Agent Space 隔离 | 由调用方管理 |
| 外部 Agent 接入 | 本机 loopback + CLI / Skill / MCP | CLI + Skill | Skill / SDK | Python API |
| 站点经验沉淀 | 站点工具包（可重放）+ 站点 learnings | 妙招、定时、技能广场 | 站点 learnings | 需自行搭建 |
| 登录态 | 站点 + 账号分区，Chrome 域名范围导入，Cookie 状态 | 浏览器登录态 | Chrome 登录态迁移 | 复用宿主浏览器 |
| 风控与审计 | 站点 × 动作允许 / 询问 / 阻止，审批、审计、request-id 回执 | 任务回执与控制 | 所有权 / 接管 | 由调用方负责 |
| 执行原语 | 快照、role / text / CSS、可操作性、悬停拖拽、上传下载、控制台 / 网络 / 对话框 | Playwright 风格 API | Page API | 浏览器自动化 API |
| 模型接入 | 预设一键填表、本地 Ollama / LM Studio 探测、连不上的原因说明 | — | — | 由调用方负责 |
| 数据可见性 | 数据去向面板（本地 / 远端、来源、token 估算）+ 导出 | — | — | 由调用方负责 |
| 轨迹与产物 | 截图轨迹、任务回放、产物画廊（逐项可删、可整段清空）、HTML 导出 | 任务与产物 | 结果页保留 | 由调用方负责 |
| 上下文与沉淀 | Ctrl+K、@ 引用、截图提问、工作流、站点经验 | 妙招、定时、记忆、技能广场 | 站点 learnings | 需自行搭建 |
| 扩展与书签 | 扫描并导入本机浏览器扩展（只读清单）、书签全文索引 | 收藏全文与云端历史 | — | 需自行搭建 |
| 开源 / 平台 | MIT，Windows x64 | 闭源 | 开源 | 开源，跨平台 |

**怎么读这张表**：Defo 的差异点不是模型能力，而是把外部 Agent 接进本机真实浏览器，并把站点级风控、登录态、数据去向和可回放证据做成一套工作流；不 fork Chromium，做本地书签与历史导入 / 找回，不做云端同步、跨设备批量执行。Tabbit 的妙招生态、ego lite 的内核级快照与真实任务基准、browser-use 的生态规模都强于 Defo，表格只对照能力形态，不代表全面优劣。详细依据与来源见 [`docs/competitor-analysis-0.0.6.md`](docs/competitor-analysis-0.0.6.md)。

## 系统要求

- Windows 10 / 11 x64（0.0.9 唯一发布平台；macOS / Linux 构建配置保留，但本版不提供安装包、不做真机验证）
- 首次启动会自动创建运行环境，需要能写入用户目录
- 使用 Agent 功能前需要配置一个支持 OpenAI / Anthropic / Gemini 协议的模型 API（设置窗口内置预设，也支持本机 Ollama / LM Studio）

## 安装

更新说明见 [`docs/release-notes-0.0.9.md`](docs/release-notes-0.0.9.md)。0.0.9 是 **Windows-only** 版本：只承诺 Windows 10 / 11 x64，macOS / Linux 构建配置保留但不提供下载。

从 [Releases](https://github.com/LanpingTech/DefoBrowser/releases) 下载最新安装包，或直接使用更新源：

- 最新安装包：`https://lanping.tech/defo/Defo-Setup-<version>.exe`
- 更新清单：`https://lanping.tech/defo/latest.json`

安装包为中文安装向导：第一页确认用户协议，默认按当前用户安装到 `%LOCALAPPDATA%\Programs\Defo Browser`，可修改安装目录，并创建桌面与开始菜单快捷方式。安装后：

1. 打开「设置 → 模型设置」，填写提供商、协议、Base URL、API Key 和模型 ID。
2. 在中间地址栏直接打开网页；或把任务交给右侧 Agent。
3. 需要多步骤操作、提取和导出时，让 Agent 使用浏览器工具执行。

## 外部 Agent 接入（实验）

Defo 启动后会在用户数据目录写入 `agent-endpoint.json`（也可用 `DEFO_AGENT_ENDPOINT` 覆盖路径）。外部 Agent 通过本机 loopback token 连接，不需要打开远程端口。

首次启动会把内置 Skill 安装到 `~/.agents/skills/defo-browser`。仓库也提供 CLI 和 MCP stdio 入口：

```bash
node skills/defo-browser/scripts/defo-agent.mjs open "https://example.com" --space "research"
node skills/defo-browser/scripts/defo-agent.mjs snapshot --space "research"
node skills/defo-browser/scripts/defo-mcp.mjs
```

每个 `--space` 对应一个隔离的 Agent 任务视图，默认不接触“我的浏览”标签页。外部空间默认最多 8 个、每个最多 8 个标签页，空闲 2 小时后回收；任务完成后建议执行 `defo-agent.mjs close --space <name>`。`snapshot --diff` 只返回新增或移动的交互元素，适合轮询和重复读取。完整用法见 [`skills/defo-browser/SKILL.md`](skills/defo-browser/SKILL.md)。

## 开发

环境：Node.js 24 或更高、Windows。

```bash
npm install --legacy-peer-deps
npm run setup
npm start
```

- `npm run setup` 会在 `~/.dsh/profiles/workbench` 创建 dsh profile，并链接 `platform/`、`adapters/` 和浏览器插件。
- 开发版每次启动会重新链接这些目录，确保代码修改立即生效。
- 模型选择与凭据保存在本机 dsh 配置中，不写入仓库。

## 构建安装包

需要 Inno Setup 6（默认安装在 `%LOCALAPPDATA%\Programs\Inno Setup 6`，也可用 `INNO_SETUP_ISCC` 指定 ISCC 路径）：

```bash
npm run dist
```

该命令先用 electron-builder 生成 `dist/win-unpacked`，再调用 ISCC 生成中文安装包，产物为 `dist/Defo-Setup-<version>.exe`。

- Electron 固定为 `44.11.5`，这是当前 dsh 原生模块支持的运行时版本。
- `npm install` 的 `postinstall` 会强制校验 dsh-browser-plus 补丁；锚点漂移时安装会失败，避免带着未生效补丁发布。确需临时降级时设置 `DEFO_PATCH_ALLOW_DEGRADE=1`，CI 仍通过 `--verify` 强制校验。
- 构建在 `afterPack` 阶段写入应用图标、产品名和公司信息。
- 首次启动安装版会自动创建 dsh profile，并把运行模块复制到 profile；首次启动不显示 dsh 的预览版说明或登录/API Key 引导，模型统一从产品内的“模型设置”配置。

网络受限时可使用镜像：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npm run dist
```

## 发布与更新

1. 修改 `package.json` 的 `version`。
2. 执行 `npm run dist` 生成安装包。
3. 将安装包上传到更新服务器，并更新 `latest.json`：

```json
{
  "version": "0.0.9",
  "url": "https://lanping.tech/defo/Defo-Setup-0.0.9.exe",
  "sha256": "<安装包 sha256>",
  "notes": "更新说明"
}
```

4. 在 GitHub 创建对应版本的 Release。

客户端更新地址由 `package.json` 的 `defo.updateUrl` 提供。开发版可用 `DEFO_UPDATE_URL` 指向本地回环地址；正式版只接受官方 HTTPS 域名（默认 `lanping.tech`）且端口为 443。检查到更高版本后，客户端生成一次性更新票据并展示版本与说明；随后下载安装包，校验来源、版本与 sha256，经用户确认后启动安装程序，当前应用退出以便覆盖安装。

## 架构

```mermaid
flowchart LR
  UI[Defo 桌面外壳] -->|WebContentsView| Browser[真实网页视图]
  UI -->|WebContentsView| Agent[Agent 对话区]
  UI -->|本地桥 /view /task /trail /result /human| Platform[workbench-platform]
  Platform --> Adapters[站点适配器]
  Platform -->|dsh-browser 工具| DSH[DeepSeek Harness Host]
  DSH --> Models[模型 API]
  Agent --> DSH
```

- `electron/`：BaseWindow、顶栏、左栏、分栏、模型设置、更新与安装包资源。
- `platform/`：工具注册、站点适配器注册表、浏览器视图宿主桥。
- `adapters/`：各业务站点的匹配、会话检查、提取和工具实现。
- `skills/`：可移植的 Agent Skill 与外部 `defo-agent` CLI。
- `patch/`：dsh profile 的补丁层。
- `scripts/`：初始化、测试、截图、CDP 辅助与打包资源脚本。
- `research/`：前期调研资料。

平台层不包含具体站点的 URL、选择器或反爬逻辑；新增站点只需要增加一个 `adapters/<name>` 目录。

## 测试

```bash
npm run check
npm test
npm run bench:real   # 先 npm start，保持开发版运行
```

`bench:real` 会在本机启动夹具站点并跑真实任务，覆盖筛选、异步等待、悬停双击、角色定位、AI 查询/断言、断点、上传、下载、控制台/网络与对话框；结果写入 `benchmarks/real-results.json`。0.0.9 最近一次 40 条自动任务 40/40 通过（p50 687 ms / p95 1,833 ms / max 4,342 ms），模型指认 10/10、无模型人工回退 10/10；上传、下载和脚本类动作会逐次弹出确认，需人工点「允许本次」。桥接性能见 [`docs/benchmark.md`](docs/benchmark.md)。

左栏还有一套真实应用的回归自测：它逐个分区造数据、从界面点删除、再核对存储与磁盘上确实没了，专门防「点了没反应」这类静默失效。

```bash
DEFO_QA_RAIL=1 npx electron . --user-data-dir=.qa-run
```

结果写入 `docs/qa/<版本>/rail-regression.json`。跑这套自测时产物与轨迹目录会被指向独立沙箱（`.qa-run/qa-sandbox`），不会碰到真正的下载文件。

0.0.9 基线：`npm run check` 200 个文件通过语法检查，`npm test` 449 项（448 通过、1 项仅 POSIX 权限断言跳过），左栏回归自测 26/26 通过；0.0.8 → 0.0.9 覆盖升级 1/1，40 条自动真实任务基准 40/40 通过，模型指认与人工回退各 10/10。

## 已知限制

- **0.0.9 仅支持 Windows 10 / 11 x64**；macOS / Linux 不在本版下载或验证范围。
- 安装包未做代码签名，Windows SmartScreen 可能给出未知发布者提示。
- 站点适配器按需增加；当前仓库内置 1688 与示例适配器。
- 页面问答和断言默认使用本地规则；开放式语义会返回 `needsModel`，需要接入模型才能自动判断。
- Agent 的响应速度取决于所配置模型/网关的延迟。
- 在线更新需要更新服务器可访问；当前正式更新源为 `https://lanping.tech/defo/latest.json`。

## 致谢

本项目的实现建立在以下开源项目之上：

- [DeepSeek Harness (dsh)](https://github.com/deepseek-ai/deepseek-harness) 及其 Cordis 插件框架：提供 Agent 运行时、工具协议与可扩展的宿主能力。感谢 DeepSeek Harness 的开发者与贡献者。
- [Electron](https://www.electronjs.org/)（[electron/electron](https://github.com/electron/electron)）：提供跨平台桌面容器与 WebContentsView 真视图。感谢 Electron 社区与贡献者。

上述项目的名称与商标归各自所有者所有；本项目与它们没有隶属或背书关系。

## License

本项目采用 [MIT License](LICENSE)。

---

由 览平科技工作室 开发与维护。