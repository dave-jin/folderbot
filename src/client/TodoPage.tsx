import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { ApiError, api } from './api'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Modal, Seg } from './Modal'
import { useEsc } from './esc'
import { errText } from './errText'
import { dayTitle } from './Note'
import type { Say } from './Sheets'
import { Asks, CalLine, Cs, Due, FolderPop, Long, Slots, calOn, dayShort, fixLine, keyOf, lineOf, makeActs, minText, planBack, useMinute, useSplit, useUndo, useUndoKey, whenText, type Acts, type Ctl, type Go } from './dayParts'
import { CalBtn, calName, useLogin } from './GCal'
import { book, GapBtns, TimeGrid, dragProps, hold, useDrop, useGap } from './TimeGrid'
import type { TodayCtl } from './Today'
import { goDoc } from './DocTodos'
import { docName, plainTitle } from '../core/docTodo'
import { INBOX_ID, addDays, hasMin, hm, joinDesc, nextDay, readTask, timedOf, type CalInfo, type DayProposal, type DayTodo } from '../core/day'
import { dueText, ymd } from '../core/due'
import { findFolders } from '../core/home'
import { LIST_NAME, countsOf, dayOf, findTasks, inList, isLate, isList, sectionsOf, spanTitle, weekOf, whenOf, type ListKey, type TaskFolder, type TaskRow, type TasksData } from '../core/tasks'

/**
 * «할 일» 화면 (TS · 2026-12-25 Dave «제일 중요한 건 할 일 관리 화면이 따로 있어야 된다» · 승인 목업 `03_디자인/2026-12-25_할일-타임박싱-목업` 04 맥 · 05 폰)
 *
 * - 할 일의 정본은 폴더마다의 todo.md 그대로다. 여기서 고치면 그 줄이 고쳐지고, 봇이나 편집기가 파일을 고치면 여기가 따라간다.
 * - 맥: 왼쪽 목록(인박스 · 오늘 · 예정 · 언제든 · 언젠가 · 완료한 일 · 폴더) | 고른 목록 | 시간표(하루 · 한 주).
 * - 폰: 목록 → 고른 목록 → 시간표가 한 장씩. 끌기로 되는 것은 단추로도 된다.
 * - 목록에서 시간표로 끌면 그 시각에 서고 구글 캘린더에도 들어간다. 왼쪽 목록에 놓으면 그 목록으로 옮긴다.
 * 자료는 `/api/tasks` 한 번에 온다(보는 한 주의 일정까지). 고치기는 «오늘» 과 같은 `/api/today` 이고, 무르기도 같은 것을 쓴다.
 */
type Span = 'day' | 'week' | 'cals'
export interface TodoCtl extends Ctl {
  d: TasksData | null
  err: string
  add: TodayCtl['add']
  /** 시간표가 보는 날 */
  day: string
  setDay: (day: string) => void
  span: Span
  setSpan: (s: Span) => void
  /** 찾는 말 */
  q: string
  setQ: (q: string) => void
}
const SPAN = 'fb:todo-span'
export function useTodo(say: Say, on: boolean, add: TodayCtl['add']): TodoCtl {
  const { s } = useStore()
  const [d, setDS] = useState<TasksData | null>(null), cur = useRef(d), setD = (x: TasksData) => { cur.current = x; setDS(x) }
  const [err, setErr] = useState(''), [sel, setSel] = useState(''), [q, setQ] = useState(''), [day, setDay] = useState(() => ymd(new Date()))
  const [span, setSpanS] = useState<Span>(() => { try { return (['day', 'cals'] as const).find((v) => v === localStorage.getItem(SPAN)) ?? 'week' } catch { return 'week' } }); const setSpan = (v: Span) => { setSpanS(v); try { localStorage.setItem(SPAN, v) } catch { /* 꽉 찬 저장소 */ } }
  const from = weekOf(day)[0], fromRef = useRef(from); fromRef.current = from
  /** 고친 답보다 먼저 떠난 읽기가 늦게 와서 옛 것으로 덮지 않게 */
  const gen = useRef(0)
  const load = async () => {
    const g = ++gen.current
    try { const r = await api<TasksData>(`/tasks?from=${fromRef.current}&n=7`); if (g === gen.current) { setD(r); setErr('') } }
    catch (e) { if (g === gen.current) setErr(e instanceof ApiError && e.status === 404 ? 'old' : errText('할 일을 못 읽었어요', e)) }
  }
  // 파일이 바뀌면 다시 읽는다 — 연달아 와도 0.3초에 한 번. 보는 한 주를 옮기면 바로
  const wait = useRef<number | undefined>(undefined)
  useEffect(() => { if (!on || !s.loaded || wait.current) return; wait.current = window.setTimeout(() => { wait.current = undefined; void load() }, cur.current ? 300 : 0) }, [on, s.loaded, s.todayTick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (on && cur.current) void load() }, [from]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!on) return; const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000); return () => { window.clearInterval(t); window.clearTimeout(wait.current); wait.current = undefined } }, [on]) // eslint-disable-line react-hooks/exhaustive-deps
  const act: Ctl['act'] = async (body) => {
    type R = { tasks?: TasksData; note: string; key?: string }
    const take = (t?: TasksData) => { if (t) { gen.current++; setD(t); setErr('') } else void load() }
    try { const r = await api<R>('/today', { body: { ...fixLine(cur.current?.todos, body), view: { from: fromRef.current, n: 7 } } }); take(r.tasks); return { note: r.note, key: r.key } }
    catch (e) { if (e instanceof ApiError) take((e.data as R | undefined)?.tasks); say(e instanceof ApiError ? e.message : errText('못 바꿨어요', e)); return null }
  }
  const undo = useUndo(d?.todos, say)
  // 화면을 열거나 창으로 돌아오면 구글을 새로 읽는다 — 1분에 한 번까지
  const looked = useRef(0), cal = on && !!d && calOn({ cal: { ...d.cal, events: [] } })
  useEffect(() => {
    if (!cal) return
    const look = () => { if (document.visibilityState !== 'visible' || Date.now() - looked.current < 60_000) return; looked.current = Date.now(); void api('/today', { body: { act: 'cal-refresh', view: { from: fromRef.current, n: 7 } } }).catch(() => { /* 다음에 다시 읽는다 */ }) }
    look(); document.addEventListener('visibilitychange', look); window.addEventListener('focus', look)
    return () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('focus', look) }
  }, [cal])
  return { d, err, act, sel, setSel, add, day, setDay, span, setSpan, q, setQ, ...undo }
}

