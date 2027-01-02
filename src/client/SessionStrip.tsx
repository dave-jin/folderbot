import { useEffect, useState } from 'react'
import type { Bot, SessionInfo } from '../core/types'
import { api } from './api'
import { sessionUnread } from '../core/unread'
import { autoKind, sessArea } from '../core/autoArea'
import { askBadge, askLabel, askLifted } from '../core/askMark'
import { askOpened, useAskNow, useAskPrefs } from './askUi'
import { Icon } from './FolderBot'
import { deleteSession, type Say } from './Sheets'
import { startSession } from './newSession'
import { refreshModels } from './consts'
import { Mark, VendorMark, useProviders } from './Brand'
import { Float, anchorOf, type Anchor } from './Float'
import { PROVIDER_LABEL, type ProviderId } from '../core/agents'
import { fmtElapsed, fmtTime, useStore } from './store'
import { useEsc } from './esc'
import { errText } from './errText'

/**
 * 세션 목록 — 이 파일이 세션을 다루는 일(새 세션 · 이름 고치기 · 지우기 · 묻는 세션 올리기 · 채팅/자동화 가르기)의 한 자리다.
 *
 * - 데스크톱: 프로젝트의 «할 일» 탭 맨 아래 «대화» 묶음(`App.tsx` 의 `PjTalks`). 채팅 머리줄 아래의 탭 줄(2026-11-13)은
 *   OT · 2027-01-02 «할 일 하나에 대화 하나» 로 걷어냈다 — 대화는 이제 할 일에서 연다.
 * - 폰: 줄을 세우지 않는다. 채팅 머리줄의 단추가 `SessionSheet`(바닥 시트)를 연다.
 * - 목록의 줄(`SessionRows`)은 두 자리가 같이 쓴다.
 *
 * 지킨 결정 — 자동화 세션은 따로 접어 둔다(10/12 «내가 가급적 사용하지 않도록») · 묻는 중인 바깥 세션은 맨 앞으로(10/25) ·
 * 세션 이름 오른쪽의 회사 표식(9/13) · 이름은 그 자리에서 고친다(9/15) · 지우면 묻지 않고 10초 되돌리기(11/13) ·
 * 에이전트가 둘 이상이면 새 세션 때 고른다(하나면 묻지 않는다).
 */
type Go = (botId: string, sid?: string) => void
type Dot = 'run' | 'wait' | 'err' | 'unread' | 'none'
const dotOf = (x: SessionInfo): Dot => (x.state === 'running' ? 'run' : x.state === 'awaiting_input' ? 'wait' : x.state === 'error' ? 'err' : sessionUnread(x.lastReplyAt, x.readAt) ? 'unread' : 'none')

function Ticking({ from }: { from?: number }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(t) }, [])
  return <>{fmtElapsed(from)}</>
}

export function useSessionOps(bot: Bot, sessions: SessionInfo[], sessionId: string | undefined, go: Go, say: Say) {
  const { s, dispatch } = useStore()
  const provs = useProviders()
  const [pick, setPick] = useState<Anchor | null>(null)
  const [ap] = useAskPrefs()
  const askNow = useAskNow(sessions.some((x) => x.asks?.length))
  const lifted = ap.lift ? askLifted(sessions, askNow) : []
  const liftedIds = new Set(lifted.map((x) => x.s.id))
  const chat = sessions.filter((x) => sessArea(x) === 'chat' && !liftedIds.has(x.id))
  const auto = sessions.filter((x) => sessArea(x) === 'auto' && !liftedIds.has(x.id))
  const askHl = ap.expand ? new Set(auto.filter((x) => askBadge(x, askNow)?.state === 'asking').map((x) => x.id)) : new Set<string>()
  const newSession = (vendor?: ProviderId) => {
    setPick(null)
    // 누르는 순간 그 세션으로 간다 — 만들기는 뒤에서, 실패하면 되돌리고 알린다(`newSession.ts`)
    startSession({ bot, name: `${bot.orchestrator ? '주제' : '대화'} ${sessions.filter((x) => sessArea(x) === 'chat').length + 1}`, vendor: vendor ?? provs[0]?.id, defaults: s.defaults, dispatch, go, prev: sessionId, say, after: () => void refreshModels() })
  }
  /** 새 세션 단추 — 에이전트가 둘 이상이면 고르게 하고, 하나면 바로 만든다 */
  const askNew = (el: HTMLElement) => { if (provs.length > 1) setPick(anchorOf(el)); else newSession() }
  const [ren, setRen] = useState<{ id: string; v: string } | null>(null)
  const saveRen = async () => {
    const r = ren; if (!r) return
    setRen(null)
    const name = r.v.trim()
    const was = sessions.find((x) => x.id === r.id)
    if (!name || !was || name === was.name) return
    try { await api(`/sessions/${r.id}/rename`, { body: { name } }) } catch (e) { say(errText('이름을 못 바꿨어요', e)) }
  }
  /** 지우기 — 묻지 않고 지운 뒤 10초 되돌리기(`deleteSession`). 지운 게 지금 보는 세션이면 남은 첫 세션으로 간다 */
  const del = async (x: SessionInfo) => {
    const wasCur = x.id === sessionId
    try {
      await deleteSession(x, say, () => { const left = sessions.filter((y) => y.id !== x.id && sessArea(y) === 'chat'); if (wasCur) go(bot.id, left[0]?.id) }, () => { if (wasCur) go(bot.id, x.id) })
    } catch (e) { say(errText('대화를 못 지웠어요', e)) }
  }
  const pickEl = pick ? <Float at={pick} onClose={() => setPick(null)}>{provs.map((pv) => <button key={pv.id} onClick={() => newSession(pv.id)}><Mark id={pv.id} size={14} /><span>{PROVIDER_LABEL[pv.id]}</span></button>)}</Float> : null
  return { provs, lifted, chat, auto, askHl, askNow, newSession, askNew, ren, setRen, saveRen, del, pickEl }
}
type Ops = ReturnType<typeof useSessionOps>
type Lift = Ops['lifted'][number]

