'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import { Bell, BellRing, CarFront, Check, Clock, Droplet, Loader2, Receipt, ShieldX, Sparkles, X } from 'lucide-react'

type StageKey = string
type StageState = 'done' | 'current' | 'upcoming'

interface TrackData {
  tenant_name: string
  order_number: string
  plate: string
  current_stage_key: StageKey
  stages: { key: StageKey; label: { ar: string; en: string }; state: StageState; at?: string | null }[]
  is_ready: boolean
  cancelled?: boolean
  push_public_key?: string | null
}

type State = { kind: 'loading' } | { kind: 'notfound' } | { kind: 'ok'; data: TrackData }

const TEXT = {
  ar: {
    brand: 'متابعة الطلب',
    order: 'طلب',
    notify: 'نبّهني عند جاهزية سيارتي',
    notifyOn: 'سنُنبّهك عند جاهزية سيارتك',
    auto: 'تتحدث الصفحة تلقائياً',
    gotIt: 'إيقاف التنبيه',
    readyBanner: 'سيارتك جاهزة للاستلام',
    notFound: 'الرابط غير صالح أو انتهت صلاحيته',
    loading: 'جارٍ التحميل',
    demo: 'عرض تجريبي',
    now: 'الآن',
    cancelled: 'تم إلغاء هذا الطلب',
    inProgress: 'جاري',
    step: 'المرحلة',
    of: 'من',
    titles: { waiting: 'طلبك في الانتظار', wash: 'سيارتك قيد الغسيل', dry: 'سيارتك قيد التنشيف', ready: 'سيارتك جاهزة' },
    heads: { waiting: 'بانتظار دورك', wash: 'جاري غسيل سيارتك', dry: 'جاري تنشيف وتلميع سيارتك', ready: 'سيارتك جاهزة للاستلام' },
    subs: {
      waiting: 'ننتظر عاملاً متاحاً',
      wash: 'المرحلة 1 من 2: غسيل وصابون',
      dry: 'المرحلة 2 من 2: أوشكنا على الانتهاء',
      ready: 'تفضّل إلى منطقة التسليم واذكر رقم طلبك',
    },
    notifTitle: 'سيارتك جاهزة',
    notifBody: 'تفضّل لاستلامها',
  },
  en: {
    brand: 'Order tracking',
    order: 'Order',
    notify: 'Notify me when my car is ready',
    notifyOn: 'We will alert you when your car is ready',
    auto: 'This page updates by itself',
    gotIt: 'Stop alert',
    readyBanner: 'Your car is ready for pickup',
    notFound: 'This link is not valid or has expired',
    loading: 'Loading',
    demo: 'Demo',
    now: 'Now',
    cancelled: 'This order was cancelled',
    inProgress: 'In progress',
    step: 'Step',
    of: 'of',
    titles: { waiting: 'Your order is waiting', wash: 'Your car is being washed', dry: 'Your car is being dried', ready: 'Your car is ready' },
    heads: { waiting: 'Waiting for your turn', wash: 'Washing your car', dry: 'Drying and polishing your car', ready: 'Your car is ready for pickup' },
    subs: {
      waiting: 'Waiting for a free worker',
      wash: 'Step 1 of 2: wash and soap',
      dry: 'Step 2 of 2: almost done',
      ready: 'Please go to the pickup area and give your order number',
    },
    notifTitle: 'Your car is ready',
    notifBody: 'Come and pick it up',
  },
} as const

const PALETTE: Record<string, { bg: string; fg: string }> = {
  waiting: { bg: '#FDF1DC', fg: '#6B4204' },
  wash: { bg: '#E4EFFB', fg: '#0C447C' },
  dry: { bg: '#DDF3EE', fg: '#0B5249' },
  ready: { bg: '#E3F4DD', fg: '#1F5A12' },
}

const STAGE_ICON: Record<string, typeof Clock> = { waiting: Clock, wash: Droplet, dry: Sparkles, ready: CarFront }
const ORDER: StageKey[] = ['waiting', 'wash', 'dry', 'ready']
const FALLBACK_PALETTE = { bg: '#E4EFFB', fg: '#0C447C' }
const ALERT_MS = 5000

