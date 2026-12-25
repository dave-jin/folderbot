import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { ApiError, api } from './api'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Modal } from './Modal'
import { errText } from './errText'
import { focusAct, reopenPick, startFocus, useNow } from './Focus'
import { NotePane, NoteState, dayTitle, type NoteCtl } from './Note'
import type { Say } from './Sheets'
import { DEFAULT_MIN, INBOX_ID, busyOf, clashOf, freeSlots, nearFree, gridWindow, hm, layoutCols, leftCount, looseOf, nextDay, nowTodo, snap, timedOf, toMin, type CalEvent, type DayProposal, type DayTodo, type Span, type TodayData } from '../core/day'
import { dueChipOf, dueText } from '../core/due'
import type { CalMark } from '../core/calSync'
import { FOCUS_MS, REST_MS, clock, leftMs } from '../core/focus'
import { tickAmount, type HabitView } from '../core/habit'
import { findFolders, type BoardItem } from '../core/home'
import type { Bot } from '../core/types'

/**
 * «오늘» 화면 (DY · 2026-12-21 Dave «나머지도 만들어»)
 * 승인 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html` — 하루 모양은 시간표, 자리는 왼쪽 목록 맨 위.
 *
 * - 맥: 가운데 두 칸(시간표 | 지금 할 일 · 시간을 안 정한 일 · 습관 · 제안) + 오른쪽 칸 «고른 일».
 * - 폰: 한 줄로 지금 할 일 → 시간표(지금부터 세 시간) → 나머지. 25분 시작은 없다(당근메일 265호 원칙 — 맥에서 시작한다).
 * - 끌어다 놓기로 되는 것은 단추로도 된다([시간 잡기]). 달성률 · 연속 일수는 보이지 않는다.
 * - CS(12/25) · 시간 칸마다 구글 캘린더에 들어갔는지 보인다. 겹쳐도 막지 않고 알려 준다. 방금 한 일은 [되돌리기] 와 ⌘Z 로 무른다.
 * 자료는 `/api/today` 한 번에 온다. 고치면 답에 고친 뒤의 «오늘» 이 온다 — 화면은 받은 것을 그대로 그린다.
 */

type Go = (botId: string, sid?: string) => void
const goOf = (go: Go, id: string) => go(id === INBOX_ID ? 'orch' : id)
const keyOf = (t: { botId: string; title: string }) => `${t.botId}|${t.title}`   // 줄 번호는 밀린다 — 고른 것은 폴더와 제목으로 기억한다

// ───────── 자료 ─────────
interface Held { qid: string; text: string; to: string; /** NT · 할 일이 아니라 이 날의 노트에 적을 것 */ day?: string }
const HELD = 'fb:today-held'
const readHeld = (): Held[] => { try { const r = JSON.parse(localStorage.getItem(HELD) ?? '[]'); return Array.isArray(r) ? r : [] } catch { return [] } }
export interface TodayCtl {
  d: TodayData | null
  /** 못 읽은 까닭 — `old` 는 메인이 아직 옛 판 */
  err: '' | 'old' | string
  act: (body: Record<string, unknown>) => Promise<{ note: string } | null>
  add: (text: string, to: string, /** NT · 이 날의 노트에 */ day?: string) => Promise<void>
  /** 끊긴 사이 적어 둔 것 — 이어지면 보낸다 */
  held: Held[]
  sel: string
  setSel: (k: string) => void
  /** CS · 방금 한 일을 알리고 되돌릴 길을 둔다. `cal` 을 주면 그 칸이 캘린더에 들어간 뒤 한 번 더 알린다 */
  did: (msg: string, back: () => Promise<unknown>, cal?: { key: string; at: number }) => void
  /** 마지막에 한 일 되돌리기(⌘Z) — 되돌릴 것이 없으면 거짓 */
  undo: () => boolean
  /** 겹치는 자리에 놓은 칸 — 가까운 빈 시각을 권한다 */
  clash: { key: string; at: number } | null
  setClash: (c: { key: string; at: number } | null) => void
}
/** 구글 캘린더를 이어 쓰는 중인가 */
const calOn = (d: TodayData): boolean => d.cal.state !== 'off' && d.cal.state !== 'none'

