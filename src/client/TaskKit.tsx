import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { ApiError, api } from './api'
import { Icon } from './FolderBot'
import { Modal, Seg } from './Modal'
import { errText } from './errText'
import { dayTitle } from './Note'
import type { Say } from './Sheets'
import { Asks, CalLine, calOn, fixLine, keyOf, lineOf, makeActs, minText, planBack, useMinute, useUndo, useUndoKey, whenText, type Acts, type Ctl, type Go } from './dayParts'
import { CalBtn, CalPop, calName, useLogin } from './GCal'
import { Float, anchorOf, type Anchor } from './Float'
import { canMake, useEvent } from './EventEdit'
import { MonthGrid } from './MonthGrid'
import { book, GapBtns, TimeGrid, hold, useGap } from './TimeGrid'
import { TaskWindow, useKeptTask } from './TaskDetail'
import { tellDone } from './TaskSess'
import type { TodayCtl } from './Today'
import { goDoc } from './DocTodos'
import { plainTitle } from '../core/docTodo'
import { INBOX_ID, addDays, nextDay, timedOf, toDayTodo, type CalInfo, type DayTodo } from '../core/day'
import { dueText, ymd } from '../core/due'
import { ruleText } from '../core/repeat'
import type { TodoItem } from '../core/types'
import { baseSection, dayOf, isLate, monthOf, monthStep, spanTitle, toTaskRow, weekOf, whenOf, type TaskRow, type TasksData } from '../core/tasks'

/**
 * 할 일 부품 (TS 2026-12-25 · PL 2026-12-26 에 «할 일» 화면을 없애고 플래너가 쓰는 부품만 남겼다)
 *
 * - 할 일의 정본은 폴더마다의 todo.md 그대로다. 여기서 고치면 그 줄이 고쳐지고, 봇이나 편집기가 파일을 고치면 여기가 따라간다.
 * - 자료는 `/api/tasks` 한 번에 온다(보는 한 주의 일정까지). 고치기는 `/api/today` 하나다.
 * - 플래너에서는 «오늘» 자료(`useToday`)와 되돌리기 · 고른 것을 나눠 쓴다(`host`) — ⌘Z 가 두 벌이면 한 번에 두 일이 무러진다.
 *   폴더 화면의 시간표(`FolderTime`)는 혼자 선다.
 */
