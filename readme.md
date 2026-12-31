# 🎮 坦克大战 V2.1.0 — 2.5D 立体战场（单文件版 + 联机）

纯前端 + Cloudflare Pages Functions + D1 的回合制坦克对战游戏：支持注册登录、坦克解锁、云存档、排行榜、人机对战、双人对战（同设备）与异步联机房间对战。

> 本 README 对应当前仓库（`tank-battle/` 为 Pages 站点根目录）。V2.1.0 是单文件版的前端版本号；2026-12-31 对全部代码做过一轮缺陷修复与安全加固（见文末「修复记录」）。

## 一、项目速览

| 项目 | 说明 |
|------|------|
| 名称 | 坦克大战 (Tank Battle) |
| 当前版本 | **V2.1.0**（单文件前端） |
| 类型 | 回合制 2.5D 坦克对战游戏 + 异步联机 |
| 前端 | `tank-battle/index.html`（单文件，含 CSS + 内联 JS，Canvas 2D）+ `online.html` 联机大厅 + `admin.html` 管理后台 |
| 后端 | Cloudflare Pages Functions（`functions/api/`） |
| 数据库 | Cloudflare D1 (SQLite) |
| 部署 | GitHub → Cloudflare Pages 自动部署 |
| 作者 | DeepSeek × 钱发麒 联合生成，龚兆琦设计 |

## 二、目录结构

```
仓库根/
├── readme.md
├── .gitignore
└── tank-battle/                     ← Cloudflare Pages 的 Root directory
    ├── index.html                   游戏主页面（单文件，约 11,000 行内联 JS）
    ├── online.html                  联机大厅（创建/加入房间、选坦克、开始）
    ├── admin.html                   管理后台（需 ADMIN_KEY）
    ├── wrangler.toml                Pages / D1 配置
    ├── _headers                     Pages 响应头
    ├── functions/
    │   ├── _middleware.js           屏蔽 /migrations/、/wrangler.toml、/functions/ 静态访问
    │   └── api/
    │       ├── _middleware.js       CORS（admin 同源）+ 统一错误处理
    │       ├── leaderboard.js
    │       ├── auth/                _crypto.js, register.js, login.js, me.js, logout.js
    │       ├── game/                unlock.js, load.js, campaign-clear.js
    │       ├── online/              _auth.js, create.js, join.js, leave.js, list.js,
    │       │                        room.js, select-tank.js, start.js, submit-state.js, exit-game.js
    │       └── admin/               _helpers.js, users.js, user.js
    └── migrations/
        ├── 0001_init.sql            users / user_saves / match_records / sessions
        ├── 0002_campaign.sql        user_saves.campaign_progress
        └── 0003_online.sql          online_rooms 联机房间表
```

- 前端零依赖、零构建；游戏逻辑全在 `tank-battle/index.html` 的内联 `<script>` 中。
- 联机大厅 `online.html` 负责建房/选坦克/选地图/开局；开局后跳到 `index.html?online=1&room=XXXX`，对局双方轮流上传完整战斗状态（`state_json`）。
- 后端用文件路由：`functions/api/auth/login.js` → `/api/auth/login`。

## 三、技术栈

| 技术 | 用途 |
|------|------|
| 原生 HTML/CSS/JS + Canvas 2D | 前端与 2.5D 渲染 |
| Cloudflare Pages Functions | Serverless 后端 API |
| Cloudflare D1 (SQLite) | 用户、存档、对局记录、联机房间 |
| Web Crypto PBKDF2-SHA256 | 口令哈希（新账号；旧 SHA-256 哈希登录成功时自动升级） |
| Bearer Token | 会话认证（7 天） |

## 四、部署方式（完整流程）

### 4.1 首次部署

1. **创建 D1 数据库**：Cloudflare Dashboard → Storage & Databases → D1 → Create Database，名称 `tank-battle-db`。
2. **建表**：D1 数据库 → Console，**依次执行** `migrations/0001_init.sql`、`migrations/0002_campaign.sql`、`migrations/0003_online.sql` 的全部内容（少了 0003 联机接口会报 `no such table: online_rooms`）。
3. **推送到 GitHub** 仓库 `tank-battle`（`main` 分支）。
4. **连接 Cloudflare Pages**：Workers & Pages → Create → Pages → Connect to Git → 选择仓库。
   - Framework preset：**None**
   - Build command：**`exit 0`**（让 Pages 识别 `functions/`）
   - Root directory：**`tank-battle`**（本仓库的页面与 Functions 都在这个子目录；按老文档留空会 404）
   - Build output directory：留空（`wrangler.toml` 里 `pages_build_output_dir = "."`）
