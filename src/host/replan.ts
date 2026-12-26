import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { addDays, hasMin, readDesc, toHhmm, toMin, type CalEvent } from '../core/day'
import { ymd } from '../core/due'
import { ASK_AT, PLAN_HEAD, PLAN_REL, PLAN_RULE, isMissed, planLate, readPlanRule, type AskLog, type Fixed, type Late, type MoveLog, type PlanRule, type ReplanBook, type ReplanRun, type ReplanView } from '../core/replan'
import { newTodoId, type LineMeta } from '../core/todo'
import type { TodoItem } from '../core/types'
import { DayError, type DayService, type Place } from './day'
import { atomicWrite, ensureDir } from './paths'
import { todoMeta } from './todoStore'

/**
 * 밀린 일 다시 잡기의 실행 (RL · 2026-12-26) — 셈은 `core/replan`. 오케스트레이터의 거두기 루틴이 하루 두 번 부른다(MCP `todo_replan`).
 *
 * 🔴 캘린더를 이어 두었는데 못 읽었으면 아무것도 옮기지 않는다 — 일정 위에 일을 겹쳐 놓지 않게.
 * 🔴 줄마다 앞의 날짜와 시각을 적어 둔 뒤 고친다. 되돌리기는 그 뒤로 사람이 안 건드린 줄만 되돌린다.
 * 기록은 볼트(`.folderbot/replan.json`)에 둔다 — 어느 맥의 화면에서도 같은 띠가 보이고 같은 것을 되돌린다. 쓰는 맥은 캘린더와 같은 주인 하나다.
 */
export const REPLAN_REL = '.folderbot/replan.json'
const KEEP = 40, SHOW_MS = 24 * 3600_000
export class Replan {
  constructor(private d: { root: string; day: DayService; owner?: () => string | undefined; now?: () => number; changed: () => void; log?: (m: string) => void }) {}
  private now(): number { return this.d.now?.() ?? Date.now() }
  private get file(): string { return join(this.d.root, REPLAN_REL) }
  private book(): ReplanBook { try { const r = JSON.parse(readFileSync(this.file, 'utf8')) as ReplanBook; return { runs: Array.isArray(r.runs) ? r.runs : [], count: r.count && typeof r.count === 'object' ? r.count : {} } } catch { return { runs: [], count: {} } } }
  private save(b: ReplanBook): void { ensureDir(join(this.d.root, '.folderbot')); atomicWrite(this.file, JSON.stringify({ runs: b.runs.slice(-KEEP), count: b.count }, null, 1)); this.d.changed() }
  rule(): PlanRule { const f = join(this.d.root, PLAN_REL); try { return readPlanRule(readFileSync(f, 'utf8')) } catch { return PLAN_RULE } }

