import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { focusFileName, type FocusLast } from '../core/focus'
import { HABITS_HEAD, HABITS_REL, WHENS, addYmd, amount, appendHabit, byDay, changeHabit, goalText, habitLines, habitsForFolder, isDue, keyOfHabit, logsOf, oneLine, parseHabitInput, parseHabits, patchHabits, rawHabit, readHabitLog, repText, schedOn, sumOn, tight, viewOn, ymdOf, type Habit, type HabitLog, type HabitView } from '../core/habit'
import { born, endedOn, rowOf, statOf, suggestOf, type HabitRow } from '../core/habitStat'
import { DayError } from './dayError'
import { atomicWrite, ensureDir } from './paths'

/**
 * 습관 장부 (HB · 2026-12-27) — 볼트의 `.folderbot/habits.md`(정의)와 `.folderbot/habits/<맥>.jsonl`(한 것)을 읽고 쓴다. 셈은 `core/habit` · `core/habitStat`.
 * - 정의를 고칠 때마다 파일을 새로 읽고 **그 습관의 줄만** 바꾼다. 다른 맥이나 편집기가 고친 것을 덮지 않는다.
 * - 기록은 덧붙이기만 한다. 칸을 고치거나 되돌리는 것도 «그날 이만큼이 되게» 모자란 만큼을 더하거나 빼는 줄이다.
 */
export interface HabitDeps {
  root: string; dataDir: string; host: () => string
  names: (botId: string) => (string | undefined)[]
  changed: () => void
  now?: () => number
  log?: (m: string) => void
}
/** 그날의 값 — 되돌리기가 이것을 그대로 되쓴다 */
export interface DayPut { key: string; d: string; n: number; small: boolean }
export interface HabitsData { today: string; rows: HabitRow[]; ask: ReturnType<typeof suggestOf> }
export interface HabitAlarm { key: string; name: string; day: string; body: string; ats: { id: string; at: number }[] }

const DAY = /^\d{4}-\d{2}-\d{2}$/, REAL = (d: string): boolean => DAY.test(d) && ymdOf(new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)))) === d
const bad = (m: string): never => { throw new DayError(400, m) }

/** 화면이 보낸 칸만 골라 담는다. null 은 «비우기» 다 */
export function readHabitPatch(x: Record<string, unknown>): Partial<Habit> {
  const to: Record<string, unknown> = {}, has = (k: string) => k in x, none = (k: string) => x[k] === null || x[k] === ''
  const text = (k: string, max: number, cut = /$^/) => { if (has(k)) to[k] = none(k) ? undefined : oneLine(String(x[k]).replace(cut, ' '), max) || undefined }
  const int = (k: string, a: number, b: number) => { if (!has(k)) return; if (none(k)) { to[k] = undefined; return } const n = Math.round(Number(x[k])); if (!(n >= a && n <= b)) bad('수가 이상해요'); to[k] = n }
  const date = (k: string) => { if (!has(k)) return; if (none(k)) { to[k] = undefined; return } if (!REAL(String(x[k]))) bad('날짜를 못 읽었어요'); to[k] = String(x[k]) }
  const nums = (k: string, a: number, b: number) => { if (!has(k)) return; const l = Array.isArray(x[k]) ? [...new Set((x[k] as unknown[]).map(Number))].filter((n) => Number.isInteger(n) && n >= a && n <= b).sort((p, q) => p - q) : []; to[k] = l.length && !(k === 'days' && l.length === 7) ? l : undefined }
  text('name', 60, /:/g); if (to.name) to.name = tight(String(to.name)); if (has('name') && !to.name) bad('습관 이름을 적어 주세요')
  text('folder', 120, /·/g); text('group', 24, /·/g); text('why', 200); text('tiny', 80); text('after', 60)
  if (has('goal')) { int('goal', 1, 99999); if (!to.goal) bad('목표를 적어 주세요') }
  if (has('unit')) to.unit = x.unit === 'min' ? 'min' : 'rep'
  if (has('word')) { const w = String(x.word ?? '').trim(); if (w && !/^[가-힣A-Za-z]{1,6}$/.test(w)) bad('단위는 여섯 글자까지 글자만 쓸 수 있어요'); to.word = !w || ['분', '시간', '번', '회', '일', '일마다'].includes(w) ? undefined : w }
  if (has('per')) to.per = x.per === 'week' || x.per === 'month' ? x.per : 'day'
  nums('days', 0, 6); nums('dates', 1, 31); int('every', 2, 365); int('total', 1, 99999); date('from'); date('until')
  if (has('when')) to.when = (WHENS as unknown[]).includes(x.when) ? x.when : undefined
  if (has('alarms')) { const l = Array.isArray(x.alarms) ? x.alarms.map(String) : []; if (l.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) bad('시각은 HH:MM 으로 적어 주세요'); to.alarms = l.length ? [...new Set(l)].sort().slice(0, 8) : undefined }
  if (has('steps')) { const l = (Array.isArray(x.steps) ? x.steps : []).map((s) => tight(oneLine(String(s), 60))).filter(Boolean); to.steps = l.length ? [...new Set(l)].slice(0, 20) : undefined }
  if (has('off')) { const l = (Array.isArray(x.off) ? x.off : []) as unknown[]; const ok = l.filter((s): s is [string, string] => Array.isArray(s) && REAL(String(s[0])) && (s[1] === '' || (REAL(String(s[1])) && String(s[1]) >= String(s[0])))); if (ok.length !== l.length) bad('쉬는 날을 못 읽었어요'); to.off = ok.length ? ok.map((s) => { const w = tight(oneLine(String((s as unknown[])[2] ?? ''), 60)); return w ? [s[0], s[1], w] : [s[0], s[1]] }) : undefined }
  return to as Partial<Habit>
}

