import { ruleText } from '../core/repeat'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { api } from './api'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Sheet, useSheet } from './Sheet'
import { quickDays, threeWeeks } from '../core/phoneTodo'
import { errText } from './errText'
import { FocusGo, startFocus } from './Focus'
import type { Say } from './Sheets'
import { INBOX_ID, addDays, busyOf, clashOf, freeSlots, hm, nearFree, nextDay, toMin, type CalInfo, type DayTodo, type TodayData } from '../core/day'
import { dueChipOf, dueText, ymd } from '../core/due'
import type { CalMark } from '../core/calSync'
import { findFolders } from '../core/home'
import { findCands } from './LeftRail'
import type { Bot } from '../core/types'
import type { TaskRow } from '../core/tasks'
import { CalPop, type Login } from './GCal'

/**
 * «오늘» 과 «할 일» 두 화면이 같이 쓰는 부품 (TS · 2026-12-25)
 * 할 일 하나로 할 수 있는 일(시각 정하기 · 길이 · 빼기 · 미루기 · 끝냄)과 되돌리기, 시간 잡기 · 칸 메뉴 · 폴더 고르기 · 알림이 여기 산다.
 * 화면마다 따로 지으면 한쪽만 고쳐진다 — 새 동작은 여기 `makeActs` 에 더한다.
 */
export type Go = (botId: string, sid?: string) => void
export const goOf = (go: Go, id: string) => go(id === INBOX_ID ? 'orch' : id)
export const keyOf = (t: { botId: string; title: string; rel?: string; nth?: number }) => `${t.botId}|${t.rel ? `${t.rel}|` : ''}${t.title}${t.nth ? `\n${t.nth}` : ''}`   // 줄 번호는 밀린다 — 고른 것은 폴더와 제목으로 기억한다(제목이 같은 것이 앞에 있으면 몇 번째인지도)
/** 구글 캘린더를 이어 쓰는 중인가 */
export const calOn = (d: Pick<TodayData, 'cal'>): boolean => d.cal.state !== 'off' && d.cal.state !== 'none'
/** 오늘이면 시각만, 아니면 날까지 — «내일 10:00» · «12월 30일(수) 10:00» */
export const whenText = (day: string, at: number | undefined, today: string): string => [day === today ? (at === undefined ? '오늘' : '') : day === nextDay(today) ? '내일' : dueText(day), at === undefined ? '' : hm(at)].filter(Boolean).join(' ')

/** 좁은 자리의 날 — «오늘» · «내일» · 이레 안은 요일 · 그 뒤는 «1/8» */
export const dayShort = (day: string, today: string): string => (day === today ? '오늘' : day === nextDay(today) ? '내일' : day > today && day < addDays(today, 7) ? '일월화수목금토'[new Date(`${day}T12:00`).getDay()] : `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`)
/** 줄에 적는 날 — «오늘» · «내일» · «어제» · 지난 날은 «12/25» · 앞날은 «1월 8일» */
export const dayWord = (w: string, today: string): string => (w === today ? '오늘' : w === nextDay(today) ? '내일' : w === addDays(today, -1) ? '어제' : w < today ? `${Number(w.slice(5, 7))}/${Number(w.slice(8))}` : `${w.slice(0, 4) !== today.slice(0, 4) ? `${w.slice(0, 4)}년 ` : ''}${Number(w.slice(5, 7))}월 ${Number(w.slice(8))}일`)
/** 접고 편 것처럼 작은 상태 — 기기마다 기억한다 */
export function useKept<T extends string>(k: string, def: T): [T, (v: T) => void] {
  const [v, set] = useState<T>(() => { try { return (localStorage.getItem(k) as T) || def } catch { return def } })
  return [v, (x) => { set(x); try { localStorage.setItem(k, x) } catch { /* 꽉 찬 저장소 */ } }]
}
/** 줄 번호는 다른 손이 파일을 고치면 밀린다 — 부르기 직전에 폴더와 제목으로 지금 번호를 다시 찾는다(되돌리기는 한참 뒤에 눌린다) */
export function fixLine(todos: DayTodo[] | undefined, b: Record<string, unknown>): Record<string, unknown> {
  if (typeof b.line !== 'number' || !todos) return b
  const same = todos.filter((t) => t.botId === (b.botId ?? INBOX_ID) && t.rel === b.rel && t.title === b.title)
  return !same.length || same.some((t) => t.line === b.line) ? b : { ...b, line: (same.find((t) => (t.nth ?? 0) === (b.nth ?? 0)) ?? same[0]).line }
}
/** 두 칸의 경계 — 왼쪽 칸의 너비(%). 기기마다 기억한다 */
export function useSplit(key: string, def: number, min: number, max: number) {
  const [w, setS] = useState(() => { try { return Number(localStorage.getItem(key)) || def } catch { return def } }); const set = (v: number) => { setS(v); try { localStorage.setItem(key, String(v)) } catch { /* 꽉 찬 저장소 */ } }
  const down = (ev: React.PointerEvent) => { const el = ev.currentTarget as HTMLElement, r = el.parentElement!.getBoundingClientRect(); ev.preventDefault(); el.setPointerCapture(ev.pointerId); const move = (x: PointerEvent) => set(Math.round(Math.min(max, Math.max(min, ((x.clientX - r.left) / r.width) * 100)))); const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up) }; el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up) }
  return { w, bar: { onPointerDown: down, onDoubleClick: () => set(def), title: '끌어서 너비 바꾸기' } }
}

