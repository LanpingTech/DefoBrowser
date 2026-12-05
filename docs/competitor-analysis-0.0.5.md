# Defo 0.0.5 竞品分析

日期：2026-12-05
范围：Tabbit、ego lite，以及 GitHub 上最相关的 AI 浏览器 / 浏览器 Agent 项目。
目标：找出 Defo 没做、但对“智能浏览器基本形态”有实际帮助的能力，作为 0.0.4 / 0.0.5 的功能依据。

## 一、结论

Defo 已经有和头部产品同构的骨架：真实浏览器视图、人 / Agent 分离的空间、站点 + 账号登录态、任意 Agent 可接入的 CLI / Skill / MCP。差距不在“有没有 AI 对话”，而在五件事：

1. **执行原语不完整**：截图、上传下载、悬停拖动、下拉选择、控制台 / 网络诊断、等待条件缺失，遇到真实业务页面容易断。
2. **空间只可看、不好控**：有任务卡片和 handoff，但缺少空间内标签清单、停止 / 接管 / 保留结果页、运行状态与产物的统一控制台。
3. **缺少风险分级与可恢复执行**：只有全局接入开关和审计，没有按站点 / 动作的允许·询问·阻止，也没有幂等回执，写操作重试有风险。
4. **登录态迁移仍是单站手工**：逐站导入 Cookie，缺少一次迁移全部站点、登录失效检测与提醒。
5. **上下文入口和经验沉淀弱**：地址栏、会话、对话彼此分离；没有选区 / 截图提问、标签引用、可复用妙招 / 工作流、站点经验。

0.0.4 建议只做“执行与可控性”这一层，先把真实网页任务做扎实；上下文入口、工作流、记忆放到 0.0.5 / 0.0.6。

> **0.0.5 已落地（2026-12-05）**：在执行原语和风险策略之上，本期补齐了提示词注入检测与审计、Chrome / Edge 密码导入与本机加密保险箱、按会话切换模型并在重启后恢复、任务步骤可见与轨迹回放、@ 标签组 / 当前截图引用、回答完成后的自动出处校验。上下文边界与可控性仍是下一阶段重点。

## 二、对标对象

### 2.1 Tabbit（美团，闭源）

Tabbit 是 AI 原生 Chromium 浏览器，抓的是“日常浏览 + 办公学习”人群。它把地址、搜索、对话、任务、妙招合并在一个输入框，支持 `@` 引用标签页 / 标签组 / 收藏 / 本地文件，`/` 唤起妙招和“用脚本改网页”。浏览器侧有垂直标签栏、AI 智能分组、标签组首页；对话侧有划词、区域截图、全局截图、OCR / 翻译；Agent 侧支持跨页任务、定时任务、产物输出、全局记忆、妙招广场。

工程上，Tabbit CLI + Skill 让外部 Agent 直接驱动浏览器：任务拥有标签页 / 标签组，空闲 90 秒释放归属，任务可恢复；提供 Playwright 风格 API、ARIA 快照、actionability、request-id 幂等回执和站点 playbook。官方称 25 类 Agent 可自动安装 Skill。

可借鉴：per-task 标签归属、运行中可接管/停止、请求回执、选区/截图上下文、保存任务为妙招、定时任务与实时观测。
不照搬：收藏全文与云端历史（Defo 只做本地书签 / 历史导入与找回，不做云端同步）、云端多模型同答、移动端同步。

### 2.2 ego lite（开源，最同构）

ego lite 是“为 Agent 设计的浏览器”：人一个 Space，每个 Agent 一个 Space，并行不抢标签；`ego-browser` Skill 把 snapshot、click、fill、wait、capture 等包装成页内 JS，任意 Agent CLI 可接入；首次启动可迁移 Chrome 登录态；强调内核级 Snapshot（含深层 iframe）、本地数据、站点 learnings、任务结束可保留结果页给用户。

SDK 暴露的 Page API 覆盖 goto/reload、waitForURL/NetworkIdle/Function、click/dblclick/hover/dragAndDrop/fill/selectOption/press、文件上传 / 文件选择器、下载保存、对话框、鼠标键盘、截图、evaluate、CDP、page.fetch、popup 事件；TaskSpace 有 ownership、handOff、waitForControl、finish({keep})、adopt/release 页面。官方还发布了 Real-World Bench（31 个真实网站任务），用速度和成功率做竞争叙事。

可借鉴：执行原语齐全、页面归属与保留、代码化多步执行、站点经验、真实任务基准。
不照搬：依赖内核定制的最强 Snapshot 叙事（Defo 走 Electron/WebContentsView，不应模仿其实现路径）。

### 2.3 GitHub 生态（star 数为 2026-12-03 查询，约数）