export class HabitBook {
  private file: string; private dir: string; private askFile: string
  private trash = new Map<string, { h: Habit; raw: string }>()
  constructor(private d: HabitDeps) { this.file = join(d.root, HABITS_REL); this.dir = join(d.root, '.folderbot', 'habits'); this.askFile = join(d.dataDir, 'habit-asked.json') }
  private now(): number { return this.d.now?.() ?? Date.now() }
  today(): string { return ymdOf(new Date(this.now())) }

  defs(): Habit[] { try { return parseHabits(readFileSync(this.file, 'utf8')) } catch { return [] } }
  private memo: { sig: string; out: HabitLog[] } | null = null
  /** 모든 맥의 기록 — 파일이 그대로면 다시 읽지 않는다 */
  logs(): HabitLog[] {
    try {
      const l = readdirSync(this.dir).filter((f) => f.endsWith('.jsonl')).sort(), sig = l.map((f) => { const s = statSync(join(this.dir, f)); return `${f}:${s.size}:${s.mtimeMs}` }).join('|')
      if (this.memo?.sig !== sig) this.memo = { sig, out: l.flatMap((f) => { try { return readHabitLog(readFileSync(join(this.dir, f), 'utf8')) } catch { return [] } }) }
      return this.memo.out
    } catch { return [] }
  }
  private get(key: string): Habit { const h = this.defs().find((x) => keyOfHabit(x) === key) ?? this.defs().find((x) => x.name === key.normalize('NFC')); if (!h) throw new DayError(404, '그 습관을 찾지 못했어요'); return h }

  // ── 보기 ──
  view(): HabitsData { const today = this.today(), logs = this.logs(), rows = this.defs().map((h) => rowOf(h, logs, today)); return { today, rows, ask: suggestOf(rows, today, this.asked()) } }
  /** «오늘» 화면의 습관 — 네 주 비어 있던 것은 수만 알린다 */
  on(day: string): { habits: (HabitView & { key: string })[]; idle: number } {
    const defs = this.defs(); if (!defs.length) return { habits: [], idle: 0 }
    const logs = this.logs(), out: (HabitView & { key: string })[] = []; let idle = 0
    for (const h of defs) { if (!isDue(h, day)) continue; const v = viewOn(h, byDay(logsOf(h, logs)), day); if (!v) continue; if (statOf(h, logs, day).idle) idle++; else out.push({ ...v, key: keyOfHabit(h) }) }
    return { habits: out, idle }
  }