5. **绑定 D1**：Pages 项目 → Settings → Functions → D1 database bindings，变量名 **`DB`**（必须大写），选择 `tank-battle-db`；绑定后 Retry deployment 生效。
6. **配置管理员密钥**：Settings → Environment variables 增加 **`ADMIN_KEY`**（强随机字符串，用于 `/admin.html` 登录后台）；修改后需重新部署。
7. **测试**：打开站点 → 注册/登录 → 进「联机对战」创建房间，另开一个浏览器/设备用另一账号加入；管理后台 `/admin.html` 输入 ADMIN_KEY。

> `wrangler.toml` 中的 `database_id` 是当前项目的 D1 ID；更换数据库时需同步改成自己的 ID。`compatibility_date = "2026-09-18"`。

### 4.2 后续更新

- 推送 GitHub → Cloudflare Pages 自动重新部署。
- 数据库结构变更（新增迁移文件）仍需在 D1 Console 手动执行一次。

## 五、数据库结构

### 5.1 表：users

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 自增主键 |
| username | TEXT UNIQUE | 用户名（3-20 字符；仅中文/字母/数字/下划线/点/短横线） |
| password_hash | TEXT | 新账号为 `pbkdf2$100000$<hex>`（PBKDF2-HMAC-SHA256 + salt）；旧账号为 SHA-256(password + salt) 的 hex，登录成功自动升级 |
| salt | TEXT | 16 字节随机 hex |
| created_at | TEXT | 创建时间 |
| last_login | TEXT | 最后登录时间 |

### 5.2 表：user_saves

| 字段 | 类型 | 说明 |
|------|------|------|
| user_id | INTEGER PK | 外键 → users.id |
| unlocked_tanks | TEXT | 逗号分隔的坦克 ID，如 `basic,fast_tank` |
| total_wins | INTEGER | 总胜场 |
| total_losses | INTEGER | 总败场 |
| total_games | INTEGER | 总场次 |
| total_damage | REAL | 累计伤害 |
| best_turn_count | INTEGER | 最少回合数取胜记录（默认999） |
| updated_at | TEXT | 最后更新时间 |

### 5.3 表：match_records

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INTEGER PK | 自增 |
| user_id | INTEGER | 外键 → users.id |
| result | TEXT | `win` / `loss` |
| mode | TEXT | `pve` / `pvp` |
| tank_used | TEXT | 使用的坦克 ID |
| damage_dealt | REAL | 本局伤害 |
| turn_count | INTEGER | 本局回合数 |
| created_at | TEXT | 时间戳 |

### 5.4 表：sessions

| 字段 | 类型 | 说明 |
|------|------|------|
| token | TEXT PK | 32 字节随机 hex |
| user_id | INTEGER | 外键 → users.id |
| expires_at | TEXT | 过期时间（创建后 7 天） |
| created_at | TEXT | 时间戳 |
---

## 六、后端 API 文档

所有 API 路径前缀 `/api`，返回 JSON。CORS 由 `_middleware.js` 统一处理。

### 6.1 认证相关

#### POST /api/auth/register
- **Body**: `{ "username": "xxx", "password": "yyy" }`
- **成功**: `{ success, token, user: {id, username}, unlockedTanks: ["basic"] }`
- **失败**: `{ error }` + 状态码 400/409

#### POST /api/auth/login
- **Body**: `{ "username", "password" }`
- **成功**: `{ success, token, user, unlockedTanks, stats }`
- **失败**: `{ error }` + 状态码 401

#### GET /api/auth/me
- **Headers**: `Authorization: Bearer <token>`
- **成功**: `{ user, unlockedTanks, stats }`
- **失败**: 401

#### POST /api/auth/logout
- **Headers**: `Authorization: Bearer <token>`
- 删除会话记录

### 6.2 游戏相关

#### POST /api/game/unlock
- **Headers**: `Authorization: Bearer <token>`
- **Body**: `{ mode, result, tankUsed, damageDealt, turnCount }`
- **行为**:
  - 记录到 `match_records`
  - 更新 `user_saves` 的统计
  - 若 `result === 'win' && mode === 'pve'`，按 `UNLOCK_ORDER` 顺序解锁下一辆坦克
- **成功**: `{ success, unlockedTanks, newUnlock, stats }`

#### GET /api/game/load
- **Headers**: `Authorization: Bearer <token>`
- **成功**: `{ unlockedTanks, stats }`

