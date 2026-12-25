import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { ApiError, api } from './api'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Modal } from './Modal'
import { errText } from './errText'
import { focusAct, reopenPick, useNow } from './Focus'
import { NotePane, NoteState, dayTitle, type NoteCtl } from './Note'
import type { Say } from './Sheets'
import { Asks, CalLine, Cs, Due, FolderPop, Sec, SlotCtl, Slots, calOn, goOf, keyOf, makeActs, minText, useMinute, useUndo, useUndoKey, type Acts, type Ctl, type Go } from './dayParts'
import { GapBtns, TimeGrid, dragProps, useDrop, useGap } from './TimeGrid'
import { DEFAULT_MIN, INBOX_ID, hm, leftCount, looseOf, nowTodo, timedOf, type CalEvent, type DayProposal, type DayTodo, type TodayData } from '../core/day'
import { dueText } from '../core/due'
import { FOCUS_MS, REST_MS, clock, leftMs } from '../core/focus'
import { tickAmount, type HabitView } from '../core/habit'
import type { BoardItem } from '../core/home'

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
}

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
      const r = await api<{ today: TodayData; note: string; key?: string }>('/today', { body })
      gen.current++; setD(r.today); setErr('')
      return { note: r.note, key: r.key }
    } catch (e) {
      const t = e instanceof ApiError ? (e.data as { today?: TodayData } | undefined)?.today : undefined
      if (t) { gen.current++; setD(t) }
      say(e instanceof ApiError ? e.message : errText('못 바꿨어요', e)); return null
    }
  }
  const send = async (h: Held): Promise<string> => {
    if (h.day) { await api('/note', { body: { act: 'add', day: h.day, text: h.text, qid: h.qid } }); return '오늘 노트에 적었어요' }
    const r = await api<{ today: TodayData; note: string }>('/today', { body: { act: 'add', qid: h.qid, text: h.text, to: h.to, ...(h.def ? { ...h.def, list: true } : {}) } }); gen.current++; setD(r.today); return r.note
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
  const { did, undo, clash, setClash } = useUndo(d?.todos, say)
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
/** 레일 맨 위 줄 — 남은 일 수. 집중 중이면 주황 시계 */
export function TodayRail({ on, open, left }: { on: boolean; open: () => void; left: number }) {
  const { s } = useStore(); const f = s.focus ?? null; const now = useNow(f?.phase === 'focus')
  return <button className={`nav td-nav ${on ? 'on' : ''}`} onClick={open} aria-current={on ? 'page' : undefined}><Icon n="sun" size={14} /><span>오늘</span>
    {f?.phase === 'focus' ? <span className="bd fc">{clock(leftMs(f, now))}</span> : left ? <span className="bd">{left}</span> : null}</button>
}

/** «오늘» 의 하루 — 적기까지 안다 */
type TActs = Acts & { c: TodayCtl }
const actsOf = (c: TodayCtl, d: TodayData, now: number, go: Go, say: Say): TActs => makeActs(c, d, now, go, say) as TActs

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

// ───────── 시간표 ─────────
/** 폰의 «오늘» — 지금부터 세 시간. 하루 전체는 «할 일» 의 시간표가 보여 준다 */
function Near({ a, say, onWhole }: { a: Acts; say: Say; onWhole: () => void }) {
  const { d } = a, gap = useGap(true); const from = Math.min(Math.floor(a.now / 60) * 60, 24 * 60 - 180), later = [...timedOf(d.todos).map((t) => t.at!), ...d.cal.events.filter((e) => !e.allDay).map((e) => e.from)].filter((m) => m >= from + 180).length
  const days = d.cal.events.filter((e) => e.allDay)
  return <>
    <Sec title="시간표"><button className="btn ghost" onClick={onWhole}>하루 전체{later ? ` · 뒤에 ${later}개` : ''}</button></Sec>
    <CalLine a={a} say={say} />
    <Asks a={a} />
    {days.length ? <div className="td-days">{days.map((e) => <button key={e.id} className="el" onClick={() => a.c.setSel(`e:${e.id}`)} title={e.title}>{e.title}</button>)}</div> : null}
    <TimeGrid days={[a]} gap={gap} phone near={{ from, to: from + 180 }} menu={false} />
  </>
}
function Whole({ a, say, side }: { a: TActs; say: Say; side: boolean }) {
  const gap = useGap()
  return <><CalLine a={a} say={say} end={<GapBtns g={gap} />} /><Asks a={a} />
    <TimeGrid days={[a]} gap={gap} menu={side} onAdd={(text, day, at) => void a.c.add(text, INBOX_ID, undefined, { day, at })} /></>
}

// ───────── 시간을 안 정한 일 ─────────
const PEEK = 8
function Loose({ a, phone, onInbox }: { a: TActs; phone?: boolean; onInbox: () => void }) {
  const list = looseOf(a.d.todos); const [all, setAll] = useState(false); const [pop, setPop] = useState<{ at: Anchor; t: DayTodo } | null>(null)
  const shown = all ? list : list.slice(0, PEEK)
  // CS · 시간표의 칸을 여기로 끌어내리면 시각이 빠진다
  const dr = useDrop((t) => a.unplace(t), (t) => t.at !== undefined)
  return <div className={`td-loose ${dr.over ? 'drop' : ''}`} {...dr.props}>
    <Sec title="시간을 안 정한 일" n={leftCount(list)}>{a.d.inbox ? <button className="btn ghost sm" onClick={onInbox} title="날짜와 폴더를 아직 안 정한 일">인박스 {a.d.inbox}</button> : null}</Sec>
    {shown.map((t) => <div key={`${t.botId}:${t.line}`} className={`td-it ${a.c.sel === keyOf(t) ? 'on' : ''} ${t.done ? 'fin' : ''}`} data-bot={t.botId} {...dragProps(t, phone || t.done)}>
      <label className="hit"><input type="checkbox" className="chk" checked={t.done} onChange={() => a.done(t)} aria-label={`«${t.title}» 끝냄`} /></label>
      <button className="b" onClick={() => a.c.setSel(keyOf(t))}><span className="n el">{t.title}</span><span className="f el">{t.folder}</span></button>
      <Due due={t.due} /><span className="x">{minText(t.min)}</span>
      {phone || t.done ? null : <button className="btn sm td-go" onClick={(e) => setPop({ at: anchorOf(e.currentTarget, { right: true }), t })}>시간 잡기</button>}
    </div>)}
    {list.length > PEEK ? <button className="td-more" onClick={() => setAll(!all)}>{all ? '접기' : `더 보기 ${list.length - PEEK}`}</button> : null}
    {pop ? <Float at={pop.at} onClose={() => setPop(null)} className="menu td-pop" width={268}><Slots a={a} t={pop.t} after={() => setPop(null)} /></Float> : null}
    {dr.over ? <div className="td-none">여기에 놓으면 시간을 빼요</div> : null}
  </div>
}

/** 할 일 적기 — 적는 동안 폴더마다의 열린 일에서 같은 말을 찾아 «오늘로» 올릴 수 있다 */
function AddBox({ a, phone, off }: { a: TActs; phone?: boolean; off: boolean }) {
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
      <div className="bt">{slots ? null : <button className="btn" onClick={() => setSlots(true)}>{t.at !== undefined ? '시간 바꾸기' : '시간 잡기'}</button>}{ctl && !slots ? null : <button className="btn" onClick={() => { a.later(t); after?.() }}>{a.laterText}</button>}<button className="btn" onClick={() => { a.done(t); after?.() }}>끝냄</button>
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
  const a = actsOf(c, d, now, go, say); const { t, e } = picked(d, c.sel)
  return t ? <Detail a={a} t={t} go={go} openDoc={openDoc} /> : e ? <EventDetail e={e} /> : <div className="td-none">할 일이나 일정을 누르면 여기에 자세히 보여요.</div>
}
// ───────── 화면 ─────────
export interface TodayViewP {
  c: TodayCtl; n: NoteCtl; go: Go; say: Say; phone?: boolean
  /** 오른쪽 칸이 서 있는가 — 없으면 고른 일을 창으로 연다 */
  side: boolean
  onList?: () => void
  /** «할 일» 화면으로 — 목록을 주면 그 목록, `time` 이면 시간표로 */
  onTodo: (list?: string, time?: boolean) => void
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
  const head = <div className="hdr td-h">{p.onList ? <button className={phone ? 'rb glassb' : 'ib'} onClick={p.onList} title="목록" aria-label="목록"><Icon n="list" size={phone ? 20 : 14} /></button> : null}<span className="ttl">오늘</span><span className="dd">{d ? dayTitle(d.day) : ''}</span><span className="sp" /><button className="btn ghost sm" onClick={() => p.onTodo()}>모든 할 일</button>{find}</div>
  return <div className={`col today ${phone ? 'ph' : ''}`} data-today={d?.day ?? ''}>
    {head}
    {off || held ? <div className="td-off" role="status"><b>{off ? '연결이 끊겼어요' : '보내는 중이에요'}</b> — {held ? `적어 둔 ${held}개는 이어지면 보내요` : `적은 것은 ${phone ? '폰' : '여기'}에 두었다가 이어지면 보내요`}</div> : null}
    {d ? <TodayBody p={p} d={d} now={now} off={off} folded={folded} /> : <div className="empty" style={{ flex: 1 }}><div>{c.err === 'old' ? '«오늘»은 메인의 앱이 새 판이어야 보여요. 메인에서 왼쪽 아래 버전을 눌러 주세요.' : c.err || '오늘을 읽는 중…'}</div></div>}
  </div>
}
function TodayBody({ p, d, now, off, folded }: { p: TodayViewP; d: TodayData; now: number; off: boolean; folded: boolean }) {
  const { c, n, go, say, phone, openDoc } = p; const a = actsOf(c, d, now, go, say)
  const { t, e } = picked(d, c.sel); const close = () => c.setSel('')
  /** 두 칸의 경계 — 기기마다 기억한다 */
  const [lw, setLwS] = useState(() => { try { return Number(localStorage.getItem('fb:day-split')) || 52 } catch { return 52 } }); const setLw = (v: number) => { setLwS(v); try { localStorage.setItem('fb:day-split', String(v)) } catch { /* */ } }
  const split = (ev: React.PointerEvent) => { const el = ev.currentTarget as HTMLElement, r = el.parentElement!.getBoundingClientRect(); ev.preventDefault(); el.setPointerCapture(ev.pointerId); const move = (x: PointerEvent) => setLw(Math.round(Math.min(68, Math.max(32, ((x.clientX - r.left) / r.width) * 100)))); const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }; el.addEventListener('pointermove', move); el.addEventListener('pointerup', up) }
  useUndoKey(c.undo, say)
  // 고른 일이 사라졌으면(끝내고 내려감 · 다른 데서 지움) 고른 표시도 걷는다
  useEffect(() => { if (c.sel && !t && !e) c.setSel('') }, [d]) // eslint-disable-line react-hooks/exhaustive-deps
  const rest = <><Loose a={a} phone={phone} onInbox={() => p.onTodo('inbox')} />{phone ? null : <AddBox a={a} off={off} />}<Habits a={a} phone={phone} say={say} openFile={() => openDoc('orch', '.folderbot/habits.md')} /><Proposals a={a} /></>
  const top = <><NowCard a={a} phone={phone} go={go} />{p.side ? null : <button className="nt-row" onClick={() => n.setScreen(true)}><Icon n="doc" size={phone ? 18 : 14} /><span className="b"><b>오늘 노트</b><span className="el">{n.peek || '떠오른 것을 적어 두세요'}</span></span><Icon n="chev" size={phone ? 16 : 12} /></button>}</>
  return <>
    {/* TS · 맥은 두 칸이 저마다 굴러간다 — 시간표는 창 아래까지 닿고, 오른쪽 목록이 길어도 시간표가 따라 올라가지 않는다 */}
    {phone ? <div className="td-scr"><div className="td-n">{top}</div><div className="td-l"><Near a={a} say={say} onWhole={() => p.onTodo('today', true)} /></div><div className="td-r">{rest}</div></div>
      : <div className="td-two" style={{ '--tdl': `${lw}%` } as React.CSSProperties}><div className="td-l"><Whole a={a} say={say} side={p.side} /></div><i className="td-div" onPointerDown={split} onDoubleClick={() => setLw(52)} title="끌어서 너비 바꾸기" /><div className="td-r"><div className="td-n">{top}</div>{rest}</div></div>}
    {phone ? <AddBox a={a} phone off={off} /> : null}
    {!p.side && !folded && (t || e) ? <Modal size="s" cls="td-sheet" title="고른 일" onClose={close}>{t ? <Detail a={a} t={t} go={go} openDoc={openDoc} phone={phone} after={close} sheet /> : <EventDetail e={e!} />}</Modal> : null}
  </>
}
