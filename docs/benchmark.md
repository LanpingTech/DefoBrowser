# 外部 Agent 桥接与真实任务基准

## 一、桥接基准

测量对象：`Defo智能浏览器` 开发版（0.0.4 历史数据），外部 Agent loopback 桥接 `/call` 接口。0.0.5 的真实任务基准见第二节，0.0.6 的 40 条任务基准见第三节，界面延迟见第四节。

### 方法

- 本地静态站点：`127.0.0.1` 主页面（200 链接、30 输入框、20 按钮）+ 跨域 iframe（`localhost`，40 按钮），两端口同源策略下互为跨域。
- 直接以 HTTP 调用桥接，包含网络与 IPC 全链路；每项先预热 2–3 次，再取 10–15 次样本。
- 快照限制 `limit=200`，跨域框架元素合并后共 240 个元素；响应体积 25,489 B。
- 设备：Windows 本机，开发版 Electron 44，单进程 dsh 运行时已就绪。

### 结果（2026-12-04，0.0.4 历史数据）

| 操作 | n | p50 (ms) | p95 (ms) | max (ms) | avg (ms) | 响应 (B) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| open（导航+快照） | 15 | 556.3 | 575.7 | 575.7 | 552.0 | 25,489 |
| snapshot（含跨域框架） | 15 | 32.5 | 2,220.5 | 2,220.5 | 178.0 | 25,489 |
| snapshot diff（无变化） | 15 | 30.3 | 36.2 | 36.2 | 30.9 | 435 |
| content markdown | 15 | 5.7 | 8.3 | 8.3 | 6.2 | 10,818 |
| execute 简单脚本 | 15 | 3.5 | 5.2 | 5.2 | 3.7 | 23 |
| click-ref 页面按钮 | 10 | 73.9 | 208.0 | 208.0 | 81.5 | 4 |
| click-ref 跨域框架按钮 | 10 | 3.7 | 701.7 | 701.7 | 73.8 | 4 |
| batch 20 步 execute | 10 | 15.0 | 16.4 | 16.4 | 15.3 | 873 |
| open 新标签 | 6 | 606.5 | 635.0 | 635.0 | 613.8 | 16,609 |
| list-tabs | 10 | 3.0 | 13.2 | 13.2 | 4.0 | 110 |

### 结论

- 页面就绪后的轻量操作仍在毫秒级：execute ≈ 3.5 ms，content ≈ 5.7 ms，diff 快照 ≈ 30 ms / 435 B。
- 全量快照（240 元素，含跨域框架）p50 约 33 ms；本轮出现一次 2.22 s 的 p95 离群值，跨域点击也出现一次 0.70 s 离群值。基准未做系统隔离，p50 稳定，离群值保留在 `benchmarks/results.json` 原始数据中。
- click-ref 页面按钮的 p50 从 0.0.3 的约 12 ms 升到约 74 ms，原因是 0.0.4 在点击前加入可见、可用、稳定三项可操作性检查与选择器缓存自愈；跨域框架按钮的 p50 仍约 3.7 ms。
- 导航仍是主要成本（约 0.56–0.61 s），由真实页面加载决定。
- 受控 batch 20 步约 15 ms，说明顺序执行本身开销可忽略，适合把多步操作合并为一次调用。脚本在清理夹具连接后正常退出，单次完整基准约 25 s。

## 二、真实任务基准

2026-12-04 对 0.0.5 候选版本执行 `npm run bench:real`，结果 `benchmarks/real-results.json`（记录 `version: 0.0.5`、`live: true`）。

夹具站点覆盖：表单筛选与异步等待、悬停/双击、下拉选择、角色定位、AI 查询/断言、断点读取、文件上传、下载、控制台错误、网络 500 和原生确认框；另有两项线上任务（example.com、Bing 搜索页）。脚本只在运行期间为 `127.0.0.1` 临时放行上传/下载策略，结束后按原字节恢复 `agent-approvals.json`。