type Span = 'day' | 'week' | 'month' | 'cals'
export interface TodoCtl extends Ctl {
  d: TasksData | null
  err: string
  add: TodayCtl['add']
  /** 시간표가 보는 날 */
  day: string
  setDay: (day: string) => void
  span: Span
  setSpan: (s: Span) => void
}
const SPAN = 'fb:plan-span'
export function useTodo(say: Say, on: boolean, add: TodayCtl['add'], host?: TodayCtl): TodoCtl {
  const { s } = useStore()
  const [d, setDS] = useState<TasksData | null>(null), cur = useRef(d), setD = (x: TasksData) => { cur.current = x; setDS(x) }
  const [err, setErr] = useState(''), [sel, setSel] = useState(''), [day, setDay] = useState(() => ymd(new Date()))
  const [span, setSpanS] = useState<Span>(() => { try { return (['week', 'month', 'cals'] as const).find((v) => v === localStorage.getItem(SPAN)) ?? 'day' } catch { return 'day' } }); const setSpan = (v: Span) => { setSpanS(v); try { localStorage.setItem(SPAN, v) } catch { /* 꽉 찬 저장소 */ } }
  const range = span === 'month' ? monthOf(day) : weekOf(day), from = range[0], len = range.length, view = { from, n: len }, viewRef = useRef(view); viewRef.current = view
  /** 고친 답보다 먼저 떠난 읽기가 늦게 와서 옛 것으로 덮지 않게 */
  const gen = useRef(0)
  const load = async () => {
    const g = ++gen.current
    try { const r = await api<TasksData>(`/tasks?from=${viewRef.current.from}&n=${viewRef.current.n}`); if (g === gen.current) { setD(r); setErr('') } }
    catch (e) { if (g === gen.current) setErr(e instanceof ApiError && e.status === 404 ? 'old' : errText('할 일을 못 읽었어요', e)) }
  }
  // 파일이 바뀌면 다시 읽는다 — 연달아 와도 0.3초에 한 번. 보는 한 주를 옮기면 바로
  const wait = useRef<number | undefined>(undefined)
  useEffect(() => { if (!on || !s.loaded || wait.current) return; wait.current = window.setTimeout(() => { wait.current = undefined; void load() }, cur.current ? 300 : 0) }, [on, s.loaded, s.todayTick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (on && cur.current) void load() }, [from, len]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!on) return; const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000); return () => { window.clearInterval(t); window.clearTimeout(wait.current); wait.current = undefined } }, [on]) // eslint-disable-line react-hooks/exhaustive-deps
  // PL · 플래너 — «오늘» 이 고칠 때 이 자료도 함께 받아 온다. 답 하나로 두 칸이 같이 바뀐다
  if (host) host.share.current = on ? { view, todos: d?.todos, take: (t) => { gen.current++; setD(t); setErr('') } } : null
  useEffect(() => { host?.setAll(on ? d?.todos : undefined) }, [d, on]) // eslint-disable-line react-hooks/exhaustive-deps
  const act: Ctl['act'] = async (body, quiet) => {
    type R = { tasks?: TasksData; note: string; key?: string }
    const take = (t?: TasksData) => { if (t) { gen.current++; setD(t); setErr('') } else void load() }
    try { const r = await api<R>('/today', { body: { ...fixLine(cur.current?.todos, body), view: viewRef.current } }); tellDone(body, cur.current?.todos); take(r.tasks); return { note: r.note, key: r.key } }
    catch (e) { if (e instanceof ApiError) take((e.data as R | undefined)?.tasks); if (!quiet) say(e instanceof ApiError ? e.message : errText('못 바꿨어요', e)); return null }
  }
  const undo = useUndo(host ? undefined : d?.todos, say)
  // 화면을 열거나 창으로 돌아오면 구글을 새로 읽는다 — 1분에 한 번까지
  const looked = useRef(0), cal = on && !!d && calOn({ cal: { ...d.cal, events: [] } })
  useEffect(() => {
    if (!cal) return
    const look = () => { if (document.visibilityState !== 'visible' || Date.now() - looked.current < 60_000) return; looked.current = Date.now(); void api('/today', { body: { act: 'cal-refresh', view: viewRef.current } }).catch(() => { /* 다음에 다시 읽는다 */ }) }
    look(); document.addEventListener('visibilitychange', look); window.addEventListener('focus', look)
    return () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('focus', look) }
  }, [cal])
  const base = { d, err, add, day, setDay, span, setSpan }
  return host ? { ...base, act: host.act, sel: host.sel, setSel: host.setSel, id: host.id, did: host.did, undo: host.undo, during: host.during, clash: host.clash, setClash: host.setClash } : { ...base, act, sel, setSel, ...undo }
}

