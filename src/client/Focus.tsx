import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from './store'
import { api, ApiError } from './api'
import { Modal } from './Modal'
import { Icon } from './FolderBot'
import { player } from './focusSound'
import { FocusSet, LenPick, TickPick, useFocusCfg } from './FocusSet'
import { MAX_MIN, clock, leftMs, overMs, spanMs, spentOf, type FocusChoice, type FocusLast, type FocusTimer } from '../core/focus'
import { INBOX_ID, type TodayData } from '../core/day'
import { plainTitle } from '../core/docTodo'
import type { Bot, NotifyEvent, TodoItem } from '../core/types'
import type { Say } from './Sheets'

/**
 * 포커스 모드 화면 (FT 2026-12-18 1판 → FM 2026-12-27)
 * Dave: *«핵심은 지금 내가 무엇에 집중하고 있는지 명확하게 알려주는 거야 … 다른 폴더봇으로 이동하거나 할 때마다 지금 집중하고 있는 작업이 무엇인지 계속 리마인드»*
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-27_습관-포커스-시안`.
 *
 * - `useFocusMode` — App 이 한 번 부른다. 폴더로 가는 길(`go`)의 문지기(`gate`)와 들르기를 든다. 1초마다 도는 것은 아래 부품들이 따로 센다(App 전체를 다시 그리지 않는다)
 * - `FocusBar` — 어느 화면에서나 맨 위 한 줄. `FocusHost` — 되묻는 카드 · 끝 카드 · 시작 창 · 설정 창 · 소리
 * - 폰은 시작하지 않고 묻는 창도 소리도 없다. 줄에서 보고 멈추고, 끝날 때 고른다
 * 상태는 호스트가 든다 — 화면은 받아 그리고 1초마다 시계만 다시 센다.
 */
type Go = (botId: string, sid?: string) => void
const START = 'fb:focus-start', SET = 'fb:focus-set', PICK = 'fb:focuspick'
export interface StartSeed { title?: string; botId?: string; line?: number }
/** 시작 창 · 설정 창은 App 한 곳에 있다 — 어디서든 이것으로 연다 */
export const openFocusStart = (d: StartSeed = {}): void => { window.dispatchEvent(new CustomEvent(START, { detail: d })) }
export const openFocusSet = (): void => { window.dispatchEvent(new Event(SET)) }
export const reopenPick = (): void => { window.dispatchEvent(new Event(PICK)) }
/** DY · Inbox 의 일은 봇이 없는 폴더라 오케스트레이터에게 간다 */
const homeOf = (id: string): string => (id === INBOX_ID ? 'orch' : id)

/** 소리를 내는 화면을 가리는 이름 — 창마다 하나 */
export const screenId = (() => { let id = ''; return (): string => { if (id) return id; try { id = sessionStorage.getItem('fb:cid') ?? '' } catch { /* */ } if (!id) { id = `c${Math.random().toString(36).slice(2, 12)}`; try { sessionStorage.setItem('fb:cid', id) } catch { /* */ } } return id } })()

/** 1초마다 다시 그린다 — 타이머가 돌 때만 */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (!on) return; setNow(Date.now()); const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [on])
  return now
}
type FocusAns = { focus: FocusTimer | null; min?: number; note?: string; ticked?: boolean; memo?: string }
export async function focusAct(body: Record<string, unknown>, say?: (m: string) => void): Promise<FocusAns | null> {
  try { return await api<FocusAns>('/focus', { body }) }
  catch (e) { say?.(e instanceof ApiError || e instanceof Error ? e.message : '포커스 모드 요청이 실패했어요'); return null }
}
let muted = false
const MUTE = 'fb:focus-mute'
const setMuted = (v: boolean): void => { if (muted === v) return; muted = v; window.dispatchEvent(new Event(MUTE)) }
function useMuted(): boolean { const [m, set] = useState(muted); useEffect(() => { const on = () => set(muted); on(); window.addEventListener(MUTE, on); return () => window.removeEventListener(MUTE, on) }, []); return m }

