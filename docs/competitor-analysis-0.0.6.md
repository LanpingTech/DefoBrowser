# Defo 0.0.6 竞品分析

日期：2026-12-05
范围：Tabbit、ego lite、browser-use 及 GitHub 上最相关的 AI 浏览器 / 浏览器 Agent 项目（星数为 2026-12-03 查询的约数，可能已变化）。
目标：对照头部产品，写清 Defo 0.0.6 已经做到什么、还差什么，并把每一项声明对应到代码里真实存在的实现。表格里"有"的东西必须能在 `electron/`、`adapters/`、`skills/` 里找到；找不到的不写。

## 一、结论

0.0.5 解决了"外部 Agent 能不能在本机真实浏览器里安全跑"（执行原语、站点 × 动作风控、幂等回执、登录态迁移、密码保险箱）。0.0.6 解决的是"愿不愿意每天用"的三件事：

1. **迁移**：扩展、标签、书签、历史四类都能从本机浏览器导入，标签还支持本地规则自动分组。
2. **检索**：书签全文索引接入统一搜索，书签 / 历史 / 会话三路一起查，回车即开。
3. **可信度**：真实任务基准从 8 条扩到 40 条并跑通 40/40，把"能用"变成有数字的证据。

仍然落后的地方集中在三块：**视觉感知兜底**（对方有截图兜底定位，Defo 只有 DOM / role / text / CSS）、**经验生态**（Tabbit 的妙招广场是共享的，Defo 的站点工具包只在本机）、**基准可信度**（ego 公开 31 任务与评分细则，Defo 的 40 条任务集尚未对外公开评分口径）。

## 二、0.0.6 已落地清单（对照代码）

| 能力 | 实现 | 验证 |
| --- | --- | --- |
| 浏览器扩展扫描 / 导入 / 加载 | `electron/extension-import.js`（扫描 Chrome / Edge 用户目录）、`extension-loader.js`、`import-report.js`（可加载 / 不支持及原因）、左栏「扫描并加载浏览器扩展」、扩展多 Profile | `tests/extension-import.test.mjs`、`tests/extension-loader.test.mjs`、`tests/import-report.test.mjs` |
| 本地规则标签自动分组 | `electron/tab-organizer.js`（按域名规则归组）、左栏「智能分组建议」+ 一键撤销 | `tests/tab-organizer.test.mjs` |
| 垂直标签模式 | 左栏垂直列表承担标签切换，设置里可开关，顶部横向标签随之隐藏 | `tests/ui-settings.test.mjs`；界面取证 `docs/qa/0.0.6/rail-300-vertical.png` |
| 书签全文索引 | `electron/bookmark-index.js`（标题 / URL / 正文 / 目录分词，字段加权，CJK 二元组），接入统一搜索 | `tests/bookmark-index.test.mjs`；1 万条书签搜索 P95 20.8ms |
| 站点工具包 | `electron/site-learnings.js` + `toolkit-runner.js`，Agent 侧 `browser_toolkit`（list/get/run/save/enable/disable/delete），MCP `defo_toolkit`、CLI `defo-agent toolkit`，左栏一键运行；调用前检查启用状态与站点归属 | `tests/site-learnings.test.mjs`、`tests/toolkit-runner.test.mjs`、`tests/browser-toolkit.test.mjs` |
| 模型预设 | `electron/model-presets.js`（DeepSeek / OpenAI / Anthropic / Gemini / Ollama / LM Studio 目录），模型设置窗口卡片式一键套用 | `tests/model-presets.test.mjs`、`tests/model-settings-ui.test.mjs` |
| 本地模型探测 | `electron/local-model-discovery.js`（回环探测 Ollama :11434 与 LM Studio :1234，列出已装模型），20 秒缓存 + 手动重检；`model-connection-test.js` 按协议发真实请求并解释失败原因 | `tests/local-model-discovery.test.mjs`、`tests/model-connection-test.test.mjs` |
| 数据去向面板 | `electron/data-flow.js`：逐次记录模型、来源标题与网址、数据到本机还是远端、token 估算；左栏可导出 JSON / CSV、一键清空；不记录提示词原文 | `tests/data-flow.test.mjs` |
| 真实任务基准 | `benchmarks/real-tasks-catalog.mjs`（36 条本地夹具 + 4 条线上真实站点）+ `benchmarks/real-tasks.mjs`（45 秒单步超时、每条任务独立空间） | `benchmarks/real-results.json`：`version 0.0.6`、`live: true`、40/40 通过、p50 695ms / p95 1473ms / max 1764ms |
| 左栏删除按钮统一 | `electron/rail.html` 的 `.row-remove`（透明底、灰字、悬停转红），覆盖 11 个删除入口 | `tests/rail-remove-button.test.mjs`；回归自测样式签名仅 1 种 |
| 左栏回归自测 | `scripts/qa-rail-regression.mjs`：真实应用里逐分区造数据 → 界面点删除 → 核对存储与磁盘；跑测试时产物目录指向 `<userData>/qa-sandbox` | `docs/qa/0.0.6/rail-regression.json`：17/17 通过 |
| 主进程不再卡 | 产物缩略图改为 `defo-local://` 本地预览协议（主进程只列目录与校验路径，读取走网络服务进程、解码走渲染进程）；数据改动统一广播 `workbench:rail-refresh`；产物目录加 `fs.watch` | `tests/artifact-preview-thread.test.mjs`；回归自测：产物列表接口 24 项 19ms，缩略图 `naturalWidth > 0` |

