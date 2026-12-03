import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ChatItem, PermissionRequest, SessionInfo } from '../core/types'
import { PHASE_LABEL, orchTaskRows, resolveBot, sendSid, taskPhase, type ReplySum, type TaskPhase, type TaskRow } from '../core/oneThread'
import { Icon } from './FolderBot'
import { fmtTime, useStore } from './store'
import { useEsc } from './esc'

/**
 * 한 줄기 오케스트레이터의 화면 조각 (ON · 2026-12-03 Dave «가안»). 순수 판정은 `core/oneThread.ts`.
 * - `TaskCard` — 대화 안 `bot_send` 한 번 = 카드 하나. 맡긴 세션의 지금 상태 · 걸린 승인은 카드 안에서 바로 답한다 · [열기 ›]
 * - `OrchTasks` — «작업» 목록(데스크톱 오른쪽 패널 · 폰은 `TaskChip` → 시트)
 * - `ReturnChip` — 카드에서 폴더 봇 세션으로 넘어갔을 때 «‹ 오케스트레이터로»
 */
type Go = (botId: string, sid?: string) => void
type Tool = Extract<ChatItem, { kind: 'tool' }>
/** 대화 줄(`Item`)이 화면 이동을 부를 수 있게 — Chat 이 내려 준다 */
export const GoCtx = createContext<Go | null>(null)

/* ── 돌아가기 표식 — 카드에서 넘어간 폴더 봇에서만 «‹ 오케스트레이터로» 가 선다 ── */
const RET_KEY = 'fb:ret-orch'
type Ret = { botId: string; sid: string; orchSid: string }
const readRet = (): Ret | null => { try { return JSON.parse(sessionStorage.getItem(RET_KEY) ?? '') as Ret } catch { return null } }
export function setRet(r: Ret | null): void {
  try { if (r) sessionStorage.setItem(RET_KEY, JSON.stringify(r)); else sessionStorage.removeItem(RET_KEY) } catch { /* 저장 못 하면 칩이 안 설 뿐 */ }
  window.dispatchEvent(new Event('fb:ret-orch'))
}
function useRet(): Ret | null {
  const [r, set] = useState(readRet)
  useEffect(() => { const f = () => set(readRet()); window.addEventListener('fb:ret-orch', f); return () => window.removeEventListener('fb:ret-orch', f) }, [])
  return r
}
/** 이 봇 대화 위에 «‹ 오케스트레이터로» 가 서나 — Chat 이 본문을 칩 아래로 내릴 때 쓴다 */
export function useRetShown(botId: string): boolean { const r = useRet(); return !!r && r.botId === botId }
/** 폴더 봇 대화 위의 «‹ 오케스트레이터로» — 카드에서 넘어온 그 봇에서만 선다. 누르면 넘어오기 전 오케스트레이터 대화로 */
export function ReturnChip({ botId, go }: { botId: string; go: Go }) {
  const r = useRet()
  if (!r || r.botId !== botId) return null
  return <button className="retorch glassb" data-ret-orch onClick={() => { setRet(null); go('orch', r.orchSid) }}><Icon n="back" size={12} /><span>오케스트레이터로</span></button>
}

const PHASE_DOT: Record<TaskPhase, string> = { sending: 'run', queued: 'idle', sent: 'idle', run: 'run', wait: 'wait', done: 'done', err: 'err', gone: 'idle' }

/**
 * 작업 카드 — 오케스트레이터가 폴더 봇에게 맡긴 일 하나.
 * 🔴 승인 전문은 카드 안에 그대로 선다(`perm` = 그 세션의 승인 카드) — 오케스트레이터에서 바로 허용 · 고쳐서 · 거부.
 * ⚠ 같은 소통 세션에 뒤로 또 맡겼으면(`later`) 이 카드는 «답이 왔나» 만 말한다(`taskPhase`).
 */