/** 시작 — 맥에서만(폰은 단추가 없다). 누른 이 화면이 소리를 낸다 */
async function begin(body: Record<string, unknown>, say: (m: string) => void): Promise<FocusTimer | null> {
  player.wake(); setMuted(false)
  const r = await focusAct({ act: 'start', tier: 'desktop', ear: screenId(), ...body }, say)
  return r?.focus ?? null
}
/** 할 일 줄에서 바로 시작 — 시작하면 그 폴더로 간다 */
export async function startFocus(bot: Pick<Bot, 'id'>, t: Pick<TodoItem, 'line' | 'title'> & { rel?: string }, go: Go, say: (m: string) => void): Promise<void> {
  const f = await begin({ botId: bot.id, line: t.line, title: t.title, ...(t.rel ? { rel: t.rel } : {}) }, say); if (f) go(homeOf(bot.id))
}
/** 습관으로 시작 — 이어진 폴더가 있으면 그 폴더로 */
export async function startHabit(key: string, go: Go, say: (m: string) => void, len?: number): Promise<void> {
  const f = await begin({ habit: key, ...(len ? { len } : {}) }, say); if (f && f.botId !== INBOX_ID) go(f.botId)
}
/** 알림에서 시작했다 — 누른 이 화면이 소리를 맡고 그 폴더로 간다 */
export async function enterFocus(go: Go): Promise<void> { setMuted(false); const r = await focusAct({ act: 'ear', id: screenId() }); if (r?.focus?.phase === 'focus') go(homeOf(r.focus.botId)) }
/** 시작 단추를 보일까 — 집중하는 동안은 숨긴다(한 번에 하나) */
export function useFocusIdle(): boolean { const { s } = useStore(); return s.focus?.phase !== 'focus' }

/**
 * FA · 할 일마다 서는 시작 단추 (2026-12-31 Dave «25분 집중은 모든 할일에서 포커스 모드를 시작할 수 있어야 해»). 플래너의 줄 · 상세 창 · 시간표 메뉴 · 폴더의 할 일이 이것 하나를 쓴다.
 * 집중하는 동안은 스스로 숨는다. 폰에서는 부르는 쪽이 세우지 않는다(집중은 맥에서 시작한다).
 */
export function FocusGo({ start, cls = 'btn sm', text }: { start: () => void; cls?: string; /** 글자를 단다 — 없으면 아이콘만 */ text?: boolean }) {
  const { s } = useStore(), name = `${s.focusCfg.len}분 집중`; if (s.focus?.phase === 'focus') return null
  return <button type="button" className={cls} data-focus-go {...(text ? {} : { title: name, 'aria-label': name })} onClick={start}><Icon n="play" size={12} />{text ? name : null}</button>
}

function useName(): (id: string) => string {
  const { s } = useStore()
  return (id) => { const b = s.bots.find((x) => x.id === id); return b ? (b.orchestrator ? '오케스트레이터' : b.displayName || b.name) : id === INBOX_ID ? '프로젝트 없음' : id === 'orch' ? '오케스트레이터' : '' }
}

// ───────── 문지기 ─────────
interface Ask { to: string; run: () => void; /** 들르는 시간이 지났다 */ late?: boolean }
interface Visit { to: string; until: number }
export interface FocusMode {
  f: FocusTimer | null; home: string; at: string; away: boolean
  ask: Ask | null; setAsk: (a: Ask | null) => void; visit: Visit | null; setVisit: (v: Visit | null) => void
  gate: (to: string, run: () => void) => void; back: () => void; go: Go
}
/**
 * `at` 은 지금 보고 있는 폴더(플래너는 오케스트레이터 자리). `go` 는 문지기를 안 거치는 원래 길, `drop` 은 묻는 동안 걸어 둔 일(문서 열기 등)을 걷는다.
 * 묻는 때 — 집중하는 중 · 다른 폴더로 갈 때 · «조용히» 가 아닐 때 · 폰이 아닐 때. 들르기로 한 폴더는 그 시간 안에는 다시 묻지 않는다.
 */
