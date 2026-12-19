---
name: scheduling-api
description: Operate the 值班排班系统 (duty-scheduling system) through its REST API — query who is on duty, swap/change a day's assignment, adjust the duty rotation order (平常顺序 / 节日顺序), get duty statistics (with holiday breakdown), export the monthly roster, and manage per-year statutory holiday data (query / push / refresh / clear via /api/holidays). Use whenever the user wants to interact with the scheduling/值班/排班 system from the terminal, e.g. "查一下本周谁值班", "把下周三的值班换成张三", "把张三调到节日顺序第一位", "看一下平常顺序", "统计今年每个人值班几次", "导出本月值班表", "今年节假日值班情况", "更新2027年节假日数据", or mentions scheduling.idrl.top / the scheduling repo / 值班表 / 调班 / 换班 / 值班顺序. Auth and base URL are handled by the bundled scripts/api.sh helper reading .env.
---

# scheduling-api — 值班系统 API 操作

This skill lets you drive the duty-scheduling system (`zweien/scheduling`) from the command line: query rosters, change who's on duty, pull statistics, export schedules. All calls go through one helper that injects auth, so you never handle the token by hand.

## 前置条件（一次性）

The API requires a **Bearer token**. Tokens are created from the **web UI** (login → 设置/Token 管理 → 新建), not via the API itself — `POST /api/tokens` needs a login session, so do it once in the browser.

Put the token in the repo root `.env` (this file is gitignored, so it stays local):

```bash
# .env  （从 skill 的 assets/env.example 复制后填写）
SCHEDULING_API_TOKEN=sch_xxxxxxxxxxxxxxxxxxxxxxxx
SCHEDULING_BASE_URL=http://localhost:3000   # 开发；线上用 https://scheduling.idrl.top
```

If `.env` is missing or the token is empty, the helper prints a clear error.

**Token role matters:** query/stats/export work with any token; **changing duty or duty order (`PATCH ...`) requires an admin token.** A non-admin token gets `403 FORBIDDEN`.

## 如何调用

Use the bundled helper — it loads `.env`, adds the `Authorization: Bearer …` header, and appends an `HTTP_STATUS:NNN` line to the output so you can tell success from failure:

```bash
bash .claude/skills/scheduling-api/scripts/api.sh METHOD "/path" 'optional-json-body'
```

