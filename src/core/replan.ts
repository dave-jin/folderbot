import { SNAP, addDays, type CalEvent, type Span } from './day'

/**
 * 밀린 일 다시 잡기의 셈 (RL · 2026-12-26 Dave «끝내지 못한 일들은 하루에 두 번 오케스트레이터가 싱크를 할 때 루틴에서 재배치되어야 되거든»)
 * 기획 `01_기획/2026-12-26_기획_Akiflow-완전-전환.md` §4. 파일도 캘린더도 부르지 않는다 — 어디로 옮길지만 정한다.
 *
 * - 옮기는 것: 할 날(없으면 마감)이 지난 일과, 오늘 시각을 정했는데 그 시각이 지나도록 안 끝난 일. 앞으로 올 일과 «언젠가» 는 안 건드린다.
 * - 차례: 마감이 가까운 일 → 중요 표시한 일 → 오래 밀린 일. 하루 몫(`cap`)이 차면 다음 날로 넘긴다.
 * - 시각은 전에 시각이 있었거나 걸리는 시간을 적은 일에만 준다. 나머지는 날만 준다.
 * - 세 번 옮겼는데 또 밀렸으면 더 옮기지 않고 사람에게 묻는다.
 */
export interface PlanRule {
  /** 하루에 일을 넣는 시간 */
  from: number; to: number
  /** 일을 안 넣는 요일(일=0)과 날들 */
  off: number[]; away: { from: string; to: string }[]
  /** 장소가 있는 일정 앞뒤로 비울 분 */
  ride: number
  /** 하루에 넣는 할 일의 몫(분) */
  cap: number
  /** 며칠 앞까지 */
  days: number
}
export const PLAN_RULE: PlanRule = { from: 9 * 60, to: 19 * 60, off: [0, 6], away: [], ride: 60, cap: 240, days: 14 }
export const ASK_AT = 3
export interface Late { key: string; title: string; min: number; /** 걸리는 시간을 적었거나 시각이 있던 일 */ timed: boolean; sched?: string; at?: number; due?: string; flag?: boolean; /** 여기서 옮긴 횟수 */ n: number }
export interface Fixed { day: string; at?: number; min: number }
export interface Move { key: string; day: string; at?: number }
export interface PlanOut { moves: Move[]; ask: string[]; /** 자리를 못 찾은 것 — 그대로 둔다 */ full: string[] }

/** 밀렸나 — 오늘 것은 끝날 시각이 지났을 때만 */
export function isMissed(t: { sched?: string; due?: string; at?: number; min: number }, today: string, now: number): boolean {
  const w = t.sched ?? t.due; if (!w) return false
  return w < today || (t.sched === today && t.at !== undefined && t.at + t.min <= now)
}
/** 그날 못 쓰는 시간 — 장소가 있는 일정은 오가는 시간까지 */
export function blocked(events: CalEvent[], ride: number): Span[] { return events.filter((e) => !e.allDay && !e.free).map((e) => ({ from: e.from - (e.site ? ride : 0), to: e.to + (e.site ? ride : 0) })) }
const wd = (day: string) => new Date(`${day}T12:00`).getDay()
export function planLate(a: { late: Late[]; fixed: Fixed[]; events: Map<string, CalEvent[]>; today: string; now: number; rule: PlanRule }): PlanOut {
  const { rule, today } = a, out: PlanOut = { moves: [], ask: [], full: [] }, days = Array.from({ length: rule.days }, (_, i) => addDays(today, i))
  const busy = new Map<string, Span[]>(), load = new Map<string, number>()
  for (const d of days) { busy.set(d, blocked(a.events.get(d) ?? [], rule.ride)); load.set(d, 0) }
  for (const f of a.fixed) { if (!load.has(f.day)) continue; load.set(f.day, load.get(f.day)! + f.min); if (f.at !== undefined) busy.get(f.day)!.push({ from: f.at, to: f.at + f.min }) }
  const rest = (d: string) => rule.off.includes(wd(d)) || rule.away.some((w) => w.from <= d && d <= w.to) || (a.events.get(d) ?? []).some((e) => e.allDay && !e.free)
  const slot = (d: string, min: number): number | null => { const l = busy.get(d)!; for (let m = Math.max(rule.from, d === today ? Math.ceil((a.now + 1) / SNAP) * SNAP : 0); m + min <= rule.to; m += SNAP) if (!l.some((b) => m < b.to && b.from < m + min)) return m; return null }
  const soon = (t: Late) => (t.due && t.due <= addDays(today, 7) ? t.due : '9999')
  for (const t of [...a.late].sort((x, y) => soon(x).localeCompare(soon(y)) || Number(!!y.flag) - Number(!!x.flag) || (x.sched ?? x.due!).localeCompare(y.sched ?? y.due!))) {
    if (t.n >= ASK_AT) { out.ask.push(t.key); continue }
    const min = Math.min(t.min, rule.to - rule.from), end = t.due && t.due >= today ? t.due : undefined, by = end ? days.filter((d) => d <= end) : days
    // 마감 안에 쉬지 않는 날이 없으면 쉬는 날이라도 — 마감을 넘기는 것보다 낫다. 이미 지난 마감은 되는 대로 빨리
    const open = by.filter((d) => !rest(d)), can = open.length ? open : end ? by : []
    const fits = (d: string, full: boolean) => (full || load.get(d) === 0 || load.get(d)! + min <= rule.cap) && (!t.timed || slot(d, min) !== null) && (d !== today || t.timed || a.now < rule.to - 60)
    const day = can.find((d) => fits(d, false)) ?? (end ? can.find((d) => fits(d, true)) ?? can[can.length - 1] : undefined)
    if (!day) { out.full.push(t.key); continue }
    const at = t.timed ? slot(day, min) ?? undefined : undefined
    load.set(day, load.get(day)! + min); if (at !== undefined) busy.get(day)!.push({ from: at, to: at + min })
    out.moves.push({ key: t.key, day, ...(at !== undefined ? { at } : {}) })
  }
  return out
}