### 6.3 排行榜

#### GET /api/leaderboard?sort=wins&limit=20
- **参数**:
  - `sort`: `wins` | `damage` | `games`（默认 `wins`）
  - `limit`: 最多 100（默认 20）
- **成功**: `{ leaderboard: [{ rank, username, wins, losses, games, damage, bestTurns }] }`

### 6.4 坦克解锁顺序

坦克解锁顺序定义在 `functions/api/game/unlock.js` 的 `UNLOCK_ORDER` 数组中：

```javascript
const UNLOCK_ORDER = [
  'basic',           // 初始解锁
  'fast_tank',
  'heavy_tank',
  'water_ghost',
  'armored_car',
  'shield_tank',
  'melee_tank',
  'siege_tank',
  'apocalypse',
  'super_heavy',
  'engineer',
  'rocket_launcher',
  'nuke_launcher'
];
```

**规则**：每次人机对战胜利，按稀有度加权随机从"未解锁坦克池"中抽取一辆。稀有度越高的坦克权重越低（权重 ≈ 10 - 稀有度 × 1.2）。

---


### 6.5 联机接口 `/api/online/*`

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/online/create` | 创建房间（同一用户 30 分钟内有未完成房间会拒绝） |
| POST | `/api/online/join` | `{roomId}` 加入房间（条件更新，防止并发占位） |
| GET | `/api/online/list` | 活跃且未满的 selecting 房间列表 |
| GET | `/api/online/room?id=XXXX[&state=1]` | 房间详情（成员限定）；`state=1` 才返回 `state_json`；超时 30 分钟自动 ended |
| POST | `/api/online/leave` | 离开房间；选人阶段离开/解散，战斗中离开判负 |
| POST | `/api/online/select-tank` | 房主：`{roomId, tank?, mapId?}`；客机：`{roomId, tank}`；服务端校验坦克已解锁与地图白名单 |
| POST | `/api/online/start` | 房主开始游戏（双方必须都已选坦克） |
| POST | `/api/online/submit-state` | 提交完整状态；仅轮到自己/房主初始化可提交；`current_team` 与 `winner` 由服务端按提交者阵营与基地血量推导，`move_count` 乐观锁防并发 |
| POST | `/api/online/exit-game` | 对局中任一方退出本局：房间 `playing → selecting`，清空 `state_json`/回合/已选坦克，保留双方成员，双方回到房间（`online.html?room=XXXX`） |

联机状态里的 `currentTeam`/`winner` 由服务端覆盖，前端以服务端返回的 `winner` 为准。

### 6.6 管理接口 `/api/admin/*`

- `GET /api/admin/users?q=&limit=`、`POST /api/admin/user`（`X-Admin-Key` 请求头，值与 `ADMIN_KEY` 比较）。
- 仅允许同源访问（跨源 Origin 返回 403）；后台密钥只存在浏览器 sessionStorage，关闭标签页即失效。

### 6.7 安全说明

- 口令：PBKDF2-HMAC-SHA256（100000 次迭代）；旧账号登录后自动重算升级。
- 登录失败限流：IP + 用户名维度，10 次/10 分钟（Worker 实例内存，尽力而为）。
- 对局上报 `/api/game/unlock`：字段枚举/范围校验 + 同一用户 2 次上报至少间隔 1 秒；返回 `stats` 同时包含 `total_*` 与旧字段名。
- 排行榜用户名输出统一 `escapeHtml`；用户名注册白名单限制字符集。
- 中间件不再向客户端返回 `err.message` 详情；`/migrations/`、`/wrangler.toml`、`/functions/` 不可静态访问。
- 对局结果与联机状态仍由客户端上报/上传，服务端做结构与回合校验但无法完全验证每一步战斗是否真实（单机排行榜仍可被客户端伪造战绩）。

## 七、前端架构

### 7.1 屏幕（Screen）系统

所有界面都是 `.screen` 元素，通过 `switchScreen(id)` 切换。屏幕列表：

| ID | 用途 |
|-----|------|
| `main-menu` | 主菜单 |
| `dual-menu` | 双人/人机准备界面 |
| `info-menu` | 版本信息 |
| `settings-menu` | 设置（音乐/音效） |
| `auth-menu` | 登录/注册/用户面板 |
| `tank-select-screen` | 坦克选择 |
| `map-select-screen` | 地图选择 |
| `base-select-screen` | 基地选择 |
| `game-screen` | 游戏主界面 |
| `pokedex-screen` | 图鉴 |
| `tutorial-screen` | 教程 |
| `leaderboard-screen` | 排行榜 |

`SCREEN_IDS` 数组定义在脚本顶部，新屏幕需要加入数组。

### 7.2 全局状态（关键变量）

```javascript
// 游戏状态
currentState       // 'MAIN_MENU' | 'GAME_PLAY' | ...
gameMode           // 'pvp' | 'pve'
redSelectedTank    // 红方坦克 ID
blueSelectedTank   // 蓝方坦克 ID
redSelectedMap     // 红方地图 ID
finalMap           // 最终地图配置
gridData           // 2D 数组，每格的 terrain/occupant 等
redHQ / blueHQ     // { pos:{row,col}, hp, maxHp }
redUnits / blueUnits // 单位对象数组
currentTeam        // 'red' | 'blue'
currentUnit        // 当前控制的单位
selectedAction     // 'move' | 'attack' | null
highlightedCells   // 高亮格子
radiationSources   // 辐射源数组
effects / floatingTexts // 特效
totalTurns         // 完整回合数
redDamageDealt / blueDamageDealt // 累计伤害

// 用户系统（V7.2 新增）
authToken          // 从 localStorage 读取
currentUser        // { id, username }
userUnlockedTanks  // 已解锁坦克 ID 数组；null = 未登录
userStats          // { total_wins, total_losses, ... }
```

### 7.3 游戏单位配置

所有单位/坦克配置都在脚本顶部定义：

```javascript
TANK_CONFIGS       // 数组，玩家可选坦克（13 种）
ENGINEER_TANK      // 工程师坦克（建造机器人）
ROBOT              // 机器人（工程师建造）
ROCKET_LAUNCHER    // 火箭发射车
MISSILE            // 导弹
NUKE_LAUNCHER      // 核弹发射车
NUKE               // 核弹
```

每个配置对象包含：`id, name, hp, speed, range, attack, weight, special, color, attackCount, attackCooldown, desc` 等。

### 7.4 地图配置

```javascript
MAP_CONFIGS  // 数组，6 张地图：0号阵地、十字路口、楚河汉界、双河对峙、孤岛、石阵
```

每张地图包含：`rows, cols, specialTerrain[], riverRanges[], tags[]`。

**地形类型**：`plain`、`river`、`bridge`、`jump_pad`、`base_red`、`base_blue`、`obstacle`。

### 7.5 跳板机制

`JUMP_PAIRS` 定义了跳板对：`{ '起点位置': '终点位置' }`，例如 `'G2': 'D2'` 表示站在 G2 的跳板会跳到 D2。

**跳板等待回合**（按重量）：
- 超重型：6 回合
- 重型：4 回合
- 标准：2 回合
- 轻型：0 回合（立即跳）

**跳板碰撞**：落点有敌方单位时按重量比较，重量小的被摧毁，同重量时落点单位被摧毁。

### 7.6 核心游戏逻辑函数

| 函数 | 用途 |
|------|------|
| `startGame()` | 开始游戏，初始化所有状态 |
| `initUnits()` | 创建双方初始单位 |
| `handleMapClick(row, col)` | 处理地图点击（移动/攻击/建造/切换单位） |
| `executeMove(unit, row, col)` | 执行移动（含碾压、跳板、地形改写） |
| `executeAttack(attacker, target)` | 执行攻击（含暴击/未命中判定） |
| `executeBuild(builder, row, col)` | 执行建造（机器人/导弹/核弹） |
| `executeSelfDestruct(missile, r, c)` | 导弹自爆 |
| `processNukePhase(team)` | 核弹自动飞行阶段（异步） |
| `triggerNukeExplosion(nuke, r, c)` | 核弹爆炸（5×5 范围） |
| `applyRadiationTurnDamage()` | 完整回合末结算辐射伤害 |
| `endTurn()` | 结束回合（含跳板、核弹、辐射、复活、切换） |
| `aiTakeTurnForTrust()` | AI 托管执行 |
| `aiUnitActionSmart(unit)` | 单个 AI 单位的智能决策 |
| `drawGameCanvas(time)` | 主绘制入口 |
| `drawTank3D(ctx, unit, m, time, isCurrent)` | 绘制坦克（2.5D） |
| `drawHQ(ctx, hq, team, m, time)` | 绘制总部 |
| `drawEffect(ctx, e, time)` | 绘制特效 |

### 7.7 2.5D 绘制原理

- 采用"斜视角"投影：每格是一个菱形/矩形（非严格等距），通过 `padTop`（顶部留白）+ `lift`（立体厚度）模拟高度。
- 所有单位按照行号排序绘制，行号大的后画（更靠前）。
- 单位本身用椭圆阴影 + 车身 + 炮塔 + 炮管的分层绘制。
- 每个格子大小由 `CV`（Canvas 度量对象）决定：`{ cw, ch, lift, padTop, w, h }`。

### 7.8 用户系统集成（V7.2 新增）

在 `<script>` 末尾有一段独立区块，标注为：

```javascript
/* ============================================================
   ★★★ V7.2 用户系统集成 ★★★
============================================================ */
```

包含所有用户系统函数：`openAuthMenu`、`doLogin`、`doRegister`、`doLogout`、`fetchUserInfo`、`reportGameResult`、`openLeaderboard`、`switchLeaderboard`。

**关键集成点**：
1. `renderTankChoices(team)` 会根据 `userUnlockedTanks` 过滤红方可选坦克。
2. `showSettlement()` 末尾会调用 `reportGameResult(winner)` 上报战绩。
3. 页面加载时 `restoreSession()` 会自动用 localStorage 中的 token 恢复登录。

---

## 八、游戏机制速查

### 8.1 回合流程

1. 红方回合 → 操作单位 → 结束回合
2. 蓝方回合 → 操作单位 → 结束回合
3. 蓝方结束 = 完整回合结束 → 冷却递减、辐射结算
4. 单位复活倒计时在各自回合末递减

### 8.2 单位操作

- **移动**：点击"移动"按钮后点相邻格，每格消耗 1 步
- **攻击**：点击"攻击"按钮后点射程内的格子（直线/对角线）
- **技能**：查看当前单位词条说明
- **切换单位**：点击己方单位
- **结束回合**：所有操作作废，攻击/步数重置

### 8.3 特殊机制

| 机制 | 说明 |
|------|------|
| 暴击 | 5% 概率双倍伤害 |
| 未命中 | 5% 概率伤害为 0 |
| 护盾 | 抵挡伤害，可挡一次核弹 |
| 冷却 | 攻击次数用完后进入 N 完整回合冷却 |
| 复活 | 坦克死亡后 6 完整回合复活 |
| 跳板 | 按重量等待 N 回合后跳跃到目标格 |
| 辐射场 | 核弹发射车本体和核弹爆点周围有辐射伤害 |
| 碾压 | 超重型坦克可以碾压单位、化桥为河、压碎障碍 |

### 8.4 坦克列表（24 种）

| ID | 名称 | HP | 速度 | 射程 | 攻击 | 特点 |
|----|------|-----|------|------|------|------|
| basic | 普通坦克 | 3 | 2 | 5 | 1 | 数值均等 |
| water_ghost | 水陆两栖战车 | 2 | 1 | 3 | 1 | 可涉水，水中攻击+1 |
| fast_tank | 快速坦克 | 1.5 | 4 | 4 | 1 | 速度快 |
| armored_car | 装甲车 | 2 | 2 | 4 | 0.5 | 一回合 3 次攻击 |
| heavy_tank | 重型坦克 | 4 | 1 | 5 | 2 | 坚固前排，冷却1 |
| apocalypse | 天启坦克 | 2 | 1 | 4 | 999 | 仅直线攻击，冷却2 |
| shield_tank | 防爆车 | 2 | 2 | 4 | 0.5 | 护盾0.5，攻击2次 |
| siege_tank | 攻城车 | 5 | 1 | 1 | 3 | 对基地×2伤害 |
| super_heavy | 超重型坦克 | 6.5 | 1 | 3 | 0.5 | 碾压一切 |
| melee_tank | 近战坦克 | 3 | 3 | 1 | 1.5 | 拼刺刀 |
| engineer | 工程师坦克 | 1.5 | 2 | 0 | 0 | 建造机器人 |
| rocket_launcher | 火箭发射车 | 1.5 | 2 | 0 | 0 | 建造导弹 |
| nuke_launcher | 核弹发射车 | 2 | 1 | 0 | 0 | 建造核弹 |

### 8.5 地图列表（6 张）

| ID | 名称 | 尺寸 | 标签 |
|----|------|------|------|
| position_zero | 0号阵地 | 10×7 | 平衡、水战 |
| crossroads | 十字路口 | 10×8 | 复杂、跳板 |
| chu_han | 楚河汉界 | 12×8 | 水战、跳板 |
| twin_rivers | 双河对峙 | 10×8 | 水战、跳板 |
| island | 孤岛 | 10×9 | 水战、复杂 |
| stone_field | 石阵 | 10×9 | 攻坚、复杂 |

---

## 九、版本历史

### V7.2（2026-09-18）当前版本
- **用户系统**：注册、登录、退出，基于 Cloudflare D1 云存档
- **坦克解锁**：人机对战胜利一局解锁下一辆坦克
- **排行榜**：按胜场/伤害/场次排名
- **前端集成**：`auth-menu` 和 `leaderboard-screen` 屏幕
- **后端 API**：`/api/auth/*`、`/api/game/*`、`/api/leaderboard`

### V7.1（2026-09-13）
- 2.5D 立体化：全场景 2.5D 投影
- 核弹系统：核弹发射车、5×5 爆炸、辐射污染格
- 导弹系统：火箭发射车、导弹自爆 3×3
- 超重型坦克：碾压一切、化桥为河、可下水
- 水陆两栖战车：水中速度 3、陆上 1
- 护盾可挡一次核弹
- 新增 3 张地图（双河对峙、孤岛、石阵）
- 修复：己方单位重叠、复活点重叠、跳板落点校验等

### V7.0（2026-09-12）
- 新增核弹发射车、核弹、辐射场
- 新增超重型坦克
- 新增水陆两栖战车
- 坦克炮塔随移动/攻击转向
- 伤害数字浮动显示

### V6.2（2026-09-06）
- 火箭发射车 + 导弹自爆
- 本体死亡建造物消失 + 死亡动画
- AI 完全利用步数/攻击次数
- 人机托管功能

### V6.1（2026-09-05）
- AI 局面评估 + 行动模拟
- 工程师建造冷却显示
- 跳板等待图标
- 楚河汉界增加桥梁

### V6.0（2026-09-05）
- 完整回合制、AI 增强、特效系统
- 工程师连续建造、机器人死亡移除、自动跳过
- 设置菜单：音效与音乐独立

### V5.0（2026-08-30）
- 多单位操作、工程师坦克与机器人
- 修复桥通行、跳板重量统一、护盾显示

---

## 十、开发约定

### 10.1 代码风格

- **前端**：单文件 `index.html`，所有 CSS 在 `<style>`，所有 JS 在 `<script>`。
- **命名**：
  - 函数：`camelCase`（如 `executeMove`）
  - 常量：`UPPER_SNAKE_CASE`（如 `TANK_CONFIGS`）
  - 屏幕 ID：`kebab-case`（如 `game-screen`）
  - 全局状态变量：`camelCase`（如 `currentTeam`）
- **注释**：关键区块用 `/* === 标题 === */` 分隔，中英文混用可接受。
- **中文字体**：Canvas 绘制文本统一使用 `CJK_FONT` 常量，防止乱码。

### 10.2 新增功能时的注意事项

1. **新增屏幕**：
   - 在 `#screens` 内加一个 `.screen` div
   - 把 ID 加入 `SCREEN_IDS` 数组
   - 用 `switchScreen('your-id')` 切换