  /** `dry` 면 셈만 한다 */
  async run(dry = false): Promise<{ run: ReplanRun; left: number }> {
    const by = this.d.owner?.(); if (by) throw new DayError(409, `밀린 일은 ${by} 에서 다시 잡아요`)
    const { day } = this.d, t = new Date(this.now()), today = ymd(t), now = t.getHours() * 60 + t.getMinutes(), rule = this.rule(), events = new Map<string, CalEvent[]>()
    if (day.gcal.on) {
      await day.gcal.refreshSpan(today, rule.days); const s = day.gcal.span(today, rule.days); if (s.state !== 'ok') throw new DayError(502, '구글 캘린더를 못 읽어서 밀린 일을 옮기지 않았어요')
      const mine = new Set(day.sync.gids()); for (const d of s.days) events.set(d.day, d.events.filter((e) => !mine.has(e.id)))
    }
    if (!dry && !existsSync(join(this.d.root, PLAN_REL))) { ensureDir(join(this.d.root, '.folderbot')); writeFileSync(join(this.d.root, PLAN_REL), PLAN_HEAD, { flag: 'wx' }) }
    const b = this.book(), rows = new Map<string, { p: Place; t: TodoItem }>(), late: Late[] = [], fixed: Fixed[] = []
    for (const x of day.all()) {
      if (x.t.done || x.t.proposed || x.t.someday) continue
      const { min } = readDesc(x.t.desc), at = toMin(x.t.at), k = `${x.p.id}|${x.p.rel ?? ''}|${x.t.line}`
      if (!isMissed({ sched: x.t.sched, due: x.t.due, at, min }, today, now)) { if (x.t.sched && x.t.sched >= today) fixed.push({ day: x.t.sched, min, ...(at !== undefined ? { at } : {}) }); continue }
      const c = x.t.id ? b.count[x.t.id] : undefined, n = c && c.day === x.t.sched ? c.n : 0
      rows.set(k, x); late.push({ key: k, title: x.t.title, min, timed: at !== undefined || hasMin(x.t.desc), ...(x.t.sched ? { sched: x.t.sched } : {}), ...(at !== undefined ? { at } : {}), ...(x.t.due ? { due: x.t.due } : {}), ...(x.t.flag ? { flag: true } : {}), n })
    }
    const plan = planLate({ late, fixed, events, today, now, rule }), run: ReplanRun = { key: newTodoId(), ts: this.now(), moves: [], ask: [], full: plan.full.length }
    const where = (x: { p: Place; t: TodoItem }, id: string) => ({ id, botId: x.p.id, ...(x.p.rel ? { rel: x.p.rel } : {}), title: x.t.title })
    const wrote = new Map<string, { p: Place; items: TodoItem[] }>(), put = (x: { p: Place; t: TodoItem }, m: Partial<LineMeta>) => wrote.set(`${x.p.id}|${x.p.rel ?? ''}`, { p: x.p, items: todoMeta(x.p.abs, x.t.line, m, x.p.rel) })
    const go: { log: MoveLog; x: { p: Place; t: TodoItem } }[] = []
    for (const m of plan.moves) {
      const x = rows.get(m.key)!, id = x.t.id ?? newTodoId(), log: MoveLog = { ...where(x, id), was: { ...(x.t.sched ? { sched: x.t.sched } : {}), ...(x.t.at ? { at: x.t.at } : {}), ...(x.t.due ? { due: x.t.due } : {}) }, now: { sched: m.day, ...(m.at !== undefined ? { at: toHhmm(m.at) } : {}) } }
      run.moves.push(log); go.push({ log, x })
      const c = b.count[id]; b.count[id] = { n: (c && c.day === x.t.sched ? c.n : 0) + (m.day !== x.t.sched ? 1 : 0), day: m.day }
    }
    for (const k of plan.ask) { const x = rows.get(k)!, id = x.t.id ?? newTodoId(); run.ask.push({ ...where(x, id), ...(x.t.due ? { due: x.t.due } : {}) }) }
    if (dry) return { run, left: 0 }
    // 앞의 값을 먼저 적는다 — 고치는 중에 꺼져도 되돌릴 수 있게
    const alive = new Set([...day.all()].map((x) => x.t.id)); for (const id of Object.keys(b.count)) if (!alive.has(id) && !run.moves.some((m) => m.id === id)) delete b.count[id]
    // 옮긴 것도 물을 것도 없으면 앞의 띠를 덮지 않는다. 아직 안 정한 물음은 새 띠로 데려온다
    if (!run.moves.length && !run.ask.length) return { run, left: 0 }
    b.runs.push(run); this.save(b)
    let left = 0
    for (const { log, x } of go) try { put(x, { id: log.id, sched: log.now.sched, at: log.now.at, ...(log.now.at ? {} : { gcal: undefined }) }) } catch (e) { left++; this.d.log?.(`밀린 일을 못 옮겼어요(${x.p.name}): ${(e as Error).message}`) }
    for (const k of plan.ask) { const x = rows.get(k)!; if (!x.t.id) try { put(x, { id: run.ask.find((a) => a.title === x.t.title && a.botId === x.p.id)!.id }) } catch { left++ } }
    for (const w of wrote.values()) day.sent(w.p, w.items)
    day.sync.kick(); return { run, left }
  }