export function TaskCard({ it, later, fromSid, perm }: { it: Tool; later: boolean; fromSid: string; perm: (p: PermissionRequest, sid: string) => ReactNode }) {
  const { s } = useStore()
  const go = useContext(GoCtx)
  const tb = resolveBot(it.input?.bot, s.bots)
  const sid = sendSid(it)
  const sess = sid ? Object.values(s.sessionsByBot).flat().find((x) => x.id === sid) : undefined
  const perms = sid ? s.pending[sid] ?? sess?.pending ?? [] : []
  const phase = taskPhase(it, sess, later ? 0 : perms.length, later)
  const text = typeof it.input?.text === 'string' ? it.input.text : ''
  const name = tb ? (tb.orchestrator ? '오케스트레이터' : tb.displayName || tb.name) : String(it.input?.bot ?? '폴더 봇')
  // OS · 답 요약은 이 카드의 일에 온 답일 때만 — 같은 세션에 뒤로 또 맡긴 카드(later)의 요약은 마지막 카드 몫이다
  const sum = !later && sess?.replySum && sess.replySum.at >= it.t ? sess.replySum : undefined
  const open = () => { if (!go || !tb) return; if (fromSid) setRet({ botId: tb.id, sid: sid ?? '', orchSid: fromSid }); go(tb.id, sid) }
  return <div className={`taskcard ${phase}`} data-task={sid ?? ''} data-phase={phase}>
    <div className="tch">
      <span className="csdot" style={{ background: tb?.color ?? 'var(--t3)' }} />
      <b className="tnm">{name}</b>
      <span className="tvia">에게 맡김</span>
      <span className={`tst ${PHASE_DOT[phase]}`}>{phase === 'run' || phase === 'sending' ? <span className="spin run" /> : <i />}{PHASE_LABEL[phase]}</span>
      <span className="sp" />
      {tb && sid ? <button className="op" data-task-open onClick={open} title={`${name} 의 그 세션 열기`}><span>열기</span><Icon n="chev" size={10} /></button> : null}
    </div>
    {text ? <div className="tcx">{text}</div> : null}
    {phase === 'wait' && sid && perms.length ? <div className="tperm">{perms.map((p) => <div key={p.requestId}>{perm(p, sid)}</div>)}</div> : null}
    {phase === 'wait' && !perms.length ? <div className="tnote">{name} 가 질문을 남겼어요 — [열기] 에서 답해 주세요</div> : null}
    {phase === 'done' && sum ? <TaskSum sum={sum} /> : null}
    {phase === 'done' && !sum ? <div className="tnote">{sess?.lastReplyAt ? `답이 왔어요 · ${fmtTime(sess.lastReplyAt)} — 내용은 [열기] 에서` : '답이 왔어요 — 내용은 [열기] 에서'}</div> : null}
    {phase === 'err' && it.isError ? <div className="tnote err">{(it.result ?? '보내지 못했어요').slice(0, 300)}</div> : null}
  </div>
}

/** OS · 작업 카드 밑 답 요약 — 두세 줄 + [답 전문 ⌄]. Haiku 를 기다리는 동안은 앞 세 줄을 흐리게 «요약하는 중…» */
function TaskSum({ sum }: { sum: ReplySum }) {
  const [full, setFull] = useState(false)
  const head = sum.via === 'llm' ? '요약' : sum.via === 'wait' ? '요약하는 중…' : '답'
  return <div className={`tsum ${sum.via}`} data-task-sum={sum.via}>
    <div className="tsk">{head} · {fmtTime(sum.at)}</div>
    {full ? <div className="tsfull" data-task-full>{sum.full}</div> : <ul>{sum.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
    <button className="tsmore" data-task-more aria-expanded={full} onClick={() => setFull(!full)}>{full ? '접기' : '답 전문'}<Icon n="chevd" size={9} /></button>
  </div>
}

const ROW_LINE: Record<TaskRow['kind'], (r: TaskRow) => string> = {
  wait: (r) => { const p = r.s.pending?.[0]; return p ? (p.ask ? '질문에 답해 주세요' : `허용을 기다려요 — ${p.displayName}`) : '내 답을 기다려요' },
  run: (r) => r.s.activity || (r.why === 'routine' ? '루틴 — 일하는 중' : '하는 중'),
  done: (r) => `${r.s.lastReplyAt ? fmtTime(r.s.lastReplyAt) : ''} 끝남`,
}

export function useOrchTasks(): { wait: TaskRow[]; run: TaskRow[]; done: TaskRow[]; n: number } {
  const { s } = useStore()
  const orch = s.bots.find((b) => b.orchestrator)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(t) }, [])
  return useMemo(() => {
    const live = new Set(s.bots.map((b) => b.id))
    const all = Object.values(s.sessionsByBot).flat().filter((x) => live.has(x.botId))
    const g = orchTaskRows(all, orch?.id ?? 'orch', now)
    return { ...g, n: g.wait.length + g.run.length + g.done.length }
  }, [s.sessionsByBot, s.bots, orch?.id, now])
}

/**
 * «작업» 목록 — 내 답을 기다림 / 지금 도는 일 / 오늘 끝남. 줄을 누르면 그 세션으로 가고, 거기서 «‹ 오케스트레이터로» 로 돌아온다.
 * 봇끼리 오간 말과 루틴은 본 줄기에 서지 않고 여기에만 있다.
 */