2. **新增坦克**：
   - 在 `TANK_CONFIGS` 数组里加配置对象
   - 在 `functions/api/game/unlock.js` 的 `UNLOCK_ORDER` 里加入解锁顺序
   - 在 `drawTankIconSVG` 里加对应 SVG 图标（可选）
   - 在 `drawTank3D` 里加对应 Canvas 绘制逻辑（可选，默认会画通用坦克）

3. **新增地图**：
   - 在 `MAP_CONFIGS` 数组里加配置
   - 定义 `specialTerrain` 和 `riverRanges`
   - 图鉴缩略图会自动生成

4. **新增 API**：
   - 在 `functions/api/` 下新建 `.js` 文件，路径即 URL
   - 导出 `onRequestGet`、`onRequestPost` 等函数
   - 从 `context.env.DB` 访问 D1 数据库
   - 认证：从 `Authorization` 头读 Bearer token 并校验 `sessions` 表

5. **新增数据库表/字段**：
   - 写 SQL 到 `migrations/0002_xxx.sql`
   - 在 Cloudflare D1 Console 手动执行（或后续用 wrangler）
   - 更新本 README 的数据库结构章节

### 10.3 密码哈希

当前使用 Web Crypto API **PBKDF2-HMAC-SHA256（100000 次迭代）+ 16 字节随机 salt**，存储格式 `pbkdf2$100000$<hex>`。旧账号的 SHA-256(password+salt) 哈希仍可校验，登录成功时自动升级为 PBKDF2。**未使用 bcrypt/Argon2**（Cloudflare Workers 原生 Web Crypto 不支持，PBKDF2 为原生替代）。