// ───────── 할 수 있는 것 ─────────
interface Ctx {
  c: TodoCtl; d: TasksData; go: Go; say: Say; phone?: boolean
  /** UN · 문서에 적은 일의 그 줄로 */
  openDoc: (t: TaskRow) => void
  acts: (day: string) => Acts
  /** 할 날 바꾸기 — null 이면 날짜 없이 */
  toDay: (t: TaskRow, day: string | null) => Promise<boolean>
  someday: (t: TaskRow) => Promise<boolean>
  assign: (t: TaskRow, id: string) => Promise<boolean>
  remove: (t: TaskRow) => Promise<boolean>
  done: (t: TaskRow) => Promise<boolean>
}
function ctxOf(c: TodoCtl, d: TasksData, now: number, go: Go, say: Say, phone?: boolean, open?: (botId: string, rel: string) => void): Ctx {
  const run = async (body: Record<string, unknown>, msg: string, back: (key?: string) => Promise<unknown>) => { const r = await c.act(body); if (r) c.did(msg || r.note, () => back(r.key)); return !!r }
  return {
    c, d, go, say, phone, openDoc: (t) => { if (t.rel && open) goDoc(t.botId, t.rel, t.line, t.title, (rel) => open(t.botId, rel)) }, acts: (day) => makeActs(c, dayOf(d, day), now, go, say, d.day),
    toDay: (t, day) => {
      const at = day && t.sched && t.sched >= d.day ? t.at ?? null : null, w = day ? whenText(day, at ?? undefined, d.day) : ''   // 지난 날의 시각은 데려오지 않는다
      return run({ act: 'plan', ...lineOf(t), day, at }, day ? `${w}${at !== null ? ' 로' : '로'} 옮겼어요` : '날짜를 뺐어요', planBack(c, t))
    },
    someday: (t) => run({ act: 'someday', ...lineOf(t) }, '언젠가로 옮겼어요', t.someday ? () => c.act({ act: 'someday', ...lineOf(t) }) : planBack(c, t)),
    assign: (t, id) => run({ act: 'assign', ...lineOf(t), to: id }, '', () => c.act({ act: 'assign', ...lineOf(t), botId: id, to: t.botId })),
    remove: (t) => run({ act: 'delete', ...lineOf(t) }, `«${t.title}» 을 지웠어요`, (key) => c.act({ act: 'restore', key })),
    done: async (t) => { const r = await c.act({ act: 'done', ...lineOf(t), on: !t.done }); if (r && !t.done) c.did('끝냈어요', () => c.act({ act: 'done', ...lineOf(t), on: false })); return !!r }
  }
}

// ───────── 목록 줄 ─────────
const LIST_ICON: Record<ListKey, Parameters<typeof Icon>[0]['n']> = { inbox: 'inbox', today: 'sun', soon: 'cal', any: 'layers', someday: 'archive', done: 'task' }
/** 폴더의 할 일이 얼마나 끝났나 — 파이 하나. 색은 폴더 봇의 색 */
function Ring({ f, color, size = 14 }: { f: TaskFolder; color?: string; size?: number }) {
  const n = f.open + f.done, p = n ? f.done / n : 0, c = 2 * Math.PI * 2.6
  return <svg className="tk-ring" viewBox="0 0 16 16" width={size} height={size} style={{ color: color ?? 'var(--t3)' }} aria-hidden><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="8" cy="8" r="2.6" fill="none" stroke="currentColor" strokeWidth="5.2" strokeDasharray={`${p * c} ${c}`} transform="rotate(-90 8 8)" /></svg>
}
function NavRow({ k, icon, name, on, open, n, late, drop, ok }: { k: string; icon: ReactNode; name: string; on: boolean; open: () => void; n?: number; late?: number; drop?: (t: TaskRow) => void; ok?: (t: TaskRow) => boolean }) {
  const dr = useDrop((t) => drop?.(t as TaskRow), (t) => !!drop && (!ok || ok(t as TaskRow)))
  return <button className={`nav tk-nav ${on ? 'on' : ''} ${dr.over ? 'over' : ''}`} data-list={k} onClick={open} aria-current={on ? 'page' : undefined} {...dr.props}>{icon}<span className="el">{name}</span>{late ? <span className="late" title={`밀린 일 ${late}개`}>{late}</span> : null}{n ? <span className="bd">{n}</span> : null}</button>
}
/** 모든 목록 — 맥의 왼쪽 칸과 폰의 첫 장이 같은 것을 쓴다 */
function Lists({ x, list, open }: { x: Ctx; list: string; open: (list: string) => void }) {
  const { s } = useStore(); const { d } = x, n = useMemo(() => countsOf(d.todos, d.day), [d]), [rest, setRest] = useState(false)
  const at = x.phone ? 20 : 15, color = (id: string) => s.bots.find((b) => b.id === id)?.color
  const drop: Partial<Record<ListKey, (t: TaskRow) => void>> = { inbox: (t) => void x.assign(t, INBOX_ID), today: (t) => void x.toDay(t, d.day), soon: (t) => void x.toDay(t, nextDay(d.day)), any: (t) => void x.toDay(t, null), someday: (t) => void x.someday(t), done: (t) => void x.done(t) }
  const ok: Partial<Record<ListKey, (t: TaskRow) => boolean>> = { inbox: (t) => t.botId !== INBOX_ID, today: (t) => t.sched !== d.day, someday: (t) => !t.someday, any: (t) => !!t.sched || !!t.someday }
  const row = (k: ListKey) => <NavRow key={k} k={k} icon={<Icon n={LIST_ICON[k]} size={at} />} name={LIST_NAME[k]} on={list === k} open={() => open(k)} drop={drop[k]} ok={ok[k]} n={k === 'done' ? 0 : n[k]} late={k === 'today' ? n.late : 0} />
  const idle = d.folders.filter((f) => !f.open), shown = d.folders.filter((f) => f.open || f.id === list || rest), groups = [...new Set(shown.map((f) => f.group))]
  return <>
    <div className="tk-g">{row('inbox')}</div>
    <div className="tk-g">{(['today', 'soon', 'any', 'someday'] as const).map(row)}</div>
    <div className="tk-g">{row('done')}</div>
    {groups.map((g) => <div key={g || '-'} className="tk-g"><div className="tk-gh">{g || '볼트'}</div>{shown.filter((f) => f.group === g).map((f) => <NavRow key={f.id} k={f.id} icon={<Ring f={f} color={color(f.id)} size={at} />} name={f.name} on={list === f.id} open={() => open(f.id)} n={f.open} drop={(t) => void x.assign(t, f.id)} ok={(t) => t.botId !== f.id} />)}</div>)}
    {idle.length ? <button className="tk-more" onClick={() => setRest(!rest)} aria-expanded={rest}>{rest ? '할 일 없는 폴더 접기' : `할 일 없는 폴더 ${idle.length}개`}</button> : null}
  </>
}
function Find({ c, phone }: { c: TodoCtl; phone?: boolean }) {
  return <div className="tk-find"><Icon n="search" size={phone ? 16 : 13} /><input value={c.q} onChange={(e) => c.setQ(e.target.value)} placeholder="할 일 찾기" aria-label="할 일 찾기" onKeyDown={(e) => { if (e.key === 'Escape' && c.q) { e.stopPropagation(); c.setQ('') } }} />{c.q ? <button className="ib" onClick={() => c.setQ('')} aria-label="찾는 말 지우기"><Icon n="x" size={12} /></button> : null}</div>
}

