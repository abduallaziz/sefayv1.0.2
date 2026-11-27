'use client'

import { useState, useEffect } from 'react'
import { DashboardSidebar } from './DashboardSidebar'
import { ThemeProvider } from '@/core/theme/components/ThemeProvider'
import { useTenantAuth } from '@/core/auth/hooks/useTenantAuth'
import { useTranslations } from 'next-intl'
import { Menu } from 'lucide-react'
import { settingsApi } from '@/features/settings/api/settings.api'
import { useTenantStore } from '@/core/tenant/stores/tenant.store'
import { RealtimeProvider } from '@/core/realtime/RealtimeProvider'
import { ShiftReportHost } from '@/features/shifts/components/ShiftReportHost'
import { useAuthStore } from '@/core/auth/stores/auth.store'
import { useEntitlements } from '@/features/subscription-gate/useEntitlements'
import { SubscriptionBanner } from '@/features/subscription-gate/SubscriptionBanner'
import { SubscriptionLockModal } from '@/features/subscription-gate/SubscriptionLockModal'

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useTenantAuth()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const t = useTranslations('common')
  const th = useTranslations('header')
  const setCurrency = useTenantStore((s) => s.setCurrency)
  const [profileLoaded, setProfileLoaded] = useState(false)
  const role = useAuthStore((s) => s.user?.role)
  const { data: ent } = useEntitlements()
  const [renewOpen, setRenewOpen] = useState(false)
  // Plan ended (and enforcement is on for this tenant): every page is blocked behind the renewal popup.
  const locked = !!ent?.enforced && ent.locked
  const isOwner = role === 'owner'
  // Only inside the last 30 days (30..0); beyond that no banner and no reserved space.
  const showBanner = !!ent?.enforced && !ent.locked && ent.show_countdown && ent.days_left != null && ent.days_left <= 30 && (isOwner || role === 'manager')

  useEffect(() => {
    if (!isAuthenticated || profileLoaded) return
    settingsApi.getProfile().then((profile) => {
      if (profile.currency_code && profile.currency_symbol) {
        setCurrency(profile.currency_code, profile.currency_symbol)
      }
      setProfileLoaded(true)
    }).catch(() => setProfileLoaded(true))
  }, [isAuthenticated]) // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-posCloud-background dark:bg-posCloudDark-background">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-10 w-10 animate-pulse items-center justify-center rounded-xl bg-posCloud-primary">
            <span className="text-base font-bold text-white">S</span>
          </div>
          <p className="text-[13px] text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('loading')}</p>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) return null

  return (
    <ThemeProvider>
      <RealtimeProvider />
      <ShiftReportHost />
      <div className="flex h-screen overflow-hidden bg-[#F6F8FB] dark:bg-posCloudDark-background">
        <DashboardSidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile-only strip: the sidebar is a drawer below lg, so it needs a trigger. */}
          <div className="flex h-12 shrink-0 items-center gap-3 border-b border-posCloud-border bg-posCloud-surface px-3 dark:border-posCloudDark-border dark:bg-posCloudDark-surface lg:hidden">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label={th('openMenu')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-posCloud-border text-posCloud-text-secondary dark:border-posCloudDark-border dark:text-posCloudDark-text-secondary"
            >
              <Menu size={18} />
            </button>
            <span className="text-base font-extrabold text-[#0C447C] dark:text-white">Sefay</span>
          </div>

          <main className="sefay-scroll min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-6">
            {showBanner && ent && (
              <div className="mx-auto mb-4 max-w-[1400px]">
                <SubscriptionBanner ent={ent} onRenew={() => setRenewOpen(true)} />
              </div>
            )}
            {locked ? null : children}
          </main>
        </div>
      </div>
      {locked && ent && <SubscriptionLockModal ent={ent} canRenew={isOwner} forced />}
      {!locked && renewOpen && ent && (
        <SubscriptionLockModal ent={ent} canRenew={isOwner} forced={false} onClose={() => setRenewOpen(false)} />
      )}
    </ThemeProvider>
  )
}