/** API timestamps are ISO strings; the demo already passes HH:mm. */
function fmtAt(at: string | null | undefined) {
  if (!at) return ''
  const d = new Date(at)
  return at.includes('T') && !Number.isNaN(d.getTime()) ? hhmm(d) : at
}

function hhmm(d: Date) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Demo order that moves through the stages by itself, so the page can be tried without any real order. */
function demoData(index: number, stamps: string[]): TrackData {
  const names: Record<string, { ar: string; en: string }> = {
    waiting: { ar: 'تم استلام طلبك', en: 'Order received' },
    wash: { ar: 'غسيل وصابون', en: 'Wash and soap' },
    dry: { ar: 'تنشيف وتلميع', en: 'Dry and polish' },
    ready: { ar: 'جاهزة للاستلام', en: 'Ready for pickup' },
  }
  return {
    tenant_name: 'مغسلة الرياض',
    order_number: '003',
    plate: 'أ ب * 34',
    current_stage_key: ORDER[index],
    is_ready: index === 3,
    stages: ORDER.map((key, i) => ({
      key,
      label: names[key],
      state: i < index || (i === index && index === 3) ? 'done' : i === index ? 'current' : 'upcoming',
      at: i <= index ? stamps[i] : null,
    })),
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Long vibration pattern: about `ms` milliseconds of 600 ms buzzes with short gaps. */
function vibrationPattern(ms: number) {
  const pattern: number[] = []
  for (let t = 0; t < ms; t += 800) pattern.push(600, 200)
  return pattern
}

/**
 * Public order-tracking page reached from the QR code on the receipt. No login and no app: it shows the stages and,
 * when the order is ready, a loud alert (vibration + repeated beeps for about 5 seconds, and a notification when the
 * browser allows it). Token "demo" runs a simulated order; any other token is read from the public tracking API.
 */
export function PublicTrackingView({ token }: { token: string }) {
  const locale = useLocale() === 'en' ? 'en' : 'ar'
  const tx = TEXT[locale]
  const isDemo = token === 'demo'
  const every = Math.max(2, Number(useSearchParams().get('every')) || 8)

  const [state, setState] = useState<State>(() => (token === 'demo' ? { kind: 'ok', data: demoData(1, ['', '', '', '']) } : { kind: 'loading' }))
  const [armed, setArmed] = useState(false)
  const [alerting, setAlerting] = useState(false)
  const audioRef = useRef<AudioContext | null>(null)
  const beepTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null)
  const wasReady = useRef(false)
  const armedRef = useRef(false)

  const stopAlert = useCallback(() => {
    if (beepTimer.current) clearInterval(beepTimer.current)
    if (stopTimer.current) clearTimeout(stopTimer.current)
    beepTimer.current = null
    stopTimer.current = null
    try {
      navigator.vibrate?.(0)
    } catch {}
    setAlerting(false)
  }, [])

  const beep = useCallback(() => {
    const ctx = audioRef.current
    if (!ctx) return
    const t = ctx.currentTime
    ;[880, 1175, 1568].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = freq
      osc.connect(gain)
      gain.connect(ctx.destination)
      gain.gain.setValueAtTime(0.0001, t + i * 0.18)
      gain.gain.exponentialRampToValueAtTime(0.5, t + i * 0.18 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16)
      osc.start(t + i * 0.18)
      osc.stop(t + i * 0.18 + 0.18)
    })
  }, [])

  const startAlert = useCallback(async () => {
    setAlerting(true)
    try {
      navigator.vibrate?.(vibrationPattern(ALERT_MS))
    } catch {}
    beep()
    beepTimer.current = setInterval(beep, 800)
    stopTimer.current = setTimeout(stopAlert, ALERT_MS)
    try {
      if ('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready
        await reg.showNotification(tx.notifTitle, {
          body: tx.notifBody,
          tag: 'order-ready',
          requireInteraction: true,
          vibrate: vibrationPattern(ALERT_MS),
        } as NotificationOptions)
      }
    } catch {}
  }, [beep, stopAlert, tx.notifBody, tx.notifTitle])

  // Data: simulated for "demo", otherwise the public tracking API (polled every few seconds).
  useEffect(() => {
    let cancelled = false
    if (isDemo) {
      const stamps = ['', '', '', '']
      stamps[0] = hhmm(new Date())
      let index = 1
      stamps[1] = hhmm(new Date())
      const first = setTimeout(() => setState({ kind: 'ok', data: demoData(index, stamps) }), 0)
      const timer = setInterval(() => {
        if (index >= 3) return clearInterval(timer)
        index += 1
        stamps[index] = hhmm(new Date())
        setState({ kind: 'ok', data: demoData(index, stamps) })
      }, every * 1000)
      return () => {
        clearTimeout(first)
        clearInterval(timer)
      }
    }
    const load = () =>
      fetch(`/api/v1/public/track/${encodeURIComponent(token)}`, { cache: 'no-store' })
        .then(async (res) => {
          if (cancelled) return
          if (!res.ok) return setState({ kind: 'notfound' })
          setState({ kind: 'ok', data: (await res.json()) as TrackData })
        })
        .catch(() => !cancelled && setState((s) => (s.kind === 'ok' ? s : { kind: 'notfound' })))
    load()
    const timer = setInterval(load, 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [token, isDemo, every])

  // The moment the order becomes ready, alert (only if the customer tapped "notify me").
  const ready = state.kind === 'ok' && state.data.is_ready
  useEffect(() => {
    if (ready && !wasReady.current && armedRef.current) void startAlert()
    wasReady.current = ready
  }, [ready, startAlert])

  useEffect(() => () => stopAlert(), [stopAlert])

  const arm = async () => {
    if (armed) return
    armedRef.current = true
    setArmed(true)
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      audioRef.current = audioRef.current ?? new Ctx()
      await audioRef.current.resume()
    } catch {}
    try {
      if ('serviceWorker' in navigator) await navigator.serviceWorker.register('/track-sw.js')
      if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission()
      // Real order: subscribe this browser to Web Push so the server can alert it even in the background.
      const key = state.kind === 'ok' ? state.data.push_public_key : null
      if (!isDemo && key && 'PushManager' in window && Notification.permission === 'granted') {
        const reg = await navigator.serviceWorker.ready
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) })
        const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
        await fetch(`/api/v1/public/track/${encodeURIComponent(token)}/push-subscription`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth }),
        })
      }
    } catch {}
    try {
      const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
      wakeRef.current = (await nav.wakeLock?.request('screen')) ?? null
    } catch {}
  }

  useEffect(() => () => void wakeRef.current?.release().catch(() => {}), [])

  if (state.kind === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5F7FA] text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        <span className="sr-only">{tx.loading}</span>
      </main>
    )
  }
  if (state.kind === 'notfound') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F5F7FA] px-6 text-center text-slate-600">
        <ShieldX className="h-10 w-10 text-slate-400" aria-hidden />
        <p className="text-base">{tx.notFound}</p>
      </main>
    )
  }

  const d = state.data
  const key = d.current_stage_key
  const pal = PALETTE[key] ?? FALLBACK_PALETTE
  const Icon = STAGE_ICON[key] ?? Droplet
  const stageLabel = d.stages.find((x) => x.key === key)?.label[locale] ?? ''
  const known = key in tx.titles
  const title = d.cancelled ? tx.cancelled : known ? tx.titles[key as keyof typeof tx.titles] : `${tx.inProgress}: ${stageLabel}`
  const head = d.cancelled ? tx.cancelled : known ? tx.heads[key as keyof typeof tx.heads] : `${tx.inProgress}: ${stageLabel}`
  const work = d.stages.filter((x) => x.key !== 'waiting' && x.key !== 'ready')
  const workIndex = work.findIndex((x) => x.key === key)
  const sub = d.cancelled
    ? ''
    : workIndex >= 0
      ? `${tx.step} ${workIndex + 1} ${tx.of} ${work.length}: ${stageLabel}`
      : key in tx.subs
        ? tx.subs[key as keyof typeof tx.subs]
        : ''

  return (
    <main className="min-h-screen bg-[#F5F7FA] pb-10 text-[#13263F]">
      <header className="bg-[#0C447C] px-4 py-4 text-white">
        <div className="mx-auto max-w-md">
          <div className="flex items-center gap-2 text-sm opacity-90">
            <Droplet className="h-4 w-4" aria-hidden />
            <span>{d.tenant_name}</span>
            {isDemo && <span className="rounded-full bg-white/20 px-2 text-xs">{tx.demo}</span>}
          </div>
          <h1 className="mb-3 mt-2 text-balance text-[22px] font-bold leading-snug">{title}</h1>
          <div className="flex flex-wrap gap-2 text-sm tabular-nums">
            <span className="rounded-full bg-white/20 px-3 py-0.5" dir="ltr">
              {tx.order} #{d.order_number}
            </span>
            <span className="rounded-full bg-white/20 px-3 py-0.5">{d.plate}</span>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-md flex-col gap-3.5 px-4 pt-3.5">
        {alerting && (
          <div role="alert" className="sticky top-2 z-10 flex items-center gap-3 rounded-2xl bg-[#15803D] px-4 py-3.5 text-base font-bold text-white shadow-lg">
            <BellRing className="h-6 w-6 shrink-0" aria-hidden />
            <span>{tx.readyBanner}</span>
            <button type="button" onClick={stopAlert} className="ms-auto inline-flex items-center gap-1 rounded-xl bg-white/25 px-3 py-1.5 text-sm">
              <X className="h-4 w-4" aria-hidden />
              {tx.gotIt}
            </button>
          </div>
        )}

        <section className="flex items-center gap-3.5 rounded-2xl p-4" style={{ background: pal.bg, color: pal.fg }} aria-live="polite">
          <Icon className="h-11 w-11 shrink-0" aria-hidden />
          <div>
            <b className="block text-lg leading-snug">{head}</b>
            <span className="text-sm opacity-90">{sub}</span>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white px-4">
          {d.stages.map((s, i) => {
            const StepIcon = i === 0 ? Receipt : (STAGE_ICON[s.key] ?? Droplet)
            const done = s.state === 'done'
            const current = s.state === 'current'
            return (
              <div key={s.key} className={`flex items-center gap-3.5 py-3 ${i > 0 ? 'border-t border-slate-100' : ''}`}>
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-[1.5px] ${
                    done ? 'border-[#0F766E] bg-[#0F766E] text-white' : current ? 'border-[#0C447C] bg-[#0C447C] text-white' : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  {done ? <Check className="h-5 w-5" aria-hidden /> : <StepIcon className="h-5 w-5" aria-hidden />}
                </span>
                <div>
                  <div className={`text-[15px] ${s.state === 'upcoming' ? 'text-slate-400' : 'font-bold'}`}>{s.label[locale]}</div>
                  <div className="text-xs tabular-nums text-slate-500">{done ? fmtAt(s.at) : current ? tx.now : ''}</div>
                </div>
              </div>
            )
          })}
        </section>

        {!d.is_ready && (
          <button
            type="button"
            onClick={arm}
            className={`flex w-full items-center gap-3 rounded-2xl border-[1.5px] px-3.5 py-3 text-start text-sm ${
              armed ? 'border-[#0C447C] bg-[#E4EFFB] text-[#0C447C]' : 'border-slate-200 bg-white'
            }`}
          >
            <Bell className="h-5 w-5 shrink-0 text-[#0C447C]" aria-hidden />
            <span>{armed ? tx.notifyOn : tx.notify}</span>
          </button>
        )}
        <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <span className="inline-block h-2 w-2 rounded-full bg-[#0F766E]" aria-hidden />
          {tx.auto}
        </p>
      </div>
    </main>
  )
}