## 三、逐项对标

### 3.1 Tabbit（闭源）

0.0.6 对齐的部分：

- **标签形态**：Tabbit 有垂直标签栏与 AI 分组；Defo 0.0.6 有垂直标签模式（`ui-settings.verticalTabs`）与本地规则智能分组（`tab-organizer.js`），且分组可一键撤销——这是刻意做保守：分组建议基于本地域名规则，不送云端。
- **收藏检索**：Tabbit 有收藏全文检索；Defo 0.0.6 有书签全文索引（`bookmark-index.js`）。差异在数据来源：Tabbit 的"全文"来自云端同步的收藏体系，Defo 只索引本机导入的内容。
- **经验沉淀**：Tabbit 的妙招可保存、可定时、可分享到妙招广场；Defo 0.0.6 的站点工具包可保存、可定时（`workflow-schedules.json`）、可一键重放，但不跨站执行、无共享广场。

仍强于 Defo 的部分：

- **妙招广场（生态）**：Tabbit 的技能 / 妙招是社区共享的，Defo 没有共享层，也没有云端分发。
- **记忆**：Tabbit 有跨会话全局记忆；Defo 只有站点 learnings 与会话内上下文，刻意不做跨任务自由记忆。
- **输入框整合度**：Tabbit 把地址、搜索、对话、任务、妙招合成一个输入框；Defo 仍是地址栏 + 对话框 + `Ctrl+K` 三个入口。
- **移动端与多设备**：Defo 明确不做。

### 3.2 ego lite（开源，最同构）

0.0.6 对齐的部分：

- **人 / Agent 隔离**：双方都是 Space 并行 + 归属回收。Defo 8 空间 / 8 标签 / 空闲 2 小时回收，工具层有 `browser_close_space` / `browser_list_tasks` / `browser_handoff`。
- **执行原语**：Defo 40 个 `browser_*` 工具覆盖导航、快照、role / text / CSS 定位、悬停 / 拖拽 / 下拉 / 组合键、上传下载、对话框、console / network 诊断、等待条件、checkpoint 断点、PTC 批量。
- **站点经验**：ego 的 learnings 对应 Defo 的 `site-learnings.js`；ego 是"站点级记录"，Defo 把它升级成"可执行的工具包"并接进权限与审批。
- **真实任务基准**：ego 公开 31 任务；Defo 0.0.6 有 40 条（36 本地 + 4 线上），并修复了"一条卡死堵死整轮"与"共享空间互相拖累"两个工程问题。

仍强于 Defo 的部分：

