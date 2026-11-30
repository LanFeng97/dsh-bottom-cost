# Changelog

本插件的所有显著变更。版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)；
投影状态的形状变化会体现为 `stateVersion` 递增（旧检查点会自动作废并重放，不需要你手工清理）。

## [0.6.4] - 2026-11-30

### 新增

- **面板里显示账户余额**：展开面板的第二行右侧（「价目：…」那一行的右端）多一项 `余额 ¥59.11`，与"这段对话花了多少"并排，方便判断还够花多久。
  - 数据来自**宿主已有的账户服务** `deepseekAccount`（`@deepseek-ai/dsh-deepseek-account`，App 管理账户的 OAuth 登录态）：插件调它的 `getState()` / `getBalance()`，自己**既不读也不存也不转交任何 token**。这和同生态 `@linxin666/dsh-usage` 拿余额的方式是同一个入口。
  - 该服务是**软依赖**（`ctx.inject(['deepseekAccount'], …)`）：web 版、未登录、没装账户包时回调不执行，路由照常挂着但回 `available: false`，**界面上就什么都不显示**——不是错误，是这台机器上没有这个数。
  - 充值钱包（`value`）与赠送钱包（`bonusWallets`）按币种合并，**优先 CNY**，只有 USD 时才退回 USD；金额是上游给的两位小数原样显示，不经过本插件的取整规则。
  - 只在**打开面板**时查一次，宿主侧再缓存 60 秒（`?force=1` 可绕过）：没人看面板就没有理由去打扰平台接口。
  - 新增仅回环路由 `GET /api/dsh-bottom-cost/balance`，与价目路由同一套围栏（回环套接字 + 回环 Host + 同源），局域网与跨站页面都拿不到。
- 自测新增 11 条：钱包合并的四种情形（CNY 优先 / 只有 USD / 没有钱包 / 非法金额）、未登录、服务缺失、平台失败、查询返 null、查询抛错、以及**传给账户服务的客户端版本必须等于 `package.json.version`**（防悄悄漂移）。

### 说明

- 本插件的**能力边界因此多了一条**（见 README）：出网从"仅抓官方价目页"变成两处——抓价目页（点刷新时）与查账户余额（打开面板时，经宿主服务）。

## [0.6.3] - 2026-11-28

### 新增

- **dsh-go（手机 App）支持**：dsh-go 是 Flutter 原生界面，本插件的 Web 胶囊在它里面根本不渲染。现在按它的原生插件协议，在 `package.json` 的 `dshGo.contributes` 里声明了一条 **`composer.strip`**；宿主装了 `dsh-go-bridge` 时，手机上会在**输入框上方**显示一条同款横向胶囊，内容是 `本对话总费用 · 最近一轮`（如 `¥12.662 · ¥0.288`）。
  - 金额在**宿主**用生效中的价目书算，与浏览器共用 `lib/pricing.js`，所以手机与电脑不会给出不同的数；数据由 `session/event` 驱动（一次模型调用结束后推一次），不轮询、不联网、不写文件。
  - **对 DSH 零影响**：整段写在 `ctx.inject(['dshGo'], …)` 里，宿主没有该服务时回调**不执行**；`inject` 声明（`webServer` / `sessionProjections`）与加载路径一字未改。
  - 自测新增 3 条：清单里的 strip id 唯一、清单 id 与宿主代码常量一致（不一致在 App 侧是**静默失败**）、横条文案不超 dsh-go 的 24 字符上限。

## [0.6.2] - 2026-11-28

### 修复

- **展开面板不再随对话上滚**：0.6.1 用 CSS 锚点（`anchor-name` / `position-anchor` + `anchor()`）让面板实时跟随胶囊，而对话滚动时胶囊本身会跟着内容上移，于是面板被一起拖着走（用户实测：对话进行中点开面板，上滚时面板跟着上移）。现在改成**打开那一刻量一次**胶囊的视口矩形，把 `left` + `bottom`（上方不够高时改用 `top` 翻到下方）与 `maxHeight` 写成行内样式钉住；只监听窗口 resize，**不监听滚动**。
  - 夹取与翻面逻辑抽成纯函数 `placePanel()`，6 条断言覆盖：贴上方、左右夹取、上方不够翻到下方、`maxHeight` 随空间收缩。
  - 一并删掉旧的 CSS 锚点那一套（`position-anchor`、两段 `@position-try`、胶囊上的 `anchor-name`）：改完后它们就是死代码。

