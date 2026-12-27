import { useEffect, useRef, useState } from 'react'
import { tellDone } from './TaskSess'
import { useStore } from './store'
import { ApiError, api } from './api'
import { Icon } from './FolderBot'
import { errText } from './errText'
import { FocusLeft } from './Focus'
import type { Say } from './Sheets'
import { Asks, CalLine, Due, Sec, calOn, keyOf, lineOf, minText, useUndo, fixLine, type Acts, type Ctl, type Go } from './dayParts'
import { useLogin } from './GCal'
import { useEvent } from './EventEdit'
import { TimeGrid, useGap } from './TimeGrid'
import { INBOX_ID, hm, leftCount, nowTodo, timedOf, type DayProposal, type DayTodo, type TodayData } from '../core/day'
import { isLate, type TaskRow, type TasksData } from '../core/tasks'

/**
 * «오늘» 의 자료와 부품 (DY 2026-12-21 · PL 2026-12-26 에 화면은 플래너(`Planner.tsx`)로 옮겼다)
 *
 * - 지금 할 일 · 폰의 세 시간 시간표 · 봇 제안이 여기 산다(습관은 `Habits.tsx`). 집중은 맥에서만 시작한다(당근메일 265호 원칙).
 * - 끌어다 놓기로 되는 것은 단추로도 된다. 습관의 달성률은 습관 보기(`Habits.tsx`)에만 있다.
 * 자료는 `/api/today` 한 번에 온다. 고치면 답에 고친 뒤의 «오늘» 이 온다 — 계획을 함께 보는 동안에는 모든 할 일도 같은 답에 온다(`share`).
 */

// ───────── 자료 ─────────
interface Held { qid: string; text: string; to: string; /** NT · 할 일이 아니라 이 날의 노트에 적을 것 */ day?: string; def?: AddTo }
const HELD = 'fb:today-held'
const readHeld = (): Held[] => { try { const r = JSON.parse(localStorage.getItem(HELD) ?? '[]'); return Array.isArray(r) ? r : [] } catch { return [] } }
/** 목록이 정한 넣을 곳 — «할 일» 화면은 보던 목록을 따른다. 글에 적힌 날이 있으면 글이 이긴다 */
export interface AddTo { day?: string | null; at?: number; someday?: boolean }
export interface TodayCtl extends Ctl {
  d: TodayData | null
  /** 못 읽은 까닭 — `old` 는 메인이 아직 옛 판 */
  err: '' | 'old' | string
  add: (text: string, to: string, /** NT · 이 날의 노트에 */ day?: string, def?: AddTo) => Promise<void>
  /** 끊긴 사이 적어 둔 것 — 이어지면 보낸다 */
  held: Held[]
  /** PL · 플래너의 «모든 할 일» 자료(`useTodo`)와 답 하나를 나눠 쓴다 */
  share: { current: Share | null }
  setAll: (l: DayTodo[] | undefined) => void
}
export interface Share { view: { from: string; n: number }; todos?: TaskRow[]; take: (t: TasksData) => void }

