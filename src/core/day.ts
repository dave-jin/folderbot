import { AT_RE } from './todo'
import type { CalMark, Slot } from './calSync'
import { splitDue } from './due'
import type { TodoItem } from './types'
import type { HabitView } from './habit'

/**
 * «오늘» 화면의 셈 (DY · 2026-12-21 Dave «나머지도 만들어» · 승인 목업 `03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html`)
 *
 * 왜 — Akiflow 에서 하던 «오늘 무엇을 언제 하나» 를 todo.md 위에서 한다. 할 일의 정본은 그대로 폴더마다의 todo.md 이고, 이 파일은 모아서 셈만 한다.
 * - 오늘 할 일 = 할 날(`⏳`)이 오늘이거나 지난 것 · 할 날이 없고 마감(`📅`)이 오늘이거나 지난 것 · 폴더를 안 정한 Inbox 줄 중 할 날 없는 것.
 *   🔴 할 날이 정해져 있으면 그것이 이긴다 — «내일로» 미룬 일이 마감이 지났다고 오늘 다시 뜨면 미룬 뜻이 없다.
 * - 걸리는 시간과 첫 행동은 설명 끝의 «약 N분 · 첫 행동: …»(할 일 규약 4번)에서 읽는다. 없으면 25분으로 본다.
 * - 시각은 `HH:MM` 으로 적고, 셈은 자정부터의 분으로 한다.
 */

export const INBOX_ID = 'inbox'
export const DEFAULT_MIN = 25
export const SNAP = 15

export interface DayTodo {
  botId: string
  folder: string
  line: number
  title: string
  desc: string
  /** 설명에서 «약 N분 · 첫 행동» 을 뺀 나머지 */
  memo: string
  min: number
  first: string
  due?: string
  sched?: string
  /** 오늘의 시각(자정부터 분) — 할 날이 지난 줄의 옛 시각은 쓰지 않는다 */
  at?: number
  /** 할 날이 지난 줄의 옛 시각 — 화면에는 안 쓰고, 옮겼다 되돌릴 때 그대로 돌려놓는다 */
  wasAt?: number
  done: boolean
  /** CS · 구글 캘린더에 들어갔는가 — 안 이었거나 시각이 없으면 비어 있다 */
  cal?: CalMark
  /** 참석자나 반복이 있는 일정이라 시각을 빼도 구글에는 남는다 */
  calKeep?: boolean
  calUrl?: string
}
export interface DayProposal { botId: string; folder: string; line: number; title: string; desc: string }
export interface CalEvent { id: string; title: string; from: number; to: number; allDay?: boolean; /** «한가함» 으로 표시한 일정 — 빈 시간을 셀 때 막지 않는다 */ free?: boolean }
/** off 안 켬 · none 읽을 도구가 없음 · wait 첫 읽기 중 · ok · err 마지막 읽기·쓰기가 실패 */
export type CalState = 'off' | 'none' | 'wait' | 'ok' | 'err'
export interface TodayData {
  day: string
  todos: DayTodo[]
  /** 오늘 할 일이 하나도 없을 때 고르기 쉽게 — 마감이 이레 안인 열린 일 */
  near: DayTodo[]
  proposals: DayProposal[]
  habits: HabitView[]
  cal: {
    state: CalState; account?: string; error?: string; events: CalEvent[]
    /** CS · 아직 못 넣은 수 · 로그인이 풀려 멈춤 · 빼도 되는지 묻는 수 · 구글에서 바뀌어 따라간 것 */
    late?: number; out?: boolean; /** 다른 맥이 맞추고 있으면 그 맥 이름 — 여기서는 구글에 쓰지 않는다 */ by?: string; held?: number; news?: { id: string; title: string; was: Slot; now?: Slot }[]
  }
}

