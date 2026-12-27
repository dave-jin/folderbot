import { appendFileSync, existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'
import type { Op, Slot, Want } from '../core/calSync'
import { INBOX_ID, addDays, onDay, readDesc, readTask, setMin, toDayTodo, toHhmm, toMin, type DayProposal, type DayTodo, type TodayData } from '../core/day'
import { ymd } from '../core/due'
import { focusFileName } from '../core/focus'
import { HABITS_HEAD, HABITS_REL, formatHabit, habitsForFolder, habitsOn, parseHabitInput, parseHabits, readHabitLog, type Habit, type HabitLog } from '../core/habit'
import { findFolders } from '../core/home'
import { toTaskRow, type TaskDetail, type TaskFolder, type TaskHas, type TaskPatch, type TaskRow, type TasksData } from '../core/tasks'
import { joinPast, readPast, readText, writeText } from '../core/taskText'
import { anchor, firstDayOf, formatRule, parseRule } from '../core/repeat'
import { addSection, cleanSection, cleanTag, dropSection, moveSection, moveToSection, newTodoId, parseTodo, renameSection, setMetaLine, splitTags, todoSections, type LineMeta } from '../core/todo'
import { ASSET_DIR, isUrl, noteRel, type NoteLink } from '../core/todoNote'
import type { Bot, Frame, TodoItem } from '../core/types'
import { CalSync, type Scan } from './calSync'
import { Gcal, GcalError } from './gcal'
import { atomicWrite, ensureDir } from './paths'
import { DocTodos } from './docTodos'
import { Replan } from './replan'
import { assetSweep, docInsert, docToggle, noteCopy, noteDrop, noteFileAdd, noteRead, noteWrite, readTodo, rollDone, todoAdd, todoCheck, todoDelete, todoEdit, todoMeta, todoPath, todoRewrite, type NotePatch } from './todoStore'
import { docItems } from '../core/docTodo'

/**
 * «오늘» 의 호스트 쪽 (DY · 2026-12-21) — 폴더마다의 todo.md 와 Inbox 의 todo.md 를 모으고, 할 날 · 시각 · 습관 · 캘린더를 고친다.
 * 셈은 `core/day` · `core/habit`, 파일 쓰기는 `todoStore`, 캘린더는 `gcal` 이 한다.
 *
 * - 인박스 · 언젠가 · 폴더가 없는 일은 볼트 맨 위 todo.md 한 곳에 산다(2026-12-26 Dave: «오케스트레이터의 기본 볼트안에 todo 에서 관리하고»). 화면에서는 `inbox` 이고
 *   오케스트레이터와 같은 파일이다 — 같은 줄이 두 번 읽히지 않게 자리는 하나만 내놓는다. 옛 자리(`<Inbox 칸>/todo.md`)에 적힌 줄은 `tend()` 가 옮겨 온다.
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
  /** RL · 밀린 일 다시 잡기 */
  readonly replan: Replan
  constructor(private d: DayDeps) {
    this.gcal = d.gcal ?? new Gcal({ dataDir: d.dataDir, changed: () => d.broadcast({ ev: 'today' }), log: d.log })
    this.gcal.linked = () => this.sync.retry()
    this.replan = new Replan({ root: d.root, day: this, owner: d.calOwner, now: d.now, log: d.log, changed: () => d.broadcast({ ev: 'today' }) })
    this.docs = new DocTodos({ bots: d.bots, now: d.now, log: d.log, changed: (id) => { d.broadcast({ ev: 'doctodo', botId: id }); this.sync.kick() } })
    this.sync = new CalSync({ file: join(d.dataDir, 'gcal-links.json'), gcal: this.gcal, now: d.now, owner: () => !d.calOwner?.(), log: d.log, changed: () => d.broadcast({ ev: 'today' }), scan: () => this.scan(), apply: (op) => this.fromCal(op), stamp: (id, gid) => this.stamp(id, gid) })
  }

  // ── 자리 ──
  inbox(): Place { return { id: INBOX_ID, name: '인박스', abs: this.d.root } }
  place(id: string): Place | null {
    if (id === INBOX_ID) return this.inbox()
    const b = this.d.bots().find((x) => x.id === id)
    return b ? (b.orchestrator ? this.inbox() : { id: b.id, name: b.displayName || b.name, abs: b.abs }) : null
  }
  /** 문서 색인과 화면 소식은 봇 이름으로 다닌다 — 인박스의 봇은 오케스트레이터다 */
  private botOf(p: Place): string { return p.id === INBOX_ID ? this.d.bots().find((b) => b.orchestrator)?.id ?? INBOX_ID : p.id }
  /** 집중 기록을 남길 폴더 — Inbox 안에 `.folderbot` 을 만들지 않고 볼트 루트에 남긴다 */
  recordAbs(id: string): string | null { return id === INBOX_ID ? this.d.root : this.place(id)?.abs ?? null }
  private places(): Place[] {
    return [this.inbox(), ...this.d.bots().filter((b) => !b.orchestrator).map((b) => this.place(b.id)!).filter(Boolean)]
  }
  private read(p: Place): TodoItem[] { try { return p.rel ? docItems(readFileSync(join(p.abs, p.rel), 'utf8')) : readTodo(p.abs) } catch { return [] } }
  /** 폴더 하나의 할 일 전부 — todo.md 다음에 문서들 */
  *each(p: Place): Generator<{ p: Place; t: TodoItem }> {
    for (const t of this.read(p)) yield { p, t }
    for (const r of this.docs.rows(this.botOf(p))) for (const t of r.items) yield { p: { ...p, rel: r.rel }, t }
  }

  /** 볼트의 할 일 전부 — 재배치와 봇 도구가 쓴다 */
  *all(): Generator<{ p: Place; t: TodoItem }> { for (const p of this.places()) yield* this.each(p) }
  /** 할 일로 이미 보이는 구글 일정들 — 일정으로 한 번 더 그리거나 울리지 않는다 */
  calIds(rows: Iterable<{ t: TodoItem }> = this.all()): Set<string> { const ids = new Set<string>(this.sync.gids()); for (const { t } of rows) if (t.gcal && !(t.id && this.sync.link(t.id)?.apart)) ids.add(t.gcal); return ids }
  /** RP · 1분마다 — 봇이나 편집기가 파일에서 바로 끝낸 반복의 다음 줄을 마저 만든다. 두 맥이 같이 만들지 않게 주인만 한다 */
  tend(): void {
    if (this.d.calOwner?.()) return; this.gather(); const todo = new Map<string, Place>()
    for (const { p, t } of this.all()) if (t.done && t.rep) todo.set(keyOf(p), p)
    for (const p of todo.values()) try { const items = rollDone(p.abs, p.rel); if (items) this.sent(p, items) } catch (e) { this.d.log?.(`반복의 다음 줄을 못 만들었어요(${p.name}): ${(e as Error).message}`) }
  }

  /** 옛 인박스 자리(`<Inbox 칸>/todo.md`)에 적힌 줄을 볼트 맨 위로 옮긴다 — 옛 판이 도는 맥이나 바깥 봇이 거기 적어도 플래너에 선다 */
  private gather(): void {
    const rel = this.d.inboxRel(); if (!rel) return
    const from: Place = { id: INBOX_ID, name: '인박스', abs: join(this.d.root, rel) }, to = this.inbox(); if (from.abs === to.abs) return
    for (let n = 0; n < 500; n++) { const t = this.read(from)[0]; if (!t) return; try { this.carry(from, t, to, t.section) } catch (e) { this.d.log?.(`옛 인박스의 할 일을 못 옮겼어요: ${(e as Error).message}`); return } }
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
    const replan = this.replan.view()
    return { day, todos, near: near.slice(0, 5), proposals, ...(replan ? { replan } : {}), inbox, habits: this.habits(day), cal: { ...cal, events: cal.events.filter((e) => !ids.has(e.id)), ...this.syncView(by) } }
  }
  private syncView(by: string | undefined): Partial<TodayData['cal']> { return by ? { by } : this.gcal.on ? { late: this.sync.late(), out: this.sync.paused, held: this.sync.held().length, news: this.sync.news().map(({ id, title, was, now }) => ({ id, title, was, now })) } : {} }

  /** TS · «할 일» 화면의 자료 — 모든 폴더의 열린 줄 · 한 달 안에 끝낸 줄 · 폴더마다의 수 · `from` 부터 `n` 일의 일정 */
  tasks(from: string, n: number, day = ymd(new Date(this.d.now?.() ?? Date.now()))): TasksData {
    const todos: TaskRow[] = [], proposals: DayProposal[] = [], folders: TaskFolder[] = [], ids = new Set<string>(this.sync.gids()), old = addDays(day, -30); let inboxSections: string[] = []
    const bots = new Map(this.d.bots().map((b) => [b.id, b]))
    for (const p of this.places()) {
      let open = 0, done = 0; const secs = this.sections(p)
      for (const { p: at, t } of this.each(p)) {
        if (t.gcal && !(t.id && this.sync.link(t.id)?.apart)) ids.add(t.gcal)
        if (t.proposed && !t.done) { proposals.push({ botId: p.id, folder: p.name, line: t.line, title: t.title, desc: readDesc(t.desc).memo }); continue }
        if (t.done) done++; else open++
        if (!t.done || (t.doneAt && t.doneAt >= old)) todos.push(this.withCal(toTaskRow(row(t, at, day), t, { section: !at.rel && secs.includes(t.section) ? t.section : '', has: this.has(at, t) }), t, day))
      }
      const b = bots.get(p.id); if (p.id !== INBOX_ID) folders.push({ id: p.id, name: p.name, group: b?.section ?? '', open, done, ...(secs.length ? { sections: secs } : {}) }); else inboxSections = secs
    }
    const { days, ...cal } = this.gcal.span(from, n)
    return { day, todos, proposals, folders, ...(inboxSections.length ? { inboxSections } : {}), days: days.map((d) => ({ day: d.day, events: d.events.filter((e) => !ids.has(e.id)) })), cal: { ...cal, ...this.syncView(this.gcal.on ? this.d.calOwner?.() : undefined) } }
  }
  /** TD · 폴더의 섹션 — todo.md 의 `## 제목`(`core/todo` 의 todoSections) */
  sections(p: Place): string[] { try { return todoSections(readFileSync(todoPath(p.abs), 'utf8')) } catch { return [] } }
  /** 줄에 아이콘을 달려고 세부 파일을 매번 읽지 않는다 — 파일이 그대로면 기억한 것을 쓴다 */
  private seenNotes = new Map<string, { at: number; has: TaskHas | undefined }>()
  private has(p: Place, t: TodoItem): TaskHas | undefined {
    if (!t.note) return undefined
    const f = join(p.abs, noteRel(t.note)); let at = 0; try { at = statSync(f).mtimeMs } catch { return undefined }
    const was = this.seenNotes.get(f); if (was?.at === at) return was.has
    const n = noteRead(p.abs, t.note), h: TaskHas = { ...(n.body ? { text: true } : {}), ...(n.links.length ? { links: n.links.length } : {}), ...(n.files.length + n.images.length ? { files: n.files.length + n.images.length } : {}) }, has = Object.keys(h).length ? h : undefined
    this.seenNotes.set(f, { at, has }); return has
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
    if (rel && !this.docs.has(this.botOf(f), rel)) throw new DayError(404, '문서를 찾지 못했어요')   // 색인에 있는 문서만 — 아무 경로나 쓰지 않는다
    const p: Place = rel ? { ...f, rel } : f, t = this.read(p).find((x) => x.line === line)
    if (!t || t.title !== title) throw new DayError(409, STALE)
    return { p, t }
  }
  sent(p: Place, items: TodoItem[]): void {
    const botId = this.botOf(p)
    if (p.rel) { this.docs.touch(botId, p.rel); this.d.broadcast({ ev: 'files', botId }); this.d.broadcast({ ev: 'doctodo', botId }) }
    else if (botId === INBOX_ID) this.d.broadcast({ ev: 'today' }); else this.d.broadcast({ ev: 'todo', botId, items })
  }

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
    const c = r.text.search(/:\s/); let t = (c > 0 ? r.text.slice(0, c) : r.text).trim(), desc = c > 0 ? r.text.slice(c + 1).trim() : ''
    const g = splitTags(desc ? `${t}: ${desc}` : t); if (desc) desc = g.text.slice(t.length + 1).trim(); else t = g.text   // 끝의 #말은 태그다 — 돌려주는 이름에는 안 든다
    const out = { ...(sched ? { sched } : {}), folder: p.name, title: t, botId: p.id }
    if (qid && this.seen.includes(qid)) return out
    if (!t) throw new DayError(400, '무엇을 할지 적어 주세요')
    if (r.min) desc = setMin(desc, r.min)
    if (!existsSync(p.abs)) ensureDir(p.abs)
    this.d.noteTitle(this.botOf(p), t)
    this.sent(p, todoAdd(p.abs, t, desc, 'me', '', { ...(sched ? { sched } : {}), ...(sched && at !== undefined ? { at: toHhmm(at), id: newTodoId() } : {}), ...(r.due ? { due: r.due } : {}), ...(someday ? { someday } : {}), ...(g.tags.length ? { tags: g.tags } : {}), ...(r.rep && sched ? { rep: formatRule(anchor(parseRule(r.rep)!, sched)) } : {}) }))
    if (qid) this.seen = [...this.seen, qid].slice(-200)
    this.sync.kick()
    return out
  }

  /** EV · 창에서 칸마다 골라 만든 할 일 — 이름에서 날이나 시각을 읽지 않는다. 지난 날에는 만들지 않는다 */
  make(toId: string, x: { title: string; day?: string; at?: number; min?: number; due?: string; rule?: string; body?: string }): { botId: string; line: number; title: string; folder: string } {
    const today = ymd(new Date(this.d.now?.() ?? Date.now())), p = this.place(toId || INBOX_ID); if (!p) throw new DayError(404, '적을 곳을 찾지 못했어요')
    const title = x.title.replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim().replace(/:/g, '：'); if (!title) throw new DayError(400, '무엇을 할지 적어 주세요')
    if (x.min !== undefined && !(Number.isInteger(x.min) && x.min >= 5 && x.min <= 600)) throw new DayError(400, '걸리는 시간은 10시간까지예요')
    const r = x.rule ? parseRule(x.rule) : null; if (x.rule && !r) throw new DayError(400, '반복을 못 읽었어요')
    if (x.day && x.day < today) throw new DayError(400, '지난 날에는 할 일을 만들 수 없어요')
    const rule = r ? anchor(r, x.day ?? today) : null, day = rule ? firstDayOf(rule, x.day ?? today) ?? x.day : x.day, id = newTodoId()
    if (!existsSync(p.abs)) ensureDir(p.abs)
    this.d.noteTitle(this.botOf(p), title)
    const items = todoAdd(p.abs, title, x.min ? setMin('', x.min) : '', 'me', '', { id, ...(day ? { sched: day, ...(x.at !== undefined ? { at: toHhmm(x.at) } : {}) } : {}), ...(x.due ? { due: x.due } : {}), ...(rule ? { rep: formatRule(rule) } : {}) }); this.sent(p, items)
    const t = items.find((i) => i.id === id)!; if (x.body?.trim()) this.save(p.id, t.line, t.title, { body: x.body.trim() })
    this.sync.kick(); return { botId: p.id, line: t.line, title: t.title, folder: p.name }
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
    this.d.noteTitle(this.botOf(p), name)
    const items = todoEdit(p.abs, line, name, to.desc === undefined ? t.desc : clean(to.desc), to.due, p.rel); this.sent(p, items); this.sync.kick()
    return this.named(p, items, line, name)
  }

  /** 다 쓴 뒤 그 줄의 진짜 제목 — 이름 끝의 `#말` 은 태그가 되어 제목에서 빠진다. 화면은 이 이름으로 그 줄을 다시 찾는다 */
  private named(p: Place, items: TodoItem[] | undefined, line: number, name: string): string { const got = items?.find((v) => v.line === line)?.title ?? name; if (got !== name) this.d.noteTitle(this.botOf(p), got); return got }

  // ── 상세 편집 (TD · 2026-12-26) ──
  /** 폴더의 할 일 칸이 줄 말고 더 알아야 하는 것 — 섹션(빈 것까지)과 줄마다 든 것 */
  side(id: string): { sections: string[]; has: Record<number, TaskHas> } {
    const p = this.place(id); if (!p) throw new DayError(404, '폴더를 찾지 못했어요')
    const has: Record<number, TaskHas> = {}; let md = ''; try { md = readFileSync(todoPath(p.abs), 'utf8') } catch { /* 아직 todo.md 가 없다 */ }
    for (const t of parseTodo(md)) { const h = this.has(p, t); if (h) has[t.line] = h }
    return { sections: this.sections(p), has }
  }
  /** 할 일 하나를 다 읽는다 — 긴 내용 · 지난 경위 · 링크 · 첨부는 세부 파일에 있다 */
  detail(id: string, line: number, title: string): TaskDetail {
    const { p, t } = this.at(id, line, title), n = noteRead(p.abs, t.note, t.title), x = readText(t.desc, n), base = relative(this.d.root, p.abs).split(sep).join('/'), secs = p.rel ? [] : this.sections(p)
    const info = (rel: string) => { let size: number | undefined, dir = false; try { const st = statSync(join(p.abs, rel)); size = st.size; dir = st.isDirectory() } catch { /* 없어진 파일 */ } return { rel, name: this.nameOf(rel, t.note), own: rel.startsWith(`${ASSET_DIR}/`), ...(size === undefined ? { gone: true } : { size }), ...(dir ? { dir } : {}) } }
    return { title: t.title, line: t.line, base, body: x.body, first: x.first, min: x.hasMin ? x.min : null, past: x.past, links: n.links, files: [...n.images.map((f) => ({ ...info(`${ASSET_DIR}/${f}`), image: true })), ...n.files.map(info)], prompt: n.prompt, flag: !!t.flag, tags: t.tags ?? [], section: secs.includes(t.section) ? t.section : '', sections: secs, ...(t.due ? { due: t.due } : {}) }
  }
  private nameOf(rel: string, note?: string): string { const b = basename(rel); return note && rel.startsWith(`${ASSET_DIR}/${note}-`) ? b.slice(note.length + 1) : b }
  /** 고친 칸만 보낸다. 줄의 글 · 세부 파일 · 표식을 한 번에 쓴다. 돌려주는 것은 바뀐 제목 */
  save(id: string, line: number, title: string, to: TaskPatch): string {
    const { p, t } = this.at(id, line, title), clean = (s: string) => s.replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim(), n = noteRead(p.abs, t.note, t.title)
    const name = to.name === undefined ? t.title : clean(to.name).replace(/:/g, '：'); if (!name) throw new DayError(400, '무엇을 할지 적어 주세요')
    if (to.min !== undefined && to.min !== null && !(Number.isInteger(to.min) && to.min >= 5 && to.min <= 600)) throw new DayError(400, '걸리는 시간은 10시간까지예요')
    const patch: NotePatch = {}; let desc = t.desc
    if (to.body !== undefined || to.first !== undefined || to.min !== undefined) {
      const w = writeText(t.desc, n, { ...(to.body !== undefined ? { body: to.body.slice(0, 200_000) } : {}), ...(to.first !== undefined ? { first: clean(to.first) } : {}), ...(to.min !== undefined ? { min: to.min } : {}) })
      desc = clean(w.desc); if (w.body !== n.body) patch.body = w.body; if (w.history !== n.history) patch.history = w.history
    }
    if (to.links) patch.links = this.links(to.links)
    const dropped: string[] = []
    if (to.files) {
      const own = (f: string) => f.startsWith(`${ASSET_DIR}/`), had = [...n.images.map((f) => `${ASSET_DIR}/${f}`), ...n.files], next = [...new Set(to.files)].filter((f) => had.includes(f) || this.inVault(p, f))
      const img = (f: string) => own(f) && (n.images.includes(basename(f)) || (!n.files.includes(f) && /^[^/]+-\d+\.(png|jpe?g|gif|webp|heic|heif)$/i.test(basename(f)))); patch.images = next.filter(img).map((f) => basename(f)); patch.files = next.filter((f) => !img(f)); dropped.push(...had.filter((f) => own(f) && !next.includes(f)).map((f) => basename(f)))
    }
    // 새로 줄 것이 없으면 세부 파일을 만들지 않는다 — 이름만 고쳐도 파일이 하나씩 생기지 않게
    const some = Object.values(patch).some((v) => (typeof v === 'string' ? v.trim() : (v as unknown[] | undefined)?.length)); let items: TodoItem[] | undefined, note = t.note
    if (t.note ? Object.keys(patch).length : some) { const r = noteWrite(p.abs, line, patch, p.rel); if (r) { items = r.items; note = r.id } }
    if (name !== t.title || desc !== t.desc || to.due !== undefined) { this.d.noteTitle(this.botOf(p), name); items = todoEdit(p.abs, line, name, desc, to.due, p.rel) }
    if (to.flag !== undefined || to.tags) items = todoMeta(p.abs, line, { ...(to.flag !== undefined ? { flag: to.flag || undefined } : {}), ...(to.tags ? { tags: [...new Set(to.tags.map(cleanTag).filter(Boolean))].slice(0, 12) } : {}) }, p.rel)
    const got = this.named(p, items, line, name)
    if (items) { this.sent(p, items); if (Object.keys(patch).length) this.d.broadcast({ ev: 'files', botId: this.botOf(p) }); this.sync.kick() }
    if (note) for (const f of dropped) this.sweep(p.abs, note, f)
    return got
  }
  private links(l: NoteLink[]): NoteLink[] { const out: NoteLink[] = []; for (const x of l) { const url = String(x?.url ?? '').trim(); if (isUrl(url) && !out.some((y) => y.url === url)) out.push({ url: url.slice(0, 2000), title: String(x?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) }) } return out.slice(0, 50) }
  /** 볼트 안에 정말 있는 것만 첨부로 가리킨다 — `../` 로 밖을 읽지 못하게. 링크를 따라간 자리로 판정한다 */
  private inVault(p: Place, rel: string): boolean { try { const a = realpathSync(join(p.abs, rel)), r = realpathSync(this.d.root); return a.startsWith(r + sep) } catch { return false } }
  /** 떼어 낸 사본은 바로 안 지운다 — 되돌리기가 살아 있는 동안은 파일도 살아 있다 */
  private sweep(abs: string, note: string, file: string): void { const t = setTimeout(() => assetSweep(abs, note, file), 10 * 60_000); t.unref?.() }
  /** 첨부 더하기 — 볼트 밖 파일은 복사해 두고, 볼트 안 파일(`path`)은 베끼지 않고 가리킨다 */
  attach(id: string, line: number, title: string, x: { name: string; data: Buffer } | { path: string }): void {
    const { p } = this.at(id, line, title); let r: ReturnType<typeof noteWrite>
    if ('path' in x) {
      const abs = x.path.startsWith('/') ? x.path : join(this.d.root, x.path); let real = '', root = ''; try { real = realpathSync(abs); root = realpathSync(this.d.root) } catch { throw new DayError(404, '그 파일을 찾지 못했어요') }
      if (!real.startsWith(root + sep)) throw new DayError(400, '볼트 안의 파일만 가리킬 수 있어요')
      const rel = relative(realpathSync(p.abs), real).split(sep).join('/').normalize('NFC'), base = noteWrite(p.abs, line, {}, p.rel); if (!base) throw new DayError(409, STALE)
      r = base.note.files.includes(rel) ? base : noteWrite(p.abs, line, { files: [...base.note.files, rel] }, p.rel)
    } else r = noteFileAdd(p.abs, line, x.name, x.data, p.rel)
    if (!r) throw new DayError(409, STALE)
    this.sent(p, r.items); this.d.broadcast({ ev: 'files', botId: this.botOf(p) })
  }

  // ── 섹션 (TD) ──
  /** 할 일을 섹션으로 — '' 은 섹션 없는 자리. `before` 는 그 줄 앞 */
  toSection(id: string, line: number, title: string, name: string, before?: number): string {
    const { p } = this.at(id, line, title); if (p.rel) throw new DayError(400, '문서에 적은 일은 그 문서의 자리에 있어요')
    if (name && !this.sections(p).includes(name)) throw new DayError(404, '그 섹션을 찾지 못했어요')
    return this.rewrite(p, (md) => moveToSection(md, line, name, before))
  }
  /** 섹션 더하기 · 이름 · 차례 · 지우기. 지워도 할 일은 섹션 없는 자리에 남는다 */
  section(id: string, op: { k: 'add'; name: string } | { k: 'name'; from: string; name: string } | { k: 'move'; name: string; before: string | null } | { k: 'drop'; name: string }): string {
    const p = this.place(id); if (!p) throw new DayError(404, '폴더를 찾지 못했어요')
    const have = this.sections(p)
    if (op.k === 'add' || op.k === 'name') {
      const n = cleanSection(op.name); if (!n) throw new DayError(400, '섹션 이름을 적어 주세요')
      if (/^(완료|done|completed)/i.test(n)) throw new DayError(400, '«완료» 는 끝낸 일이 모이는 자리예요. 다른 이름을 적어 주세요')
      if (have.includes(n) && !(op.k === 'name' && op.from === n)) throw new DayError(409, `«${n}» 섹션은 이미 있어요`)
      if (op.k === 'add') { if (!existsSync(p.abs)) ensureDir(p.abs); return this.rewrite(p, (md) => addSection(md, n)) }
      if (!have.includes(op.from)) throw new DayError(409, STALE)
      return this.rewrite(p, (md) => renameSection(md, op.from, n))
    }
    if (!have.includes(op.name)) throw new DayError(409, STALE)
    return this.rewrite(p, (md) => (op.k === 'drop' ? dropSection(md, op.name) : moveSection(md, op.name, op.before)))
  }
  /** todo.md 를 통째로 고치고 앞뒤를 기억한다 — 그사이 아무도 안 고쳤을 때만 통째로 되돌린다 */
  private rewrite(p: Place, f: (md: string) => string): string {
    const r = todoRewrite(p.abs, f); if (!r) return ''
    const key = newTodoId(); this.pages = [...this.pages, { key, place: p.id, before: r.before, after: r.after }].slice(-50); this.sent(p, r.items); return key
  }
  private pages: { key: string; place: string; before: string; after: string }[] = []
  private back(key: string): boolean {
    const x = this.pages.find((v) => v.key === key), p = x && this.place(x.place); if (!x || !p) return false
    this.pages = this.pages.filter((v) => v !== x); const r = todoRewrite(p.abs, (md) => (md === x.after ? x.before : md)); if (!r) throw new DayError(409, '그사이 목록이 바뀌어서 되돌리지 못했어요')
    this.sent(p, r.items); return true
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
    if (this.back(key)) return
    const x = this.bin.find((b) => b.key === key), p = x && this.place(x.place); if (!x || !p) throw new DayError(404, '되살릴 것이 없어요')
    this.bin = this.bin.filter((b) => b !== x); const { t } = x
    if (x.doc) { const raw = setMetaLine(x.doc.raw, 0, { id: newTodoId(), gcal: undefined }); this.sent({ ...p, rel: x.doc.rel }, docInsert(p.abs, x.doc.rel, t.line, raw)); this.sync.kick(); return }
    this.d.noteTitle(this.botOf(p), t.title)
    this.sent(p, todoAdd(p.abs, t.title, t.desc, t.by, t.done ? '' : t.section, { due: t.due, sched: t.sched, at: t.at, ak: t.ak, note: t.note, someday: t.someday, flag: t.flag, tags: t.tags, rep: t.rep, doneAt: t.doneAt, ...(t.at ? { id: newTodoId() } : t.id ? { id: t.id } : {}) }, t.done)); this.sync.kick()
  }

  // ── 캘린더 맞추기 (CS) ──
  /**
   * 시각이 있는 줄을 모은다. 번호가 없는 줄에는 달고, 복사돼 번호가 겹친 줄에는 새 번호를 준다(먼저 읽힌 줄이 짝을 갖는다).
   * 🔴 todo.md 가 없거나 비었으면 «못 읽었다» 로 친다 — Dropbox 가 잠깐 비운 파일을 보고 캘린더를 지우지 않게.
   */
  private scan(): Scan {
    const docs = this.docs, orch = this.botOf(this.inbox()), want: Want[] = [], seen = new Set<string>(), read = new (class extends Set<string> { override has(k: string): boolean { const w = k === orch || k.startsWith(`${orch}|`) ? INBOX_ID + k.slice(orch.length) : k; return super.has(w) || docs.known(w.startsWith(`${INBOX_ID}|`) ? orch + w.slice(INBOX_ID.length) : w) } })(), today = ymd(new Date(this.d.now?.() ?? Date.now()))
    for (const p of this.places().flatMap((f): Place[] => [f, ...docs.rows(this.botOf(f)).map((r) => ({ ...f, rel: r.rel }))])) {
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
  // ── 세션과 잇기 (PO) ──
  /** 넘길 줄을 집는다 — 번호가 없으면 단다. 세션은 이 번호로 할 일을 가리키므로 이름 · 폴더 · 줄 차례가 바뀌어도 이어진다 */
  claim(who: string, line: number, title: string): { id: string; title: string; line: number; botId: string; who: string } {
    const { p, t } = this.at(who, line, title); if (t.proposed) throw new DayError(409, '아직 제안이에요 — 먼저 [넣기] 해 주세요'); if (t.done) throw new DayError(409, '이미 끝낸 일이에요')
    let id = t.id; if (!id) { id = newTodoId(); this.sent(p, todoMeta(p.abs, line, { id }, p.rel)) }
    return { id, title: t.title, line: t.line, botId: p.id, who: keyOf(p) }
  }
  /** 번호로 할 일을 다 읽는다 */
  byTask(id: string): { t: TodoItem; botId: string; abs: string; /** 볼트에서 본 파일 */ at: string; note: TaskDetail } | null {
    const x = this.byId(id); if (!x) return null; const rel = x.p.rel ?? basename(todoPath(x.p.abs))
    return { t: x.t, botId: x.p.id, abs: x.p.abs, at: rel, note: this.detail(keyOf(x.p), x.t.line, x.t.title) }
  }
  setPrompt(id: string, prompt: string): void { const x = this.byId(id); if (!x) return; const r = noteWrite(x.p.abs, x.t.line, { prompt: prompt.slice(0, 4000) }, x.p.rel); if (r) this.sent(x.p, r.items) }
  /** 세션을 지울 때 — 그 세션이 한 일 한 줄을 «지난 경위» 에 남긴다. 같은 말은 두 번 적지 않는다 */
  trace(id: string, text: string): void {
    const x = this.byId(id), line = text.replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!x || !line) return
    const past = readPast(noteRead(x.p.abs, x.t.note, x.t.title).history); if (past.some((p) => p.text === line)) return
    const n = new Date(this.d.now?.() ?? Date.now()), when = `${n.getMonth() + 1}/${n.getDate()} ${toHhmm(n.getHours() * 60 + n.getMinutes())}`
    const r = noteWrite(x.p.abs, x.t.line, { history: joinPast([...past, { when, text: line }]) }, x.p.rel); if (r) this.sent(x.p, r.items)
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
  private async onGoogle<T>(f: () => Promise<T>): Promise<T> {
    const by = this.d.calOwner?.(); if (by) throw new DayError(409, `구글 일정은 ${by} 에서 고쳐 주세요`)
    try { return await f() } catch (e) { if (!(e instanceof GcalError)) throw e; this.d.log?.(`구글 일정을 못 고쳤어요(${e.kind}): ${e.message}`); throw new DayError(e.kind === 'net' ? 502 : 409, e.message) }
  }
  eventEdit(cal: string, id: string, was: Slot, to: Slot): Promise<void> { return this.onGoogle(() => this.gcal.edit(cal, id, was, to)) }
  eventDrop(cal: string, id: string, was: Slot): Promise<void> { return this.onGoogle(() => this.gcal.drop(cal, id, was)) }
  /** EV · 일정 상세 · 만들기 · 초대 — 부르는 이름은 `GEvents` 그대로 */
  event<T>(f: (ev: Gcal['ev']) => Promise<T>): Promise<T> { return this.onGoogle(() => f(this.gcal.ev)) }
  /** 상세를 읽는 것은 다른 맥이 맞추는 볼트에서도 된다 */
  async eventRead<T>(f: (ev: Gcal['ev']) => Promise<T>): Promise<T> { try { return await f(this.gcal.ev) } catch (e) { if (!(e instanceof GcalError)) throw e; throw new DayError(e.kind === 'net' ? 502 : 409, e.message) } }
  eventRevive(cal: string, id: string): Promise<void> { return this.onGoogle(() => this.gcal.revive(cal, id)) }

  /** 끝냄 · 되돌리기. todo.md 는 끝내면 줄이 «완료» 로 내려간다 — 무를 때는 있던 섹션으로 돌려놓는다(`wasIn` 은 앱을 켜 둔 동안만 기억한다) */
  private wasIn = new Map<string, string>()
  done(id: string, line: number, title: string, on: boolean): string | undefined {
    const { p, t } = this.at(id, line, title), k = `${p.id}|${title}`; let next: string | undefined; if (t.rep) this.d.noteTitle(this.botOf(p), t.title)
    if (p.rel) { const r = docToggle(p.abs, p.rel, line, on); next = r.next; this.sent(p, r.items) }
    else {
      const r = todoCheck(p.abs, line, on), { items } = r; next = r.next; line = r.line
      if (on) { if (!t.done) this.wasIn.set(k, t.section); this.sent(p, items) }
      else { const s = this.wasIn.get(k), at = items.find((v) => v.line === line && v.title === title), back = s !== undefined && at && at.section !== s ? todoRewrite(p.abs, (md) => moveToSection(md, line, this.sections(p).includes(s) ? s : '')) : null; this.wasIn.delete(k); this.sent(p, back?.items ?? items) }
    }
    this.sync.kick(); return next
  }
  /** RP · 반복 걸기 · 바꾸기 · 풀기. 날짜가 없으면 처음 서는 날을 함께 준다 */
  repeat(id: string, line: number, title: string, rule: string | null): void {
    const { p, t } = this.at(id, line, title), today = ymd(new Date(this.d.now?.() ?? Date.now())), r = rule === null ? null : parseRule(rule); if (rule !== null && !r) throw new DayError(400, '반복을 못 읽었어요')
    const day = r && !t.sched && !t.due ? firstDayOf(r, today) ?? today : undefined, base = t.sched ?? t.due ?? day
    this.sent(p, todoMeta(p.abs, line, { rep: r ? formatRule(anchor(r, base!)) : undefined, ...(day ? { sched: day, someday: undefined } : {}) }, p.rel)); this.sync.kick()
  }
  /** 제안 넣기 — 정식 줄이 되고 그날 할 일에 선다. `day` 가 null 이면 날짜 없이(«할 일» 화면의 폴더 목록) */
  accept(id: string, line: number, title: string, day: string | null): void { const { p } = this.at(id, line, title); this.sent(p, todoMeta(p.abs, line, { proposed: false, ...(day ? { sched: day } : {}) })) }
  drop(id: string, line: number, title: string): void {
    const { p, t } = this.at(id, line, title)
    if (!t.proposed) throw new DayError(409, STALE)   // 그사이 정식 줄이 됐으면 지우지 않는다
    this.sent(p, todoDelete(p.abs, line))
  }
  /** 줄을 다른 폴더로 — 먼저 옮길 곳에 쓰고 그다음 뺀다(중간에 죽어도 사라지지 않는다). 캘린더 짝은 줄 번호로 따라간다 */
  assign(line: number, title: string, toId: string, fromId = INBOX_ID, section = ''): string {
    const { p, t } = this.at(fromId, line, title)
    const to = this.place(toId); if (!to || to.abs === p.abs) throw new DayError(404, '옮길 폴더를 찾지 못했어요')
    if (p.rel) throw new DayError(400, '문서에 적은 일은 그 문서와 함께 있어요 — 문서를 옮기면 같이 가요')
    this.carry(p, t, to, section); this.sync.kick()
    return to.name
  }
  private carry(p: Place, t: TodoItem, to: Place, section: string): void {
    const base = (x: Place) => relative(this.d.root, x.abs).split(sep).join('/')
    if (!existsSync(to.abs)) ensureDir(to.abs)
    // 내용 · 링크 · 첨부가 먼저 가고, 줄이 가고, 옛것은 맨 끝에 지운다
    const moved = !!t.note && noteCopy({ abs: p.abs, rel: base(p) }, { abs: to.abs, rel: base(to) }, t.note)
    const meta: Partial<LineMeta> = { due: t.due, sched: t.sched, at: t.at, gcal: t.gcal, id: t.id, ak: t.ak, someday: t.someday, flag: t.flag, tags: t.tags, rep: t.rep, doneAt: t.doneAt, ...(moved ? { note: t.note } : {}) }
    this.d.noteTitle(this.botOf(to), t.title)
    this.sent(to, todoAdd(to.abs, t.title, t.desc, 'me', this.sections(to).includes(section) ? section : '', { ...meta }, t.done))
    if (t.by === 'bot') { const at = this.read(to).filter((v) => v.title === t.title && v.done === t.done).pop(); if (at) this.sent(to, todoMeta(to.abs, at.line, { by: 'bot' })) }
    this.sent(p, todoDelete(p.abs, t.line))
    if (moved) { noteDrop(p.abs, t.note!); for (const b of [p, to]) this.d.broadcast({ ev: 'files', botId: this.botOf(b) }) }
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