export function useToday(say: Say): TodayCtl {
  const { s } = useStore()
  const [d, setD] = useState<TodayData | null>(null)
  const [err, setErr] = useState('')
  const [held, setHeldS] = useState<Held[]>(readHeld)
  const [sel, setSel] = useState('')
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

  const act: TodayCtl['act'] = async (body) => {
    try {
      const r = await api<{ today: TodayData; note: string }>('/today', { body })
      gen.current++; setD(r.today); setErr('')
      return { note: r.note }
    } catch (e) {
      const t = e instanceof ApiError ? (e.data as { today?: TodayData } | undefined)?.today : undefined
      if (t) { gen.current++; setD(t) }
      say(e instanceof ApiError ? e.message : errText('못 바꿨어요', e)); return null
    }
  }
  const send = async (h: Held): Promise<string> => {
    if (h.day) { await api('/note', { body: { act: 'add', day: h.day, text: h.text, qid: h.qid } }); return '오늘 노트에 적었어요' }
    const r = await api<{ today: TodayData; note: string }>('/today', { body: { act: 'add', ...h } }); gen.current++; setD(r.today); return r.note
  }
  const add: TodayCtl['add'] = async (text, to, day) => {
    const h = { qid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, text, to, ...(day ? { day } : {}) }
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
  // CS · 되돌리기 — 알림의 단추와 ⌘Z 가 같은 것을 부른다. 한 번 되돌리면 비운다
  const back = useRef<(() => Promise<unknown>) | null>(null); const going = useRef<{ key: string; at: number } | null>(null); const [clash, setClash] = useState<{ key: string; at: number } | null>(null)
  const undo = () => { const f = back.current; back.current = null; going.current = null; if (!f) return false; setClash(null); void f(); return true }
  const tell = (msg: string) => say(msg, { label: '되돌리기', run: () => { undo() } })
  const did: TodayCtl['did'] = (msg, f, cal) => { back.current = f; going.current = cal ?? null; if (msg) tell(msg) }
  useEffect(() => {
    const g = going.current; if (!g || !d) return
    const t = d.todos.find((x) => keyOf(x) === g.key); if (!t || t.at !== g.at) { going.current = null; return }
    if (t.cal === 'ok') { going.current = null; tell(`${hm(g.at)} · 캘린더에 들어갔어요`) } else if (t.cal === 'late' || t.cal === 'auth') { going.current = null; tell(`${hm(g.at)} 에 뒀어요 · 캘린더에는 아직 못 넣었어요`) }
  }, [d]) // eslint-disable-line react-hooks/exhaustive-deps
  // CS · 화면을 열거나 창으로 돌아오면 구글을 새로 읽는다(구글에서 옮긴 것을 바로 따라가게) — 1분에 한 번까지
  const looked = useRef(0); const on = !!d && calOn(d)
  useEffect(() => {
    if (!on) return
    const look = () => { if (document.visibilityState !== 'visible' || Date.now() - looked.current < 60_000) return; looked.current = Date.now(); void api('/today', { body: { act: 'cal-refresh' } }).catch(() => { /* 다음에 다시 읽는다 */ }) }
    look(); document.addEventListener('visibilitychange', look); window.addEventListener('focus', look)
    return () => { document.removeEventListener('visibilitychange', look); window.removeEventListener('focus', look) }
  }, [on])
  return { d, err, act, add, held, sel, setSel, did, undo, clash, setClash }
}

// ───────── 작은 부품 ─────────
const minOfDay = (t: number) => { const x = new Date(t); return x.getHours() * 60 + x.getMinutes() }
const minText = (n: number) => (n < 60 ? `${n}분` : `${Math.floor(n / 60)}시간${n % 60 ? ` ${n % 60}분` : ''}`)
function Due({ due }: { due?: string }) { const c = due ? dueChipOf(due) : null; return c ? <span className={`duec sm ${c.tone}`} title={`${dueText(due!)} 마감`}>{c.tone === 'today' ? '오늘 마감' : c.text}</span> : null }
function Sec({ title, n, children }: { title: string; n?: number; children?: ReactNode }) { return <div className="td-sec"><b>{title}</b>{n ? <span className="n">{n}</span> : null}<span className="sp" />{children}</div> }

/** 레일 맨 위 줄 — 남은 일 수. 집중 중이면 주황 시계 */
export function TodayRail({ on, open, left }: { on: boolean; open: () => void; left: number }) {
  const { s } = useStore(); const f = s.focus ?? null; const now = useNow(f?.phase === 'focus')
  return <button className={`nav td-nav ${on ? 'on' : ''}`} onClick={open} aria-current={on ? 'page' : undefined}><Icon n="sun" size={14} /><span>오늘</span>
    {f?.phase === 'focus' ? <span className="bd fc">{clock(leftMs(f, now))}</span> : left ? <span className="bd">{left}</span> : null}</button>
}

/** 폴더 고르기 — 이름을 쳐서 거른다. 맨 위는 Inbox */
function FolderPop({ at, onClose, onPick, inbox }: { at: Anchor; onClose: () => void; onPick: (id: string, name: string) => void; inbox?: boolean }) {
  const { s } = useStore(); const [q, setQ] = useState('')
  const hits = useMemo<Bot[]>(() => (q.trim() ? findFolders(s.bots, q) : s.bots.filter((b) => !b.orchestrator)).slice(0, 8), [s.bots, q])
  return <Float at={at} onClose={onClose} className="menu td-fold" width={240}>
    <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="폴더 찾기" aria-label="폴더 찾기" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits[0]) onPick(hits[0].id, hits[0].displayName || hits[0].name) }} />
    {inbox && !q.trim() ? <button onClick={() => onPick(INBOX_ID, 'Inbox')}><Icon n="inbox" size={13} />Inbox</button> : null}
    {hits.map((b) => <button key={b.id} onClick={() => onPick(b.id, b.displayName || b.name)}><Icon n="folder" size={13} /><span className="el">{b.orchestrator ? '오케스트레이터' : b.displayName || b.name}</span></button>)}
    {!hits.length ? <div className="h">맞는 폴더가 없어요</div> : null}
  </Float>
}

interface Acts {
  c: TodayCtl
  d: TodayData
  now: number
  place: (t: DayTodo, at: number) => Promise<boolean>
  len: (t: DayTodo, min: number) => void
  unplace: (t: DayTodo) => void
  tomorrow: (t: DayTodo) => void
  done: (t: DayTodo) => void
  start: (t: DayTodo) => void
}
function useActs(c: TodayCtl, d: TodayData, now: number, go: Go, say: Say): Acts {
  const line = (t: DayTodo) => ({ botId: t.botId, line: t.line, title: t.title })
  /** 하기 앞의 할 날과 시각으로 */
  const restore = (t: DayTodo) => () => c.act({ act: 'plan', ...line(t), day: t.sched ?? null, at: t.at ?? t.wasAt ?? null })
  const cal = calOn(d) && !d.cal.by
  return {
    c, d, now,
    /** 시각 정하기 — 겹쳐도 넣는다. 겹치면 시간표 위에서 무엇과 겹치는지와 가까운 빈 시각을 알려 준다 */
    place: async (t, at) => {
      const hit = clashOf(d.todos, d.cal.events, { ...t, at })
      const r = await c.act({ act: 'plan', ...line(t), day: d.day, at }); if (!r) return false
      const key = { key: keyOf(t), at }; c.setClash(hit ? key : null)
      c.did(cal ? `${hm(at)} · 캘린더에 넣는 중` : `${hm(at)} 에 넣었어요`, restore(t), cal ? key : undefined)
      return true
    },
    len: (t, min) => void c.act({ act: 'len', ...line(t), min }).then((r) => { if (r) c.did('', () => c.act({ act: 'len', ...line(t), min: Math.max(15, t.min) })) }),
    unplace: (t) => void c.act({ act: 'plan', ...line(t), day: d.day, at: null }).then((r) => { if (r) c.did(!cal ? '시간을 뺐어요' : t.calKeep ? '시간을 뺐어요 · 구글 일정은 남아요' : '시간을 뺐어요 · 캘린더에서도 빼요', restore(t)) }),
    tomorrow: (t) => void (async () => {
      const r = await c.act({ act: 'plan', ...line(t), day: nextDay(d.day), at: t.at ?? null }); if (!r) return
      if (c.sel === keyOf(t)) c.setSel('')
      c.did(t.at !== undefined ? `내일 ${hm(t.at)} 로 옮겼어요` : '내일로 옮겼어요', restore(t))
    })(),
    done: (t) => void c.act({ act: 'done', ...line(t), on: !t.done }),
    start: (t) => void startFocus({ id: t.botId }, t, (id) => goOf(go, id), say)
  }
}

/** 시간 잡기 — 오늘 빈 시간 셋과 직접 적기 */
function Slots({ a, t, after }: { a: Acts; t: DayTodo; after?: () => void }) {
  const free = freeSlots(busyOf(a.d.todos, a.d.cal.events, t), t.min, a.now)
  const [v, setV] = useState('')
  const put = async (m: number) => { if (await a.place(t, m)) after?.() }
  return <div className="td-slots">
    <div className="lab">{free.length ? `오늘 비어 있는 ${minText(t.min)}` : `오늘은 ${minText(t.min)} 비는 시간이 없어요`}</div>
    {free.length ? <div className="sl">{free.map((m) => <button key={m} className="btn" data-at={m} onClick={() => void put(m)}>{hm(m)}</button>)}</div> : null}
    <form className="own" onSubmit={(e) => { e.preventDefault(); const m = toMin(v); if (m !== undefined) void put(m) }}>
      <input type="time" value={v} onChange={(e) => setV(e.target.value)} aria-label="시각 직접 적기" /><button className="btn" disabled={toMin(v) === undefined}>이 시각에</button>
      {t.at !== undefined ? <button type="button" className="btn ghost" onClick={() => { a.unplace(t); after?.() }}>시각 빼기</button> : null}
    </form>
    {calOn(a.d) ? <div className="lab">고르면 구글 캘린더에도 시간 칸이 생겨요</div> : null}
  </div>
}