const renInput = (ops: Ops) => <input autoFocus className="rin" value={ops.ren?.v ?? ''} onChange={(e) => ops.setRen({ id: ops.ren!.id, v: e.target.value })}
  onFocus={(e) => e.currentTarget.select()} onBlur={() => void ops.saveRen()} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}
  onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); void ops.saveRen() } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ops.setRen(null) } }} />

/**
 * 목록의 줄 — 프로젝트의 «대화» 묶음 · 관리자의 지난 주제 · 폰 시트가 같이 쓴다. 종전 오른쪽 패널의 세션 줄과 같은 모양(`.srow`)이다.
 * `autoOpen` 을 주면 끝에 접히는 «자동화» 묶음을 세운다.
 */
export function SessionRows({ bot, ops, rows, lifts = [], sessionId, go, onPicked, withAuto, withNew }: { bot: Bot; ops: Ops; rows: SessionInfo[]; lifts?: Lift[]; sessionId?: string; go: Go; onPicked?: () => void; withAuto?: boolean; withNew?: boolean }) {
  const { auto, askHl, askNow } = ops
  const pickS = (id: string) => { go(bot.id, id); onPicked?.() }
  // 지금 보는 세션이 자동화거나 그 안에 묻는 세션이 있으면 펼쳐 보인다 — 머리 줄을 누르면 그 묶음을 보는 동안은 접힌다
  const [open, setOpen] = useState<boolean>(() => { try { return localStorage.getItem(`fb:sauto:${bot.id}`) === '1' } catch { return false } })
  useEffect(() => { try { setOpen(localStorage.getItem(`fb:sauto:${bot.id}`) === '1') } catch { setOpen(false) } }, [bot.id])
  const viewingAuto = auto.some((x) => x.id === sessionId)
  const forced = viewingAuto || askHl.size > 0
  const shutKey = `${viewingAuto ? sessionId : ''}|${[...askHl].join(',')}`
  const [shut, setShut] = useState<string | null>(null)
  const autoOpen = open || (forced && shut !== shutKey)
  const togAuto = () => { const next = !autoOpen; setOpen(next); try { localStorage.setItem(`fb:sauto:${bot.id}`, next ? '1' : '0') } catch { /* 저장 못 해도 화면은 바뀐다 */ } setShut(next ? null : forced ? shutKey : null) }
  // CW · 갈아탄 옛 채널·옛 소통은 둘부터 한 줄로 접는다(2026-12-28 Dave) — 지금 쓰는 세션이 옛 판 사이에 묻히지 않게. 보고 있거나 묻는 중이면 펼친다
  const past = auto.filter((x) => x.exChannel || x.exComm)
  const foldPast = past.length > 1
  const [pastSet, setPastSet] = useState(false)
  useEffect(() => { setPastSet(false) }, [bot.id])
  const pastForced = past.some((x) => x.id === sessionId || askHl.has(x.id))
  const pastOpen = pastSet || pastForced
  const autoDot = auto.some((x) => x.state === 'awaiting_input') ? 'wait' : auto.some((x) => x.state === 'running') ? 'run' : ''
  const liftRow = ({ s: x, b }: Lift) => <button key={x.id} data-sid={x.id} className={`srow asklift ${b.state} ${x.id === sessionId ? 'on' : ''}`} onClick={() => { if (b.state === 'answered') askOpened(x.id); pickS(x.id) }}><span className={`dot ${b.state === 'asking' ? (x.state === 'awaiting_input' ? 'wait' : 'run') : b.err ? 'err' : 'unread'}`} style={{ marginTop: 6 }} /><span className="n">{askLabel(b, askNow)}<small>{x.name}</small></span><span className="m">{fmtTime(b.state === 'asking' ? b.at : b.doneAt ?? b.at)}</span></button>
  const row = (x: SessionInfo) => ops.ren?.id === x.id
    ? <div key={x.id} className="srow edit"><span className="dot none" />{renInput(ops)}</div>
    : <button key={x.id} data-sid={x.id} className={`srow ${x.id === sessionId ? 'on' : ''} ${sessionUnread(x.lastReplyAt, x.readAt) ? 'unread' : ''} ${autoKind(x) ? 'auto' : ''} ${askHl.has(x.id) ? 'askhl' : ''}`} onClick={() => pickS(x.id)} onDoubleClick={(e) => { e.stopPropagation(); ops.setRen({ id: x.id, v: x.name }) }}><span className={`dot ${dotOf(x)}`} /><span className="n">{x.name}</span>{autoKind(x) ? <span className="ak">{autoKind(x)}</span> : null}<VendorMark vendor={x.vendor} size={11} /><span className="m">{x.state === 'running' ? <Ticking from={x.turnStartedAt} /> : x.hibernated ? '절전' : fmtTime(x.lastActivity)}</span><span className="ib ren" title="이름 바꾸기 (두 번 누르기)" onClick={(e) => { e.stopPropagation(); ops.setRen({ id: x.id, v: x.name }) }}><Icon n="edit" size={11} /></span><span className="ib del" title="대화 지우기" onClick={(e) => { e.stopPropagation(); void ops.del(x) }}><Icon n="x" size={11} /></span></button>
  return <>
    {lifts.map(liftRow)}{rows.map(row)}
    {withNew ? <button className="srow sadd" onClick={(e) => { ops.askNew(e.currentTarget as HTMLElement); if (ops.provs.length <= 1) onPicked?.() }}><Icon n="plus" size={11} color="var(--t3)" /><span className="n">새 대화</span></button> : null}
    {withAuto && auto.length ? <>{rows.length || lifts.length || withNew ? <hr className="shr" /> : null}<button className="srow autoh" onClick={togAuto} aria-expanded={autoOpen} title="소통·연결 채널·루틴처럼 봇이 스스로 쓰는 대화 — 오래된 것은 저절로 정리돼요"><Icon n={autoOpen ? 'chevd' : 'chev'} size={9} color="var(--t3)" /><span className="n">자동화</span>{autoDot ? <span className={`dot ${autoDot}`} /> : null}<span className="m">{auto.length}</span></button>{autoOpen ? (foldPast ? auto.filter((x) => !past.includes(x)) : auto).map(row) : null}{autoOpen && foldPast ? <><button className="srow autoh" data-past onClick={() => setPastSet(!pastOpen)} aria-expanded={pastOpen} disabled={pastForced} title="새 대화로 넘어가고 남은 옛 채널 — 7일 지나면 저절로 정리돼요"><Icon n={pastOpen ? 'chevd' : 'chev'} size={9} color="var(--t3)" /><span className="n">지난 채널</span><span className="m">{past.length}</span></button>{pastOpen ? past.map(row) : null}</> : null}</> : null}
  </>
}

