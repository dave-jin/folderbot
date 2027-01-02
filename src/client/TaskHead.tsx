import { useRef, useState, type ReactNode } from 'react'
import { api } from './api'
import { errText } from './errText'
import { Mark, useProviders } from './Brand'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Seg } from './Modal'
import { Dot } from './TaskSess'
import { DayPop, FolderPop, dayWord } from './dayParts'
import { NoFolder } from './Work'
import { askConfirm, askName, deleteSession, type Say } from './Sheets'
import { fmtTime, useStore } from './store'
import { INBOX_ID } from '../core/day'
import { ofOrch } from '../core/loose'
import { stateOf } from '../core/taskSess'
import { plainTitle } from '../core/docTodo'
import { ro } from '../core/askMark'
import { PROVIDER_LABEL, type ProviderId } from '../core/agents'
import type { Ctx } from './TaskKit'
import type { TWork } from './Work'
import type { SessionInfo } from '../core/types'

/**
 * 할 일 머리 (OT · 2027-01-02 Dave «하나만 보이기» · 시안 `할일-대화-시안_2.html`).
 *
 * 할 일 하나에 대화가 하나라서 머리도 하나다 — 문서 칸과 대화 칸 위에 함께 걸치고, 어느 프로젝트의 일인지와 언제 할지를 여기서 바꾼다.
 * 앞의 대화는 지우지 않고 «지난 대화» 로 남는다. 폰에서는 같은 것이 대화 화면과 문서 화면의 위에 선다.
 */