// ───────── 지금 할 일 ─────────
function NowCard({ a, phone, go }: { a: Acts; phone?: boolean; go: Go }) {
  const { s } = useStore(); const f = s.focus ?? null
  const now = useNow(!!f && f.phase !== 'pick'); const [skip, setSkip] = useState(0)
  if (f) {
    const total = f.phase === 'rest' ? REST_MS : FOCUS_MS; const left = Math.min(total, leftMs(f, now))
    return <div className={`td-now k-${f.phase}`} data-now={f.phase}>
      <div className="lab">{f.phase === 'focus' ? '집중 중' : f.phase === 'rest' ? '쉬는 중' : `${f.spentMin}분 집중했어요`}</div>
      {f.phase !== 'pick' ? <div className="clk">{clock(left)}</div> : null}
      <div className="t">{f.phase === 'rest' && !f.again ? '물 한 잔 마시고 오세요' : f.title}</div>
      <div className="a">
        {f.phase === 'pick' ? <button className="btn primary" onClick={reopenPick}>어떻게 할지 고르기</button> : <button className="btn" onClick={() => void focusAct({ act: f.phase === 'focus' ? 'stop' : 'skiprest' })}>{f.phase === 'focus' ? '멈추기' : '그만 쉬기'}</button>}
        {f.phase === 'focus' ? <button className="btn ghost" onClick={() => goOf(go, f.botId)}>폴더로 가기</button> : null}
      </div>
    </div>
  }
  const t = nowTodo(a.d.todos, a.now, skip)
  if (!t) return <div className="td-now" data-now="empty">
    <div className="lab">지금 할 일</div><div className="t">{a.d.todos.length ? '오늘 할 일을 다 했어요' : '오늘 할 일이 아직 없어요'}</div>
    {a.d.near.length ? <><div className="m">마감이 가까운 일이에요. 오늘 할 것을 골라 주세요.</div>
      {a.d.near.map((x) => <div key={`${x.botId}:${x.line}`} className="td-near"><span className="el">{x.title}</span><span className="f el">{x.folder}</span><Due due={x.due} /><button className="btn sm" onClick={() => void a.c.act({ act: 'plan', botId: x.botId, line: x.line, title: x.title, day: a.d.day, at: null })}>오늘로</button></div>)}</>
      : <div className="m">{phone ? '아래 칸에 적으면 여기에 떠요.' : '아래에 적거나 «모든 할 일»에서 골라 주세요.'}</div>}
  </div>
  return <div className="td-now" data-now="idle">
    <div className="lab">지금 할 일</div>
    <button className="t" onClick={() => a.c.setSel(keyOf(t))}>{t.title}</button>
    <div className="m">{t.folder} · {minText(t.min)}{t.at !== undefined ? ` · ${hm(t.at)}` : ''} <Due due={t.due} /></div>
    {t.first ? <div className="m">첫 행동 — {t.first}</div> : null}
    <div className="a">
      {phone ? null : <button className="btn primary" onClick={() => a.start(t)}><Icon n="play" size={12} />25분 시작</button>}
      {leftCount(a.d.todos) > 1 ? <button className="btn" onClick={() => setSkip((n) => n + 1)}>다른 일 보기</button> : null}
    </div>
    {phone ? <div className="lab">맥에서 시작하면 여기에 남은 시간이 떠요</div> : null}
  </div>
}

// ───────── 시간 칸 (CS) ─────────
const CAL_TEXT: Record<CalMark, string> = { busy: '넣는 중', ok: '들어감', late: '아직 안 들어감', auth: '연결 안 됨', apart: '구글과 다름' }
function Cs({ cal }: { cal: CalMark }) { return <span className={`cs ${cal}`}>{cal === 'ok' ? <Icon n="check" size={12} /> : null}{CAL_TEXT[cal]}</span> }

/** 칸 하나로 할 수 있는 것 — 맥은 칸 옆 메뉴, 폰은 아래 시트. 끌기로 되는 것은 여기서도 다 된다 */
function SlotCtl({ a, t, after }: { a: Acts; t: DayTodo; after?: () => void }) {
  const [v, setV] = useState(t.min); const tm = useRef<number | undefined>(undefined); const send = useRef<(() => void) | null>(null)
  useEffect(() => { if (!send.current) setV(t.min) }, [t.min])
  useEffect(() => () => { window.clearTimeout(tm.current); send.current?.() }, [])
  // 연달아 눌러도 마지막 값 하나만 보낸다
  const step = (up: boolean) => { const n = Math.min(600, Math.max(15, up ? Math.floor(v / 15) * 15 + 15 : Math.ceil(v / 15) * 15 - 15)); if (n === v) return; setV(n); send.current = () => { send.current = null; a.len(t, n) }; window.clearTimeout(tm.current); tm.current = window.setTimeout(() => send.current?.(), 350) }
  return <div className="td-slot">
    {t.cal ? <div className="rw"><span>구글 캘린더</span><span className="sp" /><Cs cal={t.cal} />{t.cal === 'late' || t.cal === 'auth' ? <button className="btn sm" onClick={() => void a.c.act({ act: 'cal-retry' })}>{t.cal === 'late' ? '다시 넣기' : '다시 잇기'}</button> : null}</div> : null}
    {t.cal === 'apart' ? <div className="why">참석자나 반복이 있는 일정이라 구글 쪽은 그대로 뒀어요. 구글의 시각은 시간표에 따로 보여요.</div> : null}
    <div className="rw"><span>걸리는 시간</span><span className="sp" /><span className="stp"><button disabled={v <= 15} onClick={() => step(false)} aria-label="15분 짧게">−</button><b>{minText(v)}</b><button disabled={v >= 600} onClick={() => step(true)} aria-label="15분 길게">+</button></span></div>
    <div className="two"><button className="btn" onClick={() => { a.tomorrow(t); after?.() }}>내일로</button>{t.calUrl ? <a className="btn" href={t.calUrl} target="_blank" rel="noreferrer">캘린더에서 열기</a> : null}</div>
    <button className="btn danger" onClick={() => { a.unplace(t); after?.() }}>시간 빼기{!t.cal ? '' : t.calKeep ? ' · 구글 일정은 남아요' : ' · 캘린더에서도 빼요'}</button>
  </div>
}

