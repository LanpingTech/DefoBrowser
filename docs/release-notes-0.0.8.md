# Defo智能浏览器 0.0.8 更新说明

日期：2026-12-08
状态：已发布（2026-12-08）。GitHub Release v0.0.8、线上更新源与官网 0.0.8 内容已上线。

0.0.8 补的是“积累可带走、升级可放心”：方案能导出/导入，产物能整理，检索不卡主进程，深度索引默认关闭，并用三条覆盖安装路径核对数据保留。

## 重点更新

### 1. 方案（工具包 + 妙招）导出 / 导入

- 新增 `.defo-plan.json` 格式，带 schema 版本、方案类型、站点、步骤、启用状态、导出时间与 Defo 版本。
- 左栏工具包 / 妙招行新增「导出」，分区头新增「导入方案」；同名冲突支持覆盖 / 改名 / 跳过。
- 导入过三道闸：已知 `browser_*` 工具白名单（含嵌套 batch）、站点归属校验、导入后每一步仍走站点策略与硬确认。
- 导入文件里的 `allow` / `approve` / `autoApprove` / `policy` 字段一律剥离；审计标注「来自导入方案」。

### 2. 覆盖安装与升级可靠性

- 新增 `scripts/qa-upgrade-matrix.mjs`：独立临时目录安装旧版 → 备份关键数据 → 覆盖安装新版 → 核对 userData / DSH 会话 / 登录分区 / 产物与轨迹字节。
- 升级前备份关键配置与加密保险箱，权限限制到当前用户；失败保留现场并给出回滚路径，不自动回滚。
- 升级矩阵：0.0.5 / 0.0.6 / 0.0.7 → 0.0.8 三条路径 3/3 通过；每条 15 项数据与 15 项备份哈希一致，证据 `docs/qa/0.0.8/upgrade-matrix.json`。

### 3. 产物整理

- 每个产物可加多标签、备注与任务归档；元数据写 `userData/artifact-meta.json`，不改动下载文件本身。
- 左栏产物画廊新增名称 / 类型 / 时间 / 标签过滤与中文备注搜索；删除产物 / 清空产物同步清理元数据。

### 4. 检索线程化 + 深度索引（默认关）

- 书签 / 历史全文检索搬进 worker 线程，主进程只保留写索引与降级兜底；索引文件按 mtime 失效重载。
- 新增「深度索引」开关，默认关闭；开启后才把打开过的页面正文写入索引，关闭后清除已有正文但保留网址与标题。
- 设置里明确提供「清空正文索引」；worker 异常或超时时降级回主进程，不向用户报错。

## 验证

- `npm run check`：182 个文件通过语法检查。
- `npm test`：410 项单元测试全部通过。
- 左栏回归自测（真实应用，`DEFO_QA_RAIL=1`）：22/22 通过，新增方案往返、产物标签/搜索、深度索引开关三项；证据 `docs/qa/0.0.8/rail-regression.json`。
- 界面证据：`docs/qa/0.0.8/`，滚动提示折叠后隐藏通过。
- 40 条自动真实任务基准：40/40 通过，p50 781 ms / p95 1895 ms / max 3051 ms（`benchmarks/real-results.json`，`catalogVersion: 2`，`runCount: 40`，`manualSkipped: 10`）。
- 升级矩阵：0.0.5 / 0.0.6 / 0.0.7 → 0.0.8 三条路径 3/3 通过；每条 15 项数据与 15 项备份哈希一致，证据 `docs/qa/0.0.8/upgrade-matrix.json`。

## 已知限制

- 安装包未签名，Windows SmartScreen 可能提示未知发布者。
- 正式验证范围为 Windows 10/11 x64；macOS / Linux 构建配置保留但未实机验证。
- 深度索引关闭时只清正文，不删除历史网址与标题；重新开启后需要重新访问页面才会再次写入正文。
- 方案导入只接受已知浏览器工具；模型指认、云端共享广场与自动视觉定位仍不在本版范围。

## 安装包

- 文件：`dist/Defo-Setup-0.0.8.exe`
- 大小：242,927,644 字节（约 232 MiB）
- SHA256：`46f92f618e2e48c428cba841342eaefffc963bc8dec6749aa3c4d7e9ef5f974b`

## 发布地址与线上校验（2026-12-08）

- GitHub Release：https://github.com/LanpingTech/DefoBrowser/releases/tag/v0.0.8
- 官网：https://lanping.tech/defo/ （已换 0.0.8 介绍与截图，下载按钮读取 latest.json）
- 线上更新源：https://lanping.tech/defo/latest.json 返回 `version: 0.0.8`，sha256 `46f92f61…`
- 线上安装包：https://lanping.tech/defo/Defo-Setup-0.0.8.exe （HTTP 200，Content-Length 242,927,644）
- 远端 `sha256sum`：`46f92f618e2e48c428cba841342eaefffc963bc8dec6749aa3c4d7e9ef5f974b`，与本地及清单一致。
- GitHub Release 资产 digest：exe `sha256:46f92f61…`，latest.json `sha256:d1894f96…`。
- 官网文件校验：`index.html` sha256 `010389b8…`，`assets/screenshot.png` sha256 `14e60582…`。