// ───────── 할 수 있는 것 ─────────
export interface Ctx {
  c: TodoCtl; d: TasksData; go: Go; say: Say; phone?: boolean
  /** UN · 문서에 적은 일의 그 줄로 */
  openDoc: (t: TaskRow) => void
  acts: (day: string) => Acts
  /** 할 날 바꾸기 — null 이면 날짜 없이 */
  toDay: (t: TaskRow, day: string | null) => Promise<boolean>
  someday: (t: TaskRow) => Promise<boolean>
  assign: (t: TaskRow, id: string, section?: string) => Promise<boolean>
  remove: (t: TaskRow) => Promise<boolean>
  done: (t: TaskRow) => Promise<boolean>
  /** RP · 반복을 걸거나(null 이면) 뺀다 */
  repeat: (t: TaskRow, rule: string | null) => Promise<boolean>
  /** PL · 여러 개를 한 번에 — 하나씩 보내고, 되돌리기는 한 번에 다 무른다 */
  many: (l: TaskRow[], to: Bulk) => Promise<boolean>
  /** TD · 섹션으로 옮기기 — '' 은 섹션 없는 자리. `make` 면 그 섹션부터 만든다 */
  toSection: (t: TaskRow, name: string, make?: boolean) => Promise<boolean>
  /** TD · 섹션 더하기 · 이름 · 차례 · 지우기 */
  section: (botId: string, body: Record<string, unknown>, msg: string) => Promise<boolean>
  /** 그 폴더의 파일을 문서 칸에서 연다 */
  openAt?: (botId: string, rel: string) => void
}
export const secsOf = (d: TasksData, botId: string): string[] | undefined => (botId === INBOX_ID ? d.inboxSections : d.folders.find((f) => f.id === botId)?.sections)
export type Bulk = { k: 'day'; day: string | null } | { k: 'at'; day: string; at: number } | { k: 'someday' } | { k: 'folder'; id: string; name: string }
export function ctxOf(c: TodoCtl, d: TasksData, now: number, go: Go, say: Say, phone?: boolean, open?: (botId: string, rel: string) => void): Ctx {
  const many: Ctx['many'] = (l, to) => c.during((async () => {
    const backs: (() => Promise<unknown>)[] = []; let at = to.k === 'at' ? to.at : 0
    for (const t of l) {
      const keep = to.k === 'day' && to.day && t.sched && t.sched >= d.day ? t.at ?? null : null
      const r = await c.act(to.k === 'day' ? { act: 'plan', ...lineOf(t), day: to.day, at: keep } : to.k === 'at' ? { act: 'plan', ...lineOf(t), day: to.day, at: Math.min(at, 24 * 60 - 15) } : to.k === 'someday' ? { act: 'someday', ...lineOf(t) } : { act: 'assign', ...lineOf(t), to: to.id })
      if (!r) continue
      at += t.min; backs.unshift(to.k === 'folder' ? () => c.act({ act: 'assign', ...lineOf(t), botId: to.id, to: t.botId, section: t.section ?? '' }) : to.k === 'someday' && t.someday ? async () => {} : planBack(c, t))
    }
    const n = backs.length; if (!n) return false
    const where = to.k === 'day' ? (to.day ? `${whenText(to.day, undefined, d.day)}로 옮겼어요` : l.every((t) => t.someday) ? '할 일로 꺼냈어요' : '날짜 없이 두었어요') : to.k === 'at' ? `${whenText(to.day, to.at, d.day)} 부터 차례로 넣었어요` : to.k === 'someday' ? '언젠가로 옮겼어요' : `${to.name} 폴더로 옮겼어요`
    c.did(`${n}개를 ${where}${n < l.length ? ` · ${l.length - n}개는 못 옮겼어요` : ''}`, async () => { for (const b of backs) await b() })
    return true
  })())
  const run = async (body: Record<string, unknown>, msg: string, back: (key?: string) => Promise<unknown>) => { const r = await c.act(body); if (r) c.did(msg || r.note, () => back(r.key)); return !!r }
  return {
    c, d, go, say, phone, openDoc: (t) => { if (t.rel && open) goDoc(t.botId, t.rel, t.line, t.title, (rel) => open(t.botId, rel)) }, acts: (day) => makeActs(c, dayOf(d, day), now, go, say, d.day),
    toDay: (t, day) => {
      const at = day && t.sched && t.sched >= d.day ? t.at ?? null : null, w = day ? whenText(day, at ?? undefined, d.day) : ''   // 지난 날의 시각은 데려오지 않는다
      return run({ act: 'plan', ...lineOf(t), day, at }, day ? `${w}${at !== null ? ' 로' : '로'} 옮겼어요` : t.someday ? '할 일로 꺼냈어요' : '날짜를 뺐어요', planBack(c, t))
    },
    someday: (t) => run({ act: 'someday', ...lineOf(t) }, '언젠가로 옮겼어요', t.someday ? () => c.act({ act: 'someday', ...lineOf(t) }) : planBack(c, t)),
    assign: (t, id, section) => run({ act: 'assign', ...lineOf(t), to: id, ...(section ? { section } : {}) }, '', () => c.act({ act: 'assign', ...lineOf(t), botId: id, to: t.botId, section: t.section ?? '' })),
    repeat: (t, rule) => run({ act: 'repeat', ...lineOf(t), rule }, rule ? `${ruleText(rule, true)} 반복해요` : '반복을 뺐어요', async () => { await c.act({ act: 'repeat', ...lineOf(t), rule: t.rep ?? null }); if (!t.sched) await c.act({ act: 'plan', ...lineOf(t), day: null, at: null }) }),
    remove: (t) => run({ act: 'delete', ...lineOf(t) }, `«${t.title}» 을 지웠어요`, (key) => c.act({ act: 'restore', key })),
    many,
    toSection: async (t, name, make) => {
      if (make && !(await c.act({ act: 'section-add', botId: t.botId, name }))) return false
      return run({ act: 'section', ...lineOf(t), section: name }, name && name !== baseSection(secsOf(d, t.botId)) ? `«${name}» 섹션으로 옮겼어요` : '섹션에서 뺐어요', (key) => c.act({ act: 'restore', key }))
    },
    section: (botId, body, msg) => run({ ...body, botId }, msg, (key) => c.act({ act: 'restore', key })),
    openAt: open,
    done: async (t) => { const r = await c.act({ act: 'done', ...lineOf(t), on: !t.done }); if (r && !t.done) c.did(r.note || '끝냈어요', () => c.act({ act: 'done', ...lineOf(t), on: false })); return !!r }
  }
}