| 任务 | 结果 | 耗时 (ms) | 关键校验 |
| --- | --- | ---: | --- |
| 订单筛选与异步结果 | 通过 | 1,879 | 关键词、下拉、异步节点、文本与值断言 |
| 悬停双击与下拉 | 通过 | 1,229 | hover、double-click 状态 |
| 角色定位与自然语言断言 | 通过 | 920 | role click、页面标题问答、语句断言、断点 11 步 |
| 上传校验 | 通过 | 1,137 | `#file` 文件名 |
| 下载对账单 | 通过 | 1,573 | 文件内容 18 B |
| 诊断与对话框 | 通过 | 5,137 | 2 条 console error、2 条 500 请求、confirm 对话框 |
| 线上示例页 | 通过 | 1,628 | example.com 标题 |
| 线上搜索页 | 通过 | 1,605 | Bing 结果容器 |

**8/8 通过。**


## 三、真实任务基准（0.0.6，40 条，2026-12-05）

测量对象：0.0.6 开发版工作区（`package.json` `version: 0.0.6`），真实运行的应用实例，外部 loopback 桥接 `/call` 接口。原始结果见 `benchmarks/real-results.json`（`passed: 40 / total: 40`，`live: true`）。

### 任务集

`benchmarks/real-tasks-catalog.mjs` 公开 50 条任务（40 条自动 + 10 条人工指认兜底），`node benchmarks/real-tasks.mjs --list` 可直接打印任务名，不需要启动应用。默认 `bench:real` 只跑 40 条自动任务；加 `--manual` 才执行 10 条人工指认任务（应用保持可见，且不要设 `DEFO_AGENT_AUTO_APPROVE`）。

| 覆盖方向 | 条数 | 例子 |
| --- | ---: | --- |
| 导航与断言 | 6 | 打开页面并断言标题表达式、标题标签与主标题文本、URL 变化与等待 URL、前进后退与刷新 |
| 表单交互 | 7 | 关键词输入与值断言、键盘输入与回车提交、下拉选项全量切换、点击筛选按钮并断言可见、按文本定位点击 |
| 指针与滚动 | 4 | 悬停反馈断言、双击反馈断言、页面滚动与位置断言、角色定位异步加载 |
| 等待与同步 | 3 | 等待异步元素出现、等待函数条件成立、多标签列表 |
| 读取与产物 | 4 | 快照与差异快照、页面内容读取、整页与可视区截图、导出页面 PDF |
| 诊断 | 3 | 控制台错误采集、网络请求采集、对话框检查与策略后继续操作 |
| 文件 | 2 | 上传文件名校验、下载内容与大小校验 |
| 批量与容错 | 2 | 批量操作表单、批量容错断言 |
| 状态 | 2 | 检查点历史、错误状态断言 |
| 线上真实站点 | 4 | example.com、Bing 搜索页、中文维基百科、MDN 开发文档 |
| 视觉兜底（人工） | 10 | 6 个 canvas 目标、2 个图形图标、1 个 SVG 图标、1 个图片热点；选择器刻意不存在，必须人工指认 |

前 6 条是组合型大任务（表单筛选+异步等待、悬停双击+下拉、角色定位+自然语言断言+断点、上传、下载、诊断+对话框），其余为单点任务，用来把每个工具的失败隔离出来。

### 结果

**40/40 通过，成功率 100%。** 这个版本一共跑了四轮，中间出现过一次线上任务偶发失败，如实记录如下：

| 轮次 | 结果 | p50 | p95 | max | 备注 |
| --- | --- | ---: | ---: | ---: | --- |
| 第 1 轮 | 40/40 | 752 ms | 3,631 ms | 8,854 ms | 首次跑通，PDF 导出与公网往返拉高 p95 |
| 第 2 轮 | 40/40 | 691 ms | 1,456 ms | 6,603 ms | 复跑确认 |
| 第 3 轮 | 39/40 | 722 ms | 1,784 ms | 3,340 ms | 线上搜索页偶发失败，见下方说明 |
| 第 4 轮（加固后） | 40/40 | 677 ms | 1,449 ms | 3,802 ms | 线上任务加固后复跑 |
| 第 5 轮（0.0.6 定版） | 40/40 | 695 ms | 1,473 ms | 1,764 ms | 版本号升 0.0.6 后复跑，无任务超过 1.8 s |

