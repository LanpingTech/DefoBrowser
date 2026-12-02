# Defo智能浏览器

基于 DeepSeek Harness 的单窗口桌面智能浏览器：左侧会话/任务/浏览/结果/轨迹，中间真实网页视图，右侧 Agent 对话区。

## 开发

```bash
npm install --legacy-peer-deps
npm run setup
npm start
```

- 开发环境需要 Node.js 24。
- dsh profile 默认位于 `~/.dsh/profiles/workbench`；`npm run setup` 会创建 profile 并链接 `platform/`、`adapters/` 和浏览器插件。
- 模型通过「设置 → 模型设置」以 API 方式配置，不使用账号登录。

## 构建安装包

```bash
npm run dist
```

产物：`dist/Defo-Setup-<version>.exe`（NSIS，x64，可选安装目录）。

首次启动安装版时会自动创建 dsh profile，不需要用户手动执行命令。

## 更新

客户端会读取 `package.json` 的 `defo.updateUrl`，或环境变量 `DEFO_UPDATE_URL`，请求一个 JSON 版本清单：

```json
{
  "version": "0.1.1",
  "url": "https://<更新服务器>/defo/Defo-Setup-0.1.1.exe",
  "sha256": "<安装包 sha256>",
  "notes": "更新说明"
}
```

检测到更高版本后，用户确认即可下载安装包、校验 sha256 并启动 NSIS 安装程序；应用会退出以便覆盖安装。

当前更新源已部署在阿里机：`https://lanping.tech/defo/latest.json`，安装包与清单位于服务器 `/var/www/aethonswarm-site/defo/`。发布新版本时更新清单中的 version、url、sha256 即可。

## 目录

- `electron/`：Electron 主进程、顶栏、左栏、分栏、模型设置。
- `platform/`：工作台平台插件、SiteAdapter 注册与浏览器桥。
- `adapters/`：业务站点适配器（当前包含 1688 与示例适配器）。
- `patch/`：dsh profile 的补丁层。
- `assets/`：应用图标与安装包资源。
- `scripts/`：初始化、测试与开发辅助脚本。
- `research/`：前期调研资料。