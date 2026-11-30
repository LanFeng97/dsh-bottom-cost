/**
 * 余额：经宿主的 `deepseekAccount` 服务读 App 管理账户的钱包余额。
 *
 * 为什么不自己碰凭据：那是 App 登录态的 OAuth 授权，插件不读、不存、不转发。
 * 这里只调一个本来就在宿主里的服务，契约是鸭子类型的（与 `@linxin666/dsh-usage`
 * 的做法一致，它也是这么拿余额的）：
 *
 *   getState()          -> { status: 'signed-out' | 'credential-stored', links: { topUpUrl } }
 *   getBalance(client)  -> { status: 'ready', value: Wallet[], bonusWallets: Wallet[] }
 *                        | { status: 'failed' } | null
 *   Wallet              = { currency: 'CNY' | 'USD', balance: string }
 *
 * 服务不在（web 版、没装账户包）或没登录时，结果就是 `available: false`——这不是错误，
 * 而是"这台机器上没有这个数"，面板据此不显示这一项。
 *
 * @module dsh-bottom-cost/account
 */

/** 余额缓存时长：打开面板才会问，60 秒内复用上一次结果。 */
export const BALANCE_CACHE_MS = 60_000

/** 请求余额时带给账户服务的客户端标识版本（与 package.json 的 version 一致，自测会校验）。 */
export const CLIENT_VERSION = '0.6.4'

/**
 * 求和某一币种的钱包余额。
 * @param {ReadonlyArray<{currency?: string, balance?: string}>} wallets - 钱包列表。
 * @param {'CNY' | 'USD'} currency - 目标币种。
 * @returns {number | undefined} 该币种总额；一个都没有时返回 undefined（与总额为 0 区分）。
 */
function sumCurrency(wallets, currency) {
  let total = 0
  let seen = false
  for (const wallet of wallets) {
    if (wallet?.currency !== currency) continue
    const amount = Number(wallet.balance)
    if (!Number.isFinite(amount)) continue
    total += amount
    seen = true
  }
  return seen ? total : undefined
}

/**
 * 把充值钱包与赠送钱包合并成一个展示值：优先 CNY，两者相加。
 *
 * 上游把 `normal_wallets`（充值）与 `bonus_wallets`（赠送）分开返回，界面上用户想看的
 * 是"还够花多少"，所以合并；只有 USD 时才退回 USD。
 * @param {ReadonlyArray<object>} value - 充值钱包。
 * @param {ReadonlyArray<object>} bonusWallets - 赠送钱包。
 * @returns {{currency: 'CNY' | 'USD', total: string} | undefined} 展示值；没有可用钱包时 undefined。
 */
export function mergeWallets(value, bonusWallets) {
  const wallets = [
    ...(Array.isArray(value) ? value : []),
    ...(Array.isArray(bonusWallets) ? bonusWallets : []),
  ]
  const cny = sumCurrency(wallets, 'CNY')
  if (cny !== undefined) return { currency: 'CNY', total: cny.toFixed(2) }
  const usd = sumCurrency(wallets, 'USD')
  if (usd !== undefined) return { currency: 'USD', total: usd.toFixed(2) }
  return undefined
}

/**
 * 问一次余额。
 * @param {object | undefined} account - 宿主的 `deepseekAccount` 服务（可能不存在）。
 * @returns {Promise<object>} 给浏览器的载荷：`{ ok: true, available, … }`。
 */
export async function probeBalance(account) {
  if (account === undefined || account === null) {
    return { ok: true, available: false, reason: 'no-service' }
  }

  let state
  try {
    state = await account.getState()
  } catch {
    return { ok: true, available: false, reason: 'error' }
  }
  if (state?.status !== 'credential-stored') {
    return { ok: true, available: false, reason: 'signed-out' }
  }

  const offsetMinutes = new Date().getTimezoneOffset()
  const locale = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().locale || 'en'
    } catch {
      return 'en'
    }
  })()

  let outcome
  try {
    outcome = await account.getBalance({
      version: CLIENT_VERSION,
      locale,
      // 契约要的是"东经为正"的秒数，而 getTimezoneOffset() 的符号相反。
      timezoneOffsetSeconds: offsetMinutes === 0 ? 0 : -offsetMinutes * 60,
    })
  } catch {
    return { ok: true, available: false, reason: 'error' }
  }
  // null = 查询过程中登出/授权变了；字符串 failed = 平台侧查询失败。两者都不该冒泡成错误。
  if (outcome === null || outcome === undefined) {
    return { ok: true, available: false, reason: 'signed-out' }
  }
  if (outcome.status !== 'ready') {
    return { ok: true, available: false, reason: 'failed' }
  }

  const merged = mergeWallets(outcome.value, outcome.bonusWallets)
  if (merged === undefined) {
    return { ok: true, available: false, reason: 'empty' }
  }
  return {
    ok: true,
    available: true,
    currency: merged.currency,
    total: merged.total,
    // 充值页链接由宿主给出，本插件只转手，不拼地址、不记 token。
    topUpUrl: typeof state?.links?.topUpUrl === 'string' ? state.links.topUpUrl : undefined,
    at: Date.now(),
  }
}
