'use client'

import { useEffect } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from 'recharts'
import {
  TrendingUp, TrendingDown, ShoppingCart, Users, Wallet, Tag,
  BarChart3, Star, AlertCircle, UtensilsCrossed,
  Banknote, CreditCard, Landmark, Smartphone, WalletCards,
  Boxes, PackageOpen, Layers3, Receipt,
  RefreshCw, CircleHelp, CalendarRange, Building2, UserRound, UserPlus, FileBarChart,
} from 'lucide-react'
import { useAuthStore } from '@/core/auth/stores/auth.store'
import { useBranchContext } from '@/core/branch/useBranchContext'
import { useCurrencyDisplay } from '@/core/tenant/stores/tenant.store'
import { formatNumber } from '@/lib/locale'
import { formatDateTime } from '@/lib/format'
import { KpiCardSkeleton, TableSkeleton, CardListSkeleton, Skeleton } from '@/shared/components/ui/Skeleton'
import { reportsApi } from '@/features/reports/api/reports.api'
import { useBranchIsolation } from '@/features/branches/hooks/useBranchesAdmin'
import { shiftsApi } from '@/features/shifts/api/shifts.api'
import { customersApi } from '@/features/customers/api/customers.api'
import { tablesApi } from '@/features/tables/api/tables.api'
import { useItemStats } from '@/features/items/hooks/useItems'
import { fetchOrders } from '@/features/orders/api/orders.api'
import { useBusinessType } from '@/shared/hooks/useBusinessType'
import { NotificationsBell } from '@/features/dashboard/components/NotificationsBell'
import { ActivityPreviewSwitcher } from '@/features/dashboard/components/ActivityPreviewSwitcher'
import { DateRangePicker, type DateRange } from '@/shared/ui/date-range-picker'
import { cn } from '@/lib/utils'
import { MethodMark, type MethodMarkId } from '@/shared/ui/method-mark'
import Link from 'next/link'
import { useState, useRef } from 'react'

function toYMD(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function defaultRange(): DateRange {
  const today = toYMD(new Date())
  return { from: today, to: today }
}

type Period = 'today' | 'yesterday' | 'last7' | 'last30' | 'month' | 'custom'
const PERIODS: Period[] = ['today', 'yesterday', 'last7', 'last30', 'month', 'custom']
const PERIOD_KEY: Record<Period, string> = {
  today: 'periodToday', yesterday: 'periodYesterday', last7: 'period7', last30: 'period30', month: 'periodMonth', custom: 'periodCustom',
}
function rangeForPeriod(p: Exclude<Period, 'custom'>): DateRange {
  const now = new Date()
  const day = (offset: number) => {
    const d = new Date(now)
    d.setDate(d.getDate() + offset)
    return toYMD(d)
  }
  switch (p) {
    case 'today': return { from: day(0), to: day(0) }
    case 'yesterday': return { from: day(-1), to: day(-1) }
    case 'last7': return { from: day(-6), to: day(0) }
    case 'last30': return { from: day(-29), to: day(0) }
    case 'month': return { from: toYMD(new Date(now.getFullYear(), now.getMonth(), 1)), to: day(0) }
  }
}

function HeaderSep() {
  return <span aria-hidden className="mx-2 hidden h-6 w-px bg-slate-200 dark:bg-posCloudDark-border sm:block" />
}

/* Day / date / time as plain navy text (no coloured chip). Rendered after mount so SSR and client markup agree. */
function LiveClock({ locale }: { locale: 'ar' | 'en' }) {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [])
  if (!now) return null
  const loc = locale === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US'
  const day = now.toLocaleDateString(loc, { weekday: 'long' })
  const date = now.toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' })
  const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
  const cls = 'whitespace-nowrap px-1 text-sm font-semibold text-[#0C447C] dark:text-white'
  return (
    <>
      <HeaderSep />
      <span className={cls}>{day}</span>
      <HeaderSep />
      <span className={cls}>{date}</span>
      <HeaderSep />
      <span className={cn(cls, 'tabular-nums')} dir="ltr">{time}</span>
    </>
  )
}

function FilterField({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <label className="flex h-10 items-center gap-2 rounded-xl border border-posCloud-border bg-posCloud-surface px-3 text-sm dark:border-posCloudDark-border dark:bg-posCloudDark-surface">
      <Icon className="h-4 w-4 shrink-0 text-posCloud-primary" />
      <span className="text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{label}</span>
      {children}
    </label>
  )
}

/* Real day-over-day delta from an already-loaded 7-day sparkline array —
   the pos-cloud "vs yesterday" chip, computed from real data (last two
   points of the same series already fetched for the sparkline), never a
   new API call or invented figure. */
function computeDelta(series: number[] | undefined): { pct: string; positive: boolean } | null {
  if (!series || series.length < 2) return null
  const prev = series[series.length - 2]
  const curr = series[series.length - 1]
  if (!prev) return null
  const pct = ((curr - prev) / prev) * 100
  return { pct: `${Math.abs(pct).toFixed(0)}%`, positive: pct >= 0 }
}

/* ── pos-cloud's exact Card/CardHeader/CardTitle values (rounded-2xl,
   p-5, shadow-[0_1px_2px_rgba(15,23,42,0.04)]) — reproduced directly
   with posCloud/posCloudDark tokens instead of shared/ui/card.tsx's
   own (differently-tuned) radius/padding, to match pos-cloud pixel-for-
   pixel rather than approximate it. ── */
function SectionCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn(
      'rounded-2xl border border-[#DDE5EE] dark:border-posCloudDark-border bg-posCloud-surface dark:bg-posCloudDark-surface p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
      className
    )}>
      {children}
    </div>
  )
}
function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h3 className="text-[15px] font-bold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{title}</h3>
      {action}
    </div>
  )
}

/* ── pos-cloud's exact StatCard: icon chip, label, value+unit, delta
   ("↑/↓ N% vs yesterday") pinned to the bottom via mt-auto. ── */