## [0.6.1] - 2026-11-15

### 修复

- **兼容 DSH 0.2.2：费用胶囊不再整颗消失**。DSH 0.2.2-alpha.2 从 `@deepseek-ai/dsh-client-ui-primitives` 移除了 `useAnchoredPosition` 值导出，而本插件的胶囊在**每次渲染**时都会调用它，于是抛错、被 slot 的错误边界挡掉——表现就是统计栏里那颗 `◎ ¥… · ¥…` 不见了。
  - 面板定位改为 **CSS Anchor Positioning**：胶囊一侧写 `anchor-name`（`useId` 保证跨渲染稳定、多实例唯一），portal 到 body 的面板写 `position-anchor`，位置由 `anchor(left)` / `anchor(top)` + `max(12px, …)` 夹取；`@position-try` 兜住"窗口更窄"与"胶囊贴近顶部、上方放不下"两种情况。
  - 与官方 `@deepseek-ai/dsh-client-ui-chat` 的 `StatsPills` / `stat-dialog.module.css` 同一套写法，所以缩放与窄窗下的夹取行为跟内置统计弹层一致；不再有 JS 量测与 `ResizeObserver`。
  - 点外面关闭除 `useDismissOnOutsidePointer` 外补了一个 `click` 捕获监听：用键盘激活兄弟胶囊只派发 `click` 不派发 `pointerdown`，否则那一颗会与本面板同时打开。
- **胶囊的 slot `order` 1 → 2**。官方那两颗胶囊现在是 `activity`（order 0）与 `usage`（order 1），继续用 1 会与 `usage` 并列、排序取决于注册顺序；改成 2 才稳定排在它们右边。
- `dsh.engines.dsh` 收紧为 **`>=0.2.2-rc.1`**：这一版的定位写法跟随 0.2.2。旧版 DSH 请留在 0.6.0（那一版依赖已被移除的 `useAnchoredPosition`，在 0.2.2 上不可用）。

## [0.6.0] - 2026-10-17

### 新增

- **首次安装后的引导弹窗**：装好后第一次打开界面弹一次，说明费用胶囊在哪、面板里的太阳／月亮只切换本插件的明暗、"价目表按需刷新"意味着平时不发请求，并邀请顺手去仓库**点个 Star**；点 Star 或"知道了"都算看过，之后不再出现。
  - 用框架的 `Modal` primitive，遮罩、Esc 关闭、焦点还原与明暗主题都由官方实现负责，不自绘弹层。
  - "已看过"记在**浏览器 `localStorage`**（键 `dshbc.star.v2`）：不写文件、不发请求、不进会话数据；存储不可用时按"已看过"处理——宁可少弹一次，也不每次刷新都弹。
  - 星标按钮用框架的 `Button`（`variant="primary"`）：外观与官方 primary 按钮完全一致（自绘 `<a>` 时前景色对不上、字看不见），点击时才以编程方式触发一个 `<a target="_blank">`，所以链接仍走系统的通道。

## [0.5.2] - 2026-10-14

### 文档

- **安装方式改为「输入包名 `dsh-bottom-cost`」优先**，仓库地址作为 `dsh web` 上的备选写在同一条里（它要经 codeload 下载 tarball，网络抖动会失败）。包名这条路到处都能用，**包括官方桌面客户端——它只支持 npm 源**。
- 新增一句「**更新是显式的**」：安装会钉住精确版本（profile 里写成 `"dsh-bottom-cost": "0.5.1"` 这种），新版本要你在插件管理里点**更新**才生效。

（纯文档改动；之所以要单独发一个版本，是因为**已经发布的 npm 版本不可覆盖**，npm 页面上的 README 只会随新版本更新。）

## [0.5.1] - 2026-10-13

### 修复

- **`deepseek-v4-pro` 改为恒按它自己的官方价目计价**，删掉了那条时间栅栏。
  背景：2026-09-14 曾计划下线 Pro、把它的请求按 V4.1-Flash 承接并计费，`@linxin666/dsh-usage`
  据此设了栅栏，本插件早期照抄；**官方随后决定继续提供 Pro、计费方式不变**（严格按自身价目，与 Flash 分开），
  所以旧栅栏的前提已不成立。
  - 影响：栅栏之后的 pro 轮次此前按 Flash 档估算（偏低 3〜7.5 倍），现在按官方 pro 行计算，金额会明显变大。
  - 一并删除：`pricing.js` 的 `V4_PRO_FOLDED_INTO_FLASH_AT_MS` 与 `isDowngradedPro()`、
    面板上的 `按Flash档估` 标记与那行汇总提醒（连同两条文案键）——它们只为栅栏而存在，栅栏没了就是死代码。
  - `priceRowKeyFor(model)` 因此不再需要「调用时刻」这个参数。
  - **`stateVersion` 2 → 3**：桶里的 `row` 是折叠时算好存下的，旧检查点里的 pro 桶仍是 `flash`，
    不 +1 就会一直按旧规则显示。+1 让旧检查点作废并重放一次，**历史轮次也会按新规则重算**
    （这正是这个机制存在的意义）；形状未变，只是规则变了。