export function useToday(say: Say): TodayCtl {
  const { s } = useStore()
  const [d, setD] = useState<TodayData | null>(null); const cur = useRef(d); cur.current = d
  const [err, setErr] = useState('')
  const [held, setHeldS] = useState<Held[]>(readHeld)
  const [sel, setSel] = useState('')
  const share = useRef<Share | null>(null), [all, setAll] = useState<DayTodo[] | undefined>(undefined)
  const heldRef = useRef(held); heldRef.current = held
  const setHeld = (h: Held[]) => { heldRef.current = h; setHeldS(h); try { localStorage.setItem(HELD, JSON.stringify(h)) } catch { /* 꽉 찬 저장소 */ } }
  /** 고친 답보다 먼저 떠난 읽기가 늦게 와서 옛 것으로 덮지 않게 */
  const gen = useRef(0)
  const load = async () => {
    const g = ++gen.current
    try { const r = await api<TodayData>('/today'); if (g === gen.current) { setD(r); setErr('') } }
    catch (e) { if (g === gen.current) setErr(e instanceof ApiError && e.status === 404 ? 'old' : errText('오늘 할 일을 못 읽었어요', e)) }
  }
  // 할 일 · 파일 · 집중이 바뀌면 다시 읽는다 — 연달아 와도 0.4초에 한 번
  const wait = useRef<number | undefined>(undefined)
  useEffect(() => { if (!s.loaded || wait.current) return; wait.current = window.setTimeout(() => { wait.current = undefined; void load() }, d ? 400 : 0) }, [s.loaded, s.todayTick]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000); return () => { window.clearInterval(t); window.clearTimeout(wait.current); wait.current = undefined } }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const act: TodayCtl['act'] = async (body, quiet) => {
    try {
      const h = share.current, r = await api<{ today: TodayData; tasks?: TasksData; note: string; key?: string }>('/today', { body: { ...fixLine(h?.todos ?? cur.current?.todos, body), ...(h ? { view: h.view } : {}) } })
      tellDone(body, h?.todos ?? cur.current?.todos); gen.current++; setD(r.today); setErr(''); if (r.tasks) share.current?.take(r.tasks)
      return { note: r.note, key: r.key }
    } catch (e) {
      const x = e instanceof ApiError ? (e.data as { today?: TodayData; tasks?: TasksData } | undefined) : undefined
      if (x?.today) { gen.current++; setD(x.today) } if (x?.tasks) share.current?.take(x.tasks)
      if (!quiet) say(e instanceof ApiError ? e.message : errText('못 바꿨어요', e)); return null
    }
  }
  const send = async (h: Held): Promise<string> => {
    if (h.day) { await api('/note', { body: { act: 'add', day: h.day, text: h.text, qid: h.qid } }); return '오늘 노트에 적었어요' }
    const v = share.current?.view, r = await api<{ today: TodayData; tasks?: TasksData; note: string }>('/today', { body: { act: 'add', qid: h.qid, text: h.text, to: h.to, ...(h.def ? { ...h.def, list: true } : {}), ...(v ? { view: v } : {}) } }); gen.current++; setD(r.today); if (r.tasks) share.current?.take(r.tasks); return r.note
  }
  const add: TodayCtl['add'] = async (text, to, day, def) => {
    const h = { qid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, text, to, ...(day ? { day } : {}), ...(def ? { def } : {}) }
    try { const note = await send(h); if (note) say(note) }
    catch (e) { if (e instanceof ApiError) { say(e.message); return } setHeld([...heldRef.current, h]); say('적어 뒀어요 — 이어지면 보내요') }
  }
  const flushing = useRef(false)
  useEffect(() => {
    if (s.online !== 'on' || !held.length || flushing.current) return
    flushing.current = true
    void (async () => {
      let n = 0
      try { while (heldRef.current.length) { await send(heldRef.current[0]); setHeld(heldRef.current.slice(1)); n++ } } catch { /* 아직 안 이어졌다 — 다음에 */ }
      flushing.current = false
      if (n) say(`적어 둔 ${n}개를 보냈어요`)
    })()
  }, [s.online, held.length, s.todayTick]) // eslint-disable-line react-hooks/exhaustive-deps
  const { id, did, undo, during, clash, setClash } = useUndo(all ?? d?.todos, say)
  // CS · 화면을 열거나 창으로 돌아오면 구글을 새로 읽는다(구글에서 옮긴 것을 바로 따라가게) — 1분에 한 번까지
  const looked = useRef(0); const on = !!d && calOn(d)
  useEffect(() => {
    if (!on) return
    const look = () => { if (document.visibilityState !== 'visible' || Date.now() - looked.current < 60_000) return; looked.current = Date.now(); void api('/today', { body: { act: 'cal-refresh', ...(share.current ? { view: share.current.view } : {}) } }).catch(() => { /* 다음에 다시 읽는다 */ }) }
    look(); document.addEventListener('visibilitychange', look); window.addEventListener('focus', look)
    return () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('focus', look) }
  }, [on])
  return { d, err, act, add, held, share, setAll, sel, setSel, id, did, undo, during, clash, setClash }
}

// ───────── 작은 부품 ─────────
/** 레일 맨 위 줄 — 남은 일 수. 집중 중이면 주황 시계 */
export function TodayRail({ on, open, left, wait = 0 }: { on: boolean; open: () => void; left: number; /** PO · 내 답을 기다리는 세션 수 — 볼트 전체 */ wait?: number }) {
  const { s } = useStore()   // FM · 인박스의 일에 집중하는 중이면 폴더 줄이 없으니 여기에 남은 시간을 적는다
  return <button className={`nav td-nav ${on ? 'on' : ''}`} onClick={open} aria-current={on ? 'page' : undefined}><Icon n="plan" size={14} /><span>플래너</span>
    {wait ? <span className="wt" data-wait={wait}>내 답 {wait}</span> : null}{s.focus?.phase === 'focus' && s.focus.botId === INBOX_ID ? <FocusLeft /> : left ? <span className="bd">{left}</span> : null}</button>
}

