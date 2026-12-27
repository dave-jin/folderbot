import { addDays, onDay, looseOf, toDayTodo } from './day'
import { ymd } from './due'
import { isAkiflowCopy, whenOf, type RawEvent } from './event'
import { spoken } from './timeText'
import type { NotifyKind, TodoItem } from './types'

/**
 * 일정 · 할 일 알림의 셈 (AL · 2026-12-27 Dave «구글캘린더 알람을 끄고 모두 폴더봇으로 통합하고 싶은 사람이 있을꺼라고 생각해 … 기본적으로 이 알람을 포함하면 좋겠어» · 승인 시안 `03_디자인/2026-12-27_일정알림-문서폭-시안`)
 *
 * 구글을 읽고 파일을 읽는 일은 `host/alarms` 가 한다. 여기는 «지금 무엇을 울리나» 와 «무엇이라고 적나» 만 정한다.
 * - 한 알림에는 이름표(`key`)가 하나다. 울린 이름표는 다시 울리지 않는다. 일정은 시작 시각이, 할 일은 날과 시각이 이름표에 들어 있어 **옮기면 새 시각에 다시 울린다.**
 * - 못 울린 채 지난 것: 시작하고 10분 안이면 지금 울리고, 그보다 지났으면 목록에만 남긴다. 한 일정의 알림 여럿을 한꺼번에 놓쳤으면 마지막 하나만 남긴다.
 * - 종일 일정과 시각을 안 잡은 할 일은 하나씩 울리지 않고 아침에 한 번 모은다. 종일 일정에 사람이 직접 건 알림만 따로 울린다.
 */

// ── 무엇을 어디로 ──
export type AlarmKind = 'event' | 'task' | 'day' | 'habit'
export const isAlarm = (k: NotifyKind): k is AlarmKind => k === 'event' || k === 'task' || k === 'day' || k === 'habit'
export interface Where { mac: boolean; phone: boolean }
export interface NotifyPrefs {
  kinds: Record<NotifyKind, Where>
  /** 일정은 언제 — 구글 일정에 정한 대로, 아니면 모두 N분 전 */
  event: 'cal' | 5 | 10 | 30
  /** 할 일은 몇 분 앞에 */
  task: 0 | 5 | 10
  dayAt: string
  /** 조용한 시간에도 일정과 할 일은 울린다 */
  quietPass: boolean
  /** «구글 캘린더 알림을 껐나요» 에 답한 것 — off 껐다 · both 둘 다 받는다 · 없으면 아직 안 답했다 */
  google?: 'off' | 'both'
}
const both: Where = { mac: true, phone: true }, mac: Where = { mac: true, phone: false }
/** 맥은 모두, 폰은 사람을 부르는 것만 — 끝남 · 오류까지 폰에 보내면 하루 수백 번 울린다(2026-10-19 결정) */
export const PREFS_DEFAULT: NotifyPrefs = { kinds: { event: both, task: both, day: both, habit: both, awaiting: both, error: mac, done: mac, routine: mac, todo: mac, focus: mac }, event: 'cal', task: 0, dayAt: '09:00', quietPass: true }
export const PREF_KINDS = Object.keys(PREFS_DEFAULT.kinds) as NotifyKind[]

/** 저장된 것이나 화면이 보낸 것을 `was` 위에 얹는다 — 모르는 칸과 이상한 값은 버린다 */
export function readPrefs(x: unknown, was: NotifyPrefs = PREFS_DEFAULT): NotifyPrefs {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, k = (o.kinds && typeof o.kinds === 'object' ? o.kinds : {}) as Record<string, Partial<Where> | undefined>
  const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d), one = <T,>(v: unknown, of: readonly T[], d: T): T => (of.includes(v as T) ? (v as T) : d)
  const google = o.google === null ? undefined : one(o.google, ['off', 'both'] as const, was.google as 'off')
  return {
    kinds: Object.fromEntries(PREF_KINDS.map((n) => [n, { mac: bool(k[n]?.mac, was.kinds[n].mac), phone: bool(k[n]?.phone, was.kinds[n].phone) }])) as Record<NotifyKind, Where>,
    event: one(o.event, ['cal', 5, 10, 30] as const, was.event), task: one(o.task, [0, 5, 10] as const, was.task),
    dayAt: typeof o.dayAt === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.dayAt) ? o.dayAt : was.dayAt, quietPass: bool(o.quietPass, was.quietPass), ...(google ? { google } : {})
  }
}
export const wants = (p: NotifyPrefs, k: NotifyKind): boolean => p.kinds[k].mac || p.kinds[k].phone