  // ── 고치기 ──
  private write(f: (md: string) => string): void { ensureDir(join(this.d.root, '.folderbot')); atomicWrite(this.file, f(existsSync(this.file) ? readFileSync(this.file, 'utf8') : HABITS_HEAD)); this.d.changed() }
  private newId(): string { const have = new Set(this.defs().map((h) => h.id)); for (;;) { const id = randomBytes(4).readUInt32BE().toString(36).slice(-5).padStart(5, '0'); if (!have.has(id)) return id } }
  private free(name: string, but?: string): void { if (this.defs().some((x) => x.name === name && x.name !== but)) throw new DayError(409, `«${name}» 은 이미 있어요`) }
  /** 한 줄이나 칸들로 더한다 */
  add(x: string | Record<string, unknown>): Habit {
    const h = typeof x === 'string' ? parseHabitInput(x) : { goal: 1, unit: 'rep' as const, per: 'day' as const, name: '', ...readHabitPatch(x) }
    if (!h?.name) throw new DayError(400, '습관 이름을 적어 주세요')
    this.free(h.name); const out: Habit = { ...h, id: this.newId(), from: h.from ?? this.today() }; this.write((md) => appendHabit(md, out)); return out
  }
  edit(key: string, x: Record<string, unknown>): Habit {
    const old = this.get(key), to = readHabitPatch(x); if (to.name && to.name !== old.name) this.free(to.name, old.name)
    const today = this.today(), logs = this.logs(), next = changeHabit({ ...old, id: old.id ?? this.newId() }, to, today, born(old, byDay(logsOf(old, logs))))
    // 끝난 습관을 다시 시작한다 — 그만둔 동안은 쉰 것이다. 안 그러면 돌아온 날 «비어 있던 습관» 이 된다
    const end = endedOn(old, logs, today), yest = addYmd(today, -1); if (end && end < yest && !endedOn(next, logs, today)) next.off = [...(next.off ?? []), [addYmd(end, 1), yest]]
    this.swap(old, next)
    // 이름이 바뀌면 «… 뒤에 알리기» 로 가리키던 습관도 따라간다
    if (next.name !== old.name) for (const h of this.defs()) if (h.after && tight(h.after) === tight(old.name)) this.swap(h, { ...h, after: next.name })
    return next
  }
  private swap(old: Habit, next: Habit | null): void { this.write((md) => patchHabits(md, keyOfHabit(old), next) ?? bad('그 습관을 찾지 못했어요')) }
  /** 뺀다 — 기록은 남는다. 돌려준 열쇠로 되돌린다 */
  remove(key: string): string { const h = this.get(key), k = `h${this.now().toString(36)}`, raw = rawHabit(readFileSync(this.file, 'utf8'), keyOfHabit(h)) ?? habitLines(h).join('\n'); this.swap(h, null); this.trash.set(k, { h, raw }); return k }
  restore(k: string): void { const h = this.trash.get(k); if (!h) throw new DayError(404, '되돌릴 것이 없어요'); this.free(h.h.name); this.trash.delete(k); this.write((md) => appendHabit(md, h.h, h.raw)) }