/** 시간표 위의 알림 — 고를 것이 있을 때만 선다. 급한 것(묻기 · 끊김 · 못 넣음)이 위 */
function Asks({ a }: { a: Acts }) {
  const { c, d } = a; const { cal } = d
  const box = (k: string, text: string, sub: string, btns: ReactNode, tone = '') => <div key={k} className={`td-ask ${tone}`} data-k={k.split(':')[0]} role="status"><span className="b"><b>{text}</b>{sub ? <span>{sub}</span> : null}</span>{btns}</div>
  const out: ReactNode[] = []
  if (cal.held) out.push(box('held', `할 일에서 사라진 ${cal.held}개를 캘린더에서도 뺄까요?`, '한꺼번에 많이 사라져서 먼저 여쭤봐요', <><button className="btn sm" onClick={() => void c.act({ act: 'cal-held', remove: true })}>빼기</button><button className="btn ghost sm" onClick={() => void c.act({ act: 'cal-held', remove: false })}>남기기</button></>, 'warn'))
  if (cal.out) out.push(box('auth', '구글 로그인이 풀려서 잠깐 멈췄어요', `시각은 여기 그대로 있어요. 메인 터미널에서 gog auth add ${cal.account ?? ''} 로 로그인한 뒤 눌러 주세요`, <button className="btn sm" onClick={() => void c.act({ act: 'cal-retry' })}>다시 잇기</button>, 'warn'))
  else if (cal.late) out.push(box('late', `구글 캘린더에 ${cal.late}개가 아직 안 들어갔어요`, '이어지면 저절로 다시 해요', <button className="btn sm" onClick={() => void c.act({ act: 'cal-retry' })}>다시 넣기</button>, 'warn'))
  const x = c.clash ? d.todos.find((t) => keyOf(t) === c.clash!.key && t.at === c.clash!.at && !t.done) : undefined, name = x ? clashOf(d.todos, d.cal.events, { ...x, at: x.at! }) : ''
  if (x && name) { const f = nearFree(busyOf(d.todos, d.cal.events, x), x.at!, x.min, x.at! >= a.now ? a.now : 0); out.push(box('clash', `«${name}» 과 겹쳐요`, `${x.title} · ${hm(x.at!)}–${hm(x.at! + x.min)}`, <>{f !== null ? <button className="btn sm" onClick={() => void a.place(x, f)}>{hm(f)} 로</button> : null}<button className="btn ghost sm" onClick={() => c.setClash(null)}>그대로</button></>)) }
  for (const n of (cal.news ?? []).slice(-2).reverse()) {
    const day = (s: { day: string }) => (s.day === d.day ? '' : `${dueText(s.day)} `); const moved = n.now && (n.now.at !== n.was.at || n.now.day !== n.was.day)
    out.push(box(`news:${n.id}`, !n.now ? '구글에서 지운 시간을 여기서도 뺐어요' : moved ? `구글에서 ${day(n.now)}${hm(n.now.at)} 로 옮긴 일을 맞췄어요` : `구글에서 ${minText(n.now.min)}으로 바꾼 일을 맞췄어요`, `${n.title} · 전에는 ${day(n.was)}${hm(n.was.at)}${n.now && !moved ? ` · ${minText(n.was.min)}` : ''}${n.now ? '' : ' · 할 일은 남아 있어요'}`,
      <><button className="btn sm" onClick={() => void c.act({ act: 'cal-undo', id: n.id })}>되돌리기</button><button className="btn ghost sm" onClick={() => void c.act({ act: 'cal-seen', id: n.id })}>확인</button></>))
  }
  return out.length ? <div className="td-asks">{out}</div> : null
}

// ───────── 시간표 ─────────
type Cell = Span & ({ k: 't'; t: DayTodo } | { k: 'e'; e: CalEvent })
/** 끌고 있는 할 일 — 브라우저는 끄는 동안 dataTransfer 를 못 읽게 해서 여기 적어 둔다 */
let dragging: { t: DayTodo; off: number } | null = null