// ── 울릴 것 ──
/** 알림이 가리키는 것 — 누르면 여는 창과 그 단추들이 쓴다 */
export type AlarmRef =
  | { k: 'event'; id: string; cal?: string; day: string; start: number; end: number; allDay?: boolean; place?: string; join?: string; url?: string }
  | { k: 'task'; botId: string; folder: string; rel?: string; tid?: string; title: string; day: string; at: number; min: number }
  | { k: 'day'; day: string }
  | { k: 'habit'; key: string; name: string; day: string }

export interface AlarmEvent { id: string; cal?: string; title: string; day: string; start: number; end: number; allDay: boolean; /** 몇 분 앞에 울리나 */ mins: number[]; place?: string; join?: string; url?: string }
export interface AlarmTask { key: string; botId: string; folder: string; rel?: string; tid?: string; title: string; day: string; at: number; min: number }
/** HB · 오늘 아직 안 한 습관 — `ats` 는 울릴 때들(시각 · 다른 습관을 마친 때) */
export interface AlarmHabit { key: string; name: string; day: string; body: string; ats: { id: string; at: number }[] }
/** 그날의 모음에 들 것 */
export interface DayList { todos: string[]; events: string[] }
export interface Ring { key: string; /** 이미 울린 것으로 함께 적을 이름표 */ also: string[]; kind: AlarmKind; at: number; title: string; body: string; ref: AlarmRef; /** 배너 없이 목록에만 */ silent: boolean; /** 이때까지 못 전하면 버린다 */ until: number }
/** «10분 뒤 다시» */
export interface Snooze { key: string; at: number; ref: AlarmRef; title: string }

const MIN = 60_000, LATE = 10 * MIN, LATE_DAY = 3 * 60 * MIN, LATE_HABIT = 60 * MIN, DAY = 24 * 60 * MIN
const at0 = (day: string, min = 0): number => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 0, min).getTime() }
export const taskStart = (t: { day: string; at: number }): number => at0(t.day, t.at)

