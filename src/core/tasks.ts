import { INBOX_ID, addDays, timedOf, toMin, type CalEvent, type DayProposal, type DayTodo, type TodayData } from './day'
import { baseSection } from './todo'
import type { TodoItem } from './types'

export { baseSection }

/**
 * «할 일» 화면의 셈 (TS · 2026-12-25 Dave «할 일 관리 화면이 따로 있어야 된다» · 승인 목업 `03_디자인/2026-12-25_할일-타임박싱-목업`)
 *
 * 할 일의 정본은 그대로 폴더마다의 todo.md 다. 여기서는 모은 줄을 목록으로 가르기만 한다.
 * - 목록이 갈리는 기준: 할 날(없으면 마감)이 오늘이거나 지났으면 «오늘», 앞날이면 «예정», 날짜가 없으면 «언제든», 나중으로 미뤘으면 «언젠가».
 *   폴더를 안 정한 줄은 날짜와 상관없이 «인박스» 에도 선다(날짜를 줬다고 폴더를 정한 것은 아니다).
 * - «밀린 일» 은 할 날이나 마감이 오늘보다 앞인 것이다. 빨간 줄로 쌓지 않고 한 줄로 접는다.
 */
/** 세부 파일에 있는 것 — 줄의 작은 아이콘이 된다 */
export interface TaskHas { text?: boolean; links?: number; files?: number }
export interface TaskRow extends DayTodo {
  someday?: boolean; doneAt?: string
  /** TD · 중요 · 태그 · 섹션(todo.md 의 `## 제목`, 없으면 안 온다) · 세부 파일에 있는 것 */
  flag?: boolean; tags?: string[]; section?: string; has?: TaskHas
}
export interface TaskFolder { id: string; name: string; group: string; open: number; done: number; /** 섹션 이름들 — 파일에 적힌 차례 */ sections?: string[] }
/** TD · 할 일 하나를 다 읽은 것 */
export interface TaskFile { /** 폴더 기준 경로 */ rel: string; name: string; /** 우리가 복사해 둔 사본 */ own: boolean; image?: boolean; size?: number; gone?: boolean; dir?: boolean }
export interface TaskDetail {
  title: string; line: number
  /** 볼트에서 본 그 폴더의 자리 — 인박스는 봇이 없어 볼트 기준으로 연다 */
  base: string
  body: string; first: string; min: number | null
  past: { when: string; text: string }[]
  links: { url: string; title: string }[]
  files: TaskFile[]
  prompt: string; flag: boolean; tags: string[]; section: string; sections: string[]; due?: string
}
/** 고친 칸만 */
export interface TaskPatch { name?: string; body?: string; first?: string; min?: number | null; due?: string | null; flag?: boolean; tags?: string[]; links?: { url: string; title: string }[]; files?: string[] }
export interface TasksData {
  day: string
  /** 열린 줄 전부와 한 달 안에 끝낸 줄 */
  todos: TaskRow[]
  proposals: DayProposal[]
  folders: TaskFolder[]
  /** 인박스의 섹션 */
  inboxSections?: string[]
  /** 시간표가 보는 날들의 일정 */
  days: { day: string; events: CalEvent[] }[]
  cal: Omit<TodayData['cal'], 'events'>
}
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
interface TaskSec { key: string; title: string; rows: TaskRow[] }
export const byWhen = (a: TaskRow, b: TaskRow) => (whenOf(a) ?? '9999').localeCompare(whenOf(b) ?? '9999') || (a.at ?? 1440) - (b.at ?? 1440)
const groupBy = (rows: TaskRow[], key: (t: TaskRow) => string, title: (k: string, t: TaskRow) => string): TaskSec[] => {
  const m = new Map<string, TaskSec>(); for (const t of rows) { const k = key(t); const s = m.get(k) ?? { key: k, title: title(k, t), rows: [] }; s.rows.push(t); m.set(k, s) }
  return [...m.values()]
}
/**
 * PL · 플래너 (2026-12-26 Dave «전체 할일을 한곳에서 정리하고 매니징 하는 1개의 화면»)
 * «할 일» 한 줄기 — 인박스 → 밀린 일 → 날짜를 정한 일 → 폴더마다(날짜를 안 정한 일) → 완료한 일. 빈 묶음은 없다.
 * 오늘 하기로 한 일은 옆의 «오늘» 칸에, 언젠가로 미룬 일은 «언젠가» 탭(`somedayGroups`)에 있으니 여기 안 선다 — 찾을 때(`find`)만 저마다 한 묶음으로 보인다.
 * 폴더 차례는 왼쪽 목록과 같다(`order`). 거기 없는 폴더는 뒤에 읽은 차례로.
 */
