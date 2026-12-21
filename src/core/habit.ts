/**
 * 습관 (DY · 2026-12-21) — Habitify 를 대신한다. 달성률과 연속 일수는 세지 않는다(목업 «정해 둔 것과 뺀 것»).
 *
 * - 정의는 볼트의 `.folderbot/habits.md` 한 장. 한 줄에 하나 — `- 읽기: 25분 · 월수금 · 폴더 모임_독서`.
 *   목표는 `N분`·`N시간`·`N번`, 앞에 `주` 가 붙으면 한 주(월요일 시작)에 그만큼. 요일이 없으면 날마다다.
 * - 한 것은 맥마다 다른 파일 `.folderbot/habits/<맥>.jsonl` 에 한 줄씩 덧붙인다(두 맥이 한 파일을 쓰면 Dropbox 충돌 사본이 난다).
 *   화면은 모든 파일을 더한다. 되돌리기도 지우지 않고 빼는 줄(`n` 이 음수)을 더한다.
 * - `폴더 X` 를 적어 두면 그 폴더에서 집중한 분이 저절로 더해진다.
 */
export interface Habit { name: string; goal: number; unit: 'min' | 'rep'; per: 'day' | 'week'; /** 0=일 … 6=토. 없으면 날마다 */ days?: number[]; folder?: string }
export interface HabitLog { d: string; h: string; n: number; src?: 'hand' | 'focus'; at?: string }
export interface HabitView extends Habit { /** 이번 기간(하루 또는 한 주)에 한 양 */ value: number; /** 그중 오늘 한 양 */ today: number; done: boolean }

const DOW = '일월화수목금토'
export const HABITS_REL = '.folderbot/habits.md'
export const HABITS_HEAD = `# 습관

> 한 줄에 하나씩 적는다. 예: «- 스트레칭» · «- 읽기: 25분 · 월수금 · 폴더 모임_독서» · «- 운동: 주 3번»
> 폴더를 적으면 그 폴더에서 집중한 시간이 저절로 더해진다.

`

function dayWord(w: string): number[] | null | undefined {
  if (w === '매일' || w === '날마다') return undefined
  if (w === '평일') return [1, 2, 3, 4, 5]
  if (w === '주말') return [0, 6]
  if (/^[일월화수목금토]{1,7}$/.test(w) && new Set(w).size === w.length) return [...w].map((c) => DOW.indexOf(c)).sort()
  return null
}
function goalWord(w: string): { goal: number; unit: Habit['unit']; per: Habit['per'] } | null {
  const m = /^(주\s*|매주\s*)?(\d{1,4})\s*(분|시간|번|회)$/.exec(w)
  if (!m || Number(m[2]) < 1) return null
  return { goal: Number(m[2]) * (m[3] === '시간' ? 60 : 1), unit: m[3] === '분' || m[3] === '시간' ? 'min' : 'rep', per: m[1] ? 'week' : 'day' }
}

export function parseHabits(md: string): Habit[] {
  const out: Habit[] = []; const seen = new Set<string>()
  for (const raw of md.split(/\r?\n/)) {
    const m = /^\s*-\s+(?:\[[ xX]\]\s+)?(.+)$/.exec(raw); if (!m) continue
    const c = m[1].indexOf(':')
    const name = (c > 0 ? m[1].slice(0, c) : m[1]).trim().normalize('NFC')
    if (!name || seen.has(name)) continue
    seen.add(name)
    const h: Habit = { name, goal: 1, unit: 'rep', per: 'day' }
    for (const part of c > 0 ? m[1].slice(c + 1).split('·') : []) {
      const w = part.trim(); if (!w) continue
      const g = goalWord(w); if (g) { Object.assign(h, g); continue }
      const f = /^폴더\s+(.+)$/.exec(w); if (f) { h.folder = f[1].trim().normalize('NFC'); continue }
      const d = dayWord(w); if (d) h.days = d
    }
    out.push(h)
  }
  return out
}

