/**
 * dsh-bottom-cost 的宿主半区。
 *
 * 四件事：
 * 1. 注册 {@link sessionCostProjection}——把会话事件折成**按轮次的 token 事实**，
 *    金额留给浏览器按当前价目书现算（所以刷新价目表 = 换一本书，整段对话自动重算）；
 * 2. 提供三条仅回环路由，让浏览器读价目书、抓官方页、采用解析结果；
 * 3. 宿主若挂了 App 的账户服务（`deepseekAccount`），再提供一条余额路由，
 *    面板在「价目」那一行右侧显示账户余额；
 * 4. 宿主若装了 dsh-go 的桥（`dshGo` 服务），再向手机 App 注册输入框上方那条横条。
 *
 * 能力边界（写给审阅者）：不读凭据、不写会话数据；唯一的落盘是
 * `$DSH_HOME/dsh-bottom-cost/pricebook.json`。出网只有两处，都在你主动触发时发生：
 * 抓官方公开价目页（点"刷新"时），以及向 App 管理账户查一次钱包余额（**打开面板**时，
 * 经宿主的 `deepseekAccount` 服务转达，插件自己既不持有也不转交任何 token）。余额
 * 60 秒缓存，服务不在或没登录就干脆不显示这一项。dsh-go 那条横条只读会话事件与内存里的价目书。
 */

import { applyEvent, initState, viewOf } from './fold.js'
import { spendFor } from './pricing.js'
import { sessionCostProjection } from './projection.js'
import { createPriceBookStore } from './pricebook-store.js'
import { makeApplyRoute, makeBalanceRoute, makePriceBookRoute, makeRefreshRoute } from './routes.js'

/** 稳定的插件名（profile 的 patch 行按它引用本包）。 */
export const name = 'dsh-bottom-cost'

/** 硬依赖：投影注册表用来折叠事实，webServer 用来挂价目路由。 */
export const inject = ['webServer', 'sessionProjections']

/** dsh-go 横条的 id：必须与 package.json 里 `dshGo.contributes` 声明的一致。 */
export const STRIP_ID = 'cost'

/** 横条文案上限：dsh-go 的 strip schema 卡 24 个字符，超了会被那边截断。 */
export const STRIP_MAX_CHARS = 24

/** 横条图标名，取自 dsh-go 的图标白名单。 */
const STRIP_ICON = 'coin'

/**
 * 金额格式与浏览器半区一致（小额 4 位、大额收窄），手机与电脑看到的是同一串数字。
 * @param {number} value - CNY 金额。
 * @returns {string} 形如 `¥0.0123` 的文本。
 */
export function formatCny(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const digits = Math.abs(value) >= 100 ? 2 : Math.abs(value) >= 1 ? 3 : 4
  return `¥${value.toFixed(digits)}`
}

/**
 * 把一轮的计价桶折成钱。
 * @param {object} book - 生效中的价目书。
 * @param {object} turn - `viewOf()` 里的一轮。
 * @returns {number} 该轮费用（CNY）。
 */
function turnSpend(book, turn) {
  let total = 0
  for (const bucket of turn.buckets) {
    if (!bucket.priceable) continue
    total += spendFor(book, bucket.row, bucket.peak, bucket.tokens).total
  }
  return total
}

/**
 * dsh-go 输入框上方那条横条的内容：`本对话总费用 · 最近一轮`。
 *
 * 金额在**宿主**算（用生效中的价目书），与浏览器那套共用 `pricing.js`，所以换价目表后
 * 两边不会打架。只读会话事件与内存，不写任何东西。
 * @param {object} ctx - 宿主上下文（取会话用）。
 * @param {{sessionId?: string}} scope - App 给的定位。
 * @param {object} store - 价目书仓库。
 * @returns {{text: string, icon: string}} 横条载荷。
 */
function stripData(ctx, scope, store) {
  const session = typeof scope?.sessionId === 'string' ? ctx.get('sessions')?.get?.(scope.sessionId) : undefined
  const events = typeof session?.snapshotEvents === 'function' ? session.snapshotEvents() : []
  let state = initState()
  for (const event of events) state = applyEvent(state, event)
  const book = store.current()
  const spends = viewOf(state).turns.map((turn) => turnSpend(book, turn))
  const total = spends.reduce((sum, value) => sum + value, 0)
  const last = spends.length === 0 ? undefined : spends[spends.length - 1]
  const text = last === undefined ? formatCny(total) : `${formatCny(total)} · ${formatCny(last)}`
  return { text: text.length <= STRIP_MAX_CHARS ? text : text.slice(0, STRIP_MAX_CHARS), icon: STRIP_ICON }
}

/**
 * 装配：注册投影单元 + 价目路由，并把上次采用的官方价目表载回内存。
 * @param {import('@deepseek-ai/cordis').Context} ctx - 宿主根上下文。
 * @returns {void}
 */
export const apply = (ctx) => {
  // register 本身就是调用方 fiber 上的一个 effect，卸载时自动反注册。
  ctx.sessionProjections.register(sessionCostProjection)

  const store = createPriceBookStore()
  const loaded = store.load()
  if (loaded.error !== undefined) {
    // 落盘文件损坏/版本不符：已回退内置表，这里只留一行日志，不打断装载。
    ctx.logger?.warn?.(`dsh-bottom-cost: 价目表载入失败，改用内置表：${loaded.error}`)
  }

  // ---- App 账户余额 --------------------------------------------------------
  //
  // `deepseekAccount` 是**软依赖**：只有桌面端登录了 App 管理账户时宿主才挂它。
  // 用 `ctx.inject` 捕获引用——服务不在时回调根本不执行（web 版、未登录、没装账户包），
  // 路由仍然挂着，只是回 `available: false`，面板就不会显示余额。
  const account = { service: undefined }
  ctx.inject(['deepseekAccount'], (scope) => {
    account.service = scope.get('deepseekAccount')
    scope.effect(() => () => {
      account.service = undefined
    }, 'dsh-bottom-cost: account service')
  })

  const disposers = [
    makePriceBookRoute(store),
    makeRefreshRoute(store),
    makeApplyRoute(store),
    makeBalanceRoute(() => account.service),
  ].map((route) => ctx.webServer.register(route))
  ctx.effect(() => () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose()
      } catch {
        // 路由 fiber 已随宿主卸载。
      }
    }
  }, 'dsh-bottom-cost: routes')

  // ---- dsh-go（手机 App）的输入框横条 --------------------------------------
  //
  // dsh-go 是 Flutter 原生 App，跑的不是这套 Web 界面，所以它另有插件协议：宿主里装了
  // 官方 `dsh-go-bridge`（一个 Cordis 插件）时，桥会提供 `dshGo` 服务；本插件按它的契约
  // 注册一条 `composer.strip`（package.json 里 `dshGo.contributes` 声明同一个 id），
  // App 只读渲染成输入框上方那条横向胶囊。
  //
  // **不影响 DSH**：`ctx.inject(['dshGo'], …)` 的回调只有在 `dshGo` 服务存在时才执行，
  // 桌面端与 web 上这段代码压根不跑。
  ctx.inject(['dshGo'], (ctx) => {
    ctx.dshGo.strip(STRIP_ID, (scope, emit) => {
      const push = () => emit(stripData(ctx, scope, store))
      push()
      // 一次模型调用结束后宿主派发 session/event：只跟本会话，别被别的会话牵着刷新。
      const off = ctx.on('session/event', (session) => {
        if (typeof scope?.sessionId !== 'string' || session?.id === scope.sessionId) push()
      })
      return () => {
        off?.()
      }
    })
  })
}
