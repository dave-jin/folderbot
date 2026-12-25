import { INBOX_ID, addDays, looseOf, timedOf, toMin, type CalEvent, type DayProposal, type DayTodo, type TodayData } from './day'
import { dueText } from './due'
import type { TodoItem } from './types'

/**
 * «할 일» 화면의 셈 (TS · 2026-12-25 Dave «할 일 관리 화면이 따로 있어야 된다» · 승인 목업 `03_디자인/2026-12-25_할일-타임박싱-목업`)
 *
 * 할 일의 정본은 그대로 폴더마다의 todo.md 다. 여기서는 모은 줄을 목록으로 가르기만 한다.
 * - 목록이 갈리는 기준: 할 날(없으면 마감)이 오늘이거나 지났으면 «오늘», 앞날이면 «예정», 날짜가 없으면 «언제든», 나중으로 미뤘으면 «언젠가».
 *   폴더를 안 정한 줄은 날짜와 상관없이 «인박스» 에도 선다(날짜를 줬다고 폴더를 정한 것은 아니다).
 * - «밀린 일» 은 할 날이나 마감이 오늘보다 앞인 것이다. 빨간 줄로 쌓지 않고 한 줄로 접는다.
 */
export interface TaskRow extends DayTodo { someday?: boolean; doneAt?: string; /** 세부 파일(사진 · 프롬프트)이 붙어 폴더를 못 옮긴다 */ note?: boolean }
export interface TaskFolder { id: string; name: string; group: string; open: number; done: number }
export interface TasksData {
  day: string
  /** 열린 줄 전부와 한 달 안에 끝낸 줄 */
  todos: TaskRow[]
  proposals: DayProposal[]
  folders: TaskFolder[]
  /** 시간표가 보는 날들의 일정 */
  days: { day: string; events: CalEvent[] }[]
  cal: Omit<TodayData['cal'], 'events'>
}
export const LISTS = ['inbox', 'today', 'soon', 'any', 'someday', 'done'] as const
export type ListKey = (typeof LISTS)[number]
export const LIST_NAME: Record<ListKey, string> = { inbox: '인박스', today: '오늘', soon: '예정', any: '언제든', someday: '언젠가', done: '완료한 일' }
export const isList = (k: string): k is ListKey => (LISTS as readonly string[]).includes(k)

type When = Pick<TaskRow, 'done' | 'someday' | 'sched' | 'due'>
/** 목록에 서는 날 — 할 날이 마감을 이긴다 */
export const whenOf = (t: Pick<TaskRow, 'sched' | 'due'>): string | undefined => t.sched ?? t.due
export function bucketOf(t: When, day: string): 'today' | 'soon' | 'any' | 'someday' | 'done' {
  if (t.done) return 'done'
  if (t.someday) return 'someday'
  const w = whenOf(t)
  return !w ? 'any' : w <= day ? 'today' : 'soon'
}
export const isLate = (t: When, day: string): boolean => bucketOf(t, day) === 'today' && whenOf(t)! < day
/** 이 목록에 서는가. `list` 는 목록 이름이거나 폴더 id */
export function inList(t: TaskRow, list: string, day: string): boolean {
  if (list === 'inbox') return t.botId === INBOX_ID && !t.done && !t.someday
  if (list === 'any') return bucketOf(t, day) === 'any' && t.botId !== INBOX_ID
  return isList(list) ? bucketOf(t, day) === list : t.botId === list
}
export interface Counts { inbox: number; today: number; late: number; soon: number; any: number; someday: number }
export function countsOf(todos: TaskRow[], day: string): Counts {
  const c: Counts = { inbox: 0, today: 0, late: 0, soon: 0, any: 0, someday: 0 }
  for (const t of todos) {
    if (inList(t, 'inbox', day)) c.inbox++
    const b = bucketOf(t, day)
    if (b === 'today') { if (isLate(t, day)) c.late++; else c.today++ } else if (b === 'soon') c.soon++; else if (b === 'someday') c.someday++; else if (inList(t, 'any', day)) c.any++
  }
  return c
}