function Grid({ a, phone, win, ppm, side }: { a: Acts; phone?: boolean; win: Span; ppm: number; side: boolean }) {
  const { d, c } = a; const minPx = phone ? 44 : 20
  const ref = useRef<HTMLDivElement>(null); const [ghost, setGhost] = useState<{ at: number; min: number; over: boolean } | null>(null)
  const [pop, setPop] = useState<{ at: Anchor; items: Cell[] } | null>(null)
  const [menu, setMenu] = useState<{ at: Anchor; key: string } | null>(null); const mt = menu ? d.todos.find((t) => keyOf(t) === menu.key && t.at !== undefined && !t.done) : undefined
  const cells = useMemo<Cell[]>(() => [...timedOf(d.todos).map((t) => ({ k: 't' as const, t, from: t.at!, to: t.at! + t.min })), ...d.cal.events.filter((e) => !e.allDay).map((e) => ({ k: 'e' as const, e, from: e.from, to: e.to }))].filter((x) => x.to > win.from && x.from < win.to).map((x) => ({ ...x, from: Math.max(x.from, win.from) })), [d, win.from, win.to])
  const { placed, more } = layoutCols(cells, minPx / ppm, phone ? 2 : 3)
  const y = (m: number) => (m - win.from) * ppm
  const pos = (from: number, to: number, col: number, cols: number) => ({ top: y(from) + 1, height: Math.max(minPx, (to - from) * ppm) - 2, left: `calc(6px + (100% - 8px) * ${col / cols})`, width: `calc((100% - 8px) / ${cols} - 3px)` })
  const atOf = (e: React.DragEvent) => Math.max(win.from, Math.min(win.to - SNAPMIN, snap((e.clientY - ref.current!.getBoundingClientRect().top - (dragging?.off ?? 0)) / ppm + win.from)))
  const hours: number[] = []; for (let h = Math.ceil(win.from / 60) * 60; h <= win.to; h += 60) hours.push(h)
  // 오른쪽 칸이 있으면 칸 옆에 메뉴를, 없으면(폰 · 좁은 창) «고른 일» 시트를 연다
  const open = (x: Cell, el?: HTMLElement) => { c.setSel(x.k === 't' ? keyOf(x.t) : `e:${x.e.id}`); if (el && side && x.k === 't' && !x.t.done) { const b = el.getBoundingClientRect(); setMenu({ at: { x: Math.min(b.right + 8, window.innerWidth - 292), y: b.top }, key: keyOf(x.t) }) } }
  const nameOf = (x: Cell) => (x.k === 't' ? x.t.title : x.e.title)
  return <div ref={ref} className={`td-grid ${ghost ? 'drop' : ''}`} style={{ height: (win.to - win.from) * ppm }} aria-label="시간표"
    onDragOver={(e) => { if (!dragging) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const at = atOf(e); if (ghost?.at !== at) setGhost({ at, min: dragging.t.min, over: !!clashOf(d.todos, d.cal.events, { ...dragging.t, at }) }) }}
    onDragLeave={(e) => { if (!ref.current?.contains(e.relatedTarget as Node)) setGhost(null) }}
    onDrop={(e) => { if (!dragging) return; e.preventDefault(); const t = dragging.t, at = atOf(e); dragging = null; setGhost(null); if (at !== t.at) void a.place(t, at) }}>
    {hours.map((h) => <div key={h} className="hr" style={{ top: y(h) }}><span>{hm(h)}</span></div>)}
    {placed.map((p) => { const x = p.item; const ev = x.k === 'e'; const key = ev ? `e:${x.e.id}` : keyOf(x.t); const h = (p.to - p.from) * ppm
      return <button key={key} data-kind={x.k} data-cal={x.k === 't' ? x.t.cal : undefined} className={`blk ${ev ? 'ev' : ''} ${c.sel === key ? 'on' : ''} ${!ev && x.t.done ? 'fin' : ''} ${h >= 40 ? 'tall' : ''}`} style={pos(p.from, p.to, p.col, p.cols)} title={`${nameOf(x)} · ${hm(x.k === 't' ? x.t.at! : x.e.from)}–${hm(x.to)}${x.k === 't' && x.t.cal ? ` · 캘린더 ${CAL_TEXT[x.t.cal]}` : ''}`}
        draggable={!ev && !phone && !x.t.done} onDragStart={(e) => { if (x.k !== 't') return; dragging = { t: x.t, off: e.clientY - e.currentTarget.getBoundingClientRect().top }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', x.t.title) }} onDragEnd={() => { dragging = null; setGhost(null) }}
        onClick={(e) => open(x, e.currentTarget)}><span className="el">{nameOf(x)}</span>{p.cols < 3 ? <span className="s el">{ev ? '구글' : x.t.folder}</span> : null}{!ev && x.t.cal ? p.cols > 1 || x.t.cal === 'ok' ? <span className={`cs i ${x.t.cal}`} aria-label={`캘린더 ${CAL_TEXT[x.t.cal]}`}>{x.t.cal === 'ok' ? <Icon n="check" size={12} /> : null}</span> : <Cs cal={x.t.cal} /> : null}</button> })}
    {more.map((m) => <button key={`m${m.from}`} className="blk ev more" style={pos(m.from, m.to, m.cols - 1, m.cols)} onClick={(e) => setPop({ at: anchorOf(e.currentTarget), items: m.items })} aria-label={`겹친 일 ${m.items.length}개 더 보기`}>+{m.items.length}</button>)}
    {ghost ? <div className={`gh ${ghost.over ? 'over' : ''}`} style={{ top: y(ghost.at), height: Math.max(minPx, ghost.min * ppm) }}>{hm(ghost.at)}{ghost.over ? ' · 겹쳐요' : ''}</div> : null}
    {a.now >= win.from && a.now <= win.to ? <div className="nl" style={{ top: y(a.now) }} aria-label={`지금 ${hm(a.now)}`} /> : null}
    {menu && mt ? <Float at={menu.at} onClose={() => setMenu(null)} className="menu td-pop" width={284}><div className="td-mh"><b className="el">{mt.title}</b><span className="el">{hm(mt.at!)}–{hm(mt.at! + mt.min)} · {mt.folder}</span></div><SlotCtl key={menu.key} a={a} t={mt} after={() => setMenu(null)} /></Float> : null}
    {pop ? <Float at={pop.at} onClose={() => setPop(null)} width={240}>{pop.items.map((x, i) => <button key={i} onClick={() => { setPop(null); open(x) }}><span className="el">{nameOf(x)}</span><span className="k">{hm(x.from)}</span></button>)}</Float> : null}
  </div>
}
const SNAPMIN = 15

function Timetable({ a, phone, say, side }: { a: Acts; phone?: boolean; say: Say; side: boolean }) {
  const { d } = a; const [all, setAll] = useState(false)
  const spans = [...timedOf(d.todos).map((t) => ({ from: t.at!, to: t.at! + t.min })), ...d.cal.events.filter((e) => !e.allDay)]
  const full = gridWindow(spans)
  const from = Math.min(Math.floor(a.now / 60) * 60, 24 * 60 - 180); const near = { from, to: from + 180 }
  const win = phone && !all ? near : full
  const later = spans.filter((x) => x.from >= near.to).length
  const days = d.cal.events.filter((e) => e.allDay)
  return <>
    {phone ? <div className="td-sec"><b>시간표</b><span className="sp" /><button className="btn ghost" onClick={() => setAll(!all)}>{all ? '지금부터만' : `하루 전체${later ? ` · 뒤에 ${later}개` : ''}`}</button></div> : null}
    <CalLine a={a} say={say} />
    <Asks a={a} />
    {days.length ? <div className="td-days">{days.map((e) => <button key={e.id} className="el" onClick={() => a.c.setSel(`e:${e.id}`)} title={e.title}>{e.title}</button>)}</div> : null}
    <Grid a={a} phone={phone} win={win} ppm={(phone ? 80 : 56) / 60} side={side} />
  </>
}

/** 구글 캘린더 한 줄 — 처음에는 꺼져 있다. 사람이 눌러야 읽고, 그 뒤로 시각을 정한 할 일을 적는다 */
function CalLine({ a, say }: { a: Acts; say: Say }) {
  const { cal } = a.d; const [pop, setPop] = useState<{ at: Anchor; list: string[] | null } | null>(null); const [busy, setBusy] = useState(false)
  if (cal.state === 'none') return null
  const link = async (el: HTMLElement) => {
    const at = anchorOf(el); setBusy(true)
    try {
      const r = await api<{ accounts: string[]; error?: string }>('/today/cal')
      if (!r.accounts.length) say(r.error ?? '메인에 로그인된 구글 계정이 없어요')
      else setPop({ at, list: r.accounts })
    } catch (e) { say(errText('계정을 못 읽었어요', e)) } finally { setBusy(false) }
  }
  if (cal.state === 'off') return <div className="td-cal off"><span>구글 캘린더를 이으면 일정이 여기 같이 보이고, 시각을 정한 할 일이 캘린더에도 적혀요.</span><button className="btn sm" disabled={busy} onClick={(e) => void link(e.currentTarget)}>{busy ? '찾는 중' : '이어 주기'}</button>
    {pop?.list ? <Float at={pop.at} onClose={() => setPop(null)} width={240}><div className="h">어느 계정의 캘린더를 볼까요?</div>{pop.list.map((x) => <button key={x} onClick={() => { setPop(null); void a.c.act({ act: 'cal', on: true, account: x }) }}>{x}</button>)}</Float> : null}</div>
  return <div className="td-cal"><button className={`st ${cal.out ? 'ok' : cal.state}`} onClick={(e) => setPop({ at: anchorOf(e.currentTarget), list: null })}>{cal.state === 'wait' ? '구글 일정 읽는 중' : cal.out ? '구글 캘린더' : cal.state === 'err' ? cal.error ?? '일정을 못 읽었어요' : cal.by ? `구글 캘린더 · 시간 칸은 ${cal.by} 에서 맞춰요` : '구글 캘린더 이어짐'}</button>
    {cal.state === 'err' && !cal.out ? <button className="btn sm" onClick={() => void a.c.act({ act: 'cal-refresh' })}>다시 읽기</button> : null}
    {pop ? <Float at={pop.at} onClose={() => setPop(null)} width={220}><div className="h">{cal.account}</div><button onClick={() => { setPop(null); void a.c.act({ act: 'cal-refresh' }) }}>일정 새로 읽기</button><button onClick={() => { setPop(null); void a.c.act({ act: 'cal', on: false }) }}>캘린더 그만 보기</button></Float> : null}</div>
}

// ───────── 시간을 안 정한 일 ─────────
const PEEK = 8
function Loose({ a, phone }: { a: Acts; phone?: boolean }) {
  const list = looseOf(a.d.todos); const [all, setAll] = useState(false); const [pop, setPop] = useState<{ at: Anchor; t: DayTodo } | null>(null)
  const shown = all ? list : list.slice(0, PEEK); const [drop, setDrop] = useState(false)
  const from = (): DayTodo | null => (dragging && dragging.t.at !== undefined ? dragging.t : null)
  // CS · 시간표의 칸을 여기로 끌어내리면 시각이 빠진다
  return <div className={`td-loose ${drop ? 'drop' : ''}`} onDragOver={(e) => { if (!from()) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!drop) setDrop(true) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(false) }}
    onDrop={(e) => { const t = from(); setDrop(false); if (!t) return; e.preventDefault(); dragging = null; a.unplace(t) }}>
    <Sec title="시간을 안 정한 일" n={leftCount(list)} />
    {shown.map((t) => <div key={`${t.botId}:${t.line}`} className={`td-it ${a.c.sel === keyOf(t) ? 'on' : ''} ${t.done ? 'fin' : ''}`} data-bot={t.botId} draggable={!phone && !t.done}
      onDragStart={(e) => { dragging = { t, off: 0 }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title) }} onDragEnd={() => { dragging = null }}>
      <label className="hit"><input type="checkbox" className="chk" checked={t.done} onChange={() => a.done(t)} aria-label={`«${t.title}» 끝냄`} /></label>
      <button className="b" onClick={() => a.c.setSel(keyOf(t))}><span className="n el">{t.title}</span><span className="f el">{t.folder}</span></button>
      <Due due={t.due} /><span className="x">{minText(t.min)}</span>
      {phone || t.done ? null : <button className="btn sm td-go" onClick={(e) => setPop({ at: anchorOf(e.currentTarget, { right: true }), t })}>시간 잡기</button>}
    </div>)}
    {list.length > PEEK ? <button className="td-more" onClick={() => setAll(!all)}>{all ? '접기' : `더 보기 ${list.length - PEEK}`}</button> : null}
    {pop ? <Float at={pop.at} onClose={() => setPop(null)} className="menu td-pop" width={268}><Slots a={a} t={pop.t} after={() => setPop(null)} /></Float> : null}
    {drop ? <div className="td-none">여기에 놓으면 시간을 빼요</div> : null}
  </div>
}

