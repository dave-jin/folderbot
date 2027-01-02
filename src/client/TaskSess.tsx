import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fmtTime, useStore } from './store'
import { api } from './api'
import { pickAgent } from './AgentPick'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { askConfirm, type Say } from './Sheets'
import { errText } from './errText'
import { FolderPop, keyOf, lineOf } from './dayParts'
import { INBOX_ID } from '../core/day'
import { plainTitle } from '../core/docTodo'
import { STATE_LABEL, live, nowLine, stateOf, taskSessions, type TaskState } from '../core/taskSess'
import type { TaskRow } from '../core/tasks'
import type { Bot, SessionInfo } from '../core/types'

/**
 * 할 일과 세션 — 화면 쪽 (PO · 2026-12-26 Dave *«할일은 세션과 연결되고 상태도 함께 표시되어야 하며 폴더로 넘기기를 클릭하면 기존 세션이 아닌 새 세션에서 실행되어야 해»*)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-26_플래너-오케스트레이터-시안` · 셈은 `core/taskSess` · 넘기는 일은 호스트 `give.ts`
 *
 * - 넘기는 길은 `useGiving` 하나다. 할 일 줄 · 상세 창 · 폴더의 할 일 칸이 모두 `GiveCtx` 로 이것을 부른다.
 * - GD(2026-12-27) · 누르면 새 세션이 열리고 시킬 말이 입력칸에 선다. 사람이 읽고 고쳐서 보낸다 — 여기서 시작하지 않는다.
 * - OT(2027-01-02) · 인박스의 일은 프로젝트를 고르지 않아도 된다. [대화 시작] 이 프로젝트 없는 대화를 연다 — 할 일은 인박스에 남는다(12/28 의 «오케스트레이터 새 세션» 을 바꿨다). 폴더로 보내는 길은 옆에 따로 있다.
 * - 이미 도는 세션이 있으면 있던 화면에 머물고, 알림의 «세션 보기» 로 간다.
 */
type T = Pick<TaskRow, 'botId' | 'line' | 'title' | 'rel' | 'nth' | 'id'>
export interface GiveOpt { to?: string; again?: boolean; /** OT · 프로젝트를 고르지 않고 대화를 시작한다 — 인박스의 일 */ loose?: true; /** 넘긴 뒤 — 상세 창이 닫힌다 */ after?: () => void }
export interface GiveApi {
  /** 할 일 번호 → 그 세션들(급한 것이 앞) */
  by: Map<string, SessionInfo[]>
  orchId: string; orchColor: string
  give: (t: T, el: HTMLElement | null, o?: GiveOpt) => void
  /** 하던 세션의 입력칸에 채우기만 */
  cont: (t: T) => void
  see: (x: Pick<SessionInfo, 'id' | 'botId'>, /** PT · 폰 — 돌아왔을 때 다시 열 할 일 */ key?: string) => void
  /** 보내는 중인 할 일 */
  busy: string
}
export const GiveCtx = createContext<GiveApi | null>(null)
export const useGive = () => useContext(GiveCtx)
/** 이 할 일의 세션들 */
export const useSessOf = (t: Pick<T, 'id'>): SessionInfo[] => { const g = useGive(); return (t.id && g?.by.get(t.id)) || [] }
/** 끝낸 할 일 — 도는 세션이 있으면 멈출지 묻는다. 고치는 길(`useToday` · `useTodo`)이 쏘고 `useGiving` 이 듣는다 */
export const tellDone = (body: Record<string, unknown>, todos?: { id?: string; botId: string; line: number; title: string; rel?: string }[]) => {
  if (body.act !== 'done' || body.on !== true) return
  const l = todos?.filter((t) => t.botId === body.botId && t.rel === body.rel && t.title === body.title) ?? [], id = (l.find((t) => t.line === body.line) ?? l[0])?.id
  if (id) window.dispatchEvent(new CustomEvent('fb:task-done', { detail: id }))
}

