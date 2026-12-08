# Defo `browser_*` 工具冻结清单（1.0 API 基线）

- 版本：0.0.9
- 冻结日期：2026-12-08
- 规则：1.0 之前不再新增、改名或删除 `browser_*` 工具；参数只做兼容性修正，不做破坏性变更。外部 Agent、妙招、方案文件都按这份清单校验。

## 服务端工具（agent bridge `/call`）

| 工具 | 关键参数 |
|---|---|
| `browser_open` | `url`、`newTab?`、`limit?` |
| `browser_snapshot` | `query?`、`limit?`、`diff?` |
| `browser_click_ref` | `snapshotId?`、`ref?`，或 `locator/role/selector/text` |
| `browser_click` | `selector?`、`role?`、`name?`、`locator?`、`text?`、`targetHint?`、`button?`、`modifiers?` |
| `browser_double_click` | 同 `browser_click` 的目标字段 |
| `browser_hover` | 同 `browser_click` 的目标字段 |
| `browser_drag` | 起点与终点目标字段 |
| `browser_fill` | `fields[]`（`selector/role/locator/text/value`）、`submit?` |
| `browser_type` | `text` |
| `browser_press_key` | `key`、`modifiers?` |
| `browser_select_option` | `selector`或目标字段、`value/label` |
| `browser_scroll` | `direction/delta` 或目标字段 |
| `browser_content` | `format?`、`selector?`、`maxChars?` |
| `browser_execute` | `script`、`args?`（仍受权限与硬确认约束） |
| `browser_wait_for` | `selector/text/expression`、`timeoutMs?`、`state?` |
| `browser_assert` | `selector/text/expression/urlContains`、`timeoutMs?` |
| `browser_ai_query` | `question` 或 `query` |
| `browser_ai_assert` | 断言文本或问题 |
| `browser_back` | 无 |
| `browser_forward` | 无 |
| `browser_reload` | 无 |
| `browser_stop` | 无 |
| `browser_screenshot` | `savePath?`、`fullPage?` |
| `browser_pdf` | `options?` |
| `browser_download` | `url`、`target?` |
| `browser_upload_file` | `selector`、`path/file` |
| `browser_console` | `level?`、`limit?`、`clear?` |
| `browser_network` | `filter?`、`limit?` |
| `browser_dialog` | `policy?` |
| `browser_memory` | `action`、`site?`、`note?` |
| `browser_workflow` | `name`、`params?` |
| `browser_toolkit` | `id/name`、`params?` |
| `browser_checkpoint` | `action?` |
| `browser_list_tabs` | 无 |
| `browser_switch_tab` | tab id |
| `browser_close_tab` | tab id |
| `browser_list_tasks` | 无 |
| `browser_handoff` | 交接说明字段 |
| `browser_batch` | `steps[]` |
| `browser_close_space` | 无 |

所有调用都支持 `requestId` 幂等键（`browser_close_space` 除外）；外部 HTTP 调用还可带 `requestTimeoutMs`。

## MCP 工具别名（对外承诺）

| MCP 工具 | 映射 |
|---|---|
| `defo_open` | `browser_open` |
| `defo_snapshot` | `browser_snapshot` |
| `defo_click_ref` | `browser_click_ref` |
| `defo_click` | `browser_click` |
| `defo_fill` | `browser_fill` |
| `defo_content` | `browser_content` |
| `defo_tabs` | `browser_list_tabs` |
| `defo_tasks` | `browser_list_tasks` |
| `defo_close` | `browser_close_space` |
| `defo_screenshot` | `browser_screenshot` |
| `defo_console` | `browser_console` |
| `defo_network` | `browser_network` |
| `defo_pointer` | `browser_hover` / `browser_double_click` |
| `defo_select` | `browser_select_option` |
| `defo_wait` | `browser_wait_for` |
| `defo_assert` | `browser_assert` |
| `defo_files` | `browser_upload_file` / `browser_download` |
| `defo_dialog` | `browser_dialog` |
| `defo_memory` | `browser_memory` |
| `defo_workflow` | `browser_workflow` |
| `defo_toolkit` | `browser_toolkit` |
| `defo_checkpoint` | `browser_checkpoint` |
| `defo_ai_query` | `browser_ai_query` |
| `defo_ai_assert` | `browser_ai_assert` |
| `defo_nav` | `browser_back` / `browser_forward` / `browser_reload` / `browser_stop` |

## 变更纪律

1. 1.0 之前新增能力优先放进现有工具的兼容字段（如 `targetHint`），不新增工具名。
2. 方案导入白名单以这份清单为准；不在清单里的工具一律拒绝。
3. 任何参数语义变化都要在发布说明写清，并同步 `skills/defo-browser/SKILL.md` 与方案 schema 测试。