/** 할 일 적기 — 적는 동안 폴더마다의 열린 일에서 같은 말을 찾아 «오늘로» 올릴 수 있다 */
function AddBox({ a, phone, off }: { a: Acts; phone?: boolean; off: boolean }) {
  const { s } = useStore()
  /** NT · 폰의 적기 칸은 할 일과 노트 둘 다 받는다 */
  const [note, setNote] = useState(false)
  const [v, setV] = useState(''); const [to, setTo] = useState<{ id: string; name: string }>({ id: INBOX_ID, name: 'Inbox' }); const [pop, setPop] = useState<Anchor | null>(null)
  const [open, setOpen] = useState<{ botId: string; name: string; items: BoardItem[] }[]>([])
  const load = () => { if (!off) void api<{ rows: { botId: string; name: string; items?: BoardItem[] }[] }>('/todos?items=1').then((r) => setOpen(r.rows.map((x) => ({ botId: x.botId, name: x.name, items: x.items ?? [] })))).catch(() => { /* 없으면 찾아 주지 않을 뿐 */ }) }
  const q = v.trim().normalize('NFC').toLowerCase()
  const onDay = new Set(a.d.todos.map(keyOf))
  const hits = note || q.length < 2 ? [] : open.flatMap((r) => r.items.filter((t) => t.title.normalize('NFC').toLowerCase().includes(q) && !onDay.has(keyOf({ botId: r.botId, title: t.title }))).map((t) => ({ ...t, botId: r.botId, folder: s.bots.find((b) => b.id === r.botId)?.displayName || r.name }))).slice(0, 3)
  const submit = (e: React.FormEvent) => { e.preventDefault(); const t = v.trim(); if (!t) return; setV(''); void a.c.add(t, to.id, note ? a.d.day : undefined) }
  const list = hits.length ? <div className="td-hits"><div className="lab">이미 있는 일</div>{hits.map((t) => <div key={`${t.botId}:${t.line}`} className="td-near"><span className="el">{t.title}</span><span className="f el">{t.folder}</span><button className="btn sm" onClick={() => { setV(''); void a.c.act({ act: 'plan', botId: t.botId, line: t.line, title: t.title, day: a.d.day, at: null }) }}>오늘로</button></div>)}</div> : null
  const chip = !note && (v || to.id !== INBOX_ID) ? <button type="button" className="tofold" onClick={(e) => setPop(anchorOf(e.currentTarget, { right: true }))} title="넣을 폴더"><span className="el">{to.name}</span><Icon n="chevd" size={9} /></button> : null
  const folder = pop ? <FolderPop at={pop} inbox onClose={() => setPop(null)} onPick={(id, name) => { setTo({ id, name }); setPop(null) }} /> : null
  return phone
    ? <form className="td-qa" onSubmit={submit}>{list}{chip ? <div className="td-to"><span>넣을 곳</span>{chip}</div> : null}<div className="qpill"><span className="seg" role="group" aria-label="무엇으로 적을지" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>{([[false, '할 일'], [true, '노트']] as const).map(([k, t]) => <button key={t} type="button" className={note === k ? 'on' : ''} aria-pressed={note === k} onClick={() => setNote(k)}>{t}</button>)}</span><input value={v} onChange={(e) => setV(e.target.value)} onFocus={load} placeholder={note ? '떠오른 생각 적기' : '할 일 적기'} aria-label={note ? '오늘 노트에 적기' : '할 일 적기'} enterKeyHint="done" /><button className="snd" disabled={!v.trim()} aria-label="적기"><Icon n="up" size={18} /></button></div>{folder}</form>
    : <form className="td-add" onSubmit={submit}><div className="r"><Icon n="plus" size={14} color="var(--t3)" /><input value={v} onChange={(e) => setV(e.target.value)} onFocus={load} placeholder="할 일 적기 — 폴더를 안 정하면 Inbox 로" aria-label="할 일 적기" />{chip}</div>{list}{folder}</form>
}