export interface PlanGroup { key: string; kind: 'inbox' | 'late' | 'today' | 'dated' | 'folder' | 'someday' | 'done'; title: string; botId?: string; rows: TaskRow[] }
const foldersOf = (l: TaskRow[], order: string[], pre: string): PlanGroup[] => {
  const rank = new Map(order.map((id, i) => [id, i]))
  return groupBy(l.filter((t) => t.botId !== INBOX_ID), (t) => t.botId, (_, t) => t.folder).map((g, i) => ({ g, n: rank.get(g.key) ?? order.length + i })).sort((a, b) => a.n - b.n).map(({ g }) => ({ key: pre + g.key, kind: 'folder', title: g.title, botId: g.key, rows: g.rows }))
}
/** SD · «언젠가» 탭 — 미룬 일만, 인박스 먼저 그다음 폴더마다. 접고 편 것은 할 일 쪽과 따로 기억한다(`s:`) */
export function somedayGroups(todos: TaskRow[], day: string, order: string[]): PlanGroup[] {
  const l = todos.filter((t) => bucketOf(t, day) === 'someday'), inbox = l.filter((t) => t.botId === INBOX_ID)
  return [...(inbox.length ? [{ key: 's:inbox', kind: 'inbox' as const, title: '프로젝트 없음', rows: inbox }] : []), ...foldersOf(l, order, 's:')]
}
export function planGroups(todos: TaskRow[], day: string, order: string[], find = false): PlanGroup[] {
  const at = (k: ReturnType<typeof bucketOf>) => todos.filter((t) => bucketOf(t, day) === k), today = at('today'), any = at('any')
  const out: PlanGroup[] = [
    { key: 'inbox', kind: 'inbox', title: '프로젝트 없음', rows: any.filter((t) => t.botId === INBOX_ID) },
    ...(find ? [{ key: 'today', kind: 'today' as const, title: '오늘', rows: today.filter((t) => !isLate(t, day)).sort(byWhen) }] : []),
    { key: 'late', kind: 'late', title: '밀린 일', rows: today.filter((t) => isLate(t, day)).sort(byWhen) },
    { key: 'dated', kind: 'dated', title: '날짜를 정한 일', rows: at('soon').sort(byWhen) },
    ...foldersOf(any, order, 'f:'),
    ...(find ? [{ key: 'someday', kind: 'someday' as const, title: '언젠가', rows: at('someday') }] : []),
    { key: 'done', kind: 'done', title: '완료한 일', rows: at('done').sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')) }
  ]
  return out.filter((g) => g.rows.length)
}
/** «오늘» 칸 — 밀린 일은 따로 접고, 시각을 안 정한 일과 정한 일을 가른다. 오늘 끝낸 것은 줄을 그어 남긴다. 수와 시간은 남은 것만(밀린 일은 뺀다) */
export function todayParts(todos: TaskRow[], day: string): { late: TaskRow[]; loose: TaskRow[]; timed: TaskRow[]; left: number; min: number } {
  const fin = (t: TaskRow) => t.done && t.doneAt === day && !!whenOf(t) && whenOf(t)! <= day, late = todos.filter((t) => isLate(t, day)).sort(byWhen)
  const mine = todos.filter((t) => fin(t) || (bucketOf(t, day) === 'today' && !isLate(t, day))), on = (t: TaskRow) => t.sched === day && t.at !== undefined, open = mine.filter((t) => !t.done)
  return { late, loose: [...mine.filter((t) => !on(t))].sort((a, b) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999')), timed: timedOf(mine.filter(on)) as TaskRow[], left: open.length, min: open.reduce((n, t) => n + t.min, 0) }
}
/** 왼쪽 목록의 숫자 — 플래너의 «N개» 와 같은 셈 */
export const todayLeft = (d: Pick<TodayData, 'todos' | 'day'> | null): number => (d ? d.todos.filter((t) => !t.done && !isLate(t, d.day)).length : 0)
/** 화면에서 한 줄을 가리키는 이름 — 같은 폴더에 같은 제목이 둘이면 뒤엣것에 번호를 붙인다(줄 번호는 밀려서 못 쓴다) */
export function idsOf(todos: TaskRow[]): Map<TaskRow, string> {
  const seen = new Map<string, number>(), out = new Map<TaskRow, string>()
  for (const t of todos) { const k = `${t.botId}|${t.rel ? `${t.rel}|` : ''}${t.title}`, n = seen.get(k) ?? 0; seen.set(k, n + 1); out.set(t, n ? `${k}:${n}` : k) }
  return out
}
export const namedSections = (secs?: string[]): string[] => (secs ?? []).filter((n) => n !== baseSection(secs))
/** 섹션마다 묶는다 — 첫 묶음은 섹션 없는 일. 빈 섹션도 남는다(만들자마자 보여야 한다) */
export function bySection(rows: TaskRow[], secs?: string[]): { name: string; rows: TaskRow[] }[] {
  const names = namedSections(secs), at = (t: TaskRow) => (t.section && names.includes(t.section) ? t.section : '')
  return ['', ...names].map((name) => ({ name, rows: rows.filter((t) => at(t) === name) }))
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
  return todos.filter((t) => { const s = `${t.title} ${t.desc} ${t.folder} ${t.section ?? ''} ${(t.tags ?? []).map((v) => `#${v}`).join(' ')}`.normalize('NFC').toLowerCase(); return w.every((x) => s.includes(x)) }).sort((a, b) => Number(a.done) - Number(b.done) || byWhen(a, b))
}

/** 줄 하나 → 이 화면의 모양. 시각은 그 줄의 할 날의 시각이다(«오늘» 화면과 달리 오늘이 아니어도 읽는다) */
export function toTaskRow(base: DayTodo, t: TodoItem, x: { section?: string; has?: TaskHas } = {}): TaskRow {
  const { wasAt: _w, ...b } = base; const at = t.sched ? toMin(t.at) : undefined
  return { ...b, ...(at !== undefined ? { at } : {}), ...(t.someday ? { someday: true } : {}), ...(t.doneAt ? { doneAt: t.doneAt } : {}), ...(t.flag ? { flag: true } : {}), ...(t.tags ? { tags: t.tags } : {}), ...(x.section ? { section: x.section } : {}), ...(x.has ? { has: x.has } : {}) }
}
/** 그날 하루의 모양 — 시간표 한 줄과 «시간 잡기» 가 «오늘» 화면과 같은 셈을 쓰게 */
export function dayOf(d: TasksData, day: string): TodayData {
  return { day, todos: d.todos.filter((t) => t.sched === day), near: [], proposals: [], habits: [], cal: { ...d.cal, events: d.days.find((x) => x.day === day)?.events ?? [] } }
}
/** 일요일부터 이레 — 목업과 같다 */
export function weekOf(day: string): string[] { const w = new Date(`${day}T12:00`).getDay(); return Array.from({ length: 7 }, (_, i) => addDays(day, i - w)) }
/** EV · 한 달 보기의 칸들 — 그 달 첫날이 든 주의 일요일부터 마지막 날이 든 주의 토요일까지(28 · 35 · 42) */
export function monthOf(day: string): string[] {
  const [y, m] = day.split('-').map(Number), first = `${day.slice(0, 7)}-01`, from = weekOf(first)[0], n = Math.ceil((new Date(`${first}T12:00`).getDay() + new Date(y, m, 0).getDate()) / 7) * 7
  return Array.from({ length: n }, (_, i) => addDays(from, i))
}
/** 다음 달 · 앞 달의 첫날 */
export function monthStep(day: string, by: 1 | -1): string { const [y, m] = day.split('-').map(Number), t = y * 12 + m - 1 + by; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01` }
/** 시간표 머리 — «2026년 12월», 달이 걸치면 «2026년 12월 – 1월» */
export function spanTitle(days: string[]): string {
  const [y, m] = days[0].split('-').map(Number), [y2, m2] = days[days.length - 1].split('-').map(Number)
  return `${y}년 ${m}월${m === m2 ? '' : ` – ${y2 !== y ? `${y2}년 ` : ''}${m2}월`}`
}