export function useFocusMode({ at, go, phone, drop }: { at: string; go: Go; phone: boolean; drop: () => void }): FocusMode {
  const { s } = useStore(); const f = s.focus, home = f ? homeOf(f.botId) : ''
  const [ask, setAsk] = useState<Ask | null>(null), [visit, setVisit] = useState<Visit | null>(null)
  const on = f?.phase === 'focus', away = on && !!at && at !== home
  useEffect(() => { if (at === home) setVisit(null) }, [at, home])
  useEffect(() => { if (!on) { setAsk(null); setVisit(null) } }, [on])
  const gate = (to: string, run: () => void) => {
    if (!on || phone || s.focusCfg.ask === 'soft' || to === home || to === at || (visit?.to === to && visit.until > Date.now())) { run(); return }
    setAsk({ to, run })
  }
  const back = () => { setAsk(null); setVisit(null); drop(); if (f && at !== home) go(home) }
  return { f, home, at, away, ask, setAsk, visit, setVisit, gate, back, go }
}

// ───────── 맨 위 한 줄 ─────────
export function FocusBar({ m, phone }: { m: FocusMode; phone: boolean }) {
  const { s } = useStore(); const { f } = m, name = useName(), quiet = useMuted()
  const run = !!f && f.phase !== 'pick' && !f.pausedAt, now = useNow(run), t = f?.pausedAt ?? now
  // «답이 왔어요» — 집중하는 폴더에서 돌던 세션이 내가 다른 데 있는 동안 끝났다
  const list = m.home ? s.sessionsByBot[m.home] : undefined, was = useRef<Set<string>>(new Set()), [reply, setReply] = useState(false)
  useEffect(() => { const live = new Set((list ?? []).filter((x) => x.state === 'running').map((x) => x.id)); if (m.away && (list ?? []).some((x) => was.current.has(x.id) && !live.has(x.id))) setReply(true); was.current = live }, [list, m.away])
  useEffect(() => { if (!m.away) setReply(false) }, [m.away])
  if (!f) return null
  const rest = f.phase === 'rest', pick = f.phase === 'pick', total = spanMs(f), over = f.rang ? overMs(f, now) : 0
  // 화면 시계가 호스트보다 조금 앞설 수 있다 — 전체 길이를 넘겨 «5:01» 로 보이지 않게 묶는다
  const left = Math.min(total, leftMs(f, now)), pct = pick || f.rang ? 100 : Math.min(100, Math.max(0, (1 - left / total) * 100))
  const ck = pick ? null : <span className="ck num" data-left={Math.ceil(left / 1000)} title={f.rang ? '정한 시간을 넘긴 만큼' : '남은 시간'}>{f.rang ? `+${clock(over)}` : clock(left)}</span>
  const size = phone ? 20 : 16
  const mute = phone || pick ? null : <button className="ib" onClick={() => { player.wake(); setMuted(!quiet); if (s.focusEar !== screenId()) void focusAct({ act: 'ear', id: screenId() }) }} title={quiet ? '소리 켜기' : '소리 끄기'} aria-label={quiet ? '소리 켜기' : '소리 끄기'}><Icon n={quiet ? 'mute' : 'snd'} size={size} /></button>
  const pause = f.phase === 'focus' ? <button className="ib" onClick={() => void focusAct({ act: f.pausedAt ? 'resume' : 'pause' })} title={f.pausedAt ? '이어서' : '잠깐 멈춤'} aria-label={f.pausedAt ? '이어서' : '잠깐 멈춤'}><Icon n={f.pausedAt ? 'play' : 'pause'} size={size} /></button> : null
  const lab = pick ? `${f.spentMin}분 집중했어요` : rest ? '쉬는 중' : f.pausedAt ? '잠깐 멈춤' : '지금은', stop = <button className="btn sm" onClick={() => void focusAct({ act: 'stop' })}>마치기</button>
  const again = s.focusLast && !pick ? <button className="btn ghost sm" onClick={reopenPick}>고르기</button> : null
  return <div className={`fo-bar k-${f.phase} ${phone ? 'ph' : ''}`} role="group" aria-label={rest ? '쉬는 중' : `${lab} ${plainTitle(f.title)}`} data-focus={f.phase} data-away={m.away ? '1' : undefined}>
    <span key={run ? Math.floor(t / 1000) : 0} className={`pt ${run && !rest ? 'bt' : ''}`} />
    {phone ? <button className="tx" onClick={() => m.go(m.home)}><span className="l">{lab}</span><span className="ti el">{rest ? '물 한 잔 마시고 오세요' : plainTitle(f.title)}</span></button>
      : rest ? <><span className="ti">쉬는 중</span><span className="fo el">{f.again ? `쉬고 나서 다시 · ${plainTitle(f.title)}` : '물 한 잔 마시고 오세요'}</span></>
        : <><span className="l">{lab}</span><button className="ti el" onClick={m.back} title="하던 폴더로 가기">{plainTitle(f.title)}</button><span className="fo el">{name(f.botId)}</span></>}
    {phone ? null : <span className="sp" />}
    {m.away && !phone ? <><span className="vis">{reply ? <><Icon n="chat" size={14} />답이 왔어요</> : m.visit && m.visit.to === m.at ? <>들르는 중 <span className="num">{clock(m.visit.until - now)}</span></> : null}</span><button className="btn sm primary" onClick={m.back}>돌아가기</button></> : null}
    {ck}{mute}{pause}
    {pick ? <button className="btn sm" onClick={reopenPick}>고르기</button> : rest ? <>{phone ? null : again}<button className="btn sm" onClick={() => void focusAct({ act: 'skiprest' })}>그만 쉬기</button></> : !phone || f.pausedAt ? stop : null}
    <span className="pg"><i style={{ width: `${pct}%` }} /></span>
  </div>
}
/** 레일의 집중하는 폴더 줄 — 남은 시간 */
export function FocusLeft() {
  const { s } = useStore(); const f = s.focus, now = useNow(f?.phase === 'focus' && !f.pausedAt)
  return f?.phase === 'focus' ? <span className="fo-left num">{f.rang ? `+${clock(overMs(f, now))}` : clock(Math.min(spanMs(f), leftMs(f, now)))}</span> : null
}

