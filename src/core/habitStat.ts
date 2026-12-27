import { addYmd, byDay, dateOf, isDue, isOff, logsOf, periodStart, schedOn, viewOn, weekStart, ymdOf, type DayLog, type Habit, type HabitLog, type HabitView } from './habit'

/**
 * 습관의 달성률 (HB · 2026-12-27 · 기획 5-3 «달성률을 세는 법»)
 *
 * - 달성률 = 한 날 ÷ 하기로 한 날. 쉬는 날 · 시작 전 · 끝난 뒤는 빼고, **오늘은 하루가 끝나야 센다.** 주 · 달 목표는 «채운 주(달) ÷ 지난 주(달)».
 * - 안 한 날은 빈칸이다. «실패» 라는 말은 어디에도 없다.
 * - 연속은 하루 빠져도 이어지고 이틀 잇달아 빠지면 끊긴다. 이어지는 중일 때만 내놓는다.
 * - 목표를 바꿔도 지난 날은 그때의 목표로 센다(`schedOn`).
 */
/** 칸 하나 — `x` 한 날 · `s` 작게 한 날 · `p` 하다 만 날 · `q` 하기로 안 한 날에 조금 한 날(셈 밖) · `.` 빈 날 · `-` 셈 밖(쉬는 날 · 하기로 안 한 날) · `o` 오늘 아직 */
export type Cell = 'x' | 's' | 'p' | 'q' | '.' | '-' | 'o'
export interface Part { did: number; of: number }
export interface HabitStat {
  /** `cells` 의 첫날 — 열두 주 전 월요일. 오늘까지 한 글자에 하루 */
  start: string; cells: string
  /** 지난 28일(오늘은 뺀다)과 그 앞 28일 */
  last: Part; prev: Part
  /** 주 · 달 목표 — 지난 열두 주(여섯 달) 오래된 것부터. `x` 채움 · `.` 못 채움 · `-` 셈 밖 */
  spans?: string
  /** 이어지는 중인 날(주 · 달) 수 — 끊겼으면 0 */
  streak: number
  /** 열세 주 동안 한 날 */
  days: number
  /** 가장 자주 한 요일과 그 번수 */
  best?: { dow: number; n: number }
  /** 4주(2주) 넘게 비었고, 하기로 한 것을 두 번 넘게 잇달아 지나쳤다 — 한 달에 한 번 하는 습관은 두 달을 비워야 든다 */
  idle: boolean; lull: boolean
  off: boolean; ended: boolean
}
export type HabitRow = HabitView & { key: string; /** 오늘 하기로 한 날인가 */ on: boolean; stat: HabitStat }

const WEEKS = 13
/** 언제부터 세나 — 시작한 날, 없으면 첫 기록 */
export const born = (h: Habit, days: Map<string, DayLog>): string | undefined => { let first = h.from; if (!first) for (const [d, x] of days) if ((x.n > 0 || x.small) && (!first || d < first)) first = d; return first }

function cellOf(h: Habit, x: DayLog | undefined, day: string, today: string): Cell {
  const s = schedOn(h, day), n = x?.n ?? 0
  if (s.per !== 'day' ? n > 0 : n >= s.goal) return 'x'
  if (x?.small) return 's'
  if (!isDue(h, day)) return n > 0 ? 'q' : '-'
  if (n > 0) return 'p'
  return day === today ? 'o' : '.'
}
const part = (cells: Cell[]): Part => ({ did: cells.filter((c) => c === 'x' || c === 's').length, of: cells.filter((c) => c !== '-' && c !== 'q').length })
/** 하루 빠짐은 봐주고 잇달아 두 번 빠지면 끊는다 — 뒤에서부터 센다 */
function chain(cells: Cell[]): number {
  let n = 0, miss = 0
  for (let i = cells.length - 1; i >= 0; i--) { const c = cells[i]; if (c === '-' || c === 'q' || c === 'o') continue; if (c === 'x' || c === 's') { n++; miss = 0 } else if (++miss > 1) break }
  return n
}

/** 모두 채워서 끝난 날 */
const fullOn = (h: Habit, days: Map<string, DayLog>): string | undefined => { if (!h.total) return undefined; let sum = 0; for (const [d, x] of [...days].sort(([a], [b]) => a.localeCompare(b))) { sum += x.n; if (sum >= h.total) return d } return undefined }
/** 끝난 습관이면 하던 마지막 날 */
export function endedOn(h: Habit, logs: HabitLog[], today: string): string | undefined { const f = fullOn(h, byDay(logsOf(h, logs))); return h.until && h.until < today ? h.until : f && f < today ? f : undefined }