| 项目 | 定位 | 值得借鉴 | 不照搬 |
| --- | --- | --- | --- |
| browser-use/browser-use（123k） | 通用浏览器 Agent 基座 | 代码化多步、CLI/Skill/MCP 三入口、云端任务 | 云端执行与 Python REPL |
| citrolabs/ego-lite（26k） | 与 Defo 最同构的 Agent 浏览器 | Space 并行、Page API、登录迁移、learnings | 内核级 Snapshot |
| bytedance/UI-TARS-desktop（40k） | 桌面 GUI Agent | DOM/视觉混合感知、事件流回放 | 全桌面控制、模型绑定 |
| microsoft/playwright-mcp（40k） | MCP 浏览器工具 | 无障碍树快照、ref 稳定定位、多标签 | 测试视角，缺登录态 |
| browseros-ai/BrowserOS（15k） | Chromium fork Agent 浏览器 | 标签组归属、实时旁观、事后回放、登录交接 | Chromium fork + AGPL |
| browserbase/stagehand（26k） | 浏览器自动化 SDK | observe/act/extract 分层、选择器缓存自愈 | 库形态，非浏览器 |
| Skyvern-AI/skyvern（24k） | 视觉 + 工作流引擎 | 工作流即产物、2FA/凭据、会话复用 | 云端批量架构 |
| web-infra-dev/midscene（16k） | 视觉驱动 GUI 测试 | 截图兜底、aiAssert/aiQuery、YAML 用例 | 测试中心视角 |
| nanobrowser/nanobrowser（14k） | Chrome 扩展 Agent | 每任务标签组、站点 Allow/Ask/Block | 扩展权限受限 |
| simular-ai/Agent-S（13k） | 计算机使用 Agent | 动作分级审批、handoff 草稿 | 坐标点击为主 |
| steel-dev/steel-browser（8.1k） | 云浏览器基础设施 | 会话复用、回放 UI | 云沙箱定位 |

横向归纳，AI 浏览器基础形态的必备能力是：

- **视图隔离**：人的标签与 Agent 空间分离、归属可见、并行配额回收；
- **页面理解**：结构化快照 + 增量 + 视觉兜底；
- **执行**：单步工具与代码化批量双轨，选择器缓存与自愈；
- **身份**：站点 + 账号分区、Chrome 迁移、跨任务复用；
- **风控**：读 / 写 / 提交 / 支付分级，站点 Allow/Ask/Block，暂停接管；
- **可观测**：步骤流、截图轨迹、回放归因；
- **沉淀**：工作流 / 妙招、站点记忆、定时任务；
- **接入**：MCP + CLI + Skill，本地优先、多模型协议。

## 三、Defo 现状与差距

| 能力域 | Defo 已有 | 主要缺口 |
| --- | --- | --- |
| 浏览器形态 | 单窗口、真实 WebContentsView、地址栏 / 前进后退 / 刷新、左右面板可拖拽 | 下载管理、上传、页面内查找、权限提示等日常浏览器能力 |
| 隔离与并行 | 「我的浏览」与任务空间隔离，最多 8 空间 / 8 标签，空闲 2 小时回收 | 空间标签清单、运行状态、停止 / 接管 / 保留结果页的统一控制台 |
| 页面理解 | 快照 + ref、跨域 iframe、snapshot diff、Markdown 提取 | 截图工具 / 视觉兜底、ARIA / 文本 / CSS 多种定位、actionability |
| 执行 | open / snapshot / click / fill / type / press / scroll / content / execute / wait / tabs / batch | 悬停 / 双击 / 拖拽 / 下拉选择、上传下载、对话框、popup、等待 URL / 网络空闲 / 函数 |
| 诊断 | 内部已记录 console / network，支持截图 / PDF 能力 | 未暴露给 Agent；无任务级诊断视图 |
| 风控 | 外部 Agent 全局开关、审计、handoff | 按站点 / 动作 Allow/Ask/Block，提交前确认，敏感操作分级 |
| 可靠性 | 空间上限、TTL、batch、工具错误回传 | request-id 幂等回执、失败恢复、重试保护 |
| 身份 | 站点 + 账号独立分区、活动账号注入、单站 Chrome Cookie 导入 | 批量 Chrome 迁移、登录失效检测 / 提醒 |
| 上下文 | 地址栏、会话、对话分离；已有左栏搜索 | 选区 / 截图提问、@ 标签 / 空间、命令面板 |
| 观测 | 文本操作轨迹、结果表格、CSV/Excel 导出 | 截图轨迹、任务回放、产物画廊 |
| 沉淀 | 适配器、PTC、Skill、benchmark 脚本 | 可复用妙招 / 工作流、站点经验、定时任务 |
| 接入 | 外部 Agent CLI / Skill / MCP、审计面板 | Skill 版本自检、其他 Agent 安装路径探测 |
| 基准 | 本地静态站微基准 | 真实网站任务基准与成功率 |