/** 폰 · 채팅 머리줄의 단추가 여는 세션 목록(바닥 시트) */
export function SessionSheet({ bot, sessions, sessionId, go, say, onClose, onPresent }: { bot: Bot; sessions: SessionInfo[]; sessionId?: string; go: Go; say: Say; onClose: () => void; onPresent?: () => void }) {
  // 세션을 고르거나 새로 만들면 시트는 닫힌다(에이전트를 고른 뒤에 만드는 길 포함)
  const ops = useSessionOps(bot, sessions, sessionId, (b, sid) => { go(b, sid); onClose() }, say)
  useEsc(onClose)
  return <>
    <div className="backdrop" onClick={onClose} />
    <div className="tsheet sesssheet" role="dialog" aria-modal="true" aria-label="대화">
      <div className="grip" />
      <div className="ssh"><b>대화</b><span className="c">{ops.chat.length + ops.lifted.length}</span><button className="ib mx" onClick={onClose} title="닫기" aria-label="닫기"><Icon n="x" size={14} /></button></div>
      <div className="ssb"><SessionRows bot={bot} ops={ops} rows={ops.chat} lifts={ops.lifted} sessionId={sessionId} go={go} onPicked={onClose} withAuto /></div>
      {/* 새 세션은 목록 밖 발에 둔다 — 세션이 많아 목록이 밀려도 늘 보인다 */}
      <div className="ssf"><button className="srow sadd" onClick={(e) => { ops.askNew(e.currentTarget as HTMLElement); if (ops.provs.length <= 1) onClose() }}><Icon n="plus" size={12} color="var(--t2)" /><span className="n">새 대화</span></button>
        {/* 보여 주기 보기 — 폰은 여기서 켠다(머리줄에 단추를 하나 더 세우지 않는다 · 2026-11-15 목업). 끄는 자리는 머리줄 오른쪽의 [끝내기] */}
        {onPresent ? <button className="srow spres" onClick={onPresent}><Icon n="eye" size={12} color="var(--t2)" /><span className="n">보여 주기</span><span className="spd">말과 답만 크게</span></button> : null}</div>
      {ops.pickEl}
    </div>
  </>
}