## [0.5.0] - 2026-10-13

### 新增

- **每轮显示所用模型**（`v4-pro` / `v4-flash` …）：跟在轮次号右侧，正好用掉标签与金额之间空出来的那截宽度。
  - 只削掉 `deepseek-` 前缀，不做别的改写；一轮里混用了多个模型就并列（`+`），太长交给标签的省略号。
  - 悬停显示完整模型 id（`title`）。
  - 数据本来就带 `model`（每个计价桶都有），这次只是把它显示出来——**没有改投影状态、schema 或 `stateVersion`**，旧检查点照样有效。

## [0.4.0] - 2026-10-13

### 新增

- **点面板里的「第 N 轮」跳到对话中的那一轮**。做法是**只读地驱动官方自己的轮次导航轨道**：轨道刻度是带 `aria-label`（含轮号）的 `button`，点它即调用官方的 `onNavigate`——已加载的轮次直接落位，**未加载的轮次由官方先取回更早的分页再落位**（官方文案键 `chat.turnNavigation.jumpLoad` 就是为这条路径存在的）。这两条我们都不重新实现。
  - 刻度不在已挂载窗口时（轨道自身也是虚拟挂载），先按官方文档的固定间距（每个已开始轮次一颗刻度、相隔 10px）把轨道滚过去，等一帧再重查，最多三次。
  - 轨道不可用时回落到 transcript 行上的 `data-chat-turn`，并按官方自用的阅读线（视口高度的 20%、上限 96px）对齐。
  - 两处都定位不到时，面板底部给出说明——不静默失败。
  - **不写死任何构建哈希类名**（形如 `xpvNua_mark` 会随版本变），只用语义属性：标签里的轮号、`aria-current`、`data-chat-turn`。不注入节点、不改官方布局。
- **标题行上的明暗开关（小太阳 / 月亮）**：点击把**本插件自己的内容**切到另一套配色，应用全局主题不受影响。
  - 做法是把官方的主题变量在插件作用域内按另一套重声明（CSS 变量可继承），所以现有规则一行都不用改。
  - 取值**不是自己挑的颜色**，而是从 `@deepseek-ai/dsh-client-ui-theme` 的两套定义里解析出的最终值（含 `var()` 链条：`--dsw-specific-menu` → `--dsw-menu-surface-fill`），因此两种模式下都与官方同一套配色，只是与外部相反。
  - 当前模式直接读官方的 `body[data-ds-dark-theme]` 属性判断（官方切主题靠的就是它），不是猜的；应用主题中途变化也能跟上。
  - **面板与费用胶囊都参与**切换。胶囊平时是透明文字、靠应用那一侧的行背景，切成相反主题后会给它一层主题底色，否则近白的字落在浅色统计栏上会看不清。
  - 状态只存在内存里：重新加载页面后回到「跟随应用」。
- 顺手修掉一处**一直空转的样式**：`.dshsc_sep` 用了 `--dsw-alias-separator-primary`，而该变量在整个 asar 里都不存在（0 处定义），补上后备值。

## [0.3.0] - 2026-10-13

### 变更