function StatCard({
  icon: Icon, iconBg, iconColor, label, value, unit, delta, vsYesterdayLabel, loading,
}: {
  icon: React.ElementType; iconBg: string; iconColor: string
  label: string; value: string; unit?: string
  delta: { pct: string; positive: boolean } | null
  vsYesterdayLabel: string
  loading?: boolean
}) {
  // Loading = skeleton, never a fake 0 — the skeleton fills the same
  // h-full grid cell as the real card, so no layout shift on resolve.
  if (loading) {
    return (
      <div className="h-full">
        <KpiCardSkeleton />
      </div>
    )
  }
  return (
    <div className="flex h-full flex-col rounded-2xl border border-[#DDE5EE] bg-posCloud-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-posCloudDark-border dark:bg-posCloudDark-surface">
      <div className="flex items-center gap-2">
        <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', iconBg)}>
          <Icon className={cn('h-3.5 w-3.5', iconColor)} />
        </div>
        <p className="min-w-0 text-sm font-bold leading-tight text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{label}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-1.5">
        <span className="break-words text-xl font-extrabold leading-tight text-posCloud-text-primary dark:text-posCloudDark-text-primary sm:text-2xl">{value}</span>
        {unit && <span className="text-xs font-medium text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{unit}</span>}
      </div>
      {delta && (
        <div className="mt-auto flex items-center gap-1.5 pt-3 text-xs">
          <span className={cn(
            'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-semibold',
            delta.positive
              ? 'bg-posCloud-success-light text-posCloud-success dark:bg-posCloud-success/15'
              : 'bg-posCloud-danger-light text-posCloud-danger dark:bg-posCloud-danger/15'
          )}>
            {delta.positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {delta.pct}
          </span>
          <span className="text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{vsYesterdayLabel}</span>
        </div>
      )}
    </div>
  )
}

const PAYMENT_COLORS: Record<string, string> = {
  cash: '#16a34a',
  card: '#2563eb',
  split: '#7c3aed',
  wallet: '#f59e0b',
  mada: '#0ea5e9',
  visa: '#1d4ed8',
  mastercard: '#dc2626',
  stc_pay: '#7c3aed',
  apple_pay: '#0f172a',
  unknown: '#94a3b8',
}

/* Full payment-method list per explicit request. Keys that appear in the
   real `revenue.by_payment_method` response (cash/card/split/wallet today;
   mada/visa/mastercard/stc_pay/apple_pay only if a tenant's real orders were
   created via the dine-in checkout flow, which already accepts these as real
   input values — see tables.api.ts CheckoutDineInInput) show their real
   percentage. Keys with no matching real data show a muted "soon" badge
   instead of a fabricated number — visual-only for now, tracked in
   docs/rebuild/PARKING_LOT.md for full backend wiring later. */
const BRANDED_LOGO_KEYS = new Set(['mada', 'visa', 'mastercard', 'apple_pay', 'stc_pay'])

const PAYMENT_METHOD_DEFS: { key: string; icon: React.ElementType }[] = [
  { key: 'cash', icon: Banknote },
  // Generic card: where the card share of a split payment is reported (the
  // reports service decomposes splits into cash + card), so the legend adds up.
  { key: 'card', icon: CreditCard },
  { key: 'mada', icon: CreditCard },
  { key: 'visa', icon: CreditCard },
  { key: 'mastercard', icon: CreditCard },
  { key: 'apple_pay', icon: Smartphone },
  { key: 'stc_pay', icon: Smartphone },
  { key: 'bank_transfer', icon: Landmark },
  { key: 'wallet', icon: WalletCards },
]

export function DashboardOverview() {
  const user = useAuthStore((s) => s.user)
  const currency = useCurrencyDisplay()
  const router = useRouter()
  const rawLocale = useLocale()
  // next-intl's useLocale() types as `string`; lib/locale.ts's formatters are
  // typed to the project's actual two supported locales — narrow once here.
  const locale: 'ar' | 'en' = rawLocale === 'ar' ? 'ar' : 'en'
  const [range, setRange] = useState<DateRange>(defaultRange)
  const [period, setPeriod] = useState<Period>('today')
  const [helpOpen, setHelpOpen] = useState(false)
  const helpRef = useRef<HTMLDivElement>(null)
  const queryClient = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const t = useTranslations('dashboard')
  const th = useTranslations('header')
  const tSidebar = useTranslations('sidebar')
  const { config } = useBusinessType()
  const isRTL = locale === 'ar'
  const vsYesterdayLabel = t('ov.vsYesterday')
  const showTables = config.sidebar.includes('tables')
  // The trend badges compare the last two days of the sparkline (today vs yesterday): only a valid comparison
  // when the selected period is exactly today; any other period shows no badge instead of a misleading one.
  const isToday = !!range.from && range.from === range.to && range.to === toYMD(new Date())
  const trend = (series: number[] | undefined) => (isToday ? computeDelta(series) : null)
  const tOrders = useTranslations('orders')
  const PAYMENT_KEYS = ['cash', 'card', 'split', 'wallet', 'mada', 'visa', 'mastercard', 'stc_pay', 'apple_pay', 'tab', 'gift_card']

  useEffect(() => {
    if (!user) router.replace(`/${locale}/login`)
  }, [user, router, locale])

  // Every figure follows the branch picked in the header (not the whole business).
  const { currentBranchId, currentBranch, availableBranches, setCurrentBranch, isCentral } = useBranchContext()
  const currentBranchName = currentBranch?.name
  const branchId = currentBranchId ?? undefined
  const rangeQuery = { period: 'custom' as const, from: range.from, to: range.to, branch_id: branchId }
  // the cross-branch comparison is deliberately business-wide
  const allBranchesQuery = { period: 'custom' as const, from: range.from, to: range.to }
  // Fixed last-7-days window for the sales chart specifically — independent
  // of the top date-range picker, matching pos-cloud's static "last 7 days"
  // framing. Reuses the same existing getRevenue endpoint, just a second
  // real call with a fixed range instead of the picker's range.
  const sevenDaysAgo = new Date()
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6)
  const last7 = { from: toYMD(sevenDaysAgo), to: toYMD(new Date()) }

  const { data: revenue, error: revenueError, isLoading: revenueLoading } = useQuery({
    queryKey: ['dashboard', 'revenue', range.from, range.to, branchId],
    queryFn: () => reportsApi.getRevenue(rangeQuery),
    enabled: !!user && !!range.from && !!range.to, refetchInterval: 120000, staleTime: 60000,
  })

  const { data: revenue7d, error: revenue7dError, isLoading: revenue7dLoading } = useQuery({
    queryKey: ['dashboard', 'revenue-7d', last7.from, last7.to, branchId],
    queryFn: () => reportsApi.getRevenue({ period: 'custom', from: last7.from, to: last7.to, branch_id: branchId }),
    enabled: !!user, refetchInterval: 120000, staleTime: 60000,
  })

  // T10 / R4: real profit needs the cost of goods sold (net revenue - COGS - expenses).
  const { data: cogs, error: cogsError, isLoading: cogsLoading } = useQuery({
    queryKey: ['dashboard', 'cogs', rangeQuery],
    queryFn: () => reportsApi.getCogs(rangeQuery),
    enabled: !!user, staleTime: 30000,
  })

  const { data: expenses, error: expensesError, isLoading: expensesLoading } = useQuery({
    queryKey: ['dashboard', 'expenses', range.from, range.to, branchId],
    queryFn: () => reportsApi.getExpenses(rangeQuery),
    enabled: !!user && !!range.from && !!range.to, refetchInterval: 120000, staleTime: 60000,
  })

  // Reuses the existing items.api.ts endpoint (already used by the Products
  // page) — Total Products is a real count. Low Stock / Total Stock / Due
  // Invoices have no real data anywhere in the system (no stock-quantity
  // field exists — see docs/rebuild/PARKING_LOT.md B1) and are shown as
  // "Soon" rather than pos-cloud's mock numbers.
  // Tenant-wide count from GET /items/stats, not the length of the items
  // list: that list is paginated (50/page), so `.length` reported "50" for
  // any tenant with more than 50 products. Also avoids pulling a full
  // 50-item payload just to render one integer.
  const { data: itemStats } = useItemStats()

  // Reuses the existing orders.api.ts fetchOrders() (already used by the
  // Orders page) for a real "Recent Invoices" list — real customer_name,
  // total, status (completed/pending/cancelled mapped to paid/due badges).
  const { data: recentOrders, isLoading: recentOrdersLoading } = useQuery({
    queryKey: ['dashboard', 'recent-orders', branchId],
    // only the latest invoices are shown here: one page is enough
    queryFn: () => fetchOrders({ branch_id: branchId }, { maxPages: 1 }),
    enabled: !!user, staleTime: 60000,
  })

  // Reuses the existing tables.api.ts endpoint (already used by the Tables
  // page) — no new API, just consumed from this page too. Occupied count is
  // a simple aggregation of the already-fetched list, matching pos-cloud's
  // food-service-only "occupied tables" stat card exactly.
  const { data: tables, isLoading: tablesLoading } = useQuery({
    queryKey: ['dashboard', 'tables'],
    queryFn: () => tablesApi.getAll(),
    enabled: !!user && showTables, refetchInterval: 30000, staleTime: 15000,
  })

  const { data: shift, error: shiftError } = useQuery({
    queryKey: ['dashboard', 'shift'],
    queryFn: () => shiftsApi.getCurrent(),
    enabled: !!user, refetchInterval: 30000, staleTime: 15000,
  })

  const { data: customerStats, error: customerStatsError, isLoading: customerStatsLoading } = useQuery({
    queryKey: ['dashboard', 'customers', range.from, range.to],
    queryFn: () => customersApi.getStats(range.from && range.to ? { from: range.from, to: range.to } : undefined),
    enabled: !!user, refetchInterval: 120000, staleTime: 60000,
  })

  const { data: sparklines, error: sparklinesError } = useQuery({
    queryKey: ['dashboard', 'sparklines', branchId],
    queryFn: () => reportsApi.getSparklines({ branch_id: branchId }),
    enabled: !!user, staleTime: 60000,
  })

  const { data: topItems, error: topItemsError, isLoading: topItemsLoading } = useQuery({
    queryKey: ['dashboard', 'top-items', range.from, range.to, branchId],
    queryFn: () => reportsApi.getTopItems(rangeQuery),
    enabled: !!user && !!range.from && !!range.to, staleTime: 60000,
  })

  const { data: branchCmp, isLoading: branchCmpLoading } = useQuery({
    queryKey: ['dashboard', 'by-branch', range.from, range.to],
    queryFn: () => reportsApi.getByBranch(allBranchesQuery),
    enabled: !!user && !!range.from && !!range.to, staleTime: 60000,
    retry: false,
  })
  const branchRows = [...(branchCmp?.branches ?? [])].sort((a, b) => b.revenue - a.revenue)
  const unassignedRow = branchRows.find((b) => !b.branch_id && b.order_count > 0)
  const maxBranchRevenue = branchRows.reduce((m, b) => Math.max(m, b.revenue), 0)

  // Compact per-branch summary: only for a central user who is working in the MAIN branch under isolation.
  const { data: isolation } = useBranchIsolation()
  const showBranchesSummary = !!user && user.branchId == null && isolation?.enabled === true && currentBranch?.is_main === true
  const { data: branchesSummary, isLoading: branchesSummaryLoading } = useQuery({
    queryKey: ['dashboard', 'branches-summary', branchId],
    queryFn: () => reportsApi.getBranchesSummary(),
    enabled: showBranchesSummary, staleTime: 60000, retry: false,
  })

  const { data: recentActivity, error: recentActivityError, isLoading: recentActivityLoading } = useQuery({
    queryKey: ['dashboard', 'recent-activity', branchId],
    queryFn: () => reportsApi.getRecentActivity({ branch_id: branchId }),
    enabled: !!user, refetchInterval: 120000, staleTime: 60000,
  })

  // HR/Audit summary queries removed from this page — see
  // docs/rebuild/PARKING_LOT.md (A1). The reportsApi.getHrSummary()/
  // getAuditSummary() endpoints themselves are untouched; they'll be
  // called from their own future sidebar page instead.

  // Which sections failed to load, so the banner can name them instead of a
  // generic "some data" message.
  const failedSections = (
    [
      [revenueError, 'revenue'],
      [revenue7dError, 'revenue7d'],
      [expensesError, 'expenses'],
      [cogsError, 'cogs'],
      [shiftError, 'shift'],
      [customerStatsError, 'customers'],
      [sparklinesError, 'sparklines'],
      [topItemsError, 'topItems'],
      [recentActivityError, 'recentActivity'],
    ] as [unknown, string][]
  )
    .filter(([err]) => !!err)
    .map(([, key]) => t(`ov.errSections.${key}`))
  const dashboardError = failedSections.length > 0
  const failedSectionsLabel = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(failedSections)

  if (!user) return null

  const totalRevenue = revenue?.summary?.total_revenue ?? 0
  const totalOrders = revenue?.summary?.total_orders ?? 0
  const avgOrder = revenue?.summary?.avg_order_value ?? 0
  const totalExpenses = expenses?.summary?.total_approved_amount ?? 0
  // statNewCustomers must reflect customers acquired this period, not the
  // all-time total (that number is already shown correctly on /customers
  // as "Total Customers" via the same customerStats.total field).
  // Follows the selected range like the other cards; falls back to the month
  // only when no range is selected.
  const newCustomers = customerStats?.new_in_range ?? customerStats?.new_this_month ?? 0
  // Simple arithmetic on already-loaded totals — no new call, no invented data.
  // T10 / R4: profit = revenue WITHOUT VAT (after discounts and returns) - cost
  // of goods sold - expenses (before VAT). VAT is not income.
  const netRevenue = revenue?.summary?.net_revenue_after_returns ?? revenue?.summary?.net_revenue ?? totalRevenue
  const netProfit = netRevenue - (cogs?.summary?.total_cogs ?? 0) - totalExpenses
  // Net Profit depends on both revenue and expenses — it must show a
  // skeleton until BOTH have resolved, or it would render 0 - loadedExpenses
  // (or vice versa) as a real-looking negative/positive number.
  const netProfitLoading = revenueLoading || expensesLoading || cogsLoading

  const dateLocale = locale === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-US'

  // The report only returns days that have sales, so lay out all 7 days
  // ourselves and put 0 on the quiet ones (otherwise the chart skips them).
  const dailyTotals = new Map((revenue7d?.daily_breakdown ?? []).map((d) => [String(d.date).slice(0, 10), d.total]))
  const barData = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(sevenDaysAgo)
    day.setDate(sevenDaysAgo.getDate() + i)
    return {
      label: day.toLocaleDateString(dateLocale, { weekday: 'short' }),
      value: dailyTotals.get(toYMD(day)) ?? 0,
    }
  })

  const realPaymentData = revenue?.by_payment_method ?? {}
  const donutTotal = Object.values(realPaymentData).reduce((s, v) => s + (Number(v.total) || 0), 0)
  // Every method in the requested list, with real data where it exists in
  // realPaymentData (by key match) and null (shown as a "soon" badge, never
  // a fabricated number) where it doesn't yet.
  const paymentRows = PAYMENT_METHOD_DEFS.map((def) => {
    const real = realPaymentData[def.key]
    return {
      ...def,
      label: t(`payMethodLabels.${def.key}`),
      color: PAYMENT_COLORS[def.key] ?? '#94a3b8',
      value: real?.total ?? null,
      pct: real && donutTotal > 0 ? Math.round((real.total / donutTotal) * 100) : null,
    }
  })
  const donutData = paymentRows.filter((r) => r.value !== null && r.value > 0)

  const sp = sparklines ?? { sales: [0,0,0,0,0,0,0], orders: [0,0,0,0,0,0,0], customers: [0,0,0,0,0,0,0], expenses: [0,0,0,0,0,0,0] }

  const rangeLabel = range.from && range.to
    ? `${new Date(range.from).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })} – ${new Date(range.to).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' })}`
    : ''

  const rankColor = ['bg-amber-400', 'bg-slate-300', 'bg-amber-700', 'bg-slate-200 text-posCloud-text-tertiary', 'bg-slate-200 text-posCloud-text-tertiary']

  const occupiedTables = (tables ?? []).filter((tb) => tb.status === 'occupied').length
  const totalTables = (tables ?? []).length

  // Quick actions follow the same business-type + role visibility as the sidebar entries they point to.
  const qaRole = user.role ?? 'cashier'
  const INV = ['superadmin', 'owner', 'manager', 'inventory_clerk']
  const MGR = ['owner', 'manager']
  const quickActions = [
    { key: 'customers', label: t('newCustomer'), href: '/dashboard/customers', icon: UserPlus, roles: undefined as string[] | undefined },
    { key: 'items', label: tSidebar('items'), href: '/dashboard/items', icon: Boxes, roles: undefined },
    { key: 'pos', label: t('newInvoice'), href: '/dashboard/pos', icon: ShoppingCart, roles: undefined },
    { key: 'purchaseOrders', label: tSidebar('purchaseOrders'), href: '/dashboard/purchase-orders', icon: Receipt, roles: INV },
    { key: 'transfers', label: tSidebar('transfers'), href: '/dashboard/transfers', icon: Layers3, roles: INV },
    { key: 'accounting', label: tSidebar('accounting'), href: '/dashboard/accounting', icon: Wallet, roles: MGR },
    { key: 'reports', label: t('todayReport'), href: '/dashboard/reports', icon: FileBarChart, roles: MGR },
    { key: 'expenses', label: t('newExpense'), href: '/dashboard/expenses-v2/expenses', icon: Receipt, roles: MGR },
  ].filter((a) => (config.sidebar as string[]).includes(a.key) && (!a.roles || a.roles.includes(qaRole)))

  const invoiceRows = [...(recentOrders ?? [])]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)

  // "Recent Activity" excludes order/invoice entries now that they have
  // their own dedicated "Recent Invoices" card — avoids showing the same
  // event twice in two different cards.
  const nonOrderActivity = (recentActivity?.activity ?? []).filter((item) => item.type !== 'order')

  const yAxisTickFormatter = (v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}K` : String(v)
  const chartTooltipFormatter = (v: unknown) => [`${formatNumber(Number(v) || 0, { locale, decimals: 2 })} ${currency}`, t('statSales')] as [string, string]

  return (
    <div className="mx-auto max-w-[1400px]">

      {dashboardError && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-posCloud-danger/30 bg-posCloud-danger-light dark:bg-posCloud-danger/15 px-3.5 py-2.5 text-[13px] text-posCloud-danger">
          <AlertCircle size={16} />
          <span>{t('ov.loadErrorSections', { sections: failedSectionsLabel })}</span>
        </div>
      )}

      {/* ── Dashboard header strip (inside the content area, not a global header) ── */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-posCloud-border bg-posCloud-surface px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-posCloudDark-border dark:bg-posCloudDark-surface sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-posCloud-primary-light text-posCloud-primary dark:bg-posCloud-primary/15">
            <UserRound className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-extrabold text-posCloud-text-primary dark:text-posCloudDark-text-primary sm:text-2xl">
              {t('greeting', { name: user?.name ?? '...' })}
            </h1>
            <p className="mt-0.5 flex items-center gap-2 text-sm text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">
              {shift && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-posCloud-success-light px-2.5 py-0.5 text-[11px] font-semibold text-posCloud-success dark:bg-posCloud-success/15">
                  <span className="h-1.5 w-1.5 rounded-full bg-posCloud-success" />
                  {t('live')}
                </span>
              )}
              {t('ov.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center">
          <NotificationsBell variant="page" />
          <div ref={helpRef} className="relative">
            <button
              type="button"
              aria-label={th('help')}
              aria-expanded={helpOpen}
              onClick={() => setHelpOpen((v) => !v)}
              onBlur={(e) => { if (!helpRef.current?.contains(e.relatedTarget as Node)) setHelpOpen(false) }}
              className="rounded-lg p-2 text-[#0C447C] hover:bg-slate-100 dark:text-white dark:hover:bg-posCloudDark-border/40"
            >
              <CircleHelp size={18} />
            </button>
            {helpOpen && (
              <div role="tooltip" className="absolute end-0 top-full z-[1000] mt-2 w-64 rounded-xl border border-posCloud-border bg-posCloud-surface p-3 text-xs text-posCloud-text-secondary shadow-lg dark:border-posCloudDark-border dark:bg-posCloudDark-surface dark:text-posCloudDark-text-secondary">
                {th('helpTip')}
              </div>
            )}
          </div>
          <button
            type="button"
            aria-label={th('refresh')}
            title={th('refresh')}
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true)
              try { await queryClient.invalidateQueries({ queryKey: ['dashboard'] }) } finally { setRefreshing(false) }
            }}
            className="rounded-lg p-2 text-[#0C447C] hover:bg-slate-100 disabled:opacity-60 dark:text-white dark:hover:bg-posCloudDark-border/40"
          >
            <RefreshCw size={18} className={refreshing ? 'animate-spin' : undefined} />
          </button>
          <LiveClock locale={locale} />
        </div>
      </div>

      {(currentBranchName || unassignedRow) && (
        <p className="mb-3 text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">
          {currentBranchName && t('ov.scopeBranch', { branch: currentBranchName })}
          {currentBranchName && unassignedRow && ' · '}
          {unassignedRow && t('ov.scopeUnassigned', { count: unassignedRow.order_count, amount: formatNumber(unassignedRow.revenue, { locale, decimals: 2 }), currency })}
        </p>
      )}

      {/* ── Filters row ── */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <FilterField icon={CalendarRange} label={t('ov.filterPeriod')}>
          <select
            value={period}
            onChange={(e) => {
              const next = e.target.value as Period
              setPeriod(next)
              if (next !== 'custom') setRange(rangeForPeriod(next))
            }}
            className="bg-transparent font-semibold text-posCloud-text-primary outline-none dark:text-posCloudDark-text-primary"
          >
            {PERIODS.map((p) => (
              <option key={p} value={p}>{t(`ov.${PERIOD_KEY[p]}`)}</option>
            ))}
          </select>
        </FilterField>

        <div className="flex items-center gap-2">
          <span className="text-sm text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('ov.filterDate')}</span>
          <DateRangePicker value={range} onChange={(r) => { if (r.from && r.to) { setRange(r); setPeriod('custom') } }} />
        </div>

        <FilterField icon={Building2} label={t('ov.filterBranch')}>
          <select
            value={currentBranchId ?? ''}
            disabled={!isCentral || availableBranches.length === 0}
            onChange={(e) => e.target.value && setCurrentBranch(e.target.value)}
            className="max-w-[160px] truncate bg-transparent font-semibold text-posCloud-text-primary outline-none disabled:opacity-100 dark:text-posCloudDark-text-primary"
          >
            {currentBranchId == null && <option value="">{currentBranchName ?? '—'}</option>}
            {availableBranches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </FilterField>

        {/* Activity-type filter: the only activity switch in the system is the internal test-tenant preview. */}
        <ActivityPreviewSwitcher />
      </div>

      {/* ── Stat cards — matches pos-cloud's 6-card grid exactly ── */}
      <div className="grid grid-cols-2 items-stretch gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard icon={TrendingUp} iconBg="bg-posCloud-success-light dark:bg-posCloud-success/15" iconColor="text-posCloud-success"
          label={t('statSales')} value={formatNumber(totalRevenue, { locale, decimals: 2 })} unit={currency}
          delta={trend(sp.sales)} vsYesterdayLabel={vsYesterdayLabel} loading={revenueLoading} />
        <StatCard icon={Wallet} iconBg="bg-posCloud-success-light dark:bg-posCloud-success/15" iconColor="text-posCloud-success"
          label={t('netProfit')} value={formatNumber(netProfit, { locale, decimals: 2 })} unit={currency}
          delta={trend(sp.sales)} vsYesterdayLabel={vsYesterdayLabel} loading={netProfitLoading} />
        <StatCard icon={Tag} iconBg="bg-posCloud-warning-light dark:bg-posCloud-warning/15" iconColor="text-posCloud-warning"
          label={t('avgOrder')} value={formatNumber(avgOrder, { locale, decimals: 2 })} unit={currency}
          delta={null} vsYesterdayLabel={vsYesterdayLabel} loading={revenueLoading} />
        <StatCard icon={ShoppingCart} iconBg="bg-posCloud-info-light dark:bg-posCloud-info/15" iconColor="text-posCloud-info"
          label={t('statOrders')} value={formatNumber(totalOrders, { locale, decimals: 0 })}
          delta={trend(sp.orders)} vsYesterdayLabel={vsYesterdayLabel} loading={revenueLoading} />
        <StatCard icon={Users} iconBg="bg-posCloud-primary-light dark:bg-posCloud-primary/15" iconColor="text-posCloud-primary"
          label={t('statNewCustomers')} value={formatNumber(newCustomers, { locale, decimals: 0 })}
          delta={trend(sp.customers)} vsYesterdayLabel={vsYesterdayLabel} loading={customerStatsLoading} />
        <StatCard icon={Wallet} iconBg="bg-posCloud-danger-light dark:bg-posCloud-danger/15" iconColor="text-posCloud-danger"
          label={t('statExpensesTitle')} value={formatNumber(totalExpenses, { locale, decimals: 2 })} unit={currency}
          delta={trend(sp.expenses)} vsYesterdayLabel={vsYesterdayLabel} loading={expensesLoading} />
      </div>

      {/* HR/Audit KPI rows moved out — see docs/rebuild/PARKING_LOT.md (A1).
          Dashboard home is overview-only now, matching pos-cloud's card
          count exactly; those real stats move to their own sidebar page. */}

      {/* ── Occupied Tables — matches pos-cloud's food-service-only stat
          card exactly (same conditional-visibility rule as the sidebar's
          "Tables"/"Kitchen Display" entries). Real data: reuses tables.api.ts
          (already used by the Tables page), occupied count is a simple
          aggregation of the already-fetched list. ── */}
      {showTables && (
        <div className="mt-4 grid grid-cols-2 items-stretch gap-4 sm:grid-cols-3 xl:grid-cols-6">
          {tablesLoading ? (
            <div className="h-full"><KpiCardSkeleton /></div>
          ) : (
            <div className="flex h-full flex-col rounded-2xl border border-[#DDE5EE] bg-posCloud-surface p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-posCloudDark-border dark:bg-posCloudDark-surface">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-posCloud-warning-light dark:bg-posCloud-warning/15">
                  <UtensilsCrossed className="h-3.5 w-3.5 text-posCloud-warning" />
                </div>
                <p className="min-w-0 text-sm font-bold leading-tight text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{t('occupiedTables')}</p>
              </div>
              <div className="mt-3 text-2xl font-extrabold text-posCloud-text-primary dark:text-posCloudDark-text-primary" dir="ltr">
                {formatNumber(occupiedTables, { locale, decimals: 0 })} / {formatNumber(totalTables, { locale, decimals: 0 })}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
                  <div className="h-2 rounded-full bg-[#14B8A6]" style={{ width: `${totalTables > 0 ? Math.round((occupiedTables / totalTables) * 100) : 0}%` }} />
                </div>
                <span className="text-xs font-bold text-[#14B8A6]" dir="ltr">{totalTables > 0 ? Math.round((occupiedTables / totalTables) * 100) : 0}%</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Charts row — matches pos-cloud's SalesLineChart (2-col) +
          PaymentDonutChart + a third card layout exactly. Third slot uses
          Sefay's real Quick Actions (existing capability, no pos-cloud
          equivalent for inventory OverviewCard since Sefay has no
          bulk-stock aggregate loaded here — kept honest, not invented). ── */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-4">

        <SectionCard className="lg:col-span-2">
          <SectionHeader
            title={t('salesOver7Days')}
            action={<span className="rounded-lg border border-posCloud-border dark:border-posCloudDark-border px-3 py-1.5 text-xs font-medium text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{t('ov.last7Days')}</span>}
          />
          <div className="h-[200px]">
            {revenue7dLoading && <Skeleton className="h-full w-full" />}
            {!revenue7dLoading && (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={barData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#14B8A6" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#14B8A6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#eef2f7" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} reversed={isRTL} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false}
                    tickFormatter={yAxisTickFormatter} orientation={isRTL ? 'right' : 'left'} />
                  <Tooltip
                    contentStyle={{ borderRadius: 12, border: '1px solid #99f6e4', background: '#fff', color: '#0f172a', fontSize: 12 }}
                    formatter={chartTooltipFormatter}
                  />
                  <Area type="monotone" dataKey="value" stroke="#14B8A6" strokeWidth={2.5} fill="url(#salesFill)"
                    dot={{ r: 4, fill: '#14B8A6', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6, fill: '#14B8A6', stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </SectionCard>

        <SectionCard>
          <SectionHeader title={t('ov.salesByPaymentMethod')} />
          <div className="relative h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={donutData.length ? donutData : [{ key: 'none', value: 1, color: '#f1f5f9' }]}
                  dataKey="value" nameKey="key" innerRadius={62} outerRadius={90} paddingAngle={2} stroke="none">
                  {(donutData.length ? donutData : [{ key: 'none', color: '#f1f5f9' }]).map((entry, i) => (
                    <Cell key={i} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-extrabold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{formatNumber(donutTotal, { locale, decimals: 2 })}</span>
              <span className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary mt-1">{t('ov.totalSales')} {currency}</span>
            </div>
          </div>
          {/* Full 8-method list, 2 columns, per explicit user request —
              extends pos-cloud's simpler 4-category legend with Sefay's
              actual accepted payment methods. Real % where data exists in
              revenue.by_payment_method; muted "Soon" badge where it
              doesn't yet — never a fabricated number. Tabby/Tamara will be
              added to this same list later (see docs/rebuild/PARKING_LOT.md
              B6) once real backend support exists. */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {paymentRows.map((row) => (
              <div key={row.key} className="flex items-center gap-2 rounded-lg border border-posCloud-border dark:border-posCloudDark-border p-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md" style={{ background: `${row.color}1a` }}>
                  {BRANDED_LOGO_KEYS.has(row.key) ? (
                    <MethodMark id={row.key as MethodMarkId} className="h-4 w-6" />
                  ) : (
                    <row.icon className="h-3.5 w-3.5" style={{ color: row.color }} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-medium text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{row.label}</p>
                  {row.pct !== null ? (
                    <p className="text-xs font-bold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{row.pct}%</p>
                  ) : (
                    <p className="text-[10px] text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('ov.soon')}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* ── Overview — matches pos-cloud's OverviewCard exactly (icon
            square + label + value rows). Total Products is real (reused
            items.api.ts count); the other 3 rows have no real data
            anywhere in the system — see docs/rebuild/PARKING_LOT.md (B1) —
            shown as "Soon" rather than pos-cloud's mock numbers (1,245 /
            23 / 8,752 / 5). ── */}
        <SectionCard>
          <SectionHeader title={t('overview.title')} />
          <div className="space-y-4">
            {[
              { icon: Boxes, color: 'text-posCloud-primary bg-posCloud-primary-light dark:bg-posCloud-primary/15', label: t('overview.totalProducts'), value: itemStats ? formatNumber(itemStats.total, { locale, decimals: 0 }) : '—' },
              { icon: PackageOpen, color: 'text-posCloud-warning bg-posCloud-warning-light dark:bg-posCloud-warning/15', label: t('overview.lowStock'), value: null },
              { icon: Layers3, color: 'text-posCloud-info bg-posCloud-info-light dark:bg-posCloud-info/15', label: t('overview.totalStock'), value: null },
              { icon: Receipt, color: 'text-posCloud-danger bg-posCloud-danger-light dark:bg-posCloud-danger/15', label: t('overview.dueInvoices'), value: null },
            ].map((row, i) => (
              <div key={i} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn('flex h-9 w-9 items-center justify-center rounded-lg', row.color)}>
                    <row.icon className="h-4 w-4" />
                  </div>
                  <span className="text-[13px] text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{row.label}</span>
                </div>
                {row.value !== null ? (
                  <span className="text-sm font-bold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{row.value}</span>
                ) : (
                  <span className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('ov.soon')}</span>
                )}
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      {/* ── Second row — matches pos-cloud's exact Recent Invoices +
          Sales by Branch + Best Selling layout. Recent Invoices reuses
          orders.api.ts's fetchOrders() (already used by the Orders page) —
          real customer_name/total/status. Sales by Branch has no real data
          anywhere (no branch backend exists — PARKING_LOT.md B2) and shows
          "Soon" instead of fabricated branch names/figures. Best Selling
          uses the same real topItems data as before. ── */}
      <div className="mt-5 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3">

        <SectionCard>
          <SectionHeader
            title={t('ov.recentInvoicesTitle')}
            action={<Link href={`/${locale}/dashboard/orders`} className="text-xs font-semibold text-posCloud-primary">{t('ov.viewAll')}</Link>}
          />
          <div className="overflow-x-auto">
            {recentOrdersLoading ? (
              <TableSkeleton rows={5} cols={4} />
            ) : invoiceRows.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('noDataLabel')}</p>
            ) : (
              <table className="w-full text-start text-[13px]">
                <thead>
                  <tr className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">
                    <th className="pb-3 font-medium">{t('ov.invoice')}</th>
                    <th className="pb-3 font-medium">{t('ov.customer')}</th>
                    <th className="pb-3 font-medium">{t('ov.amount')}</th>
                    <th className="pb-3 font-medium">{t('ov.paymentCol')}</th>
                    <th className="pb-3 font-medium">{t('ov.statusCol')}</th>
                    <th className="pb-3 font-medium">{t('ov.dateTime')}</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceRows.map((o) => (
                    <tr key={o.id} className="border-t border-posCloud-border dark:border-posCloudDark-border">
                      <td className="py-3 font-semibold text-posCloud-primary"><Link href={`/${locale}/dashboard/orders`}>{o.invoice_no ?? `#${o.id.slice(-6).toUpperCase()}`}</Link></td>
                      <td className="py-3 text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{o.customer_name || '—'}</td>
                      <td className="py-3 font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{formatNumber(o.total, { locale, decimals: 2 })} {currency}</td>
                      <td className="py-3 text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{o.payment_method ? (PAYMENT_KEYS.includes(o.payment_method) ? tOrders(`payment_method.${o.payment_method}`) : o.payment_method) : '—'}</td>
                      <td className="py-3">
                        <span className={cn(
                          'px-2 py-0.5 rounded-full text-xs font-medium',
                          o.status === 'completed' ? 'bg-posCloud-success-light dark:bg-posCloud-success/15 text-posCloud-success'
                            : o.status === 'pending' ? 'bg-posCloud-warning-light dark:bg-posCloud-warning/15 text-posCloud-warning'
                            : 'bg-posCloud-danger-light dark:bg-posCloud-danger/15 text-posCloud-danger'
                        )}>
                          {o.status === 'completed' ? t('ov.paid') : o.status === 'pending' ? t('ov.due') : t('ov.cancelled')}
                        </span>
                      </td>
                      <td className="whitespace-nowrap py-3 text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary" dir="ltr">{formatDateTime(o.created_at, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </SectionCard>

        <SectionCard>
          <SectionHeader
            title={t('ov.salesByBranch')}
            action={<span className="rounded-lg border border-posCloud-border dark:border-posCloudDark-border px-3 py-1.5 text-xs font-medium text-posCloud-text-secondary dark:text-posCloudDark-text-secondary"><span dir="ltr">{range.from === range.to ? range.from : `${range.from} - ${range.to}`}</span></span>}
          />
          {branchCmpLoading ? (
            <CardListSkeleton rows={4} />
          ) : branchRows.length === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center gap-2 text-center">
              <BarChart3 className="h-8 w-8 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary" />
              <p className="text-sm text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('noDataLabel')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {branchRows.map((b, i) => {
                const pct = maxBranchRevenue > 0 ? Math.max(3, Math.round((b.revenue / maxBranchRevenue) * 100)) : 0
                return (
                  <div key={b.branch_id ?? `unassigned-${i}`}>
                    <div className="mb-1.5 flex items-center justify-between text-sm">
                      <span className="truncate font-medium text-posCloud-text-primary dark:text-posCloudDark-text-primary">{b.branch_name ?? '—'}</span>
                      <span className="shrink-0 font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{formatNumber(b.revenue, { locale, decimals: 2 })} {currency}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-white/5">
                      <div className="h-2 rounded-full bg-posCloud-primary" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard>
          <SectionHeader
            title={t('topSelling')}
            action={<span className="rounded-lg border border-posCloud-border dark:border-posCloudDark-border px-3 py-1.5 text-xs font-medium text-posCloud-text-secondary dark:text-posCloudDark-text-secondary">{rangeLabel}</span>}
          />
          <div className="space-y-3">
            {topItemsLoading ? (
              <CardListSkeleton rows={5} />
            ) : (topItems?.items ?? []).length === 0 ? (
              <p className="py-4 text-center text-[13px] text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('noDataLabel')}</p>
            ) : null}
            {!topItemsLoading && (topItems?.items ?? []).slice(0, 5).map((item, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-posCloud-text-secondary dark:bg-white/5 dark:text-posCloudDark-text-secondary">
                  <Star className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{item.name}</p>
                  <div className="h-1.5 rounded-full bg-posCloud-background dark:bg-posCloudDark-background mt-1.5 overflow-hidden">
                    <div className="h-1.5 rounded-full bg-posCloud-primary" style={{ width: `${item.pct}%` }} />
                  </div>
                </div>
                <span className="text-[13px] font-bold text-posCloud-text-primary dark:text-posCloudDark-text-primary shrink-0">
                  {formatNumber(item.total, { locale, decimals: 2 })} {currency}
                </span>
                <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white', rankColor[i] ?? rankColor[4])}>
                  {i + 1}
                </span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      {showBranchesSummary && (
        <div className="mt-5">
        <SectionCard>
          <SectionHeader title={t('ov.branchesSummaryTitle')} />
          {branchesSummaryLoading ? (
            <TableSkeleton rows={3} cols={6} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-[13px]">
                <thead>
                  <tr className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">
                    <th className="pb-3 text-start font-medium">{t('ov.bsBranch')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsSalesToday')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsInvoicesToday')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsSalesMonth')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsExpensesMonth')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsNet')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsEmployees')}</th>
                    <th className="pb-3 text-start font-medium">{t('ov.bsShift')}</th>
                    <th className="pb-3" />
                  </tr>
                </thead>
                <tbody>
                  {(branchesSummary?.branches ?? []).map((b) => (
                    <tr key={b.branch_id} className="border-t border-posCloud-border dark:border-posCloudDark-border">
                      <td className="py-3 font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">
                        {b.branch_name}
                        {b.is_main && <span className="ms-2 rounded-full bg-posCloud-primary/10 px-2 py-0.5 text-[10px] font-medium text-posCloud-primary">{t('ov.bsMain')}</span>}
                      </td>
                      <td className="py-3">{formatNumber(b.sales_today, { locale, decimals: 2 })} {currency}</td>
                      <td className="py-3">{formatNumber(b.invoices_today, { locale })}</td>
                      <td className="py-3">{formatNumber(b.sales_month, { locale, decimals: 2 })} {currency}</td>
                      <td className="py-3">{formatNumber(b.expenses_month, { locale, decimals: 2 })} {currency}</td>
                      <td className={cn('py-3 font-semibold', b.net_month < 0 ? 'text-posCloud-danger' : 'text-posCloud-success')}>{formatNumber(b.net_month, { locale, decimals: 2 })} {currency}</td>
                      <td className="py-3">{formatNumber(b.employee_count, { locale })}</td>
                      <td className="py-3">
                        <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', b.has_open_shift ? 'bg-posCloud-success-light text-posCloud-success dark:bg-posCloud-success/15' : 'bg-slate-100 text-posCloud-text-tertiary dark:bg-white/5')}>
                          {b.has_open_shift ? t('ov.bsShiftOpen') : t('ov.bsShiftClosed')}
                        </span>
                      </td>
                      <td className="py-3 text-end">
                        {b.branch_id !== currentBranchId && (
                          <button type="button" onClick={() => setCurrentBranch(b.branch_id)} className="text-xs font-semibold text-posCloud-primary">{t('ov.bsOpenBranch')}</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
        </div>
      )}

      {/* ── Third row — Branches Overview (pos-cloud reference) + Sefay-only
          extras (Recent Activity, Quick Actions). Branches Overview has no
          real data anywhere (no branch backend, no branches-list endpoint —
          confirmed via direct search, PARKING_LOT.md B2) and shows a "Soon"
          placeholder instead of fabricated branch names/status/sales. ── */}
      <div className="mt-5 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3">

        <SectionCard>
          <SectionHeader
            title={t('ov.branchesOverview')}
            action={<span className="text-xs font-semibold text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('ov.viewAll')}</span>}
          />
          {branchCmpLoading ? (
            <CardListSkeleton rows={3} />
          ) : branchRows.length === 0 ? (
            <div className="flex h-[180px] flex-col items-center justify-center gap-2 text-center">
              <Landmark className="h-8 w-8 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary" />
              <p className="text-sm text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('noDataLabel')}</p>
            </div>
          ) : (
            <div>
              {branchRows.map((b, i, arr) => {
                const isCurrent = !!b.branch_id && b.branch_id === currentBranchId
                const canSwitch = !!b.branch_id && availableBranches.some((x) => x.id === b.branch_id)
                return (
                  <button
                    key={b.branch_id ?? `unassigned-${i}`}
                    type="button"
                    disabled={!canSwitch}
                    onClick={() => b.branch_id && setCurrentBranch(b.branch_id)}
                    className={cn('flex w-full items-center gap-3 py-3 text-start', i < arr.length - 1 && 'border-b border-posCloud-border dark:border-posCloudDark-border')}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-posCloud-text-secondary dark:bg-white/5 dark:text-posCloudDark-text-secondary">
                      <Landmark className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-posCloud-text-primary dark:text-posCloudDark-text-primary">{b.branch_name ?? '—'}</p>
                      <p className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('ov.branchOrders', { count: b.order_count })}</p>
                    </div>
                    {isCurrent && (
                      <span className="rounded-full bg-posCloud-primary/10 px-2 py-0.5 text-[10px] font-medium text-posCloud-primary">{t('ov.currentBranch')}</span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard>
          <SectionHeader title={t('recentActivity')} />
          <div>
            {recentActivityLoading ? (
              <CardListSkeleton rows={5} />
            ) : nonOrderActivity.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{t('noActivity')}</p>
            ) : null}
            {!recentActivityLoading && nonOrderActivity.slice(0, 5).map((item, i, arr) => (
              <div key={i} className={cn('flex items-start gap-3 py-3', i < arr.length - 1 && 'border-b border-posCloud-border dark:border-posCloudDark-border')}>
                <div className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                  item.type === 'refund' ? 'bg-posCloud-warning-light dark:bg-posCloud-warning/15 text-posCloud-warning'
                    : 'bg-posCloud-danger-light dark:bg-posCloud-danger/15 text-posCloud-danger'
                )}>
                  <BarChart3 className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary truncate">{item.title}</p>
                  <p className="mt-0.5 text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">{PAYMENT_KEYS.includes(item.sub) ? tOrders(`payment_method.${item.sub}`) : item.sub}</p>
                </div>
                <div className="text-end shrink-0">
                  <p className={cn('text-sm font-bold', item.amount !== null && item.amount < 0 ? 'text-posCloud-danger' : 'text-posCloud-text-primary dark:text-posCloudDark-text-primary')}>
                    {item.amount !== null ? `${formatNumber(item.amount, { locale, decimals: 2 })} ${currency}` : t('alertLabel')}
                  </p>
                  <p className="mt-0.5 text-[10px] text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary">
                    {new Date(item.time).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard>
          <SectionHeader title={t('quickActions')} />
          <div className="grid grid-cols-2 gap-2.5">
            {quickActions.map((a) => (
              <Link key={a.href} href={`/${locale}${a.href}`}
                className="flex h-[84px] flex-col items-center justify-center gap-2 rounded-xl bg-slate-100/80 p-3 text-center transition-colors hover:bg-slate-200/70 dark:bg-white/5 dark:hover:bg-white/10">
                <a.icon className="h-5 w-5 text-posCloud-primary" strokeWidth={1.75} />
                <span className="text-[12px] font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">{a.label}</span>
              </Link>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  )
}