```javascript
async function hashPassword(password, salt) {
  const encoder = new TextEncoder();
  const data = encoder.encode(password + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}
```

**安全提示**：SHA-256 不是密码哈希的推荐算法（易被彩虹表攻击），但配合随机 salt 已经能抵御基本攻击。若需更强安全性，可考虑改用 PBKDF2（Web Crypto 支持）。

### 10.4 会话 Token

- 32 字节随机 hex（`crypto.getRandomValues`）
- 存入 `sessions` 表，有效期 7 天
- 前端存 `localStorage.tank_token`
- 请求头：`Authorization: Bearer <token>`

---

## 十一、常见迭代场景指引

> 以下场景可直接复制给 AI 助手，配合本 README 使用。

### 场景 1：新增一辆坦克

```
参考 README 第 10.2 节"新增坦克"，
在 TANK_CONFIGS 中新增一辆坦克，配置如下：
- id: 'laser_tank'
- name: '激光坦克'
- hp: 2, speed: 3, range: 6, attack: 0.8
- weight: 'standard'
- special: 'pierce'（穿甲：攻击贯穿第一个单位）
- 颜色: #00ff88
并在 UNLOCK_ORDER 中加入解锁位置。
同时更新 README 第 8.4 节的坦克列表。
```

### 场景 2：新增一张地图