原始结果见 `benchmarks/real-results.json`（当前保存的是第 5 轮：`passed: 40 / total: 40`，`live: true`，`at: 2026-12-05T08:14:16Z`）。

### 一次线上偶发失败及其处理

第 3 轮里「线上搜索页」失败：整条任务耗时 11.7 s，断言报 `browser_assert failed after 8000ms: {"found":false}`。查下来是断言口径太紧，不是功能缺陷：

- Bing 对 `www.bing.com/search` 会先 302 跳到 `cn.bing.com`，跳转链慢的时候结果容器在 8 s 内还没渲染出来。
- 原断言选择器是 `#b_results, main`，只覆盖跳转后的形态。

处理：选择器放宽为 `#b_results, #b_content, main`，断言超时从 8 s 提到 15 s。加固后把 4 条线上任务单独连跑 5 轮共 20 次，**20/20 全部通过**，第 4 轮完整基准也是 40/40。

这类公网任务的偶发性是真实存在的，所以线上任务的结论按"多轮样本"给，不按单轮给。

### 0.0.7 复跑（2026-12-06）

0.0.7 候选版按同一口径复跑 40 条自动任务：**40/40 通过**，p50 **728 ms** / p95 **1,734 ms** / max **3,758 ms**。原始结果 `benchmarks/real-results.json` 记录 `version: 0.0.7`、`catalogVersion: 2`、`taskCount: 50`、`runCount: 40`、`manualSkipped: 10`；10 条人工指认任务只在 `--manual-only` 下执行，不混入无人值守基线。

### 0.0.8 复跑（2026-12-08）

0.0.8 候选版按同一口径复跑 40 条自动任务：**40/40 通过**，p50 **781 ms** / p95 **1,895 ms** / max **3,051 ms**。原始结果 `benchmarks/real-results.json` 记录 `version: 0.0.8`、`catalogVersion: 2`、`taskCount: 50`、`runCount: 40`、`manualSkipped: 10`；10 条人工指认任务仍只在 `--manual-only` 下执行，不混入无人值守基线。

### 0.0.9 复跑（2026-12-08）

0.0.9 候选版按同一口径复跑 40 条自动任务：**40/40 通过**，p50 **687 ms** / p95 **1,833 ms** / max **4,342 ms**。原始结果 `docs/qa/0.0.9/benchmark-auto.json` 记录 `version: 0.0.9`、`catalogVersion: 3`、`taskCount: 50`、`runCount: 40`。

0.0.9 的 10 条人工指认任务做了两组对照（均使用同一夹具页面）：

- **模型指认**：`DEFO_QA_PINPOINT_MODE=model`，开启模型指认，使用当前会话配置的 `deepseek-v4.1-flash-1017` 视觉模型；**10/10 通过**。证据 `docs/qa/0.0.9/model-pinpoint.json`。任务参数新增 `target` 可见描述，便于模型在截图中确认目标；人工指认不依赖该字段。
- **无模型回退**：关闭模型指认，用回归钩子按夹具公开坐标模拟人工点选；**10/10 通过**，证明“找目标 → 解析元素 → 缓存 → 点击”的旧通路未回退。证据 `docs/qa/0.0.9/human-fallback.json`。真实人工点选的 0.0.7 证据仍保留；本轮不把回归钩子写成“真人 10/10”。
- 审计记录新增 `source=model|human`；模型建议仍走 `action-limit`、站点策略与硬确认，不另开点击通路。

### 0.0.9 其他证据