export interface HeadP {
  w: TWork
  /** 지금 보이는 대화 — 지난 대화일 수도 있다 */
  cur?: SessionInfo
  /** 할 일을 고치는 손 — 할 일을 아직 못 읽었으면 없다 */
  x: Ctx | null
  acts: WorkActs
  phone: boolean
  /** ‹ — 어디로 돌아가나 */
  back?: { name: string; run: () => void }
  /** 문서 칸 — 펴고 접는다 */
  doc?: { on: boolean; toggle: () => void }
  /** 할 일과 문서가 둘 다 있다 — 문서 칸에 무엇을 세울까 */
  pane?: { v: 'task' | 'file'; set: (v: 'task' | 'file') => void }
  /** 폰 — 대화와 문서를 오간다 */
  tab?: { v: 'chat' | 'doc'; set: (v: 'chat' | 'doc') => void }
  onNew?: () => void
  onPresent?: () => void
  onFocus?: () => void
  onGive?: () => void
  fresh: (vendor?: ProviderId) => void
  open: (x: SessionInfo) => void
  sync?: ReactNode
}
type Pop = { k: 'proj' | 'only' | 'day' | 'past' | 'more' | 'agent'; at: Anchor }
export function TaskHead(p: HeadP) {
  const { s } = useStore(), { w, cur, x, acts, phone } = p, t = w.todo, provs = useProviders(), more = useRef<HTMLButtonElement>(null)
  const [pop, setPop] = useState<Pop | null>(null), close = () => setPop(null), at = (k: Pop['k'], right = false) => (e: React.MouseEvent<HTMLElement>) => { const open = e.detail === 0 ? pop?.k : was.current; was.current = undefined; setPop(open === k ? null : { k, at: anchorOf(e.currentTarget, { right }) }) }
  // 같은 단추를 다시 누르면 닫힌다 — 누르는 순간 바깥 누르기가 먼저 닫아 버려, 눌리기 전에 무엇이 떠 있었는지 적어 둔다
  const was = useRef<Pop['k'] | undefined>(undefined), note = () => { was.current = pop?.k }
  const own = cur && ofOrch(cur), bot = own ? s.bots.find((b) => b.orchestrator) : s.bots.find((b) => b.id === (cur && !cur.loose ? cur.botId : w.botId)), title = plainTitle(t?.title ?? w.title)
  const today = x?.d.day ?? '', past = cur && w.cur && cur.id !== w.cur.id, talks = [...(w.cur ? [w.cur] : []), ...w.past], when = t?.sched ?? '', auto = !!cur && !t && (own || !!cur.routine || !!cur.channel || !!cur.comm)
  const name = bot ? (bot.orchestrator ? '관리자' : bot.displayName || bot.name) : '프로젝트 없음', moving = cur?.moving
  const run = (f: () => void) => () => { close(); f() }
  const newTalk = () => { close(); if (provs.length > 1 && more.current) setPop({ k: 'agent', at: anchorOf(more.current, { right: true }) }); else p.fresh() }
  const chip = <button className={`th-p ${bot ? '' : 'no'}`} data-th-proj title={own || auto || t?.rel ? name : '다른 프로젝트로 옮기기'} disabled={!!own || auto || !!t?.rel} onClick={at('proj')}>{bot ? <FolderBot color={bot.color} size={14} mono mood="idle" /> : <NoFolder size={14} />}<span className="el">{moving ? '옮기는 중' : name}</span></button>
  const dayBtn = auto || t?.done ? null : <button className={`th-d ${when ? '' : 'no'}`} data-th-day title="언제 할까요?" onClick={at('day', phone)}><Icon n="cal" size={13} /><span>{when ? dayWord(when, today) : t?.someday ? '언젠가' : '날짜'}</span></button>
  const pastBtn = talks.length > 1 ? past ? <button className="th-d" data-th-now onClick={() => w.cur && p.open(w.cur)}>지금 대화로</button> : <button className="th-d" data-th-past onClick={at('past', true)}>{w.pastWait ? <Dot k="wait" title="지난 대화가 답을 기다려요" /> : null}지난 대화 {talks.length - 1}</button> : null
  const check = t ? <label className="th-c"><input type="checkbox" className="chk" checked={!!t.done} disabled={!x} onChange={() => x && void x.done(t)} aria-label={`«${title}» 끝냄`} /></label> : null
  const keep = !t && cur && !auto ? <button className="btn sm" data-th-keep onClick={() => void acts.keep(cur)}>할 일로 남기기</button> : null
  const moreBtn = <button ref={more} className={phone ? 'rb glassb' : 'ib'} data-th-more title="더 보기" aria-label="더 보기" aria-haspopup="menu" aria-expanded={pop?.k === 'more'} onClick={at('more', true)}><Icon n="more" size={phone ? 20 : 14} /></button>
  const pane = p.pane ? <Seg label="문서 칸에 볼 것" cls="th-s" value={p.pane.v} options={[['task', '할 일'], ['file', '문서']] as const} onChange={p.pane.set} /> : null
  const pops = <>
    {pop?.k === 'proj' || pop?.k === 'only' ? <FolderPop at={pop.at} inbox={!!bot} title={pop.k === 'only' ? '대화만 어디로 옮길까요?' : '어느 프로젝트로 옮길까요?'} onClose={close} onPick={(id, n) => { const only = pop.k === 'only'; close(); void acts.move(w, cur, id, n, only) }} /> : null}
    {pop?.k === 'day' ? <DayPop at={pop.at} day={today} cur={when} title="언제 할까요?" none={when || t?.someday ? '날짜 빼기' : false} someday={t && !t.someday && x ? () => { close(); void x.someday(t) } : undefined} onClose={close} onPick={(k) => { close(); if (t && x) void x.toDay(t, k); else if (cur) void acts.keep(cur, k) }} /> : null}
    {pop?.k === 'past' ? <Float at={pop.at} onClose={close} className="menu th-m" width={280} sheet="이 일의 대화">{talks.map((v, i) => <button key={v.id} data-sid={v.id} className={v.id === cur?.id ? 'on' : ''} onClick={run(() => p.open(v))}><Dot k={stateOf(v)} /><span className="el">{i ? v.name : `지금 — ${v.name}`}</span><span className="k">{fmtTime(v.lastActivity)}</span></button>)}</Float> : null}
    {pop?.k === 'agent' ? <Float at={pop.at} onClose={close} sheet="누구와 새로 시작할까요?">{provs.map((v) => <button key={v.id} onClick={run(() => p.fresh(v.id))}><Mark id={v.id} size={14} /><span>{PROVIDER_LABEL[v.id]}</span></button>)}</Float> : null}
    {pop?.k === 'more' ? <Float at={pop.at} onClose={close} className="menu th-m" width={240} sheet={title}>
      {p.onFocus && !t?.done ? <button data-focus-new onClick={run(p.onFocus)}><Icon n="play" size={14} /><span className="el">25분 집중</span></button> : null}
      {cur && !auto ? <button data-th-fresh onClick={newTalk}><Icon n="plus" size={14} /><span className="el">새로 시작</span><span className="k">앞 대화는 남아요</span></button> : null}
      {p.onGive && t && !t.done ? <button data-th-give onClick={run(p.onGive)}><Icon n="give" size={14} /><span className="el">시킬 말 채우기</span></button> : null}
      {phone ? talks.length > 1 ? <button onClick={() => setPop({ k: 'past', at: pop.at })}><Icon n="chat" size={14} /><span className="el">지난 대화 {talks.length - 1}</span></button> : null : null}
      {phone && !t && cur && !auto ? <button data-th-keep onClick={run(() => void acts.keep(cur))}><Icon n="check" size={14} /><span className="el">할 일로 남기기</span></button> : null}
      {phone && !t?.done && !auto ? <button onClick={() => setPop({ k: 'day', at: pop.at })}><Icon n="cal" size={14} /><span className="el">날짜 정하기</span></button> : null}
      {own || auto || t?.rel ? null : <button data-th-move onClick={() => setPop({ k: 'proj', at: pop.at })}><Icon n="folder" size={14} /><span className="el">다른 프로젝트로 옮기기</span></button>}
      {cur && t && !own && !auto ? <button data-th-only onClick={() => setPop({ k: 'only', at: pop.at })}><Icon n="chat" size={14} /><span className="el">대화만 옮기기</span></button> : null}
      {p.onPresent ? <button data-present-on onClick={run(p.onPresent)}><Icon n="eye" size={14} /><span className="el">보여 주기</span>{phone ? null : <span className="k">⌘⇧P</span>}</button> : null}
      {cur ? <><hr /><button onClick={run(() => void acts.rename(cur))}><Icon n="edit" size={14} /><span className="el">대화 이름 바꾸기</span></button><button className="warn" data-th-del onClick={run(() => void acts.del(cur, w))}><Icon n="trash" size={14} /><span className="el">대화 지우기</span></button></> : null}
      {t && x ? <><hr /><button data-th-done onClick={run(() => void x.done(t))}><Icon n="check" size={14} /><span className="el">{t.done ? '다시 하기' : '할 일 끝냄'}</span></button></> : null}
    </Float> : null}
  </>
  if (phone) return <div className="th ph" data-th={w.key} onMouseDownCapture={note}>
    <div className="th-1">{p.back ? <button className="rb glassb" data-th-back onClick={p.back.run} title={`${p.back.name}로`} aria-label={`${p.back.name}로`}><Icon n="back" size={20} /></button> : null}<b className="th-t" title={title}>{title}</b>{p.sync}{p.onNew ? <button className="rb glassb" data-new-work onClick={p.onNew} title="새로 적기" aria-label="새로 적기"><Icon n="plus" size={20} /></button> : null}{moreBtn}</div>
    <div className="th-2">{check}{chip}{pastBtn && past ? pastBtn : null}<span className="sp" />{p.tab ? <Seg label="무엇을 볼까" cls="th-s th-v" value={p.tab.v === 'doc' ? p.pane?.v ?? 'doc' : 'chat'} options={p.pane ? [['chat', '대화'], ['task', '할 일'], ['file', '문서']] : [['chat', '대화'], ['doc', '문서']]} onChange={(v: 'chat' | 'doc' | 'task' | 'file') => { if (v === 'task' || v === 'file') p.pane?.set(v); p.tab?.set(v === 'chat' ? 'chat' : 'doc') }} /> : null}</div>{pops}
  </div>
  return <div className="th" data-th={w.key} onMouseDownCapture={note}>
    {p.back ? <button className="btn ghost sm th-b" data-th-back onClick={p.back.run}><Icon n="back" size={12} />{p.back.name}</button> : null}
    {check}<b className="th-t" title={title}>{title}</b>{keep}{chip}{dayBtn}{pastBtn}<span className="sp" />{p.sync}{pane}
    {p.doc ? <button className="btn ghost sm" data-th-doc aria-pressed={p.doc.on} onClick={p.doc.toggle} title="문서 칸 (⌘⇧D)">{p.doc.on ? '문서 접기' : '문서 펴기'}</button> : null}{moreBtn}{pops}
  </div>
}