export function OrchTasks({ fromSid, onPicked, extra }: { fromSid?: string; onPicked?: () => void; extra?: ReactNode }) {
  const { s } = useStore()
  const go = useContext(GoCtx)
  const g = useOrchTasks()
  const nameOf = (id: string) => { const b = s.bots.find((x) => x.id === id); return b ? (b.orchestrator ? '오케스트레이터' : b.displayName || b.name) : id }
  const colorOf = (id: string) => s.bots.find((x) => x.id === id)?.color ?? 'var(--t3)'
  const pickRow = (x: SessionInfo) => { if (!go) return; if (fromSid && x.botId !== 'orch') setRet({ botId: x.botId, sid: x.id, orchSid: fromSid }); go(x.botId, x.id); onPicked?.() }
  const grp = (k: TaskRow['kind'], title: string, rows: TaskRow[]) => <div className={`otg ${k}`} data-otg={k}>
    <div className="oth"><span>{title}</span><b>{rows.length}</b></div>
    {rows.length ? rows.slice(0, 12).map((r) => <button key={r.s.id} className="otr" data-otr={r.s.id} onClick={() => pickRow(r.s)}>
      <span className={`dot ${k === 'wait' ? 'wait' : k === 'run' ? 'run' : 'done'}`} />
      <span className="csdot" style={{ background: colorOf(r.s.botId) }} />
      <span className="otm"><b>{nameOf(r.s.botId)}</b><small>{r.why === 'routine' ? `루틴 · ${r.s.routine}` : r.s.name} · {ROW_LINE[k](r)}</small></span>
      <Icon n="chev" size={10} color="var(--t3)" />
    </button>) : <div className="ote">{k === 'wait' ? '기다리는 답이 없어요' : k === 'run' ? '지금 도는 일이 없어요' : '오늘 끝난 일이 아직 없어요'}</div>}
    {rows.length > 12 ? <div className="ote">그 밖에 {rows.length - 12}개</div> : null}
  </div>
  return <div className="orchtasks" data-orch-tasks>
    {grp('wait', '내 답 기다림', g.wait)}
    {grp('run', '지금 도는 일', g.run)}
    {grp('done', '오늘 끝남', g.done)}
    {extra}
  </div>
}

/** 폰 · 오케스트레이터 줄기 위의 «작업 N · 기다림 M» 칩 → 바닥 시트 */
export function TaskChip({ fromSid, extra }: { fromSid?: string; extra?: ReactNode }) {
  const g = useOrchTasks()
  const [open, setOpen] = useState(false)
  return <>
    <button className={`taskchip glassb ${g.wait.length ? 'has-wait' : ''}`} data-task-chip onClick={() => setOpen(true)}>
      <Icon n="sub" size={12} /><span>작업 {g.n}</span>{g.wait.length ? <><span className="sepd">·</span><b>기다림 {g.wait.length}</b></> : null}
    </button>
    {open ? <TaskSheetOrch fromSid={fromSid} onClose={() => setOpen(false)} extra={extra} /> : null}
  </>
}
function TaskSheetOrch({ fromSid, onClose, extra }: { fromSid?: string; onClose: () => void; extra?: ReactNode }) {
  useEsc(onClose)
  return <>
    <div className="backdrop" onClick={onClose} />
    <div className="tsheet sesssheet orchsheet" role="dialog" aria-modal="true" aria-label="작업">
      <div className="grip" />
      <div className="ssh"><b>작업</b><button className="ib mx" onClick={onClose} title="닫기" aria-label="닫기"><Icon n="x" size={14} /></button></div>
      <div className="ssb"><OrchTasks fromSid={fromSid} onPicked={onClose} extra={extra} /></div>
    </div>
  </>
}

/** 오케스트레이터 줄기 맨 위 — 앞 주제가 있으면 «‹ 이전 주제 · 이름» 구분선. 누르면 그 주제로 */
export function PrevTopicLine({ prev, onOpen }: { prev: SessionInfo; onOpen: () => void }) {
  return <div className="topicmark" role="separator"><button data-prev-topic onClick={onOpen}><Icon n="back" size={10} /><span>이전 주제 · {prev.name}</span><small>{fmtTime(prev.lastActivity)}</small></button></div>
}
/** 압축 구분선 — 앞 대화는 위에 그대로 남고, 봇의 기억만 요약으로 바뀌었다 */
export function CompactLine() {
  return <div className="topicmark compact" role="separator" data-compact-line><span>여기까지 요약했어요 — 앞 내용은 위에 그대로 있어요</span></div>
}