/** 설명 → 걸리는 시간 · 첫 행동 · 나머지 */
export function readDesc(desc: string): { min: number; first: string; memo: string } {
  const t = /약\s*(\d{1,3})\s*(분|시간)(?:\s*(반))?/.exec(desc)
  const n = t ? Number(t[1]) * (t[2] === '시간' ? 60 : 1) + (t[2] === '시간' && t[3] ? 30 : 0) : 0
  const min = n >= 1 ? Math.min(n, 600) : DEFAULT_MIN
  const f = /첫 행동\s*:\s*(.+?)(?=\s+·\s|\s+—\s|$)/.exec(desc)
  const first = f ? f[1].trim().replace(/[.…]+$/, '') : ''
  let memo = desc
  if (f) memo = memo.replace(f[0], '')
  if (t) memo = memo.replace(new RegExp(`\\s*[—·-]?\\s*${t[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), ' ')
  memo = memo.replace(/\s{2,}/g, ' ').replace(/(\s*[·—-]\s*)+$/, '').replace(/^(\s*[·—-]\s*)+/, '').trim()
  return { min, first, memo }
}

/** 설명의 걸리는 시간만 바꾼다 — 없으면 끝에 붙인다 */
export function setMin(desc: string, min: number): string {
  const re = /약\s*\d{1,3}\s*(?:분|시간)(?:\s*반)?/, d = desc.trim()
  return re.test(d) ? d.replace(re, `약 ${min}분`) : d ? `${d} — 약 ${min}분` : `약 ${min}분`
}

export const toMin = (hhmm: string | undefined): number | undefined => (hhmm && AT_RE.test(hhmm) ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) : undefined)
export const toHhmm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** 화면 글 — 9:05 */
export const hm = (m: number): string => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`

/** 이 줄이 오늘 화면에 서는가 */
export function onDay(t: Pick<TodoItem, 'done' | 'proposed' | 'sched' | 'due' | 'doneAt'>, day: string, inbox = false): boolean {
  if (t.proposed) return false
  const mine = t.sched ? t.sched <= day : t.due ? t.due <= day : inbox
  if (!t.done) return mine
  // 오늘 끝낸 것은 줄을 그어 남긴다 — 무엇을 했는지 보이게. 어제까지 끝낸 것은 내린다
  return mine && t.doneAt === day
}

export function toDayTodo(t: TodoItem, botId: string, folder: string, day: string): DayTodo {
  const d = readDesc(t.desc)
  const at = t.sched === day ? toMin(t.at) : undefined, wasAt = at === undefined && t.sched ? toMin(t.at) : undefined
  return { botId, folder, line: t.line, title: t.title, desc: t.desc, memo: d.memo, min: d.min, first: d.first, done: t.done, ...(t.due ? { due: t.due } : {}), ...(t.sched ? { sched: t.sched } : {}), ...(at !== undefined ? { at } : {}), ...(wasAt !== undefined ? { wasAt } : {}) }
}

/** 시간을 안 정한 일의 차례 — 끝난 것은 아래로, 마감이 이른 것부터, 나머지는 읽은 차례 그대로 */
export function looseOf(todos: DayTodo[]): DayTodo[] {
  return todos.filter((t) => t.at === undefined).map((t, i) => ({ t, i })).sort((a, b) => Number(a.t.done) - Number(b.t.done) || (a.t.due ?? '9999').localeCompare(b.t.due ?? '9999') || a.i - b.i).map((x) => x.t)
}
export const timedOf = (todos: DayTodo[]): DayTodo[] => todos.filter((t) => t.at !== undefined).sort((a, b) => a.at! - b.at!)
/** «지금 할 일» 이 도는 차례 — 시각이 됐거나 15분 안에 올 일 · 안 정한 일(마감 이른 것부터) · 더 뒤에 잡은 일. `skip` 번째를 고른다(«다른 일 보기»).
 *  ⚠ 오후 3시에 잡은 일을 아침 10시에 «지금» 이라고 내밀지 않는다 — 시각을 정했다는 건 그때 하겠다는 뜻이다 */
export function nowTodo(todos: DayTodo[], now: number, skip = 0): DayTodo | null {
  const timed = timedOf(todos), here = (t: DayTodo) => t.at! <= now + SNAP
  const l = [...timed.filter(here), ...looseOf(todos), ...timed.filter((t) => !here(t))].filter((t) => !t.done)
  return l.length ? l[skip % l.length] : null
}
export const leftCount = (todos: DayTodo[]): number => todos.filter((t) => !t.done).length

export interface Span { from: number; to: number }
/** 시간을 막는 것 — 시각을 정한 할 일과 일정(종일 · «한가함» 은 빼고). `except` 는 지금 옮기는 줄 */
export function busyOf(todos: DayTodo[], events: CalEvent[], except?: { botId: string; line: number }): Span[] {
  return [...todos.filter((t) => t.at !== undefined && !t.done && !(except && t.botId === except.botId && t.line === except.line)).map((t) => ({ from: t.at!, to: t.at! + t.min })), ...events.filter((e) => !e.allDay && !e.free).map((e) => ({ from: e.from, to: e.to }))]
}
export const clashes = (busy: Span[], from: number, min: number): boolean => busy.some((b) => from < b.to && b.from < from + min)
/** CS · 무엇과 겹치는가 — 첫 이름. 안 겹치면 빈 글 */
export function clashOf(todos: DayTodo[], events: CalEvent[], t: { botId: string; line: number; at: number; min: number }): string {
  const hit = (from: number, to: number) => t.at < to && from < t.at + t.min
  return events.find((e) => !e.allDay && !e.free && hit(e.from, e.to))?.title ?? todos.find((x) => x.at !== undefined && !x.done && !(x.botId === t.botId && x.line === t.line) && hit(x.at, x.at + x.min))?.title ?? ''
}
/** CS · `at` 에서 가장 가까운 빈 시각(15분 눈금 · 하루 안). `now` 보다 앞은 권하지 않는다. 거리가 같으면 뒤쪽 */
export function nearFree(busy: Span[], at: number, min: number, now: number): number | null {
  let best: number | null = null
  for (let m = Math.ceil(now / SNAP) * SNAP; m + min <= 24 * 60; m += SNAP) if (!clashes(busy, m, min) && (best === null || Math.abs(m - at) <= Math.abs(best - at))) best = m
  return best
}
export const snap = (m: number): number => Math.round(m / SNAP) * SNAP

/** 오늘 빈 시간 — 지금 뒤로 15분 눈금에 맞춰, 빈 자리마다 하나씩 `n` 개. 모자라면 큰 자리에서 한 시간 간격으로 더 */
export function freeSlots(busy: Span[], min: number, now: number, win: Span = { from: 9 * 60, to: 20 * 60 }, n = 3): number[] {
  const start = Math.max(win.from, Math.ceil(now / SNAP) * SNAP)
  const ok: number[] = []
  for (let m = start; m + min <= win.to; m += SNAP) if (!clashes(busy, m, min)) ok.push(m)
  const heads = ok.filter((m) => !ok.includes(m - SNAP))
  const out = heads.slice(0, n)
  for (const m of ok) { if (out.length >= n) break; if (out.every((x) => Math.abs(x - m) >= 60)) out.push(m) }
  return out.sort((a, b) => a - b)
}

/** 시간표가 보일 시각 — 9시~20시, 그 밖에 무엇이 있으면 그 시까지 넓힌다 */
export function gridWindow(spans: Span[], base: Span = { from: 9 * 60, to: 20 * 60 }): Span {
  const from = Math.min(base.from, ...spans.map((s) => Math.floor(s.from / 60) * 60))
  const to = Math.max(base.to, ...spans.map((s) => Math.ceil(s.to / 60) * 60))
  return { from: Math.max(0, from), to: Math.min(24 * 60, to) }
}

export interface Placed<T> { item: T; from: number; to: number; col: number; cols: number }
/**
 * 겹치는 칸을 나란히 세운다. 실제 캘린더는 한 시각에 다섯 개까지 겹친다(2026-12-21 실측) — 한 줄로 그리면 아래 것이 안 보인다.
 * `minSpan` 은 화면에서 차지하는 최소 길이(분) — 5분짜리도 글자가 보일 만큼은 자리를 먹으므로 그만큼을 겹침으로 친다.
 * `maxCols` 를 넘으면 넘친 것은 `more` 로 묶는다(«+3»).
 */
export function layoutCols<T extends Span>(items: T[], minSpan: number, maxCols: number): { placed: Placed<T>[]; more: { from: number; to: number; items: T[]; cols: number }[] } {
  const xs = items.map((item) => ({ item, from: item.from, to: Math.max(item.to, item.from + minSpan) })).sort((a, b) => a.from - b.from || b.to - a.to)
  const placed: Placed<T>[] = []; const more: { from: number; to: number; items: T[]; cols: number }[] = []
  let group: typeof xs = []; let end = -1
  const flush = () => {
    if (!group.length) return
    const ends: number[] = []
    const at = group.map((g) => { let c = ends.findIndex((e) => e <= g.from); if (c < 0) { c = ends.length; ends.push(0) } ends[c] = g.to; return c })
    const over = ends.length > maxCols; const cols = Math.min(ends.length, maxCols); const lim = over ? maxCols - 1 : maxCols
    const hid = group.filter((_, i) => at[i] >= lim)
    group.forEach((g, i) => { if (at[i] < lim) placed.push({ item: g.item, from: g.from, to: g.to, col: at[i], cols }) })
    if (hid.length) more.push({ from: Math.min(...hid.map((h) => h.from)), to: Math.max(...hid.map((h) => h.to)), items: hid.map((h) => h.item), cols })
    group = []; end = -1
  }
  for (const x of xs) { if (group.length && x.from >= end) flush(); group.push(x); end = Math.max(end, x.to) }
  flush()
  return { placed, more }
}

/** 하루 뒤 날짜 — «내일로» */
export function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number); const x = new Date(y, m - 1, d + 1)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/**
 * «할 일 적기» 한 줄 → 제목 · 할 날 · 시각 · 마감. 끝의 날짜 말은 할 날이고, «까지» 나 «마감» 이 붙으면 마감이다.
 * 아무 말이 없으면 오늘 할 일이다 — «오늘» 화면에서 적었으니까. 시각은 끝의 `14:00` 모양만 읽는다.
 */
export function readAdd(input: string, today = new Date()): { text: string; sched: string; at?: number; due?: string } {
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  let raw = input.trim().replace(/\s+/g, ' '); let at: number | undefined
  const h = /^(.+?)\s(\d{1,2}):([0-5]\d)$/.exec(raw)
  if (h && Number(h[2]) < 24) { at = Number(h[2]) * 60 + Number(h[3]); raw = h[1].trim() }
  const isDue = /(까지|마감)$/.test(raw) || /📅/.test(raw)
  const r = splitDue(raw, today)
  const w = at !== undefined ? { at } : {}
  if (!r.due) return { text: raw, sched: day, ...w }
  return isDue ? { text: r.text, sched: day, due: r.due, ...w } : { text: r.text, sched: r.due < day ? day : r.due, ...w }
}
