'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { ApiError } from '@/lib/api'
import { useBranchContext } from '@/core/branch/useBranchContext'
import { PageHeader } from '@/shared/ui/page-header'
import { SectionCard } from '@/shared/ui/section-card'
import { Switch } from '@/shared/ui/switch'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/input'
import type { QueueSettings, QueueStage } from '../api/queue.api'
import {
  useCreateWorkStation,
  useDeleteWorkStation,
  useQueueSettings,
  useReplaceQueueStages,
  useUpdateQueueSettings,
  useWorkStations,
} from '../hooks/useQueueSettings'

const TEXT = {
  ar: {
    title: 'إعدادات الطابور',
    desc: 'يضبطها مالك المنشأة، وتقرؤها أجهزة الكاشير والمحطات تلقائياً.',
    general: 'الطابور',
    enabled: 'تفعيل الطابور',
    enabledHint: 'عند الإيقاف يختفي تبويب الطابور من التطبيق.',
    assign: 'طرق تعيين العامل (يمكن الجمع بينها)',
    manual: 'تعيين يدوي',
    manualHint: 'الكاشير أو المشرف يختار العامل.',
    roles: 'الأدوار المسموح لها بالتعيين',
    auto: 'تعيين تلقائي',
    autoHint: 'يذهب الطلب لعامل متاح؛ إن لم يوجد يبقى بانتظار أول عامل يتفرغ.',
    present: 'الحاضرون فقط (تسجيل حضور مفتوح)',
    least: 'الأقل طلبات أولاً',
    maxOpen: 'أقصى عدد طلبات مفتوحة للعامل الواحد',
    workScreen: 'شاشة العمل (استلام ذاتي)',
    workScreenHint: 'العامل يأتي إلى شاشة المحطة ويستلم الطلب بنفسه.',
    required: 'العامل إلزامي قبل بدء الطلب',
    requiredHint: 'عند الإيقاف يبدأ الطلب حتى بدون عامل.',
    tracking: 'متابعة العميل بالباركود',
    trackingHint: 'باركود على الإيصال يفتح صفحة تعرض مراحل الطلب وتنبّه عند الجاهزية.',
    expiry: 'ساعات بقاء الرابط بعد التسليم',
    stages: 'مراحل العمل',
    stagesHint: 'تُرتَّب من الأعلى للأسفل. "بانتظار" و"جاهز" و"مسلَّم" ثابتة حول هذه المراحل.',
    key: 'المفتاح (إنجليزي)',
    labelAr: 'الاسم بالعربية',
    labelEn: 'الاسم بالإنجليزية',
    addStage: 'إضافة مرحلة',
    saveStages: 'حفظ المراحل',
    stations: 'محطات العمل',
    stationsHint: 'كل محطة صفحة ثابتة على جهاز في مكانها، وتعرض طلبات مرحلتها فقط.',
    stationName: 'اسم المحطة',
    addStation: 'إضافة محطة',
    saved: 'تم الحفظ',
    err: 'تعذر الحفظ',
    roleNames: { cashier: 'الكاشير', supervisor: 'المشرف', manager: 'المدير', owner: 'المالك' } as Record<string, string>,
  },
  en: {
    title: 'Queue settings',
    desc: 'Set by the business owner; cashier and station devices read them automatically.',
    general: 'Queue',
    enabled: 'Enable the queue',
    enabledHint: 'When off, the Queue tab disappears from the app.',
    assign: 'Worker assignment (methods can be combined)',
    manual: 'Manual assignment',
    manualHint: 'A cashier or supervisor picks the worker.',
    roles: 'Roles allowed to assign',
    auto: 'Automatic assignment',
    autoHint: 'The order goes to a free worker; if none is free it waits for the first one who frees up.',
    present: 'Present workers only (open check-in)',
    least: 'Fewest open orders first',
    maxOpen: 'Maximum open orders per worker',
    workScreen: 'Work screen (self-claim)',
    workScreenHint: 'A worker comes to the station screen and claims the order.',
    required: 'Worker required before an order starts',
    requiredHint: 'When off, an order can start without a worker.',
    tracking: 'Customer tracking by QR',
    trackingHint: 'A QR on the receipt opens a page with the order stages and an alert when it is ready.',
    expiry: 'Hours the link stays valid after delivery',
    stages: 'Work stages',
    stagesHint: 'Ordered top to bottom. Waiting, ready and delivered stay fixed around them.',
    key: 'Key (latin)',
    labelAr: 'Arabic name',
    labelEn: 'English name',
    addStage: 'Add stage',
    saveStages: 'Save stages',
    stations: 'Work stations',
    stationsHint: 'Each station is a fixed page on a device in its area, showing only its stage.',
    stationName: 'Station name',
    addStation: 'Add station',
    saved: 'Saved',
    err: 'Could not save',
    roleNames: { cashier: 'Cashier', supervisor: 'Supervisor', manager: 'Manager', owner: 'Owner' } as Record<string, string>,
  },
} as const

