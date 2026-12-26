import { ymd } from './due'

/**
 * 반복 (RP · 2026-12-26 Dave «캘린더도 반복 할일 등 기본 기능 함께 만들어줘» · 승인 시안 `03_디자인/2026-12-26_캘린더-반복-재배치-시안`)
 *
 * 할 일과 구글 일정이 같은 규칙을 쓴다 — 적는 글은 캘린더 표준(RRULE)의 한 토막이다: `FREQ=WEEKLY;BYDAY=SA`.
 * 할 일은 줄에 `<!-- rep:FREQ=WEEKLY;BYDAY=SA -->` 로 적는다. 요일이나 날을 늘 함께 적어 두어서, 밀려서 다른 날로 옮겨도 다음 것은 제 요일에 선다.
 * 우리가 다 못 읽는 규칙(셋째 주 화요일과 목요일 …)은 null 이다 — 화면은 «구글에서 정한 반복» 이라고만 하고 고치지 않는다.
 */
export type Freq = 'D' | 'W' | 'M' | 'Y'
export interface Repeat {
  f: Freq
  /** 몇 날 · 주 · 달 · 해마다 */
  n: number
  /** 요일들(일=0) — 주마다일 때. 달마다일 때는 `nth` 와 함께 하나 */
  days?: number[]
  /** 몇 번째 요일 — 달마다 «셋째 화요일». -1 은 마지막 */
  nth?: number
  /** 며칠 — 달 · 해마다 */
  date?: number
  month?: number
  until?: string
  count?: number
}
const FREQ: Record<string, Freq> = { DAILY: 'D', WEEKLY: 'W', MONTHLY: 'M', YEARLY: 'Y' }, NAME: Record<Freq, string> = { D: 'DAILY', W: 'WEEKLY', M: 'MONTHLY', Y: 'YEARLY' }
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'], KO = '일월화수목금토'
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const at = (day: string): Date => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
const plus = (day: string, n: number): string => { const t = at(day); return ymd(new Date(t.getFullYear(), t.getMonth(), t.getDate() + n)) }
export const wdOf = (day: string): number => at(day).getDay()
const lastOf = (y: number, m: number): number => new Date(y, m, 0).getDate()

