import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Op, Slot, Want } from '../core/calSync'
import { INBOX_ID, addDays, onDay, readDesc, readTask, setMin, toDayTodo, toHhmm, toMin, type DayProposal, type DayTodo, type TodayData } from '../core/day'
import { ymd } from '../core/due'
import { focusFileName } from '../core/focus'
import { HABITS_HEAD, HABITS_REL, formatHabit, habitsForFolder, habitsOn, parseHabitInput, parseHabits, readHabitLog, type Habit, type HabitLog } from '../core/habit'
import { findFolders } from '../core/home'
import { toTaskRow, type TaskFolder, type TaskRow, type TasksData } from '../core/tasks'
import { newTodoId, parseTodo, setMetaLine, type LineMeta } from '../core/todo'
import type { Bot, Frame, TodoItem } from '../core/types'
import { CalSync, type Scan } from './calSync'
import { Gcal, GcalError } from './gcal'
import { atomicWrite, ensureDir } from './paths'
import { DocTodos } from './docTodos'
import { docInsert, docToggle, readTodo, todoAdd, todoDelete, todoEdit, todoMeta, todoPath, todoToggle } from './todoStore'
import { docItems } from '../core/docTodo'

/**
 * «오늘» 의 호스트 쪽 (DY · 2026-12-21) — 폴더마다의 todo.md 와 Inbox 의 todo.md 를 모으고, 할 날 · 시각 · 습관 · 캘린더를 고친다.
 * 셈은 `core/day` · `core/habit`, 파일 쓰기는 `todoStore`, 캘린더는 `gcal` 이 한다.
 *
 * - Inbox 는 봇이 없는 폴더라 `inbox` 라는 이름으로 따로 다룬다. 파일은 `<볼트>/<Inbox 칸>/todo.md`, Inbox 칸이 없는 볼트는 루트 todo.md(오케스트레이터 것)를 쓴다.
 * - 줄 번호는 다른 손이 파일을 고치면 밀린다 — 고치기 전에 제목과 맞춰 보고, 다르면 409 로 돌려보낸다(할 일 토글과 같은 약속).
 */
export class DayError extends Error { constructor(public status: number, msg: string) { super(msg) } }
/** 할 일이 적힌 곳 — `rel` 이 있으면 그 폴더의 문서, 없으면 todo.md */
export interface Place { id: string; name: string; abs: string; rel?: string }
/** 고칠 줄을 가리키는 이름 — 문서면 `봇|경로`. 캘린더 짝의 «어디에 적혔나» 도 같은 이름을 쓴다 */
const keyOf = (p: Place): string => (p.rel ? `${p.id}|${p.rel}` : p.id)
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
  /** 이 볼트의 캘린더를 다른 맥이 맞추면 그 맥 이름 — 루틴과 같은 주인(`.claude/ops.yml` 의 `host`). 여기가 맞추면 undefined */
  calOwner?: () => string | undefined
  /** 검사용 시계 */
  now?: () => number
}
const row = (t: TodoItem, p: Place, day: string): DayTodo => ({ ...toDayTodo(t, p.id, p.name, day), ...(p.rel ? { rel: p.rel } : {}) })
const STALE = '할 일 목록이 그사이 바뀌었어요 — 다시 읽었어요'

export class DayService {
  readonly gcal: Gcal
  /** CS · 할 일의 시각을 캘린더에 맞춘다. 파일을 고친 뒤에는 `sync.kick()` 만 부르면 된다 */
  readonly sync: CalSync
  /** UN · 문서 속 할 일 */
  readonly docs: DocTodos
  constructor(private d: DayDeps) {
    this.gcal = d.gcal ?? new Gcal({ dataDir: d.dataDir, changed: () => d.broadcast({ ev: 'today' }), log: d.log })
    this.gcal.linked = () => this.sync.retry()
    this.docs = new DocTodos({ bots: d.bots, now: d.now, log: d.log, changed: (id) => { d.broadcast({ ev: 'doctodo', botId: id }); this.sync.kick() } })
    this.sync = new CalSync({ file: join(d.dataDir, 'gcal-links.json'), gcal: this.gcal, now: d.now, owner: () => !d.calOwner?.(), log: d.log, changed: () => d.broadcast({ ev: 'today' }), scan: () => this.scan(), apply: (op) => this.fromCal(op), stamp: (id, gid) => this.stamp(id, gid) })
  }