/** 맥의 왼쪽 칸 — «할 일» 을 보는 동안 폴더 봇 목록 자리에 선다 */
export function TodoRail({ c, list, open, go, say, width, onCollapse, onBots }: { c: TodoCtl; list: string; open: (list: string) => void; go: Go; say: Say; width?: number; onCollapse: () => void; onBots: () => void }) {
  const now = useMinute()
  return <div className="col side left tk-rail" style={{ width }}>
    <div className="hdr"><span className="ttl">할 일</span><span className="sp" /><div className="acts"><button className="ib" onClick={onCollapse} title="목록 접기 (⌘B)"><Icon n="panel" size={14} /></button></div></div>
    <Find c={c} />
    <div className="tk-lists">{c.d ? <Lists x={ctxOf(c, c.d, now, go, say)} list={c.q ? '' : list} open={(k) => { c.setQ(''); open(k) }} /> : null}</div>
    <button className="nav tk-bots" onClick={onBots}><Icon n="folder" size={14} /><span>폴더 봇 목록으로</span></button>
  </div>
}

// ───────── 할 일 한 줄 ─────────
/** `same` — 펼친 것이 그대로인데 이름이나 폴더만 바뀌었다 */
type SetOpen = (k: string, same?: boolean) => void
/** 펼친 줄은 닫을 때까지 제자리에 둔다 — 날이나 폴더를 고치는 순간 다른 목록으로 가 버리면 고치던 것을 잃는다. 연 순간의 모양으로 줄을 세우고 내용은 지금 것을 보인다 */
interface Pin { t: TaskRow }
interface RowP { x: Ctx; t: TaskRow; /** 이 줄이 펼쳐졌나 */ on: boolean; /** 폴더 이름을 보일까 — 폴더로 묶인 목록에서는 뺀다 */ folder: boolean; /** 오른쪽에 날을 보일까 */ day: boolean; setOpen: SetOpen; onGive: (t: TaskRow) => void }
function Row({ x, t, on, folder, day, setOpen, onGive }: RowP) {
  const { c, d, phone } = x, key = keyOf(t), [pop, setPop] = useState<Anchor | null>(null), el = useRef<HTMLDivElement>(null)
  const w = whenOf(t), inbox = t.botId === INBOX_ID, [fold, setFold] = useState<Anchor | null>(null)
  const meta = [!day && t.at !== undefined && t.sched ? hm(t.at) : '', folder && !(inbox && phone) ? (inbox ? '인박스' : t.folder) : '', t.rel ? docName(t.rel) : '', hasMin(t.desc) || t.at !== undefined ? minText(t.min) : ''].filter(Boolean)
  const right = t.done ? '' : day ? [w && t.sched ? dayShort(w, d.day) : '', t.at !== undefined && t.sched ? hm(t.at) : ''].filter(Boolean).join(' ') : ''
  const late = isLate(t, d.day)
  const quick = inbox && !t.done ? <span className="tk-q"><button className="btn sm" onClick={(e) => setFold(anchorOf(e.currentTarget))}>폴더</button>{t.sched === d.day ? null : <button className="btn sm" onClick={() => void x.toDay(t, d.day)}>오늘</button>}{t.someday || !phone ? null : <button className="btn sm" onClick={() => void x.someday(t)}>언젠가</button>}</span> : null
  return <div ref={el} className={`tk-row ${on ? 'open' : ''} ${c.sel === key ? 'on' : ''} ${t.done ? 'fin' : ''}`} data-bot={t.botId} {...(phone ? {} : dragProps(t, t.done || on))}>
    <div className="tk-l">
      <label className="hit"><input type="checkbox" className="chk" checked={t.done} onChange={() => void x.done(t)} aria-label={`«${t.title}» 끝냄`} /></label>
      <button className="b" onClick={() => { c.setSel(key); setOpen(on ? '' : key) }} aria-expanded={phone ? undefined : on}><span className="n">{plainTitle(t.title)}</span>{meta.length || t.due ? <span className="m">{meta.map((m, i) => <span key={i} className="el">{m}</span>)}<Due due={t.done ? undefined : t.due} /></span> : null}</button>
      {t.cal && t.cal !== 'ok' && !t.done ? <Cs cal={t.cal} /> : null}
      {right ? <span className={`w ${late ? 'late' : ''}`}>{right}</span> : null}
      {!phone && !t.done && !on ? <span className="tk-h">{quick}{t.at === undefined || late ? <button className="btn sm" onClick={(e) => setPop(anchorOf(e.currentTarget, { right: true }))}>시간 잡기</button> : null}</span> : null}
    </div>
    {phone ? quick : null}
    {on ? <Detail x={x} t={t} onKey={(k) => setOpen(k, true)} close={() => setOpen('')} onGive={onGive} /> : null}
    {pop ? <Float at={pop} onClose={() => setPop(null)} className="menu td-pop" width={268}><Slots a={x.acts(t.sched && t.sched >= d.day ? t.sched : d.day)} t={t} after={() => setPop(null)} /></Float> : null}
    {fold ? <FolderPop at={fold} onClose={() => setFold(null)} onPick={(id) => { setFold(null); void x.assign(t, id) }} /> : null}
  </div>
}