```
参考 README 第 10.2 节"新增地图"，
添加一张 12×10 的地图，名为"火山口"，
特点：中央有大片河流环绕的孤岛，
跳板对：B3 ↔ K8，
地形：边缘有障碍物。
```

### 场景 3：新增成就系统

```
参考 README 第 5 节数据库结构，
新增一张 achievements 表，字段：
- id, user_id, achievement_key, unlocked_at
achievement_key 取值：'first_win', '10_wins', 'no_loss_5',
'nuke_kill', 'perfect_win' 等。
新增 API /api/game/achievements GET/POST。
前端在结算界面检查并展示成就。
```

### 场景 4：AI 增强

```
参考 README 第 7.6 节，
当前 AI 逻辑在 aiUnitActionSmart() 和 aiSelectBestMove()。
请改进 AI，使其：
1. 优先攻击可以一击必杀的目标
2. 会保护己方总部
3. 会主动抢占跳板
```

### 场景 5：修复 Bug

```
（描述 Bug 现象）
相关代码在：
- 若涉及游戏逻辑：index.html 中的 executeXxx 函数
- 若涉及后端：functions/api/ 下对应文件
- 若涉及数据库：migrations/ 和 D1 Console
```

---

## 十二、已知问题 / 待办

### 待办功能

- [ ] 战役模式（主菜单按钮已预留，暂 disabled）
- [ ] 好友系统
- [ ] 成就系统
- [ ] 坦克皮肤
- [ ] 赛季排行
- [ ] 密码安全升级（PBKDF2 或 Argon2）
- [ ] PVP 联机对战（当前 PVP 是同一设备双方轮流操作）