export function parseRule(rule: string): Repeat | null {
  const kv = new Map<string, string>(); for (const p of rule.trim().replace(/^RRULE:/i, '').split(';')) { const [k, v] = p.split('='); if (!k) continue; if (!v || kv.has(k.toUpperCase())) return null; kv.set(k.toUpperCase(), v.toUpperCase()) }
  const f = FREQ[kv.get('FREQ') ?? '']; if (!f) return null
  for (const k of kv.keys()) if (!['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS', 'UNTIL', 'COUNT', 'WKST'].includes(k)) return null
  const n = kv.has('INTERVAL') ? Number(kv.get('INTERVAL')) : 1; if (!Number.isInteger(n) || n < 1 || n > 99) return null
  const out: Repeat = { f, n }, by = kv.get('BYDAY')?.split(','), pos = kv.get('BYSETPOS'), md = kv.get('BYMONTHDAY'), mo = kv.get('BYMONTH')
  if (by) {
    const p = by.map((x) => /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x)); if (p.some((x) => !x)) return null
    const days = [...new Set(p.map((x) => WD.indexOf(x![2])))].sort((a, b) => a - b), nth = p.map((x) => (x![1] ? Number(x![1]) : undefined)).filter((x) => x !== undefined)
    if (f === 'W') { if (nth.length || pos) return null; out.days = days }
    else if (f === 'M') { const k = nth[0] ?? (pos ? Number(pos) : undefined); if (days.length !== 1 || md || k === undefined || !(k === -1 || (k >= 1 && k <= 5))) return null; out.days = days; out.nth = k }
    else if (f === 'D' && !nth.length && !pos && n === 1) { out.f = 'W'; out.days = days }   // «매일, 단 이 요일만» 은 주마다와 같다
    else return null
  } else if (pos) return null
  if (md) { const d = Number(md); if ((f !== 'M' && f !== 'Y') || !Number.isInteger(d) || d < 1 || d > 31) return null; out.date = d }
  if (mo) { const m = Number(mo); if (f !== 'Y' || !Number.isInteger(m) || m < 1 || m > 12) return null; out.month = m }
  const u = kv.get('UNTIL'); if (u) { const day = untilDay(u); if (!day) return null; out.until = day }
  const c = kv.get('COUNT'); if (c) { const k = Number(c); if (!Number.isInteger(k) || k < 1 || k > 999) return null; out.count = k }
  return out
}
/** 끝나는 날 — 때까지 적힌 것(`20270103T145959Z`)은 이 기기의 날로 읽는다 */
function untilDay(u: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(u); if (!m) return null
  if (m[4] && m[7]) return ymd(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])))
  return `${m[1]}-${m[2]}-${m[3]}`
}
/** `timed` — 시각이 있는 구글 일정의 끝은 그날 밤까지를 세계시로 적어야 받는다 */
export function formatRule(r: Repeat, timed = false): string {
  const o = [`FREQ=${NAME[r.f]}`]; if (r.n > 1) o.push(`INTERVAL=${r.n}`)
  if (r.days?.length) o.push(`BYDAY=${r.f === 'M' ? `${r.nth ?? 1}${WD[r.days[0]]}` : r.days.map((d) => WD[d]).join(',')}`)
  if (r.f === 'Y' && r.month) o.push(`BYMONTH=${r.month}`)
  if ((r.f === 'M' || r.f === 'Y') && r.date && !r.days?.length) o.push(`BYMONTHDAY=${r.date}`)
  if (r.until) { const t = at(r.until); o.push(`UNTIL=${timed ? new Date(t.getFullYear(), t.getMonth(), t.getDate(), 23, 59, 59).toISOString().replace(/[-:]|\.\d+/g, '') : r.until.replace(/-/g, '')}`) }
  else if (r.count) o.push(`COUNT=${r.count}`)
  return o.join(';')
}
/** 요일 · 날이 빠진 규칙을 그날에 맞춰 채운다 */
export function anchor(r: Repeat, day: string): Repeat {
  const t = at(day)
  if (r.f === 'W' && !r.days?.length) return { ...r, days: [t.getDay()] }
  if (r.f === 'M' && !r.days?.length && !r.date) return { ...r, date: t.getDate() }
  if (r.f === 'Y' && (!r.date || !r.month)) return { ...r, date: r.date ?? t.getDate(), month: r.month ?? t.getMonth() + 1 }
  return r
}
/** 그날이 규칙에 맞는 날인가 — `base` 는 몇 주 · 몇 달마다를 세는 첫날 */
function hit(r: Repeat, base: string, day: string): boolean {
  const b = at(base), t = at(day), y = t.getFullYear(), m = t.getMonth() + 1, d = t.getDate()
  if (r.f === 'D') return Math.round((t.getTime() - b.getTime()) / 86_400_000) % r.n === 0
  if (r.f === 'W') { const wk = Math.round((at(plus(day, -t.getDay())).getTime() - at(plus(base, -b.getDay())).getTime()) / (7 * 86_400_000)); return wk % r.n === 0 && !!r.days?.includes(t.getDay()) }
  const months = (y - b.getFullYear()) * 12 + m - b.getMonth() - 1
  if (r.f === 'M') {
    if (months % r.n) return false
    if (r.days?.length) return t.getDay() === r.days[0] && (r.nth === -1 ? d + 7 > lastOf(y, m) : Math.ceil(d / 7) === r.nth)
    return d === Math.min(r.date!, lastOf(y, m))   // 31일이 없는 달은 마지막 날에
  }
  return (y - b.getFullYear()) % r.n === 0 && m === r.month && d === Math.min(r.date!, lastOf(y, m))
}
/** `after` 뒤로 처음 맞는 날(그날은 빼고). 끝났으면 null */
export function nextDayOf(rule: Repeat, base: string, after: string): string | null {
  const r = anchor(rule, base); let d = plus(after, 1)
  for (let i = 0; i < 366 * 5 * Math.min(r.f === 'Y' ? r.n : 1, 10) + 1; i++, d = plus(d, 1)) { if (r.until && d > r.until) return null; if (hit(r, base, d)) return d }
  return null
}
/** 처음 서는 날 — 그날부터 센다 */
export const firstDayOf = (r: Repeat, from: string): string | null => (r.f === 'D' || r.n > 1 ? firstBy({ ...r, n: 1 }, from) : firstBy(r, from))
const firstBy = (r: Repeat, from: string) => nextDayOf(r, from, plus(from, -1))

/** 끝낸 반복 할 일의 다음 — 밀려서 늦게 끝냈으면 지난 것들은 건너뛰고 앞으로 올 날에. 횟수를 다 채웠으면 null */
export function rollOf(rule: string, sched: string | undefined, today: string): { day: string; rule: string } | null {
  const r = parseRule(rule); if (!r || (r.count !== undefined && r.count <= 1)) return null
  const base = sched ?? today, day = nextDayOf(r, base, base > today ? base : today); if (!day) return null
  return { day, rule: formatRule({ ...anchor(r, base), ...(r.count ? { count: r.count - 1 } : {}) }) }
}