/** 할 일 하나 — 맥은 줄이 그 자리에서 펼쳐지고 폰은 아래 시트. 글은 칸을 벗어날 때 저절로 적힌다 */
function Detail({ x, t, onKey, close, onGive, sheet }: { x: Ctx; t: TaskRow; onKey: (k: string) => void; close: () => void; onGive: (t: TaskRow) => void; sheet?: boolean }) {
  const { c, d } = x, inbox = t.botId === INBOX_ID, on = t.sched && t.sched >= d.day ? t.sched : d.day, a = x.acts(on)
  const [v, setV] = useState({ name: t.title, memo: t.memo, first: t.first }), box = useRef<HTMLDivElement>(null), [slots, setSlots] = useState(false), [pop, setPop] = useState<Anchor | null>(null)
  useEsc(close, !sheet)
  const sig = (y: typeof v) => JSON.stringify([y.name.trim(), y.memo.trim(), y.first.trim()]), was = useRef(sig(v))
  // 봇이나 편집기가 고친 글을 받는다 — 적는 중인 칸은 건드리지 않는다
  useEffect(() => { if (box.current?.contains(document.activeElement) && sig(v) !== was.current) return; const n = { name: t.title, memo: t.memo, first: t.first }; was.current = sig(n); setV(n) }, [t.title, t.memo, t.first]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const now = sig(v); if (now === was.current) return; if (!v.name.trim()) { setV({ ...v, name: t.title }); return }
    was.current = now; const r = await c.act({ act: 'edit', ...lineOf(t), name: v.name, desc: joinDesc(v.memo, v.first, hasMin(t.desc) ? t.min : null) }); if (!r) return
    const name = r.key ?? t.title; c.did('', () => c.act({ act: 'edit', ...lineOf(t), title: name, name: t.title, desc: t.desc })); if (name !== t.title) { const k = keyOf({ botId: t.botId, rel: t.rel, title: name }); c.setSel(k); onKey(k) }
  }
  const last = useRef(save); last.current = save; useEffect(() => () => { void last.current() }, [])   // 닫으면서도 적던 글을 잃지 않는다
  useLayoutEffect(() => { for (const el of box.current?.querySelectorAll('textarea') ?? []) { el.style.height = '0'; el.style.height = `${el.scrollHeight}px` } }, [v])
  const enter = (e: React.KeyboardEvent<HTMLElement>) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); (e.target as HTMLElement).blur() } }
  const due = (day: string | null) => void c.act({ act: 'edit', ...lineOf(t), due: day }).then((r) => { if (r) c.did(day ? `마감을 ${dueText(day)}로 적었어요` : '마감을 뺐어요', () => c.act({ act: 'edit', ...lineOf(t), due: t.due ?? null })) })
  const pick = (id: string) => { setPop(null); void x.assign(t, id).then((r) => { if (r) { const k = keyOf({ botId: id, title: t.title }); c.setSel(k); onKey(k) } }) }
  const leave = (p: Promise<boolean>) => void p.then((r) => { if (r) close() })
  const tom = nextDay(d.day), dayBtn = (label: string, day: string | null, cur: boolean) => <button className={`btn sm ${cur ? 'on' : ''}`} aria-pressed={cur} onClick={() => { if (!cur) void x.toDay(t, day) }}>{label}</button>
  return <div className="tk-det td-slot" ref={box}>
    <textarea className="nm" rows={1} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value.replace(/\n/g, ' ') })} onBlur={() => void save()} onKeyDown={enter} aria-label="할 일 제목" />
    <textarea rows={1} value={v.memo} onChange={(e) => setV({ ...v, memo: e.target.value.replace(/\n/g, ' ') })} onBlur={() => void save()} onKeyDown={enter} placeholder="메모" aria-label="메모" />
    <label className="tk-1st"><span>첫 행동</span><textarea rows={1} value={v.first} onChange={(e) => setV({ ...v, first: e.target.value.replace(/\n/g, ' ') })} onBlur={() => void save()} onKeyDown={enter} placeholder="시작할 때 5초 안에 할 것" aria-label="첫 행동" /></label>
    {t.done ? <div className="tk-f"><button className="btn sm" onClick={() => leave(x.done(t))}>다시 할 일로</button><span className="sp" /><button className="btn ghost sm" onClick={() => leave(x.remove(t))}>지우기</button></div> : <>
      <div className="rw"><span>할 날</span><span className="tk-ds">{dayBtn('오늘', d.day, t.sched === d.day)}{dayBtn('내일', tom, t.sched === tom)}{dayBtn('없음', null, !t.sched && !t.someday)}<button className={`btn sm ${t.someday ? 'on' : ''}`} aria-pressed={!!t.someday} onClick={() => { if (!t.someday) leave(x.someday(t)) }}>언젠가</button><input type="date" className={t.sched && t.sched !== d.day && t.sched !== tom ? 'on' : ''} min={d.day} value={t.sched ?? ''} onChange={(e) => { if (/^20\d\d-/.test(e.target.value) && e.target.value !== t.sched) void x.toDay(t, e.target.value) }} aria-label="할 날 고르기" /></span></div>
      <div className="rw"><span>시각</span><span className="sp" /><button className="btn sm" onClick={() => setSlots(!slots)} aria-expanded={slots}>{t.at !== undefined && t.sched ? `${hm(t.at)}–${hm(t.at + t.min)}` : '시간 잡기'}</button></div>
      {slots ? <Slots a={a} t={t} after={() => setSlots(false)} /> : null}
      <div className="rw"><span>걸리는 시간</span><span className="sp" /><Long min={t.min} onLen={(n) => a.len(t, n)} /></div>
      {t.cal ? <div className="rw"><span>구글 캘린더</span><span className="sp" /><Cs cal={t.cal} />{t.cal === 'late' || t.cal === 'auth' ? <button className="btn sm" onClick={() => void c.act({ act: 'cal-retry' })}>{t.cal === 'late' ? '다시 넣기' : '다시 잇기'}</button> : t.calUrl ? <a className="btn sm" href={t.calUrl} target="_blank" rel="noreferrer">열기</a> : null}</div> : null}
      {t.rel ? <div className="rw"><span>적은 곳</span><span className="sp" /><button className="btn sm" data-godoc onClick={() => x.openDoc(t)} title={t.rel}><Icon n="doc" size={12} />{docName(t.rel)}</button></div> : <div className="rw"><span>폴더</span><span className="sp" /><button className="btn sm" disabled={t.note} title={t.note ? '사진이나 프롬프트가 붙은 일은 파일에서 옮겨요' : undefined} onClick={(e) => setPop(anchorOf(e.currentTarget, { right: true }))}>{inbox ? '인박스 — 폴더 정하기' : t.folder}</button></div>}
      <div className="rw"><span>마감</span><span className="sp" />{t.due ? <button className="btn ghost sm" onClick={() => due(null)}>빼기</button> : null}<input type="date" className={t.due ? 'on' : ''} value={t.due ?? ''} onChange={(e) => { if (/^20\d\d-/.test(e.target.value) && e.target.value !== t.due) due(e.target.value) }} aria-label="마감 고르기" /></div>
      <div className="tk-f"><button className="btn sm" onClick={() => leave(x.done(t))}>끝냄</button><button className="btn sm" onClick={() => onGive(t)}><Icon n="chat" size={12} />{inbox ? '오케스트레이터에게 맡기기' : '폴더 봇에게 맡기기'}</button><span className="sp" /><button className="btn ghost sm" onClick={() => leave(x.remove(t))}>지우기</button></div>
    </>}
    {pop ? <FolderPop at={pop} inbox={!inbox} onClose={() => setPop(null)} onPick={pick} /> : null}
  </div>
}