// ───────── 지금 할 일 ─────────
export function NowCard({ a, phone, go, onPlan, onOpen }: { a: Acts; phone?: boolean; go: Go; onPlan: () => void; onOpen: (key: string, el: HTMLElement) => void }) {
  const { s } = useStore(); const [skip, setSkip] = useState(0)
  if (s.focus) return null   // FM · 맨 위 줄이 말한다 — 같은 말을 두 번 하지 않는다
  const mine = a.d.todos.filter((x) => !isLate(x, a.d.day)), t = nowTodo(mine, a.now, skip)
  if (!t) return <div className="td-now" data-now="empty">
    {mine.length ? <div className="t">오늘 할 일을 다 했어요</div> : <><div className="t">오늘 할 일을 아직 안 골랐어요</div><div className="m">모든 할 일에서 오늘 할 것만 골라 옮겨 두면 여기에는 그것만 보여요.</div></>}
    {a.d.near.length ? <div className="nr"><div className="lab">마감이 가까운 일</div>
      {a.d.near.map((x) => <div key={`${x.botId}:${x.line}`} className="td-near"><span className="el">{x.title}</span><span className="f el">{x.folder}</span><Due due={x.due} /><button className="btn sm" onClick={() => void a.c.act({ act: 'plan', ...lineOf(x), day: a.d.day, at: null })}>오늘로</button></div>)}</div> : null}
    <div className="a"><button className={`btn ${mine.length ? '' : 'primary'}`} onClick={onPlan}>계획에서 고르기</button></div>
  </div>
  return <div className="td-now" data-now="idle">
    <div className="lab">지금 할 일</div>
    <button className="t" onClick={(e) => { a.c.setSel(keyOf(t)); onOpen(keyOf(t), e.currentTarget) }}>{t.title}</button>
    <div className="m">{t.folder} · {minText(t.min)}{t.at !== undefined ? ` · ${hm(t.at)}` : ''} <Due due={t.due} /></div>
    {t.first ? <div className="m">첫 행동 — {t.first}</div> : null}
    <div className="a">
      {phone ? null : <button className="btn primary" onClick={() => a.start(t)}><Icon n="play" size={12} />{s.focusCfg.len}분 집중</button>}
      {leftCount(mine) > 1 ? <button className="btn" onClick={() => setSkip((n) => n + 1)}>다른 일 보기</button> : null}
    </div>
    {phone ? <div className="lab">집중은 맥에서 시작해요. 시작하면 맨 위에 남은 시간이 떠요</div> : null}
  </div>
}

// ───────── 시간표 ─────────
/** 폰의 «오늘» — 지금부터 세 시간. 하루 전체는 «할 일» 의 시간표가 보여 준다 */
export function Near({ a, say, onWhole, onOpen }: { a: Acts; say: Say; onWhole: () => void; onOpen: (key: string) => void }) {
  const { d } = a, gap = useGap(true), login = useLogin(d.cal, say); const from = Math.min(Math.floor(a.now / 60) * 60, 24 * 60 - 180), later = [...timedOf(d.todos).map((t) => t.at!), ...d.cal.events.filter((e) => !e.allDay).map((e) => e.from)].filter((m) => m >= from + 180).length
  const days = d.cal.events.filter((e) => e.allDay), ev = useEvent(true)
  return <>
    <Sec title="시간표"><button className="btn ghost" onClick={onWhole}>하루 전체{later ? ` · 뒤에 ${later}개` : ''}</button></Sec>
    <CalLine a={a} say={say} login={login} />
    <Asks a={a} login={login} />{login.ui}
    {days.length ? <div className="td-days">{days.map((e) => <button key={e.id} className="el" onClick={(x) => ev.show(a, { k: 'ev', e, day: d.day }, x.currentTarget)} title={e.title}>{e.title}</button>)}</div> : null}
    {ev.ui}
    <TimeGrid days={[a]} gap={gap} phone near={{ from, to: from + 180 }} menu={false} ev={ev} onOpen={onOpen} />
  </>
}

// ───────── 제안 ─────────
export function Proposals({ a }: { a: Acts }) {
  const l = a.d.proposals; const [all, setAll] = useState(false); const [busy, setBusy] = useState('')
  if (!l.length) return null
  const act = async (p: DayProposal, k: 'accept' | 'drop') => { setBusy(keyOf(p)); await a.c.act({ act: k, botId: p.botId, line: p.line, title: p.title }); setBusy('') }
  return <>
    <Sec title="제안" n={l.length} />
    {(all ? l : l.slice(0, 3)).map((p) => <div key={`${p.botId}:${p.line}`} className="td-it pr"><span className="b" title={p.desc}><span className="n el">{p.title}</span><span className="f el">{p.folder}</span></span>
      <button className="btn sm" disabled={busy === keyOf(p)} onClick={() => void act(p, 'accept')} title="오늘 할 일로 넣기">넣기</button><button className="btn ghost sm" disabled={busy === keyOf(p)} onClick={() => void act(p, 'drop')}>빼기</button></div>)}
    {l.length > 3 ? <button className="td-more" onClick={() => setAll(!all)}>{all ? '접기' : `더 보기 ${l.length - 3}`}</button> : null}
  </>
}
