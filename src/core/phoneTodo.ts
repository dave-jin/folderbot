import { INBOX_ID, addDays, type CalEvent, type DayTodo } from './day'
import { bucketOf, byWhen, isLate, whenOf, type TaskRow } from './tasks'

/**
 * PT · 폰의 할 일이 쓰는 셈 (2026-12-28 · 기획 `01_기획/2026-12-28_기획_폰-할일-다시-그리기.md`)
 * 화면(`PhoneTodo.tsx`)은 그리기만 한다. 무엇이 «지금» 이고 무엇을 정리해야 하는지는 여기서 정한다.
 */
export interface Block { id: string; title: string; from: number; to: number; /** 캘린더 일정인가 */ ev: boolean }
/** 하루에 시각이 정해진 것 — 캘린더 일정(«한가함» 은 뺀다)과 시각을 정한 할 일. 구글에 넣은 할 일이 일정으로 한 번 더 서지 않게 호스트가 이미 뺀 자료를 받는다 */
export function blocksOf(todos: DayTodo[], events: CalEvent[]): Block[] {
  return [
    ...events.filter((e) => !e.allDay && !e.free && e.to > e.from).map((e) => ({ id: `e:${e.id}`, title: e.title, from: e.from, to: e.to, ev: true })),
    ...todos.filter((t) => !t.done && t.at !== undefined).map((t) => ({ id: `t:${t.botId}:${t.line}`, title: t.title, from: t.at!, to: t.at! + t.min, ev: false }))
  ].sort((a, b) => a.from - b.from || a.to - b.to)
}
/** 지금 어떤 틈에 있나 — 하는 중 · 다음 것까지 빈 시간 · 뒤에 아무것도 없음 */
export type Gap = { k: 'busy'; title: string; to: number } | { k: 'free'; min: number; title: string; at: number } | { k: 'clear'; any: boolean }
export function gapOf(l: Block[], now: number): Gap {
  const on = l.filter((b) => b.from <= now && now < b.to).sort((a, b) => b.to - a.to)[0]; if (on) return { k: 'busy', title: on.title, to: on.to }
  const next = l.find((b) => b.from > now); return next ? { k: 'free', min: next.from - now, title: next.title, at: next.from } : { k: 'clear', any: l.length > 0 }
}
/** 하루 띠가 보이는 시각 — 9시부터 21시까지. 더 이르거나 늦은 것이 있으면 세 시간씩 넓힌다 */
export function spanOf(l: Block[]): { from: number; to: number } {
  let from = 540, to = 1260
  for (const b of l) { while (b.from < from && from > 0) from -= 180; while (b.to > to && to < 1440) to += 180 }
  return { from: Math.max(0, from), to: Math.min(1440, to) }
}
/** 말로 하는 시각 — 14:00 은 «14시», 14:30 은 «14시 30분» */
export const clockWord = (m: number): string => `${Math.floor(m / 60)}시${m % 60 ? ` ${m % 60}분` : ''}`

/** 하나씩 정할 것 — 밀린 일 먼저, 그다음 아직 날짜가 없는 인박스 */
export function tidyList(todos: TaskRow[], day: string, only?: 'late'): TaskRow[] {
  const late = todos.filter((t) => isLate(t, day)).sort(byWhen)
  return only ? late : [...late, ...todos.filter((t) => t.botId === INBOX_ID && bucketOf(t, day) === 'any')]
}
/** 오늘 고른 일이 없을 때 권하는 것 — 앞뒤로 날짜가 가까운 일부터(오래 밀린 일이 늘 앞자리를 차지하지 않게), 모자라면 중요 표시한 일 */
export function nearPicks(todos: TaskRow[], day: string, n = 3): TaskRow[] {
  const far = (t: TaskRow) => Math.abs(Date.parse(whenOf(t)!) - Date.parse(day)), l = todos.filter((t) => bucketOf(t, day) === 'soon' || isLate(t, day)).sort((a, b) => far(a) - far(b) || Number(!!b.due) - Number(!!a.due) || byWhen(a, b))
  return [...l, ...todos.filter((t) => t.flag && bucketOf(t, day) === 'any')].slice(0, n)
}
/** 폴더 묶음에서 가장 가까운 날 — 접은 채로도 급한 것이 보이게. 날짜를 정한 일은 폴더 묶음이 아니라 «날짜를 정한 일» 에 서므로 전체에서 센다 */
export function nextIn(todos: TaskRow[], botId: string, day: string): string | undefined {
  return todos.filter((t) => t.botId === botId && bucketOf(t, day) === 'soon').map((t) => whenOf(t)!).sort()[0]
}
/** 날짜 창의 달력 — 이번 주 월요일부터 세 주 */
export function threeWeeks(day: string): string[] { const w = (new Date(`${day}T12:00`).getDay() + 6) % 7; return Array.from({ length: 21 }, (_, i) => addDays(day, i - w)) }
/** 이번 주 토요일. 오늘이 토요일이거나 일요일이면 다음 토요일 */
export function saturday(day: string): string { const w = new Date(`${day}T12:00`).getDay(); return addDays(day, w === 6 ? 7 : 6 - w) }
/** 날짜 창의 큰 단추 넷 — 금요일에는 «내일» 이 토요일이라 일요일을, 일요일에는 다음 주가 내일이라 이레 뒤를 준다 */
export function quickDays(day: string): (readonly [string, string])[] {
  const w = new Date(`${day}T12:00`).getDay(), sat = saturday(day)
  return [['오늘', day], ['내일', addDays(day, 1)], w === 5 ? ['일요일', addDays(day, 2)] : ['토요일', sat], ['다음 주', w === 0 ? addDays(day, 7) : threeWeeks(day)[7]]]
}
/** 하나씩 정할 때 앞에 적는 까닭 — 왜 이 일이 여기 있나 */
export function tidyWhy(t: TaskRow, day: string, text: (d: string) => string): string {
  return isLate(t, day) ? (t.sched && t.sched < day ? `${text(t.sched)}에 하기로 했던 일이에요` : `${text(t.due!)}이 마감이었어요`) : '프로젝트 없이 적어 둔 일이에요'
}