  // ── 자리 ──
  inbox(): Place | null {
    const rel = this.d.inboxRel(); if (!rel) return null
    return { id: INBOX_ID, name: '인박스', abs: join(this.d.root, rel) }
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
  private read(p: Place): TodoItem[] { try { return p.rel ? docItems(readFileSync(join(p.abs, p.rel), 'utf8')) : readTodo(p.abs) } catch { return [] } }
  /** 폴더 하나의 할 일 전부 — todo.md 다음에 문서들 */
  private *each(p: Place): Generator<{ p: Place; t: TodoItem }> {
    for (const t of this.read(p)) yield { p, t }
    if (p.id !== INBOX_ID) for (const r of this.docs.rows(p.id)) for (const t of r.items) yield { p: { ...p, rel: r.rel }, t }
  }

  // ── 모으기 ──
  data(day = ymd(new Date())): TodayData {
    const by = this.gcal.on ? this.d.calOwner?.() : undefined
    const todos: DayTodo[] = [], near: DayTodo[] = [], proposals: DayProposal[] = []; const ids = new Set<string>(this.sync.gids()); let inbox = 0
    const [y, m, dd] = day.split('-').map(Number); const wk = ymd(new Date(y, m - 1, dd + 7))
    for (const f of this.places()) for (const { p, t } of this.each(f)) {
      if (t.gcal && !(t.id && this.sync.link(t.id)?.apart)) ids.add(t.gcal)
      if (t.proposed && !t.done) proposals.push({ botId: p.id, folder: p.name, line: t.line, title: t.title, desc: readDesc(t.desc).memo })
      else if (onDay(t, day)) todos.push(this.withCal(row(t, p, day), t))
      else if (p.id === INBOX_ID && !t.done && !t.sched && !t.due && !t.someday) inbox++
      else if (!t.done && !t.sched && t.due && t.due <= wk) near.push(row(t, p, day))
    }
    near.sort((a, b) => a.due!.localeCompare(b.due!))
    const cal = this.gcal.view(day)
    // 내가 만든 시간 칸은 할 일로 이미 보인다 — 일정으로 한 번 더 그리지 않는다
    return { day, todos, near: near.slice(0, 5), proposals, inbox, habits: this.habits(day), cal: { ...cal, events: cal.events.filter((e) => !ids.has(e.id)), ...this.syncView(by) } }
  }
  private syncView(by: string | undefined): Partial<TodayData['cal']> { return by ? { by } : this.gcal.on ? { late: this.sync.late(), out: this.sync.paused, held: this.sync.held().length, news: this.sync.news().map(({ id, title, was, now }) => ({ id, title, was, now })) } : {} }

  /** TS · «할 일» 화면의 자료 — 모든 폴더의 열린 줄 · 한 달 안에 끝낸 줄 · 폴더마다의 수 · `from` 부터 `n` 일의 일정 */
  tasks(from: string, n: number, day = ymd(new Date(this.d.now?.() ?? Date.now()))): TasksData {
    const todos: TaskRow[] = [], proposals: DayProposal[] = [], folders: TaskFolder[] = [], ids = new Set<string>(this.sync.gids()), old = addDays(day, -30)
    const bots = new Map(this.d.bots().map((b) => [b.id, b]))
    for (const p of this.places()) {
      let open = 0, done = 0
      for (const { p: at, t } of this.each(p)) {
        if (t.gcal && !(t.id && this.sync.link(t.id)?.apart)) ids.add(t.gcal)
        if (t.proposed && !t.done) { proposals.push({ botId: p.id, folder: p.name, line: t.line, title: t.title, desc: readDesc(t.desc).memo }); continue }
        if (t.done) done++; else open++
        if (!t.done || (t.doneAt && t.doneAt >= old)) todos.push(this.withCal(toTaskRow(row(t, at, day), t), t, day))
      }
      const b = bots.get(p.id); if (p.id !== INBOX_ID) folders.push({ id: p.id, name: p.name, group: b?.orchestrator ? '' : b?.section ?? '', open, done })
    }
    const { days, ...cal } = this.gcal.span(from, n)
    return { day, todos, proposals, folders, days: days.map((d) => ({ day: d.day, events: d.events.filter((e) => !ids.has(e.id)) })), cal: { ...cal, ...this.syncView(this.gcal.on ? this.d.calOwner?.() : undefined) } }
  }
  /** 칸에 «넣는 중 · 들어감 · 아직 안 들어감 · 연결 안 됨» 을 단다 */
  private withCal<T extends DayTodo>(d: T, t: TodoItem, day = ''): T {
    if (!this.gcal.on || d.at === undefined || this.d.calOwner?.()) return d
    const l = t.id ? this.sync.link(t.id) : undefined, m = t.id ? this.sync.mark(t.id, { title: d.title, day: t.sched!, at: d.at, min: d.min }) : undefined
    if ((d.done || (day && t.sched! < day)) && !l) return d   // 지난 날의 시각은 새로 넣지 않는다 — «넣는 중» 이라고 하지 않는다
    return { ...d, cal: m ?? (this.sync.paused ? 'auth' : 'busy'), ...(l?.locked ? { calKeep: true } : {}), ...(l?.url && /^https:\/\//.test(l.url) ? { calUrl: l.url } : {}) }
  }

  // ── 할 일 ──
  private at(id: string, line: number, title: string): { p: Place; t: TodoItem } {
    const c = id.indexOf('|'), rel = c < 0 ? undefined : id.slice(c + 1), f = this.place(c < 0 ? id : id.slice(0, c)); if (!f) throw new DayError(404, '폴더를 찾지 못했어요')
    if (rel && !this.docs.has(f.id, rel)) throw new DayError(404, '문서를 찾지 못했어요')   // 색인에 있는 문서만 — 아무 경로나 쓰지 않는다
    const p: Place = rel ? { ...f, rel } : f, t = this.read(p).find((x) => x.line === line)
    if (!t || t.title !== title) throw new DayError(409, STALE)
    return { p, t }
  }
  private sent(p: Place, items: TodoItem[]): void { if (p.rel) { this.docs.touch(p.id, p.rel); this.d.broadcast({ ev: 'files', botId: p.id }); this.d.broadcast({ ev: 'doctodo', botId: p.id }) } else if (p.id === INBOX_ID) this.d.broadcast({ ev: 'today' }); else this.d.broadcast({ ev: 'todo', botId: p.id, items }) }

  /** 폰이 끊긴 사이 적어 둔 것을 다시 보낼 때 같은 것이 두 번 적히지 않게 — 보낸 표를 기억한다 */
  private seen: string[] = []
  /**
   * 한 줄 적기 — 폴더를 안 정하면 Inbox. 글에서 할 날 · 시각 · 걸리는 시간 · 마감 · `#폴더` 를 읽는다(`core/day` 의 `readTask`).
   * `def` 는 글에 할 날이 없을 때 — «오늘» 화면은 오늘(기본), «할 일» 화면은 보던 목록을 따른다(null 은 날짜 없이).
   */
  add(text: string, toId = INBOX_ID, qid = '', def: { day?: string | null; at?: number; someday?: boolean } = {}): { sched?: string; folder: string; title: string; botId: string } {
    const now = new Date(this.d.now?.() ?? Date.now()), today = ymd(now), r = readTask(text, now)
    const tagged = r.tag ? findFolders(this.d.bots(), r.tag, 1)[0] : undefined; if (r.tag && !tagged) r.text = `${r.text} #${r.tag}`
    const p = this.place(tagged?.id ?? toId) ?? this.place(INBOX_ID); if (!p) throw new DayError(404, '적을 곳을 찾지 못했어요')
    const at = r.at ?? def.at, base = def.day === undefined ? today : def.day
    let sched = r.day ?? base ?? (at !== undefined ? today : undefined); if (sched && r.day && sched < today) sched = today
    const someday = !!def.someday && !sched
    const c = r.text.search(/:\s/); const t = (c > 0 ? r.text.slice(0, c) : r.text).trim(); let desc = c > 0 ? r.text.slice(c + 1).trim() : ''
    const out = { ...(sched ? { sched } : {}), folder: p.name, title: t, botId: p.id }
    if (qid && this.seen.includes(qid)) return out
    if (!t) throw new DayError(400, '무엇을 할지 적어 주세요')
    if (r.min) desc = setMin(desc, r.min)
    if (!existsSync(p.abs)) ensureDir(p.abs)
    this.d.noteTitle(p.id, t)
    this.sent(p, todoAdd(p.abs, t, desc, 'me', '', { ...(sched ? { sched } : {}), ...(sched && at !== undefined ? { at: toHhmm(at), id: newTodoId() } : {}), ...(r.due ? { due: r.due } : {}), ...(someday ? { someday } : {}) }))
    if (qid) this.seen = [...this.seen, qid].slice(-200)
    this.sync.kick()
    return out
  }

  /** 할 날과 시각 — `day` 가 null 이면 둘 다 뗀다. 시각이 바뀌면 캘린더의 시간 칸도 따라간다 */
  plan(id: string, line: number, title: string, day: string | null, at: number | null): void {
    const { p, t } = this.at(id, line, title)
    const hh = day && at !== null ? toHhmm(at) : undefined
    this.sent(p, todoMeta(p.abs, line, { sched: day ?? undefined, at: hh, someday: undefined, ...(hh ? { id: t.id ?? newTodoId() } : { gcal: undefined }) }, p.rel))
    this.sync.kick()
  }

  /** 걸리는 시간 — 설명의 «약 N분» 을 고친다 */
  len(id: string, line: number, title: string, min: number): void {
    const { p, t } = this.at(id, line, title); if (!Number.isInteger(min) || min < 15 || min > 600) throw new DayError(400, '걸리는 시간은 15분에서 10시간까지예요')
    this.sent(p, todoEdit(p.abs, line, t.title, setMin(t.desc, min), undefined, p.rel)); this.sync.kick()
  }

  /** TS · 나중으로 미루기 — 할 날과 시각을 뗀다. 끄면 «언제든» 으로 돌아온다 */
  someday(id: string, line: number, title: string, on: boolean): void {
    const { p } = this.at(id, line, title)
    this.sent(p, todoMeta(p.abs, line, on ? { someday: true, sched: undefined, at: undefined, gcal: undefined } : { someday: undefined }, p.rel)); this.sync.kick()
  }
  /** TS · 제목 · 설명 · 마감 고치기. 제목의 쌍점은 이 파일에서 설명과 가르는 자리라 모양이 같은 글자로 바꾼다 */
  edit(id: string, line: number, title: string, to: { title?: string; desc?: string; due?: string | null }): string {
    const { p, t } = this.at(id, line, title), clean = (s: string) => s.replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim()
    const name = to.title === undefined ? t.title : clean(to.title).replace(/:/g, '：'); if (!name) throw new DayError(400, '무엇을 할지 적어 주세요')
    this.d.noteTitle(p.id, name)
    this.sent(p, todoEdit(p.abs, line, name, to.desc === undefined ? t.desc : clean(to.desc), to.due, p.rel)); this.sync.kick()
    return name
  }
  /** 방금 지운 줄 — 되돌리기에 쓴다. 앱을 다시 켜면 비워진다 */
  private bin: { key: string; place: string; t: TodoItem; doc?: { rel: string; raw: string } }[] = []
  remove(id: string, line: number, title: string): string {
    const { p, t } = this.at(id, line, title), key = newTodoId()
    const doc = p.rel ? { rel: p.rel, raw: readFileSync(join(p.abs, p.rel), 'utf8').split(/\r?\n/)[line] } : undefined
    this.sent(p, todoDelete(p.abs, line, p.rel)); this.bin = [...this.bin, { key, place: p.id, t, ...(doc ? { doc } : {}) }].slice(-50); this.sync.kick()
    return key
  }
  /** 지운 것 되살리기. 캘린더 짝은 새 번호로 다시 만든다 — 옛 칸이 이미 지워졌으면 «구글에서 지웠다» 로 읽혀 시각까지 빠진다 */
  restore(key: string): void {
    const x = this.bin.find((b) => b.key === key), p = x && this.place(x.place); if (!x || !p) throw new DayError(404, '되살릴 것이 없어요')
    this.bin = this.bin.filter((b) => b !== x); const { t } = x
    if (x.doc) { const raw = setMetaLine(x.doc.raw, 0, { id: newTodoId(), gcal: undefined }); this.sent({ ...p, rel: x.doc.rel }, docInsert(p.abs, x.doc.rel, t.line, raw)); this.sync.kick(); return }
    this.d.noteTitle(p.id, t.title)
    this.sent(p, todoAdd(p.abs, t.title, t.desc, t.by, t.done ? '' : t.section, { due: t.due, sched: t.sched, at: t.at, ak: t.ak, note: t.note, someday: t.someday, ...(t.at ? { id: newTodoId() } : {}) })); this.sync.kick()
  }

  // ── 캘린더 맞추기 (CS) ──
  /**
   * 시각이 있는 줄을 모은다. 번호가 없는 줄에는 달고, 복사돼 번호가 겹친 줄에는 새 번호를 준다(먼저 읽힌 줄이 짝을 갖는다).
   * 🔴 todo.md 가 없거나 비었으면 «못 읽었다» 로 친다 — Dropbox 가 잠깐 비운 파일을 보고 캘린더를 지우지 않게.
   */
  private scan(): Scan {
    const docs = this.docs, want: Want[] = [], seen = new Set<string>(), read = new (class extends Set<string> { override has(k: string): boolean { return super.has(k) || docs.known(k) } })(), today = ymd(new Date(this.d.now?.() ?? Date.now()))
    for (const p of this.places().flatMap((f): Place[] => [f, ...(f.id === INBOX_ID ? [] : docs.rows(f.id).map((r) => ({ ...f, rel: r.rel })))])) {
      let items: TodoItem[]
      try { const md = readFileSync(p.rel ? join(p.abs, p.rel) : todoPath(p.abs), 'utf8'); if (!md.trim()) continue; items = p.rel ? docItems(md) : parseTodo(md) } catch { continue }
      read.add(keyOf(p)); let wrote: TodoItem[] | null = null
      for (const t of items) {
        const timed = !!t.sched && !!t.at && !t.proposed, twice = !!t.id && seen.has(t.id)
        let { id, gcal } = t
        if (twice || (timed && !id && !t.done && (t.sched! >= today || gcal))) { id = newTodoId(); if (twice) gcal = undefined; try { wrote = todoMeta(p.abs, t.line, { id, gcal }, p.rel) } catch (e) { this.d.log?.(`할 일 번호를 못 적었어요(${p.name}): ${(e as Error).message}`); continue } }   // 못 쓰는 폴더 하나가 나머지를 멈추지 않게
        if (!id) continue
        seen.add(id)
        if (timed) want.push({ id, botId: keyOf(p), title: t.title, day: t.sched!, at: toMin(t.at)!, min: readDesc(t.desc).min, done: t.done, ...(gcal ? { gid: gcal } : {}) })
      }
      if (wrote) this.sent(p, wrote)
    }
    return { want, seen, read }
  }
  private byId(id: string): { p: Place; t: TodoItem } | null {
    for (const f of this.places()) for (const x of this.each(f)) if (x.t.id === id) return x.p.rel ? { p: x.p, t: this.read(x.p).find((t) => t.id === id) ?? x.t } : x
    return null
  }
  private stamp(id: string, gid: string | undefined): void { const x = this.byId(id); if (x && x.t.gcal !== gid && !(gid && !x.t.at)) this.sent(x.p, todoMeta(x.p.abs, x.t.line, { gcal: gid }, x.p.rel)) }
  private slot(x: { p: Place; t: TodoItem }, day: string, at: number, min: number): void {
    if (readDesc(x.t.desc).min !== min) todoEdit(x.p.abs, x.t.line, x.t.title, setMin(x.t.desc, min), undefined, x.p.rel)
    this.sent(x.p, todoMeta(x.p.abs, x.t.line, { sched: day, at: toHhmm(at) }, x.p.rel))
  }
  /** 구글에서 옮기거나 지운 것을 줄에 옮긴다 — 지웠으면 시각만 떼고 할 일은 남긴다 */
  private fromCal(op: Extract<Op, { k: 'pull' | 'unplace' }>): void {
    const x = this.byId(op.id); if (!x) return
    if (op.k === 'pull') this.slot(x, op.day, op.at, op.min); else this.sent(x.p, todoMeta(x.p.abs, x.t.line, { at: undefined, gcal: undefined }, x.p.rel))
  }
  /** 구글에서 바뀌어 따라간 것을 앞 시각으로 되돌린다 */
  undo(id: string): void {
    const n = this.sync.news().find((v) => v.id === id), x = this.byId(id); if (!n || !x) throw new DayError(409, STALE)
    this.slot(x, n.was.day, n.was.at, n.was.min); this.sync.seen(id); this.sync.kick()
  }

  // ── 구글 일정 고치기 (GC) ──
  /** 구글이 거절한 까닭을 화면이 읽을 말로. 다른 맥이 맞추는 볼트면 여기서는 안 쓴다 */
  private async onGoogle(f: () => Promise<void>): Promise<void> {
    const by = this.d.calOwner?.(); if (by) throw new DayError(409, `구글 일정은 ${by} 에서 고쳐 주세요`)
    try { await f() } catch (e) { if (!(e instanceof GcalError)) throw e; this.d.log?.(`구글 일정을 못 고쳤어요(${e.kind}): ${e.message}`); throw new DayError(e.kind === 'net' ? 502 : 409, e.message) }
  }
  eventEdit(cal: string, id: string, was: Slot, to: Slot): Promise<void> { return this.onGoogle(() => this.gcal.edit(cal, id, was, to)) }
  eventDrop(cal: string, id: string, was: Slot): Promise<void> { return this.onGoogle(() => this.gcal.drop(cal, id, was)) }
  eventRevive(cal: string, id: string): Promise<void> { return this.onGoogle(() => this.gcal.revive(cal, id)) }

  done(id: string, line: number, title: string, on: boolean): void { const { p } = this.at(id, line, title); this.sent(p, p.rel ? docToggle(p.abs, p.rel, line, on) : todoToggle(p.abs, line, on)); this.sync.kick() }
  /** 제안 넣기 — 정식 줄이 되고 그날 할 일에 선다. `day` 가 null 이면 날짜 없이(«할 일» 화면의 폴더 목록) */
  accept(id: string, line: number, title: string, day: string | null): void { const { p } = this.at(id, line, title); this.sent(p, todoMeta(p.abs, line, { proposed: false, ...(day ? { sched: day } : {}) })) }
  drop(id: string, line: number, title: string): void {
    const { p, t } = this.at(id, line, title)
    if (!t.proposed) throw new DayError(409, STALE)   // 그사이 정식 줄이 됐으면 지우지 않는다
    this.sent(p, todoDelete(p.abs, line))
  }
  /** 줄을 다른 폴더로 — 먼저 옮길 곳에 쓰고 그다음 뺀다(중간에 죽어도 사라지지 않는다). 캘린더 짝은 줄 번호로 따라간다 */
  assign(line: number, title: string, toId: string, fromId = INBOX_ID): string {
    const { p, t } = this.at(fromId, line, title)
    const to = this.place(toId); if (!to || to.abs === p.abs) throw new DayError(404, '옮길 폴더를 찾지 못했어요')
    if (p.rel) throw new DayError(400, '문서에 적은 일은 그 문서와 함께 있어요 — 문서를 옮기면 같이 가요')
    if (t.note) throw new DayError(400, '사진이나 프롬프트가 붙은 일은 여기서 못 옮겨요 — 파일에서 옮겨 주세요')
    const meta: Partial<LineMeta> = { due: t.due, sched: t.sched, at: t.at, gcal: t.gcal, id: t.id, ak: t.ak, someday: t.someday }
    this.d.noteTitle(to.id, t.title)
    this.sent(to, todoAdd(to.abs, t.title, t.desc, t.by, '', meta))
    this.sent(p, todoDelete(p.abs, line))
    this.sync.kick()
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
