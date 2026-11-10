/** `quota` namespace dictionaries for the composer chip and its panel. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'quota'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'gauge.aria': 'OpenCode Go 额度：5 小时剩余 {rolling}%，每周剩余 {weekly}%，每月剩余 {monthly}%',
  'gauge.hint': 'OpenCode Go 套餐额度 · 点击查看重置时间',
  'window.rolling': '5 小时',
  'window.rolling.short': '5h',
  'window.weekly': '每周',
  'window.weekly.short': '周',
  'window.monthly': '每月',
  'window.monthly.short': '月',
  'panel.title': 'OpenCode Go',
  'panel.remaining': '剩余 {percent}%',
  'panel.updated': '更新于 {time}',
  'panel.stale': '刷新失败，显示 {time} 的数据',
  'panel.reset': '{time} 重置',
  'panel.refreshing': '刷新中',
  'error.notSubscribed': '当前凭证没有 OpenCode Go 订阅',
  'error.unauthorized': 'OpenCode Go 凭证无效',
  'error.authMissing': '未找到 OpenCode Go 凭证',
  'error.network': '暂时无法连接 OpenCode Go',
  'error.invalidResponse': 'OpenCode Go 返回了无法识别的内容',
} as const

/** Dictionary keys; the Chinese dictionary is the source of truth. */
export type QuotaKey = keyof typeof zh

/** English dictionary, key-identical to the Chinese source of truth. */
export const en: Record<QuotaKey, string> = {
  'gauge.aria': 'OpenCode Go quota: {rolling}% of 5 hours, {weekly}% this week, {monthly}% this month remaining',
  'gauge.hint': 'OpenCode Go quota · click for reset times',
  'window.rolling': '5 hours',
  'window.rolling.short': '5h',
  'window.weekly': 'Week',
  'window.weekly.short': 'wk',
  'window.monthly': 'Month',
  'window.monthly.short': 'mo',
  'panel.title': 'OpenCode Go',
  'panel.remaining': '{percent}% left',
  'panel.updated': 'Updated {time}',
  'panel.stale': 'Refresh failed; showing {time}',
  'panel.reset': 'Resets {time}',
  'panel.refreshing': 'Refreshing',
  'error.notSubscribed': 'This key has no OpenCode Go subscription',
  'error.unauthorized': 'OpenCode Go rejected the key',
  'error.authMissing': 'No OpenCode Go key found',
  'error.network': 'OpenCode Go is unreachable',
  'error.invalidResponse': 'OpenCode Go answered in an unexpected form',
}

/** Every shipped locale; untranslated locales fall back to English copy. */
export const dictionaries: Record<string, Record<QuotaKey, string>> = {
  zh,
  en,
  ja: en,
  es: en,
  fr: en,
  de: en,
  ru: en,
  pt: en,
}
