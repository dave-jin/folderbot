import { createHash } from 'node:crypto'
import { INBOX_ID, addDays, readDesc, setMin, toHhmm, toMin } from '../core/day'
import { parseDueWord, ymd } from '../core/due'
import { anchor, firstDayOf, formatRule, parseRule, readRepeat, ruleText } from '../core/repeat'
import { newTodoId } from '../core/todo'
import type { TodoItem } from '../core/types'
import type { OpResult, TodoOp } from '../core/todoCli'
import { DayError, type DayService, type Place } from './day'
import { noteRead, noteWrite, todoAdd, todoMeta } from './todoStore'

/**
 * 봇이 쓰는 할 일 도구 (BT · 2026-12-26 «할일이·오케스트레이터 루틴을 Folder Bot 할 일로») — 읽기 · 옮기기 · 끝내기 · 덧붙이기 · 넣기. MCP(`todo_list` · `todo_update`)와 명령줄(`folderbot todo`)이 같이 쓴다.
 *
 * - 할 일은 `key` 로 가리킨다. 번호가 있는 줄은 그 번호, 없으면 자리와 이름을 섞은 말이다 — 그사이 줄이 바뀌었으면 멈춘다(엉뚱한 줄을 고치지 않게).
 * - 글을 지우거나 덮어쓰는 길은 없다. 덧붙이기만 한다.
 * - 구글 일정과 초대 메일은 여기 없다 — 사람이 화면에서 누를 때만 나간다.
 */
export interface BotTask { key: string; folder: string; title: string; memo?: string; min: number; day?: string; at?: string; due?: string; repeat?: string; late?: true; flag?: true; someday?: true; proposed?: true; done?: string; bot?: true }
export type ListWhen = 'today' | 'late' | 'week' | 'open' | 'done'
export interface TodoPatchIn { day?: string | null; at?: string | null; min?: number; done?: boolean; someday?: boolean; note?: string; repeat?: string | null }
export interface TodoIn { title: string; desc?: string; folder?: string; day?: string; at?: string; due?: string; min?: number; repeat?: string; someday?: boolean; flag?: boolean; source: string }
const h6 = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 6)
const bad = (m: string): never => { throw new DayError(400, m) }

export class TaskTools {
  constructor(private d: { day: DayService; folders: () => { id: string; name: string; rel: string }[]; now?: () => number; said: (botId: string, title: string) => void }) {}
  private today(): Date { return new Date(this.d.now?.() ?? Date.now()) }
  private key(p: Place, t: TodoItem): string { return t.id ?? `${p.id}${p.rel ? `|${p.rel}` : ''}#${t.line}#${h6(t.title)}` }
  /** 폴더 — 번호 · 경로 · 이름. 비슷한 이름이 둘이면 고르지 않는다 */
  folder(q: string): string {
    const w = q.trim().normalize('NFC'); if (!w || /^(인박스|inbox)$/i.test(w)) return INBOX_ID
    const all = this.d.folders(), same = all.filter((f) => f.id === w || f.rel.normalize('NFC') === w || f.name.normalize('NFC') === w), near = same.length ? same : all.filter((f) => f.rel.normalize('NFC').includes(w))
    if (near.length === 1) return this.d.day.place(near[0].id)?.id ?? near[0].id; return bad(near.length ? `«${q}» 에 맞는 폴더가 ${near.length}개예요: ${near.slice(0, 5).map((f) => f.rel).join(' · ')}` : `«${q}» 폴더를 찾지 못했어요`)
  }
  private date(s: string): string { const w = s.trim(), d = /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : parseDueWord(w, this.today()); return d && ymd(new Date(`${d}T00:00:00`)) === d ? d : bad(`날짜를 못 읽었어요: ${s}`) }
  private clock(s: string): string { const m = toMin(s.trim().padStart(5, '0')); return m === undefined ? bad(`시각은 14:30 처럼 주세요: ${s}`) : toHhmm(m) }
  private rule(s: string, day: string): string { const r = parseRule(s) ?? readRepeat(s); return r ? formatRule(anchor(r, day)) : bad(`반복을 못 읽었어요: ${s} — «매주 토» · «매일» · «매달 5일» 처럼 주세요`) }