// ───────── 되묻기 ─────────
function AskCard({ m, say, note }: { m: FocusMode; say: Say; note: (text: string) => Promise<void> }) {
  const { s } = useStore(); const { f } = m, a = m.ask!, cfg = s.focusCfg, name = useName(), now = useNow(true)
  const [how, setHow] = useState<'' | 'memo' | 'visit' | 'switch'>(''), [v, setV] = useState(''), [busy, setBusy] = useState(false), first = useRef<HTMLButtonElement>(null)
  useEffect(() => { first.current?.focus() }, [])
  if (!f) return null
  const hard = cfg.ask === 'hard', why = v.trim()
  const pass = async (k: 'visit' | 'switch') => {
    if (busy) return
    if (k === 'visit') { m.setVisit({ to: a.to, until: Date.now() + cfg.visit * 60_000 }); m.setAsk(null); void focusAct({ act: 'visit', to: a.to, why }); a.run(); return }
    setBusy(true); const r = await focusAct({ act: 'switch', why }, say); setBusy(false); if (!r) return
    m.setAsk(null); m.setVisit(null); a.run(); openFocusStart({ botId: a.to, title: '' }); say(`${r.min ?? 0}분을 기록했어요. 새로 집중할 일을 적어 주세요`)
  }
  const choose = (k: 'memo' | 'visit' | 'switch') => { if (k === 'memo' || hard) { setV(''); setHow(k) } else void pass(k) }
  const send = async () => { if (!why || busy) return; if (how !== 'memo') { await pass(how as 'visit' | 'switch'); return } setBusy(true); await note(why); setBusy(false); m.back() }
  return <Modal size="s" cls="fo-ask" label="지금 집중하는 일" title={a.late ? `${cfg.visit}분이 지났어요. 지금 집중하는 일은` : '지금 집중하는 일'} onClose={m.back}>
    <h3>{plainTitle(f.title)}</h3>
    <span className="q num">{f.rang ? `정한 시간을 ${clock(overMs(f, now))} 넘겼어요` : `${clock(leftMs(f, now))} 남았어요`}</span>
    <button ref={first} className="btn primary" onClick={m.back}>돌아가기</button>
    {how ? <form className="ln" onSubmit={(e) => { e.preventDefault(); void send() }}>
      <input autoFocus key={how} className="sin" value={v} onChange={(e) => setV(e.target.value)} placeholder={how === 'memo' ? '떠오른 것 한 줄' : '왜 지금 가야 하나요?'} aria-label={how === 'memo' ? '떠오른 것 한 줄' : '왜 지금 가야 하나요?'} />
      <button className="btn" disabled={!why || busy}>{how === 'memo' ? '적고 돌아가기' : how === 'visit' ? '들르기' : '바꾸기'}</button></form>
      : <div className="o">
        <button onClick={() => choose('memo')}><Icon n="doc" size={16} />생각만 적어 두기<small className="el">할 일에 담고 돌아가요</small></button>
        <button onClick={() => choose('visit')}><Icon n="clock" size={16} />{a.late ? `${cfg.visit}분 더 있기` : `${cfg.visit}분만 들르기`}<small className="el">{name(a.to)}</small></button>
        <button disabled={busy} onClick={() => choose('switch')}><Icon n="loop" size={16} />하던 일 바꾸기<small className="el">지금까지 {spentOf(f, now)}분은 기록해요</small></button>
      </div>}
  </Modal>
}

