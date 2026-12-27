import { AT_RE } from './todo'
import type { CalMark, Slot } from './calSync'
import type { ReplanView } from './replan'
import { parseDueWord, ymd } from './due'
import { REP_WORD, firstDayOf, formatRule, parseRule, readRepeat } from './repeat'
import type { TodoItem } from './types'
import type { HabitView } from './habit'

/**
 * «오늘» 화면의 셈 (DY · 2026-12-21 Dave «나머지도 만들어» · 승인 목업 `03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html`)
 *
 * 왜 — Akiflow 에서 하던 «오늘 무엇을 언제 하나» 를 todo.md 위에서 한다. 할 일의 정본은 그대로 폴더마다의 todo.md 이고, 이 파일은 모아서 셈만 한다.
 * - 오늘 할 일 = 할 날(`⏳`)이 오늘이거나 지난 것 · 할 날이 없고 마감(`📅`)이 오늘이거나 지난 것.
 *   TS(12/25) · 날짜 없는 Inbox 줄은 이제 «할 일» 화면의 인박스에 산다 — 오늘에는 수만 보인다. «언젠가» 로 미룬 것도 오늘에 안 선다.
 *   🔴 할 날이 정해져 있으면 그것이 이긴다 — «내일로» 미룬 일이 마감이 지났다고 오늘 다시 뜨면 미룬 뜻이 없다.
 * - 걸리는 시간과 첫 행동은 설명 끝의 «약 N분 · 첫 행동: …»(할 일 규약 4번)에서 읽는다. 없으면 25분으로 본다.
 * - 시각은 `HH:MM` 으로 적고, 셈은 자정부터의 분으로 한다.
 */

export const INBOX_ID = 'inbox'
export const DEFAULT_MIN = 25
export const SNAP = 15

export interface DayTodo {
  botId: string
  /** UN · 문서에 적은 일이면 그 문서(폴더 기준 경로). 없으면 todo.md */
  rel?: string
  folder: string
  line: number
  title: string
  /** 할 일 번호 — 시각을 정했거나 폴더로 넘긴 줄에만 있다. 세션이 이 번호로 이어진다 */
  id?: string
  /** 같은 파일에 제목이 같은 줄이 앞에 몇 개 있나 — 없으면 안 온다 */
  nth?: number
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
  /** RP · 반복 규칙 */
  rep?: string
}
export interface DayProposal { botId: string; folder: string; line: number; title: string; desc: string }
export interface CalEvent { id: string; title: string; from: number; to: number; allDay?: boolean; /** «한가함» 으로 표시한 일정 — 빈 시간을 셀 때 막지 않는다 */ free?: boolean; /** GC · 어느 캘린더의 것 — 직접 이은 때만 */ cal?: string; /** 보기만 하는 까닭 — 없으면 여기서 고칠 수 있다 */ lock?: string; url?: string; /** RP · 반복 일정의 하나 — 고칠 때 어디까지인지 묻는다 */ rep?: boolean; /** 초대한 사람이 있다 — 고칠 때 메일을 보낼지 묻는다 */ guests?: boolean; /** 남이 나를 초대했다 — 내 답만 바꾼다 */ asked?: boolean; /** RL · 가서 하는 일정(장소가 있다) — 밀린 일을 넣을 때 앞뒤를 비운다 */ site?: boolean; /** FM · 화상 회의 링크가 있다 — 그 시간에는 포커스 소리가 저절로 꺼진다 */ call?: boolean; /** 자정을 넘거나 길이가 없다 — 끌지 못하고 상세에서 고친다 */ odd?: boolean }
/** GC · 내 캘린더 하나 */
export interface CalInfo { id: string; name: string; color: string; on: boolean; write: boolean; primary?: boolean; /** 이번에 못 읽었다 */ bad?: boolean }
/** off 안 켬 · none 읽을 도구가 없음 · wait 첫 읽기 중 · ok · err 마지막 읽기·쓰기가 실패 */
export type CalState = 'off' | 'none' | 'wait' | 'ok' | 'err'
export interface TodayData {
  day: string
  todos: DayTodo[]
  /** 오늘 할 일이 하나도 없을 때 고르기 쉽게 — 마감이 이레 안인 열린 일 */
  near: DayTodo[]
  proposals: DayProposal[]
  /** RL · 밀린 일을 다시 잡은 결과 — 띠로 보인다 */
  replan?: ReplanView
  /** TS · 날짜도 폴더도 안 정한 인박스의 일 수 */
  inbox?: number
  habits: (HabitView & { key: string })[]
  /** HB · 네 주 동안 비어 있어 오늘에서 뺀 습관의 수 */
  habitIdle?: number
  cal: {
    state: CalState; account?: string; error?: string; events: CalEvent[]
    /** GC · 구글에 직접 이었나, 옛 `gog` 명령인가 · 내 캘린더들 · 로그인(`can` 할 수 있음 · `wait` 브라우저에서 기다리는 중 · `err` 안 된 까닭 · `need` 풀려서 다시 해야 함) */
    via?: 'google' | 'gog'; cals?: CalInfo[]; login?: { can?: boolean; wait?: boolean; err?: string; need?: boolean }
    /** CS · 아직 못 넣은 수 · 로그인이 풀려 멈춤 · 빼도 되는지 묻는 수 · 구글에서 바뀌어 따라간 것 */
    late?: number; out?: boolean; /** 다른 맥이 맞추고 있으면 그 맥 이름 — 여기서는 구글에 쓰지 않는다 */ by?: string; held?: number; news?: { id: string; title: string; was: Slot; now?: Slot }[]
  }
}

