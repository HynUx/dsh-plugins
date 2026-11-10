/**
 * Browser half: the sidebar-foot quota gauge and its shared poller.
 *
 * The gauge reads one Host route; it owns no transport or session state, so the
 * plugin contributes a single locale namespace and one sidebar footer action.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots'
import { QuotaGauge, type QuotaGaugeInjected } from './QuotaGauge.tsx'
import { createQuotaStore } from './store.ts'
import { dictionaries, NS, type QuotaKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Sidebar quota gauge copy. */
    quota: QuotaKey
  }
}

/** Required services: the slot registry and the dictionary owner. */
export const inject = ['slots', 'locale']

/**
 * Register the dictionaries, start the shared poller, and contribute the gauge
 * to the sidebar foot above Settings.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'opencode-go-quota: dictionaries')
  const store = createQuotaStore()
  ctx.effect(() => store.start(), 'opencode-go-quota: polling')
  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'opencode-go-quota',
    order: 10,
    locale: NS,
    inject: (): QuotaGaugeInjected => ({ hooks: { quota: store.source } }),
  }, QuotaGauge))
}