export function useGiving({ say, see, cont, open }: { say: Say; see: GiveApi['see']; cont: (t: T) => void; /** 채워진 새 세션으로 간다 */ open: GiveApi['see'] }): { api: GiveApi; ui: ReactNode } {
  const { s, refresh, dispatch } = useStore(), orch = s.bots.find((b) => b.orchestrator), orchId = orch?.id ?? 'orch', orchColor = orch?.color ?? '#e08850'
  const [tick, setTick] = useState(0); useEffect(() => { const t = window.setInterval(() => setTick((n) => n + 1), 30_000); return () => window.clearInterval(t) }, [])
  const by = useMemo(() => taskSessions(Object.values(s.sessionsByBot).flat()), [s.sessionsByBot, tick])
  const [busy, setBusy] = useState(''), [pick, setPick] = useState<{ at: Anchor; t: T; o: GiveOpt } | null>(null)
  const cur = useRef({ by, see, open, bots: s.bots }); cur.current = { by, see, open, bots: s.bots }
  const send = async (t: T, o: GiveOpt) => {
    if (busy) return; setBusy(keyOf(t))
    try {
      const r = await api<{ sid: string; botId: string; folder: string; made: boolean; info?: SessionInfo }>('/tasks/give', { body: { ...lineOf(t), ...(o.to ? { to: o.to } : {}), ...(o.again ? { again: true } : {}) } })
      if (r.info?.unsent) { o.after?.(); dispatch({ type: 'ghost', info: r.info }); cur.current.open({ id: r.sid, botId: r.botId }); return }
      say('이 일을 하고 있는 세션이 있어요', { label: '세션 보기', run: () => cur.current.see({ id: r.sid, botId: r.botId }) }); o.after?.()
    } catch (e) { say(errText('못 넘겼어요', e)) } finally { setBusy('') }
  }
  const give: GiveApi['give'] = (t, el, o = {}) => { if (t.botId === INBOX_ID && !o.to && !o.loose) { setPick({ at: el ? anchorOf(el) : { x: 24, y: 96 }, t, o }); return } void send(t, o) }
  /** 아직 시작 안 한 폴더 — 한 번 묻고 봇을 시작한 뒤 넘긴다 */
  const start = async (rel: string, name: string, t: T, o: GiveOpt) => {
    if (!(await askConfirm({ title: `${name}에서 봇을 시작할까요?`, body: '아직 시작 안 한 폴더예요. 시작하면 할 일을 그 폴더로 옮기고 새 세션의 입력칸에 시킬 말을 채워요.', ok: '시작하고 넘기기' }))) return
    const provider = await pickAgent(rel); if (!provider) return
    try { const b = await api<Bot>('/bots/start', { body: { rel, provider } }); await refresh(); await send(t, { ...o, to: b.id }) } catch (e) { say(errText('못 시작했어요', e)) }
  }
  useEffect(() => {
    const on = (e: Event) => {
      const l = (cur.current.by.get((e as CustomEvent<string>).detail) ?? []).filter((x) => live(x)); if (!l.length) return
      void askConfirm({ title: '도는 세션도 멈출까요?', body: `이 할 일로 ${cur.current.bots.find((v) => v.id === l[0].botId)?.displayName ?? '폴더'} 봇이 아직 일하고 있어요. 그대로 두면 하던 데까지 마쳐요.`, ok: '멈추기', cancel: '그대로 두기' }).then(async (ok) => { if (!ok) return; for (const x of l) try { await api(`/sessions/${x.id}/interrupt`, { body: { by: 'human' } }) } catch (err) { say(errText('못 멈췄어요', err)) } })
    }
    window.addEventListener('fb:task-done', on); return () => window.removeEventListener('fb:task-done', on)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const ui = <>
    {pick ? <FolderPop at={pick.at} cands head="어느 폴더로 넘길까요?" onClose={() => setPick(null)} onPick={(id) => { setPick(null); void send(pick.t, { ...pick.o, ...(id === orchId ? { loose: true as const } : { to: id }) }) }} onStart={(rel, name) => { setPick(null); void start(rel, name, pick.t, pick.o) }} title="누구에게 맡길까요?" orch /> : null}
  </>
  return { api: { by, orchId, orchColor, give, cont, see, busy }, ui }
}

// ───────── 조각 ─────────
/** 세션 한 줄 — 상세 창과 플래너의 세션 보기가 같이 쓴다 */
export function SessRow({ x, bot, on, phone, task, pick }: { x: SessionInfo; bot?: Bot; on?: boolean; phone?: boolean; /** 이어진 할 일 — 이름이 세션 이름과 같으면 «할 일» 만 */ task?: string; pick: () => void }) {
  const k = stateOf(x), t = nowLine(x), name = x.loose ? '프로젝트 없음' : bot?.orchestrator ? '오케스트레이터' : bot?.displayName || bot?.name || ''
  return <button className={`sr k-${k} ${on ? 'on' : ''}`} data-sid={x.id} data-state={k} aria-current={on ? 'true' : undefined} onClick={pick}><FolderBot color={bot?.color ?? '#8a8a8a'} size={phone ? 22 : 18} mood="idle" mono /><span className="b"><span className="n el">{x.name}</span><span className="f"><span className="el">{name}</span>{task ? <span className="tk el">· {task === x.name ? '할 일' : task}</span> : null}</span>{t ? <span className="w el">{t}</span> : null}</span><time>{fmtTime(x.lastActivity)}</time></button>
}
export function Dot({ k, title }: { k: TaskState; title?: string }) { return <i className={`sdot k-${k}`} role={title ? 'img' : undefined} aria-label={title} title={title} aria-hidden={title ? undefined : true} /> }
/** 상태와 지금 하는 일 한 줄 — 할 일 아래에 붙는다. 누르면 그 대화로 */
export function SessLine({ x, n = 1 }: { x: SessionInfo; /** 이 할 일의 세션 수 */ n?: number }) {
  const g = useGive(), k = stateOf(x), t = nowLine(x) || `마지막 ${fmtTime(x.lastActivity)}`
  return <button className={`sl k-${k}`} data-sid={x.id} data-state={k} title={`${t} — 세션 보기`} onClick={(e) => { e.stopPropagation(); g?.see(x) }} onDoubleClick={(e) => e.stopPropagation()}><Dot k={k} /><b>{STATE_LABEL[k]}</b><span className="el">{t}</span>{n > 1 ? <span className="c">세션 {n}</span> : null}</button>
}
/** 시간표 칸 · 폴더의 할 일 줄에는 점 하나 */
export function TaskDot({ t }: { t: Pick<T, 'id'> }) { const x = useSessOf(t)[0]; if (!x) return null; const k = stateOf(x); return k === 'idle' ? null : <Dot k={k} title={`세션 ${STATE_LABEL[k]}`} /> }
/** 할 일 줄에 뜨는 단추 — 도는 세션이 있으면 상태가 대신 선다. 인박스의 일은 맡기기가 먼저, 폴더로 넘기기는 그림만 */
export function GiveBtn({ t, slim, onDone }: { t: TaskRow; /** 글자 없이 아이콘만 — 단추가 많은 «계획» 의 줄 */ slim?: boolean; onDone: () => void }) {
  const g = useGive(), x = useSessOf(t)[0]; if (!g) return null
  const k = x ? stateOf(x) : undefined
  return k === 'wait' || k === 'run' || k === 'draft' ? null : k === 'done' ? <button className="btn sm" onClick={onDone}>할 일 끝냄</button> : <>
    {t.botId === INBOX_ID ? <button className="btn sm" data-give-loose title="프로젝트를 정하지 않고 대화 시작" disabled={g.busy === keyOf(t)} onClick={(e) => g.give(t, e.currentTarget, { loose: true })}><Icon n="chat" size={12} />대화</button> : null}
    <button className="btn sm" data-give title="폴더로 넘기기" aria-label="폴더로 넘기기" disabled={g.busy === keyOf(t)} onClick={(e) => g.give(t, e.currentTarget)}><Icon n="give" size={12} />{slim || t.botId === INBOX_ID ? null : '넘기기'}</button></>
}
/** 상세 창 바닥 — 큰 단추와 다른 길 둘. `ready` 는 적던 글을 먼저 저장한다 */
export function GiveSplit({ t, to, phone, ready, close }: { /** 맡을 폴더의 이름 — 폰의 단추가 누구에게 맡기는지 말한다 */ to?: string; t: T; phone?: boolean; ready: () => Promise<T | null>; close: () => void }) {
  const g = useGive(), l = useSessOf(t), [menu, setMenu] = useState<Anchor | null>(null), [wait, setWait] = useState(false), main = useRef<HTMLButtonElement>(null); if (!g) return null
  const run = (f: (w: T) => void) => { setMenu(null); if (wait) return; setWait(true); void ready().then((w) => { if (w) f(w) }).finally(() => setWait(false)) }, on = l.some((x) => live(x)), no = wait || !!g.busy
  // PT · 폰 — 단추 하나다. 인박스의 일이면 누구에게 맡길지 고르는 창(오케스트레이터가 맨 위)이 올라온다. 다른 길 둘은 ⋯ 에 있다
  if (phone) return <button ref={main} className="btn primary pl-hand" data-give disabled={no} onClick={() => run((w) => g.give(w, main.current, { again: on, after: close }))}><span className="el">{on ? '새 세션으로 하나 더' : t.botId === INBOX_ID ? '봇에게 맡기기' : `${to ?? '폴더'}에 맡기기`}</span></button>
  if (t.botId === INBOX_ID) return <span className="split pl-give two"><button className="btn primary" data-give-loose title="프로젝트를 정하지 않고 대화 시작" disabled={no} onClick={() => run((w) => g.give(w, null, { loose: true, again: on, after: close }))}><Icon n="chat" size={13} />{on ? '새로 시작' : '대화 시작'}</button>
    <button ref={main} className="btn" data-give title="폴더로 넘기기" disabled={no} onClick={() => run((w) => g.give(w, main.current, { after: close }))}><Icon n="give" size={13} />폴더로</button></span>
  return <span className="split pl-give"><button ref={main} className="btn primary" data-give disabled={no} onClick={() => run((w) => g.give(w, main.current, { again: on, after: close }))}><Icon n="give" size={13} />{on ? '새 세션으로 하나 더' : '폴더로 넘기기'}</button>
    <button className="btn primary pl-way" disabled={no} aria-label="다른 방법으로 넘기기" aria-haspopup="menu" aria-expanded={!!menu} onClick={(e) => setMenu(menu ? null : anchorOf(e.currentTarget, { right: true }))}><Icon n="chevd" size={10} /></button>
    {menu ? <Float at={menu} onClose={() => setMenu(null)} className="menu tkd-m" width={230}>
      <button onClick={() => run((w) => { g.cont(w); close() })}><Icon n="chat" size={14} />하던 세션에 이어서 넘기기</button>
      <button onClick={() => run((w) => g.give(w, null, { to: g.orchId, again: on, after: close }))}><Icon n="sub" size={14} />오케스트레이터에게 맡기기</button></Float> : null}</span>
}