// ───────── 밀린 일 ─────────
/** 하나씩 — 한꺼번에 늘어놓지 않는다. 고르면 다음 것이 온다 */
export function Later({ x, keys, close }: { x: Ctx; keys: string[]; close: () => void }) {
  const [i, setI] = useState(0), [busy, setBusy] = useState(false), { d } = x; let at = i; const find = (k: string) => d.todos.find((t) => keyOf(t) === k && !t.done && isLate(t, d.day))
  while (at < keys.length && !find(keys[at])) at++
  const t = at < keys.length ? find(keys[at]) : undefined
  const step = async (f: Promise<boolean>) => { setBusy(true); const r = await f; setBusy(false); if (r) setI(at + 1) }
  return <Modal size="s" cls="td-sheet tk-late" title="밀린 일 다시 정하기" sub={t ? `${at + 1} / ${keys.length}` : ''} onClose={close}>{t ? <div className="tk-re">
    <b>{plainTitle(t.title)}</b><span>{t.botId === INBOX_ID ? '프로젝트 없음' : t.folder} · {t.sched ? `${dueText(t.sched)}에 하기로 했어요` : `${dueText(t.due!)}이 마감이었어요`}</span>{t.memo ? <p>{t.memo}</p> : null}
    <div className="g"><button className="btn primary" disabled={busy} onClick={() => void step(x.toDay(t, d.day))}>오늘</button><button className="btn" disabled={busy} onClick={() => void step(x.toDay(t, nextDay(d.day)))}>내일</button><button className="btn" disabled={busy} onClick={() => void step(x.toDay(t, addDays(d.day, 7)))}>다음 주</button><button className="btn" disabled={busy} onClick={() => void step(x.someday(t))}>언젠가</button><button className="btn" disabled={busy} onClick={() => void step(x.done(t))}>끝냈어요</button><button className="btn ghost" disabled={busy} onClick={() => setI(at + 1)}>건너뛰기</button></div>
    <label className="dt"><span>다른 날</span><input type="date" min={d.day} value="" disabled={busy} onChange={(e) => { if (/^20\d\d-/.test(e.target.value)) void step(x.toDay(t, e.target.value)) }} aria-label="다른 날 고르기" /></label>
  </div> : <div className="tk-re"><b>다 정했어요</b><button className="btn primary" onClick={close}>닫기</button></div>}</Modal>
}