// ───────── 적기 ─────────
/** 보던 목록이 정하는 넣을 곳 — 글에 적힌 날과 폴더가 있으면 글이 이긴다 */
function baseOf(list: string, d: TasksData): { to: string; def: { day?: string | null; someday?: boolean } } {
  if (list === 'today') return { to: INBOX_ID, def: { day: d.day } }
  if (list === 'soon') return { to: INBOX_ID, def: { day: nextDay(d.day) } }
  if (list === 'someday') return { to: INBOX_ID, def: { day: null, someday: true } }
  return { to: isList(list) ? INBOX_ID : list, def: { day: null } }
}
function AddTask({ x, list, sheet, after }: { x: Ctx; list: string; sheet?: boolean; after?: () => void }) {
  const { s } = useStore(); const { c, d } = x, base = baseOf(list, d); const [v, setV] = useState(''), [to, setTo] = useState<{ id: string; name: string } | null>(null), [pop, setPop] = useState<Anchor | null>(null)
  useEffect(() => setTo(null), [list])
  const r = readTask(v), tag = r.tag ? findFolders(s.bots, r.tag, 1)[0] : undefined, id = to?.id ?? base.to
  const day = r.day ? (r.day < d.day ? d.day : r.day) : base.def.day ?? (r.at !== undefined ? d.day : undefined)
  const where = tag ? tag.displayName || tag.name : to?.name ?? (id === INBOX_ID ? '인박스' : d.folders.find((f) => f.id === id)?.name ?? '인박스')
  const chips = v.trim() ? <div className="tk-chips"><span><Icon n="cal" size={12} />{day ? (day === d.day ? '오늘' : day === nextDay(d.day) ? '내일' : dueText(day)) : base.def.someday ? '언젠가' : '날짜 없음'}</span>{r.at !== undefined || r.min ? <span><Icon n="clock" size={12} />{[r.at !== undefined ? hm(r.at) : '', r.min ? minText(r.min) : ''].filter(Boolean).join(' · ')}</span> : null}{r.due ? <span>{dueText(r.due)} 마감</span> : null}<button type="button" onClick={(e) => setPop(anchorOf(e.currentTarget))} title="넣을 폴더"><Icon n="folder" size={12} />{where}</button></div> : null
  const submit = (e: React.FormEvent) => { e.preventDefault(); const t = v.trim(); if (!t) return; setV(''); void c.add(t, id, undefined, base.def); after?.() }
  return <form className={`tk-add ${sheet ? 'sheet' : ''}`} onSubmit={submit}>
    <div className="r">{sheet ? null : <Icon n="plus" size={14} />}<input value={v} autoFocus={sheet} onChange={(e) => setV(e.target.value)} placeholder={sheet ? '내일 3시 견적서 보내기 30분 #자문' : '할 일 적기'} aria-label="할 일 적기" enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Escape' && !sheet) { setV(''); e.currentTarget.blur() } }} /></div>
    {chips}
    {sheet ? <div className="ft"><span>{r.at !== undefined && calOn({ cal: { ...d.cal, events: [] } }) ? '시각을 정해서 캘린더에도 들어가요' : '날 · 시각 · 걸리는 시간 · #폴더를 글에서 읽어요'}</span><button className="btn primary" disabled={!v.trim()}>넣기</button></div> : null}
    {pop ? <FolderPop at={pop} inbox onClose={() => setPop(null)} onPick={(k, name) => { setTo({ id: k, name: k === INBOX_ID ? '인박스' : name }); setPop(null) }} /> : null}
  </form>
}

// ───────── 밀린 일 ─────────
/** 하나씩 — 한꺼번에 늘어놓지 않는다. 고르면 다음 것이 온다 */
function Later({ x, keys, close }: { x: Ctx; keys: string[]; close: () => void }) {
  const [i, setI] = useState(0), [busy, setBusy] = useState(false), { d } = x; let at = i; const find = (k: string) => d.todos.find((t) => keyOf(t) === k && !t.done && isLate(t, d.day))
  while (at < keys.length && !find(keys[at])) at++
  const t = at < keys.length ? find(keys[at]) : undefined
  const step = async (f: Promise<boolean>) => { setBusy(true); const r = await f; setBusy(false); if (r) setI(at + 1) }
  return <Modal size="s" cls="td-sheet tk-late" title="밀린 일 다시 정하기" sub={t ? `${at + 1} / ${keys.length}` : ''} onClose={close}>{t ? <div className="tk-re">
    <b>{plainTitle(t.title)}</b><span>{t.botId === INBOX_ID ? '인박스' : t.folder} · {t.sched ? `${dueText(t.sched)}에 하기로 했어요` : `${dueText(t.due!)}이 마감이었어요`}</span>{t.memo ? <p>{t.memo}</p> : null}
    <div className="g"><button className="btn primary" disabled={busy} onClick={() => void step(x.toDay(t, d.day))}>오늘</button><button className="btn" disabled={busy} onClick={() => void step(x.toDay(t, nextDay(d.day)))}>내일</button><button className="btn" disabled={busy} onClick={() => void step(x.toDay(t, addDays(d.day, 7)))}>다음 주</button><button className="btn" disabled={busy} onClick={() => void step(x.someday(t))}>언젠가</button><button className="btn" disabled={busy} onClick={() => void step(x.done(t))}>끝냈어요</button><button className="btn ghost" disabled={busy} onClick={() => setI(at + 1)}>건너뛰기</button></div>
    <label className="dt"><span>다른 날</span><input type="date" min={d.day} value="" disabled={busy} onChange={(e) => { if (/^20\d\d-/.test(e.target.value)) void step(x.toDay(t, e.target.value)) }} aria-label="다른 날 고르기" /></label>
  </div> : <div className="tk-re"><b>다 정했어요</b><button className="btn primary" onClick={close}>닫기</button></div>}</Modal>
}

