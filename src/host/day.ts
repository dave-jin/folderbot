import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { INBOX_ID, onDay, readAdd, readDesc, toDayTodo, toHhmm, toMin, type DayProposal, type DayTodo, type TodayData } from '../core/day'
import { ymd } from '../core/due'
import { focusFileName } from '../core/focus'
import { HABITS_HEAD, HABITS_REL, formatHabit, habitsForFolder, habitsOn, parseHabitInput, parseHabits, readHabitLog, type Habit, type HabitLog } from '../core/habit'
import type { LineMeta } from '../core/todo'
import type { Bot, Frame, TodoItem } from '../core/types'
import { Gcal } from './gcal'
import { atomicWrite, ensureDir } from './paths'
import { readTodo, todoAdd, todoDelete, todoMeta, todoToggle } from './todoStore'

/**
 * «오늘» 의 호스트 쪽 (DY · 2026-12-21) — 폴더마다의 todo.md 와 Inbox 의 todo.md 를 모으고, 할 날 · 시각 · 습관 · 캘린더를 고친다.
 * 셈은 `core/day` · `core/habit`, 파일 쓰기는 `todoStore`, 캘린더는 `gcal` 이 한다.
 *
 * - Inbox 는 봇이 없는 폴더라 `inbox` 라는 이름으로 따로 다룬다. 파일은 `<볼트>/<Inbox 칸>/todo.md`, Inbox 칸이 없는 볼트는 루트 todo.md(오케스트레이터 것)를 쓴다.
 * - 줄 번호는 다른 손이 파일을 고치면 밀린다 — 고치기 전에 제목과 맞춰 보고, 다르면 409 로 돌려보낸다(할 일 토글과 같은 약속).
 */
export class DayError extends Error { constructor(public status: number, msg: string) { super(msg) } }
export interface Place { id: string; name: string; abs: string }
export interface DayDeps {
  root: string
  dataDir: string
  host: () => string
  bots: () => Bot[]
  inboxRel: () => string | undefined
  broadcast: (f: Frame) => void
  /** 호스트가 쓴 줄이라고 적어 둔다 — 봇 줄 지키는 장치(CK-3)가 사람 줄을 제안으로 돌리지 않게 */
  noteTitle: (botId: string, title: string) => void
  log?: (m: string) => void
  gcal?: Gcal
}
const STALE = '할 일 목록이 그사이 바뀌었어요 — 다시 읽었어요'

export class DayService {
  readonly gcal: Gcal
  constructor(private d: DayDeps) {
    this.gcal = d.gcal ?? new Gcal({ dataDir: d.dataDir, changed: () => d.broadcast({ ev: 'today' }), log: d.log })
  }

  // ── 자리 ──
  inbox(): Place | null {
    const rel = this.d.inboxRel(); if (!rel) return null
    return { id: INBOX_ID, name: 'Inbox', abs: join(this.d.root, rel) }
  }
  place(id: string): Place | null {
    if (id === INBOX_ID) { const i = this.inbox(); if (i) return i; id = this.d.bots().find((b) => b.orchestrator)?.id ?? '' }
    const b = this.d.bots().find((x) => x.id === id)
    return b ? { id: b.id, name: b.orchestrator ? '오케스트레이터' : b.displayName || b.name, abs: b.abs } : null
  }
  /** 집중 기록을 남길 폴더 — Inbox 안에 `.folderbot` 을 만들지 않고 볼트 루트에 남긴다 */
  recordAbs(id: string): string | null { return id === INBOX_ID ? this.d.root : this.place(id)?.abs ?? null }
  private places(): Place[] {
    const i = this.inbox()
    return [...(i ? [i] : []), ...this.d.bots().map((b) => this.place(b.id)!).filter(Boolean)]
  }
  private read(p: Place): TodoItem[] { try { return readTodo(p.abs) } catch { return [] } }