  list(q: { folder?: string; when?: ListWhen; limit?: number } = {}): { total: number; tasks: BotTask[] } {
    const t = this.today(), today = ymd(t), now = t.getHours() * 60 + t.getMinutes(), only = q.folder ? this.folder(q.folder) : undefined, when = q.when ?? 'open', week = addDays(today, 7), out: (BotTask & { s: string })[] = []
    for (const { p, t: x } of this.d.day.all()) {
      if (only && p.id !== only) continue
      const { memo, min } = readDesc(x.desc), at = toMin(x.at), late = !x.done && !x.proposed && !x.someday && ((!!x.sched && (x.sched < today || (x.sched === today && at !== undefined && at + min <= now))) || (!x.sched && !!x.due && x.due < today))
      const ok = when === 'done' ? x.done && (x.doneAt ?? '') >= addDays(today, -7) : !x.done && (when === 'open' || (when === 'late' ? late : !x.someday && !x.proposed && (when === 'today' ? x.sched === today || x.due === today || late : (!!x.sched && x.sched <= week) || (!!x.due && x.due <= week))))
      if (!ok) continue
      out.push({ s: `${x.sched ?? x.due ?? '9999'} ${x.at ?? '99:99'}`, key: this.key(p, x), folder: p.id === INBOX_ID ? '인박스' : p.name, title: x.title, ...(memo ? { memo } : {}), min, ...(x.sched ? { day: x.sched } : {}), ...(x.at ? { at: x.at } : {}), ...(x.due ? { due: x.due } : {}), ...(x.rep ? { repeat: ruleText(x.rep, true) } : {}), ...(late ? { late: true } : {}), ...(x.flag ? { flag: true } : {}), ...(x.someday ? { someday: true } : {}), ...(x.proposed ? { proposed: true } : {}), ...(x.done ? { done: x.doneAt ?? '' } : {}), ...(x.by === 'bot' ? { bot: true } : {}) })
    }
    const tasks = out.sort((a, b) => a.s.localeCompare(b.s)).slice(0, Math.min(500, q.limit ?? 200)).map(({ s: _, ...r }) => r); return { total: out.length, tasks }
  }

  private find(key: string): { p: Place; t: TodoItem } {
    for (const x of this.d.day.all()) if (this.key(x.p, x.t) === key) return x
    throw new DayError(409, '그 할 일을 찾지 못했어요 — 그사이 바뀌었을 수 있으니 목록을 다시 읽어 주세요')
  }
  /** PO · 봇이 넘기려는 할 일 — key 로 찾아 번호를 단다 */
  claim(key: string): ReturnType<DayService['claim']> { const { p, t } = this.find(key); return this.d.day.claim(p.rel ? `${p.id}|${p.rel}` : p.id, t.line, t.title) }
  /** `mine` 을 주면 그 폴더의 일만 */
  update(key: string, to: TodoPatchIn, mine?: string): { title: string; folder: string; next?: string } {
    let { p, t } = this.find(key); if (mine && p.id !== mine) throw new DayError(403, '다른 폴더의 할 일은 고칠 수 없어요 — orch_ask 로 부탁해 주세요')
    if (t.proposed) throw new DayError(409, '아직 제안이에요 — 사람이 [넣기] 해야 할 일이 돼요')
    const D = this.d.day, who = p.rel ? `${p.id}|${p.rel}` : p.id, title = t.title, out: { title: string; folder: string; next?: string } = { title, folder: p.name }
    // 다 읽은 뒤에 쓴다 — 하나라도 못 읽으면 아무것도 바꾸지 않는다
    const day = to.day === undefined ? undefined : to.day === null ? null : this.date(to.day), at = to.at === undefined ? undefined : to.at === null ? null : toMin(this.clock(to.at))!, ruleDay = day ?? t.sched ?? t.due ?? ymd(this.today()), rule = to.repeat === undefined ? undefined : to.repeat === null ? null : this.rule(to.repeat, ruleDay)
    if (to.min !== undefined && !(Number.isInteger(to.min) && to.min >= 5 && to.min <= 600)) bad('걸리는 시간은 5분에서 600분까지예요')
    if (at !== undefined && at !== null && !(day ?? (day === null ? null : t.sched))) bad('시각을 정하려면 날짜도 주세요')
    if (day !== undefined || at !== undefined) D.plan(who, t.line, title, day === undefined ? t.sched ?? null : day, at === undefined ? (day === null ? null : toMin(t.at) ?? null) : at)
    if (to.someday !== undefined) D.someday(who, t.line, title, to.someday)
    if (rule !== undefined) D.repeat(who, t.line, title, rule)
    if (to.min !== undefined) D.save(who, t.line, title, { min: to.min })
    if (to.note?.trim()) { const n = noteRead(p.abs, t.note, title), add = to.note.replace(/<!--|-->/g, '').trim().slice(0, 4000); noteWrite(p.abs, t.line, { body: [n.body.trim(), add].filter(Boolean).join('\n\n') }, p.rel); D.sent(p, todoMeta(p.abs, t.line, {}, p.rel)) }
    if (to.done !== undefined && to.done !== t.done) { ({ p, t } = this.again(p, t)); const next = D.done(who, t.line, title, to.done); if (next) out.next = next }
    return out
  }
  private again(p: Place, t: TodoItem): { p: Place; t: TodoItem } { for (const x of this.d.day.all()) if (x.p.id === p.id && x.p.rel === p.rel && x.t.line === t.line && x.t.title === t.title) return x; throw new DayError(409, '그사이 할 일이 바뀌었어요') }

