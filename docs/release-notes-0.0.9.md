# Defo智能浏览器 0.0.9 更新说明（Windows-only）

日期：2026-12-08
状态：**已发布（2026-12-08，Windows-only）**。仅支持 Windows 10 / 11 x64；macOS / Linux 的构建配置保留，但本版不生成、不验证、不提供下载。

0.0.9 是 1.0 前的收尾版：补崩溃恢复、长任务托管、误删恢复和诊断面板，并把 `browser_*` 工具面冻结为 1.0 API 基线。跨平台范围明确收窄为 Windows，不再用“未验证”拖着发布。

## 重点更新

### 1. 崩溃恢复与会话续跑

- 新增 `electron/recovery-snapshot.js`：原子写入、权限 0600、30 天清理，只保存状态，不保存提示词原文、页面正文或审批摘要。
- 关键节点（任务/审批变化）与每分钟周期写快照；正常退出标记 `cleanExit`，强杀后下次启动提示“上次异常退出，已恢复…”。
- 启动恢复 Agent 任务卡与归属；未提交审批直接作废并提示，**不重复弹窗**；已执行写操作不重放。
- 持久化 request-id 收据（`agent-receipts.json`）：同一空间、同一 requestId 在重启后仍返回原收据，避免外部 Agent 重试造成重复提交。
- 强杀 3 轮验证：任务、审批、书签、工作区、历史、浏览标签、深度索引开关、产物文件全恢复；证据 `docs/qa/0.0.9/crash-recovery.json`。

### 2. 长任务托管：可选模型指认 + 安全重试

- 左栏设置新增「模型指认」开关。开启后定位失败先把截图交给当前会话配置的视觉模型，模型只返回坐标建议；点击仍走站点策略、`action-limit` 与硬确认。
- 无模型或模型失败时完全回退 0.0.7 的「人指一下」；审计记录 `source=model|human`，失败任务标记“需人工”后继续队列。
- 新增 `electron/retry-policy.js`：只对导航 / 只读类工具的网络或超时错误重试（默认 2 次、指数退避）；下载、提交、点击、填写、上传、脚本、批量、妙招与工具包一律不自动重试，避免重复副作用。
- 10 条人工指认基准：模型开启 10/10；关闭模型走人工回退 10/10（回退用夹具公开坐标模拟点选，非真人）；证据 `docs/qa/0.0.9/model-pinpoint.json`、`docs/qa/0.0.9/human-fallback.json`。

### 3. 回收站（产物 / 书签 / 工作区 / 方案）

- 新增 `electron/local-trash.js`：四类删除先移入 `userData/trash` 与 `local-trash.json`，保留 30 天，支持单项恢复与一键清空。
- 产物恢复文件与标签/备注；书签恢复后重新进索引；工作区恢复实体、分组与仍打开的标签归属；妙招/工具包恢复仍过方案白名单校验。
- 删除项不再出现在列表、搜索与导出；回收站内容不进入检索索引，也不进任何导出。
- 左栏新增「回收站」分区。

### 4. 诊断与性能面板

- 左栏新增「诊断」分区：当前页最近 100 条 console / network 事件、worker 状态、最近检索耗时、索引文件大小、RSS / 堆内存。
- 全部内容经 `redactSensitive` 与额外 Cookie / Authorization / 密钥模式脱敏；导出前再扫一遍，命中即拒绝导出。
- 诊断接口 20 次采样 p95 **2 ms**（目标 <100 ms）。

### 5. 硬化与 1.0 工具冻结

- `docs/browser-tools-freeze.md` 冻结 40 个 `browser_*` 工具与 MCP 别名；1.0 前不新增、不改名、不删除。
- 左栏回归自测从 22 项扩到 **26 项**，新增回收站四类恢复、删除后不进搜索/列表、诊断脱敏与 p95。
- 自动基准任务集升到 `CATALOG_VERSION = 3`，人工任务新增 `target` 可见描述供模型指认。

## 验证

- `npm run check`：200 个文件通过语法检查。
- `npm test`：449 项，448 通过、1 项跳过（仅 POSIX 权限断言）。
- 左栏回归：26/26，证据 `docs/qa/0.0.9/rail-regression.json`。
- 崩溃恢复：3/3，证据 `docs/qa/0.0.9/crash-recovery.json`。
- 40 条自动真实任务：40/40，p50 687 ms / p95 1,833 ms / max 4,342 ms，`catalogVersion: 3`，证据 `docs/qa/0.0.9/benchmark-auto.json`。
- 模型指认：10/10；无模型人工回退：10/10（回归钩子）。
- 升级矩阵：0.0.8 → 0.0.9 覆盖安装 1/1，15 项数据与备份保留；证据 `docs/qa/0.0.9/upgrade-matrix.json`。
- 界面证据：`docs/qa/0.0.9/`，滚动提示按实际滚动量隐藏/显示通过；诊断与回收站截图已补。

## 已知限制

- **0.0.9 仅支持 Windows 10 / 11 x64**。macOS / Linux 构建配置保留在 `package.json`，但本版不生成安装包、不做真机验证、不在下载入口提供；1.0 前再单独评估。
- 安装包未签名，Windows SmartScreen 可能提示未知发布者。
- 崩溃恢复只恢复状态，不重放已执行的副作用步骤；已发出的写操作依靠 request-id 收据去重。
- 模型指认读取本机已配置的模型提供商密钥（只用于请求模型，不写日志、不进快照），需要当前会话模型支持视觉；模型给错坐标时仍可能点错，故默认关闭。
- 回收站恢复工作区时，已关闭的标签不会重新创建；仍打开的标签会恢复工作区与分组归属。
- 方案恢复仍会校验白名单，但人工编辑过的妙招内容如被截断会在恢复时拒绝。

## 安装包（Windows）

- 文件：`dist/Defo-Setup-0.0.9.exe`
- 大小：242,943,939 字节
- SHA256：`ac2149b4d0cf39b4c4157ed481f51cd17cff86cdab040ee515bf78f32411672d`
- 覆盖安装：0.0.8 → 0.0.9 已通过。

## 平台边界

- Windows：安装、启动、核心流程与覆盖升级通过。
- macOS / Linux：本版 `out-of-scope`，不提供安装包，不算发布阻塞。
- 证据：`docs/qa/0.0.9/platform-matrix.json`。
## 发布地址与线上校验（2026-12-08）

- GitHub Release：https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.9（Release ID 473174532）
- 官网：https://lanping.tech/defo/ （已换 0.0.9 Windows-only 介绍与截图，下载按钮读取 latest.json）
- 线上更新源：https://lanping.tech/defo/latest.json 返回 `version: 0.0.9`，sha256 `79f4173d…`
- 线上安装包：https://lanping.tech/defo/Defo-Setup-0.0.9.exe （HTTP 200，Content-Length 242,943,939）
- 远端 `sha256sum`：`ac2149b4d0cf39b4c4157ed481f51cd17cff86cdab040ee515bf78f32411672d`，与本地及清单一致。
- GitHub Release 资产：exe `sha256:ac2149b4…`，latest.json `sha256:79f4173d…`。
- 官网文件校验：`index.html` sha256 `02567734…`，`assets/screenshot.png` sha256 `4bf13edc…`。
- 平台边界：Windows 安装/启动/覆盖升级通过；macOS / Linux 为显式 `out-of-scope`，不提供下载。
