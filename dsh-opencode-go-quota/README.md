# dsh-opencode-go-quota

在 DSH 侧边栏底部（「更多」上方、设置行旁）常驻一个额度仪表：环形进度显示最紧张的窗口，右侧直接列出 5 小时 / 每周 / 每月剩余百分比；点击展开重置时间面板。侧边栏收起成 56px 栏时保留环形图标。Host 侧读凭证并请求上游，浏览器只拿到百分比，密钥不会进入页面。

English: a DSH client plugin that shows OpenCode Go (5-hour / weekly / monthly) quota as a sidebar-foot gauge, refreshed every 30 s, with a click-open panel for reset times.

## 数据来源

`GET https://opencode.ai/zen/go/v1/usage`（`Authorization: Bearer <key>`）：

```json
{ "usage": {
  "rolling": { "status": "ok", "percent": 0,  "resetsAt": "2026-11-10T18:56:38.000Z" },
  "weekly":  { "status": "ok", "percent": 0,  "resetsAt": "2026-11-16T00:00:00.000Z" },
  "monthly": { "status": "ok", "percent": 52, "resetsAt": "2026-11-27T10:48:27.000Z" }
} }
```

`percent` 是已用比例，`rate-limited` 视为 100% 已用。

## 凭证查找顺序

1. 环境变量 `OPENCODE_GO_API_KEY`（DSH 会加载 `$DSH_HOME/.env`，默认 `~/.dsh/.env`）。
2. OpenCode CLI 的 `auth.json`（默认 `~/.local/share/opencode/auth.json`，识别 `opencode-go` 和旧版 `opencode` 条目）。

两处都找不到时 chip 不显示，Host 日志给出 `auth-missing`。

## 安装

在 profile 的 `cordis.patch.yml`（例如 `~/.dsh/profiles/desktop/cordis.patch.yml`）末尾追加：

```yaml
- insert:
    - id: opencode-go-quota
      name: "/Users/zhaohui/openclaw-data/git/dsh-plugins/dsh-opencode-go-quota/lib/index.js"
```

然后刷新页面；若 profile 未热加载，重启 DSH。卸载时删除这一段即可。

## 配置（可选）

| 字段 | 默认值 | 说明 |
|---|---|---|
| `endpoint` | `https://opencode.ai/zen/go/v1/usage` | 上游地址，仅接受 http(s)。 |
| `apiKeyEnv` | `OPENCODE_GO_API_KEY` | 环境变量名；留空禁用。 |
| `authFile` | `~/.local/share/opencode/auth.json` | CLI 凭证文件；留空禁用，支持 `~/`。 |
| `refreshIntervalMs` | `30000` | Host 缓存与客户端轮询间隔，最小 5000。 |
| `requestTimeoutMs` | `10000` | 单次上游请求超时，最小 1000。 |
| `staleGraceMs` | `600000` | 刷新失败后继续返回上次读数的最长时间。 |
| `userAgent` | `dsh-opencode-go-quota/0.1` | 上游 User-Agent。 |

示例：

```yaml
- id: opencode-go-quota
  config:
    refreshIntervalMs: 60000
```

## 结构

```
src/index.ts            Host：凭证、请求、缓存、/api/opencode-go-quota 路由
src/usage.ts            上游请求与严格归一化
src/shared.ts           Host/浏览器共用的 wire 类型
src/client/index.ts     浏览器：字典 + 轮询 + 注册 sidebar.footer.action
src/client/QuotaGauge.tsx 侧边栏仪表与面板
src/client/store.ts     共享轮询与快照
tests/usage.test.ts     Host 归一化 / 凭证顺序
```

## 构建

```sh
cd /Users/zhaohui/openclaw-data/git/dsh-plugins/dsh-opencode-go-quota
node_modules/.bin/tsdown --config tsdown.config.ts
node --import tsx --test tests/usage.test.ts
```

`node_modules` 是指向 `../deepseek-harness/node_modules` 的软链（构建与测试都从 DSH checkout 取工具链）；`lib/` 是构建产物，不入库。

`lib/client.js` 由 DSH checkout 的共享预设 `packages/client/tsdown.client.ts` 生成（lazy-CJS factory），因此本仓库需要与 `deepseek-harness` checkout 同级。`.verify/` 下的截图脚本只用于本地验收，不是运行时代码。