/** 화면 글 — «매주 토» · «2주마다 화 · 목» · «평일마다» · «매달 5일» */
export function ruleText(rule: string | Repeat | null | undefined, long = false): string {
  const r = typeof rule === 'string' ? parseRule(rule) : rule; if (!rule) return ''; if (!r) return '구글에서 정한 반복'
  const days = (r.days ?? []).map((d) => KO[d]), week = days.join('') === '월화수목금'
  const s = r.f === 'D' ? (r.n === 1 ? '매일' : `${r.n}일마다`)
    : r.f === 'W' ? (r.n === 1 && week ? '평일마다' : r.n === 1 && days.length === 7 ? '매일' : `${r.n === 1 ? '매주' : `${r.n}주마다`}${days.length ? ` ${days.length === 1 && long ? `${days[0]}요일` : days.join(' · ')}` : ''}`)
      : r.f === 'M' ? `${r.n === 1 ? '매달' : `${r.n}달마다`}${days.length ? ` ${r.nth === -1 ? '마지막' : ['첫째', '둘째', '셋째', '넷째', '다섯째'][r.nth! - 1]} ${days[0]}요일` : r.date ? ` ${r.date}일` : ''}`
        : `${r.n === 1 ? '매년' : `${r.n}년마다`}${r.month && r.date ? ` ${r.month}월 ${r.date}일` : ''}`
  return `${s}${long && r.until ? ` · ${Number(r.until.slice(5, 7))}/${Number(r.until.slice(8))}까지` : long && r.count ? ` · ${r.count}번` : ''}`
}
/** 고르는 목록 — 그날에 맞춘 흔한 것 다섯 */
export function commonRules(day: string): string[] {
  const t = at(day)
  return [{ f: 'D', n: 1 }, { f: 'W', n: 1, days: [1, 2, 3, 4, 5] }, { f: 'W', n: 1, days: [t.getDay()] }, { f: 'M', n: 1, date: t.getDate() }, { f: 'Y', n: 1, month: t.getMonth() + 1, date: t.getDate() }].map((r) => formatRule(r as Repeat))
}
/** 반복 일정을 다른 날로 끌었을 때 — 요일이나 날을 같은 만큼 옮긴다 */
export function shiftRule(rule: Repeat, from: string, to: string): Repeat {
  if (from === to) return rule
  const by = Math.round((at(to).getTime() - at(from).getTime()) / 86_400_000), t = at(to)
  if (rule.f === 'W' && rule.days?.length) return { ...rule, days: [...new Set(rule.days.map((d) => (((d + by) % 7) + 7) % 7))].sort((a, b) => a - b) }
  if (rule.f === 'M') return rule.days?.length ? { ...rule, days: [t.getDay()], nth: t.getDate() + 7 > lastOf(t.getFullYear(), t.getMonth() + 1) && rule.nth === -1 ? -1 : Math.ceil(t.getDate() / 7) } : { ...rule, ...(rule.date ? { date: t.getDate() } : {}) }
  if (rule.f === 'Y') return { ...rule, ...(rule.date ? { date: t.getDate() } : {}), ...(rule.month ? { month: t.getMonth() + 1 } : {}) }
  return rule
}
export const okRule = (s: string): boolean => /^[A-Z0-9=;,+-]{8,120}$/.test(s) && !!parseRule(s)

// ── 말로 적은 반복 ──
const DAYS = '[일월화수목금토](?:요일)?(?:\\s?[·,]?\\s?[일월화수목금토](?:요일)?(?![가-힣]))*'
/** 줄에서 떼는 말 — `core/day` 의 readTask 가 쓴다. 괄호는 모두 이름 없이 */
export const REP_WORD = `매일|매\\s?평일|평일마다|매주\\s?${DAYS}|\\d{1,2}주(?:일)?마다\\s?${DAYS}|\\d{1,2}일마다|매[달월]\\s?\\d{1,2}일|매년\\s?\\d{1,2}월\\s?\\d{1,2}일`
export function readRepeat(word: string): Repeat | null {
  const s = word.replace(/\s+/g, ''), days = () => [...new Set([...s.replace(/^.*?(?:매주|마다)/, '').replace(/요일/g, '')].map((c) => KO.indexOf(c)).filter((d) => d >= 0))].sort((a, b) => a - b)
  let m: RegExpExecArray | null
  if (s === '매일') return { f: 'D', n: 1 }
  if (s === '매평일' || s === '평일마다') return { f: 'W', n: 1, days: [1, 2, 3, 4, 5] }
  if (s.startsWith('매주')) { const d = days(); return d.length ? { f: 'W', n: 1, days: d } : null }
  if ((m = /^(\d+)주(?:일)?마다/.exec(s))) { const d = days(), n = Number(m[1]); return d.length && n >= 1 ? { f: 'W', n, days: d } : null }
  if ((m = /^(\d+)일마다$/.exec(s))) return Number(m[1]) >= 1 ? { f: 'D', n: Number(m[1]) } : null
  if ((m = /^매[달월](\d+)일$/.exec(s))) { const d = Number(m[1]); return d >= 1 && d <= 31 ? { f: 'M', n: 1, date: d } : null }
  if ((m = /^매년(\d+)월(\d+)일$/.exec(s))) { const mo = Number(m[1]), d = Number(m[2]); return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? { f: 'Y', n: 1, month: mo, date: d } : null }
  return null
}
export const isDay = (s: unknown): s is string => typeof s === 'string' && DAY_RE.test(s)