/** 설명 → 걸리는 시간 · 첫 행동 · 나머지 */
export function readDesc(desc: string): { min: number; first: string; memo: string } {
  const t = /약\s*(\d{1,3})\s*(분|시간)(?:\s*(반))?/.exec(desc)
  const n = t ? Number(t[1]) * (t[2] === '시간' ? 60 : 1) + (t[2] === '시간' && t[3] ? 30 : 0) : 0
  const min = n >= 1 ? Math.min(n, 600) : DEFAULT_MIN
  const f = /첫 행동\s*:\s*(.+?)(?=\s+·\s|\s+—\s|\s+→\s|$)/.exec(desc)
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
export function onDay(t: Pick<TodoItem, 'done' | 'proposed' | 'sched' | 'due' | 'doneAt' | 'someday'>, day: string): boolean {
  if (t.proposed || t.someday) return false
  const mine = t.sched ? t.sched <= day : t.due ? t.due <= day : false
  if (!t.done) return mine
  // 오늘 끝낸 것은 줄을 그어 남긴다 — 무엇을 했는지 보이게. 어제까지 끝낸 것은 내린다
  return mine && t.doneAt === day
}

export function toDayTodo(t: TodoItem, botId: string, folder: string, day: string): DayTodo {
  const d = readDesc(t.desc)
  const at = t.sched === day ? toMin(t.at) : undefined, wasAt = at === undefined && t.sched ? toMin(t.at) : undefined
  return { botId, folder, line: t.line, title: t.title, ...(t.id ? { id: t.id } : {}), ...(t.nth ? { nth: t.nth } : {}), desc: t.desc, memo: d.memo, min: d.min, first: d.first, done: t.done, ...(t.due ? { due: t.due } : {}), ...(t.sched ? { sched: t.sched } : {}), ...(at !== undefined ? { at } : {}), ...(wasAt !== undefined ? { wasAt } : {}), ...(t.rep ? { rep: t.rep } : {}) }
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

/** 시간표는 늘 하루 전체다 — 12/25 Dave «전체 시간이 24시까지가 안 나오고 좀 밑에가 잘려». 어디까지 보일지는 스크롤과 간격이 정한다 */
export const WHOLE: Span = { from: 0, to: 24 * 60 }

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

/** 며칠 뒤 날짜 */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number); const x = new Date(y, m - 1, d + n)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
/** 하루 뒤 날짜 — «내일로» */
export const nextDay = (day: string): string => addDays(day, 1)

/** 첫 행동에 든 « · » « — » « → » 는 줄에서 칸을 가르는 말이라 빈칸을 뗀다 — 안 그러면 그 뒤가 내용으로 넘어간다. «약 10분» 도 걸리는 시간으로 읽힌다 */
export const calmFirst = (s: string): string => s.replace(/\s+([·—→])\s+/g, '$1').replace(/약\s*(?=\d{1,3}\s*(?:분|시간))/g, '').trim()
/** 설명을 다시 짓는다 — `readDesc` 의 거꾸로. 걸리는 시간이 없으면(null) 안 적는다 */
export function joinDesc(memo: string, first: string, min: number | null): string {
  const tail = [min ? `약 ${min}분` : '', calmFirst(first) ? `첫 행동: ${calmFirst(first)}` : ''].filter(Boolean).join(' · ')
  const m = memo.replace(/\s+/g, ' ').trim()
  return m && tail ? `${m} — ${tail}` : m || tail
}
/** 설명에 걸리는 시간이 적혀 있는가 */
export const hasMin = (desc: string): boolean => /약\s*\d{1,3}\s*(?:분|시간)/.test(desc)

// ── 한 줄로 적기 (TS · 12/25) ──
export interface ReadTask {
  text: string
  /** 할 날 — 말이 없으면 비어 있다(어디에 넣을지는 적은 화면이 정한다) */
  day?: string
  at?: number
  min?: number
  due?: string
  /** `#폴더` 의 글자 — 어느 폴더인지는 부르는 쪽이 찾는다 */
  tag?: string
  /** RP · «매주 토» */
  rep?: string
}
const DAY_NEAR = '오늘|내일|모레|(?:이번|다음|담)\\s?주\\s?[일월화수목금토](?:요일)?|[일월화수목금토]요일'
const DAY_ANY = `${DAY_NEAR}|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}\\s?\\/\\s?\\d{1,2}|\\d{1,2}월\\s?\\d{1,2}일|\\d{1,2}일`
const TIME = '(?:(오전|아침|새벽|오후|낮|저녁|밤)\\s?)?(?:(\\d{1,2}):([0-5]\\d)|(\\d{1,2})시(?:\\s?(반|[0-5]?\\d분))?)(?:에|부터)?'
const LONG = '(?:약\\s?)?(?:(\\d{1,2})시간(?:\\s?(반|\\d{1,2}분))?|(\\d{1,3})분)'
const tail = (p: string) => new RegExp(`(?:^|\\s)(?:${p})$`), head = (p: string) => new RegExp(`^(?:${p})(?=\\s|$)`)
/** «3시» 는 오후로 읽는다 — 오전 · 새벽이라고 적지 않은 1~7시는 낮의 시각이다 */
function clockOf(m: RegExpExecArray, i: number): number | undefined {
  const half = m[i] ?? ''; let h = Number(m[i + 1] ?? m[i + 3]); const mm = m[i + 2] !== undefined ? Number(m[i + 2]) : m[i + 4] === '반' ? 30 : Number((m[i + 4] ?? '0').replace('분', ''))
  if (h > 24 || mm > 59) return undefined
  if (/오후|낮|저녁|밤/.test(half)) { if (h < 12) h += half === '밤' && h < 6 ? 0 : 12 } else if (/오전|아침|새벽/.test(half)) { if (h === 12) h = 0 } else if (m[i + 1] === undefined && h >= 1 && h <= 7) h += 12
  return h * 60 + mm < 1440 ? h * 60 + mm : undefined
}
/**
 * 한 줄에서 할 날 · 시각 · 걸리는 시간 · 마감 · 폴더를 읽는다 — «내일 3시 견적서 보내기 30분 #자문».
 * 줄의 **앞과 끝**에서만 뗀다. 가운데의 «30분» 이나 «3시» 는 제목이다. 앞의 날짜는 «내일 · 금요일» 처럼 말로 적은 것만 읽는다(«3월 2일 행사 준비» 는 제목).
 * 다 떼고 남는 글이 없으면 떼지 않는다.
 */
export function readTask(input: string, today = new Date()): ReadTask {
  let s = input.trim().replace(/\s+/g, ' '); const out: ReadTask = { text: '' }
  const em = /\s*📅\s*(\d{4}-\d{2}-\d{2})\s*$/u.exec(s); if (em && s.slice(0, em.index).trim()) { out.due = em[1]; s = s.slice(0, em.index).trim() }
  const cut = (m: RegExpExecArray, front: boolean): boolean => { const r = (front ? s.slice(m[0].length) : s.slice(0, m.index)).replace(/^[\s,·]+|[\s,·]+$/g, ''); if (!r) return false; s = r; return true }
  for (let i = 0; i < 10; i++) {
    const was = s
    for (const front of [false, true]) {
      const on = front ? head : tail; let m: RegExpExecArray | null
      if (!out.rep && (m = on(`(${REP_WORD})(?:마다)?`).exec(s)) && !(front && m[1] === '매일' && /^\d+\s?(?:분|시간)/.test(s.slice(m[0].length).trim()))) { const r = readRepeat(m[1]); if (r && cut(m, front)) { out.rep = formatRule(r); continue } }
      if (!out.tag && (m = on('#([^\\s#]+)').exec(s)) && cut(m, front)) { out.tag = m[1]; continue }
      if (out.at === undefined && (m = on(TIME).exec(s))) { const at = clockOf(m, 1); if (at !== undefined && cut(m, front)) { out.at = at; continue } }
      if (!out.min && (m = on(LONG).exec(s))) { const n = m[3] ? Number(m[3]) : Number(m[1]) * 60 + (m[2] === '반' ? 30 : Number((m[2] ?? '0').replace('분', ''))); if (n >= 1 && n <= 600 && cut(m, front)) { out.min = n; continue } }
      if ((m = on(`(${front ? DAY_NEAR : DAY_ANY})(\\s?(?:까지|마감))?`).exec(s))) { const d = parseDueWord(m[1], today); const k = m[2] ? 'due' : 'day'; if (d && !out[k] && cut(m, front)) out[k] = d }
    }
    if (s === was) break
  }
  // 반복이면 처음 서는 날도 정해진다 — 오늘이 그날이어도 적은 시각이 이미 지났으면 다음 것부터
  if (out.rep && !out.day) { const r = parseRule(out.rep)!, now = today.getHours() * 60 + today.getMinutes(), t = ymd(today); const d = firstDayOf(r, out.at !== undefined && out.at <= now ? addDays(t, 1) : t); if (d) out.day = d }
  return { ...out, text: s }
}

/** «오늘» 화면의 적기 — 할 날 말이 없으면 오늘이고, 지난 날은 오늘로 읽는다 */
export function readAdd(input: string, today = new Date()): { text: string; sched: string; at?: number; due?: string; min?: number; tag?: string; rep?: string } {
  const r = readTask(input, today), day = ymd(today)
  return { text: r.text, sched: r.day && r.day > day ? r.day : day, ...(r.at !== undefined ? { at: r.at } : {}), ...(r.due ? { due: r.due } : {}), ...(r.min ? { min: r.min } : {}), ...(r.tag ? { tag: r.tag } : {}), ...(r.rep ? { rep: r.rep } : {}) }
}