- **插件与仓库改名为 `dsh-bottom-cost`**（原 `dsh-session-cost`）。原因是插件市场里已有一个
  同名条目 [`KIDLi1412/dsh-session-cost`](https://github.com/KIDLi1412/dsh-session-cost)，
  两者位置（统计栏同一行）、计价思路与展开交互都相近；同名会让收录评审直接读成"重复"，
  而新名字把**位置**（输入框下方那条统计栏）说清楚，与本插件的差异（逐轮明细、
  命中/未命中两项总额、可刷新的官方价目表）一起构成条目描述。
  - GitHub 仓库改名后旧地址会自动 301 跳转，旧链接不会断。
  - **安装路径随之变化**：`node_modules/dsh-session-cost` → `node_modules/dsh-bottom-cost`，
    profile 里 `cordis.patch.yml` 的 loader 行也要换成新名。装过旧版的请重跑一次
    `node tools/install.mjs <profile>`（它会写入新名；旧目录与旧行请删掉，否则宿主会找不到包）。
  - 插件对外标识同步更新：注册名 `dsh-bottom-cost`、HTTP 路由前缀 `/api/dsh-bottom-cost/`、
    数据目录 `<DSH_HOME>/dsh-bottom-cost/`。投影 key `sessionCost` 与 entry id `ui-session-cost`
    **不变**（它们不冲突，也没有对外契约上的必要）。
  - 版本号进到 `0.3.0`：包名变了，对已安装者是实打实的破坏性变更，不宜当作修订版。

## [0.2.1] - 2026-10-13

### 变更

- **去掉唯一的运行时依赖 `zod`，改为自带的 `lib/shape.js`**（约 90 行，零依赖）。
  投影注册表只对 schema 调用 `.parse`，所以契约是鸭子类型的，手写完全够用；
  而 README 首推的复制式安装不带依赖，缺了 zod 插件会在装载阶段静默失败。
  现在 `git clone` + `node tools/install.mjs` **开箱即用**，不需要联网、不需要补装任何包。
  - 形状与 `stateVersion` 均未变化，旧检查点继续有效。
  - 一处**刻意比 zod 更严**：`NaN` / `Infinity` 一律拒绝（会静默污染累计值）。
  - 代价：将来给状态加字段要同步改 `lib/shape.js`（两者同文件、且由 `selftest` / `schema-check` 守着）。
- `tools/install.mjs`：移除 zod 依赖探测（已无依赖可探测）；修掉 `--dry-run` 仍会 `mkdir` 的问题——现在真的不写任何文件。

## [0.2.0] - 2026-10-13

### 文档

- README 改为「安装」置顶，并新增**让你的 AI 帮你安装**（可直接复制给 agent 的一段指令）。
- 用真实界面截图 `docs/session-cost-panel.png` 替换 ASCII 示意，并补上界面读法
  （统计栏胶囊左右两个数字各是什么、点开后看到什么）与「刷新」按钮的作用说明。
- 中英双语 README 互切，与同作者的姊妹插件保持一致。

### 新增

- **刷新价目**：面板里一键抓取官方中文价目页，解析 12 个单价并逐项校验，
  **先把差异列出来给你确认**再采用；落盘 `<DSH_HOME>/dsh-bottom-cost/pricebook.json`，
  重启后仍生效。抓取失败保留当前价目。
- `deepseek-v4-pro` 的档位标注：落在 2026-09-14 12:00 栅栏之后的轮次会标 `按Flash档估`
  并给出汇总提醒（官方页把 v4-pro 按独立价目列出，与插件逻辑冲突，详见 README）。

### 变更

- **金额改为浏览器侧按当前价目表现算**，投影状态里只保留 token 事实
  （`stateVersion` 1 → 2）。因此采用新价目后整段对话立刻重算，不会出现两代价格混在一本账里。
- 面板标题行与价目来源行分行显示；面板固定宽度，任何长文案都不会再撑开它。

## 0.1.0 - 2026-10-13（仓库建立前，仅存档）

### 新增

- 统计栏（`conversation.composer.dock`）里的费用胶囊：本对话累计费用 · 最近一轮费用。
- 点击向上展开：顶部固定「总命中缓存费用 / 总未命中费用」，下面按轮滚动，每轮三行
  （总费用 / 命中 / 未命中），默认停在最新一轮。
- 宿主侧 `sessionCost` 会话投影：按轮次折叠 token 事实，自带历史回填与跨重启检查点复用。
- 峰谷计价：北京时间工作日 09:00-12:00、14:00-18:00 为高峰，法定节假日与周末全天空闲；
  每次调用按**发生时刻**的档位计费。
- 非 DeepSeek 官方路由一律「未计价」并统计次数，不假装是 0 元。

[0.6.3]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.6.3
[0.6.2]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.6.2
[0.6.1]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.6.1
[0.6.0]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.6.0
[0.5.2]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.5.2
[0.5.1]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.5.1
[0.5.0]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.5.0
[0.4.0]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.4.0
[0.3.0]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.3.0
[0.2.1]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.2.1
[0.2.0]: https://github.com/LanFeng97/dsh-bottom-cost/releases/tag/v0.2.0