- **内核级 Snapshot**：ego 强调深层 iframe 与内核定制的快照能力；Defo 走 Electron / WebContentsView，快照质量依赖 CDP，不打算 fork 内核去追这个叙事。
- **视觉兜底**：ego / UI-TARS 路线有截图兜底定位；Defo 的定位全部基于 DOM 与可访问性信息，页面画成图片、DOM 里没字（如 canvas 应用）时无从下手。
- **基准可信度**：ego 公开了任务集、评分口径与官方自测成功率（93.5%）；Defo 的任务目录与原始结果在仓库里，但评分口径尚未成文公开。

### 3.3 browser-use 及生态

| 项目 | 定位 | Defo 0.0.6 的对应 | 不跟随的原因 |
| --- | --- | --- | --- |
| browser-use（123k） | 通用浏览器 Agent 基座 | CLI / Skill / MCP 三入口形态一致 | 云端执行、Python REPL 不是产品形态 |
| playwright-mcp（40k） | MCP 浏览器工具 | 快照 + ref 定位同构 | 测试视角，无登录态与风控层 |
| UI-TARS-desktop（40k） | 桌面 GUI Agent | 事件流可回放（轨迹 + 截图） | 全桌面控制、模型绑定 |
| BrowserOS（15k） | Chromium fork Agent 浏览器 | 空间归属、实时接管、事后回放齐备 | Chromium fork + AGPL，Defo 不改内核 |
| stagehand（26k） | 自动化 SDK | observe / act / extract 分层对应快照 / 动作 / 提取 | 库形态，非浏览器 |
| Skyvern（24k） | 视觉 + 工作流引擎 | 工作流即产物（站点工具包）、会话复用（登录分区） | 云端批量架构 |
| Midscene（16k） | 视觉驱动 GUI 测试 | 截图轨迹、aiAssert / aiQuery 对应 `browser_ai_assert` / `browser_ai_query` | 测试中心视角 |
| Nanobrowser（14k） | Chrome 扩展 Agent | 站点 Allow / Ask / Block 已有（`agent-policy.js`） | 扩展权限受限，无法承载完整浏览器形态 |
| steel-browser（8.1k） | 云浏览器 | 会话复用、回放 UI 对应轨迹回放 | 云沙箱定位 |

## 四、Defo 0.0.6 的能力域现状

| 能力域 | 0.0.6 已有 | 剩余缺口 |
| --- | --- | --- |
| 形态与隔离 | 单窗口、`WebContentsView` 真视图、垂直标签可切换、8 空间 / 8 标签 / 空闲回收、人 / Agent 分离 | 标签拖拽重排、标签组首页 |
| 迁移 | 书签 / 历史 / 密码 / Cookie / 扩展五类导入，导入报告给出"可加载 / 不支持及原因" | Firefox 密码导入；扩展只保证"能加载 + 明确不支持"，不承诺 Manifest V3 全兼容 |
| 检索 | 书签全文索引 + 统一搜索（书签 / 历史 / 会话）、命中高亮、键盘导航 | 页内查找（`findInPage`）仍未做；正文索引只覆盖主动保存的内容 |
| 执行 | 40 个工具、PTC 批量、断点续跑、选择器缓存自愈、45 秒单步超时 | 视觉兜底定位；iframe 内键盘焦点管理 |
| 风控 | 站点 × 动作 Allow / Ask / Block、硬确认、幂等回执、注入检测、审计导出 | 审计无按站点 / 动作筛选的界面（导出数据里有） |
| 模型 | 预设一键填表、本地模型探测、连接测试并解释失败原因 | 无多模型并排（刻意不做）；探测只认回环地址 |
| 数据可见性 | 数据去向面板 + 导出 / 清空、本地优先声明可逐项对应到文件 | token 是估算值，不是服务商返回的精确用量 |
| 观测与产物 | 截图轨迹、任务回放、产物画廊（逐项删 / 整段清空）、HTML 导出、主进程零解码 | 产物无标签 / 备注分类 |
| 沉淀 | 站点工具包、妙招定时、工作区、标签分组 | 工具包不可分享（本地文件而已）；无跨设备 |
| 质量 | 40 条真实任务基准 40/40；`npm test` 367 项；左栏回归自测 17 项；界面取证脚本 | 基准评分口径未成文；无跨平台真机验证 |
| 发布工程 | Windows 安装包、开发版图标补丁、更新源校验（版本 / sha256 / 一次性票据） | 代码签名未做；仅 Windows 验证 |

