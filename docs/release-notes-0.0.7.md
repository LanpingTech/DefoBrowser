# Defo智能浏览器 0.0.7 更新说明

日期：2026-12-07
状态：已发布（2026-12-07）。GitHub Release v0.0.7、线上更新源与官网 0.0.7 内容已上线。

0.0.7 补的是“每天愿意用”和“定位失败还能继续”的底线能力，同时把 0.0.6 实测发现的两处问题一并修掉。

## 修复

### 数据去向没有记录来源和提示词 token

- 兼容 DSH 的 `data.content` 用户事件，跳过 `time-context` / `runtime-context` / `skill-catalog` 注入内容。
- 真实会话复验：3338 字符提问、1 个来源、估算 prompt token 944（修复前记录为 0）。

### 外部 Agent 保存工具包后左栏不自动刷新

- 工具包保存 / 启停 / 删除成功后广播 `site-toolkits`，左栏无需手动刷新。

## 重点更新

### 1. 页内查找

- `Ctrl+F` 在顶栏下方唤起查找条，支持命中计数、上一个 / 下一个、Enter 循环、Shift+Enter 反向与 Esc 关闭清除高亮。
- 查找跟随当前浏览标签，`Ctrl+F` 与 `Ctrl+K` 不抢键；命令菜单也有「页内查找」入口。

### 2. 下载管理

- 人类页面下载自动保存到系统「下载」目录，重名自动加序号，不再弹系统“另存为”。
- 左栏「本次下载」实时显示文件名、进度、来源标签与完成 / 失败 / 取消状态；支持打开、在文件夹中显示、移除记录。
- 清空记录只清列表，不删除磁盘文件；记录只在本次运行内保存，不写历史。
- Agent 下载仍走独立保存路径与产物目录。

### 3. 定位失败的人工兜底

- DOM 定位失败时截图当前页面，在右栏弹出指认窗；人点一下目标后，应用反解为选择器或坐标并继续任务。
- 普通元素缓存 selector；canvas / 图片热点缓存坐标，同一目标下次直接复用，不再要求指认。
- 无人应答 30 秒按原路径失败，错误回执带截图路径；外部无人值守路径不会挂死。
- 指认只负责“找到元素”，点击本身仍走站点策略与硬确认；审计显示“人工指认”，轨迹记录 `pinpoint` 步骤。

### 4. 基准口径成文

- `CATALOG_VERSION = 2`；`--list --json` 输出任务集版本、数量、人工任务数与任务名；`--json` 输出机器可读报告。
- `docs/benchmark.md` 新增“判定口径”：通过定义、各 `check` 判定器、45 秒调用超时、独立 space、无自动重试与复现环境。
- 任务目录扩到 50 条：40 条自动 + 10 条 `manual: true` 视觉兜底任务；默认无人值守仍只跑 40 条，`--manual-only` 只跑人工指认任务。

### 5. 审计筛选与导出

- 左栏「智能体接入」新增站点 / 动作 / 结果三个筛选；主进程保留最近 30 条。
- 支持导出当前筛选的 CSV / JSON，CSV 带 BOM，中文表头可直接用 Excel 打开。

## 验证

- `npm run check`：172 个文件通过语法检查。
- `npm test`：396 项单元测试全部通过。
- 左栏回归自测（真实应用，`DEFO_QA_RAIL=1`）：19/19 通过，新增页内查找与本次下载两项；证据 `docs/qa/0.0.7/rail-regression.json`。
- 界面证据（`DEFO_QA_EVIDENCE=1`）：`docs/qa/0.0.7/`，含 300/360px 排版、深色模式、模型预设与滚动提示。
- 40 条自动真实任务基准：40/40 通过，p50 728 ms / p95 1734 ms / max 3758 ms（`benchmarks/real-results.json`，`catalogVersion: 2`，`runCount: 40`，`manualSkipped: 10`）。
- 10 条人工指认基准（`--manual-only`）：10/10 通过；同一 canvas 目标二次调用走缓存 158 ms，不再弹指认窗；无人值守失败 88 ms 且回执带截图路径。
- 可从 0.0.6 覆盖升级，保留原有配置与会话。

## 已知限制

- 安装包未签名，Windows SmartScreen 可能提示未知发布者。
- 本轮完成安装包构建与版本资源核对，但未在干净沙箱做 0.0.6 → 0.0.7 覆盖安装实测；升级前建议先备份配置。
- 正式验证范围为 Windows 10/11 x64；macOS / Linux 构建配置保留但未实机验证。
- 视觉兜底是“人指一下”，不是全自动视觉 Agent；无人值守时只失败并附截图，不自动猜坐标。
- 人工指认窗只在应用可见且 `DEFO_AGENT_AUTO_APPROVE` 未开启时出现；30 秒无应答按原路径失败。
- 数据去向 token 为估算值；站点工具包不跨站执行；Chrome v20 App-Bound 加密密码仍不支持解密。

## 安装包

- 文件：`dist/Defo-Setup-0.0.7.exe`
- 大小：242,904,663 字节（约 232 MiB）
- SHA256：`e495d8413efa2ca2a16c3102320c233f976f458b14838a9e5e60aecc8193d3a8`

## 发布地址与线上校验（2026-12-07）

- GitHub Release：https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.7
- 官网：https://lanping.tech/defo/ （已换 0.0.7 介绍与截图，下载按钮读取 latest.json）
- 线上更新源：https://lanping.tech/defo/latest.json 返回 `version: 0.0.7`，sha256 `e495d841…`
- 线上安装包：https://lanping.tech/defo/Defo-Setup-0.0.7.exe （HTTP 200，Content-Length 242,904,663）
- 远端 `sha256sum`：`e495d8413efa2ca2a16c3102320c233f976f458b14838a9e5e60aecc8193d3a8`，与本地及清单一致。
- GitHub Release 资产 digest：exe `sha256:e495d841…`，latest.json `sha256:1aac08db…`；Release 附件使用本地最终包。
- 官网文件校验：`index.html` sha256 `c68e896a…`，`assets/screenshot.png` sha256 `bf41a0fc…`。