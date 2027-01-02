import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from './store'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { SessionRows, useSessionOps } from './SessionStrip'
import { Dot, SessRow } from './TaskSess'
import { useEsc } from './esc'
import { norm } from '../core/search'
import { SYNC_DOT_AFTER_MS } from '../core/loadPhase'
import { STATE_LABEL, sessGroups, stateOf, type TaskState } from '../core/taskSess'
import type { TaskRow } from '../core/tasks'
import type { Bot, SessionInfo } from '../core/types'
import type { Say } from './Sheets'

/**
 * 플래너의 세션 보기와 오케스트레이터 칸 (PO · 2026-12-26 Dave *«플래너 안에 오케스트레이터를 넣고 싶어. 사실 플래너 안에서 전반적인 세션관리도 함께 하는거라 같은 층위로 합치는게 맞는것 같아서»*)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-26_플래너-오케스트레이터-시안` · 묶는 셈은 `core/taskSess.sessGroups`
 *
 * - 목록은 볼트 전체다. 급한 차례(내 답 기다림 → 일하는 중 → 끝나서 확인할 것 → 쉬는 중)로 서고, 루틴 · 봇끼리는 맨 아래에 접혀 있다.
 * - 대화 칸은 `App` 이 그려서 넘긴다(`chat`). 이 파일이 대화를 알면 서로 부르게 된다.
 */
type See = (x: Pick<SessionInfo, 'id' | 'botId'>) => void
const REST_N = 12, WHAT: [keyof ReturnType<typeof sessGroups>, string, TaskState][] = [['wait', '내 답 기다림', 'wait'], ['run', '일하는 중', 'run'], ['draft', '보내기 전', 'draft'], ['check', '끝나서 확인할 것', 'done'], ['rest', '쉬는 중', 'idle']]