// ───────── 끝났을 때 ─────────
const HELD = new Set<NotifyEvent['kind']>(['done', 'routine', 'awaiting'])
function EndCard({ last, phone, onClose, say, go }: { last: FocusLast; phone: boolean; onClose: () => void; say: Say; go: Go }) {
  const { s } = useStore(); const f = s.focus, name = useName(), [memo, setMemo] = useState(''), [busy, setBusy] = useState(false)
  const pick = async (k: FocusChoice) => {
    if (busy) return
    setBusy(true); const r = await focusAct({ act: 'pick', choice: k, memo: memo.trim(), tier: phone ? 'phone' : 'desktop' }, say); setBusy(false); if (!r) return
    say(k === 'again' ? (r.focus?.phase === 'focus' ? '같은 일로 다시 시작했어요' : '쉬고 나서 같은 일로 이어서 해요') : `${r.min ?? last.min}분을 기록${k === 'done' && r.ticked ? '하고 할 일을 끝냈어요' : '했어요'}${r.note ? ` · ${r.note}` : ''}`)
  }
  const news = s.notifications.filter((n) => HELD.has(n.kind) && n.botId !== last.botId && n.t >= last.from).slice(0, 4)
  const sub = `${plainTitle(last.title)}${last.habits?.length ? ` · ${last.habits.map((h) => `«${h}»`).join(' ')} 습관에도 더했어요` : ''}${phone && f?.phase === 'rest' ? ' · 지금은 쉬는 중' : ''}`
  const body = <>
    <div className="o">{([['done', '끝냈어요'], ['again', phone ? '쉬고 이어서' : '이어서'], ['stop', '여기까지']] as [FocusChoice, string][]).filter(([k]) => k !== 'again' || !phone || f).map(([k, t], i) => <button key={k} className={`btn ${i ? '' : 'primary'}`} data-choice={k} disabled={busy} onClick={() => void pick(k)}>{t}</button>)}</div>
    <input className="sin" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="어디까지 했나요? (적지 않아도 돼요)" aria-label="어디까지 했나요" />
    {phone ? null : <button className="btn ghost sm" disabled={busy} onClick={() => { player.wake(); void focusAct({ act: 'more', min: 5, tier: 'desktop' }, say) }}>5분 더 하기</button>}
    {news.length ? <div className="nw"><small>집중하는 동안 온 소식</small>{news.map((n) => <button key={n.id} onClick={() => { onClose(); go(n.botId, n.sessionId) }}><span className="el">{name(n.botId) || n.title}</span><small className="el">{n.body || n.title}</small></button>)}</div> : null}
  </>
  if (phone) return <Modal size="s" cls="fo-endp" grip title={`${last.min}분 집중했어요`} sub={sub} onClose={onClose}>{body}</Modal>
  return <section className="fo-end" role="dialog" aria-label="집중을 마쳤어요" data-focus-end><div className="h"><b>{last.min}분 집중했어요</b><button className="ib" onClick={onClose} title="닫기" aria-label="닫기"><Icon n="x" size={14} /></button></div><p>{sub}</p>{body}</section>
}