export interface TaskSec { key: string; title: string; rows: TaskRow[] }
const byWhen = (a: TaskRow, b: TaskRow) => (whenOf(a) ?? '9999').localeCompare(whenOf(b) ?? '9999') || (a.at ?? 1440) - (b.at ?? 1440)
const groupBy = (rows: TaskRow[], key: (t: TaskRow) => string, title: (k: string, t: TaskRow) => string): TaskSec[] => {
  const m = new Map<string, TaskSec>(); for (const t of rows) { const k = key(t); const s = m.get(k) ?? { key: k, title: title(k, t), rows: [] }; s.rows.push(t); m.set(k, s) }
  return [...m.values()]
}
/** 앞날의 이름 — 내일 · 이레 안은 요일까지 · 그 뒤는 달로 묶는다 */
function soonKey(w: string, day: string): [string, string] {
  if (w === addDays(day, 1)) return [w, '내일']
  if (w <= addDays(day, 14)) return [w, dueText(w)]
  const y = Number(w.slice(0, 4)); return [w.slice(0, 7), `${y !== Number(day.slice(0, 4)) ? `${y}년 ` : ''}${Number(w.slice(5, 7))}월`]
}
/** 목록 하나를 묶음으로. 빈 묶음은 없다. «밀린 일» 은 여기 안 들어온다 — 화면이 한 줄로 접는다 */
export function sectionsOf(all: TaskRow[], list: string, day: string): TaskSec[] {
  const rows = all.filter((t) => inList(t, list, day)); const keep = (s: TaskSec[]) => s.filter((x) => x.rows.length)
  const weekEnd = addDays(day, 6 - new Date(`${day}T12:00`).getDay()), loose = (l: TaskRow[]) => looseOf(l) as TaskRow[]
  if (list === 'today') {
    const now = rows.filter((t) => !isLate(t, day)), week = all.filter((t) => bucketOf(t, day) === 'soon' && whenOf(t)! <= weekEnd).sort(byWhen)
    const on = (t: TaskRow) => t.sched === day && t.at !== undefined
    return keep([{ key: 'loose', title: '시간을 안 정한 일', rows: loose(now.filter((t) => !on(t))) }, { key: 'timed', title: '시간을 정한 일', rows: timedOf(now.filter(on)) as TaskRow[] }, { key: 'week', title: '이번 주에 할 일', rows: week }])
  }
  if (list === 'soon') return groupBy([...rows].sort(byWhen), (t) => soonKey(whenOf(t)!, day)[0], (_, t) => soonKey(whenOf(t)!, day)[1])
  if (list === 'any' || list === 'someday') return groupBy(rows, (t) => t.botId, (_, t) => t.folder)
  if (list === 'done') return groupBy([...rows].sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')), (t) => t.doneAt ?? '', (k) => (k === day ? '오늘' : k === addDays(day, -1) ? '어제' : k ? dueText(k) : '날짜 없음'))
  if (list === 'inbox') return keep([{ key: 'inbox', title: '', rows: [...rows].sort((a, b) => a.line - b.line) }])
  const at = (k: ReturnType<typeof bucketOf>) => rows.filter((t) => bucketOf(t, day) === k)
  return keep([{ key: 'today', title: '오늘까지', rows: at('today').sort(byWhen) }, { key: 'soon', title: '예정', rows: at('soon').sort(byWhen) }, { key: 'any', title: '언제든', rows: at('any') }, { key: 'someday', title: '언젠가', rows: at('someday') }, { key: 'done', title: '끝낸 일', rows: at('done').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')) }])
}
/** UN · 폴더의 할 일 칸 — 날짜가 있는 열린 일만 오늘(밀린 것까지) · 이번 주 · 그 뒤로 묶는다. 날짜 없는 일은 파일의 절에 그대로 둔다 */
export type DatedItem = { t: TodoItem; /** 문서에 적은 일이면 그 문서 */ rel?: string }
export const isDated = (t: TodoItem): boolean => !t.done && !t.proposed && !t.someday && !!(t.sched ?? t.due)
export function dayGroups(rows: DatedItem[], day: string): { key: 'today' | 'week' | 'later'; title: string; rows: DatedItem[] }[] {
  const weekEnd = addDays(day, 6 - new Date(`${day}T12:00`).getDay()), w = (x: DatedItem) => (x.t.sched ?? x.t.due)!
  const at = (x: DatedItem) => (x.t.sched ? toMin(x.t.at) : undefined) ?? 1440
  const on = rows.filter((x) => isDated(x.t)).sort((a, b) => w(a).localeCompare(w(b)) || at(a) - at(b))
  return ([['today', '오늘', (d: string) => d <= day], ['week', '이번 주', (d: string) => d > day && d <= weekEnd], ['later', '그 뒤', (d: string) => d > day && d > weekEnd]] as const)
    .map(([key, title, is]) => ({ key, title, rows: on.filter((x) => is(w(x))) })).filter((g) => g.rows.length)
}
/** 찾기 — 띄어쓴 낱말이 제목 · 설명 · 폴더에 모두 있는 것. 열린 것이 먼저 */
export function findTasks(todos: TaskRow[], q: string): TaskRow[] {
  const w = q.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return []
  return todos.filter((t) => { const s = `${t.title} ${t.desc} ${t.folder}`.normalize('NFC').toLowerCase(); return w.every((x) => s.includes(x)) }).sort((a, b) => Number(a.done) - Number(b.done) || byWhen(a, b))
}

/** 줄 하나 → 이 화면의 모양. 시각은 그 줄의 할 날의 시각이다(«오늘» 화면과 달리 오늘이 아니어도 읽는다) */
export function toTaskRow(base: DayTodo, t: TodoItem): TaskRow {
  const { wasAt: _w, ...b } = base; const at = t.sched ? toMin(t.at) : undefined
  return { ...b, ...(at !== undefined ? { at } : {}), ...(t.someday ? { someday: true } : {}), ...(t.doneAt ? { doneAt: t.doneAt } : {}), ...(t.note ? { note: true } : {}) }
}
/** 그날 하루의 모양 — 시간표 한 줄과 «시간 잡기» 가 «오늘» 화면과 같은 셈을 쓰게 */
export function dayOf(d: TasksData, day: string): TodayData {
  return { day, todos: d.todos.filter((t) => t.sched === day), near: [], proposals: [], habits: [], cal: { ...d.cal, events: d.days.find((x) => x.day === day)?.events ?? [] } }
}
/** 일요일부터 이레 — 목업과 같다 */
export function weekOf(day: string): string[] { const w = new Date(`${day}T12:00`).getDay(); return Array.from({ length: 7 }, (_, i) => addDays(day, i - w)) }
/** 시간표 머리 — «2026년 12월», 달이 걸치면 «2026년 12월 – 1월» */
export function spanTitle(days: string[]): string {
  const [y, m] = days[0].split('-').map(Number), [y2, m2] = days[days.length - 1].split('-').map(Number)
  return `${y}년 ${m}월${m === m2 ? '' : ` – ${y2 !== y ? `${y2}년 ` : ''}${m2}월`}`
}