// ───────── 습관 · 제안 ─────────
const habText = (h: HabitView) => (h.goal === 1 && h.unit === 'rep' ? (h.per === 'week' ? '주 1번' : '') : `${h.per === 'week' ? '주 ' : ''}${h.value}/${h.goal}${h.unit === 'min' ? '분' : '번'}`)
function Habits({ a, phone, say, openFile }: { a: Acts; phone?: boolean; say: Say; openFile?: () => void }) {
  const { habits } = a.d; const [adding, setAdding] = useState(false); const [v, setV] = useState('')
  const tap = async (h: HabitView) => {
    const n = tickAmount(h); if (!n) return
    const r = await a.c.act({ act: 'habit', name: h.name, n }); if (!r) return
    const u = h.unit === 'min' ? '분' : '번'
    say(n > 0 ? `${h.name} ${n}${u} 더했어요` : `${h.name} 오늘 한 것을 뺐어요`, { label: '되돌리기', run: async () => { await a.c.act({ act: 'habit', name: h.name, n: -n }) } })
  }
  return <>
    <Sec title="습관">{habits.length && openFile && !phone ? <button className="btn ghost sm" onClick={openFile} title="습관을 고치거나 지우는 파일">파일 열기</button> : null}<button className="btn ghost sm" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? '닫기' : '습관 더하기'}</button></Sec>
    {adding ? <form className="td-add hb" onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; void a.c.act({ act: 'habit-add', text: v }).then((r) => { if (r) { setV(''); setAdding(false) } }) }}><div className="r"><Icon n="plus" size={14} color="var(--t3)" /><input autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="읽기 25분 · 운동 주 3번 · 영어 15분 월수금" aria-label="습관 적기" /></div></form> : null}
    {habits.length ? <div className="td-habs">{habits.map((h) => <button key={h.name} className={`hab ${h.done ? 'fin' : ''}`} aria-pressed={h.done} onClick={() => void tap(h)} title={h.folder ? `«${h.folder}» 에서 집중한 시간이 저절로 더해져요` : undefined}><span className={`ck ${h.done ? 'on' : ''}`}>{h.done ? <Icon n="check" size={12} /> : null}</span><span className="el">{h.name}</span><span className="r">{habText(h)}</span></button>)}</div>
      : adding ? null : <div className="td-none">날마다 하고 싶은 것을 적어 두면 여기서 누르기만 하면 돼요.</div>}
  </>
}