const LINK = /https:\/\/[^\s<>"']+/; export const MEET = /https:\/\/(?:[\w-]+\.)*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com)\/[^\s<>"']+/i
/**
 * 구글 일정 한 건 → 울릴 모양. 취소 · 거절 · 근무 위치 · Akiflow 복사본은 null.
 * `basic` 은 그 캘린더의 기본 알림(분) — 구글에서 읽지 못하는 길(옛 `gog`)이면 구글의 처음 값인 10분으로 본다.
 */
export function toAlarmEvent(raw: unknown, basic: (cal?: string) => number[]): AlarmEvent | null {
  const e = raw as RawEvent & { _cal?: string; eventType?: string }
  if (!e?.id || e.status === 'cancelled' || e.eventType === 'workingLocation' || isAkiflowCopy(e.description) || e.attendees?.find((a) => a.self)?.responseStatus === 'declined') return null
  const w = whenOf(e); if (!w) return null
  const start = w.allDay ? at0(w.day) : Date.parse(e.start!.dateTime!), end = w.allDay ? at0(addDays(w.day, w.min / 1440)) : Date.parse(e.end!.dateTime!)
  const own = e.reminders && !e.reminders.useDefault, pops = (e.reminders?.overrides ?? []).filter((o) => o.method === 'popup' && typeof o.minutes === 'number').map((o) => o.minutes!)
  const site = (e.location ?? '').trim(), join = e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri ?? e.hangoutLink ?? MEET.exec(site)?.[0]
  return { id: e.id, ...(e._cal ? { cal: e._cal } : {}), title: (e.summary ?? '').trim() || '제목 없는 일정', day: w.day, start, end, allDay: w.allDay, mins: [...new Set(own ? pops : w.allDay ? [] : basic(e._cal))],
    ...(site && !LINK.test(site) ? { place: site.slice(0, 120) } : {}), ...(join && /^https:\/\//.test(join) ? { join } : {}), ...(/^https:\/\//.test(e.htmlLink ?? '') ? { url: e.htmlLink } : {}) }
}

/** 이 일정이 울릴 때들 */
export const ringsOf = (e: AlarmEvent, how: NotifyPrefs['event']): number[] => (e.allDay ? e.mins : how === 'cal' ? e.mins : [how])
const eventKey = (e: AlarmEvent, min: number): string => `e:${e.id}:${e.start}:${min}`

const DOW = '일월화수목금토'
/** 오늘이면 빈 글 · «내일» · «1월 3일(토)» */
export const dayWord = (t: number, now: number): string => { const a = ymd(new Date(t)), n = ymd(new Date(now)); if (a === n) return ''; if (a === addDays(n, 1)) return '내일'; const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일(${DOW[d.getDay()]})` }
const span = (m: number): string => (m < 60 ? `${m}분` : m % 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m / 60}시간`)
/** «10분 뒤 시작» · «지금 시작» · «5분 전에 시작» */
const till = (start: number, now: number): string => { const m = Math.round((start - now) / MIN); return m > 0 ? `${span(m)} 뒤 시작` : m > -1 ? '지금 시작' : `${span(-m)} 전에 시작` }
export function eventBody(e: Pick<AlarmEvent, 'start' | 'end' | 'allDay'>, now: number): string {
  const d = dayWord(e.start, now); if (e.allDay) return `${d || '오늘'} · 종일`
  return d ? `${d} · ${spoken(e.start, e.end)}` : `${till(e.start, now)} · ${spoken(e.start, e.end)}`
}
export function taskBody(t: Pick<AlarmTask, 'day' | 'at' | 'min' | 'folder'>, now: number): string {
  const m = Math.round((taskStart(t) - now) / MIN); return `${m > 0 ? `${span(m)} 뒤 시작할 시간` : m > -1 ? '지금 시작할 시간' : `${span(-m)} 전에 시작할 시간`} · ${span(t.min)} · ${t.folder}`
}
const NAMES = 4
export function dayText(l: DayList): { title: string; body: string } | null {
  if (!l.todos.length && !l.events.length) return null
  const all = [...l.events, ...l.todos]
  return { title: [l.todos.length ? `오늘 할 일 ${l.todos.length}개` : '', l.events.length ? `${l.todos.length ? '' : '오늘 '}종일 일정 ${l.events.length}개` : ''].filter(Boolean).join(' · '), body: `${all.slice(0, NAMES).join(' · ')}${all.length > NAMES ? ` 외 ${all.length - NAMES}개` : ''}` }
}
const eventRef = (e: AlarmEvent): AlarmRef => ({ k: 'event', id: e.id, ...(e.cal ? { cal: e.cal } : {}), day: e.day, start: e.start, end: e.end, ...(e.allDay ? { allDay: true } : {}), ...(e.place ? { place: e.place } : {}), ...(e.join ? { join: e.join } : {}), ...(e.url ? { url: e.url } : {}) })
const taskRef = ({ key: _, ...t }: AlarmTask): AlarmRef => ({ k: 'task', ...t })

export interface Scene {
  now: number; prefs: NotifyPrefs
  events: AlarmEvent[]; tasks: AlarmTask[]; day: DayList; habits?: AlarmHabit[]
  /** 이 뒤에 울릴 것만 본다. 일정은 «직전에 구글을 읽은 때» 다 — 그사이 밖에서 넣은 일정의 알림도 놓치지 않는다 */
  since: { event: (e: AlarmEvent) => number; other: number }
  fired: (key: string) => boolean
  snoozes?: Snooze[]
}
/** 지금 울릴 것과 다음에 울릴 때. 여기서 정한 것을 울리고 이름표를 적는 일은 부른 쪽이 한다 */
export function due(s: Scene): { rings: Ring[]; next: number | null; /** 버릴 «다시» */ dropped: string[] } {
  const { now, prefs } = s, rings: Ring[] = [], dropped: string[] = []; let next: number | null = null
  const later = (t: number) => { if (t > now && (next === null || t < next)) next = t }
  if (wants(prefs, 'event')) for (const e of s.events) {
    const hit: { min: number; at: number }[] = []
    for (const min of ringsOf(e, prefs.event)) { const at = e.start - min * MIN; if (at > now) later(at); else if (at > s.since.event(e) && !s.fired(eventKey(e, min))) hit.push({ min, at }) }
    if (!hit.length) continue
    hit.sort((a, b) => b.at - a.at); const [h, ...rest] = hit
    rings.push({ key: eventKey(e, h.min), also: rest.map((r) => eventKey(e, r.min)), kind: 'event', at: h.at, title: e.title, body: eventBody(e, now), ref: eventRef(e), silent: e.allDay ? now - h.at > LATE_DAY : now > e.start + LATE, until: e.allDay ? h.at + LATE_DAY : Math.max(e.start, h.at) + LATE })
  }
  if (wants(prefs, 'task')) for (const t of s.tasks) {
    const start = taskStart(t), at = start - prefs.task * MIN, key = `t:${t.key}:${t.day}:${t.at}`
    if (at > now) { later(at); continue }
    if (at > s.since.other && !s.fired(key)) rings.push({ key, also: [], kind: 'task', at, title: t.title, body: taskBody(t, now), ref: taskRef(t), silent: now > start + LATE, until: start + LATE })
  }
  // 한 습관의 여러 시각을 한꺼번에 놓쳤으면 마지막 하나만. 하루가 길어 한 시간까지는 늦게라도 울린다
  if (wants(prefs, 'habit')) for (const h of s.habits ?? []) {
    const id = (x: { id: string }) => `h:${h.key}:${h.day}:${x.id}`, hit = h.ats.filter((x) => { later(x.at); return x.at <= now && x.at > s.since.other && !s.fired(id(x)) }).sort((a, b) => b.at - a.at); if (!hit.length) continue
    rings.push({ key: id(hit[0]), also: hit.slice(1).map(id), kind: 'habit', at: hit[0].at, title: h.name, body: h.body, ref: { k: 'habit', key: h.key, name: h.name, day: h.day }, silent: now - hit[0].at > LATE_HABIT, until: hit[0].at + LATE_HABIT })
  }
  if (wants(prefs, 'day')) {
    const day = ymd(new Date(now)), mins = Number(prefs.dayAt.slice(0, 2)) * 60 + Number(prefs.dayAt.slice(3)), at = at0(day, mins), key = `d:${day}`
    if (at > now) later(at); else {
      later(at0(addDays(day, 1), mins)); const txt = at > s.since.other && !s.fired(key) && now - at <= LATE_DAY ? dayText(s.day) : null
      if (txt) rings.push({ key, also: [], kind: 'day', at, ...txt, ref: { k: 'day', day }, silent: false, until: at + LATE_DAY })
    }
  }
  for (const z of s.snoozes ?? []) {
    if (z.at > now) { later(z.at); continue }
    const r = again(z, s); if (r && now - z.at <= LATE_DAY) rings.push(r); dropped.push(z.key)
  }
  return { rings: rings.sort((a, b) => a.at - b.at), next, dropped }
}
/** 다시 울릴 것이 아직 있나 — 그사이 취소 · 옮김 · 끝냄이면 조용히 버린다 */
function again(z: Snooze, s: Scene): Ring | null {
  const base = { key: z.key, also: [], at: z.at, silent: false, until: s.now + LATE }, r = z.ref
  if (r.k === 'event') { const e = s.events.find((x) => x.id === r.id && x.start === r.start); return e ? { ...base, kind: 'event', title: e.title, body: eventBody(e, s.now), ref: eventRef(e) } : null }
  if (r.k === 'task') { const t = s.tasks.find((x) => sameTask(x, r)); return t ? { ...base, kind: 'task', title: t.title, body: taskBody(t, s.now), ref: taskRef(t) } : null }
  if (r.k === 'habit') { const h = s.habits?.find((x) => x.key === r.key && x.day === r.day); return h ? { ...base, kind: 'habit', title: h.name, body: h.body, ref: r } : null }
  const txt = r.day === ymd(new Date(s.now)) ? dayText(s.day) : null; return txt ? { ...base, kind: 'day', ...txt, ref: r } : null
}
/** 같은 할 일인가 — 번호가 있으면 번호로, 없으면 자리와 이름으로. 시각까지 같아야 한다 */
export const sameTask = (a: { botId: string; rel?: string; tid?: string; title: string; day: string; at: number }, b: typeof a): boolean => a.day === b.day && a.at === b.at && (a.tid && b.tid ? a.tid === b.tid : a.botId === b.botId && a.rel === b.rel && a.title === b.title)

/** 할 일 줄 → 울릴 것. 끝냈거나 제안이거나 시각이 없으면 null */
export function toAlarmTask(t: TodoItem, p: { id: string; name: string; rel?: string }): AlarmTask | null {
  if (t.done || t.proposed || t.someday || !t.sched || !t.at) return null
  const d = toDayTodo(t, p.id, p.name, t.sched); if (d.at === undefined) return null
  return { key: t.id ?? `${p.id}|${p.rel ?? ''}|${t.title}`, botId: p.id, folder: p.name, ...(p.rel ? { rel: p.rel } : {}), ...(t.id ? { tid: t.id } : {}), title: t.title, day: t.sched, at: d.at, min: d.min }
}
/** 아침 모음에 들 할 일의 이름 — 오늘 할 일 중 시각을 안 잡은 것, 플래너에 서는 차례로 */
export function dayTodos(rows: { t: TodoItem; p: { id: string; name: string } }[], day: string): string[] {
  return looseOf(rows.filter(({ t }) => !t.done && onDay(t, day)).map(({ t, p }) => toDayTodo(t, p.id, p.name, day))).map((t) => t.title)
}
export const allDayOn = (e: AlarmEvent, day: string): boolean => e.allDay && e.start <= at0(day) && at0(day) < e.end
export const KEEP_MS = 2 * DAY