  // ── 적기 ──
  private line(h: Habit, x: Partial<HabitLog> & { d: string }, src: HabitLog['src']): void {
    ensureDir(this.dir); appendFileSync(join(this.dir, focusFileName(this.d.host())), JSON.stringify({ d: x.d, h: h.name, ...(h.id ? { i: h.id } : {}), n: x.n ?? 0, ...(x.s ? { s: x.s } : {}), ...(x.t ? { t: x.t } : {}), src, at: new Date(this.now()).toISOString() }) + '\n')
  }
  private dayOk(d: string): string { const t = this.today(); if (!REAL(d) || d > t || d < addYmd(t, -400)) bad('그 날짜에는 적을 수 없어요'); return d }
  /** 더한다 — 두 맥에서 같은 것을 빼 합이 0 아래면 그만큼 얹어 적는다. 안 그러면 눌러도 0 에 머문다 */
  private plus(h: Habit, d: string, n: number, src: HabitLog['src']): void { this.line(h, { d, n: n + Math.max(0, -sumOn(logsOf(h, this.logs()), d).n) }, src) }
  /** 오늘 한 양을 더하거나 뺀다 */
  log(key: string, n: number, src: 'hand' | 'focus' | 'bot' = 'hand', day = this.today()): void {
    if (!Number.isFinite(n) || !n || Math.abs(n) > 99999) bad('더할 양이 이상해요')
    this.plus(this.get(key), this.dayOk(day), n, src); this.d.changed()
  }
  /** 그날을 이 값으로 만든다 — 모자라면 더하고 넘치면 뺀다. 그 전 값을 돌려준다 */
  put(key: string, d: string, to: { n?: number; small?: boolean }, src: 'hand' | 'bot' = 'hand'): DayPut {
    const h = this.get(key), mine = logsOf(h, this.logs()), was = byDay(mine).get(this.dayOk(d)), sum = sumOn(mine, d), n = was?.n ?? 0, small = !!was?.small
    if (to.n !== undefined) { if (!(to.n >= 0 && to.n <= 99999)) bad('한 양이 이상해요'); const gap = Math.round(to.n - (to.n ? sum.n : n)); if (gap) this.line(h, { d, n: gap }, src) }
    if (to.small !== undefined && to.small !== small) this.line(h, { d, s: (to.small ? 1 : 0) - sum.s }, src)
    this.d.changed(); return { key: keyOfHabit(h), d, n, small }
  }
  /** 칸 누르기 — 빈 날 → 한 날 → (작게가 있으면) 작게 → 빈 날 */
  turn(key: string, d: string): DayPut {
    const h = this.get(key), x = byDay(logsOf(h, this.logs())).get(d), s = schedOn(h, d), full = s.per === 'day' ? s.goal : s.unit === 'min' ? 25 : 1, did = s.per === 'day' ? (x?.n ?? 0) >= s.goal : (x?.n ?? 0) > 0
    return x?.small ? this.put(key, d, { n: 0, small: false }) : did ? this.put(key, d, h.tiny && s.per === 'day' ? { n: 0, small: true } : { n: 0 }) : this.put(key, d, { n: full })
  }
  /** 오늘 했어요 — 하루 목표는 다 채우고, 주 · 달 목표는 한 번(25분)을 더한다 */
  full(key: string, src: 'hand' | 'bot' = 'hand', day = this.today()): DayPut { const h = this.get(key), s = schedOn(h, day), n = byDay(logsOf(h, this.logs())).get(day)?.n ?? 0; return this.put(key, day, { n: s.per === 'day' ? Math.max(n, s.goal) : n + (s.unit === 'min' ? 25 : 1), small: false }, src) }
  /** 묶음을 한 번에 — 오늘 아직인 것만. 되돌릴 값들을 돌려준다 */
  group(name: string): DayPut[] { const day = this.today(); return this.on(day).habits.filter((h) => h.group === name && !h.done).map((h) => this.full(h.key)) }
  /** 단계 하나 — 모두 마치면 오늘 것이 다 된다 */
  step(key: string, t: string, on: boolean): void {
    const h = this.get(key), d = this.today(); if (!h.steps?.includes(t)) throw new DayError(404, '그 단계를 찾지 못했어요')
    const mine = logsOf(h, this.logs()), now = byDay(mine).get(d); if (!!now?.steps.includes(t) === on) return
    this.line(h, { d, s: (on ? 1 : 0) - sumOn(mine, d).t(t), t }, 'hand'); const left = h.steps.filter((x) => (x === t ? !on : !now?.steps.includes(x))), s = schedOn(h, d), n = now?.n ?? 0
    if (s.per === 'day' && on && !left.length && n < s.goal) this.plus(h, d, s.goal - n, 'hand')
    this.d.changed()
  }
  /** 끝난 집중을 더한다 — 그 습관으로 시작했으면 그 습관에, 아니면 폴더가 이어진 습관에. 자정을 넘긴 집중은 시작한 날의 것이다. 더한 이름을 돌려준다 */
  focused(x: Pick<FocusLast, 'botId' | 'min' | 'from' | 'to'> & { habit?: string }): string[] {
    // 집중하는 사이 습관을 고치면 번호가 새로 붙거나 이름이 바뀐다 — 이름과 옛 이름으로도 찾는다
    const defs = this.defs(), d = ymdOf(new Date(x.from)), own = x.habit ? defs.find((h) => keyOfHabit(h) === x.habit) ?? defs.find((h) => h.name === x.habit || h.was?.includes(x.habit!)) : undefined
    const hit = new Set([...(own ? [own] : []), ...habitsForFolder(defs, this.d.names(x.botId))]), out: string[] = []
    for (const h of hit) { try { const n = byDay(logsOf(h, this.logs())).get(d)?.n ?? 0; if (h.unit === 'rep' && h.per === 'day' && n >= h.goal) continue; this.plus(h, d, h.unit === 'min' ? x.min : 1, 'focus'); out.push(h.name) } catch (e) { this.d.log?.(`습관에 못 더했어요: ${(e as Error).message}`) } }
    if (out.length) this.d.changed(); return out
  }