// ───────── 고른 목록 ─────────
const EMPTY: Record<ListKey, string> = { inbox: '인박스가 비었어요. 폴더를 안 정하고 적은 일이 여기 모여요.', today: '오늘 하기로 한 일이 없어요. 아래에 적거나 다른 목록에서 «오늘» 로 옮겨 주세요.', soon: '앞날에 정해 둔 일이 없어요.', any: '날짜 없이 남겨 둔 일이 없어요.', someday: '나중으로 미뤄 둔 일이 없어요.', done: '한 달 안에 끝낸 일이 없어요.' }
function ListPane({ x, list, setList, open = '', pin = null, setOpen, onGive, openDoc }: { x: Ctx; list: string; setList: (k: string) => void; open?: string; pin?: Pin | null; setOpen: SetOpen; onGive: (t: TaskRow) => void; openDoc: (botId: string, rel: string) => void }) {
  const { s } = useStore(); const { c, d, phone } = x, folder = isList(list) ? undefined : d.folders.find((f) => f.id === list), q = c.q.trim()
  const live = pin && open ? d.todos.find((t) => keyOf(t) === open) ?? d.todos.find((t) => t.botId === pin.t.botId && t.rel === pin.t.rel && t.line === pin.t.line) : undefined, todos = useMemo(() => (live && pin ? d.todos.map((t) => (t === live ? pin.t : t)) : d.todos), [d, live, pin])
  const secs = useMemo(() => (q ? [{ key: 'find', title: '', rows: findTasks(todos, q) }] : sectionsOf(todos, list, d.day)), [todos, list, q, d.day]), late = useMemo(() => (list === 'today' && !q ? todos.filter((t) => isLate(t, d.day)).sort((a, b) => whenOf(a)!.localeCompare(whenOf(b)!)) : []), [todos, list, q, d.day])
  const [un, setUn] = useState(false), [re, setRe] = useState<string[] | null>(null), [more, setMore] = useState(''); useEffect(() => { setUn(false); setMore('') }, [list])
  const props = q || list === 'inbox' ? (q ? [] : d.proposals) : folder ? d.proposals.filter((p) => p.botId === folder.id) : []
  const dr = useDrop((t) => { const a = x.acts(t.sched ?? d.day); a.unplace(t) }, (t) => t.at !== undefined && !t.done)
  const events = phone && list === 'today' && !q ? dayOf(d, d.day).cal.events : []
  /** 줄 번호는 밀리니 열쇠로 안 쓴다 — 같은 폴더에 같은 제목이 둘이면 뒤엣것에만 번호를 붙인다 */
  const rowsOf = (l: TaskRow[], o: { folder: boolean; day: boolean }) => l.map((t, i) => <Row key={`${keyOf(t)}${l.findIndex((v) => keyOf(v) === keyOf(t)) === i ? '' : `:${i}`}`} x={x} t={live && t === pin?.t ? live : t} on={!!live && t === pin?.t} {...o} setOpen={setOpen} onGive={onGive} />)
  const byFolder = list === 'any' || list === 'someday', name = q ? `«${q}» 찾기` : isList(list) ? LIST_NAME[list] : folder?.name ?? ''
  if (!q && !isList(list) && !folder) return <div className="tk-list"><div className="td-none">그 폴더가 목록에 없어요. 왼쪽에서 다른 목록을 골라 주세요.</div></div>
  const total = secs.reduce((n, g) => n + g.rows.length, 0) + late.length
  return <div className={`tk-list ${dr.over ? 'drop' : ''}`} data-list={q ? 'find' : list} {...dr.props}>
    <div className="tk-sc">
      <div className="tk-t">{q ? <Icon n="search" size={20} /> : isList(list) ? <Icon n={LIST_ICON[list]} size={20} /> : <Ring f={folder!} color={s.bots.find((b) => b.id === list)?.color} size={20} />}<h2>{name}</h2>{list === 'today' && !q ? <span>{dayTitle(d.day)}</span> : null}</div>
      {folder && !q ? <div className="tk-sub"><span>이 폴더의 todo.md 와 늘 같아요</span><button className="btn ghost sm" onClick={() => openDoc(folder.id, 'todo.md')}>파일 열기</button><button className="btn ghost sm" onClick={() => x.go(folder.id)}>봇에게 가기</button></div> : null}
      {events.length ? <div className="tk-ev">{events.slice(0, 4).map((e) => <div key={e.id}><span>{e.allDay ? '종일' : hm(e.from)}</span><b className="el">{e.title}</b></div>)}{events.length > 4 ? <div><span /><b>+{events.length - 4}</b></div> : null}</div> : null}
      {late.length ? <div className="tk-lb"><button className="b" onClick={() => setUn(!un)} aria-expanded={un}><b>밀린 일 {late.length}개</b><Icon n={un ? 'chevd' : 'chev'} size={10} /></button><button className="btn sm" onClick={() => setRe(late.map(keyOf))}>다시 정하기</button></div> : null}
      {un ? rowsOf(late, { folder: true, day: true }) : null}
      {secs.map((g) => { const fold = !!folder && g.key === 'done' && more !== 'done', rows = fold ? [] : g.rows; return <section key={g.key} data-sec={g.key}>
        {g.title ? <div className="tk-sh">{byFolder && !q && g.rows[0].botId !== INBOX_ID ? <button onClick={() => setList(g.rows[0].botId)}>{g.title}</button> : <b>{g.title}</b>}<span>{g.rows.length}</span><span className="sp" />{folder && g.key === 'done' ? <button className="btn ghost sm" onClick={() => setMore(fold ? 'done' : '')}>{fold ? '보기' : '접기'}</button> : null}</div> : null}
        {rowsOf(rows, { folder: !!q || (!folder && !byFolder && list !== 'inbox'), day: !!folder || !!q || g.key === 'week' || list === 'inbox' })}
      </section> })}
      {props.length ? <Props x={x} l={props} folder={!folder} /> : null}
      {!total && !props.length ? <div className="td-none tk-none">{q ? '맞는 할 일이 없어요.' : isList(list) ? EMPTY[list] : '이 폴더에 남은 할 일이 없어요.'}</div> : null}
    </div>
    {phone || q || list === 'done' ? null : <AddTask x={x} list={list} />}
    {dr.over ? <div className="tk-dz">여기에 놓으면 시간을 빼요</div> : null}
    {re ? <Later x={x} keys={re} close={() => setRe(null)} /> : null}
  </div>
}
/** 봇이 제안한 일 — [넣기] 를 눌러야 할 일이 된다 */
function Props({ x, l, folder }: { x: Ctx; l: DayProposal[]; folder: boolean }) {
  const [all, setAll] = useState(false), [busy, setBusy] = useState(''), act = async (p: DayProposal, k: 'accept' | 'drop') => { setBusy(keyOf(p)); const r = await x.c.act({ act: k, botId: p.botId, line: p.line, title: p.title, ...(k === 'accept' ? { day: null } : {}) }); setBusy(''); if (r) x.say(k === 'accept' ? `${p.folder} 할 일로 넣었어요` : '제안을 뺐어요') }
  return <section data-sec="props"><div className="tk-sh"><b>봇 제안</b><span>{l.length}</span></div>
    {(all ? l : l.slice(0, 4)).map((p) => <div key={`${p.botId}:${p.line}`} className="tk-row pr"><div className="tk-l"><span className="hit"><i /></span><span className="b" title={p.desc}><span className="n">{p.title}</span><span className="m">{folder ? <span className="el">{p.folder}</span> : null}{p.desc ? <span className="el">{p.desc}</span> : null}</span></span><button className="btn sm" disabled={busy === keyOf(p)} onClick={() => void act(p, 'accept')}>넣기</button><button className="btn ghost sm" disabled={busy === keyOf(p)} onClick={() => void act(p, 'drop')}>빼기</button></div></div>)}
    {l.length > 4 ? <button className="tk-more" onClick={() => setAll(!all)}>{all ? '접기' : `더 보기 ${l.length - 4}`}</button> : null}</section>
}

