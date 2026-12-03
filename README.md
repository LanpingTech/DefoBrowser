# Defo智能浏览器

[English](README.en.md) · 中文

> 一个面向真实网页任务的单窗口桌面智能浏览器：顶栏切换浏览标签与会话标签，中间是真实网页视图，右侧是 Agent 对话区，左侧管理登录态、结果与产物；两侧分隔线可拖拽调整。

[![Release 0.0.4](https://img.shields.io/badge/release-0.0.4-2ea44f)](https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.4)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-2f6fdf)](#系统要求)

![Defo智能浏览器界面](docs/screenshot.png)

## 特性

- **顶栏双组标签**：浏览标签与会话标签统一到顶栏；可新建、关闭、双击改名、右键复制会话 ID，滚轮横向滚动，标签状态在重启后保留。
- **单窗口三栏布局**：会话、真实网页与 Agent 对话同屏；中间与两侧面板可拖拽调宽。
- **真实浏览器视图**：基于 Electron `WebContentsView` 和持久化分区，Agent 与人共享同一个页面，不做截图代理。
- **完整的页面执行原语**：导航、快照、ref / role / 文本 / CSS 定位、可操作性检查、点击、悬停、双击、拖拽、下拉、按键、滚动、等待与断言。
- **自然语言查询与断言**：页面问答和语句校验先走本地规则（标题、URL、包含文本、数量）；需要模型判断时明确返回 `needsModel`，不伪造结论。
- **文件与诊断**：上传、下载、截图、PDF、控制台、网络请求和原生对话框；产物统一进入左栏，可打开或导出。
- **Agent 空间与外部接入**：外部 Agent 通过本机 loopback token 接入，每个任务独立空间；提供 CLI、Skill 和 MCP stdio；空间有标签数与空闲回收上限，增量快照只返回变化元素。
- **风险策略与审计**：按站点和动作类别（读取 / 导航 / 交互 / 脚本 / 下载 / 上传）设置允许、询问或阻止；审批带风险提示，审计记录策略结果。
- **可恢复执行**：重复 `request-id` 返回原回执；选择器失效时按站点缓存自愈；长任务可保存断点并在重启后继续。
- **任务轨迹与回放**：关键操作带页面截图，按任务分组回放；产物画廊展示截图、下载和 PDF，轨迹可导出为 HTML。
- **上下文入口**：`Ctrl+K` 命令栏、`@` 引用标签页 / 空间 / 文件、整页或区域截图提问，以及把当前页面作为对话上下文。
- **定时工作流与站点经验**：把重复任务保存为间隔或每日工作流；站点经验随快照返回，减少重复探索。
- **站点账号登录态**：左侧按“站点 + 账号”管理独立登录分区；可从 Chrome 按域名范围导入 Cookie，并显示账号 Cookie 状态。
- **标准 / PTC 双模式**：PTC 模式让 Agent 用 `run_code` 组织批量工具调用，适合抓取、筛选、去重、统计与汇总。
- **人工接管**：遇到登录、验证码或安全验证时暂停任务，在中间视图人工处理，完成后 Agent 继续。
- **站点适配器**：业务站点的 URL 匹配、会话检查、结构化提取和工具声明全部收在 `adapters/`；平台层不写死站点逻辑。
- **API-only 模型配置**：设置 → 模型设置，直接读写 dsh 的模型提供商与凭据，不需要 DeepSeek 账号登录。
- **结构化结果与导出**：提取结果在左栏以表格展示，可导出 CSV / Excel。
- **桌面安装与在线更新**：Windows 中文安装包；客户端从更新服务器读取版本清单，校验 sha256 后下载并启动安装程序。

## 竞品对照

截至 2026-12-04，基于公开资料与本地实测；对方能力可能随版本变化。`—` 表示未提供或需自行搭建。

| 能力 | Defo 0.0.4 | Tabbit | ego lite | browser-use |
| --- | --- | --- | --- | --- |
| 形态 | 单窗口 Electron 真视图 + Agent 面板 | AI 原生 Chromium 浏览器 | Agent 专用浏览器 + SDK | Python 浏览器自动化库 |
| 人 / Agent 隔离 | 我的浏览与外部空间隔离，8 空间 / 8 标签 / 空闲回收 | 任务标签归属与回收 | 人 / Agent Space 隔离 | 由调用方管理 |
| 外部 Agent 接入 | 本机 loopback + CLI / Skill / MCP | CLI + Skill | Skill / SDK | Python API |
| 登录态 | 站点 + 账号分区，Chrome 域名范围导入，Cookie 状态 | 浏览器登录态 | Chrome 登录态迁移 | 复用宿主浏览器 |
| 风控与审计 | 站点 × 动作允许 / 询问 / 阻止，审批、审计、request-id 回执 | 任务回执与控制 | 所有权 / 接管 | 由调用方负责 |
| 执行原语 | 快照、role / text / CSS、可操作性、悬停拖拽、上传下载、控制台 / 网络 / 对话框 | Playwright 风格 API | Page API | 浏览器自动化 API |
| 轨迹与产物 | 截图轨迹、任务回放、产物画廊、HTML 导出 | 任务与产物 | 结果页保留 | 由调用方负责 |
| 上下文与沉淀 | Ctrl+K、@ 引用、截图提问、工作流、站点经验 | 妙招、定时、记忆、技能广场 | 站点 learnings | 需自行搭建 |
| 开源 / 平台 | MIT，Windows x64 | 闭源 | 开源 | 开源，跨平台 |

**怎么读这张表**：Defo 的差异点不是模型能力，而是把外部 Agent 接进本机真实浏览器，并把站点级风控、登录态和可回放证据做成一套工作流；不 fork Chromium，也不做书签 / 历史 / 云端批量执行。Tabbit 的妙招生态、ego lite 的内核级快照与真实任务基准、browser-use 的生态规模都强于 Defo，表格只对照能力形态，不代表全面优劣。详细依据与来源见 [`docs/competitor-analysis-0.0.4.md`](docs/competitor-analysis-0.0.4.md)。

## 系统要求

- Windows 10 / 11 x64
- 首次启动会自动创建运行环境，需要能写入用户目录
- 使用 Agent 功能前需要配置一个支持 OpenAI / Anthropic / Gemini 协议的模型 API

## 安装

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

环境：Node.js 24、Windows。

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
  "version": "0.0.1",
  "url": "https://lanping.tech/defo/Defo-Setup-0.0.1.exe",
  "sha256": "<安装包 sha256>",
  "notes": "更新说明"
}
```

4. 在 GitHub 创建对应版本的 Release。

客户端更新地址由 `package.json` 的 `defo.updateUrl` 提供，也可用环境变量 `DEFO_UPDATE_URL` 覆盖。检查到更高版本后，会显示版本与说明，确认后下载安装包、校验 sha256 并启动 NSIS 安装程序，当前应用退出以便覆盖安装。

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

`bench:real` 会在本机启动夹具站点并跑真实任务，覆盖筛选、异步等待、悬停双击、角色定位、AI 查询/断言、断点、上传、下载、控制台/网络与对话框；结果写入 `benchmarks/real-results.json`。2026-12-04 的 0.0.4 候选版本为 8/8 通过。桥接性能见 [`docs/benchmark.md`](docs/benchmark.md)。

## 已知限制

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