// ───────── 시간표 ─────────
/** GC · 캘린더별 보기 — 같은 하루를 캘린더마다 한 열로. 첫 열은 기본 캘린더와 할 일. 열이 많으면 그날 일정이 있는 것만 세운다 */
function colsOf(a: Acts, cals: CalInfo[], max: number): Acts[] {
  const main = cals.find((c) => c.primary), rest = cals.filter((c) => c !== main), has = (c: CalInfo) => a.d.cal.events.some((e) => e.cal === c.id)
  const shown = rest.length + 1 > max ? rest.filter(has).slice(0, max - 1) : rest
  return [{ ...a, col: { id: main?.id ?? 'todo', name: main ? calName(main) : '할 일', info: main, mine: true } }, ...shown.map((c) => ({ ...a, col: { id: c.id, name: calName(c), info: c, mine: false } }))]
}
export function TimePane({ x, one, onOpen, mine, plan, onMany }: { x: Ctx; one: boolean; onOpen: (k: string) => void; /** 폴더의 하루 — 새 일이 이 폴더로 간다 */ mine?: string; /** PL · 플래너 — 보는 폭은 화면 머리줄에서 고른다 */ plan?: boolean; onMany?: (l: DayTodo[], day: string, at: number) => void }) {
  const { s } = useStore(), { c, d, phone } = x, gap = useGap(phone), cals = d.cal.via === 'google' ? (d.cal.cals ?? []).filter((v) => v.on) : [], byCal = c.span === 'cals' && cals.length > 0, month = !one && c.span === 'month', week = !one && !byCal && !month && c.span !== 'day', wk = weekOf(c.day), days = week ? wk : [c.day], as = days.map(x.acts), login = useLogin({ ...d.cal, events: [] }, x.say)
  const bot = mine ? s.bots.find((b) => b.id === mine) : undefined, ev = useEvent(phone, bot ? { id: bot.id, name: bot.displayName || bot.name } : undefined), [more, setMore] = useState<Anchor | null>(null), [pick, setPick] = useState<Anchor | null>(null)
  const ask = as.find((a) => a.d.day === c.clash?.day) ?? as[0], line = !d.cal.state || d.cal.state !== 'ok' || !!d.cal.out || !!d.cal.by || !!d.cal.login?.wait, on = calOn({ cal: { ...d.cal, events: [] } })
  const seen = month ? c.day.slice(0, 7) === d.day.slice(0, 7) : days.includes(d.day), what = month ? ['앞 달', '다음 달'] : week || phone ? ['앞 주', '다음 주'] : ['앞 날', '다음 날'], go = (by: 1 | -1) => c.setDay(month ? ((k) => (k.slice(0, 7) === d.day.slice(0, 7) ? d.day : k))(monthStep(c.day, by)) : addDays(c.day, by * (week || phone ? 7 : 1)))
  // 폰의 하루는 앞뒤로 넘기는 화살표가 이레 줄의 두 끝에 선다. 한 주 · 한 달은 머리줄의 달 이름 양쪽에
  const prev = <button className="ib" onClick={() => go(-1)} aria-label={what[0]}><Icon n="back" size={phone ? 18 : 14} /></button>, next = <button className="ib" onClick={() => go(1)} aria-label={what[1]}><Icon n="chev" size={phone ? 18 : 14} /></button>
  const wide = week || month, strip = phone && !wide
  /** ＋ — 오늘이면 다음 반 시간, 다른 날이면 10시. 폴더의 하루에서는 그 폴더의 할 일부터 */
  const make = (by?: HTMLElement) => { const at = c.day === d.day ? Math.min(23 * 60, Math.ceil((ask.now + 1) / 30) * 30) : 600; ev.show(x.acts(c.day), { k: 'new', m: { day: c.day, at, min: 60, task: !!mine } }, by) }
  const plus = canMake(d.cal) || c.day >= d.day
  const tray = strip ? [...d.todos.filter((t) => !t.done && !t.someday && whenOf(t) !== undefined && whenOf(t)! <= d.day && !(t.sched === d.day && t.at !== undefined))].sort((a, b) => Number(isLate(a, d.day)) - Number(isLate(b, d.day))) : []
  const [y, m] = c.day.split('-').map(Number), md = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`
  const span = <Seg label="시간표 보기" value={month ? 'month' : week ? 'week' : 'day'} options={[['day', '하루'], ['week', '한 주'], ['month', '한 달']] as const} onChange={c.setSpan} />
  const top = phone ? <div className="tk-th ph">{wide ? prev : null}<b>{y === Number(d.day.slice(0, 4)) ? '' : `${y}년 `}{m}월</b>{wide ? next : null}<span className="sp" />{seen ? null : <button className="btn ghost" onClick={() => c.setDay(d.day)}>오늘</button>}{one ? null : span}<button className="ib" onClick={(e) => setMore(anchorOf(e.currentTarget, { right: true }))} aria-label="더 보기" aria-haspopup="menu"><Icon n="more" size={18} /></button></div>
    : <div className={`tk-th ${plan ? 'pl-t' : ''}`}>{plan ? <><h2>{month ? `${y}년 ${m}월` : '시간표'}</h2>{month ? null : <span className="dd el">{week ? `${md(wk[0])} – ${md(wk[6])}` : c.day === d.day ? dayTitle(c.day).split(' ').pop() : dueText(c.day)}</span>}</> : <b>{week || month ? spanTitle(week ? wk : [c.day]) : mine ? `${md(c.day)} ${'일월화수목금토'[new Date(`${c.day}T12:00`).getDay()]}` : c.day === d.day ? `오늘 ${dueText(c.day)}` : dueText(c.day)}</b>}<span className="sp" />{month ? null : <GapBtns g={gap} />}{prev}<button className="btn sm" onClick={() => c.setDay(d.day)} disabled={seen}>오늘</button>{next}
      {(mine || plan) && !wide && cals.length ? <button className={`ib ${byCal ? 'on' : ''}`} aria-pressed={byCal} aria-label="캘린더별 보기" title="캘린더별 보기" onClick={() => c.setSpan(byCal ? 'day' : 'cals')}><Icon n="cols" size={14} /></button> : null}{on ? <CalBtn a={as[0]} login={login} /> : null}
      {plus ? mine ? <button className="ib" onClick={(e) => make(e.currentTarget)} title="할 일이나 일정 만들기" aria-label="만들기"><Icon n="plus" size={14} /></button> : <button className="btn sm" data-k="make" onClick={(e) => make(e.currentTarget)} aria-label="만들기" title="할 일이나 일정 만들기"><Icon n="plus" size={12} /><span>만들기</span></button> : null}</div>
  const menu = more ? <Float at={more} onClose={() => setMore(null)} className="menu tk-mo" width={232}>
    {month ? null : <div className="rw"><span>시간 간격</span><GapBtns g={gap} /></div>}
    {cals.length && !wide ? <button role="menuitemcheckbox" aria-checked={byCal} onClick={() => { setMore(null); c.setSpan(byCal ? 'day' : 'cals') }}><Icon n="cols" size={16} /><span className="el">캘린더별 보기</span>{byCal ? <Icon n="check" size={16} /> : null}</button> : null}
    {on ? <button onClick={() => { setPick(more); setMore(null) }}><Icon n="cal" size={16} />캘린더 고르기</button> : null}</Float> : null
  return <div className={`tk-time ${wide ? 'wide' : ''}`}>{top}{menu}{pick ? <CalPop a={as[0]} at={pick} login={login} onClose={() => setPick(null)} /> : null}
    {strip ? <div className="tk-wkr">{prev}<div className="tk-wk">{wk.map((k) => { const b = dayOf(d, k); return <button key={k} className={`${k === c.day ? 'on' : ''} ${k === d.day ? 'now' : ''}`} aria-pressed={k === c.day} onClick={() => c.setDay(k)}><span>{'일월화수목금토'[new Date(`${k}T12:00`).getDay()]}</span><b>{Number(k.slice(8))}</b><i className={timedOf(b.todos).length || b.cal.events.length ? 'dot' : ''} /></button> })}</div>{next}</div> : null}
    {line ? <CalLine a={as[0]} say={x.say} login={login} /> : null}
    <Asks a={ask} login={login} />{login.ui}
    <div className="tk-g">{month ? <MonthGrid x={x} days={monthOf(c.day)} ev={ev} onOpen={onOpen} onDay={(k) => { c.setDay(k); c.setSpan('day') }} />
      : <TimeGrid key={`${phone ? 'p' : ''}${week ? 'w' : 'd'}${byCal ? 'c' : ''}`} days={byCal ? colsOf(as[0], cals, phone ? 4 : 8) : as} gap={gap} phone={phone} mine={mine} menu={!phone} ev={ev} head={week} onDay={(k) => { c.setDay(k); c.setSpan('day') }} onOpen={onOpen} onMany={onMany}
        onMake={(a, v) => { const own = canMake(d.cal), to = v.cal ? cals.find((q) => q.id === v.cal) : undefined; if (v.cal && !to?.write) { x.say('이 캘린더에는 일정을 넣을 수 없어요'); return } if (!own && v.day < d.day) return; ev.show(a, { k: 'new', m: { ...v, task: !!mine && !v.cal } }) }} />}
      {phone && plus ? <button className="tk-fab" onClick={() => make()} aria-label="할 일이나 일정 만들기"><Icon n="plus" size={24} /></button> : null}</div>{ev.ui}
    {tray.length ? <div className="tk-tray"><div className="tk-sh"><b>시간을 안 정한 일</b><span>{tray.length}</span><span className="sp" /><span className="h">길게 눌러 시간표로</span></div>{tray.map((t) => <button key={`${keyOf(t)}:${t.line}`} onClick={() => onOpen(keyOf(t))} onTouchStart={(e) => hold(e, t as DayTodo)} onContextMenu={(e) => e.preventDefault()}><span className="el">{t.title}</span><span>{minText(t.min)}</span></button>)}</div> : null}
  </div>
}

/**
 * UN · 폴더 화면의 할 일 칸에 서는 하루 시간표 — «할 일» 화면의 것과 같은 부품이다.
 * 떠 있을 때만 자료를 읽는다. 옆 목록의 줄을 끌어 놓으면 그 시각에 서고 구글 캘린더에도 들어간다.
 */
export function FolderTime({ botId, go, say, add, openDoc }: { botId: string; go: Go; say: Say; add: TodayCtl['add']; openDoc: (botId: string, rel: string) => void }) {
  const c = useTodo(say, true, add), now = useMinute(), [open, setOpen] = useState<{ key: string; n: number; by: HTMLElement | null } | null>(null), d = c.d, x = d ? ctxOf(c, d, now, go, say, false, openDoc) : null
  useUndoKey(c.undo, say, c.id)
  const cur = useRef({ c, x }); cur.current = { c, x }
  useEffect(() => {
    const find: typeof book.find = (b, line, title, rel) => { const l = (cur.current.c.d?.todos ?? []).filter((t) => t.botId === b && t.rel === rel && t.title === title); return l.find((t) => t.line === line) ?? l[0] }
    const unplace: typeof book.unplace = (t) => cur.current.x?.acts(t.sched ?? cur.current.c.d!.day).unplace(t)
    book.find = find; book.unplace = unplace; return () => { if (book.find === find) { book.find = null; book.unplace = null } }
  }, [])
  const st = useKeptTask(d?.todos, open?.key ?? '', () => setOpen(null), open?.n)
  if (!x) return <div className="tk-time ft"><div className="empty">{c.err && c.err !== 'old' ? c.err : ''}</div></div>
  return <div className="ftime"><TimePane x={x} one mine={botId} onOpen={(key) => setOpen({ key, n: Date.now(), by: document.querySelector<HTMLElement>('.ftime .blk.on, .ftime .tg-ad button.on') })} />
    {st ? <TaskWindow key={open!.n} x={x} t={st} by={open!.by} onKey={(key) => setOpen((o) => (o ? { ...o, key } : o))} close={() => setOpen(null)} /> : null}
  </div>
}

/** TD · 플래너 밖(폴더의 할 일 칸)에서 여는 상세 창 — 창 자체는 플래너의 것과 같다 */
export interface TaskOpen { key: string; n: number; by: HTMLElement | null; seed: TaskRow }
export const seedOf = (t: TodoItem, botId: string, folder: string): TaskRow => toTaskRow(toDayTodo(t, botId, folder, ymd(new Date())), t)
export function TaskHost({ c, open, set, go, say, phone, openDoc }: { c: TodoCtl; open: TaskOpen | null; set: (o: TaskOpen | null) => void; go: Go; say: Say; phone?: boolean; openDoc: (botId: string, rel: string) => void }) {
  // 끝낸 지 오래된 일은 `/api/tasks` 에 없다 — 누른 줄 그대로 연다
  const now = useMinute(), hit = useKeptTask(c.d?.todos, open?.key ?? '', () => { if (!open?.seed.done) set(null) }, open?.n)
  // 이 창을 열 때 이미 있던 목록은 아까 읽은 것이라 줄 번호가 옛것일 수 있다 — 새로 읽어 올 때까지는 방금 누른 줄을 쓴다
  const old = useRef<{ n: number; l?: TaskRow[] } | null>(null); if (open && old.current?.n !== open.n) old.current = { n: open.n, l: c.d?.todos }
  if (!open || !c.d) return null
  return <TaskWindow key={open.n} x={ctxOf(c, c.d, now, go, say, phone, openDoc)} t={(old.current?.l === c.d.todos ? null : hit) ?? open.seed} by={open.by} onKey={(key) => set({ ...open, key })} close={() => set(null)} />
}