// ───────── 시간표 ─────────
/** GC · 캘린더별 보기 — 같은 하루를 캘린더마다 한 열로. 첫 열은 기본 캘린더와 할 일. 열이 많으면 그날 일정이 있는 것만 세운다 */
function colsOf(a: Acts, cals: CalInfo[], max: number): Acts[] {
  const main = cals.find((c) => c.primary), rest = cals.filter((c) => c !== main), has = (c: CalInfo) => a.d.cal.events.some((e) => e.cal === c.id)
  const shown = rest.length + 1 > max ? rest.filter(has).slice(0, max - 1) : rest
  return [{ ...a, col: { id: main?.id ?? 'todo', name: main ? calName(main) : '할 일', info: main, mine: true } }, ...shown.map((c) => ({ ...a, col: { id: c.id, name: calName(c), info: c, mine: false } }))]
}
function TimePane({ x, one, onOpen, list, mine }: { x: Ctx; one: boolean; onOpen: (k: string) => void; list: string; mine?: string }) {
  const { c, d, phone } = x, gap = useGap(phone), wk = weekOf(c.day), cals = d.cal.via === 'google' ? (d.cal.cals ?? []).filter((v) => v.on) : [], byCal = c.span === 'cals' && cals.length > 0, week = !one && !byCal && c.span !== 'day', days = week ? wk : [c.day], as = days.map(x.acts), n = week ? 7 : 1, login = useLogin({ ...d.cal, events: [] }, x.say)
  const views = [['day', <><Icon key="i" n="day" size={14} /><span key="t" className="vh">하루</span></>], ...(one ? [] : [['week', <><Icon key="i" n="week" size={14} /><span key="t" className="vh">한 주</span></>]]), ...(cals.length ? [['cals', <><Icon key="i" n="cols" size={14} /><span key="t" className="vh">캘린더별</span></>]] : [])] as unknown as readonly (readonly [Span, ReactNode])[]
  const ask = as.find((a) => a.d.day === c.clash?.day) ?? as[0], line = !d.cal.state || d.cal.state !== 'ok' || !!d.cal.out || !!d.cal.by || !!d.cal.login?.wait, on = calOn({ cal: { ...d.cal, events: [] } })
  // 폰은 앞뒤로 넘기는 화살표가 이레 줄의 두 끝에 선다 — 머리줄에는 간격 · 보기 · 캘린더가 있어 자리가 없다
  const prev = <button className="ib" onClick={() => c.setDay(addDays(c.day, phone ? -7 : -n))} aria-label={week || phone ? '앞 주' : '앞 날'}><Icon n="back" size={phone ? 18 : 14} /></button>, next = <button className="ib" onClick={() => c.setDay(addDays(c.day, phone ? 7 : n))} aria-label={week || phone ? '다음 주' : '다음 날'}><Icon n="chev" size={phone ? 18 : 14} /></button>
  const nav = <>{phone ? null : prev}<button className="btn sm" onClick={() => c.setDay(d.day)} disabled={days.includes(d.day)}>오늘</button>{phone ? null : next}</>
  const tray = phone ? [...d.todos.filter((t) => !t.done && !t.someday && whenOf(t) !== undefined && whenOf(t)! <= d.day && !(t.sched === d.day && t.at !== undefined))].sort((a, b) => Number(isLate(a, d.day)) - Number(isLate(b, d.day))) : []
  return <div className="tk-time">
    <div className="tk-th"><b>{phone ? `${Number(c.day.slice(5, 7))}월` : week ? spanTitle(wk) : mine ? `${Number(c.day.slice(5, 7))}/${Number(c.day.slice(8))} ${'일월화수목금토'[new Date(`${c.day}T12:00`).getDay()]}` : c.day === d.day ? `오늘 ${dueText(c.day)}` : dueText(c.day)}</b><span className="sp" /><GapBtns g={gap} />{nav}{phone || mine ? cals.length ? <button className={`ib ${byCal ? 'on' : ''}`} aria-pressed={byCal} aria-label="캘린더별 보기" title="캘린더별 보기" onClick={() => c.setSpan(byCal ? 'day' : 'cals')}><Icon n="cols" size={phone ? 18 : 14} /></button> : null : views.length > 1 ? <Seg cls="icons" label="시간표 보기" value={byCal ? 'cals' : week ? 'week' : 'day'} options={views} onChange={c.setSpan} /> : null}{on ? <CalBtn a={as[0]} login={login} phone={phone} /> : null}</div>
    {phone ? <div className="tk-wkr">{prev}<div className="tk-wk">{wk.map((k) => { const b = dayOf(d, k); return <button key={k} className={`${k === c.day ? 'on' : ''} ${k === d.day ? 'now' : ''}`} aria-pressed={k === c.day} onClick={() => c.setDay(k)}><span>{'일월화수목금토'[new Date(`${k}T12:00`).getDay()]}</span><b>{Number(k.slice(8))}</b><i className={timedOf(b.todos).length || b.cal.events.length ? 'dot' : ''} /></button> })}</div>{next}</div> : null}
    {line ? <CalLine a={as[0]} say={x.say} login={login} /> : null}
    <Asks a={ask} login={login} />{login.ui}
    <TimeGrid key={`${phone ? 'p' : week ? 'w' : 'd'}${byCal ? 'c' : ''}`} days={byCal ? colsOf(as[0], cals, phone ? 4 : 8) : as} gap={gap} phone={phone} mine={mine} menu={!phone} evPop head={week} onDay={(k) => { c.setDay(k); c.setSpan('day') }} onOpen={onOpen} onAdd={(text, day, at) => void c.add(text, isList(list) ? INBOX_ID : list, undefined, { day, at })} />
    {phone && tray.length ? <div className="tk-tray"><div className="tk-sh"><b>시간을 안 정한 일</b><span>{tray.length}</span><span className="sp" /><span className="h">길게 눌러 시간표로</span></div>{tray.map((t) => <button key={`${keyOf(t)}:${t.line}`} onClick={() => onOpen(keyOf(t))} onTouchStart={(e) => hold(e, t as DayTodo)} onContextMenu={(e) => e.preventDefault()}><span className="el">{t.title}</span><span>{minText(t.min)}</span></button>)}</div> : null}
  </div>
}

/**
 * UN · 폴더 화면의 할 일 칸에 서는 하루 시간표 — «할 일» 화면의 것과 같은 부품이다.
 * 떠 있을 때만 자료를 읽는다. 옆 목록의 줄을 끌어 놓으면 그 시각에 서고 구글 캘린더에도 들어간다.
 */
export function FolderTime({ botId, go, say, add, openDoc, onGive }: { botId: string; go: Go; say: Say; add: TodayCtl['add']; openDoc: (botId: string, rel: string) => void; onGive: (t: TaskRow) => void }) {
  const c = useTodo(say, true, add), now = useMinute(), [sheet, setSheet] = useState(''), d = c.d, x = d ? ctxOf(c, d, now, go, say, false, openDoc) : null
  useUndoKey(c.undo, say)
  const cur = useRef({ c, x }); cur.current = { c, x }
  useEffect(() => {
    const find: typeof book.find = (b, line, title, rel) => { const l = (cur.current.c.d?.todos ?? []).filter((t) => t.botId === b && t.rel === rel && t.title === title); return l.find((t) => t.line === line) ?? l[0] }
    const unplace: typeof book.unplace = (t) => cur.current.x?.acts(t.sched ?? cur.current.c.d!.day).unplace(t)
    book.find = find; book.unplace = unplace; return () => { if (book.find === find) { book.find = null; book.unplace = null } }
  }, [])
  const st = sheet ? d?.todos.find((t) => keyOf(t) === sheet) : undefined
  if (!x) return <div className="tk-time ft"><div className="empty">{c.err && c.err !== 'old' ? c.err : ''}</div></div>
  return <div className="ftime"><TimePane x={x} one list={botId} mine={botId} onOpen={setSheet} />
    {st ? <Modal size="s" cls="td-sheet tk-one" title={st.botId === INBOX_ID ? '인박스' : st.folder} onClose={() => setSheet('')}><Detail key="sheet" x={x} t={st} sheet onKey={setSheet} close={() => setSheet('')} onGive={onGive} /></Modal> : null}
  </div>
}