  /** 화면의 띠 — 하루 안의 마지막 것. 되돌렸거나 닫았으면 없다. 그사이 끝냈거나 날을 다시 정한 물음은 뺀다 */
  view(): ReplanView | undefined {
    const r = this.book().runs.at(-1); if (!r || r.over || this.now() - r.ts > SHOW_MS) return undefined
    const at = new Map<string, { t: TodoItem }>(); if (r.ask.length) for (const x of this.d.day.all()) if (x.t.id) at.set(x.t.id, x)
    const today = ymd(new Date(this.now())), ask = r.ask.flatMap((a) => { const x = at.get(a.id); return !a.done && x && !x.t.done && !x.t.someday && (x.t.sched ?? x.t.due ?? today) < today ? [{ ...a, title: x.t.title, line: x.t.line }] : [] })
    return r.moves.length || ask.length ? { key: r.key, ts: r.ts, moves: r.moves, ask, full: r.full } : undefined
  }
  seen(key: string): void { const b = this.book(), r = b.runs.find((x) => x.key === key); if (r && !r.over) { r.over = 'seen'; this.save(b) } }
  /** 모두 되돌리기 — 우리가 놓은 자리에 그대로 있는 줄만. 되돌린 수와 그대로 둔 수 */
  undo(key: string): { back: number; kept: number } {
    const b = this.book(), r = b.runs.find((x) => x.key === key); if (!r || r.over === 'undone') throw new DayError(404, '되돌릴 것이 없어요')
    let back = 0; const at = new Map<string, { p: Place; t: TodoItem }>(); for (const x of this.d.day.all()) if (x.t.id) at.set(x.t.id, x)
    for (const m of r.moves) {
      const x = at.get(m.id); if (!x || x.t.done || x.t.sched !== m.now.sched || x.t.at !== m.now.at) continue
      this.d.day.sent(x.p, todoMeta(x.p.abs, x.t.line, { sched: m.was.sched, at: m.was.at, ...(m.was.at ? {} : { gcal: undefined }) }, x.p.rel)); back++
      const c = b.count[m.id]; if (c) { if (c.n > 1 && m.was.sched) b.count[m.id] = { n: c.n - 1, day: m.was.sched }; else delete b.count[m.id] }
    }
    r.over = 'undone'; this.save(b); this.d.day.sync.kick(); return { back, kept: r.moves.length - back }
  }
  /** 세 번 넘게 밀린 일을 사람이 정했다 — 이번 주에(가까운 빈자리) · 나중에 · 지우기. 돌려주는 것은 지웠을 때 되살릴 표 */
  answer(id: string, how: 'week' | 'someday' | 'drop'): { key?: string; day?: string } {
    const x = [...this.d.day.all()].find((v) => v.t.id === id); if (!x || x.t.done) throw new DayError(409, '할 일 목록이 그사이 바뀌었어요 — 다시 읽었어요')
    const who = x.p.rel ? `${x.p.id}|${x.p.rel}` : x.p.id, b = this.book(), a = b.runs.at(-1)?.ask.find((v) => v.id === id) as AskLog | undefined; let out: { key?: string; day?: string } = {}
    if (how === 'someday') this.d.day.someday(who, x.t.line, x.t.title, true)
    else if (how === 'drop') out = { key: this.d.day.remove(who, x.t.line, x.t.title) }
    else {
      const t = new Date(this.now()), today = ymd(t), rule = this.rule(), { min } = readDesc(x.t.desc), fixed: Fixed[] = [], ev = new Map<string, CalEvent[]>()
      for (const v of this.d.day.all()) if (!v.t.done && !v.t.proposed && v.t.sched && v.t.sched >= today) fixed.push({ day: v.t.sched, min: readDesc(v.t.desc).min, ...(v.t.at ? { at: toMin(v.t.at) } : {}) })
      if (this.d.day.gcal.on) for (const d of this.d.day.gcal.span(today, rule.days).days) ev.set(d.day, d.events)
      const m = planLate({ late: [{ key: id, title: x.t.title, min, timed: hasMin(x.t.desc) || !!x.t.at, n: 0, sched: today }], fixed, events: ev, today, now: t.getHours() * 60 + t.getMinutes(), rule }).moves[0]
      this.d.day.plan(who, x.t.line, x.t.title, m?.day ?? addDays(today, 1), m?.at ?? null); out = { day: m?.day ?? addDays(today, 1) }
    }
    delete b.count[id]; if (a) a.done = how; this.save(b); return out
  }
}
export { ASK_AT }