export function SessPane({ sel, see, phone, find = false, todos }: { /** 폰 — 찾기 칸은 머리줄의 돋보기로 연다 */ find?: boolean; /** 가운데 칸에 선 세션 */ sel?: string; see: See; phone?: boolean; todos: TaskRow[] }) {
  const { s } = useStore(), [q, setQ] = useState(''), [more, setMore] = useState(false), [auto, setAuto] = useState(false)
  const [tick, setTick] = useState(0); useEffect(() => { const t = window.setInterval(() => setTick((n) => n + 1), 30_000); return () => window.clearInterval(t) }, [])
  const bots = useMemo(() => new Map(s.bots.map((b) => [b.id, b])), [s.bots]), titles = useMemo(() => new Map(todos.flatMap((t) => (t.id ? [[t.id, t.title] as const] : []))), [todos])
  useEffect(() => { if (phone && !find) setQ('') }, [phone, find])
  const orchId = s.bots.find((b) => b.orchestrator)?.id ?? 'orch', nq = norm(q.trim())
  const g = useMemo(() => {
    const all = Object.values(s.sessionsByBot).flat().filter((x) => bots.has(x.botId))
    return sessGroups(all, orchId, Date.now(), (x) => { if (!nq) return true; const b = bots.get(x.botId); return norm(`${x.name} ${x.loose ? '프로젝트 없음' : b?.orchestrator ? '오케스트레이터 관리자' : `${b?.displayName ?? ''} ${b?.name ?? ''}`} ${(x.task && titles.get(x.task)) || ''}`).includes(nq) })
  }, [s.sessionsByBot, bots, titles, nq, orchId, tick])   // eslint-disable-line react-hooks/exhaustive-deps
  /** 고른 «확인할 것» 은 읽어도 보고 있는 동안 그 묶음에 남는다 — 누르자마자 아래로 내려가면 어디 갔는지 다시 찾게 된다 */
  const held = useRef<{ id: string; in: 'check' } | null>(null)
  if (sel && g.check.some((x) => x.id === sel)) held.current = { id: sel, in: 'check' }; else if (held.current && held.current.id !== sel) held.current = null
  const keep = held.current && !g.check.some((x) => x.id === sel) ? [...g.rest, ...g.old].find((x) => x.id === held.current!.id) : undefined
  const lists = keep ? { ...g, check: [keep, ...g.check], rest: g.rest.filter((x) => x !== keep), old: g.old.filter((x) => x !== keep) } : g
  const row = (x: SessionInfo) => <SessRow key={x.id} x={x} bot={bots.get(x.botId)} on={x.id === sel} phone={phone} task={x.task ? titles.get(x.task) : undefined} pick={() => see(x)} />
  const none = !WHAT.some(([k]) => lists[k].length) && !lists.old.length && !lists.auto.length
  const old = nq ? lists.old : more ? lists.old : [], rest = nq || more ? lists.rest : lists.rest.slice(0, REST_N), left = lists.rest.length - rest.length + lists.old.length - old.length, openAuto = auto || !!nq || lists.auto.some((x) => x.id === sel)
  return <div className="pl-pane pl-sess" data-pane="sess">
    {phone ? null : <div className="pl-t"><h2>세션</h2><small>볼트 전체</small></div>}
    {phone && !find ? null : <label className="lfind pl-find"><Icon n="search" size={phone ? 18 : 13} /><input autoFocus={phone} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ('') } }} placeholder={phone ? '세션 · 폴더 · 할 일 찾기' : '세션 · 폴더 · 할 일 이름으로 찾기'} aria-label="세션 찾기" />{q ? <button className="ib" onClick={() => setQ('')} aria-label="지우기"><Icon n="x" size={phone ? 16 : 11} /></button> : null}</label>}
    <div className="pl-sc">
      {WHAT.map(([k, label, st]) => { const l = k === 'rest' ? [...rest, ...old] : lists[k]; return l.length ? <section key={k} className="sg" data-sg={k}><h3><Dot k={st} />{label}<span className="n">{k === 'rest' ? lists.rest.length + old.length : l.length}</span></h3>{l.map(row)}</section> : null })}
      {left ? <button className="sg-more" data-more onClick={() => setMore(true)}>더 보기 {left}</button> : null}
      {lists.auto.length ? <section className="sg" data-sg="auto"><button className="sg-h" aria-expanded={openAuto} onClick={() => setAuto(!openAuto)}><Icon n={openAuto ? 'chevd' : 'chev'} size={10} />자동으로 도는 것<span className="n">{lists.auto.length}</span><small>루틴 · 봇끼리</small></button>{openAuto ? lists.auto.slice(0, 60).map(row) : null}</section> : null}
      {none ? <div className="sg-none">{q ? <>맞는 세션이 없어요</> : <><b>아직 세션이 없어요</b>할 일을 폴더로 넘기면 여기에 서요.</>}</div> : null}
    </div>
  </div>
}
/** 세션 보기를 그냥 열었을 때 가운데에 세울 것 — 내 답을 기다리는 것, 없으면 일하는 것. 끝난 것은 저절로 열지 않는다(열면 읽은 것이 된다) */
export function firstSess(all: Iterable<SessionInfo>, orchId: string): SessionInfo | undefined { const g = sessGroups(all, orchId); return g.wait.find((x) => x.botId !== orchId) ?? g.run.find((x) => x.botId !== orchId) }

/** 고른 세션의 머리 — 어느 폴더의 무엇이고 지금 어떤가 */
export function SessHead({ x, bot, go }: { x: SessionInfo; bot?: Bot; go: () => void }) {
  const k: TaskState = stateOf(x)
  return <><FolderBot color={bot?.color ?? '#8a8a8a'} size={18} mood="idle" mono /><span className="ttl" title={x.name}>{x.name}</span><span className="sub el">{x.loose ? '프로젝트 없음' : bot?.displayName || bot?.name}</span><span className={`stt k-${k}`} data-state={k}><Dot k={k} />{STATE_LABEL[k]}</span><span className="sp" /><SyncDot /><button className="btn sm" data-go-folder onClick={go}>폴더로 가기</button></>
}
/** 그 세션이 하고 있는 할 일 — 체크하면 할 일이 끝난다. 세션이 끝나도 할 일은 저절로 끝나지 않는다 */
export function SessTask({ x, t, done, open }: { x: SessionInfo; t: TaskRow; done: () => void; open: (el: HTMLElement) => void }) {
  return <div className="stask" data-stask={t.id}><button className={`tck ${t.done ? 'on' : ''}`} role="checkbox" aria-checked={t.done} aria-label="할 일 끝냄" onClick={done}>{t.done ? <Icon n="check" size={10} /> : null}</button><button className="n el" title="할 일 열기" onClick={(e) => open(e.currentTarget)}>{t.title}</button>{!t.done && stateOf(x) === 'done' ? <button className="btn sm" data-task-done onClick={done}>할 일 끝냄</button> : null}</div>
}