// ───────── 시작 창 ─────────
function StartWin({ seed, onClose, say, go }: { seed: StartSeed; onClose: () => void; say: Say; go: Go }) {
  const { s } = useStore(); const [cfg, put] = useFocusCfg(say), name = useName()
  const bots = s.bots.filter((b) => !b.orchestrator), first = seed.botId && seed.botId !== 'orch' ? seed.botId : INBOX_ID
  const [title, setTitle] = useState(seed.title ?? ''), [bot, setBot] = useState(first), [memo, setMemo] = useState(''), [busy, setBusy] = useState(false), ref = useRef<HTMLInputElement>(null)
  // 지난번에 «어디까지 했나요» 에 적은 것 — 같은 폴더의 같은 일이면 보여 준다
  useEffect(() => { const t = title.trim(); setMemo(''); if (!t) return; let live = true; const w = window.setTimeout(() => { void api<{ memo?: string }>(`/focus?botId=${encodeURIComponent(bot)}&title=${encodeURIComponent(t)}`).then((r) => { if (live) setMemo(r.memo ?? '') }).catch(() => undefined) }, 300); return () => { live = false; window.clearTimeout(w) } }, [title, bot])
  const start = async () => {
    const t = title.trim(); if (!t) { ref.current?.focus(); return } if (busy) return
    setBusy(true); const line = seed.line && t === seed.title && bot === first ? seed.line : 0
    const f = await begin({ botId: bot, line, title: t, len: cfg.len }, say); setBusy(false); if (f) { onClose(); go(homeOf(f.botId)) }
  }
  return <Modal size="s" cls="fo-start" title="포커스 모드" onClose={onClose} foot={<><button className="btn ghost" onClick={() => { onClose(); openFocusSet() }}>다른 설정</button><span className="sp" /><button className="btn primary" disabled={busy} onClick={() => void start()}><Icon n="play" size={12} />시작하기</button></>}>
    <form onSubmit={(e) => { e.preventDefault(); void start() }}>
      <label className="fl">무엇에 집중할까요?<input ref={ref} autoFocus className="sin big" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="할 일에 없는 것도 적어도 돼요" autoComplete="off" /></label>
      {memo ? <p className="mm">지난번에는 «{memo}» 까지 했어요</p> : null}
      <label className="fl">폴더<select className="ssel" value={bot} onChange={(e) => setBot(e.target.value)}><option value={INBOX_ID}>프로젝트 없음</option>{bots.map((b) => <option key={b.id} value={b.id}>{name(b.id)}</option>)}</select></label>
      <div className="fl">시간<div className="rw"><LenPick v={cfg.len} set={(len) => put({ len })} /></div></div>
      <div className="fl">소리<div className="rw"><TickPick cfg={cfg} put={put} /></div></div>
      <button type="submit" hidden />
    </form>
  </Modal>
}