function Proposals({ a }: { a: Acts }) {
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

// ───────── 고른 일 ─────────
interface DetailP { a: Acts; go: Go; openDoc: (botId: string, rel: string) => void; phone?: boolean; after?: () => void; /** 시트로 열렸다 — 칸 메뉴의 단추가 여기 선다 */ sheet?: boolean }
function Detail({ a, t, go, openDoc, phone, after, sheet }: DetailP & { t: DayTodo }) {
  const [slots, setSlots] = useState(false); const [pop, setPop] = useState<Anchor | null>(null); const [files, setFiles] = useState<string[]>([])
  const inbox = t.botId === INBOX_ID
  useEffect(() => { setSlots(false); setFiles([]); if (inbox) return; let on = true; void api<{ recent?: { rel: string }[] }>(`/bots/${t.botId}/overview`).then((r) => { if (on) setFiles((r.recent ?? []).slice(0, 3).map((x) => x.rel)) }).catch(() => { /* 파일 줄만 빠진다 */ }); return () => { on = false } }, [t.botId, t.title, inbox])
  const ctl = sheet && t.at !== undefined
  const habit = a.d.habits.find((h) => h.folder && (h.folder === t.folder))
  return <div className="td-det">
    <div className="tt">{t.title}</div>
    <div className="dkv"><span>폴더</span><em>{t.folder}</em><span>할 날</span><em>{t.sched && t.sched < a.d.day ? `${dueText(t.sched)}부터` : t.at !== undefined ? `오늘 ${hm(t.at)}` : '오늘 · 시각 없음'}</em>{ctl ? null : <><span>걸리는 시간</span><em>{minText(t.min)}{t.min === DEFAULT_MIN && !/약\s*\d/.test(t.desc) ? ' (적힌 것이 없어서)' : ''}</em>{t.cal ? <><span>캘린더</span><em><Cs cal={t.cal} /></em></> : null}</>}
      {t.due ? <><span>마감</span><em>{dueText(t.due)}</em></> : null}{t.first ? <><span>첫 행동</span><em>{t.first}</em></> : null}{habit ? <><span>습관</span><em>집중한 시간이 «{habit.name}»에 더해져요</em></> : null}</div>
    {t.memo ? <p className="memo">{t.memo}</p> : null}
    {t.done ? <div className="bt"><button className="btn" onClick={() => a.done(t)}>다시 할 일로</button></div> : <>
      {ctl && !slots ? <SlotCtl a={a} t={t} after={after} /> : null}
      {slots ? <Slots a={a} t={t} after={() => { setSlots(false); if (phone) after?.() }} /> : null}
      <div className="bt">{slots ? null : <button className="btn" onClick={() => setSlots(true)}>{t.at !== undefined ? '시간 바꾸기' : '시간 잡기'}</button>}{ctl && !slots ? null : <button className="btn" onClick={() => { a.tomorrow(t); after?.() }}>내일로</button>}<button className="btn" onClick={() => { a.done(t); after?.() }}>끝냄</button>
        {inbox ? <button className="btn" onClick={(e) => setPop(anchorOf(e.currentTarget))}>폴더 정하기</button> : null}</div></>}
    {inbox ? null : <><Sec title="이 폴더에서" />{files.map((f) => <button key={f} className="ln" onClick={() => openDoc(t.botId, f)} title={f}><Icon n="doc" size={13} /><span className="el">{f.split('/').pop()}</span></button>)}<button className="ln" onClick={() => go(t.botId)}><Icon n="chat" size={13} /><span className="el">폴더 봇에게 가기</span></button></>}
    {pop ? <FolderPop at={pop} onClose={() => setPop(null)} onPick={(id) => { setPop(null); void a.c.act({ act: 'assign', line: t.line, title: t.title, to: id }).then((r) => { if (r) { a.c.setSel(keyOf({ botId: id, title: t.title })) } }) }} /> : null}
  </div>
}
function EventDetail({ e }: { e: CalEvent }) {
  return <div className="td-det"><div className="tt">{e.title}</div><div className="dkv"><span>시각</span><em>{e.allDay ? '하루 종일' : `오늘 ${hm(e.from)}–${hm(e.to)}`}</em><span>어디서</span><em>구글 캘린더 일정</em></div></div>
}
const picked = (d: TodayData | null, sel: string): { t?: DayTodo; e?: CalEvent } => (!d || !sel ? {} : sel.startsWith('e:') ? { e: d.cal.events.find((e) => `e:${e.id}` === sel) } : { t: d.todos.find((t) => keyOf(t) === sel) })

/** 오른쪽 칸 — 오늘 노트 | 고른 일. 할 일이나 일정을 누르면 «고른 일» 로 넘어간다 */
export function TodaySide({ c, n, go, say, openDoc, onCollapse }: { c: TodayCtl; n: NoteCtl; go: Go; say: Say; openDoc: (botId: string, rel: string) => void; onCollapse: () => void }) {
  const now = useMinute(); const body = c.d ? <SideBody c={c} d={c.d} now={now} go={go} say={say} openDoc={openDoc} /> : null
  return <div className="col side td-side" style={{ flex: 1 }}><div className="hdr"><span className="td-tabs" role="tablist">{([['note', '오늘 노트'], ['pick', '고른 일']] as const).map(([k, t]) => <button key={k} role="tab" aria-selected={n.tab === k} className={n.tab === k ? 'on' : ''} onClick={() => n.setTab(k)}>{t}</button>)}</span><span className="sp" />{n.tab === 'note' ? <NoteState n={n} /> : null}<button className="ib" onClick={onCollapse} title="접기 (⌘⇧B)"><Icon n="panelr" size={14} /></button></div><div className="td-sb">{n.tab === 'note' ? <NotePane n={n} go={go} say={say} openDoc={openDoc} /> : body}</div></div>
}
function SideBody({ c, d, now, go, say, openDoc }: { c: TodayCtl; d: TodayData; now: number; go: Go; say: Say; openDoc: (botId: string, rel: string) => void }) {
  const a = useActs(c, d, now, go, say); const { t, e } = picked(d, c.sel)
  return t ? <Detail a={a} t={t} go={go} openDoc={openDoc} /> : e ? <EventDetail e={e} /> : <div className="td-none">할 일이나 일정을 누르면 여기에 자세히 보여요.</div>
}
function useMinute(): number { const [n, set] = useState(() => minOfDay(Date.now())); useEffect(() => { const t = window.setInterval(() => set(minOfDay(Date.now())), 20_000); return () => window.clearInterval(t) }, []); return n }

// ───────── 화면 ─────────
export interface TodayViewP {
  c: TodayCtl; n: NoteCtl; go: Go; say: Say; phone?: boolean
  /** 오른쪽 칸이 서 있는가 — 없으면 고른 일을 창으로 연다 */
  side: boolean
  onList?: () => void
  onBoard: () => void
  onFind: () => void
  openDoc: (botId: string, rel: string) => void
}
export function TodayView(p: TodayViewP) {
  const { s } = useStore(); const { c, n, phone } = p; const { d } = c; const now = useMinute()
  const off = s.online === 'off', held = c.held.length + n.waiting
  const find = phone ? <button className="rb glassb" onClick={p.onFind} title="글 찾기" aria-label="글 찾기"><Icon n="search" size={20} /></button> : null
  // 오른쪽 칸에 떠 있던 일은 칸이 접히거나 창이 좁아질 때 창으로 튀어나오지 않는다 — 좁은 화면의 창은 새로 누른 것만 연다
  // (여기서 센다 — 노트 화면을 거치면 아래 몸통은 새로 서서 «칸이 있었다» 를 모른다)
  const hadSide = useRef(p.side); const folded = hadSide.current && !p.side
  useEffect(() => { if (hadSide.current && !p.side) c.setSel(''); hadSide.current = p.side }, [p.side]) // eslint-disable-line react-hooks/exhaustive-deps
  // 오른쪽 칸이 없으면 노트가 가운데 칸을 다 쓴다 — ‹ 는 «오늘» 로
  if (!p.side && n.screen) return <div className={`col today nts ${phone ? 'ph' : ''}`} data-today={d?.day ?? ''}>
    <div className="hdr td-h"><button className={phone ? 'rb glassb' : 'ib'} onClick={() => n.setScreen(false)} title="오늘로" aria-label="오늘로"><Icon n="back" size={phone ? 20 : 14} /></button><span className="ttl">노트</span><NoteState n={n} /><span className="sp" />{find}</div>
    <div className="td-scr"><NotePane n={n} go={p.go} say={p.say} openDoc={p.openDoc} phone={phone} /></div>
  </div>
  const head = <div className="hdr td-h">{p.onList ? <button className={phone ? 'rb glassb' : 'ib'} onClick={p.onList} title="목록" aria-label="목록"><Icon n="list" size={phone ? 20 : 14} /></button> : null}<span className="ttl">오늘</span><span className="dd">{d ? dayTitle(d.day) : ''}</span><span className="sp" /><button className="btn ghost sm" onClick={p.onBoard}>모든 할 일</button>{find}</div>
  return <div className={`col today ${phone ? 'ph' : ''}`} data-today={d?.day ?? ''}>
    {head}
    {off || held ? <div className="td-off" role="status"><b>{off ? '연결이 끊겼어요' : '보내는 중이에요'}</b> — {held ? `적어 둔 ${held}개는 이어지면 보내요` : `적은 것은 ${phone ? '폰' : '여기'}에 두었다가 이어지면 보내요`}</div> : null}
    {d ? <TodayBody p={p} d={d} now={now} off={off} folded={folded} /> : <div className="empty" style={{ flex: 1 }}><div>{c.err === 'old' ? '«오늘»은 메인의 앱이 새 판이어야 보여요. 메인에서 왼쪽 아래 버전을 눌러 주세요.' : c.err || '오늘을 읽는 중…'}</div></div>}
  </div>
}
function TodayBody({ p, d, now, off, folded }: { p: TodayViewP; d: TodayData; now: number; off: boolean; folded: boolean }) {
  const { c, n, go, say, phone, openDoc } = p; const a = useActs(c, d, now, go, say)
  const { t, e } = picked(d, c.sel); const close = () => c.setSel('')
  // CS · ⌘Z — 방금 한 일을 무른다. 글을 적는 칸에서는 그 칸의 되돌리기를 건드리지 않는다
  const undo = useRef(c.undo); undo.current = c.undo
  useEffect(() => {
    const f = (ev: KeyboardEvent) => { if (!(ev.metaKey || ev.ctrlKey) || ev.shiftKey || ev.altKey || ev.key.toLowerCase() !== 'z') return; const el = ev.target as HTMLElement | null; if (el?.closest?.('input:not([type=checkbox]), textarea, [contenteditable=true]')) return; if (undo.current()) { ev.preventDefault(); say('되돌렸어요') } }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 고른 일이 사라졌으면(끝내고 내려감 · 다른 데서 지움) 고른 표시도 걷는다
  useEffect(() => { if (c.sel && !t && !e) c.setSel('') }, [d]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <div className="td-scr"><div className="td-two">
      <div className="td-l"><Timetable a={a} phone={phone} say={say} side={p.side} /></div>
      <div className="td-n"><NowCard a={a} phone={phone} go={go} />
        {p.side ? null : <button className="nt-row" onClick={() => n.setScreen(true)}><Icon n="doc" size={phone ? 18 : 14} /><span className="b"><b>오늘 노트</b><span className="el">{n.peek || '떠오른 것을 적어 두세요'}</span></span><Icon n="chev" size={phone ? 16 : 12} /></button>}</div>
      <div className="td-r">
        <Loose a={a} phone={phone} />
        {phone ? null : <AddBox a={a} off={off} />}
        <Habits a={a} phone={phone} say={say} openFile={() => openDoc('orch', '.folderbot/habits.md')} />
        <Proposals a={a} />
      </div>
    </div></div>
    {phone ? <AddBox a={a} phone off={off} /> : null}
    {!p.side && !folded && (t || e) ? <Modal size="s" cls="td-sheet" title="고른 일" onClose={close}>{t ? <Detail a={a} t={t} go={go} openDoc={openDoc} phone={phone} after={close} sheet /> : <EventDetail e={e!} />}</Modal> : null}
  </>
}
