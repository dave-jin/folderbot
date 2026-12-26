import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fmtTime, useStore } from './store'
import { api } from './api'
import { pickAgent } from './AgentPick'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Modal, TopLayer } from './Modal'
import { askConfirm, type Say } from './Sheets'
import { errText } from './errText'
import { FolderPop, keyOf, lineOf } from './dayParts'
import { INBOX_ID } from '../core/day'
import { plainTitle } from '../core/docTodo'
import { STATE_LABEL, live, nowLine, stateOf, taskSessions, type TaskState } from '../core/taskSess'
import type { TaskDetail, TaskRow } from '../core/tasks'
import type { Bot, SessionInfo } from '../core/types'

/**
 * 할 일과 세션 — 화면 쪽 (PO · 2026-12-26 Dave *«할일은 세션과 연결되고 상태도 함께 표시되어야 하며 폴더로 넘기기를 클릭하면 기존 세션이 아닌 새 세션에서 실행되어야 해»*)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-26_플래너-오케스트레이터-시안` · 셈은 `core/taskSess` · 넘기는 일은 호스트 `give.ts`
 *
 * - 넘기는 길은 `useGiving` 하나다. 할 일 줄 · 상세 창 · 폴더의 할 일 칸이 모두 `GiveCtx` 로 이것을 부른다.
 * - 누르면 있던 화면에 그대로 머문다. 아래 알림의 «세션 보기» 나 할 일 아래의 상태 줄을 눌러야 그 대화로 간다.
 */