### 已知问题

- 会话 token 未做刷新机制，7 天后需重新登录
- 排行榜无分页，只显示前 20
- 密码哈希用 SHA-256，安全性一般
- AI 决策是启发式的，非最优解
- 前端单文件较大（约 3000+ 行），后续可考虑模块化

---

## 十三、测试与验证

### 前端测试

直接在浏览器打开 `index.html`（本地文件）也能运行，但用户系统相关的 API 调用会失败（因无后端）。建议：

- 本地测试游戏逻辑：直接双击 `index.html` 打开
- 测试完整功能：部署到 Cloudflare Pages 后测试

### 后端测试

用浏览器或 curl 访问：

```bash
# 排行榜（无需认证）
GET https://你的域名.pages.dev/api/leaderboard

# 注册
POST https://你的域名.pages.dev/api/auth/register
Body: { "username": "test", "password": "123456" }

# 登录后获取信息
GET https://你的域名.pages.dev/api/auth/me
Headers: Authorization: Bearer <token>
```

### 数据库验证

Cloudflare Dashboard → D1 → 你的数据库 → Console：

```sql
SELECT * FROM users;
SELECT * FROM user_saves;
SELECT * FROM match_records ORDER BY created_at DESC LIMIT 10;
SELECT * FROM sessions WHERE expires_at > datetime('now');
```

---

## 十四、联系与协作

- **项目起源**：由 DeepSeek 与 钱发麒 联合生成
- **设计**：龚兆琦
- **当前版本**：V7.2（2026-09-18）
- **迭代方式**：每次新功能开发时，将本 README 附给 AI 助手，即可获得完整上下文

