# 🎮 坦克大战 V2.1.0 — 2.5D 立体战场

一个运行在浏览器里的回合制坦克战棋游戏：**原生 HTML/CSS/JS 单文件前端（Canvas 2D 2.5D 渲染）+ Cloudflare Pages Functions + Cloudflare D1**。支持账号注册登录（云端/本地双模式）、坦克解锁、云存档、排行榜、人机对战、同设备双人对战，以及基于房间的异步联机对战。

> 当前版本：**V2.1.0**（单文件前端版本号，见 `tank-battle/index.html` 的 `VERSION_HISTORY`）。
> 2026-12-31 做过一轮完整的问题排查与修复（详见文末「修复记录」），包含联机同步、游戏逻辑、安全加固、移动端适配与联机退出功能。

---

## 目录

- [一、仓库结构](#一仓库结构)
- [二、功能特性](#二功能特性)
- [三、技术栈](#三技术栈)
- [四、部署](#四部署)
- [五、数据库结构](#五数据库结构)
- [六、后端 API](#六后端-api)
- [七、游戏玩法与数值](#七游戏玩法与数值)
- [八、前端架构](#八前端架构)
- [九、联机对战](#九联机对战)
- [十、安全设计与限制](#十安全设计与限制)
- [十一、开发指南](#十一开发指南)
- [十二、版本历史](#十二版本历史)
- [十三、修复记录](#十三修复记录)
- [十四、已知限制与待办](#十四已知限制与待办)
- [十五、测试与验证](#十五测试与验证)

---

## 一、仓库结构

```
仓库根/
├── readme.md                       本文件
├── .gitignore
├── .autopush/                      本地自动推送工具（不入库，仅本机使用）
└── tank-battle/                    ← Cloudflare Pages 的 Root directory
    ├── index.html                  游戏主页面（单文件，约 1.16 万行：CSS + 内联 JS）
    ├── online.html                 联机大厅（创建/加入房间、选坦克/地图、开局）
    ├── admin.html                  管理后台（需 ADMIN_KEY）
    ├── wrangler.toml               Pages / D1 配置
    ├── _headers                    Pages 附加响应头
    ├── functions/
    │   ├── _middleware.js          屏蔽 /migrations/、/wrangler.toml、/functions/ 静态访问
    │   └── api/
    │       ├── _middleware.js      CORS（管理接口限同源）+ 统一错误处理
    │       ├── leaderboard.js      GET  /api/leaderboard
    │       ├── auth/
    │       │   ├── _crypto.js      口令/Token 工具（PBKDF2、token、用户名校验）
    │       │   ├── register.js
    │       │   ├── login.js
    │       │   ├── me.js
    │       │   └── logout.js
    │       ├── game/
    │       │   ├── unlock.js       对局上报 + 解锁 + 战绩
    │       │   ├── load.js
    │       │   └── campaign-clear.js
    │       ├── online/
    │       │   ├── _auth.js        token 校验、房间号生成、30 分钟活跃窗口
    │       │   ├── create.js       创建房间
    │       │   ├── join.js         加入房间（条件更新防并发）
    │       │   ├── list.js         房间列表
│       │   ├── room.js         房间详情（默认返回状态，state=0 精简）
    │       │   ├── leave.js        离开房间
    │       │   ├── select-tank.js  选择坦克 / 房主选择地图
    │       │   ├── start.js        房主开始战斗
    │       │   ├── submit-state.js 提交回合状态（服务端校验）
    │       │   └── exit-game.js    对局中退出 → 双方回到房间
    │       └── admin/
    │           ├── _helpers.js     X-Admin-Key 校验（恒定时间比较）
    │           ├── users.js        用户列表/搜索
    │           └── user.js         改档操作
    └── migrations/
        ├── 0001_init.sql           users / user_saves / match_records / sessions
        ├── 0002_campaign.sql       user_saves.campaign_progress
        └── 0003_online.sql         online_rooms 联机房间表
```

- 前端**零依赖、零构建**：游戏逻辑全在 `tank-battle/index.html` 的内联 `<script>` 里，`online.html` 是联机大厅，`admin.html` 是管理后台。
- 后端是 Cloudflare Pages Functions **文件路由**：`functions/api/auth/login.js` → `/api/auth/login`，`functions/api/online/join.js` → `/api/online/join`；`_middleware.js` 是中间件，`_auth.js` / `_crypto.js` / `_helpers.js` 是被 import 的模块，不作为路由暴露。

---

## 二、功能特性

### 游戏
- **人机对战（PVE）**：红方玩家 vs 蓝方 AI，AI 带影子推演/局面评估。
- **双人对战（PVP）**：同一设备红蓝轮流操作（默认入口在非开发者模式下隐藏，`btn-pvp-entry` 为 `display:none`，开发者模式可见）。
- **联机对战（Online）**：`online.html` 房间大厅 → 房间选坦克/选地图 → 房主开始 → `index.html?online=1&room=XXXX` 异步回合对战。**对局中任一方可点「退出本局」结束当前对局，双方回到同一房间重新准备**（见「九、联机对战」）。
- **图鉴**：坦克图鉴 + 其他单位 + 地图缩略图，详情弹窗左右切换。
- **战役模式**：V2.1.0 已移除战役代码，底部「战役」入口保留为占位（"暂未开放"）。
- **地图编辑器**：仅开发者模式可用（精简版，仅占位容器）。

### 系统
- **账号系统（双模式）**：
  - 云端模式：注册/登录/退出，Bearer Token，D1 云存档；
  - 本地模式：后端不可用时自动退回 localStorage 本地账号；游客模式一键进入（进度保存在本机）。
- **坦克解锁**：人机对战（`pve`）胜利后按稀有度加权随机解锁一辆未解锁坦克；初始解锁 `basic` + `armored_car`。
- **排行榜**：按胜场 / 伤害 / 场次 / 胜率；云端模式请求后端，本地模式只显示本机账号。
- **2.5D 渲染**：等距（斜视角）投影 Canvas 2D；单位、炮塔、HQ、地形、高亮、弹道、特效、飘字全部引擎内绘制。
- **Web Audio 音效/音乐**：无音频文件，全部由 Oscillator/Noise 合成。
- **移动端适配**：响应式布局 + 100dvh 回退（旧手机浏览器用 `100%` / `100vh` / JS `--app-h` 动态可视高度兜底）。

---

## 三、技术栈

| 层 | 技术 |
|---|---|
| 前端 | 原生 HTML / CSS / JS（ES2017+，无框架、无打包），Canvas 2D，Web Audio，fetch，localStorage |
| 后端 | Cloudflare Pages Functions（ES Modules） |
| 数据库 | Cloudflare D1（SQLite 兼容） |
| 口令 | Web Crypto `PBKDF2-HMAC-SHA256`（100000 次迭代 + 16 字节随机 salt；旧 SHA-256 哈希登录成功后自动升级） |
| 会话 | 32 字节随机 hex Token，`Authorization: Bearer <token>`，有效期 7 天 |
| 部署 | GitHub → Cloudflare Pages（Git 集成），静态托管 + Functions |

---

## 四、部署

### 4.1 直接用浏览器打开（本地单机）

直接双击 `tank-battle/index.html` 即可玩人机/双人对战与图鉴：没有后端时会自动进入本地模式（`backendAvailable=false`），账号/存档/排行榜使用 localStorage。**联机大厅与云端账号需要部署后端。**

### 4.2 Cloudflare Pages 部署（GitHub 集成）

1. **创建 D1 数据库**：Cloudflare Dashboard → Storage & Databases → D1 → Create Database，名称例如 `tank-battle-db`。
2. **执行迁移**（D1 → Console，**依次**执行全部内容）：
   - `migrations/0001_init.sql`：建 `users` / `user_saves` / `match_records` / `sessions`；
   - `migrations/0002_campaign.sql`：`user_saves` 增加 `campaign_progress`；
   - `migrations/0003_online.sql`：建 `online_rooms`（**缺这步联机接口会报 `no such table: online_rooms`**）。
3. **推送到 GitHub**：仓库根包含 `readme.md` 与 `tank-battle/` 目录。
4. **连接 Cloudflare Pages**：Workers & Pages → Create → Pages → Connect to Git → 选择仓库。
   - Framework preset：**None**
   - Build command：**`exit 0`**（让 Pages 识别 Functions）
   - Build output directory：留空（由 `wrangler.toml` 的 `pages_build_output_dir = "."` 指定）
   - **Root directory：`tank-battle`**（页面和 `functions/` 都在这个子目录；留空会 404）
5. **绑定 D1**：Pages 项目 → Settings → Functions → D1 database bindings
   - Variable name：**`DB`**（必须大写）
   - D1 database：`tank-battle-db`
   - 绑定后需要重新部署（Deployments → Retry deployment）生效。
6. **配置环境变量**：Pages 项目 → Settings → Environment variables → 添加 **`ADMIN_KEY`**（强随机字符串，管理后台 `/admin.html` 要用）；修改后重新部署。
7. **测试**：访问站点 → 注册/登录 → 人机对战/排行榜；另开一个浏览器（或无痕窗口）用第二个账号进「联机对战」创建房间并加入；访问 `/admin.html` 输入 ADMIN_KEY 测试后台。

### 4.3 `wrangler.toml`

```toml
name = "tank-battle"
compatibility_date = "2026-09-18"
pages_build_output_dir = "."

[[d1_databases]]
binding = "DB"
database_name = "tank-battle-db"
database_id = "a76d41bf-d513-4210-a09d-110bd8644e33"
```

> 若你 fork 或换了自己的 D1 数据库：把 `database_id` 改成自己的（Dashboard → D1 数据库设置里可复制），或者在 Dashboard 的绑定里以绑定为准并同步改动。`binding` 必须保持 `DB`。

### 4.4 后续更新

- 推送代码到 GitHub → Cloudflare Pages 自动重新部署。
- 新增迁移文件后仍需在 D1 Console 手动执行一次。

---

## 五、数据库结构

### users — 用户账户
| 字段 | 类型 | 说明 |
|---|---|---|
| id | INTEGER PK AUTOINCREMENT | 用户 ID |
| username | TEXT NOT NULL UNIQUE | 用户名（3-20 字符，仅中文/字母/数字/下划线/点/短横线） |
| password_hash | TEXT NOT NULL | `pbkdf2$100000$<hex>`；旧数据为 `SHA-256(password+salt)` hex，登录成功后自动升级 |
| salt | TEXT NOT NULL | 16 字节随机盐（hex） |
| created_at | TEXT DEFAULT datetime('now') | 注册时间（UTC） |
| last_login | TEXT | 最后登录时间 |

### user_saves — 云存档
| 字段 | 说明 |
|---|---|
| user_id INTEGER PK | → users.id |
| unlocked_tanks TEXT DEFAULT `'basic,armored_car'` | 已解锁坦克 ID，逗号分隔 |
| total_wins / total_losses / total_games INTEGER | 胜/负/总场次 |
| total_damage REAL | 累计伤害 |
| best_turn_count INTEGER DEFAULT 999 | 最少回合取胜记录 |
| campaign_progress TEXT DEFAULT '' | 0002 迁移：已通关关卡下标（旧接口保留） |
| updated_at TEXT | 更新时间 |

### match_records — 对局记录
`id`, `user_id`, `result ('win'|'loss')`, `mode ('pve'|'pvp'|...)`, `tank_used`, `damage_dealt REAL`, `turn_count INTEGER`, `created_at`。

### sessions — 会话
`token TEXT PK`, `user_id`, `expires_at TEXT`（创建后 7 天的 ISO 时间），`created_at`。

### online_rooms — 联机房间（0003）
| 字段 | 说明 |
|---|---|
| id TEXT PK | 6 位房间号（字符集 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`，不含易混字符） |
| host_id / host_name | 房主 ID/用户名（房主=红方） |
| guest_id / guest_name | 加入者 ID/用户名（加入者=蓝方），可为 NULL |
| host_tank / guest_tank / map_id | 选车与地图（地图白名单 6 张） |
| host_base / guest_base | 预留字段 |
| status | `selecting`（选人阶段）→ `playing`（战斗中）→ `ended`（已结束）；退出对局可 `playing → selecting` |
| current_team | 当前轮到哪方（`red`/`blue`），由服务端维护 |
| state_json | 完整战斗状态 JSON（由提交方上传，服务端做结构与规则校验） |
| move_count | 状态版本号（0 为房主初始状态之前，每次提交 +1，用于乐观锁） |
| winner_team | `red`/`blue`/NULL，由服务端根据基地血量推导 |
| created_at / updated_at | 时间戳；超过 30 分钟无活动视为过期（房间接口自动置 ended，其它接口拒绝） |

---

## 六、后端 API

所有接口前缀 `/api`，返回 JSON。需要登录的接口带 `Authorization: Bearer <token>`。通用错误返回 `{ "error": "..." }`；服务器内部错误统一 500 且不返回内部细节。

### 6.1 认证 `/api/auth/*`

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/auth/register` | Body：`{username, password}`。用户名校验：3-20 字符，中文/字母/数字/`_./-`；密码 6-128 位。成功返回 `{success, token, user:{id,username}, unlockedTanks:['basic','armored_car'], stats}`；用户名已存在 409。 |
| POST | `/api/auth/login` | Body：`{username, password}`。失败统一 401「用户名或密码错误」。**登录失败限流**：按 `CF-Connecting-IP + 用户名` 10 次/10 分钟 → 429 + `Retry-After`（Worker 内存，尽力而为）。成功后若为旧 SHA-256 哈希会自动升级为 PBKDF2。返回 `{success, token, user, unlockedTanks, stats}`。 |
| GET | `/api/auth/me` | 返回当前用户、已解锁坦克、统计；过期/无效 token 返回 401。 |
| POST | `/api/auth/logout` | 删除当前 token 对应会话。 |

### 6.2 游戏 `/api/game/*`

**POST `/api/game/unlock`** — 上报一局并可能解锁坦克。

- Body：`{ mode: 'pve'|'pvp', result: 'win'|'loss', tankUsed, damageDealt, turnCount }`
- 校验：`mode`/`result` 必须为枚举；`tankUsed` 只接受 `[a-z0-9_]{1,32}`（否则回退 `basic`）；`damageDealt` 夹取 0~1,000,000；`turnCount` 夹取 0~100,000。
- 限流：同一用户两次上报间隔 < 1 秒返回 429。
- 行为：写入 `match_records`；累加统计；当 `result==='win' && mode==='pve'` 时按稀有度加权随机从 `ALL_UNLOCKABLE_TANKS` 中抽一辆未解锁坦克。
- 成功返回：`{ success, unlockedTanks, newUnlock, stats }`；`stats` 同时包含 `total_wins/total_losses/total_games/total_damage` 与旧字段名 `wins/losses/games/totalDamage`。

**GET `/api/game/load`** — 读取存档（不存在则创建默认存档），返回 `{ unlockedTanks, stats }`。

**POST `/api/game/campaign-clear`** — Body `{ levelIndex }`（0..4 校验）；把索引追加到 `user_saves.campaign_progress`。旧库无该列时忽略列缺失错误，其它 SQL 错误仍会抛出。当前前端战役已移除，此接口为兼容保留。

### 6.3 排行榜

**GET `/api/leaderboard?sort=wins|damage|games|winrate&limit=20`**

- `sort`：默认 `wins`（总胜场）；`damage` 总伤害；`games` 总场次；`winrate` 胜率（按 `total_wins/total_games` 降序，再按胜场）。
- `limit`：解析失败/小于 1 时回退为 20，最大 100。
- 返回：`{ leaderboard: [{ rank, username, wins, losses, games, damage, winrate, bestTurns }] }`，仅包含 `total_games > 0` 的存档；`best_turns === 999` 时显示 `'-'`。
- 输出由前端负责 `escapeHtml` 转义用户名。

### 6.4 联机 `/api/online/*`

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/online/create` | 创建房间（无 body）。会先把当前用户作为房主或加入者、仍处于 `selecting`/`playing` 的旧房间统一置为 `ended`（异常退出/断线残留不再阻塞新建），然后插入新房间。返回 `{success, roomId}`。 |
| POST | `/api/online/join` | Body `{roomId}`。**原房间成员**（房主或 guest）可凭房间号重新进入自己未结束（selecting/playing，未过期）的房间，返回 `{success, roomId, rejoin:true, status}`；非成员只能加入未过期的 `selecting` 且无 guest 的房间，用条件 UPDATE（`WHERE status='selecting' AND guest_id IS NULL`）防并发覆盖，失败 409；`ended` → 400「房间已结束」，`playing` → 400「房间已开始」。 |
| GET | `/api/online/list` | 列出 `selecting` 且 guest 为空、30 分钟内活跃的房间，按创建时间倒序最多 30 个。 |
| GET | `/api/online/room?id=XXXX[&state=1\|&state=0]` | 仅房间成员可访问（403）。**默认返回 `state_json`**（兼容不带参数的旧版缓存页面）；`state=1` 同上；大厅可传 `state=0` 只取房间元信息。若房间非 ended 且 30 分钟未活动，会被自动置为 ended（winner 为空）。 |
| POST | `/api/online/leave` | 离开房间：selecting 时 guest 离开清空 guest 字段，房主离开删除房间；playing 时离开判对方获胜并将房间置 ended。非成员返回 403。 |
| POST | `/api/online/select-tank` | 房主：`{roomId, tank?, mapId?}`（可只更新其一）；成员：`{roomId, tank}`。校验：房间 selecting/未过期/是成员；tank 必须在 `ALL_UNLOCKABLE_TANKS` 且该用户 `user_saves.unlocked_tanks` 中已解锁（初始坦克始终可用）；mapId 必须是 6 张对战地图之一。返回 `{success:true}`。 |
| POST | `/api/online/start` | 仅房主；房间须 selecting、未过期、guest 已加入、双方都已选坦克。成功后 status=playing、current_team=red、move_count=0、state_json=NULL、winner_team=NULL（乐观条件更新，冲突 409）。 |
| POST | `/api/online/submit-state` | Body `{roomId, state, winner?}`。详见「九、联机对战」。 |
| POST | `/api/online/exit-game` | Body `{roomId}`。对局中任一方调用：`playing → selecting`，清空 `state_json`、`current_team='red'`、`move_count=0`、`winner_team=NULL`、`host_tank=NULL`、`guest_tank=NULL`，保留房主/加入者与地图。若已在 selecting 返回 `{success:true, alreadyInRoom:true}`；ended 返回 400。 |

### 6.5 管理后台 `/api/admin/*`

请求头 `X-Admin-Key` 必须等于环境变量 `ADMIN_KEY`（恒定时间比较）。

- **GET `/api/admin/users?q=&limit=`**：搜索/列出用户（`q` 模糊匹配用户名，`limit` 默认 50、最大 200），返回 `{ users: [...] }`（含 `id/username/created_at/last_login/unlocked_tanks/total_*` 等）。
- **POST `/api/admin/user`**：Body `{ userId, action?, tankId?, updates? }`。
  - `action` 可选：`unlock_all`（解锁全部可解锁坦克）、`unlock_initial` / `reset_tanks`（重置为 basic+armored_car）、`unlock_next`（随机解锁下一辆）、`add_tank` / `remove_tank`（配合 `tankId`）、`reset_stats`（战绩清零、best_turn_count=999）、`delete_user`（删除用户及 match_records/sessions/user_saves）。
  - 或传 `updates` 对象：`unlocked_tanks / total_wins / total_losses / total_games / total_damage / best_turn_count` 白名单字段更新。

### 6.6 中间件与响应头

- `functions/api/_middleware.js`：
  - 普通接口 `Access-Control-Allow-Origin: *`，只允许 `Content-Type, Authorization` 头；
  - `/api/admin/*` 仅同源：跨源 `Origin` 直接 403，只允许 `Content-Type, X-Admin-Key`；
  - `OPTIONS` 预检返回 204/空响应头；未捕获异常统一 500「服务器内部错误」，不泄露 `err.message`。
- `functions/_middleware.js`：阻止直接访问 `/migrations/*`、`/wrangler.toml`、`/functions/*`（返回 404，避免被当静态资源下载）。
- `_headers`：`X-Content-Type-Options: nosniff`、`X-Frame-Options: SAMEORIGIN`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy` 限制相机/麦克风/定位。

---

## 七、游戏玩法与数值

### 7.1 回合流程

1. 红方行动 → 点「结束回合」→ 蓝方行动 → 蓝方结束（完整回合结束）。
2. **每个半回合结束**（`endTurn`）：检查胜负 → 跳板等待单位倒计时（每半回合递减，归零落地）→ 核弹飞行（`processNukePhase`）→ 焚火自灼烧 → 纳米自动修复 → 冷却递减/清除锁定 → （完整回合）`totalTurns++`、辐射伤害、灼烧伤害 → 当前方死亡单位复活倒计时 → 切换队伍、新队伍重置回合。
3. 攻击/移动/建造等延迟结算期间人类输入被锁；`pendingSettlements` 计数保证 `endTurn` 等结算完成后再切换。
4. 达到胜负条件（HQ hp ≤ 0）→ `triggerHQDestroy`（幂等）→ 2 秒摧毁动画 → 结算界面（联机则提交 winner）。

### 7.2 行动

- **移动**：点击己方单位 → 移动 → 点击相邻可走格；每步消耗 1 步（`getMoveCost`）。河流需可涉水/超重型/飞行单位。
- **攻击**：直线/对角线方向、在射程内、无遮挡（`hasLineOfSight`）；可攻击敌方单位、HQ、可破坏地形（桥梁/障碍物）。
- **技能**：按坦克 `special` 不同——建造（工程师/火箭车/核弹车）、维修（治疗友军或攻击敌人）、钻地（钻入地底移动/出土击退）、抛射（巨炮 3×3 溅射）、自爆（导弹 3×3）、核弹等。
- **结束回合**、**范围查看**（`toggleAttackRange`）。
- **暴击** 5%（双倍伤害）、**未命中** 5%、**闪避**（D.M. 装甲车 50%）。
- 护盾：抵挡一次伤害（值为 0.5，可挡一次核弹）；纳米单位护盾破碎时分裂。
- 攻击次数用完且 `attackCooldown>0` 时进入冷却（完整回合）；冷却期间锁攻击次数，冷却结束解锁。
- 单位死亡后普通坦克 6 回合在己方 HQ 附近复活；机器人/导弹/核弹不复活。

### 7.3 特殊机制

| 机制 | 说明 |
|---|---|
| 跳板 | 重量决定等待值：超重型 6 / 重型 4 / 标准 2 / 轻型 0；每个半回合对所有等待单位递减一次，到 0 时在 endTurn 流程中落地。落点被占按重量碰撞（轻者毁、同重落地者毁；友军落地会先确认并摧毁）；落点不可用/基地坦克会取消。 |
| 碾压 | 超重型坦克可碾压普通单位、压碎障碍物、过桥时把桥梁化为河流；不能碾压基地坦克。 |
| 辐射 | 核弹爆炸 5×5 范围（`nukeDamageOverride` 单位如基地坦克受固定伤害），并在爆炸点留下辐射源（x=3，随回合衰减）；核弹发射车周围有辐射场。核弹/飞行单位/地下单位免疫辐射或不受影响。 |
| 灼烧 | 喷火命中使目标 `burnTurns=2`，每完整回合结算扣 0.5（护盾可挡）；焚火战车每半回合自扣 0.5，死亡时 5×5 范围爆炸并附加灼烧。 |
| 钻地 | 钻地车可钻入地底（下回合自动钻入，地底移速 4、无敌）；出土可击退目标格敌人（连锁击退）。 |
| 纳米 | `nano_3` / `nano_2` 护盾破碎时分裂为 2 辆下一阶；同组全灭才进入复活流程；`nano_repair` 原地不动时回合结束回复 0.5 血，攻击为直线 5 格光束。 |
| 建造 | 工程师最多 3 次/冷却 3 回合/上限 5 个机器人；火箭发射车 1 次/冷却 2 回合/最多 3 枚导弹；核弹车 1 次/冷却 3 回合/最多 1 枚核弹。建造者死亡时其子单位一起消失。 |
| 抛射 | 巨炮坦克 8 方向直线、minRange 2、3×3 范围，中心伤害 1、边缘 0.5（暴击翻倍），无视障碍和单位。 |

### 7.4 坦克列表（24 辆可选 + 派生单位）

初始解锁：`basic`、`armored_car`。稀有度 1~8 的 24 辆：`basic, armored_car, water_ghost, fast_tank, heavy_tank, shield_tank, melee_tank, siege_tank, dm_car, repair_tank, flame_tank, digger_car, engineer, rocket_launcher, super_heavy, artillery_tank, nano_3, nano_repair, apocalypse, nuke_launcher, fire_tank, robot_plus, nano_2, nano_1`。

| ID | 名称 | HP | 速度 | 射程 | 攻击 | 重量 | 特点 |
|---|---|---|---|---|---|---|---|
| basic | 普通坦克 | 3 | 2 | 5 | 1 | standard | 数值均衡 |
| water_ghost | 水陆两栖战车 | 2 | 1 | 3 | 1 | standard | 可涉水（水中速度 3、攻击 +1） |
| fast_tank | 快速坦克 | 1.5 | 4 | 4 | 1 | light | 速度快 |
| armored_car | 装甲车 | 2 | 2 | 4 | 0.5 | standard | 一回合 3 次攻击 |
| dm_car | D.M.型装甲车 | 1.5 | 2 | 4 | 0.5 | light | 50% 闪避、2 次攻击 |
| heavy_tank | 重型坦克 | 4 | 1 | 5 | 2 | heavy | 坚固前排，冷却 1 |
| apocalypse | 天启坦克 | 2 | 1 | 4 | 999 | standard | 仅直线攻击，冷却 2 |
| shield_tank | 护盾车 | 2 | 2 | 4 | 0.5 | standard | 护盾 0.5（可挡核弹）、2 次攻击 |
| siege_tank | 攻城车 | 5 | 1 | 1 | 3 | heavy | 对基地/地形 ×2，冷却 2 |
| super_heavy | 超重型坦克 | 6.5 | 1 | 3 | 0.5 | super_heavy | 碾压一切、可下水 |
| melee_tank | 近战坦克 | 3 | 3 | 1 | 2 | light | 近战 |
| flame_tank | 烈焰战车 | 3 | 2 | 3 | 0.5 | standard | 喷火灼烧，冷却 1 |
| digger_car | 钻地车 | 2 | 2 | 1 | 1 | light | 钻地，地底移速 4 |
| repair_tank | 维修坦克 | 3 | 2 | 0 | 0.5 | standard | 5×5 范围治疗友军 0.5 / 攻击敌人 0.5 |
| engineer | 工程师坦克Ⅰ型 | 1.5 | 2 | 0 | 0 | standard | 建造机器人（3 次/CD3/上限 5） |
| rocket_launcher | 火箭发射车 | 2.5 | 2 | 0 | 0 | standard | 发射导弹（1 次/CD2/上限 3） |
| nuke_launcher | 核弹发射车 | 2 | 1 | 0 | 0 | heavy | 发射核弹（1 次/CD3/上限 1）、免疫辐射 |
| fire_tank | 焚火战车 | 10 | 1 | 3 | 0.5 | super_heavy | 每半回合自扣 0.5，死亡爆炸 + 灼烧 |
| nano_3 | 纳米分裂战车 | 0.5 | 1 | 3 | 1 | standard | 护盾 0.5，破盾分裂为 2 辆 nano_2 |
| nano_2 | 纳米分裂车II | 0.5 | 2 | 2 | 0.5 | light | 护盾 0.5，破盾分裂为 2 辆 nano_1 |
| nano_1 | 纳米分裂车I | 0.5 | 2 | 1 | 0.5 | light | 最终形态，无护盾 |
| robot_plus | 机器人加强型 | 0.5 | 4 | 1 | 1 | light | 两层护盾各 0.5 |
| artillery_tank | 巨炮坦克Ⅰ型 | 4 | 1 | 5 | 2 | heavy | 抛射 3×3、minRange 2、冷却 2 |
| nano_repair | 纳米自动修复坦克 | 2 | 2 | 5 | 0.5 | standard | 原地不动回血 0.5，直线 5 格光束 |

**派生/特殊单位**（常规不可选，由技能生成）：`robot` 机器人、`missile` 导弹、`nuke` 核弹、`robot_plus` 同款加强型（实际在列表中为可选）。

### 7.5 地图列表（6 张）

| ID | 名称 | 尺寸 | 标签 |
|---|---|---|---|
| position_zero | 0号阵地 | 10×7 | 平衡、水战 |
| crossroads | 十字路口 | 10×8 | 复杂、跳板 |
| chu_han | 楚河汉界 | 12×8 | 水战、跳板 |
| twin_rivers | 双河对峙 | 10×8 | 水战、跳板 |
| island | 孤岛 | 10×9 | 水战、复杂 |
| stone_field | 石阵 | 10×9 | 攻坚、复杂 |

跳板对定义在 `JUMP_PAIRS`（`G2↔D2` 风格的位置键值），如 `'G2':'D2'`。地图配置包含 `specialTerrain`（base_red/base_blue/obstacle/jump_pad/bridge/river 等）和 `riverRanges`。

---

## 八、前端架构

### 8.1 文件分工
- `index.html`：包含全部 CSS、HTML 结构与一个内联 `<script>`（约 1.16 万行），用注释块按功能编号分区（工具函数、音频、单位配置、地图、全局状态、特效、等距投影、渲染、Unit 类、移动/攻击/建造/治疗、核弹/辐射/灼烧、HQ 摧毁、回合切换、AI、图鉴、UI、线上大厅/联机、初始化等）。
- `online.html`：联机大厅（房间列表、创建/加入、房间详情、选坦克/地图、开始战斗、离开/退出）。
- `admin.html`：管理后台（用户列表、改档操作，密钥存 sessionStorage）。

### 8.2 屏幕系统
`SCREEN_IDS`：`screen-main`（主菜单/模式选择）、`screen-dual`（准备/人机或双人）、`screen-tank-select`、`screen-map-select`、`screen-base-select`、`screen-game`、`screen-campaign`（占位）、`screen-pokedex`、`screen-editor`（开发者）、`screen-online`（旧占位）。切换用 `switchScreen(id)`，通过 `.screen.active` 类显示/隐藏；离开 screen-game 时隐藏顶栏/底栏。

### 8.3 关键全局状态（节选）
- 对局状态：`currentState`（`MAIN_MENU`/`GAME_PLAY`/`GAME_OVER`/…）、`gameMode`（`pve`/`pvp`/`online`）、`currentTeam`、`currentUnit`、`selectedAction`、`highlightedCells`、`highlightedBuildCells`、`rangeDisplayUnit`、`inputLocked`、`isEndingTurn`、`pendingSettlements`、`aiRunning`、`trustEnabled`、`autoSkipEnabled`。
- 单位/地图：`ROWS`、`COLS`、`gridData`、`redUnits`、`blueUnits`、`redHQ`、`blueHQ`、`basePosRef`、`radiationSources`、`effects`、`floatingTexts`、`projectiles` 等。
- 用户：`authToken`（localStorage）、`currentUser`、`userUnlockedTanks`（null=未登录）、`userStats`、`backendAvailable`、`isGuestMode`。
- 联机：`onlineRunning`、`OnlineState = { roomId, myTeam, running, lastMoveCount, pollTimer, ended, roomCache, … }`。

### 8.4 关键函数（按主题）
- 状态/工具：`init()`、`switchScreen()`、`showOverlay()`、`openModal()/closeModal()`、`api` 封装（`fetch`）。
- 单位生命周期：`new Unit(cfg, team, pos)`、`initUnitAnim()`、`destroyUnit()`、`triggerFireTankDeathExplosion()`、`tryNanoSplit()`、`spawnOne()`。
- 移动/攻击：`executeMove()`、`runJumpAnim()`、`executeAttack()`、`performEmptyAttack()`、`executeArtillery()`、`executeSelfDestruct()`、`executeDigIn()`、`performDigIn()`、`executeUndergroundMove()`、`executeDigOut()`、`knockbackChain()`。
- 建造/治疗：`executeBuild()`、`canBuildAtEngineer/Flyer()`、`executeHeal()`。
- 核弹/环境：`processNukePhase()`、`triggerNukeExplosion()`、`applyRadiationTurnDamage()`、`applyBurnTurnDamage()`、`applyFireTankSelfBurn()`。
- 回合/结算：`endTurn()`、`checkWinCondition()`、`triggerHQDestroy()`、`checkAutoSkip()`、`showSettlement()`。
- AI：`aiTakeTurnForTrust()`、`aiUnitActionSmart()`、`aiUrgencyScore()`、`aiRepairAction()`、`aiDiggerAction()`、`aiSelectMissileMove()`、`shadowClone()` 影子推演系列。
- 输入/UI：`handleMapClick()`、`selectAction()`、`toggleAttackRange()`、`updateGameUI()`、`updateActionButtons()`、`showSkillPopup()`、`startRenderLoop()`、`drawGameCanvas()`、`isoLayout()`、`isoProject()`。
- 用户系统：`doLogin()`、`doRegister()`、`doLogout()`、`fetchUserInfo()`、`reportGameResult()`、`tryUnlockRandomTank()`、`switchLeaderboard()`、`detectBackend()`、`localLogin()/localRegister()`。
- 联机：`onlineHostInit()`、`onlineGuestWaitInit()`、`onlineSerialize()`、`onlineDeserializeUnit()`、`applyOnlineState()`、`onlineSubmitState()`、`retryOnlineSubmit()`、`startOnlinePolling()`、`onlinePollTick()`、`startOnlineGame()`、`exitOnlineGame()`、`onlineReturnToRoom()`、`showOnlineEnd()`。

### 8.5 渲染与适配
- 等距投影 `ISO`：`isoLayout()` 依据容器宽度计算格子尺寸 `TW/TH/Z`；`isoProject(wx,wz,wy)`/`isoCell(row,col,y)` 绘制定位；`drawGameCanvas()` 按行号排序统一绘制地形→单位→建筑→HQ→特效→弹道→飘字。
- `drawTank3D` 等大量 2.5D 绘制函数（坦克、炮塔、阴影、履带、HP 条等）。
- 画布每次 resize 重新计算；`DPR` 取 `min(devicePixelRatio,3)`。
- 移动端视口兼容：CSS `#app` 高度依次写 `100%`、`100vh`、`100dvh`、`var(--app-h,100dvh)`；JS `updateAppViewportHeight()` 用 `window.innerHeight`（或 `visualViewport.height`）写入 `--app-h`，监听 `resize` / `orientationchange` / `visualViewport.resize`，保证旧手机浏览器不支持 `dvh` 时布局不塌陷。

---

## 九、联机对战

### 9.1 大厅与房间流程
1. 登录后在主菜单点「联机对战」→ 跳转 `online.html`。
2. 房主点「创建房间」→ 获得 6 位房间号（状态 `selecting`），自动进入房间详情；把房间号给对手。
3. 另一账号在列表点击「加入」或「输入房间号加入」；加入者只能加入 `selecting` 且无人加入的房间（条件更新防并发）。
4. 双方在房间选坦克（后端校验必须已解锁）；房主另选地图（6 张白名单）。
5. 房主点「开始战斗」→ 服务端 `status=playing, current_team='red', move_count=0, state_json=NULL` → 房主和加入者都跳转到 `index.html?online=1&room=XXXX`。
6. 进入后：房主（红方）先手，`onlineHostInit()` 本地初始化并用 `onlineSubmitState()` 上传第一条状态（move_count 0→1，仍是红方回合）。加入者（蓝方）不停轮询 `room?...&state=1`，收到初始 `state_json` 后反序列化并进入战场，等待红方结束回合。
7. 每回合结束时 `endTurn()` 在 `onlineRunning` 下调用 `onlineSubmitState()` 上传完整状态；对手通过轮询发现 `move_count` 增加后 `applyOnlineState()` 应用新状态，若轮到己方则解锁输入。

### 9.2 状态同步
- 上传的状态（`onlineSerialize()`）包含：`mapId`、`grid`（地形/血量/基地标记/HQ/灼烧）、`redHQ/blueHQ`、`redUnits/blueUnits`（HP、护盾、位置、冷却、步数、攻击/建造次数、跳跃/钻地/复活/灼烧/纳米/朝向等）、`currentTeam`、`totalTurns`、双方伤害、`radiationSources`、`basePosRef`。
- 服务端 `submit-state` 校验：`status==='playing'`、房间未过期、成员身份；`move_count===0` 时只允许房主（红方）初始化；否则必须 `room.current_team === 提交者阵营`；`state` 必须含 `grid/redUnits/blueUnits/redHQ/blueHQ` 且 `state.mapId === room.map_id`；JSON 长度 ≤ 200000。
- **回合归属由服务端推导**：初始化后 `current_team='red'`；之后每次提交 `currentTeam` 被覆盖为对手阵营。
- **胜负由服务端从状态推导**：`redHQ.hp ≤ 0` 且 `blueHQ.hp > 0` → 胜者 blue；反之 → red；无基地死亡则 `winner=NULL` 继续 playing。状态变为 ended 后不可再提交。
- 并发控制：UPDATE 带 `WHERE status='playing' AND move_count=?`，若 `meta.changes!==1` 返回 409。前端 `onlineSubmitState()` 返回 `{ok,error}`，失败会重试（3 次 + 后台 `retryOnlineSubmit` 定时重试）。提交成功会同步 `lastMoveCount`。
- 整局持续轮询（每 1.5 秒）`room?id=XXXX&state=1`：即使轮到己方也会继续轮询，用来感知对手退出/房间状态变化；只有 `move_count` 变化才重新应用状态。

### 9.3 退出对局（2026-12-31 新增）
- **房间界面**：房间详情顶部常驻「🚪 退出房间」按钮（`online.html`）；房主退出会删除房间（对方轮询到 404/房间不存在时回到大厅），加入者退出则清空 guest 位。URL 中带 `?room=XXXX`，刷新也会留在房间；退出后回到大厅并清理 URL。
- **对局中**：`index.html` 顶栏（`#game-info-bar`）在联机模式下显示「🚪 退出本局」按钮（`#btn-online-exit`，只有 `onlineRunning` 才显示，非联机对战/结算后隐藏）。
- 任一方点击退出并确认 → `POST /api/online/exit-game`：
  - 服务端把房间从 `playing` 置回 `selecting`，清空 `state_json / current_team=red / move_count=0 / winner_team / host_tank / guest_tank`，保留 `host_id/guest_id` 与 `map_id`；
  - 退出方：停轮询/清定时器 → `cleanupBattle()` → 跳转 `online.html?room=XXXX`；
  - 另一方：下一次轮询发现 `room.status === 'selecting'` → 提示「对方已退出本局，返回房间」→ `onlineReturnToRoom()` → 跳转同一地址；
  - 回到房间后双方重新选坦克（之前的选择已清空），房主可再次开始。
- 正常分出胜负时保持原逻辑：服务端 `winner_team` + `status='ended'`，双方轮询收到 ended 后显示「你赢了/你输了」结算（返回主菜单）。

### 9.4 前端强制退出相关函数
`exitOnlineGame()`（确认 → 调 API → 失败回滚并恢复按钮）、`onlineReturnToRoom(message)`（保存 roomId → 停轮询/重试定时器 → cleanupBattle → 停渲染 → 跳转）、`showOnlineEnd(winner)`、`startOnlineGame(roomId)`。`cleanupBattle()` 会清理 `OnlineState` 全部字段、`checkAutoSkip._timer`、轮询与同步重试定时器。

---

## 十、安全设计与限制

- **存储型 XSS 修复**：注册用户名限制为 `^[\u4e00-\u9fa5A-Za-z0-9_.-]{3,20}$`；排行榜所有用户名在写入 `innerHTML` 前经 `escapeHtml()` 转义；`admin.html` 也做了转义（管理列表）。`online.html` 房间列表/房间号同样转义。
- **口令**：PBKDF2-HMAC-SHA256 100000 次迭代 + 16 字节随机盐，格式 `pbkdf2$100000$<hex>`；校验旧 `SHA-256(password+salt)` 成功后自动升级到 PBKDF2；登录时哈希比较采用逐字符循环（尽量恒定时间）。
- **会话**：32 字节随机 Token，7 天过期；过期/无效返回 401；`logout` 删除当前会话。
- **登录限流**：按 IP+用户名统计失败次数，10 次/10 分钟 → 429，`Retry-After`（Worker 实例内存，多实例/冷启动时非强一致，尽力而为）。
- **上报校验**：`/api/game/unlock` 字段枚举/范围校验 + 1 秒间隔限流；`/api/game/campaign-clear` 关卡索引范围；排行榜 `limit` 夹取。
- **CORS/中间件**：普通 API `*`；`/api/admin/*` 仅同源（跨源 Origin → 403）；OPTIONS 放行头分离；500 不返回 `err.message`；根中间件屏蔽 `/migrations/`、`/wrangler.toml`、`/functions/` 静态访问；`_headers` 设置 nosniff、SAMEORIGIN、Referrer-Policy 等。
- **管理后台**：`X-Admin-Key` 与 `ADMIN_KEY` 恒定时间比较；`admin.html` 密钥只存 `sessionStorage`（关闭标签页失效），不再长期存 localStorage。
- **离线保护**：`detectBackend()` 在离线/网络异常时不再删除已登录用户的 token；只有 404/非 JSON 响应才判为无后端。
- **其他**：`git` 自动推送脚本 `.autopush/` 与日志不入库（`.gitignore`）；本地调试临时文件（Edge 缓存、截图等）也已加入 `.gitignore`。
- **已知限制（非秘密但重要）**：
  - 单机战绩与联机 `state` 仍由客户端上传：服务端校验结构/回合/胜负/并发，但无法证明每一步战斗真实发生，**单机排行榜仍可能被伪造请求刷**；严格防作弊需服务端权威模拟或对局校验。
  - 登录限流为 Worker 内存内实现，非持久/非强一致。
  - 本地账号（离线模式）只在 localStorage 做弱哈希校验，仅用于本机离线进度，不等同云端安全。
  - 管理后台仍使用静态 `ADMIN_KEY`（建议强随机并定期轮换，且不要把密钥写进仓库）。
  - 开发者模式密钥在服务端代码中作为常量（`DEV_PASSWORD` 附近）只用于调试，正式环境避免使用。

---

## 十一、开发指南

### 11.1 代码约定
- 前端：单文件 `tank-battle/index.html`，CSS 在顶部 `<style>`，JS 在底部 `<script>`，分区用注释 `/* ==== 标题 ==== */` 编号（方便搜索）。
- 函数 `camelCase`，常量 `UPPER_SNAKE_CASE`，屏幕 id kebab-case；Canvas 绘制字体统一用 `CJK_FONT`。
- 新增屏幕：在 `#content` 或 `#screens` 加 `.screen` div → 加入 `SCREEN_IDS` → `switchScreen('your-id')` + `SCREEN_IDS.forEach` 自动处理。
- 新增坦克：在 `TANK_CONFIGS` 增配置 → `functions/api/game/unlock.js` 的 `ALL_UNLOCKABLE_TANKS`/`TANK_RARITY` 同步 → 可选补 `drawTankIconSVG` / `drawTank3D` 的专属绘制。
- 新增地图：`MAP_CONFIGS` 增配置（`specialTerrain`、`riverRanges`、`tags`），图鉴缩略图来自 `renderMapThumb25D`；联机地图白名单在 `functions/api/online/select-tank.js` 的 `ALLOWED_MAPS` 同步。
- 新增 API：`functions/api/.../xxx.js` 导出 `onRequestGet/onRequestPost/onRequest`，用 `env.DB.prepare(...).bind(...)`；认证用 `Authorization: Bearer`（可参考 `online/_auth.js` 的 `verifyToken`）。
- 新增表/字段：写 `migrations/000N_xxx.sql`（如 `ALTER TABLE ...`），到 Cloudflare D1 Console 手动执行。
- 添加联机接口时注意：校验 token、房间成员与 `status`、时间过期、并发条件更新、限制输入大小与枚举。

### 11.2 调试技巧
- 浏览器直接打开 `index.html` 可使用本地模式（`backendAvailable=false`）；看控制台 `devLog` 输出（开发者模式/调试工具里）。
- 本地可用 `python -m http.server` 或任何静态服务器起 `tank-battle/` 目录预览前端；但 `/api/*` 只有在 Cloudflare Pages（或 wrangler pages dev）下才有。
- 用 `node --check` 检查 JS 语法（后端 `.js`、以及从 HTML `<script>` 提取的内联脚本）。
- 联机联调：开两个浏览器/无痕窗口登录两个账号，一个建房间另一个加入；先在房间互选坦克与地图，房主开始；对局中任意一方「退出本局」验证双方是否都回到同一个房间且状态重置为选坦克阶段。
- 数据库验证（D1 Console）：`SELECT * FROM users; SELECT * FROM user_saves; SELECT * FROM match_records ORDER BY created_at DESC LIMIT 10; SELECT * FROM sessions WHERE expires_at > datetime('now'); SELECT * FROM online_rooms ORDER BY updated_at DESC LIMIT 10;`
- 用强刷（Ctrl+F5 / 清理站点缓存）确认拿到最新前端；Cloudflare 部署需要等 Actions/Pages 更新完成。

### 11.3 移动端注意事项
- `#app` 高度不要只写 `100dvh`（旧手机不支持会变 0，导致底部导航上移、主界面空白）；现已有 CSS 回退 + `--app-h` JS 兜底，改动布局时保留这些兜底。
- 触控事件同时绑定了 `click` 与 `touchend`（带去重），改动 canvas 交互时注意不要破坏。
- 顶栏按钮在窄屏会换行；房间界面按钮在窄屏用 flex-wrap。

---

## 十二、版本历史

| 版本 | 日期 | 内容概要 |
|---|---|---|
| v2.1.0 | 2026-10-12 | 删除战役全部代码（关卡/剧情/教程/迷雾/防御建筑），保留底部「战役」占位入口；保留双人/人机/联机、全部坦克与机制、用户系统、排行、图鉴 |
| v2.0.1 | 2026-10-11 | 修复坦克动画、范围显示、游戏时顶底栏隐藏、`showOverlay/getRadiationDepthAt` 未定义导致渲染中断；对局禁选衍生单位；图鉴过滤未解锁；编辑器/双人入口仅开发者模式 |
| v2.0.0 | 2026-10-10 | 融合地图编辑器 + 战役合集；UI 重构（顶栏用户信息 + 底栏）；开发者模式；用户系统 + 排行榜；坦克解锁（战役通关 + 人机胜场） |
| v1.9.1 | 2026-10-09 | 平衡性调整（巨炮、基地坦克、核弹）；基地与基地坦克互斥；纳米分裂修复；弹药炮塔外形；AI 增强 |
| v1.9.0 | 2026-09-26 | 基地坦克；巨炮坦克 8 方向直线抛射；机器人加强型双护盾；钻地车地底移动高亮 |
| v1.7.2 | 2026-09-18 | 用户系统注册/登录/退出；人机胜场解锁坦克；云存档与排行 |
| v1.7.1 及更早 | — | 战役、AI 增强、跳板/核弹/导弹/焚火/纳米等机制（历史版本） |

> 版本号来源：`index.html` 内 `VERSION_HISTORY`。当前仓库实际为「单文件版 + 联机」形态（非 README 早期描述的 V8 模块化版）。`v2.1.0` 后 2026-12-31 又做了大量修复与功能补充（见下节）。

---

## 十三、修复记录

### 2026-12-31 全量修复（远程单文件版 + 联机）

**联机功能**
- 修复进入房间对局后 `currentState` 未置 `GAME_PLAY`（不能操作/不渲染循环）。
- 删除未定义的 `renderOnlinePanel()` 调用（Guest 等待时抛 ReferenceError）。
- 轮询请求补 `&state=1`，否则服务端删除 `state_json` 导致永远收不到状态。
- `submit-state` 加固：只能 `playing` 状态提交；首条状态只允许房主初始化；回合归属与 `winner` 由服务端推导（不信任客户端 `winner`/`currentTeam`）；`move_count` 乐观锁 + 状态结构/地图/长度校验；`ended` 房间不可再提。
- `join` 改条件 UPDATE 防并发覆盖；`select-tank` 校验坦克已解锁与地图白名单，支持只更新地图；`start`/`join`/`room`/`submit-state` 统一 30 分钟过期处理，过期房间自动 ended。
- 前端 `onlineSubmitState` 返回结果并重试；结算提交 `await` 后再展示；整局持续轮询以监听退出/状态变化；`onlineHostInit` 结束后开始轮询；在线序列化恢复 `builder` 归属、`robot/missile/nuke` 配置、`digJustUsedThisTurn`；`cleanupBattle` 清理轮询/定时器/OnlineState。
- `online.html` 选地图不再把未选坦克默认写成 `basic`；房间页 URL 持久化 `?room=`，刷新/返回能直接进房间；房间不存在/过期时提示并回大厅。

**联机退出（新增）**
- 房间详情顶部常驻「退出房间」按钮；对局顶栏新增「退出本局」按钮（仅联机显示）。
- 新增 `POST /api/online/exit-game`：`playing → selecting`，清空状态与双方已选坦克、保留成员与地图；退出方直接回房间，另一方轮询感知后也自动回房间（`online.html?room=XXXX`），双方重新选坦克。

**游戏逻辑**
- 灼烧致死先保存坐标再 `destroyUnit`（原接着读已置 null 的 `u.pos` 必崩）。
- 超重型碾压焚火战车触发反杀后检查存活/pos 再继续。
- AI 排序过滤死亡单位；`aiUrgencyScore` 加空值守卫。
- 攻击/抛射/空射/治疗/建造延迟结算期间锁输入（人类），`pendingSettlements` 让 `endTurn` 等待在途结算；异常用 `try/finally` 释放锁。
- `executeBuild` 加输入锁、await 后复查存活与状态、上限统计改为直接数存活机器人。
- `checkAutoSkip` 改单定时器并绑定发起时队伍；`endTurn`/`startGame`/`cleanupBattle` 清理。
- 核弹：`triggerNukeExplosion` 不再重复 push 辐射源；`processNukePhase` 增加 `GAME_PLAY` 守卫并保存/恢复输入锁。
- `triggerHQDestroy` 加幂等守卫（`currentState !== 'GAME_PLAY'` 直接返回）。
- 跳板：确认/动画改为 `await proceed()` 保持输入锁；`runJumpAnim` 先保存出发坐标并二次校验落点/存活；等待倒计时改为所有单位每半回合统一递减（与提示一致）。
- 治疗：修复人类点友军被“切换单位”分支拦截；不能治疗敌方单位/敌 HQ（明确按 `healer.team` 取己方 HQ）。

**安全 / 数据 / UI**
- 注册用户名字符白名单 + 排行榜 `escapeHtml` 修复存储型 XSS；新增 `crypto.js`（PBKDF2、恒定时间比较、Bearer 解析）。
- 登录失败限流；`stats` 兼容返回 `total_*` 修复战后统计全 0；排行榜真正支持 `winrate` 排序与显示、`limit` 校验。
- CORS 管理接口仅同源；`X-Admin-Key` 恒定时间比较；管理密钥改存 sessionStorage；500 不再回显错误细节；新增根中间件屏蔽敏感静态文件、`_headers` 安全头。
- `detectBackend` 离线不删除 token；登录/注册按钮防双击；`campaign-clear` 索引范围校验并不再吞掉所有 SQL 异常。
- **移动端修复**：`#app` 高度加 `100%/100vh/100dvh/--app-h` 回退；JS `updateAppViewportHeight()` 监听 resize/orientationchange/visualViewport。修复旧手机浏览器因不支持 `100dvh` 导致底部导航跑到顶部、主界面空白的故障。
- README 重写为当前单文件 + 联机版本的完整说明。
- `.gitignore` 增加本地自动推送工具与调试临时文件忽略规则（`.autopush/`、`_edge_tmp/`、`_edge_cdp/`、`_mobile_test*.png`、`_cdp_*.mjs` 等）。

### 2027-01-01 修复：异常退出后无法再开房
- 原因：异常退出（关闭页面/断线）留下的 `playing` 旧房间仍被 `create` 视为未完成而阻止新建，`join` 又只允许 `selecting` 房间加入，导致旧房间进不去、新房间开不了。
- 修复：`create` 自动把当前用户名下所有 `selecting`/`playing` 旧房间置为 `ended` 后创建新房；`join` 允许原房间成员凭房间号重新进入自己未结束的房间（`rejoin:true`，可继续对局或回房间页）；`ended` 房间提示「房间已结束」，`playing` 非成员提示「房间已开始」；对局被关闭（无 winner）时结算标题改为「房间已关闭」而非「你输了」。

### 2027-01-01 修复：加入者永远停在「等待房主初始化战斗」
- 原因：服务端 `room` 接口此前默认删除 `state_json`，只有带 `&state=1` 才返回；旧版页面（尤其手机缓存）轮询时不带该参数，因此永远收不到房主提交的状态，一直停在等待页。
- 修复：`room` 接口改为**默认返回完整状态**，旧缓存页面无需刷新即可正常开局；新大厅页显式传 `state=0` 保持精简；旧版/新版前端可混合对局。
- 加固：所有 `/api/*` 响应统一 `Cache-Control: no-store`，对局页请求加 `cache:'no-store'`，避免浏览器或 CDN 返回过期房间状态；等待页增加实时同步提示、超过 10 秒提示、「重新同步」按钮，以及「结束等待并返回房间」兜底（调用 `exit-game` 复位房间，双方回房间重新准备），不再无限等待。

### 更早
见「十二、版本历史」。

---

## 十四、已知限制与待办

### 待办/未完成
- 战役模式（已移除，入口占位，暂未开放）
- 双人对战入口默认隐藏（开发者模式可见）
- 一个独立、完整的自动化测试套件（目前靠手工 + 语法检查 + 开发时临时 DOM 桩/Edge 无头验证）
- 成就系统 / 皮肤 / 赛季排行（早期 README 提及，未实现）
- 服务端权威战斗模拟（防作弊的彻底方案）
- PVE AI 决策仍是启发式 + 影子推演，非最优解

### 已知问题
- 会话 Token 无刷新机制，7 天后需重新登录。
- 排行榜无分页（只取前 N）。
- 登录/对局上报限流为 Worker 内存实现；多实例下非强一致。
- 联机状态与单机战绩由客户端上报，只能做结构与规则校验；客户端改包可伪造战绩，反作弊不彻底。
- 本地模式（localStorage）仅用于离线/游客；其密码哈希是弱哈希（非云端安全）。
- 部分旧接口/字段为兼容保留（如 `campaign_progress`、`campaign-clear`、`host_base/guest_base`）。

---

## 十五、测试与验证

仓库目前没有引入自动化测试框架（无 npm/package.json）。常用验证方式：

```bash
# 1) 后端 JS 语法检查（示例）
node --check tank-battle/functions/api/online/submit-state.js

# 2) 提取 index.html 内联脚本后做语法检查
#    （用任意脚本把 <script>...</script> 内容抽出为 .js，然后 node --check）

# 3) 本地静态预览前端
cd tank-battle && python -m http.server 8000
# 打开 http://localhost:8000/index.html 可玩本地模式（无 /api）
```

联机/账号/排行榜/后台需部署到 Cloudflare Pages 后测试。常用 API 冒烟：

```bash
# 排行榜（无需认证）
curl "https://你的域名.pages.dev/api/leaderboard?sort=wins"

# 注册
curl -X POST "https://你的域名.pages.dev/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"username":"tester","password":"123456"}'

# 登录后获取信息
curl "https://你的域名.pages.dev/api/auth/me" -H "Authorization: Bearer <token>"

# 联机：创建房间 → 第二账号加入 → 双方选坦克 → 房主开始 → 提交状态 / 退出本局
```

手工验证清单：
- 电脑与手机打开首页：主菜单完整显示、底部导航在底部（手机视口 360×800 正常）。
- 注册/登录/游客；本地离线可开局；排行榜按胜率排序；打完一局统计不显示为 0。
- 进入联机：建房间→加入→选坦克/地图→开始；红方先手→结束回合→蓝方收到状态→再回红方。
- 对局中任一方的「退出本局」→ 双方回到同一房间（选坦克阶段），可重新开始。
- 房间页「退出房间」→ 对方回到大厅；房间过期/删除有提示。
- 后台 `/admin.html`：错误/正确 ADMIN_KEY，全解锁、重置战绩、删除用户等操作。

---

## 联系与协作
- 项目作者/来源：DeepSeek × 钱发麒 联合生成；设计：龚兆琦。
- 仓库：https://github.com/qianfaqi/tank-battle
- 本 README 面向当前仓库真实代码编写；若与代码不一致，以 `tank-battle/index.html` 与 `functions/` 代码为准。

> 开发提示（给 AI/协作者）：改 `tank-battle/index.html` 时先看文件顶部「0. 变量 & 重置」到「21. 响应式」的 CSS 段和各 `<script>` 注释分区；联机相关搜索 `onlineSerialize`、`onlinePollTick`、`submit-state`；用户系统搜索 `V7.2 用户系统集成`（历史注释）或 `doLogin`；新增接口同步更新本 README 的 API 章节。