## 五、0.0.7 候选方向（按用户价值排序）

1. **视觉兜底定位**：DOM 定位失败时用页面截图 + 标注让用户或模型指认元素。只做兜底路径，不承诺全自动视觉 Agent。
2. **页内查找**：`findInPage` 接进 `Ctrl+K`，这是日常浏览器最后一块明显缺失。
3. **基准口径成文**：把 40 条任务的评分规则、通过定义、复跑方法写进 `docs/benchmark.md`，并附原始结果文件，回应"自测跑分不可信"的质疑。
4. **审计筛选界面**：按站点 / 动作 / 结果筛选审计条目（数据已在导出里，缺界面）。
5. **产物整理**：产物画廊加标签与备注，长期用户积累上百个文件后能找回。
6. **书签正文扩展**：允许用户选择把打开过的页面正文一并入索引（默认关，尊重隐私），让全文检索覆盖"看过但没收藏"的内容。

## 六、明确不做（与 0.0.5 一致，继续有效）

- 云端同步的书签 / 历史与全文收藏；Defo 只做本地导入、找回与引用。
- Chromium fork / 内核级定制（不追"内核级 Snapshot"叙事）。
- 云端批量执行、远程浏览器集群、移动端。
- 多模型同答、模型订阅商城、捆绑模型额度。
- 自动付款、长链条代办、未经请求的 AI 建议。
- 妙招 / 工具包的云端共享广场（本地导出 / 导入文件可以，平台不做）。

## 七、0.0.8 增补（2026-12-08）

0.0.8 没有扩张平台边界，而是把 0.0.6 / 0.0.7 已暴露的长期使用缺口补成可验证能力：

| 缺口 | 0.0.8 处理 | 证据 |
| --- | --- | --- |
| 方案带不走 | 工具包 / 妙招导出为 `.defo-plan.json`，导入过工具白名单、站点归属与硬确认 | `tests/plan-portability.test.mjs`、`docs/qa/0.0.8/rail-regression.json` |
| 产物找不回 | 标签、备注、任务归档与名称 / 类型 / 时间 / 标签过滤、中文搜索 | `tests/artifact-meta.test.mjs`、左栏回归 |
| 升级不放心 | 0.0.5 / 0.0.6 / 0.0.7 → 0.0.8 三条覆盖安装路径，15 项数据与备份逐项核对 | `docs/qa/0.0.8/upgrade-matrix.json` |
| 大索引卡主进程 | 书签 / 历史查询搬进 worker，索引按 mtime 重载，失败降级 | `tests/search-worker.test.mjs` |
| 深度索引隐私 | 页面正文入索引默认关闭，关闭后清正文；清空入口明确 | 左栏回归、发布说明 |

本节不新增对 Tabbit、ego lite 或 browser-use 的能力判断；竞争对照仍以 0.0.6 的公开资料与本地实测为准。

## 八、来源

- Tabbit 入门指南：https://www.tabbit.com/guide/usage
- Tabbit CLI 工程实践：https://www.tabbit.com/blog/2026-10-27-tabbit-cli-engineering
- ego lite 仓库与 README：https://github.com/citrolabs/ego-lite
- ego-browser SDK 与 Skill：https://github.com/citrolabs/ego-lite/tree/main/package/ego-browser
- browser-use：https://github.com/browser-use/browser-use
- 其余 GitHub 项目星数为 2026-12-03 查询的约数，见 `docs/competitor-analysis-0.0.5.md` 第七节同一份来源清单。
- 本地实测依据：`benchmarks/real-results.json`（0.0.6，live，40/40）、`docs/qa/0.0.6/ui-evidence.json` 与 `rail-regression.json`、各功能对应单元测试。