const ROLE_KEYS = ['cashier', 'supervisor', 'manager', 'owner']

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-3 last:border-0 dark:border-white/10">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-xs text-slate-500">{hint}</div>}
      </div>
      {children}
    </div>
  )
}

/** Owner's queue settings: tenant switches, work stages and work stations (API: /wash-queue/settings, /stages, /stations). */
export function QueueSettingsPage() {
  const tx = TEXT[useLocale() === 'en' ? 'en' : 'ar']
  const locale = useLocale() === 'en' ? 'en' : 'ar'
  const { data: s, isLoading } = useQueueSettings()
  const branchId = useBranchContext().currentBranchId ?? undefined
  const stations = useWorkStations(branchId)
  const onError = (e: unknown) => toast.error(e instanceof ApiError ? e.message : tx.err)
  const update = useUpdateQueueSettings(onError)
  const replace = useReplaceQueueStages(onError)
  const createStation = useCreateWorkStation(onError)
  const deleteStation = useDeleteWorkStation(onError)

  const [draft, setDraft] = useState<QueueStage[] | null>(null)
  const [stationName, setStationName] = useState('')
  const [stationStage, setStationStage] = useState('')

  if (isLoading || !s) return <div className="p-6 text-sm text-slate-500">…</div>
  const stages = draft ?? s.stages
  const patch = (p: Partial<Omit<QueueSettings, 'stages'>>) => update.mutate(p, { onSuccess: () => toast.success(tx.saved) })
  const toggleRole = (r: string) =>
    patch({ manual_assign_roles: s.manual_assign_roles.includes(r) ? s.manual_assign_roles.filter((x) => x !== r) : [...s.manual_assign_roles, r] })
  const editStage = (i: number, p: Partial<QueueStage>) => setDraft(stages.map((x, k) => (k === i ? { ...x, ...p } : x)))

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 p-4 md:p-6">
      <PageHeader title={tx.title} description={tx.desc} />

      <SectionCard title={tx.general}>
        <Row label={tx.enabled} hint={tx.enabledHint}>
          <Switch checked={s.queue_enabled} onCheckedChange={(v) => patch({ queue_enabled: v })} />
        </Row>
        <Row label={tx.tracking} hint={tx.trackingHint}>
          <Switch checked={s.tracking_enabled} onCheckedChange={(v) => patch({ tracking_enabled: v })} />
        </Row>
        <Row label={tx.expiry}>
          <Input
            type="number"
            min={1}
            max={72}
            className="w-24"
            defaultValue={s.tracking_expiry_hours}
            onBlur={(e) => {
              const v = Math.min(72, Math.max(1, Number(e.target.value) || 6))
              if (v !== s.tracking_expiry_hours) patch({ tracking_expiry_hours: v })
            }}
          />
        </Row>
      </SectionCard>

      <SectionCard title={tx.assign}>
        <Row label={tx.manual} hint={tx.manualHint}>
          <Switch checked={s.manual_assign_enabled} onCheckedChange={(v) => patch({ manual_assign_enabled: v })} />
        </Row>
        {s.manual_assign_enabled && (
          <div className="flex flex-wrap items-center gap-2 py-3">
            <span className="text-xs text-slate-500">{tx.roles}</span>
            {ROLE_KEYS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => toggleRole(r)}
                className={`rounded-full border px-3 py-1 text-xs ${s.manual_assign_roles.includes(r) ? 'border-[#0C447C] bg-[#E4EFFB] text-[#0C447C]' : 'border-slate-200 text-slate-500'}`}
              >
                {tx.roleNames[r]}
              </button>
            ))}
          </div>
        )}
        <Row label={tx.auto} hint={tx.autoHint}>
          <Switch checked={s.auto_assign_enabled} onCheckedChange={(v) => patch({ auto_assign_enabled: v })} />
        </Row>
        {s.auto_assign_enabled && (
          <>
            <Row label={tx.present}>
              <Switch checked={s.auto_assign_present_only} onCheckedChange={(v) => patch({ auto_assign_present_only: v })} />
            </Row>
            <Row label={tx.least}>
              <Switch checked={s.auto_assign_least_load} onCheckedChange={(v) => patch({ auto_assign_least_load: v })} />
            </Row>
            <Row label={tx.maxOpen}>
              <Input
                type="number"
                min={1}
                max={20}
                className="w-24"
                defaultValue={s.max_open_per_worker}
                onBlur={(e) => {
                  const v = Math.min(20, Math.max(1, Number(e.target.value) || 1))
                  if (v !== s.max_open_per_worker) patch({ max_open_per_worker: v })
                }}
              />
            </Row>
          </>
        )}
        <Row label={tx.workScreen} hint={tx.workScreenHint}>
          <Switch checked={s.work_screen_enabled} onCheckedChange={(v) => patch({ work_screen_enabled: v })} />
        </Row>
        <Row label={tx.required} hint={tx.requiredHint}>
          <Switch checked={s.worker_required_before_start} onCheckedChange={(v) => patch({ worker_required_before_start: v })} />
        </Row>
      </SectionCard>

      <SectionCard title={tx.stages} description={tx.stagesHint}>
        <div className="flex flex-col gap-2">
          {stages.map((st, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
              <Input value={st.key} placeholder={tx.key} dir="ltr" onChange={(e) => editStage(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })} />
              <Input value={st.label_ar} placeholder={tx.labelAr} onChange={(e) => editStage(i, { label_ar: e.target.value })} />
              <Input value={st.label_en} placeholder={tx.labelEn} dir="ltr" onChange={(e) => editStage(i, { label_en: e.target.value })} />
              <Button type="button" variant="ghost" onClick={() => setDraft(stages.filter((_, k) => k !== i).map((x, k) => ({ ...x, sort_order: k + 1 })))} aria-label="remove">
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          ))}
          <div className="flex gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setDraft([...stages, { key: '', label_ar: '', label_en: '', sort_order: stages.length + 1, is_active: true }])}>
              <Plus className="h-4 w-4" aria-hidden /> {tx.addStage}
            </Button>
            {draft && (
              <Button
                type="button"
                onClick={() => replace.mutate(draft.map((x, k) => ({ ...x, sort_order: k + 1 })), { onSuccess: () => { setDraft(null); toast.success(tx.saved) } })}
                disabled={draft.some((x) => !x.key || !x.label_ar || !x.label_en) || replace.isPending}
              >
                {tx.saveStages}
              </Button>
            )}
          </div>
        </div>
      </SectionCard>

      <SectionCard title={tx.stations} description={tx.stationsHint}>
        <div className="flex flex-col gap-2">
          {(stations.data ?? []).map((st) => (
            <div key={st.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-white/10">
              <span className="font-medium">{st.name}</span>
              <span className="text-xs text-slate-500">
                {st.stage_keys.map((k) => s.stages.find((x) => x.key === k)?.[locale === 'ar' ? 'label_ar' : 'label_en'] ?? k).join(' · ')}
              </span>
              <Button type="button" variant="ghost" onClick={() => deleteStation.mutate(st.id)} aria-label="delete">
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2 pt-2">
            <Input className="w-48" placeholder={tx.stationName} value={stationName} onChange={(e) => setStationName(e.target.value)} />
            <select className="h-10 rounded-lg border border-slate-200 bg-transparent px-2 text-sm" value={stationStage} onChange={(e) => setStationStage(e.target.value)}>
              <option value="">—</option>
              {s.stages.map((st) => (
                <option key={st.key} value={st.key}>
                  {locale === 'ar' ? st.label_ar : st.label_en}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              disabled={!branchId || !stationName.trim() || !stationStage || createStation.isPending}
              onClick={() =>
                createStation.mutate(
                  { branch_id: branchId!, name: stationName.trim(), stage_keys: [stationStage] },
                  { onSuccess: () => { setStationName(''); toast.success(tx.saved) } },
                )
              }
            >
              <Plus className="h-4 w-4" aria-hidden /> {tx.addStation}
            </Button>
          </div>
        </div>
      </SectionCard>
    </div>
  )
}