  // ── 제안 ──
  private asked(): Record<string, string> { try { const r = JSON.parse(readFileSync(this.askFile, 'utf8')) as Record<string, string>; return r && typeof r === 'object' ? r : {} } catch { return {} } }
  answer(key: string, how: 'cut' | 'rest' | 'drop' | 'keep'): string {
    const h = this.get(key), today = this.today()
    if (how === 'cut') this.edit(key, { goal: 5 }); if (how === 'rest') this.edit(key, { off: [...(h.off ?? []), [today, '']] }); if (how === 'drop') this.edit(key, { until: addYmd(today, -1) })
    atomicWrite(this.askFile, JSON.stringify({ ...this.asked(), [keyOfHabit(this.get(key))]: today })); this.d.changed()
    return how === 'cut' ? '하루 5분으로 줄였어요' : how === 'rest' ? '잠시 쉬어요. 쉬는 동안은 셈에서 빠져요' : how === 'drop' ? '그만뒀어요. 지난 기록은 남아 있어요' : '그대로 뒀어요. 네 주 동안은 다시 묻지 않아요'
  }

  // ── 알림 ──
  /** «다른 습관 뒤» 의 앞 습관을 처음 본 때 — 다른 맥의 기록은 Dropbox 로 늦게 온다. 적힌 시각으로 치면 이미 지난 일이라 안 울린다 */
  private saw = new Map<string, number>(); private looked = false
  private doneAt(h: Habit, day: string, logs: HabitLog[]): number {
    const k = `${day}:${keyOfHabit(h)}`, at = Math.max(...logsOf(h, logs).filter((l) => l.d === day && l.at).map((l) => Date.parse(l.at!)).filter(Number.isFinite)), now = this.now()
    if (!this.saw.has(k)) this.saw.set(k, this.looked && now - at < 3_600_000 ? now : at)   // 켜자마자 본 것과 한 시간 넘게 늦은 것은 적힌 때 그대로
    return this.saw.get(k)!
  }
  /** 오늘 아직 안 한 습관과 울릴 시각 — «다른 습관 뒤» 는 그 습관을 마친 때다 */
  alarms(day = this.today()): HabitAlarm[] {
    const defs = this.defs(), logs = this.logs(), [y, m, dd] = day.split('-').map(Number), out: HabitAlarm[] = []
    for (const h of defs) {
      if ((!h.alarms && !h.after) || !isDue(h, day)) continue
      const v = viewOn(h, byDay(logsOf(h, logs)), day); if (!v || v.done || (h.per !== 'day' && v.today > 0)) continue
      const ats = (h.alarms ?? []).map((t) => ({ id: t, at: new Date(y, m - 1, dd, Number(t.slice(0, 2)), Number(t.slice(3))).getTime() }))
      const first = h.after ? defs.find((x) => tight(x.name) === tight(h.after!)) : undefined, fv = first && viewOn(first, byDay(logsOf(first, logs)), day)
      if (first && fv?.done) { const at = this.doneAt(first, day, logs); if (Number.isFinite(at)) ats.push({ id: 'after', at }) }
      out.push({ key: keyOfHabit(h), name: h.name, day, body: [`${v.per === 'day' && v.goal === 1 && v.unit === 'rep' ? '오늘 할 습관' : goalText(h)}`, h.tiny ? `힘들면 ${h.tiny}만` : h.why ?? ''].filter(Boolean).join(' · '), ats })
    }
    this.looked = true; return out
  }