/**
 * 폰 · 채팅 머리줄 오른쪽 끝의 ＋ (2026-12-03 Dave «목업대로» — `03_디자인/2026-12-02_한-줄기-오케스트레이터-목업` «폰 ＋»).
 * 종전에는 세션 ▾ → 시트 → «＋ 새 세션» 으로 두 번 눌러야 했다. 데스크톱의 탭 줄 ＋ 와 같은 일을 한다 —
 * 에이전트가 하나면 바로 새 세션, 둘 이상이면 작은 목록에서 고른다. 시트 발의 «＋ 새 세션» 은 그대로 둔다.
 * 오케스트레이터(한 줄기)에서는 «새 주제» 가 된다 — 같은 줄기에 구분선을 넣고 새 CLI 세션으로 넘어간다.
 */
export function PhoneNewBtn({ bot, sessions, sessionId, go, say, label = '새 대화' }: { bot: Bot; sessions: SessionInfo[]; sessionId?: string; go: Go; say: Say; label?: string }) {
  const ops = useSessionOps(bot, sessions, sessionId, go, say)
  return <>
    <button className="rb glassb hb-new" data-phone-new aria-label={label} title={label} onClick={(e) => ops.askNew(e.currentTarget)}><Icon n="plus" size={20} /></button>
    {ops.pickEl}
  </>
}

/** 데스크톱 · 오케스트레이터 머리줄의 «새 주제» — 세션 줄이 없는 한 줄기에서 새 CLI 세션을 연다(앞 주제는 줄기 맨 위 «‹ 이전 주제» 로 닿는다) */
export function DeskNewTopic({ bot, sessions, sessionId, go, say }: { bot: Bot; sessions: SessionInfo[]; sessionId?: string; go: Go; say: Say }) {
  const ops = useSessionOps(bot, sessions, sessionId, go, say)
  return <>
    <button className="btn sm" data-new-topic title="새 주제 (⌘N) — 앞 내용은 그대로 두고 새로 시작해요" onClick={(e) => ops.askNew(e.currentTarget)}><Icon n="plus" size={12} />새 주제</button>
    {ops.pickEl}
  </>
}

/** 오케스트레이터 «작업» 목록 끝의 접힌 칸 — 지난 주제(채팅 세션)와 봇끼리 · 루틴 세션. 세션 줄을 없앤 대신 옛 세션은 여기서 닿는다 */
export function OrchTopics({ bot, sessions, sessionId, go, say }: { bot: Bot; sessions: SessionInfo[]; sessionId?: string; go: Go; say: Say }) {
  const ops = useSessionOps(bot, sessions, sessionId, go, say)
  const [open, setOpen] = useState(false)
  return <div className="otg topics" data-otg="topics">
    <button className="oth tog" onClick={() => setOpen(!open)} aria-expanded={open}><Icon n={open ? 'chevd' : 'chev'} size={9} /><span>지난 주제 · 봇끼리 · 루틴</span><b>{ops.chat.length + ops.auto.length}</b></button>
    {open ? <div className="otlist"><SessionRows bot={bot} ops={ops} rows={ops.chat} lifts={ops.lifted} sessionId={sessionId} go={go} withAuto /></div> : null}
    {ops.pickEl}
  </div>
}