- 崩溃恢复：3 次强杀 + 重启，任务、审批（不重复弹）、书签、工作区、历史、浏览标签、深度索引开关、产物文件全部恢复；`docs/qa/0.0.9/crash-recovery.json`。
- 左栏回归：**26/26 通过**，新增回收站四类对象（产物 / 书签 / 工作区 / 妙招+工具包）与诊断面板；诊断接口 20 次采样 p95 **2 ms**；`docs/qa/0.0.9/rail-regression.json`。
- 升级矩阵：0.0.8 → 0.0.9 覆盖安装 **1/1 通过**，15 项数据与备份逐字节保留；`docs/qa/0.0.9/upgrade-matrix.json`。
- 跨平台：Windows 安装与启动通过；macOS / Linux 当前环境无真机，状态 `blocked`，见 `docs/qa/0.0.9/platform-matrix.json`。

### 分档看

- 本地夹具单点任务稳定在 550–900 ms，四轮一致；p95 主要由等待类任务（1,447 ms）、PDF 导出和"前进后退与刷新"（1,406 ms）拉高。
- 上传、下载、诊断与对话框属于多动作组合，波动比单点任务大（第 1 轮上传 3,098 ms，第 2 轮 563 ms）。
- 4 条线上任务耗时 650–6,603 ms，波动完全由公网往返决定；中文维基百科是最慢的一条（第 4 轮 3,802 ms）。

### 与 0.0.5 的对比

0.0.5 只跑了 8 条组合型任务（8/8 通过，单条 0.9–5.1 s）。本轮把任务集扩到 40 条并全部单点化，因此：

- 成功率从 8 条样本扩大到 40 条样本，统计口径更可信（0.0.6 门槛是"完全成功率 ≥80%"）。
- 单条任务的粒度从"一个流程"降到"一个动作"，失败可以定位到具体工具，而不是只知道某个流程挂了。
- 延迟口径从 0.0.5 的"逐条列举"变成 p50/p95/max 分位（0.0.5 的 8 条样本不足以做分位统计）。

### 复现方式与两处工程改动

0.0.5 的基准脚本在本轮暴露了两个问题，已在 `benchmarks/real-tasks.mjs` 修掉：

1. **单个站点打不通会让整轮基准挂死。** 本机到 `zh.wikipedia.org` 的直连曾出现 10 s 无响应，原脚本没有任何超时，卡住后整轮停摆。现在每次 `/call` 带 `AbortSignal.timeout(45 s)`（可用 `DEFO_BENCH_TIMEOUT_MS` 调整）。
2. **一个任务卡住会堵住后面的任务。** 原脚本 40 条任务共用一个 space，串行队列会让卡住的任务把其余任务一起堵上。现在每条任务用独立 space（`real-bench-<runId>-<index>`），互不影响。

另外，硬确认策略（执行脚本、下载、上传必须人工确认）会让无人值守的基准每 2 分钟等一次审批超时。为此在 `electron/main.js` 增加了 `DEFO_AGENT_AUTO_APPROVE=1` 开关：**只对外部 loopback 桥接生效**，应用内对话的审批路径完全不受影响，每次自动放行都会写进 `dsh.log` 留痕。启动基准应用时带上这个变量即可：

```bash
DEFO_AGENT_ENDPOINT=logs/real-bench-endpoint.json \
DEFO_AGENT_APPROVALS=logs/agent-approvals.json \
DEFO_AGENT_AUTO_APPROVE=1 npm start
```

脚本仍只在运行期间为 `127.0.0.1` 临时放行上传/下载策略，结束后按原字节恢复策略文件。

### 判定口径（0.0.7 补充）

这一节说明“通过”到底怎么算、第三方怎么复跑。任务集版本写在 `benchmarks/real-tasks-catalog.mjs` 的 `CATALOG_VERSION`；任务增删或判定字段变化时递增。

**任务集版本与数量**

```bash
node benchmarks/real-tasks.mjs --list --json
```

输出包含 `catalogVersion`、`live`、`count` 与 `tasks`。`--list` 只构造任务目录，不启动应用、不请求网络；`--list --no-live` 只列本地 fixture 任务。

**什么算通过**

一条任务只有在**所有步骤都返回成功，且所有 `check` 字段都满足预期**时才算通过；任何一步报错、超时或断言不成立，整条任务记为失败，不记部分分。