type T = Pick<TaskRow, 'botId' | 'line' | 'title' | 'rel' | 'nth' | 'id'>
export interface GiveOpt { to?: string; prompt?: string; again?: boolean; /** 넘긴 뒤 — 상세 창이 닫힌다 */ after?: () => void }
export interface GiveApi {
  /** 할 일 번호 → 그 세션들(급한 것이 앞) */
  by: Map<string, SessionInfo[]>
  orchId: string
  give: (t: T, el: HTMLElement | null, o?: GiveOpt) => void
  /** 시킬 말을 고쳐서 */
  edit: (t: T, el: HTMLElement | null, o?: GiveOpt) => void
  /** 하던 세션의 입력칸에 채우기만 */
  cont: (t: T) => void
  see: (x: Pick<SessionInfo, 'id' | 'botId'>) => void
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

export function useGiving({ say, see, cont, client, phone }: { phone?: boolean; say: Say; see: GiveApi['see']; cont: (t: T) => void; client: () => Record<string, unknown> }): { api: GiveApi; ui: ReactNode } {
  const { s, refresh } = useStore(), orchId = s.bots.find((b) => b.orchestrator)?.id ?? 'orch'
  const [tick, setTick] = useState(0); useEffect(() => { const t = window.setInterval(() => setTick((n) => n + 1), 30_000); return () => window.clearInterval(t) }, [])
  const by = useMemo(() => taskSessions(Object.values(s.sessionsByBot).flat()), [s.sessionsByBot, tick])
  const [busy, setBusy] = useState(''), [pick, setPick] = useState<{ at: Anchor; t: T; o: GiveOpt } | null>(null), [ed, setEd] = useState<{ t: T; el: HTMLElement | null; o: GiveOpt } | null>(null)
  const cur = useRef({ by, see, bots: s.bots }); cur.current = { by, see, bots: s.bots }
  const send = async (t: T, o: GiveOpt) => {
    if (busy) return; setBusy(keyOf(t))
    try {
      const r = await api<{ sid: string; botId: string; folder: string; made: boolean }>('/tasks/give', { body: { ...lineOf(t), ...(o.to ? { to: o.to } : {}), ...(o.prompt?.trim() ? { prompt: o.prompt.trim() } : {}), ...(o.again ? { again: true } : {}), client: client() } })
      const go = () => cur.current.see({ id: r.sid, botId: r.botId })
      const name = r.botId === orchId ? '오케스트레이터' : r.folder
      say(r.made ? `${name}에 새 세션으로 넘겼어요` : '이 일을 하고 있는 세션이 있어요', { label: '세션 보기', run: go }); o.after?.()
    } catch (e) { say(errText('못 넘겼어요', e)) } finally { setBusy('') }
  }
  const give: GiveApi['give'] = (t, el, o = {}) => { if (t.botId === INBOX_ID && !o.to) { setPick({ at: el ? anchorOf(el) : { x: 24, y: 96 }, t, o }); return } void send(t, o) }
  /** 아직 시작 안 한 폴더 — 한 번 묻고 봇을 시작한 뒤 넘긴다 */
  const start = async (rel: string, name: string, t: T, o: GiveOpt) => {
    if (!(await askConfirm({ title: `${name}에서 봇을 시작할까요?`, body: '아직 시작 안 한 폴더예요. 시작하면 할 일을 그 폴더로 옮기고 새 세션에서 바로 일해요.', ok: '시작하고 넘기기' }))) return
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
    {pick ? <FolderPop at={pick.at} cands head="어느 폴더로 넘길까요?" onClose={() => setPick(null)} onPick={(id) => { setPick(null); void send(pick.t, { ...pick.o, to: id }) }} onStart={(rel, name) => { setPick(null); void start(rel, name, pick.t, pick.o) }} /> : null}
    {ed ? <EditSay key={keyOf(ed.t)} t={ed.t} say={say} phone={phone} close={() => setEd(null)} go={(prompt, el) => { const { t, o } = ed; setEd(null); give(t, el, { ...o, prompt }) }} /> : null}
  </>
  return { api: { by, orchId, give, edit: (t, el, o = {}) => setEd({ t, el, o }), cont, see, busy }, ui }
}
/** 시킬 말을 고쳐서 넘기기 — 적어 둔 것이 있으면 그것부터. 비우면 봇이 할 일을 읽고 짓는다 */
function EditSay({ t, say, phone, close, go }: { phone?: boolean; t: T; say: Say; close: () => void; go: (prompt: string, el: HTMLElement) => void }) {
  const [v, setV] = useState<string | null>(null), edited = useRef(false)
  useEffect(() => { let on = true; const w = lineOf(t); void api<TaskDetail>(`/todo/detail?${new URLSearchParams({ botId: w.botId, line: String(w.line), title: w.title, ...(w.rel ? { rel: w.rel } : {}) })}`).then((d) => { if (on && !edited.current) setV(d.prompt) }).catch((e: unknown) => { if (on) { say(errText('적어 둔 말을 못 읽었어요', e)); setV((o) => o ?? '') } }); return () => { on = false } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <TopLayer><Modal size="s" cls={`ts-say ${phone ? 'ph' : ''}`} title="시킬 말 고쳐서 넘기기" sub={plainTitle(t.title)} onClose={close} foot={<><span className="sp" /><button className="btn" onClick={close}>취소</button><button className="btn primary" disabled={v === null} onClick={(e) => go(v ?? '', e.currentTarget)}><Icon n="give" size={13} />넘기기</button></>}>
    <textarea autoFocus rows={7} value={v ?? ''} onChange={(e) => { edited.current = true; setV(e.target.value) }} placeholder="비워 두면 봇이 할 일의 이름과 내용을 읽고 만들어요" aria-label="시킬 말" />
    <p>할 일의 내용 · 링크 · 첨부는 따로 적지 않아도 함께 가요.</p>
  </Modal></TopLayer>
}

// ───────── 조각 ─────────
/** 세션 한 줄 — 상세 창과 플래너의 세션 보기가 같이 쓴다 */
export function SessRow({ x, bot, on, phone, task, pick }: { x: SessionInfo; bot?: Bot; on?: boolean; phone?: boolean; /** 이어진 할 일 — 이름이 세션 이름과 같으면 «할 일» 만 */ task?: string; pick: () => void }) {
  const k = stateOf(x), t = nowLine(x), name = bot?.orchestrator ? '오케스트레이터' : bot?.displayName || bot?.name || ''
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
/** 할 일 줄에 뜨는 단추 — 도는 세션이 있으면 상태가 대신 선다 */
export function GiveBtn({ t, onDone }: { t: TaskRow; onDone: () => void }) {
  const g = useGive(), x = useSessOf(t)[0]; if (!g) return null
  const k = x ? stateOf(x) : undefined
  return k === 'wait' || k === 'run' ? null : k === 'done' ? <button className="btn sm" onClick={onDone}>할 일 끝냄</button> : <button className="btn sm" data-give disabled={g.busy === keyOf(t)} onClick={(e) => g.give(t, e.currentTarget)}><Icon n="give" size={12} />폴더로 넘기기</button>
}
/** 상세 창 바닥 — 큰 단추와 다른 길 셋. `ready` 는 적던 글을 먼저 저장한다 */
export function GiveSplit({ t, phone, ready, close }: { t: T; phone?: boolean; ready: () => Promise<T | null>; close: () => void }) {
  const g = useGive(), l = useSessOf(t), [menu, setMenu] = useState<Anchor | null>(null), [wait, setWait] = useState(false), main = useRef<HTMLButtonElement>(null); if (!g) return null
  const run = (f: (w: T) => void) => { setMenu(null); if (wait) return; setWait(true); void ready().then((w) => { if (w) f(w) }).finally(() => setWait(false)) }, on = l.some((x) => live(x)), no = wait || !!g.busy
  return <span className="split pl-give"><button ref={main} className="btn primary" data-give disabled={no} onClick={() => run((w) => g.give(w, main.current, { again: on, after: close }))}><Icon n="give" size={phone ? 18 : 13} />{on ? '새 세션으로 하나 더' : '폴더로 넘기기'}</button>
    <button className={`btn ${phone ? 'ghost' : 'primary'} way`} disabled={no} aria-label="다른 방법으로 넘기기" aria-haspopup="menu" aria-expanded={!!menu} onClick={(e) => setMenu(menu ? null : anchorOf(e.currentTarget, { right: true }))}><Icon n={phone ? 'more' : 'chevd'} size={phone ? 18 : 10} /></button>
    {menu ? <Float at={menu} onClose={() => setMenu(null)} className="menu tkd-m" width={230}>
      <button onClick={() => run((w) => { g.edit(w, main.current, { again: on, after: close }) })}><Icon n="edit" size={14} />시킬 말을 고쳐서 넘기기</button>
      {t.botId === INBOX_ID ? null : <button onClick={() => run((w) => { g.cont(w); close() })}><Icon n="chat" size={14} />하던 세션에 이어서 넘기기</button>}
      <button onClick={() => run((w) => g.give(w, null, { to: g.orchId, again: on, after: close }))}><Icon n="sub" size={14} />오케스트레이터에게 맡기기</button></Float> : null}</span>
}