// ── 사람이 고치는 규칙 — `<볼트>/.folderbot/plan.md` ──
const num = (s: string): number => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0) }
/** 못 읽은 줄은 넘어간다 — 규칙 한 줄이 틀렸다고 재배치가 멈추지 않게. 기본값이 남는다 */
export function readPlanRule(md: string): PlanRule {
  const r: PlanRule = { ...PLAN_RULE, away: [] }
  for (const l of md.split(/\r?\n/)) {
    const s = l.replace(/^\s*-\s*/, '').trim(); let m: RegExpExecArray | null
    if (!/^\s*-/.test(l)) continue
    if ((m = /^일하는 시간\s*:?\s*(\d{1,2}(?::\d\d)?)\s*[–~-]\s*(\d{1,2}(?::\d\d)?)/.exec(s))) { const a = num(m[1]), b = num(m[2]); if (b - a >= 60 && b <= 1440) { r.from = a; r.to = b } }
    else if ((m = /^쉬는 요일\s*:?\s*(.*)$/.exec(s))) r.off = [...new Set([...m[1].replace(/요일/g, '')].map((c) => '일월화수목금토'.indexOf(c)).filter((i) => i >= 0))].sort((a, b) => a - b)
    else if ((m = /^쉬는 날\s*:?\s*(\d{4}-\d\d-\d\d)(?:\s*[–~]\s*(\d{4}-\d\d-\d\d))?/.exec(s))) { if (!m[2] || m[2] >= m[1]) r.away.push({ from: m[1], to: m[2] ?? m[1] }) }
    else if ((m = /^이동 시간\s*:?\s*(\d{1,3})\s*분/.exec(s))) r.ride = Math.min(240, Number(m[1]))
    else if ((m = /^하루 몫\s*:?\s*(\d{1,2})\s*시간/.exec(s))) r.cap = Math.max(30, Number(m[1]) * 60)
  }
  return r
}
export const PLAN_REL = '.folderbot/plan.md'
export const PLAN_HEAD = `# 밀린 일을 다시 잡는 규칙

오케스트레이터가 하루 두 번 밀린 일을 빈 시간에 다시 넣을 때 이 규칙을 따른다. 고치면 다음번부터 바로 쓴다.

- 일하는 시간: 9:00–19:00
- 쉬는 요일: 토 일
- 이동 시간: 60분
- 하루 몫: 4시간
`

// ── 기록 ──
export interface MoveLog { id: string; botId: string; rel?: string; title: string; was: { sched?: string; at?: string; due?: string; someday?: boolean }; now: { sched: string; at?: string } }
export interface AskLog { id: string; botId: string; rel?: string; title: string; due?: string; /** 사람이 정한 것 */ done?: string }
export interface ReplanRun { key: string; ts: number; moves: MoveLog[]; ask: AskLog[]; full: number; /** 되돌렸거나 띠를 닫았다 */ over?: 'undone' | 'seen' }
export interface ReplanBook { runs: ReplanRun[]; /** 줄 번호마다 — 옮긴 횟수와 마지막으로 놓은 날. 사람이 다른 날로 바꿨으면 다시 센다 */ count: Record<string, { n: number; day: string }> }
/** 화면이 받는 것 — 마지막 것 하나 */
export interface ReplanView { key: string; ts: number; moves: MoveLog[]; ask: (AskLog & { line: number })[]; full: number }
const at2 = (d: string, at?: string): string => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}${at ? ` ${at}` : ''}`
/** 루틴이 보고에 그대로 쓰는 글 */
export function replanText(r: { run: ReplanRun; left: number }, dry: boolean): string {
  const { moves, ask, full } = r.run
  if (!moves.length && !ask.length && !full && !r.left) return '밀린 일이 없어요'
  return [
    `${dry ? '셈만 했어요(아무것도 안 바꿈) · ' : ''}다시 잡은 일 ${moves.length} · 정해 달라고 물은 일 ${ask.length} · 자리를 못 찾은 일 ${full}${r.left ? ` · 못 적은 일 ${r.left}` : ''}`,
    ...moves.map((m) => `- ${m.title}: ${m.was.sched ?? m.was.due ? at2((m.was.sched ?? m.was.due)!, m.was.at) : '날짜 없음'} → ${at2(m.now.sched, m.now.at)}`),
    ...ask.map((a) => `- 물음 · ${a.title}: 세 번 넘게 밀렸어요${a.due ? ` (마감 ${at2(a.due)})` : ''}`),
  ].join('\n')
}