| `check` / `custom` | 判定器做什么 |
| --- | --- |
| `download` | 读取 `browser_download` 返回的文件，内容必须包含 `statement fixture`，并记录路径与字节数 |
| `console` | `browser_console` 捕获的日志里必须出现一条 `bench-console-error` |
| `network` | `browser_network` 必须捕获到 URL 包含 `/missing` 的请求，记录方法、状态码与 URL |
| `dialog` | `browser_dialog` 必须返回非空对话框对象（类型、文案） |
| `aiTitle` | `browser_ai_query` 的答案必须包含页面标题 `Defo Real Benchmark` |
| `aiAssert` | `browser_ai_assert` 必须返回 `passed: true` |
| `checkpoint` | `browser_checkpoint` 的历史里必须包含 `browser_open` |
| `custom: upload` | 通过页面脚本读取 `#file` 的文件名，必须等于上传路径的文件名 |

**超时、隔离与重试**

- 每次 `/call` 的默认超时是 **45 秒**，可用 `DEFO_BENCH_TIMEOUT_MS` 调整；这是单次调用上限，不是整条任务上限。
- 每条任务使用独立 space（`real-bench-<runId>-<index>`），任务之间不共享队列，一条卡住不会堵住后面的任务。
- 单轮内**不自动重试**：失败就把错误写进 `results[].error`。线上任务（`live: true`）的结论按多轮样本给，不按单轮给。
- 脚本只在运行期间为 `127.0.0.1` 临时放行上传/下载/脚本策略，结束后按原字节恢复 `agent-approvals.json`。

**机器可读输出**

```bash
# 跑完输出 JSON 报告到 stdout（同时仍写入 benchmarks/real-results.json）
node benchmarks/real-tasks.mjs --json
```

报告字段：`version`（应用版本）、`catalogVersion`、`live`、`passed`、`total`、`taskCount`、`latency`（成功任务的 p50/p95/max）、`timeoutMs`、`results[]`（每条含 `name`、`ok`、`ms`、失败原因与 `checks`）。第三方比对时先确认 `catalogVersion` 一致，再看 `passed/total`；不要把不同任务集版本的成功率直接横比。

**复现环境**

- Windows 10/11 x64，开发版工作区；应用保持运行。
- 外部 Agent 通过 loopback 端点接入；无人值守时启动应用带 `DEFO_AGENT_AUTO_APPROVE=1`（只对外部桥接生效，且逐次写日志）。
- `live: true` 需要能访问公网；网络受限时用 `--no-live`，结果只代表本地 fixture。

当前目录为 50 条任务（`CATALOG_VERSION = 2`，`live: true` 时 50 条、`live: false` 时 46 条）；其中 10 条 `manual: true` 的视觉兜底任务默认跳过，无人值守基线仍是 40 条。人工兜底任务的验收是“无兜底 0/10，人工指认后 ≥8/10”。

**视觉兜底手动基准（2026-12-06）**

- `node benchmarks/real-tasks.mjs --manual-only`：10/10 通过（6 个 canvas 目标、2 个图形图标、1 个 SVG 图标、1 个图片热点）；含人工应答，p50 813 ms / max 15,138 ms，原始结果 `logs/m3-manual-run.json`（本地留档，不替换 40 条自动基线）。
- 同一 canvas 目标第二次调用走选择器 / 坐标缓存，158 ms 完成、未再弹指认窗。
- 无人值守（`DEFO_AGENT_AUTO_APPROVE=1`）下定位失败不等待，88 ms 返回 `browser: no visible element matches selector；截图：…`，回执带截图路径。
- 人工指认写入 `selector-cache/selectors.json`（普通元素记 selector；canvas / 图片热点额外记 point），审计出现“人工指认”，轨迹出现 `pinpoint` 步骤。

## 四、界面延迟与可访问性（0.0.5 基线 + 0.0.6 复测）

### 延迟

测量对象：真实应用（`DEFO_QA_EVIDENCE=1`），本地演示页；结果由 `docs/qa/<版本>/ui-evidence.json` 记录。