// ───────── 오케스트레이터 칸 ─────────
export interface OrchActs { files: () => void; inbox: () => void; routines: () => void; present?: () => void }
/** ＋ 새 주제 · ⋯ 볼트 파일 · 정리 대기 · 볼트 루틴 · 지난 주제 — 데스크톱의 칸과 폰의 화면이 같이 쓴다 */
export function OrchMenu({ bot, sid, open, say, acts, phone }: { bot: Bot; sid?: string; /** 주제 하나를 연다 */ open: (sid?: string) => void; say: Say; acts: OrchActs; phone?: boolean }) {
  const { s } = useStore(), list = (s.sessionsByBot[bot.id] ?? []).filter((x) => !x.loose), [at, setAt] = useState<Anchor | null>(null)
  const ops = useSessionOps(bot, list, sid, (_, id) => open(id), say), run = (f: () => void) => () => { setAt(null); f() }
  const waits = s.inbox, size = phone ? 18 : 14, btn = useRef<HTMLButtonElement>(null)
  return <>
    {phone ? null : <button className="ib" data-new-topic title="새 주제 (⌘N) — 앞 내용은 그대로 두고 새로 시작해요" aria-label="새 주제" onClick={(e) => ops.askNew(e.currentTarget)}><Icon n="plus" size={14} /></button>}
    <button ref={btn} className={phone ? 'rb glassb' : 'ib'} data-orch-more title="더 보기" aria-label="더 보기" aria-haspopup="menu" aria-expanded={!!at} onClick={(e) => setAt(at ? null : anchorOf(e.currentTarget, { right: true, gap: 6 }))}><Icon n="more" size={phone ? 20 : 14} /></button>
    {at ? <Float at={at} onClose={() => setAt(null)} className={`menu orch-m ${phone ? 'ph' : ''}`} width={phone ? 280 : 268}>
      {phone ? <button data-new-topic onClick={() => { setAt(null); if (btn.current) ops.askNew(btn.current) }}><Icon n="plus" size={size} />새 주제</button> : null}
      <button data-orch-files onClick={run(acts.files)}><Icon n="folder" size={size} />볼트 파일</button>
      <button data-orch-inbox onClick={run(acts.inbox)}><Icon n="sub" size={size} />정리 대기{waits ? <span className="n">{waits}</span> : null}</button>
      <button data-orch-routines onClick={run(acts.routines)}><Icon n="cal" size={size} />볼트 루틴</button>
      {acts.present ? <button onClick={run(acts.present)}><Icon n="eye" size={size} />보여 주기</button> : null}
      <hr /><div className="h">지난 주제</div>
      <div className="orch-tp"><SessionRows bot={bot} ops={ops} rows={ops.chat} lifts={ops.lifted} sessionId={sid} go={(_, id) => open(id)} onPicked={() => setAt(null)} withAuto /></div>
    </Float> : null}
    {ops.pickEl}
  </>
}
/** 좁은 창 — 오른쪽에서 덮으며 열린다 */
export function OverPane({ close, children }: { close: () => void; children: ReactNode }) {
  useEsc(close)
  return <><div className="pl-shade" onClick={close} /><div className="pl-ov" role="dialog" aria-label="오케스트레이터">{children}</div></>
}
/**
 * CF ⑤ · 다시 붙는 중 — 머리줄 작은 점 «맞추는 중». 0.4초 안에 끝나면 안 띄운다(`SYNC_DOT_AFTER_MS`). 옛 내용은 지우지 않는다.
 * 폴더 대화의 머리줄과 플래너 두 칸(오케스트레이터 · 고른 세션)이 같이 쓴다.
 */
export function SyncDot() {
  const { s } = useStore()
  const [show, setShow] = useState(false)
  useEffect(() => { if (!s.syncing) { setShow(false); return } const t = window.setTimeout(() => setShow(true), SYNC_DOT_AFTER_MS); return () => window.clearTimeout(t) }, [s.syncing])
  // 끊겨 있는 동안은 «다시 연결하는 중…» 띠가 말한다 — 점은 다시 붙은 뒤 맞추는 동안만
  return show && s.syncing && s.online === 'on' ? <span className="syncdot" role="status"><i />맞추는 중</span> : null
}