export function goalText(h: Pick<Habit, 'goal' | 'unit' | 'per'>): string { return `${h.per === 'week' ? '주 ' : ''}${h.goal}${h.unit === 'min' ? '분' : '번'}` }
export function formatHabit(h: Habit): string {
  const parts = [...(h.goal === 1 && h.unit === 'rep' && h.per === 'day' ? [] : [goalText(h)]), ...(h.days ? [h.days.map((d) => DOW[d]).join('')] : []), ...(h.folder ? [`폴더 ${h.folder}`] : [])]
  return `- ${h.name}${parts.length ? `: ${parts.join(' · ')}` : ''}`
}
/** 한 줄로 더하기 — «읽기 25분» · «운동 주 3번» · «영어 15분 월수금». 못 읽은 말은 이름으로 남긴다 */
export function parseHabitInput(text: string): Habit | null {
  let t = text.trim().replace(/\s+/g, ' ').replace(/[:·]/g, ' ').replace(/\s+/g, ' ').trim().normalize('NFC')
  const h: Habit = { name: '', goal: 1, unit: 'rep', per: 'day' }
  let gotGoal = false, gotDays = false
  for (let i = 0; i < 3; i++) {
    const g = !gotGoal ? /^(.+?)\s((?:주|매주)?\s?\d{1,4}\s?(?:분|시간|번|회))$/.exec(t) : null
    const gw = g ? goalWord(g[2].trim()) : null
    if (g && gw) { Object.assign(h, gw); t = g[1].trim(); gotGoal = true; continue }
    // 한 글자(«일»·«금»)는 이름의 끝일 수 있다 — 두 글자부터 요일로 읽는다
    const d = !gotDays ? /^(.+)\s(매일|날마다|평일|주말|[일월화수목금토]{2,7})$/.exec(t) : null
    const dw = d ? dayWord(d[2]) : null
    if (d && dw !== null) { if (dw) h.days = dw; t = d[1].trim(); gotDays = true; continue }
    break
  }
  h.name = t
  return t ? h : null
}

const dateOf = (day: string): Date => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** 그 주 월요일 */
export function weekStart(day: string): string { const d = dateOf(day); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d) }

export function readHabitLog(text: string): HabitLog[] {
  const out: HabitLog[] = []
  for (const l of text.split('\n')) {
    if (!l.trim()) continue
    try { const r = JSON.parse(l) as Partial<HabitLog>; if (typeof r.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.d) && typeof r.h === 'string' && typeof r.n === 'number' && Number.isFinite(r.n)) out.push({ ...r, d: r.d, h: r.h.normalize('NFC'), n: r.n }) } catch { /* 쓰다 만 줄 */ }
  }
  return out
}

/** 오늘 보일 습관과 한 양 — 요일이 정해진 것은 그 요일에만. 한 양은 0 아래로 내려가지 않는다 */
export function habitsOn(defs: Habit[], logs: HabitLog[], day: string): HabitView[] {
  const dow = dateOf(day).getDay(); const ws = weekStart(day)
  return defs.filter((h) => !h.days || h.days.includes(dow)).map((h) => {
    const mine = logs.filter((l) => l.h === h.name && l.d <= day && l.d >= ws)
    const sum = (xs: HabitLog[]) => Math.max(0, xs.reduce((n, x) => n + x.n, 0))
    const today = sum(mine.filter((l) => l.d === day)); const value = h.per === 'week' ? sum(mine) : today
    return { ...h, value, today, done: value >= h.goal }
  })
}

/** 누르면 더할 양 — 다 한 것이면 오늘 한 양을 도로 뺀다. 한 주 목표의 «분» 은 한 번에 25분씩(240분을 한 번에 채우지 않는다) */
export function tickAmount(h: HabitView): number {
  if (h.done) return -h.today
  if (h.unit === 'rep') return 1
  return h.per === 'week' ? Math.min(25, h.goal - h.value) : h.goal - h.value
}
/** 이 폴더에서 집중하면 더해지는 습관 — 폴더 이름(경로 끝) · 표시 이름 · 전체 경로 중 하나와 같으면 */
export function habitsForFolder<T extends Habit>(defs: T[], names: (string | undefined)[]): T[] {
  const set = new Set(names.filter((x): x is string => !!x).map((x) => x.normalize('NFC')))
  return defs.filter((h) => h.folder && set.has(h.folder))
}