| 操作 | 版本 | n | p50 (ms) | p95 (ms) | max (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| 标签切换 | 0.0.5 基线 | 20 | 24.9 | 34.5 | 40.9 |
| 页面导航 | 0.0.5 基线 | 12 | 32.4 | 45.1 | 45.1 |
| 打开上下文面板 | 0.0.5 基线 | 10 | 233.9 | 263.7 | 263.7 |
| 标签切换 | 0.0.6 | 20 | 24.8 | 35.5 | 36.3 |
| 页面导航 | 0.0.6 | 12 | 36.3 | 47.2 | 47.2 |
| 打开上下文面板 | 0.0.6 | 10 | 218.4 | 233.7 | 233.7 |

结论：0.0.6 与 0.0.5 同口径对比无退化——标签切换持平（p95 34.5 → 35.5 ms，在样本波动内），导航略慢 2 ms，上下文面板反而更快（p50 234 → 218 ms）。导航与面板的成本仍是真实页面加载与新建 `BrowserWindow`。

### 左栏功能回归（0.0.6 新增，0.0.7 扩到 19 项）

真实应用里逐分区造数据 → 从界面点删除 → 核对存储与磁盘确实清空；结果写入 `docs/qa/<版本>/rail-regression.json`：

- **0.0.7：19/19 通过**，在原有 17 项基础上新增「页内查找 · 计数与关闭」与「本次下载 · 自动保存与列表」。
- 0.0.6 基线 17/17：工作区、标签分组、垂直标签、智能体任务、登录账号、已保存密码、书签、妙招、站点工具包、站点策略的删除；产物逐项删除与「清空产物」；操作轨迹清空；数据去向清空；缩略图显示；产物列表耗时；删除按钮样式统一。
- 11 个删除按钮（书签 / 登录账号 / 密码 / 妙招 / 站点工具包 / 产物 / 任务 / 标签 / 工作区 / 分组 / 策略）计算样式签名只有 1 种。
- 「清空产物」确认框文案正确、磁盘清空；产物列表接口 24 项 **19 ms**（缩略图解码已不在主进程）。
- 跑这套自测时产物与轨迹目录被自动指向 `<userData>/qa-sandbox`，不碰用户真正的下载文件。

### 可访问性证据

- 300px 与 360px 左栏：被测批量按钮 `allFits: true`，`documentOverflowX: 0`，分区头按钮无重叠；逐按钮坐标见 `ui-evidence.json`，截图 `rail-300.png`、`rail-360.png`。
- 深色模式：rail、topbar、context panel、confirm、model settings 均跟随 `prefers-color-scheme`；截图 `dark-mode.png`。
- 左栏折叠后滚动提示按实际滚动量隐藏（`scrollHint.pass=true`）。
- 机械闸门：`tests/ui-accessibility.test.mjs` 检查五套界面的深色模式、减少动态效果、状态色令牌、占位符对比度、左栏统一字号和 300/360px 布局关键样式。

## 五、复现

```bash
npm start   # 另开终端，开发版应用保持运行
npm run bench        # 桥接基准，自建本地夹具并清理 bench-* 空间
npm run bench:real   # 真实任务基准，写入 benchmarks/real-results.json
node benchmarks/real-tasks.mjs --list   # 打印 50 条任务名，不需要启动应用
node benchmarks/real-tasks.mjs --list --json   # 任务集版本、数量、人工任务数与任务名
node benchmarks/real-tasks.mjs --json   # 跑完 40 条自动任务并输出机器可读报告
node benchmarks/real-tasks.mjs --manual # 追加 10 条人工指认任务（应用需可见）
node benchmarks/real-tasks.mjs --manual-only # 只跑 10 条人工指认任务
# 界面延迟与截图证据（建议先用 DEFO_* 环境变量把用户数据指向临时目录）
DEFO_QA_EVIDENCE=1 npm start
# 左栏全功能回归自测（产物目录自动指向沙箱，不碰真实下载）
DEFO_QA_RAIL=1 npx electron . --user-data-dir=.qa-run
```

桥接结果写入 `benchmarks/results.json`；真实任务结果写入 `benchmarks/real-results.json`。