// ───────── 소리 ─────────
const mic = (): Promise<boolean> => { const f = (window as unknown as { folderbotDesktop?: { mic?: () => Promise<boolean> } }).folderbotDesktop?.mic; return f ? f().catch(() => false) : Promise.resolve(false) }
/** 지금 화상 회의 시간인가 — 캘린더에 회의 링크가 있는 일정만 본다 */
const inCall = (d: TodayData | null | undefined, now: number): boolean => { const x = new Date(now), m = x.getHours() * 60 + x.getMinutes(); return !!d?.cal.events.some((e) => e.call && !e.allDay && m >= e.from && m < e.to) }
/**
 * 소리는 화면 하나에서만 난다 — 시작을 누른 화면, 그 뒤로는 마지막에 만진 화면(`focusEar`). 폰은 내지 않는다.
 * 회의 시간과 마이크를 쓰는 동안(받아쓰기 · 통화)에는 저절로 쉰다. 시각은 1초마다 보고, 째깍은 소리 장치의 시계로 미리 건다.
 */
function useFocusSound(phone: boolean, today: TodayData | null | undefined): void {
  const { s } = useStore(); const f = s.focus, cfg = s.focusCfg, quiet = useMuted(), me = screenId(), mine = !phone && s.focusEar === me
  const [talk, setTalk] = useState(false), [hush, setHush] = useState(false), prev = useRef<FocusTimer | null>(null), sec = useRef<{ k: number; left: number; ran: number } | null>(null)
  // 끝날 때가 지나도 메인에서 소식이 없으면(연결이 끊겼다) 스스로 멈춘다. «계속 세기» 는 세 시간까지 이어 센다
  const [late, setLate] = useState(false)
  useEffect(() => {
    setLate(false); if (!f || f.phase === 'pick' || f.pausedAt) return
    const end = f.phase === 'focus' && cfg.end === 'count' ? f.startedAt + f.paused + MAX_MIN * 60_000 : f.endsAt, t = window.setTimeout(() => setLate(true), Math.max(0, end - Date.now()) + 15_000); return () => window.clearTimeout(t)
  }, [f, cfg.end])
  const live = !!f && f.phase !== 'pick' && !f.pausedAt && !late
  useEffect(() => {
    if (phone || !f || mine) return
    const take = () => { player.wake(); void focusAct({ act: 'ear', id: me }) }
    window.addEventListener('pointerdown', take, { once: true }); window.addEventListener('keydown', take, { once: true })
    return () => { window.removeEventListener('pointerdown', take); window.removeEventListener('keydown', take) }
  }, [phone, !!f, mine])   // eslint-disable-line react-hooks/exhaustive-deps
  const on = mine && live && !quiet, td = useRef(today); td.current = today
  useEffect(() => {
    if (!on) { setTalk(false); return }
    let ok = true; const look = () => void mic().then((v) => { if (ok) setTalk(v || inCall(td.current, Date.now())) })
    look(); const t = window.setInterval(look, 10_000); return () => { ok = false; window.clearInterval(t) }
  }, [on])
  useEffect(() => { player.vol(cfg.vol) }, [cfg.vol, on])
  const open = on && !talk
  useEffect(() => { player.set(open && !hush ? (f!.phase === 'focus' ? cfg.tick : cfg.restS) : null); player.vol(cfg.vol) }, [open, hush, f?.phase, cfg.tick, cfg.restS])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { player.set(null); player.stop() }, [])
  // 저절로 끝난 순간 — 사람이 [마치기] 를 누른 것과 가른다. 징이 울린 뒤 쉬는 소리가 시작한다
  useEffect(() => {
    const p = prev.current; prev.current = f; if (!p || !mine || quiet || talk) return
    const due = !p.pausedAt && p.phase !== 'pick' && Math.abs(p.endsAt - Date.now()) < 30_000 && p.endsAt <= Date.now() + 1500
    if (!due) return
    if (p.phase === 'focus' && (f?.phase !== 'focus' || (f.rang && !p.rang))) { player.vol(cfg.vol); player.end(cfg.fin); if (f?.phase === 'rest') setHush(true) }
    else if (p.phase === 'rest' && f?.phase !== 'rest') { player.vol(cfg.vol); player.once('nudge') }
  }, [f])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!hush) return; const t = window.setTimeout(() => setHush(false), 1600); return () => window.clearTimeout(t) }, [hush])
  useEffect(() => {
    if (!open || f?.phase !== 'focus' || f.rang) { sec.current = null; return }
    const look = () => {
      const now = Date.now(), x = { k: f.startedAt, left: leftMs(f, now), ran: now - f.startedAt - f.paused }, w = sec.current; sec.current = x; if (!w || w.k !== x.k) return
      const pre = cfg.pre * 60_000; if (pre && f.len > cfg.pre && w.left > pre && x.left <= pre) { player.once('bell'); return }
      if (cfg.pulse && x.left > 60_000 && Math.floor(x.ran / 600_000) > Math.floor(w.ran / 600_000)) player.once('nudge')
    }
    look(); const t = window.setInterval(look, 1000); return () => window.clearInterval(t)
  }, [open, f, cfg.pre, cfg.pulse])
}