// ───────── 되돌리기 ─────────
export interface Clash { key: string; at: number; day: string }
export interface UndoCtl {
  /** 되돌리기를 가진 이 — 화면에 둘이 서면(폴더 시간표와 상세 창) 마지막에 일한 쪽만 ⌘Z 를 받는다 */
  id: object
  /** 방금 한 일을 알리고 되돌릴 길을 둔다. `cal` 을 주면 그 칸이 캘린더에 들어간 뒤 한 번 더 알린다 */
  did: (msg: string, back: () => Promise<unknown>, cal?: Clash) => void
  /** 마지막에 한 일 되돌리기(⌘Z) — 되돌릴 것이 없으면 거짓. 보내는 중이면 'wait' — 끝난 뒤 바로 그것을 되돌린다 */
  undo: () => boolean | 'wait'
  /** 답이 늦는 일을 보내는 동안 — 이때의 ⌘Z 는 앞의 일이 아니라 이 일을 되돌린다. 거짓으로 끝나면 되돌릴 것이 없다 */
  during: (p: Promise<boolean>) => Promise<boolean>
  /** 겹치는 자리에 놓은 칸 — 가까운 빈 시각을 권한다 */
  clash: Clash | null
  setClash: (c: Clash | null) => void
}
const last: { id: object | null } = { id: null }, FILES = {}
/** 파일 목록을 만졌으면 그다음 ⌘Z 는 파일 몫이다 — 왼쪽 목록이 늘 떠 있어(PL), 안 가르면 할 일과 파일이 한 번에 무러진다 */
if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => { if ((e.target as HTMLElement | null)?.closest?.('.trow')) last.id = FILES }, true)
/** 파일 쪽이 ⌘Z 를 받아도 되나 — 플래너에서는 파일을 만진 뒤에만 */
export const undoIsFiles = (): boolean => last.id === FILES || !document.querySelector('.col.planner')
export function useUndo(todos: DayTodo[] | undefined, say: Say): UndoCtl {
  // 알림의 단추와 ⌘Z 가 같은 것을 부른다. 한 번 되돌리면 비운다
  const back = useRef<(() => Promise<unknown>) | null>(null); const going = useRef<Clash | null>(null); const [clash, setClash] = useState<Clash | null>(null)
  const sending = useRef<Promise<boolean> | null>(null), asked = useRef(false)
  const now = () => { const f = back.current; back.current = null; going.current = null; if (!f) return false; setClash(null); void f(); return true }
  const undo: UndoCtl['undo'] = () => { if (!sending.current) return now(); asked.current = true; return 'wait' }
  const during: UndoCtl['during'] = async (p) => { sending.current = p; let r = false; try { r = await p } finally { if (sending.current === p) { sending.current = null; const q = asked.current; asked.current = false; if (q && r && now()) say('되돌렸어요') } } return r }
  /** 알림의 단추는 그 알림이 말한 일만 되돌린다 — 그사이 다른 일을 했으면 아무것도 안 한다 */
  const tell = (msg: string) => { const f = back.current; say(msg, { label: '되돌리기', run: () => { if (f && back.current === f) now() } }) }
  const did: UndoCtl['did'] = (msg, f, cal) => { last.id = back; back.current = f; going.current = cal ?? null; if (msg) tell(msg) }
  useEffect(() => {
    const g = going.current; if (!g || !todos) return
    const t = todos.find((x) => keyOf(x) === g.key); if (!t || t.at !== g.at || t.sched !== g.day) { going.current = null; return }
    const w = whenText(g.day, g.at, ymd(new Date()))
    if (t.cal === 'ok') { going.current = null; tell(`${w} · 캘린더에 들어갔어요`) } else if (t.cal === 'late' || t.cal === 'auth') { going.current = null; tell(`${w} 에 뒀어요 · 캘린더에는 아직 못 넣었어요`) }
  }, [todos]) // eslint-disable-line react-hooks/exhaustive-deps
  return { id: back, did, undo, during, clash, setClash }
}
/** ⌘Z — 방금 한 일을 무른다. 글을 적는 칸에서는 그 칸의 되돌리기를 건드리지 않는다 */
export function useUndoKey(f: UndoCtl['undo'], say: Say, id: object): void {
  const undo = useRef(f); undo.current = f; const own = useRef(id); own.current = id
  useEffect(() => {
    const on = (ev: KeyboardEvent) => { if (!(ev.metaKey || ev.ctrlKey) || ev.shiftKey || ev.altKey || ev.key.toLowerCase() !== 'z' || ev.defaultPrevented || last.id !== own.current) return; const el = ev.target as HTMLElement | null; if (el?.closest?.('input:not([type=checkbox]), textarea, [contenteditable=true]')) return; const r = undo.current(); if (!r) return; ev.preventDefault(); if (r === true) say('되돌렸어요') }
    window.addEventListener('keydown', on, true); return () => window.removeEventListener('keydown', on, true)   // 파일 목록의 ⌘Z 보다 먼저 본다
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

// ───────── 작은 부품 ─────────
const minOfDay = (t: number) => { const x = new Date(t); return x.getHours() * 60 + x.getMinutes() }
export const minText = (n: number) => (n < 60 ? `${n}분` : `${Math.floor(n / 60)}시간${n % 60 ? ` ${n % 60}분` : ''}`)
export function Due({ due }: { due?: string }) { const c = due ? dueChipOf(due) : null; return c ? <span className={`duec sm ${c.tone}`} title={`${dueText(due!)} 마감`}>{c.tone === 'today' ? '오늘 마감' : c.text}</span> : null }
export function Sec({ title, n, children }: { title: string; n?: number; children?: ReactNode }) { return <div className="td-sec"><b>{title}</b>{n ? <span className="n">{n}</span> : null}<span className="sp" />{children}</div> }

export function useMinute(): number { const [n, set] = useState(() => minOfDay(Date.now())); useEffect(() => { const t = window.setInterval(() => set(minOfDay(Date.now())), 20_000); return () => window.clearInterval(t) }, []); return n }

/** 폴더 고르기 — 이름을 쳐서 거른다. 맨 위는 Inbox */
export function FolderPop({ at, onClose, onPick, inbox, cands, head, onStart, title = '어느 폴더로 옮길까요?', orch }: { /** PT · 폰 창의 제목 */ title?: string; /** PT · 폰에서 맡길 때 — 오케스트레이터가 맨 위에 선다 */ orch?: boolean; at: Anchor; onClose: () => void; onPick: (id: string, name: string) => void; inbox?: boolean; /** PO · 아직 시작 안 한 폴더도 — 찾는 말이 있을 때만 선다 */ cands?: boolean; head?: string; onStart?: (rel: string, name: string) => void }) {
  const { s } = useStore(), sheet = useSheet(); const [q, setQ] = useState('')
  const hits = useMemo<Bot[]>(() => (q.trim() ? findFolders(s.bots, q) : s.bots.filter((b) => !b.orchestrator)).slice(0, sheet ? 60 : 8), [s.bots, q, sheet]), boss = sheet && orch && !q.trim() ? s.bots.find((b) => b.orchestrator) : undefined, more = cands && q.trim() ? findCands(s.candidates, q).slice(0, 4) : []
  return <Float at={at} onClose={onClose} className="menu td-fold" width={240} sheet={title}>
    {head && !sheet ? <div className="h">{head}</div> : null}
    <input autoFocus={!sheet} value={q} onChange={(e) => setQ(e.target.value)} placeholder="폴더 찾기" aria-label="폴더 찾기" onKeyDown={(e) => { if (e.key !== 'Enter' || e.nativeEvent.isComposing) return; if (hits[0]) onPick(hits[0].id, hits[0].displayName || hits[0].name); else if (more[0]) onStart?.(more[0].rel, more[0].name) }} />
    {boss ? <button data-give-orch onClick={() => onPick(boss.id, '오케스트레이터')}><FolderBot color={boss.color} size={20} mood="idle" mono /><span className="el">오케스트레이터</span></button> : null}
    {inbox && !q.trim() ? <button onClick={() => onPick(INBOX_ID, '인박스')}><Icon n="inbox" size={13} />인박스</button> : null}
    {hits.map((b) => <button key={b.id} onClick={() => onPick(b.id, b.displayName || b.name)}><Icon n="folder" size={13} /><span className="el">{b.orchestrator ? '오케스트레이터' : b.displayName || b.name}</span></button>)}
    {more.map((c) => <button key={c.rel} data-rel={c.rel} title={c.rel} onClick={() => onStart?.(c.rel, c.name)}><Icon n="fplus" size={13} /><span className="el">{c.name}</span><span className="k">시작 전</span></button>)}
    {!hits.length && !more.length ? <div className="h">맞는 폴더가 없어요</div> : null}
  </Float>
}

/** 날짜 고르기 — 자주 쓰는 셋과 달력 */
export function DayPop({ at, day, cur, onClose, onPick, none = true, someday, past, title = '날짜 고르기' }: { /** PT · 폰 창의 제목 */ title?: string; at: Anchor; day: string; /** 지금 정해져 있는 날 */ cur?: string; onClose: () => void; onPick: (day: string | null) => void; none?: boolean | string; someday?: () => void; /** 마감은 지난 날도 적을 수 있다 */ past?: boolean }) {
  const own = <input type="date" min={past ? undefined : day} defaultValue={cur ?? ''} onChange={(e) => { if (/^20\d\d-/.test(e.target.value)) onPick(e.target.value) }} aria-label="다른 날 고르기" />
  // PT · 폰 — 자주 고르는 넷과 세 주 달력이 한 창에. 그보다 먼 날은 맨 아래 «더 먼 날» 로
  if (useSheet()) return <Sheet title={title} onClose={onClose} className="menu pl-dp">
    <div className="q">{quickDays(day).map(([t, k]) => <button key={t} className={cur === k ? 'on' : ''} onClick={() => onPick(k)}><span>{t}</span><span className="k">{Number(k.slice(5, 7))}/{Number(k.slice(8))}</span></button>)}</div>
    <div className="cal" role="group" aria-label="세 주 달력">{[...'월화수목금토일'].map((w) => <small key={w}>{w}</small>)}{threeWeeks(day).map((k, i) => <button key={k} disabled={!past && k < day} className={`${k === (cur ?? day) ? 'on' : ''} ${k < day ? 'past' : ''}`} aria-label={dueText(k)} aria-current={k === day ? 'date' : undefined} onClick={() => onPick(k)}>{i && k.endsWith('-01') ? <em>{Number(k.slice(5, 7))}월</em> : null}{Number(k.slice(8))}</button>)}</div>
    <label className="dt"><span>{past ? '다른 날' : '더 먼 날'}</span>{own}</label>
    {someday || none ? <div className="q">{someday ? <button className="c" onClick={someday}>언젠가</button> : null}{none ? <button className="c" onClick={() => onPick(null)}>{typeof none === 'string' ? none : '날짜 없이'}</button> : null}</div> : null}
  </Sheet>
  return <Float at={at} onClose={onClose} className="menu pl-dp" width={220}>
    {([['오늘', day], ['내일', nextDay(day)], ['다음 주', addDays(day, 7)]] as const).map(([t, k]) => <button key={t} className={cur === k ? 'on' : ''} onClick={() => onPick(k)}><span style={{ flex: 1 }}>{t}</span><span className="k">{dueText(k)}</span></button>)}
    {someday ? <button onClick={someday}>언젠가</button> : null}
    {none ? <button onClick={() => onPick(null)}>{typeof none === 'string' ? none : '날짜 없이'}</button> : null}
    <label className="dt"><span>다른 날</span>{own}</label>
  </Float>
}

/** 화면이 할 일을 고치는 길 — «오늘» 과 «할 일» 이 저마다 짓는다 */
export interface Ctl extends UndoCtl { /** `quiet` 면 못 바꿔도 알리지 않는다 — 스스로 다시 보내는 때 */ act: (body: Record<string, unknown>, quiet?: boolean) => Promise<{ note: string; key?: string } | null>; sel: string; setSel: (k: string) => void }
type Todo = DayTodo & { someday?: boolean }
/** 어느 하루에서 할 일 하나로 할 수 있는 것. `d` 는 그 하루, `today` 는 진짜 오늘 */
export interface Acts {
  /** GC · 캘린더별 보기의 열 — 그 캘린더의 것만 선다. 첫 열(`mine`)에는 할 일도 선다 */
  col?: { id: string; name: string; info?: CalInfo; mine: boolean }
  c: Ctl
  say: Say
  d: TodayData
  /** 지금(자정부터 분) — 그 하루가 오늘이 아니면 0 */
  now: number
  today: string
  place: (t: Todo, at: number) => Promise<boolean>
  /** 시각 없이 이날 하기로 */
  toDay: (t: Todo) => void
  len: (t: Todo, min: number) => void
  unplace: (t: Todo) => void
  /** 하루 미루기 — 앞날의 칸이면 그 다음 날 */
  later: (t: Todo) => void
  laterText: string
  done: (t: Todo) => void
  start: (t: Todo) => void
}
export const lineOf = (t: { botId: string; line: number; title: string; rel?: string; nth?: number }) => ({ botId: t.botId, line: t.line, title: t.title, ...(t.rel ? { rel: t.rel } : {}), ...(t.nth ? { nth: t.nth } : {}) })
/** 하기 앞의 할 날과 시각으로 */
export const planBack = (c: Pick<Ctl, 'act'>, t: Todo) => () => (t.someday ? c.act({ act: 'someday', ...lineOf(t) }) : c.act({ act: 'plan', ...lineOf(t), day: t.sched ?? null, at: t.at ?? t.wasAt ?? null }))
export function makeActs(c: Ctl, d: TodayData, now: number, go: Go, say: Say, today = d.day): Acts {
  const cal = calOn(d) && !d.cal.by, back = (t: Todo) => planBack(c, t), name = (at?: number) => whenText(d.day, at, today), on = d.day < today ? today : d.day
  return {
    c, say, d, today, now: d.day === today ? now : 0,
    /** 시각 정하기 — 겹쳐도 넣는다. 겹치면 시간표 위에서 무엇과 겹치는지와 가까운 빈 시각을 알려 준다 */
    place: async (t, at) => {
      const hit = clashOf(d.todos, d.cal.events, { ...t, at })
      const r = await c.act({ act: 'plan', ...lineOf(t), day: d.day, at }); if (!r) return false
      const key = { key: keyOf(t), at, day: d.day }; c.setClash(hit ? key : null)
      c.did(cal ? `${name(at)} · 캘린더에 넣는 중` : `${name(at)} 에 넣었어요`, back(t), cal ? key : undefined)
      return true
    },
    toDay: (t) => void c.act({ act: 'plan', ...lineOf(t), day: d.day, at: null }).then((r) => { if (r) c.did(`${name()} 할 일로 옮겼어요`, back(t)) }),
    len: (t, min) => void c.act({ act: 'len', ...lineOf(t), min }).then((r) => { if (r) c.did('', () => c.act({ act: 'len', ...lineOf(t), min: Math.max(15, t.min) })) }),
    unplace: (t) => void c.act({ act: 'plan', ...lineOf(t), day: t.sched ?? d.day, at: null }).then((r) => { if (r) c.did(!cal ? '시간을 뺐어요' : t.calKeep ? '시간을 뺐어요 · 구글 일정은 남아요' : '시간을 뺐어요 · 캘린더에서도 빼요', back(t)) }),
    later: (t) => void (async () => {
      const day = nextDay(on), r = await c.act({ act: 'plan', ...lineOf(t), day, at: t.at ?? null }); if (!r) return
      if (c.sel === keyOf(t)) c.setSel('')
      c.did(`${whenText(day, t.at, today)}${t.at !== undefined ? ' 로' : '로'} 옮겼어요`, back(t))
    })(),
    laterText: on === today ? '내일로' : '하루 뒤로',
    done: (t) => void c.act({ act: 'done', ...lineOf(t), on: !t.done }).then((r) => { if (r && !t.done) c.did(r.note || '끝냈어요', () => c.act({ act: 'done', ...lineOf(t), on: false })) }),
    start: (t) => void startFocus({ id: t.botId }, t, (id) => goOf(go, id), say)
  }
}

/** 시간 잡기 — 그날 빈 시간 셋과 직접 적기 */
export function Slots({ a, t, after }: { a: Acts; t: DayTodo; after?: () => void }) {
  const free = freeSlots(busyOf(a.d.todos, a.d.cal.events, t), t.min, a.now)
  const [v, setV] = useState(''); const day = whenText(a.d.day, undefined, a.today)
  const put = async (m: number) => { if (await a.place(t, m)) after?.() }
  return <div className="td-slots">
    <div className="lab">{free.length ? `${day} 비어 있는 ${minText(t.min)}` : `${day}은 ${minText(t.min)} 비는 시간이 없어요`}</div>
    {free.length ? <div className="sl">{free.map((m) => <button key={m} className="btn" data-at={m} onClick={() => void put(m)}>{hm(m)}</button>)}</div> : null}
    <form className="own" onSubmit={(e) => { e.preventDefault(); const m = toMin(v); if (m !== undefined) void put(m) }}>
      <input type="time" value={v} onChange={(e) => setV(e.target.value)} aria-label="시각 직접 적기" /><button className="btn" disabled={toMin(v) === undefined}>이 시각에</button>
    </form>
    {t.at !== undefined ? <button className="btn pl-off" onClick={() => { a.unplace(t); after?.() }}>시각 빼기{!t.cal ? '' : t.calKeep ? ' · 구글 일정은 남아요' : ' · 캘린더에서도 빼요'}</button> : calOn(a.d) ? <div className="lab">고르면 구글 캘린더에도 시간 칸이 생겨요</div> : null}
  </div>
}

// ───────── 시간 칸 (CS) ─────────
export const CAL_TEXT: Record<CalMark, string> = { busy: '넣는 중', ok: '들어감', late: '아직 안 들어감', auth: '연결 안 됨', apart: '구글과 다름' }
export function Cs({ cal }: { cal: CalMark }) { return <span className={`cs ${cal}`}>{cal === 'ok' ? <Icon n="check" size={12} /> : null}{CAL_TEXT[cal]}</span> }

/** 걸리는 시간 − ＋ — 연달아 눌러도 마지막 값 하나만 보낸다 */
export function Long({ min, onLen }: { min: number; onLen: (n: number) => void }) {
  const [v, setV] = useState(min); const tm = useRef<number | undefined>(undefined); const send = useRef<(() => void) | null>(null), len = useRef(onLen); len.current = onLen
  useEffect(() => { if (!send.current) setV(min) }, [min])
  useEffect(() => () => { window.clearTimeout(tm.current); send.current?.() }, [])
  const step = (up: boolean) => { const n = Math.min(600, Math.max(15, up ? Math.floor(v / 15) * 15 + 15 : Math.ceil(v / 15) * 15 - 15)); if (n === v) return; setV(n); send.current = () => { send.current = null; len.current(n) }; window.clearTimeout(tm.current); tm.current = window.setTimeout(() => send.current?.(), 350) }
  return <span className="stp"><button disabled={v <= 15} onClick={() => step(false)} aria-label="15분 짧게">−</button><b>{minText(v)}</b><button disabled={v >= 600} onClick={() => step(true)} aria-label="15분 길게">+</button></span>
}
/** 칸 하나로 할 수 있는 것 — 맥의 칸 옆 메뉴(폰은 누르면 바로 상세 화면). 끌기로 되는 것은 여기서도 다 된다 */
export function SlotCtl({ a, t, phone, after }: { a: Acts; t: DayTodo; phone?: boolean; after?: () => void }) {
  return <div className="td-slot">
    {t.done || phone ? null : <FocusGo cls="btn primary" text start={() => { a.start(t); after?.() }} />}
    {t.cal ? <div className="rw"><span>구글 캘린더</span><span className="sp" /><Cs cal={t.cal} />{t.cal === 'late' || t.cal === 'auth' ? <button className="btn sm" onClick={() => void a.c.act({ act: 'cal-retry' })}>{t.cal === 'late' ? '다시 넣기' : '다시 잇기'}</button> : null}</div> : null}
    {t.cal === 'apart' ? <div className="why">참석자나 반복이 있는 일정이라 구글 쪽은 그대로 뒀어요. 구글의 시각은 시간표에 따로 보여요.</div> : null}
    <div className="rw"><span>걸리는 시간</span><span className="sp" /><Long min={t.min} onLen={(n) => a.len(t, n)} /></div>
    <div className="two"><button className="btn" onClick={() => { a.later(t); after?.() }}>{a.laterText}</button>{t.calUrl ? <a className="btn" href={t.calUrl} target="_blank" rel="noreferrer">캘린더에서 열기</a> : null}</div>
    <button className="btn danger" onClick={() => { a.unplace(t); after?.() }}>시간 빼기{!t.cal ? '' : t.calKeep ? ' · 구글 일정은 남아요' : ' · 캘린더에서도 빼요'}</button>
  </div>
}

/** 시간표 위의 알림 — 고를 것이 있을 때만 선다. 급한 것(묻기 · 끊김 · 못 넣음)이 위 */
export function Asks({ a, login }: { a: Acts; login: Login }) {
  const { c, d } = a; const { cal } = d, [later, setLater] = useState(() => { try { return localStorage.getItem('fb:gc-later') === '1' } catch { return false } })
  const box = (k: string, text: string, sub: string, btns: ReactNode, tone = '') => <div key={k} className={`td-ask ${tone}`} data-k={k.split(':')[0]} role="status"><span className="b"><b>{text}</b>{sub ? <span>{sub}</span> : null}</span>{btns}</div>
  const out: ReactNode[] = []
  if (cal.held) out.push(box('held', `할 일에서 사라진 ${cal.held}개를 캘린더에서도 뺄까요?`, '한꺼번에 많이 사라져서 먼저 여쭤봐요', <><button className="btn sm" onClick={() => void c.act({ act: 'cal-held', remove: true })}>빼기</button><button className="btn ghost sm" onClick={() => void c.act({ act: 'cal-held', remove: false })}>남기기</button></>, 'warn'))
  if (cal.via === 'google' && (cal.out || cal.login?.need)) { if (!cal.login?.wait) out.push(box('auth', '구글 로그인이 풀렸어요', cal.login?.err ?? '정한 시각은 그대로 있어요. 다시 로그인하면 이어서 들어가요', <button className="btn sm" disabled={login.busy} onClick={login.go}>다시 로그인</button>, 'warn')) }
  else if (cal.out) out.push(box('auth', '구글 로그인이 풀려서 잠깐 멈췄어요', `시각은 여기 그대로 있어요. 메인 터미널에서 gog auth add ${cal.account ?? ''} 로 로그인한 뒤 눌러 주세요`, <button className="btn sm" onClick={() => void c.act({ act: 'cal-retry' })}>다시 잇기</button>, 'warn'))
  else if (cal.late) out.push(box('late', `구글 캘린더에 ${cal.late}개가 아직 안 들어갔어요`, '이어지면 저절로 다시 해요', <button className="btn sm" onClick={() => void c.act({ act: 'cal-retry' })}>다시 넣기</button>, 'warn'))
  const x = c.clash && c.clash.day === d.day ? d.todos.find((t) => keyOf(t) === c.clash!.key && t.at === c.clash!.at && !t.done) : undefined, name = x ? clashOf(d.todos, d.cal.events, { ...x, at: x.at! }) : ''
  if (x && name) { const f = nearFree(busyOf(d.todos, d.cal.events, x), x.at!, x.min, x.at! >= a.now ? a.now : 0); out.push(box('clash', `«${name}» 과 겹쳐요`, `${x.title} · ${hm(x.at!)}–${hm(x.at! + x.min)}`, <>{f !== null ? <button className="btn sm" onClick={() => void a.place(x, f)}>{hm(f)} 로</button> : null}<button className="btn ghost sm" onClick={() => c.setClash(null)}>그대로</button></>)) }
  for (const n of (cal.news ?? []).slice(-2).reverse()) {
    const day = (s: { day: string }) => (s.day === d.day ? '' : `${dueText(s.day)} `); const moved = n.now && (n.now.at !== n.was.at || n.now.day !== n.was.day)
    out.push(box(`news:${n.id}`, !n.now ? '구글에서 지운 시간을 여기서도 뺐어요' : moved ? `구글에서 ${day(n.now)}${hm(n.now.at)} 로 옮긴 일을 맞췄어요` : `구글에서 ${minText(n.now.min)}으로 바꾼 일을 맞췄어요`, `${n.title} · 전에는 ${day(n.was)}${hm(n.was.at)}${n.now && !moved ? ` · ${minText(n.was.min)}` : ''}${n.now ? '' : ' · 할 일은 남아 있어요'}`,
      <><button className="btn sm" onClick={() => void c.act({ act: 'cal-undo', id: n.id })}>되돌리기</button><button className="btn ghost sm" onClick={() => void c.act({ act: 'cal-seen', id: n.id })}>확인</button></>))
  }
  // GC · 옛 방식으로 이어 쓰는 중 — 한 번 권하고, 미루면 다시 안 묻는다(캘린더 창에 남아 있다)
  if (cal.via === 'gog' && cal.login?.can && !cal.login.wait && !cal.by && !later && !out.length) out.push(box('direct', '구글에 직접 이으면 일정도 여기서 고쳐요', cal.login.err ?? '캘린더마다 따로 볼 수도 있어요. 지금까지 넣은 시간은 그대로 이어져요', <><button className="btn sm" disabled={login.busy} onClick={login.go}>구글 로그인</button><button className="btn ghost sm" onClick={() => { setLater(true); try { localStorage.setItem('fb:gc-later', '1') } catch { /* 꽉 찬 저장소 */ } }}>나중에</button></>))
  return out.length ? <div className="td-asks">{out}</div> : null
}

/** 구글 캘린더 한 줄 — 처음에는 꺼져 있다. 사람이 눌러야 읽고, 그 뒤로 시각을 정한 할 일을 적는다 */
export function CalLine({ a, say, end, login }: { a: Acts; say: Say; /** 줄 오른쪽 끝에 서는 것 */ end?: ReactNode; login: Login }) {
  const { cal } = a.d; const [pop, setPop] = useState<{ at: Anchor; list: string[] | null } | null>(null); const [busy, setBusy] = useState(false)
  const row = end ? <div className="td-cal"><span className="sp" />{end}</div> : null
  // GC · 브라우저에서 로그인하는 동안 — 여기서 기다리고, 그만둘 수 있다
  if (cal.login?.wait) return <><div className="td-cal off"><span>브라우저에서 구글 로그인을 기다리고 있어요.</span>{login.paste ? <button className="btn sm" onClick={login.paste}>주소 붙여 넣기</button> : null}<button className="btn ghost sm" onClick={login.stop}>그만두기</button></div>{row}</>
  if (cal.via === 'google' && (cal.login?.need || cal.out)) return row   // 풀린 것은 `Asks` 가 한 번만 말한다
  if (cal.state === 'off' && cal.login?.can) return <><div className="td-cal off"><span>{cal.login.err ? <b>{cal.login.err}</b> : '구글 캘린더를 이으면 일정이 여기 같이 보이고, 시각을 정한 할 일이 캘린더에도 들어가요.'}</span><button className="btn sm" disabled={login.busy} onClick={login.go}>{login.busy ? '여는 중' : cal.login.err ? '다시 하기' : '구글 로그인'}</button></div>{row}</>
  if (cal.state === 'none') return end ? <div className="td-cal"><span className="sp" />{end}</div> : null
  const link = async (el: HTMLElement) => {
    const at = anchorOf(el); setBusy(true)
    try {
      const r = await api<{ accounts: string[]; error?: string }>('/today/cal')
      if (!r.accounts.length) say(r.error ?? '메인에 로그인된 구글 계정이 없어요')
      else setPop({ at, list: r.accounts })
    } catch (e) { say(errText('계정을 못 읽었어요', e)) } finally { setBusy(false) }
  }
  if (cal.state === 'off') return <><div className="td-cal off"><span>구글 캘린더를 이으면 일정이 여기 같이 보이고, 시각을 정한 할 일이 캘린더에도 적혀요.</span><button className="btn sm" disabled={busy} onClick={(e) => void link(e.currentTarget)}>{busy ? '찾는 중' : '이어 주기'}</button>
    {pop?.list ? <Float at={pop.at} onClose={() => setPop(null)} width={240}><div className="h">어느 계정의 캘린더를 볼까요?</div>{pop.list.map((x) => <button key={x} onClick={() => { setPop(null); void a.c.act({ act: 'cal', on: true, account: x }) }}>{x}</button>)}</Float> : null}</div>{end ? <div className="td-cal"><span className="sp" />{end}</div> : null}</>
  return <div className="td-cal"><button className={`st ${cal.out ? 'ok' : cal.state}`} onClick={(e) => setPop({ at: anchorOf(e.currentTarget), list: null })}>{cal.state === 'wait' ? '구글 일정 읽는 중' : cal.out ? '구글 캘린더' : cal.state === 'err' ? cal.error ?? '일정을 못 읽었어요' : cal.by ? `구글 캘린더 · 시간 칸은 ${cal.by} 에서 맞춰요` : '구글 캘린더 이어짐'}</button>
    {cal.state === 'err' && !cal.out ? <button className="btn sm" onClick={() => void a.c.act({ act: 'cal-refresh' })}>다시 읽기</button> : null}
    {pop ? <CalPop a={a} at={pop.at} login={login} onClose={() => setPop(null)} /> : null}{end ? <><span className="sp" />{end}</> : null}</div>
}


/** TD · 줄에 서는 표시 — 내용 · 링크 · 첨부가 들었는지 */
export function Marks({ t, size = 12 }: { t: Pick<TaskRow, 'has'>; size?: number }) {
  const h = t.has; if (!h || !(h.text || h.links || h.files)) return null
  const say = [h.text ? '내용' : '', h.links ? `링크 ${h.links}` : '', h.files ? `첨부 ${h.files}` : ''].filter(Boolean).join(' · ')
  return <span className="mk" role="img" title={say} aria-label={say}>{h.text ? <Icon n="doc" size={size} /> : null}{h.links ? <Icon n="link" size={size} /> : null}{h.files ? <Icon n="att" size={size} /> : null}</span>
}
/** RP · 반복 — 줄에는 짧게 적는다 */
export function Rep({ rule, size = 12 }: { rule?: string; size?: number }) { return rule ? <span className="mk-r" title={`${ruleText(rule, true)} 반복`}><Icon n="loop" size={size} />{ruleText(rule)}</span> : null }
export function Tags({ t }: { t: Pick<TaskRow, 'tags' | 'flag'> }) { return <>{t.tags?.slice(0, 2).map((g) => <span key={g} className="mk-t">{g}</span>)}{t.tags && t.tags.length > 2 ? <span className="mk-t">+{t.tags.length - 2}</span> : null}{t.flag ? <span className="mk-i" role="img" title="중요" aria-label="중요"><Icon n="imp" size={14} /></span> : null}</> }