  // ── 모으기 ──
  data(day = ymd(new Date())): TodayData {
    const todos: DayTodo[] = [], near: DayTodo[] = [], proposals: DayProposal[] = []; const ids = new Set<string>()
    const [y, m, dd] = day.split('-').map(Number); const wk = ymd(new Date(y, m - 1, dd + 7))
    for (const p of this.places()) for (const t of this.read(p)) {
      if (t.gcal) ids.add(t.gcal)
      if (t.proposed && !t.done) proposals.push({ botId: p.id, folder: p.name, line: t.line, title: t.title, desc: readDesc(t.desc).memo })
      else if (onDay(t, day, p.id === INBOX_ID)) todos.push(toDayTodo(t, p.id, p.name, day))
      else if (!t.done && !t.sched && t.due && t.due <= wk) near.push(toDayTodo(t, p.id, p.name, day))
    }
    near.sort((a, b) => a.due!.localeCompare(b.due!))
    const cal = this.gcal.view(day)
    // 내가 만든 시간 칸은 할 일로 이미 보인다 — 일정으로 한 번 더 그리지 않는다
    return { day, todos, near: near.slice(0, 5), proposals, habits: this.habits(day), cal: { ...cal, events: cal.events.filter((e) => !ids.has(e.id)) } }
  }

  // ── 할 일 ──
  private at(id: string, line: number, title: string): { p: Place; t: TodoItem } {
    const p = this.place(id); if (!p) throw new DayError(404, '폴더를 찾지 못했어요')
    const t = this.read(p).find((x) => x.line === line)
    if (!t || t.title !== title) throw new DayError(409, STALE)
    return { p, t }
  }
  private sent(p: Place, items: TodoItem[]): void { if (p.id === INBOX_ID) this.d.broadcast({ ev: 'today' }); else this.d.broadcast({ ev: 'todo', botId: p.id, items }) }

  /** 폰이 끊긴 사이 적어 둔 것을 다시 보낼 때 같은 것이 두 번 적히지 않게 — 보낸 표를 기억한다 */
  private seen: string[] = []
  /** 한 줄 적기 — 폴더를 안 정하면 Inbox. 적은 할 날을 돌려준다(오늘이 아니면 화면이 말해 준다) */
  add(text: string, toId = INBOX_ID, qid = ''): { sched: string; folder: string } {
    const p = this.place(toId) ?? this.place(INBOX_ID); if (!p) throw new DayError(404, '적을 곳을 찾지 못했어요')
    const r = readAdd(text)
    const out = { sched: r.sched, folder: p.name }
    if (qid && this.seen.includes(qid)) return out
    const c = r.text.search(/:\s/); const t = (c > 0 ? r.text.slice(0, c) : r.text).trim(), desc = c > 0 ? r.text.slice(c + 1).trim() : ''
    if (!t) throw new DayError(400, '무엇을 할지 적어 주세요')
    if (!existsSync(p.abs)) ensureDir(p.abs)
    this.d.noteTitle(p.id, t)
    this.sent(p, todoAdd(p.abs, t, desc, 'me', '', { sched: r.sched, ...(r.at !== undefined ? { at: toHhmm(r.at) } : {}), ...(r.due ? { due: r.due } : {}) }))
    if (qid) this.seen = [...this.seen, qid].slice(-200)
    if (r.at !== undefined && this.gcal.on) void this.gcal.enqueue(() => this.syncCal(p, t))
    return out
  }

  /** 할 날과 시각 — `day` 가 null 이면 둘 다 뗀다. 시각이 바뀌면 캘린더의 시간 칸도 따라간다 */
  plan(id: string, line: number, title: string, day: string | null, at: number | null): void {
    const { p, t } = this.at(id, line, title)
    const hh = day && at !== null ? toHhmm(at) : undefined
    const keep = !!hh   // 시각이 없어지면 시간 칸을 지운다
    this.sent(p, todoMeta(p.abs, line, { sched: day ?? undefined, at: hh, ...(keep ? {} : { gcal: undefined }) }))
    if (!this.gcal.on) return
    if (!keep) { if (t.gcal) void this.gcal.enqueue(() => this.gcal.remove(t.gcal!)); return }
    void this.gcal.enqueue(() => this.syncCal(p, title))
  }
  /** 지금 줄에 적힌 대로 시간 칸을 맞춘다 — 줄 세워 도는 사이 줄이 또 바뀌었을 수 있어 그때 다시 읽는다 */
  private async syncCal(p: Place, title: string): Promise<void> {
    const cur = this.read(p).find((x) => x.title === title && !x.done && x.sched && x.at)
    if (!cur) return
    const from = toMin(cur.at)!, min = readDesc(cur.desc).min
    if (cur.gcal) { await this.gcal.update(cur.gcal, title, cur.sched!, from, min); return }
    const gid = await this.gcal.create(title, cur.sched!, from, min)
    const now = this.read(p).find((x) => x.title === title && !x.done && x.sched && x.at)
    // 만드는 사이 줄이 없어졌거나 시각을 뗐으면 방금 만든 칸을 도로 지운다
    if (!now) { await this.gcal.remove(gid); return }
    this.sent(p, todoMeta(p.abs, now.line, { gcal: gid }))
  }

