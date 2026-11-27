'use client'

import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { CalendarClock, Crown, Layers, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Entitlements } from './api'

/** Countdown alert for the last 30 days (30 .. 0). Shown to the owner / managers only; absent otherwise. */
export function SubscriptionBanner({ ent, onRenew }: { ent: Entitlements; onRenew: () => void }) {
  const t = useTranslations('subscriptionGate.banner')
  const locale = useLocale()
  const days = ent.days_left ?? 0
  const urgent = days <= 3
  const tone = urgent
    ? { box: 'border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10', accent: 'text-red-600' }
    : { box: 'border-amber-200 bg-[#FFF8E6] dark:border-amber-500/30 dark:bg-amber-500/10', accent: 'text-orange-500' }

  return (
    <div role="status" className={cn('flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border px-5 py-4', tone.box)}>
      <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
        <Crown className={cn('mt-1 h-6 w-6 shrink-0', tone.accent)} aria-hidden />
        <div className="min-w-0">
          <p className="text-base font-extrabold text-slate-900 dark:text-white">
            {days <= 0 ? (
              t('lastDay')
            ) : (
              <>
                {t('expiresIn')} <span className={cn('text-2xl tabular-nums', tone.accent)}>{days}</span> {t('daysUnit')}
              </>
            )}
          </p>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{t('desc')}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRenew}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0C447C] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0a3a6a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0C447C]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
          {t('renewNow')}
        </button>
        <Link
          href={`/${locale}/dashboard/settings/subscription`}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-800 no-underline transition-colors hover:bg-slate-50 dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:bg-white/10"
        >
          <Layers className="h-4 w-4 text-[#0C447C] dark:text-white" aria-hidden />
          {t('viewPlans')}
        </Link>
      </div>

      <CalendarClock className={cn('hidden h-14 w-14 shrink-0 opacity-80 lg:block', tone.accent)} strokeWidth={1.25} aria-hidden />
    </div>
  )
}