// ───────── 일을 다루는 손 ─────────
export interface WorkActs {
  /** 대화를 할 일로 남긴다 — 날짜를 함께 줄 수 있다 */
  keep: (x: SessionInfo, day?: string | null) => Promise<void>
  /** 다른 프로젝트로 — `only` 면 대화만 */
  move: (w: TWork, cur: SessionInfo | undefined, to: string, name: string, only?: boolean) => Promise<void>
  /** 프로젝트 제안에 답한다 */
  guess: (x: SessionInfo, did: 'put' | 'other' | 'left' | 'undone', to?: string) => Promise<void>
  rename: (x: SessionInfo) => Promise<void>
  del: (x: SessionInfo, w: TWork) => Promise<void>
}
/** 제안을 받아 넣은 대화 — 되돌리기를 그 자리에 잠깐 둔다 */
export type Put = Record<string, { to: string; later?: boolean }>
export function useWorkActs({ x, say, gone }: { x: Ctx | null; say: Say; /** 보던 대화를 지웠다 */ gone: (x: SessionInfo) => void }): { acts: WorkActs; put: Put } {
  const { s, dispatch } = useStore(), [put, setPut] = useState<Put>({}), ref = useRef({ x, bots: s.bots }); ref.current = { x, bots: s.bots }
  const nameOf = (id: string) => { const b = ref.current.bots.find((v) => v.id === id); return b ? b.displayName || b.name : '프로젝트 없음' }
  const take = (r: { info?: SessionInfo }) => { if (r.info) dispatch({ type: 'ghost', info: r.info }) }
  const where = (x: SessionInfo) => (x.loose ? INBOX_ID : x.botId)
  const acts: WorkActs = {
    keep: async (v, day) => {
      try { const r = await api<{ made: boolean; folder: string; info?: SessionInfo }>(`/sessions/${v.id}/keep`, { body: day === undefined ? {} : { day } }); take(r); say(r.made ? '할 일로 남겼어요' : '날짜를 바꿨어요') } catch (e) { say(errText('할 일로 못 남겼어요', e)) }
    },
    move: async (w, cur, to, name, only) => {
      const t = w.todo
      if (!cur || (!only && t && cur.task !== t.id)) { if (t && ref.current.x) await ref.current.x.assign(t, to); return }
      const from = where(cur); if (from === to) return
      if (from !== INBOX_ID && to !== INBOX_ID && !(await askConfirm({ title: `${ro(name)} 옮길까요?`, body: `${nameOf(from)}에서 나눈 말은 그대로 기억하고, 다음 답부터 ${name}의 지침을 따라요.`, ok: '옮기기' }))) return
      const go = async (dest: string) => { const r = await api<{ how: 'moved' | 'later' | 'same'; info?: SessionInfo }>(`/sessions/${cur.id}/move`, { body: { to: dest, ...(only ? { only: true } : {}) } }); take(r); return r.how }
      try { const how = await go(to); if (how !== 'same') say(how === 'later' ? `지금 하는 답이 끝나면 ${ro(name)} 옮겨요` : to === INBOX_ID ? '프로젝트에서 뺐어요' : `${ro(name)} 옮겼어요`, { label: '되돌리기', run: () => go(from).then(() => undefined, (e) => say(errText('못 되돌렸어요', e))) }) } catch (e) { say(errText('못 옮겼어요', e)) }
    },
    guess: async (v, did, to) => {
      const dest = did === 'put' ? v.guess?.to : to
      try {
        const r = await api<{ how: 'moved' | 'later' | 'same'; info?: SessionInfo }>(`/sessions/${v.id}/guess`, { body: { did, ...(to ? { to } : {}) } }); take(r)
        setPut((m) => { const { [v.id]: _, ...rest } = m; return dest && (did === 'put' || did === 'other') ? { ...rest, [v.id]: { to: dest, later: r.how === 'later' } } : rest })
      } catch (e) { say(errText('못 옮겼어요', e)) }
    },
    rename: async (v) => { const n = (await askName('대화 이름', v.name))?.trim(); if (!n || n === v.name) return; try { await api(`/sessions/${v.id}/rename`, { body: { name: n } }) } catch (e) { say(errText('이름을 못 바꿨어요', e)) } },
    del: async (v) => { await deleteSession(v, say, () => gone(v)) }
  }
  return { acts, put }
}