Always run from the repo root (that's where `.env` lives). Parse the trailing `HTTP_STATUS:` line: `200` = OK, `400` = bad input, `401` = token missing/invalid, `403` = token lacks admin role.

## 能力清单

### 查询（GET，任意 token）

```bash
# 某段时间的值班（返回每天的值班人）
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/schedules?start=2026-07-01&end=2026-07-31"

# 全部值班人员（数组按平常顺序；sortOrder / holidaySortOrder 越小越靠前）
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/users"

# 领导值班 / 领导列表
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/leader-schedules?start=2026-07-01&end=2026-07-31"
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/leaders"
```

### 换班 / 改排班（PATCH，需 admin token）

把某一天的值班人换成指定 userId（改后该天标记为手动调整 `isManual:true`，自动排班会保留）：

```bash
bash .claude/skills/scheduling-api/scripts/api.sh PATCH "/api/schedules/2026-07-15" '{"userId":3}'
# 领导值班同理：
bash .claude/skills/scheduling-api/scripts/api.sh PATCH "/api/leader-schedules/2026-07-15" '{"leaderId":2}'
```

要换班时先 `GET /api/users` 拿到 `userId`/`name` 对应关系，再 PATCH 目标日期。日期格式 `YYYY-MM-DD`。

### 调整值班顺序（PATCH，需 admin token）

值班员有两条各自独立轮转的顺序：

- `normal` 平常顺序：平常日（含**普通周末**、调休补班日）按它逐日轮转
- `holiday` 节日顺序：只在勾选需要值班的**法定节日**（元旦、春节、五一、国庆等放假区间）上轮转，不含普通周末

一次请求整体覆盖一条顺序，`userIds` 按新顺序列出**全部在职**值班员的 id：

```bash
# 1. 查当前人员与两条顺序
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/users" \
  | jq '[.[] | {id, name, isActive, sortOrder, holidaySortOrder}]'

# 2. 只取 isActive=true 的人员，按新顺序排列 id 后整体提交
bash .claude/skills/scheduling-api/scripts/api.sh PATCH "/api/users/order" '{"order":"holiday","userIds":[3,1,2]}'
```

返回调整后的在职名单：`{"order":"holiday","users":[{"id":3,"name":"王五"},{"id":1,"name":"张三"},{"id":2,"name":"李四"}]}`。

规则（避免排错）：

- 名单必须恰好是在职值班员全体：不能漏人、不能重复、不能带已停用人员（停用人员自动排在最后）。不满足返回 `400`，`message` 会点名是谁（如 `missing: 李四(2)`、`inactive: 赵六(4)`），照着改即可；`404` 表示含不存在的人员 id。
- 名单与当前顺序相同时直接返回 200 且不重复记日志，超时后可放心重试。
- 调序只影响**之后生成**的自动排班，已有排班不变；接力排班从新顺序里上一位值班员的下一位继续。要改某一天的值班请用换班接口。
- 审计日志记录调整前后的名单。

### 统计（GET，任意 token）— `/api/schedules/stats`

时间参数三选一：`year`、`month`（`YYYY-MM`）、或 `start`+`end`。

```bash
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/schedules/stats?year=2026"
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/schedules/stats?month=2026-07"
```

返回 `{range,total,userCount,stats[]}`，每人含值班次数及节假日维度分类。字段含义（用户常问，解释清楚）：

| 字段 | 含义 |
|---|---|
| `count` | 区间内值班天数 |
| `restDayCount` | 非工作日值班（法定节假日 + 周末 − 调休补班） |
| `holidayCount` | **法定节假日**值班天数（如元旦、春节） |
| `adjustedWorkdayCount` | **调休补班**值班天数——周末被官方定为工作日的那天 |
| `restDays` | 非工作日明细：`type=holiday`（带 `name`）或 `weekend` |

> 跨度上限 10 年；超过返回 400。节假日按年自动拉取（NateScarlet/holiday-cn），失败回退到内置 2025–2026。

### 导出（GET，任意 token）

```bash
# 当月值班表 Markdown
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/schedules/monthly-markdown?month=2026-07"
```

### Token 管理

`GET/POST/PATCH /api/tokens` 走**登录 session**（不是 Bearer），因此不通过本助手创建/列出。如需新 token：浏览器登录 → Token 管理页。

### 节假日数据管理（`/api/holidays/{year}`）

法定节假日数据有三层来源：代码内置静态基线（随版本发布，日历角标只认这一层）→ `holiday_data` 表（接口推送/拉取的持久化）→ 运行时多源在线拉取。自动排班、统计与节假日接口按 DB → 在线拉取 → 静态基线的顺序取数。

```bash
# 查询某年当前生效的数据（任意 token；source: override=已推送 / fetched=在线拉取 / static=静态基线 / none=无）
bash .claude/skills/scheduling-api/scripts/api.sh GET "/api/holidays/2027"

# 强制服务器从镜像源拉取某年（admin；多源依次回退，成功后落库持久化）
bash .claude/skills/scheduling-api/scripts/api.sh POST "/api/holidays/2027/refresh"
# 全部镜像源都失败时返回 502 FETCH_FAILED，message 会列出每个源的失败原因

# 推送整年数据（admin；不依赖服务器外网，VPS 访问不了 jsdelivr 时的保底手段）
# body 用 holiday-cn 上游格式，api.sh 第三个参数传 "-" 即可从管道读取上游 JSON：
curl -s https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/2027.json \
  | bash .claude/skills/scheduling-api/scripts/api.sh PUT "/api/holidays/2027" -

# 清除某年的持久化覆盖（admin；回退静态基线）
bash .claude/skills/scheduling-api/scripts/api.sh DELETE "/api/holidays/2027"
```

规则：

- PUT 接受 holiday-cn 原生格式 `{"days":[{"name","date","isOffDay"}]}`，`date` 必须都属于该年份，否则 400。
- 推送/刷新成功的数据**落 SQLite 持久化**（`holiday_data` 表），重启、重新部署都不丢。
- 日历页的节假日角标来自客户端打包的静态基线，接口推送的新年份不会出现在日历上（排班/统计不受影响）；要让日历也显示需随版本更新静态基线。
- 查询/统计/生成排班时缺的年份会自动在线拉取（失败进 10 分钟冷却期），无需手动 refresh。

## 实用模式

- **"谁本周值班"** → 算出本周一~周日的 `YYYY-MM-DD`，`GET /api/schedules?start=…&end=…`，按 `user.name` 汇总。
- **"把 X 换成 Y"** → 先 `GET /api/users` 找到 Y 的 `userId`，再 `PATCH /api/schedules/<date>`；可用 `GET /api/schedules?start=<date>&end=<date>` 复核。
- **"把 X 调到节日顺序第 N 位" / "X 和 Y 换个位置" / "看一下节日顺序"** → `GET /api/users` 取在职名单与当前顺序（节日顺序按 `holidaySortOrder` 排序）→ 本地排出新的 id 列表 → `PATCH /api/users/order`（`order` 选 `normal` 或 `holiday`）。
- **"今年谁值班最多 / 节假日值班几次"** → `GET /api/schedules/stats?year=<年>`，看 `count` 排序与 `holidayCount`。
- 结果是 JSON 时，用 `jq` 等工具格式化更易读（如 `… | jq .`）。