export function statOf(h: Habit, logs: HabitLog[], today: string): HabitStat {
  const days = byDay(logsOf(h, logs)), first = born(h, days), start = addYmd(weekStart(today), -7 * (WEEKS - 1))
  const filled = fullOn(h, days)
  // 주 목표이던 때의 빈 날은 하루 목표로 치면 «하기로 한 날» 이 아니다
  const cell = (d: string): Cell => { const c = cellOf(h, days.get(d), d, today); if (c === '.' && h.per === 'day' && schedOn(h, d).per !== 'day') return '-'; return (c === '.' || c === 'o') && (!first ? d < today : d < first || !!(filled && d > filled)) ? '-' : c }
  const span = (from: string, to: string): Cell[] => { const out: Cell[] = []; for (let d = from; d <= to; d = addYmd(d, 1)) out.push(cell(d)); return out }
  const all = span(start, today), yest = addYmd(today, -1), done = (c: Cell) => c === 'x' || c === 's'
  const dow = [0, 0, 0, 0, 0, 0, 0]; all.forEach((c, i) => { if (done(c)) dow[dateOf(addYmd(start, i)).getDay()]++ })
  const top = Math.max(...dow), days28 = span(addYmd(today, -28), yest)
  const base = { start, cells: all.join(''), days: all.filter(done).length, ...(top > 1 ? { best: { dow: dow.indexOf(top), n: top } } : {}), off: isOff(h, today), ended: !!(h.until && today > h.until) || !!(filled && filled < today) }
  // 돌아온 지(시작 · 다시 시작 · 쉬기 끝) `n` 일이 넘도록 빈 날만 있고, 하기로 한 날을 둘 넘게 지나쳤나
  const quiet = (n: number): boolean => {
    if (base.off || base.ended || !first) return false
    for (let d = today, i = 0, miss = 0; i < 400 && d >= first && !isOff(h, d); d = addYmd(d, -1), i++) { const c = cell(d); if (done(c) || c === 'p' || c === 'q') return false; if (c === '.') miss++; if (i >= n && miss > 1) return true }
    return false
  }
  if (h.per === 'day') {
    const back: Cell[] = []; for (let d = today, n = 0; n < 400 && d >= (first ?? today); d = addYmd(d, -1), n++) back.unshift(cell(d))
    return { ...base, last: part(days28), prev: part(span(addYmd(today, -56), addYmd(today, -29))), streak: chain(back), idle: quiet(28), lull: quiet(14) }
  }
  // 주 · 달 목표 — 지난 열두 주(여섯 달)를 하나씩 본다
  const week = h.per === 'week', spans: Cell[] = []; let from = periodStart(h.per, today)
  const filledIn = (a: string, b: string): Cell => {
    const s = schedOn(h, b); if (s.per !== h.per) return '-'   // 그때는 다른 기간으로 세던 습관이다
    let n = 0; for (const [d, x] of days) if (d >= a && d <= b) n += x.n
    if (n >= s.goal) return 'x'
    if (!first || b < first || a < first || (h.until && a > h.until) || (filled && a > filled)) return '-'
    for (let d = a; d <= b; d = addYmd(d, 1)) if (!isOff(h, d)) return '.'
    return '-'
  }
  for (let i = 0; i < (week ? 12 : 6); i++) { const b = addYmd(from, -1), a = periodStart(h.per, b); spans.unshift(filledIn(a, b)); from = a }
  const near = week ? 4 : 3, now = filledIn(periodStart(h.per, today), today)
  const two = week || (now !== 'x' && spans.slice(-2).join('') === '..')
  return { ...base, last: part(spans.slice(-near)), prev: part(spans.slice(-2 * near, -near)), spans: spans.join(''), streak: chain([...spans, ...(now === 'x' ? [now] : [])]), idle: two && quiet(28), lull: two && quiet(14) }
}

/** 화면의 한 줄 — 오늘의 모습과 셈 */
export function rowOf(h: Habit, logs: HabitLog[], today: string): HabitRow {
  const days = byDay(logsOf(h, logs)), stat = statOf(h, logs, today), v = viewOn(h, days, today) ?? { ...h, value: 0, today: 0, small: false, done: false }
  return { ...v, key: h.id ?? h.name, on: isDue(h, today) && !stat.ended, stat }
}
/** 그날의 칸 */
export const cellAt = (s: HabitStat, day: string): Cell => { const i = Math.round((dateOf(day).getTime() - dateOf(s.start).getTime()) / 86_400_000); return (s.cells[i] as Cell | undefined) ?? '-' }

/**
 * 코치의 제안 — 한 주에 하나만. 두 주 동안 비어 있는 습관 가운데 전에 하던 것부터 하나를 고른다.
 * 줄이기는 분으로 재는 습관에만 있다. 답한 습관은 부른 쪽이 `asked` 로 넘긴다(그대로 두기 = 네 주 뒤에 다시).
 */
export function suggestOf(rows: HabitRow[], today: string, asked: Record<string, string>): { key: string; name: string; since?: string; cut?: number } | null {
  const lately = Object.values(asked).some((d) => d > addYmd(today, -7)); if (lately) return null
  const cand = rows.filter((r) => r.stat.lull && r.from !== undefined && !((asked[r.key] ?? asked[r.name]) > addYmd(today, -28)))
  const lastDay = (r: HabitRow): string | undefined => { const i = Math.max(r.stat.cells.lastIndexOf('x'), r.stat.cells.lastIndexOf('s')); return i < 0 ? undefined : addYmd(r.stat.start, i) }
  // 전에 하던 것부터 — 그중 분으로 재는 것(줄일 수 있는 것)을 먼저
  const [r] = cand.sort((a, b) => Number(b.unit === 'min') - Number(a.unit === 'min') || (lastDay(b) ?? '').localeCompare(lastDay(a) ?? '')); if (!r) return null
  const d = lastDay(r); return { key: r.key, name: r.name, ...(d ? { since: d } : {}), ...(r.unit === 'min' && r.per === 'day' && r.goal > 5 ? { cut: 5 } : {}) }
}
export { ymdOf }