/** 프로젝트 제안 — 첫 답 뒤에 한 번만, 확신이 있을 때만 뜬다(호스트가 정한다). «그냥 두기» 면 다시 묻지 않는다 */
export function GuessCard({ x, put, acts }: { x: SessionInfo; put?: Put[string]; acts: WorkActs }) {
  const { s } = useStore(), [at, setAt] = useState<Anchor | null>(null), to = put?.to ?? x.guess?.to, bot = s.bots.find((b) => b.id === to), name = bot?.displayName || bot?.name || ''
  if (!bot || (!put && !x.loose)) return null
  if (put) return <div className="gs in" data-guess="put" role="status"><FolderBot color={bot.color} size={18} mono mood="idle" /><span>{put.later && x.loose ? `지금 하는 답이 끝나면 ${name}에 넣어요` : `${name}에 넣었어요`}</span><button className="btn ghost sm" data-guess-undo onClick={() => void acts.guess(x, 'undone')}>되돌리기</button></div>
  return <div className="gs" data-guess={bot.id} role="group" aria-label="프로젝트 제안"><FolderBot color={bot.color} size={28} mono mood="idle" /><div className="gs-b"><b>{name} 일 같아요</b>{x.guess?.why ? <span>{x.guess.why}</span> : null}
    <div className="gs-a"><button className="btn primary" data-guess-put onClick={() => void acts.guess(x, 'put')}>넣기</button><button className="btn" data-guess-other onClick={(e) => setAt(anchorOf(e.currentTarget))}>다른 곳</button><button className="btn ghost" data-guess-left onClick={() => void acts.guess(x, 'left')}>그냥 두기</button></div></div>
    {at ? <FolderPop at={at} title="어느 프로젝트에 넣을까요?" onClose={() => setAt(null)} onPick={(id) => { setAt(null); void acts.guess(x, 'other', id) }} /> : null}</div>
}