  /** 바로 넣기 — 어디서 나온 일인지(`source`)가 없으면 넣지 않는다. 같은 이름의 열린 일이 그 폴더에 있으면 새로 만들지 않고 그것을 알려 준다 */
  add(x: TodoIn): { key: string; folder: string; same?: true } {
    const title = String(x.title ?? '').replace(/<!--|-->/g, '').replace(/\s+/g, ' ').replace(/:\s/g, '： ').trim(), source = String(x.source ?? '').replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim()
    if (!title) bad('무엇을 할지 적어 주세요'); if (!source) bad('어디서 나온 일인지(source)를 적어 주세요 — 메일 제목 · 카톡 방과 시각 · 링크')
    const id = x.folder ? this.folder(x.folder) : INBOX_ID, p = this.d.day.place(id); if (!p) throw new DayError(404, '폴더를 찾지 못했어요')
    for (const v of this.d.day.all()) if (v.p.id === id && !v.t.done && v.t.title === title) return { key: this.key(v.p, v.t), folder: p.name, same: true }
    const today = ymd(this.today()), at = x.at ? this.clock(x.at) : undefined, due = x.due ? this.date(x.due) : undefined; let day = x.day ? this.date(x.day) : at ? today : undefined, rep: string | undefined
    if (x.repeat) { rep = this.rule(x.repeat, day ?? today); day = firstDayOf(parseRule(rep)!, day ?? today) ?? day }
    if (x.min !== undefined && !(Number.isInteger(x.min) && x.min >= 5 && x.min <= 600)) bad('걸리는 시간은 5분에서 600분까지예요')
    const said = String(x.desc ?? '').replace(/<!--|-->/g, '').replace(/\s+/g, ' ').trim(), tid = newTodoId()
    this.d.said(id, title); this.d.day.sent(p, todoAdd(p.abs, title, x.min ? setMin(said, x.min) : said, 'bot', '', { id: tid, ...(day ? { sched: day } : {}), ...(day && at ? { at } : {}), ...(due ? { due } : {}), ...(rep ? { rep } : {}), ...(x.someday && !day ? { someday: true } : {}), ...(x.flag ? { flag: true } : {}) }))
    const t = [...this.d.day.all()].find((v) => v.t.id === tid); if (t) { const n = noteRead(p.abs, t.t.note, title); noteWrite(p.abs, t.t.line, { body: [n.body.trim(), `출처: ${source.slice(0, 1000)}`].filter(Boolean).join('\n\n') }); this.d.day.sent(p, todoMeta(p.abs, t.t.line, {})) }
    this.d.day.sync.kick(); return { key: tid, folder: p.name }
  }

  /** 여러 일을 차례로 — 하나가 틀려도 나머지는 한다. 결과는 준 차례대로 */
  run(ops: TodoOp[]): OpResult[] {
    return ops.map((o): OpResult => {
      try { if (o.op === 'list') return { ok: true, ...this.list(o) }; if (o.op === 'add') return { ok: true, ...this.add(o) }; const { op: _, key, ...to } = o; return { ok: true, ...this.update(key, to) } } catch (e) { return { ok: false, error: (e as Error).message } }
    })
  }
}