// ───────── 한 곳에 모으기 ─────────
/** 끝난 지 이보다 오래된 것은 저절로 띄우지 않는다 — 줄의 [고르기] 로는 연다 */
const FRESH = 30 * 60_000
export function FocusHost({ m, phone, say, today, note }: { m: FocusMode; phone: boolean; say: Say; today: TodayData | null; note: (text: string) => Promise<void> }): ReactNode {
  const { s } = useStore(); const last = s.focusLast, [shut, setShut] = useState(0), [force, setForce] = useState(0), [start, setStart] = useState<StartSeed | null>(null), [set, setSet] = useState(false)
  useFocusSound(phone, today)
  useEffect(() => {
    const a = (e: Event) => { if (!phone) setStart((e as CustomEvent<StartSeed>).detail ?? {}) }, b = () => setSet(true), c = () => { setShut(0); setForce(Date.now()) }
    window.addEventListener(START, a); window.addEventListener(SET, b); window.addEventListener(PICK, c)
    return () => { window.removeEventListener(START, a); window.removeEventListener(SET, b); window.removeEventListener(PICK, c) }
  }, [phone])
  // 들르는 시간이 지났나 — 아직 그 폴더에 있으면 한 번 더 묻고, 다른 데로 갔으면 조용히 걷는다
  const { visit, at, setVisit, setAsk } = m
  useEffect(() => {
    if (!visit) return
    const look = () => { if (Date.now() < visit.until) return; setVisit(null); if (at === visit.to) setAsk({ to: visit.to, run: () => undefined, late: true }) }
    look(); const t = window.setInterval(look, 1000); return () => window.clearInterval(t)
  }, [visit, at])   // eslint-disable-line react-hooks/exhaustive-deps
  const ended = last && m.f?.phase !== 'focus' && shut !== last.from && (m.f?.phase === 'pick' || force > last.to || Date.now() - last.to < FRESH) ? last : null
  return <>
    {m.ask && m.f?.phase === 'focus' ? <AskCard key={`${m.ask.to}:${m.ask.late ? 1 : 0}`} m={m} say={say} note={note} /> : null}
    {ended ? <EndCard key={ended.from} last={ended} phone={phone} onClose={() => setShut(ended.from)} say={say} go={m.go} /> : null}
    {start && m.f?.phase !== 'focus' ? <StartWin key={`${start.botId ?? ''}:${start.title ?? ''}`} seed={start} onClose={() => setStart(null)} say={say} go={m.go} /> : null}
    {set ? <FocusSet onClose={() => setSet(false)} say={say} /> : null}
  </>
}