  // ── 봇에게 ──
  /** 봇이 읽는 글 — 화면과 같은 셈이다 */
  text(): string {
    const { rows, today } = this.view(); if (!rows.length) return '적어 둔 습관이 없어요'
    const line = (r: HabitRow): string => {
      const s = r.stat, now = s.ended ? '끝난 습관' : s.off ? '쉬는 중' : !r.on ? '오늘은 하는 날이 아님' : r.per === 'day' ? (r.small && r.value < r.goal ? '오늘 작게 함' : r.done ? '오늘 함' : r.value ? `오늘 ${r.value}/${amount(r, r.goal)}` : '오늘 아직') : `이번 ${r.per === 'week' ? '주' : '달'} ${r.value}/${amount(r, r.goal)}`
      const wk = r.per === 'day' ? `이번 주 ${[...s.cells.slice(-((new Date(`${today}T00:00:00`).getDay() + 6) % 7 + 1))].filter((c) => c === 'x' || c === 's').length}일` : ''
      const last = r.per === 'day' ? `지난 28일 중 ${s.last.did}일(하기로 한 ${s.last.of}일)` : `지난 ${s.last.of}${r.per === 'week' ? '주' : '달'} 중 ${s.last.did}${r.per === 'week' ? '주' : '달'} 채움`
      return `- ${r.name} — ${[goalText(r), repText(r), r.when].filter(Boolean).join(' · ')} | ${[now, wk, last, s.streak > 2 ? `${s.streak}${r.per === 'day' ? '일' : r.per === 'week' ? '주' : '달'}째 이어지는 중` : ''].filter(Boolean).join(' · ')}`
    }
    return [`${today} 기준 습관 ${rows.length}개. 하루 빠진 것은 문제로 말하지 않는다. «실패» 라고 하지 않는다. 목표나 설정을 바꾸는 것은 제안만 하고 사람이 화면에서 정한다.`, ...rows.map(line)].join('\n')
  }
  /** 봇이 사람 말을 듣고 적는다 */
  botLog(name: string, x: { day?: string; amount?: number; small?: boolean; undo?: boolean }): string {
    const n = name.trim().normalize('NFC'), defs = this.defs(), h = defs.find((v) => v.name === n) ?? (() => { const l = defs.filter((v) => v.name.includes(n) || n.includes(v.name)); return n && l.length === 1 ? l[0] : undefined })()
    if (!h) throw new Error(`그 습관을 찾지 못했어요. 있는 습관: ${defs.map((v) => v.name).join(' · ') || '없음'}`)
    const key = keyOfHabit(h), day = x.day || this.today()
    if (x.undo) this.put(key, day, { n: 0, small: false }, 'bot'); else if (x.small) this.put(key, day, { small: true }, 'bot'); else if (x.amount) this.log(key, x.amount, 'bot', this.dayOk(day)); else this.full(key, 'bot', this.dayOk(day))
    const r = rowOf(this.get(key), this.logs(), this.today()); return `${x.undo ? '뺐어요' : '적었어요'} · ${h.name} · ${day}${r.per === 'day' ? ` · 지난 28일 중 ${r.stat.last.did}일` : ` · 이번 ${r.per === 'week' ? '주' : '달'} ${r.value}/${amount(r, r.goal)}`}`
  }
  /** 정의 파일의 글 — 화면의 «파일로 보기» 가 없을 때도 봇이 옮길 수 있게 */
  lines(key: string): string { return habitLines(this.get(key)).join('\n') }
}