## 四、0.0.4 建议范围（P0）

### 1. 执行原语包

把真实网页任务常用但缺失的动作补齐，并收敛为少量分组工具，避免工具数量爆炸：

- 截图：viewport / full page / element，产物落盘，MCP 返回图片内容，任务轨迹可查看；
- 文件：下载拦截与保存、下载列表、文件上传 / 文件选择器；
- 交互：双击、悬停、拖拽、下拉选择、组合键、元素滚动入视；
- 诊断：console、network、页面对话框、popup；
- 等待：URL、selector 状态、network idle、页面函数；
- 定位：在 ref 之外支持 role / text / CSS 定位与 actionability 检查。

验收：在真实站点完成“登录态下下载文件、上传文件、操作下拉框、读取失败请求 / 控制台错误、等待异步完成后截图”的完整任务。

### 2. 空间控制台

- 左栏任务卡展示空间内标签、运行状态、归属（Agent / 人工）、最近动作；
- 支持停止、接管、继续、保留结果页给用户、关闭并清理；
- 外部空间与内部任务统一呈现；
- 任务轨迹加入截图缩略图，可查看 / 导出关键步骤。

验收：两个 Agent 空间并行时，能从一个空间接管、停止另一个空间、保留其中一个结果页，互不影响。

### 3. 风险分级与幂等回执

- 站点级 Allow / Ask / Block（读取、填写、提交、下载、上传、支付分级）；
- 提交 / 支付 / 删除等写操作前请求用户确认；
- 外部 Agent 请求支持 request-id、结果回执查询，避免超时后重复提交；
- 审计面板展示风险级别与结果。

验收：写操作未确认不会执行；同一 request-id 重试不会产生第二次提交；审计可回溯。

### 4. Chrome 批量登录迁移与会话健康

- 一次导入 Chrome 全部站点 Cookie（仍按站点 + 账号分区），支持选择域名范围；
- 登录态失效检测：打开站点时判断是否掉登录，给出提醒与重新登录入口；
- 书签与历史仅做本地导入、找回与引用，不做云端同步或跨设备批量执行。

验收：关闭 Chrome 后一次迁移常用站点，Agent 任务直接复用登录态；某个站点失效时有明确提示。

## 五、后续版本（不在 0.0.4）

- **0.0.5 上下文入口**：选区 / 区域截图提问、@ 当前标签 / 空间 / 文件、统一命令栏（网址 / 搜索 / 对话 / 任务 / 技能）、对话中引用页面上下文。
- **0.0.5 观测与工作流**：截图级任务回放、把成功任务保存为可参数化妙招 / 工作流、定时执行。
- **0.0.6 记忆与经验**：站点 learnings、选择器缓存自愈、长任务压缩与断点续跑。
- **0.0.6 交付与验收**：aiAssert / aiQuery、结构化结果断言、PDF / HTML / 图片等产物。
- **0.1.0 封版**：真实网站基准集（参考 ego 的 Real-World Bench）、稳定性、性能、文档与跨平台体验。

## 六、明确不做

- 云端同步的书签 / 历史与全文收藏体系；Defo 只做本地书签、历史导入与找回；
- Chromium fork / 内核级定制；
- 云端批量执行、远程浏览器集群；
- 多模型同答、移动端同步、模型订阅商城；
- 为演示而做的“AI 摘要卡片”等花架子。

## 七、来源

- Tabbit 入门指南：https://www.tabbit.com/guide/usage
- Tabbit CLI 工程实践：https://www.tabbit.com/blog/2026-10-27-tabbit-cli-engineering
- Tabbit 本机 CLI 与 Skill（v1.24 实测）：标签归属 / claim / receipt / Playwright API / playbooks
- ego lite 仓库与 README：https://github.com/citrolabs/ego-lite
- ego-browser SDK 与 Skill：https://github.com/citrolabs/ego-lite/tree/main/package/ego-browser
- browser-use：https://github.com/browser-use/browser-use
- BrowserOS：https://github.com/browseros-ai/BrowserOS
- UI-TARS-desktop：https://github.com/bytedance/UI-TARS-desktop
- Playwright MCP：https://github.com/microsoft/playwright-mcp
- Stagehand：https://github.com/browserbase/stagehand
- Skyvern：https://github.com/Skyvern-AI/skyvern
- Midscene：https://github.com/web-infra-dev/midscene
- Nanobrowser：https://github.com/nanobrowser/nanobrowser
- Agent-S：https://github.com/simular-ai/Agent-S