---

## 十五、快速参考：给 AI 助手的一句话说明

> 这是一个名为"坦克大战"的回合制 2.5D 战棋游戏。前端是单文件 `index.html`（含 HTML/CSS/JS，Canvas 2D 绘制），后端是 Cloudflare Pages Functions，数据库是 Cloudflare D1。游戏支持双人对战和人机对战，有 13 种坦克、6 张地图、核弹/导弹/辐射等复杂机制。V7.2 加入了用户系统（注册/登录/云存档/坦克解锁/排行榜）。所有 API 在 `functions/api/` 下，数据库表结构见 `migrations/0001_init.sql`。请参考本 README 的详细说明进行迭代开发。

---

## 十七、2026-12-31 修复记录（远程单文件版 + 联机）

- 联机：修复 `online=1&room=` 进入对局后 `currentState` 从未置为 `GAME_PLAY` 导致不能操作/不渲染；删除未定义的 `renderOnlinePanel()` 调用；轮询补上 `&state=1` 才能收到 `state_json`。
- 联机安全：`submit-state` 不再接受 `ended` 房间的提交；只允许轮到的玩家/房主初始化提交；回合归属与 `winner` 由服务端推导；`currentTeam` 被服务端覆盖；增加 `move_count` 乐观锁与状态大小/字段校验。
- 联机一致性：`join` 改条件更新避免并发覆盖；`select-tank` 增加坦克已解锁校验与地图白名单，支持只更新地图；30 分钟不活动房间自动 `ended`；修复房主先选地图被默认写成 basic。
- 联机前端：`onlineSubmitState` 返回结果并重试，失败后后台自动重试；结算提交改为 `await` 后再显示结算；`builder` 归属跨序列化恢复；`robot/missile/nuke` 反序列化不再回退成普通坦克；`digJustUsedThisTurn` 一并同步；`cleanupBattle` 清理轮询/定时器与联机状态。
- 游戏逻辑：修复灼烧致死解引用 `u.pos`（为空）崩溃；修复超重型碾压焚火战车被死亡爆炸反杀后继续解引用 `u.pos`；AI 排序过滤死亡单位并给 `aiUrgencyScore` 加空值守卫；修复攻击/抛射/空射/治疗/建造的延迟结算期间可提前结束回合（加人类输入锁 + try/finally）；核弹攻击/辐射/核爆循环增加 `GAME_PLAY` 守卫且 `processNukePhase` 保存/恢复锁；删除核爆重复推送的辐射源；`triggerHQDestroy` 增加幂等守卫；`checkAutoSkip` 单定时器 + 回合校验；跳板等待改为所有单位每半回合统一递减；跳板确认/动画全程 await 保持锁定；跳板落点二次校验；人类治疗点击友军不再被“切换单位”拦截，且不能治疗敌方单位/HQ。
- 安全：注册用户名字符白名单 + 前端排行榜 `escapeHtml` 修复存储型 XSS；PBKDF2 替换 SHA-256；登录失败限流；CORS 管理接口同源限制；500 不再泄露 `err.message`；排行榜 `limit` 夹取与 `winrate` 排序支持；`campaign-clear` 校验索引范围且不再吞掉所有 SQL 错误；`detectBackend` 离线时不再删除登录 token；登录/注册按钮防双击。
- 文档：README 同步至当前单文件版 + 联机部署说明。


## 十六、本地自动推送（Windows）

- 在工作区（仓库根目录）中直接修改并保存文件后，约 5 秒内自动执行 `git add -A` → `git commit` → `git push` 到 `origin/main`。
- 由当前用户的 Windows 启动项（启动文件夹 `TankBattleAutoPush.cmd` 与注册表 HKCU Run 项 `TankBattleAutoPush`）运行 `.autopush\autopush.ps1` 实现（脚本与日志在仓库根 `.autopush\` 下，已加入 `.gitignore`）。
- 日志：`.autopush\autopush.log`。推送失败会记录并在 15 秒后重试；若远程有新提交，会自动 `git pull --rebase origin main` 后再推送。
- 首次推送如缺少凭证，Git Credential Manager 会打开浏览器要求登录 GitHub；授权后凭证保存在 Windows 凭据管理器。
- 停用：删除启动文件夹中的 `TankBattleAutoPush.cmd`、删除注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下的 `TankBattleAutoPush` 值，并结束正在运行的监听 `powershell.exe` 进程。