// ───────── 화면 ─────────
export interface TodoPageP {
  c: TodoCtl; go: Go; say: Say; phone?: boolean
  /** 목록 이름이나 폴더 id. 폰의 `lists` 는 목록만 서는 첫 장 */
  list: string
  /** 한 장씩 보는 좁은 화면에서 시간표를 펼쳤나 */
  time: boolean
  open: (list: string, time?: boolean) => void
  /** 폰의 홈 · 좁은 창의 왼쪽 서랍 */
  onList?: () => void
  onGive: (t: TaskRow) => void
  openDoc: (botId: string, rel: string) => void
}
export function TodoPage(p: TodoPageP) {
  const { c, phone } = p, { d } = c, now = useMinute(), box = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useLayoutEffect(() => { const el = box.current; if (!el) return; const f = () => setW(el.clientWidth); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect() }, [])
  useUndoKey(c.undo, p.say)
  return <div className={`col tkpage ${phone ? 'ph' : ''}`} ref={box} data-list={p.list}>{d ? <Body p={p} d={d} now={now} one={!!phone || (w > 0 && w < 760)} /> : <><div className="hdr td-h">{p.onList ? <button className={phone ? 'rb glassb' : 'ib'} onClick={p.onList} aria-label="목록"><Icon n="list" size={phone ? 20 : 14} /></button> : null}<span className="ttl">할 일</span></div><div className="empty" style={{ flex: 1 }}><div>{c.err === 'old' ? '«할 일» 은 메인의 앱이 새 판이어야 보여요. 메인에서 왼쪽 아래 버전을 눌러 주세요.' : c.err || '할 일을 읽는 중…'}</div></div></>}</div>
}
function Body({ p, d, now, one }: { p: TodoPageP; d: TasksData; now: number; one: boolean }) {
  const { s } = useStore(); const { c, phone, say } = p, x = ctxOf(c, d, now, p.go, say, phone, p.openDoc), sp = useSplit('fb:todo-split', 36, 24, 60)
  const lists = !!phone && p.list === 'lists', list = p.list === 'lists' && !phone ? 'today' : p.list, time = one && p.time && !lists
  /** 펼친 줄(맥) · 시트로 연 것(폰, 그리고 지금 목록에 없는 것) */
  const [open, setOpenS] = useState(''), [pin, setPin] = useState<Pin | null>(null), [sheet, setSheet] = useState(''), [adding, setAdding] = useState(false)
  const setOpen: SetOpen = (k, same) => { if (!same) { const t = k ? d.todos.find((v) => keyOf(v) === k) : undefined; setPin(t ? { t } : null) } setOpenS(k) }
  const seen = (k: string) => { const t = d.todos.find((v) => keyOf(v) === k); return !!t && !c.q && !time && (inList(t, list, d.day) && !isLate(t, d.day)) }
  const show = (k: string) => { if (phone || !seen(k)) setSheet(k); else setOpen(k) }
  // 이름을 고친 바로 뒤에는 옛 열쇠로 못 찾는다 — 잠깐은 보던 것을 그대로 두고, 정말 없어졌으면 닫는다
  const hit = sheet ? d.todos.find((t) => keyOf(t) === sheet) : undefined, held = useRef<TaskRow | undefined>(undefined); if (hit || !sheet) held.current = hit; const st = hit ?? held.current
  useEffect(() => { if (!sheet || hit) return; const t = window.setTimeout(() => setSheet(''), 500); return () => window.clearTimeout(t) }, [sheet, !!hit])
  useEffect(() => { setOpen(''); setSheet('') }, [list]) // 목록을 옮기면 펼친 것은 접는다
  useEffect(() => { const el = open ? document.querySelector('.tk-row.open') : null; el?.scrollIntoView({ block: 'nearest' }) }, [open])
  const off = s.online === 'off'
  const head = phone ? <div className="hdr td-h">
    {lists ? <button className="rb glassb" onClick={p.onList} title="홈" aria-label="홈"><Icon n="list" size={20} /></button> : <button className="tk-back" onClick={() => p.open('lists')}><Icon n="back" size={18} />목록</button>}
    {lists ? <span className="ttl">할 일</span> : null}<span className="sp" />{lists ? null : <Seg label="보기" value={time ? 'time' : 'list'} options={[['list', '목록'], ['time', '시간표']] as const} onChange={(v) => p.open(list, v === 'time')} />}</div>
    : one || p.onList ? <div className="hdr td-h">{p.onList ? <button className="ib" onClick={p.onList} title="목록" aria-label="목록"><Icon n="list" size={14} /></button> : null}<span className="ttl">할 일</span><span className="sp" />{one ? <Seg label="보기" value={time ? 'time' : 'list'} options={[['list', '목록'], ['time', '시간표']] as const} onChange={(v) => p.open(list, v === 'time')} /> : null}</div> : null
  const pane = <ListPane x={x} list={list} setList={(k) => p.open(k)} open={phone ? '' : open} pin={pin} setOpen={phone ? (k) => setSheet(k) : setOpen} onGive={p.onGive} openDoc={p.openDoc} />, grid = <TimePane x={x} one={one} onOpen={show} list={list} />
  return <>
    {head}
    {off ? <div className="td-off" role="status"><b>연결이 끊겼어요</b> — 적은 것은 {phone ? '폰' : '여기'}에 두었다가 이어지면 보내요</div> : null}
    {lists ? <div className="tk-home"><Find c={c} phone />{c.q ? <ListPane x={x} list="today" setList={(k) => p.open(k)} setOpen={(k) => setSheet(k)} onGive={p.onGive} openDoc={p.openDoc} /> : <Lists x={x} list="" open={(k) => p.open(k)} />}</div>
      : one ? (time ? grid : pane)
      : <div className="tk-two" style={{ '--tkl': `${sp.w}%` } as React.CSSProperties}>{pane}<i className="td-div" {...sp.bar} />{grid}</div>}
    {phone && !time && list !== 'done' ? <button className="tk-fab" onClick={() => setAdding(true)} aria-label="할 일 적기"><Icon n="plus" size={24} /></button> : null}
    {adding ? <Modal size="s" cls="td-sheet tk-new" title="할 일 적기" onClose={() => setAdding(false)}><AddTask x={x} list={lists ? 'inbox' : list} sheet after={() => setAdding(false)} /></Modal> : null}
    {st ? <Modal size="s" cls="td-sheet tk-one" title={st.botId === INBOX_ID ? '인박스' : st.folder} onClose={() => setSheet('')}><Detail key="sheet" x={x} t={st} sheet onKey={setSheet} close={() => setSheet('')} onGive={p.onGive} /></Modal> : null}
  </>
}