  done(id: string, line: number, title: string, on: boolean): void { const { p } = this.at(id, line, title); this.sent(p, todoToggle(p.abs, line, on)) }
  /** 제안 넣기 — 정식 줄이 되고 오늘 할 일에 선다 */
  accept(id: string, line: number, title: string, day: string): void { const { p } = this.at(id, line, title); this.sent(p, todoMeta(p.abs, line, { proposed: false, sched: day })) }
  drop(id: string, line: number, title: string): void {
    const { p, t } = this.at(id, line, title)
    if (!t.proposed) throw new DayError(409, STALE)   // 그사이 정식 줄이 됐으면 지우지 않는다
    this.sent(p, todoDelete(p.abs, line))
  }
  /** Inbox 의 줄을 폴더로 — 먼저 옮길 곳에 쓰고 그다음 뺀다(중간에 죽어도 사라지지 않는다) */
  assign(line: number, title: string, toId: string): string {
    const { p, t } = this.at(INBOX_ID, line, title)
    const to = this.place(toId); if (!to || to.abs === p.abs) throw new DayError(404, '옮길 폴더를 찾지 못했어요')
    if (t.note) throw new DayError(400, '사진이나 프롬프트가 붙은 일은 여기서 못 옮겨요 — 파일에서 옮겨 주세요')
    const meta: Partial<LineMeta> = { due: t.due, sched: t.sched, at: t.at, gcal: t.gcal }
    this.d.noteTitle(to.id, t.title)
    this.sent(to, todoAdd(to.abs, t.title, t.desc, t.by, '', meta))
    this.sent(p, todoDelete(p.abs, line))
    return to.name
  }

  // ── 습관 ──
  private defs(): Habit[] { try { return parseHabits(readFileSync(join(this.d.root, HABITS_REL), 'utf8')) } catch { return [] } }
  private logs(): HabitLog[] {
    const dir = join(this.d.root, '.folderbot', 'habits')
    try { return readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => { try { return readHabitLog(readFileSync(join(dir, f), 'utf8')) } catch { return [] } }) } catch { return [] }
  }
  private habits(day: string) { const defs = this.defs(); return defs.length ? habitsOn(defs, this.logs(), day) : [] }
  habitAdd(text: string): Habit {
    const h = parseHabitInput(text); if (!h) throw new DayError(400, '습관 이름을 적어 주세요')
    if (this.defs().some((x) => x.name === h.name)) throw new DayError(409, `«${h.name}» 은 이미 있어요`)
    const f = join(this.d.root, HABITS_REL); ensureDir(join(this.d.root, '.folderbot'))
    const md = existsSync(f) ? readFileSync(f, 'utf8') : HABITS_HEAD
    const body = md.trimEnd(); const list = /^\s*- /.test(body.split('\n').pop() ?? '')
    atomicWrite(f, `${body}${list ? '\n' : '\n\n'}${formatHabit(h)}\n`)
    this.d.broadcast({ ev: 'today' })
    return h
  }
  habitLog(name: string, n: number, src: 'hand' | 'focus' = 'hand', now = new Date()): void {
    if (!Number.isFinite(n) || !n || Math.abs(n) > 1440) throw new DayError(400, '더할 양이 이상해요')
    if (!this.defs().some((x) => x.name === name)) throw new DayError(404, '그 습관을 찾지 못했어요')
    const dir = join(this.d.root, '.folderbot', 'habits'); ensureDir(dir)
    appendFileSync(join(dir, focusFileName(this.d.host())), JSON.stringify({ d: ymd(now), h: name, n, src, at: now.toISOString() }) + '\n')
    this.d.broadcast({ ev: 'today' })
  }
  /** 이 폴더에서 집중한 분을 이어진 습관에 더한다 — 더한 습관 이름을 돌려준다 */
  focused(botId: string, min: number): string[] {
    const b = this.d.bots().find((x) => x.id === botId); if (!b) return []
    const hit = habitsForFolder(this.defs(), [b.rel.split('/').pop(), b.rel, b.name, b.displayName])
    for (const h of hit) { try { this.habitLog(h.name, h.unit === 'min' ? min : 1, 'focus') } catch (e) { this.d.log?.(`습관에 못 더했어요: ${(e as Error).message}`) } }
    return hit.map((h) => h.name)
  }
}
