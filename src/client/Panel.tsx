import { FocusGo, startFocus } from './Focus'
import { pickColor } from './ColorPick'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DocRowView, DocTodoList, TaskMeta, useDocRows } from './DocTodos'
import { dayGroups, isDated, namedSections, type DatedItem, type TaskHas } from '../core/tasks'
import { SecAdd, SecHead, type SecAct } from './Sections'
import { Marks, Tags, undoIsFiles } from './dayParts'
import { book, drag as held, lift, useDrop } from './TimeGrid'
import { TodoExtras, emptyPending, fileB64, flushPending, type Pending } from './TodoExtras'
import { useEsc } from './esc'
import type { AgentDef, Bot, HarnessDetail, HarnessItem, SessionInfo, TodoItem } from '../core/types'
import { copyImageWhy, copySay } from './clip'
import { copyFiles } from './fileCopy'
import { copyIntent } from '../core/copyIntent'
import { ApiError, api } from './api'
import { followItem, DONE_PEEK, isDoneSection, orderItems, peekDone, staleProposal } from '../core/todo'
import { dueChipOf, dueText, quickDues, splitDue, bareDayAsk, ymd } from '../core/due'
import { sessionUnread } from '../core/unread'
import type { Overview } from '../core/overview'
import { ACT_COLOR, ACT_ICON, ACT_LABEL, LONG, actOf, buzz, slotOf, useSwipeCfg, type SwipeAct } from './swipe'
import { HOLD_MS, decide, dropIndex } from './gesture'
import { FolderBot, Icon, Mid } from './FolderBot'
import { FolderPicker, RoutineSheet, askConfirm, askName, type Say } from './Sheets'
import { describeCron, onceDone } from '../core/when'
import { Mark } from './Brand'
import { Float, anchorOf, type Anchor } from './Float'

/** 클립보드에 «그림 그대로» 넣을 수 있는 것들 */
const IMG_RE = /\.(png|jpe?g|gif|webp|bmp|avif)$/i
import { scoreName } from '../core/search'
import { fmtElapsed, fmtTime, useStore } from './store'
import { TaskDot, tellDone } from './TaskSess'
import { localBridge, openOnThisDevice } from './localOpen'
import { errText } from './errText'
import { GoCtx, OrchTasks } from './OneThread'
import { OrchTopics } from './SessionStrip'
import { Seg } from './Modal'
import { fromLeftEdge } from '../core/drawer'

interface Node { name: string; rel: string; dir: boolean; mtime: number; size?: number; harness?: boolean; botId?: string }

/** 도구 막대가 여는 것 — 루틴 · 명령·스킬 · ⋯(이 봇) */
type ToolPop = { k: 'rt' | 'cmd' | 'more'; at: Anchor }
/** 할 일 칸은 접힌 채로 패널 높이의 이만큼까지만 쓴다 — 넘치면 «＋N 더» */

/**
 * 오른쪽 패널 — «이 폴더에서»: 개요 · 할 일(Inbox) · 파일(실제 트리) + 도구 막대(루틴 · 명령·스킬 · ⋯).
 *
 * 🔴 **가운데는 대화, 오른쪽은 폴더** (2026-11-12 Dave «가안» · 11/13 카드 «이대로 만든다»). 세션은 채팅 머리줄 아래의
 *    세션 줄(`SessionStrip.tsx`)로, 뒤에서 도는 일은 진행 줄의 팝오버(`Tasks.tsx`)로 갔다.
 * 🔴 **칸 높이를 손으로 맞추지 않는다** — 종전에는 할 일 칸이 고정 높이(끌어서 조절)여서 잘린 줄이 표시 없이 숨었다(11/12 리뷰).
 *    이제 할 일 칸은 내용만큼, 최대 패널의 45% 까지 쓰고 잘리면 «＋N 더» 로 말한다. 파일 칸이 남는 높이를 쓴다.
 * 🔴 **드물게 쓰는 것은 아래 도구 막대로** — 종전의 «명령 · 스킬» 절 · «루틴» 절 · 발의 «이 봇» 줄. 누르면 그 내용이 뜬다.
 */
/** UN · 할 일 칸을 어떻게 볼까 — 목록 · 하루 시간표 · 둘 다 */
export type TodoLook = 'list' | 'cal' | 'both'
/** OT · 프로젝트의 탭 셋 (2027-01-02 시안) — 정보는 루틴 · 봇이 읽는 것 · 폴더 */
export type PanelTab = 'todo' | 'files' | 'info'
const TABS = [['todo', '할 일'], ['files', '파일'], ['info', '정보']] as const
const LOOKS: { k: TodoLook; icon: Parameters<typeof Icon>[0]['n']; name: string }[] = [{ k: 'list', icon: 'list', name: '목록' }, { k: 'cal', icon: 'cal', name: '시간표' }, { k: 'both', icon: 'both', name: '목록과 시간표' }]
export function Panel({ look = 'list', setLook, onAll, time, onTask, bot, sessions, sessionId, go, onOverview, onOpenFile, onTalk, onTodo, onAttach, onStartAt, touched, filesTick, onCollapse, say, refresh, activeDoc, focusSec, phone, onBack, only, tab, top, foot, onLinks, upName }: { /** OT · 이어진 폴더를 본다 */ onLinks?: () => void; /** OT · 관리자 안에서 연 파일 · 정리 대기 — 돌아갈 곳의 이름 */ upName?: string; /** OT · 프로젝트 — 머리에 이름과 할 일 · 파일 · 정보를 세운다 */ tab?: { name: string; set: (v: PanelTab) => void }; /** OT · 할 일 탭 맨 위 — 답을 기다리는 일 · 하는 중 · 확인할 것 */ top?: React.ReactNode; /** OT · 할 일 탭 맨 아래 — 이 프로젝트의 대화 */ foot?: React.ReactNode;  onTask: (t: TodoItem, el: HTMLElement | null) => void; look?: TodoLook; setLook?: (k: TodoLook) => void; /** 모든 폴더의 할 일로 */ onAll?: () => void; /** 하루 시간표 — 볼 때만 만든다 */ time?: () => React.ReactNode; bot: Bot; sessions: SessionInfo[]; sessionId?: string; go: (b: string, sid?: string) => void; /** 폴더 개요 한 장을 문서 칸에 연다 */ onOverview?: () => void; onOpenFile: (rel: string, pin?: boolean) => void; onTalk: (t: string) => void; /** TP-5 · 할 일을 채팅 칸으로 불러온다(칩·사진·프롬프트) — 없으면 예전처럼 글로 */ onTodo?: (t: TodoItem) => void; onAttach: (rel: string, dir?: boolean) => void; onStartAt: (vaultRel: string, botId?: string) => void; phone?: boolean; onBack?: () => void;
  /**
   * AD · **폰의 「할 일」 탭과 「폴더」 탭은 다른 화면이다** (2026-09-23 Dave: *«투두랑 폴더를 클릭했을 때 사실상
   * 똑같은 메뉴가 나오는데 그러면 의미가 없잖아»*). `only` 를 주면 그 화면만 보인다 —
   * 「할 일」 탭은 할 일 하나, 「폴더」 탭은 개요 · 파일 · 도구 막대(루틴 · ⋯). 명령·스킬은 폰에서 볼 일이 없어 뺀다(9/23).
   */
  only?: PanelTab; touched: string[]; filesTick?: number; onCollapse: () => void; say: Say; refresh: () => Promise<void>; activeDoc: string | null; focusSec?: { sec: string; n: number } | null }) {
  const { s, loadTodo } = useStore()
  const [open, setOpen] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(`fb:secs:${bot.id}`) ?? '') } catch { return { todo: true, files: true } } })
  useEffect(() => { try { setOpen(JSON.parse(localStorage.getItem(`fb:secs:${bot.id}`) ?? '')) } catch { setOpen({ todo: true, files: true }) } }, [bot.id])
  useEffect(() => { localStorage.setItem(`fb:secs:${bot.id}`, JSON.stringify(open)) }, [open, bot.id])
  const tog = (k: string) => setOpen({ ...open, [k]: !open[k] })
  /** AG · **탭이 곧 그 절이면 늘 펼쳐져 있다** — 접는 손잡이(∨)와 실제로 보이는 것이 **같은 값**을 쓴다 */
  const secOn = (k: 'todo' | 'files') => (only === k ? true : !!open[k])
  // 아이콘 열에서 누른 섹션은 펼쳐진 채로 온다
  useEffect(() => { if (focusSec) setOpen((o) => ({ ...o, [focusSec.sec]: true })) }, [focusSec?.n])
  const [routines, setRoutines] = useState<boolean | string>(false)
  /** 도구 막대의 뜨는 것은 한 번에 하나 — 같은 단추를 다시 누르면 닫힌다(누르는 순간 열려 있었는지로 가린다 · 바깥 누르기가 먼저 닫기 때문) */
  const [pop, setPop] = useState<ToolPop | null>(null); const popDown = useRef('')
  const tb = (k: ToolPop['k'], right = false) => ({ onMouseDown: () => { popDown.current = pop?.k ?? '' }, onClick: (e: React.MouseEvent<HTMLButtonElement>) => { const was = (e.detail === 0 ? pop?.k ?? '' : popDown.current) === k; setPop(was ? null : { k, at: anchorOf(e.currentTarget, { right, gap: 6 }) }) } })
  useEffect(() => { setPop(null) }, [bot.id])
  const todos = (s.todos[bot.id] ?? [])
  const rtBad = bot.routines.some((r) => r.lastError && r.enabled !== false)
  const unreadAny = sessions.some((x) => sessionUnread(x.lastReplyAt, x.readAt))
  const readAll = async () => { const r = await api<{ read: number }>(`/bots/${bot.id}/read-all`, { body: {} }); say(r.read ? `${r.read}개 대화를 읽음으로 했어요` : '안 읽은 대화가 없어요') }
  /** UN · 맥의 폴더 화면 — 파일은 왼쪽 폴더 아래(`RailFiles`)로 갔고, 이 칸은 할 일만 맡는다 */
  const split = (!only || only === 'todo') && !bot.orchestrator && !!setLook, showList = !split || look !== 'cal', showTime = split && look !== 'list'
  const docs = useDocRows(bot.id, !bot.orchestrator && only !== 'files' && only !== 'info')
  /** FA · 이 폴더의 할 일에서 집중을 시작한다 — 폰에는 없다. 집중하는 동안 단추를 숨기는 일은 `FocusGo` 가 한다 */
  const begin = phone ? undefined : (t: TodoItem, rel?: string) => void startFocus(bot, { line: t.line, title: t.title, rel }, go, say)
  const back = useDrop((t) => book.unplace?.(t), (t) => showTime && t.at !== undefined && !t.done)
  const rtRows = <>
      {/* CF-4 · 줄을 누르면 그 루틴이 골라진 채 열린다 · cron 원문 대신 사람 말 */}
      {bot.routines.map((r) => <button key={r.name} className="kv" onClick={() => setRoutines(r.name)}><Icon n="clock" size={12} color={r.lastError ? 'var(--err)' : 'var(--t3)'} /><span className="n">{r.name}</span><span className="rwhen">{r.enabled === false ? '꺼짐' : `${describeCron(r.cron)}${onceDone(r.cron) ? (r.lastError ? ' · 놓침' : ' · 끝남') : ''}`}</span></button>)}
      {bot.routines.length ? <hr className="shr" /> : null}
      <button className="kv" onClick={() => setRoutines(true)}><Icon n="plus" size={12} /><span className="n">{bot.routines.length ? '루틴 고치기' : '루틴 추가'}</span></button>
  </>
  const moreRows = <>
      {unreadAny ? <button onClick={() => void readAll()}><Icon n="check" size={13} /><span>모두 읽음</span></button> : null}
      {bot.orchestrator ? null : <>
        <button onClick={() => pickColor(bot)}><span className="csdot" style={{ background: bot.color }} /><span style={{ flex: 1 }}>색 바꾸기</span></button>
        <button onClick={async () => { await api(`/bots/${bot.id}/stop`, { body: {} }); say(`${bot.name} 을 목록에서 뺐어요`); await refresh(); go('orch') }}><Icon n="x" size={13} /><span style={{ flex: 1 }}>목록에서 빼기</span><span className="k">폴더 유지</span></button>
        <button className="warn" onClick={async () => { if (!(await askConfirm({ title: `${bot.name} 봇을 은퇴시킬까요?`, body: '폴더를 Archive 로 옮기고 봇을 쉬게 해요. 대화 기록은 보관돼요.', ok: '은퇴', danger: true }))) return; try { await api(`/bots/${bot.id}/retire`, { body: {} }); say('옮기고 은퇴했어요'); await refresh(); go('orch') } catch (e) { say(errText('못 은퇴시켰어요', e)) } }}><Icon n="archive" size={13} /><span style={{ flex: 1 }}>은퇴 (Archive 로)</span></button>
      </>}
  </>
  return <div className={`col side panel ${tab ? 'pj' : ''} ${split ? `lk-${look}` : ''}`} style={{ width: '100%' }}>
    <div className="hdr">{phone ? <button className="rb glassb" onClick={onBack} title={upName ? `${upName}로` : '프로젝트 목록'} aria-label={upName ? `${upName}로` : '프로젝트 목록'}><Icon n="back" size={20} /></button> : upName ? <button className="btn ghost sm" data-up onClick={onBack}><Icon n="back" size={12} />{upName}</button> : null}{tab ? <span className="ttl pj-n"><FolderBot color={bot.color} size={18} mono mood="idle" /><span className="el">{tab.name}</span></span> : split ? <div className="lk-t"><b>이 폴더</b><button onClick={onAll} title="모든 폴더의 할 일 보기">전체</button></div> : <span className="ttl">{only === 'todo' ? '할 일' : only === 'files' ? '파일' : bot.orchestrator ? '이 볼트에서' : '이 폴더에서'}</span>}<span className="sp" />
      {split ? <div className="lkseg" role="group" aria-label="할 일 보기">{LOOKS.map((l) => <button key={l.k} className={`ib ${look === l.k ? 'on' : ''}`} data-look={l.k} aria-pressed={look === l.k} aria-label={l.name} title={l.name} onClick={() => setLook?.(l.k)}><Icon n={l.icon} size={14} /></button>)}</div> : null}
      {!phone ? <div className="acts"><button className="ib on" onClick={onCollapse} title="패널 접기 (⌘⇧B)"><Icon n="panelr" size={14} /></button></div> : null}</div>
    {tab ? <div className="pj-s"><Seg label="프로젝트에서 볼 것" cls="pj-v" value={only ?? 'todo'} options={TABS} onChange={tab.set} /></div> : null}
    {/* 개요 — 이 폴더가 어디까지 왔나. 오케스트레이터(«이 볼트에서»)는 자리를 비운다(볼트 요약을 둘지는 미정) · 폰 「할 일」 탭에는 없다 */}
    {!bot.orchestrator && only !== 'todo' && (tab ? only === 'info' : !split || look === 'list') ? <OverviewCard bot={bot} sessions={sessions} todos={todos} filesTick={filesTick} onPage={onOverview} onOpenFile={onOpenFile} onTalk={onTalk} go={go} showTodo={() => setOpen((o) => ({ ...o, todo: true }))} /> : null}
    {/* ON · 오케스트레이터 «작업» — 내 답을 기다림 · 지금 도는 일 · 오늘 끝남 + 지난 주제(2026-12-03 Dave «가안»). 폰은 대화 위 «작업» 칩이 같은 목록을 시트로 연다 */}
    {bot.orchestrator && !only ? <div className="sec orchsec"><GoCtx.Provider value={go}><OrchTasks fromSid={sessionId} extra={<OrchTopics bot={bot} sessions={sessions} sessionId={sessionId} go={go} say={say} />} /></GoCtx.Provider></div> : null}
    {/* 할 일 / Inbox — `only='todo'` 면 이 절 하나가 화면을 다 쓴다. 그 밖에는 내용만큼(최대 45%) · 잘리면 «＋N 더» */}
    {only === 'files' || only === 'info' || !showList ? null : <div className={`tdwrap ${back.over ? 'over' : ''}`} {...(split ? back.props : {})}>{top}<div className="sec grow">
      {bot.orchestrator ? <InboxSec open={secOn('todo')} tog={() => tog('todo')} onSend={onTalk} /> : <TodoSec bot={bot} docs={split ? docs : undefined} say={say} items={todos} loading={!s.todos[bot.id]} open={secOn('todo')} tog={() => tog('todo')} onDelegate={(t) => (onTodo ? onTodo(t) : onTalk(`${t.title}${t.desc ? ` — ${t.desc}` : ''}`))} onOpenFile={onOpenFile} reload={() => loadTodo(bot.id)} phone={phone} onFocus={begin} onTask={onTask} />}
      {!bot.orchestrator && secOn('todo') ? <DocTodoList bot={bot} phone={phone} loose={split} rows={docs} onOpen={onOpenFile} onFocus={begin} say={say} /> : null}
    </div>{foot}{back.over ? <div className="tk-dz">여기에 놓으면 시간을 빼요</div> : null}</div>}
    {showTime ? time?.() : null}
    {/* 파일 — 남는 높이를 다 쓴다 */}
    {only !== 'files' ? null : <div className="sec grow">
      <Tree bot={bot} phone={phone} open={secOn('files')} tog={() => tog('files')} onOpen={onOpenFile} onAttach={onAttach} onStartAt={onStartAt} touched={touched} tick={filesTick} say={say} active={activeDoc} />
    </div>}
    {/**
     * 도구 막대 — 루틴 N · 명령 · 스킬 · ⋯(이 봇).
     * 🔴 **AR · 루틴은 폰의 「폴더」 탭에도 있다** (2026-09-24 Dave: *«폴더 섹션에 모바일에서도 루틴 메뉴 추가해줘»*) — 「할 일」 탭에는 두지 않는다(그 탭은 지금 내가 할 일만 · AD).
     * 🔴 **명령 · 스킬은 폰에서 뺀다** (2026-09-23 Dave: *«하네스나 스킬 같은 건 모바일에서 보고 쓸 일이 없으니 제외»*) — 11/13 목업의 폰 그림에는 있었지만 날짜를 박아 정한 쪽을 따랐다.
     * 🔴 **AD · 「지우기 · 은퇴」는 폴더 탭 아래에만 작게** (2026-09-23 Dave) — ⋯ 안에 있다.
     */}
    {only === 'info' ? <div className="pj-i">
      <section data-g="p-rt"><div className="wg-h"><span>이 프로젝트의 루틴</span></div>{rtRows}</section>
      <section data-g="p-read"><div className="wg-h"><span>봇이 읽는 것</span></div>{onLinks ? <button className="kv" data-links onClick={onLinks}><Icon n="link" size={13} /><span className="n">이어진 폴더</span></button> : null}<HarnessList bot={bot} onOpenFile={onOpenFile} say={say} filesTick={filesTick} close={() => undefined} /></section>
      <section data-g="p-folder"><div className="wg-h"><span>폴더</span></div>{moreRows}</section>
    </div> : null}
    {only === 'todo' || tab ? null : <div className={`pfoot ptools ${only ? 'sm' : ''}`}>
      <button className={`tb rt ${pop?.k === 'rt' ? 'on' : ''}`} title="이 폴더의 루틴" {...tb('rt')}>루틴 <b className={rtBad ? 'bad' : ''}>{bot.routines.length}</b></button>
      {!bot.orchestrator && !only ? <button className={`tb cmd ${pop?.k === 'cmd' ? 'on' : ''}`} title="이 폴더에서 쓸 수 있는 명령 · 에이전트 · 스킬 · 커넥터" {...tb('cmd')}>명령 · 스킬</button> : null}
      <span className="sp" />
      {/* MA · 오케스트레이터의 ⋯ 에는 «모두 읽음» 하나뿐이라 안 읽은 것이 없으면 단추도 없다 */}
      {bot.orchestrator && !unreadAny ? null : <button className={`tb more ${pop?.k === 'more' ? 'on' : ''}`} title={bot.orchestrator ? '이 봇 — 모두 읽음' : '이 봇 — 모두 읽음 · 색 · 빼기 · 은퇴'} aria-label="이 봇" {...tb('more', true)}><Icon n="more" size={14} /></button>}
    </div>}
    {pop?.k === 'rt' ? <Float at={pop.at} onClose={() => setPop(null)} className="spop rtpop" width={260}><div onClick={() => setPop(null)} style={{ display: 'contents' }}>
      {rtRows}
    </div></Float> : null}
    {pop?.k === 'cmd' ? <Float at={pop.at} onClose={() => setPop(null)} className="spop cmdpop" width={300}><HarnessList bot={bot} onOpenFile={(rel) => { setPop(null); onOpenFile(rel) }} say={say} filesTick={filesTick} close={() => setPop(null)} /></Float> : null}
    {pop?.k === 'more' ? <Float at={pop.at} onClose={() => setPop(null)}><div onClick={() => setPop(null)} style={{ display: 'contents' }}>
      {moreRows}
    </div></Float> : null}
    {routines ? <RoutineSheet bot={bot} pick={typeof routines === 'string' ? routines : undefined} onClose={() => setRoutines(false)} /> : null}
  </div>
}

/**
 * 개요 칸 — 이 폴더가 어디까지 왔나 (2026-11-13 Dave 카드 · 목업 «평소»).
 *
 * 🔴 **지어내지 않는다.** 호스트가 폴더에 있는 것만 모아 준다(`GET /bots/:id/overview` · `core/overview`) — 모델을 부르지 않는다.
 *    첫 줄은 `state.md` 의 «현재 목표» 줄 그대로, 줄 끝에 출처 파일과 시각.
 * 🔴 **`state.md` 가 없어도 칸을 비우지 않는다** — «없어요 — 봇에게 정리를 시키기» 한 줄이 선다.
 * ⚠ 세션 상태 · 할 일 · 파일이 바뀌면 다시 받는다. 받는 동안 옛 값을 그대로 둔다(깜빡이지 않게) — 다른 봇의 값만 안 보인다.
 */
function OverviewCard({ bot, sessions, todos, filesTick, onPage, onOpenFile, onTalk, go, showTodo }: { bot: Bot; sessions: SessionInfo[]; todos: TodoItem[]; filesTick?: number; onPage?: () => void; onOpenFile: (rel: string) => void; onTalk: (t: string) => void; go: (b: string, sid?: string) => void; showTodo: () => void }) {
  const [got, setGot] = useState<{ id: string; ov: Overview } | null>(null)
  const sig = useMemo(() => `${sessions.map((x) => (x.state === 'awaiting_input' ? x.id : '')).join('')}|${todos.map((t) => `${t.done ? 1 : 0}${t.proposed ? 1 : 0}${t.due ?? ''}`).join(',')}`, [sessions, todos])
  useEffect(() => {
    let live = true
    const t = window.setTimeout(() => { void api<Overview>(`/bots/${bot.id}/overview`).then((ov) => { if (live) setGot({ id: bot.id, ov }) }).catch(() => { /* 못 받으면 옛 값을 둔다 */ }) }, 250)
    return () => { live = false; window.clearTimeout(t) }
  }, [bot.id, sig, filesTick])
  const ov = got && got.id === bot.id ? got.ov : null
  if (!ov) return <div className="ovw" aria-busy="true"><div className="oh">개요</div><div className="tskel" role="status" aria-label="개요를 읽는 중"><div className="skel" style={{ width: '86%' }} /><div className="skel" style={{ width: '58%' }} /></div></div>
  const n = ov.mine.asks + ov.mine.proposed
  const due = ov.mine.due ? dueChipOf(ov.mine.due) : null
  const waiting = sessions.find((x) => x.state === 'awaiting_input')
  const src = [ov.hasState ? 'state.md' : '', todos.length ? 'todo.md' : ''].filter(Boolean)
  const at = ov.goalAt ? stamp(ov.goalAt) : ''
  return <div className="ovw">
    {/* «한 장» — 폴더 개요 한 장을 문서 칸에 연다(2026-11-15 Dave 카드 «문서 칸»). 이 칸은 그 한 장의 머리 석 줄이다 */}
    {/* IX · 폴더 맨 위 index.html(볼트 `folder-board` 대시보드)이 있으면 그 옆에 바로 여는 단추 (2026-12-08 Dave «index.html 은 개요에서 바로 클릭할 수 있게») */}
    <div className="oh">개요{onPage ? <button className="opage" onClick={onPage} title="이 폴더의 개요 한 장을 문서 칸에 열기">한 장</button> : null}{ov.board ? <button className="opage oboard" onClick={() => onOpenFile(ov.board!)} title={`이 폴더의 대시보드(${ov.board})를 문서 칸에 열기`}>{ov.board}</button> : null}</div>
    {!ov.hasState ? <button className="onone" onClick={() => onTalk('이 폴더의 state.md 를 만들어 지금 상태를 정리해 줘.')}>state.md 가 없어요 — 봇에게 정리를 시키기</button>
      : ov.goal ? <button className="og" title="state.md 열기" onClick={() => onOpenFile('state.md')}>{ov.goal}</button>
        : <button className="onone" onClick={() => onOpenFile('state.md')}>state.md 에 «현재 목표» 줄이 없어요 — 열어서 적기</button>}
    <div className="om">
      {n ? <span className="dot wait" /> : null}<b>{n ? `내가 나설 곳 ${n}` : '내가 나설 곳 없음'}</b>
      {ov.mine.asks ? <button title="답을 기다리는 대화로" onClick={() => { if (waiting) go(bot.id, waiting.id) }}>· 내 답 기다림 {ov.mine.asks}</button> : null}
      {ov.mine.proposed ? <button title="봇이 올린 제안 보기" onClick={showTodo}>· 제안 {ov.mine.proposed}</button> : null}
      {due ? <span className={due.tone === 'past' ? 'past' : ''} title={ov.mine.due}>· 마감 {due.text}</span> : null}
    </div>
    {ov.recent.length ? <div className="or"><span>최근 만든 것</span>{ov.recent.map((r) => <button key={r.rel} title={r.rel} onClick={() => onOpenFile(r.rel)}>· {r.rel.split('/').pop()}</button>)}</div> : null}
    {src.length || at ? <div className="os">{[...src, at].filter(Boolean).join(' · ')}</div> : null}
  </div>
}
const p2 = (x: number) => String(x).padStart(2, '0')
/** 개요 발의 시각 — «11/13 15:40»(24시간제) */
const stamp = (t: number): string => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}` }

/**
 * 명령 · 스킬 (V25 · 2026-09-13 Dave 승인) — «이 폴더에서 실제로 쓸 수 있는 것». 도구 막대의 단추가 연다(2026-11-14).
 *
 * 🔴 **폴더별 하네스의 집은 여기다.** 설정에도 같은 내용의 표가 있지만 그건 전체를 훑는 용도고,
 *    «지금 어느 폴더 이야기인가» 가 붙어 있는 자리는 이 패널뿐이다 (Dave: «이건 어떻게 보여져야 할지 고민»).
 * 🔴 **범위 칩이 출처다** — 사용자(모든 폴더) · 볼트 · 폴더 · 내장. 같은 이름이 겹치면 **폴더가 이긴다**.
 */
const SCOPE_T: Record<HarnessItem['scope'], string> = { folder: '이 폴더', root: '볼트', user: '사용자', builtin: '내장' }
interface CmdRow { name: string; desc: string; scope: 'folder' | 'root' | 'user'; rel: string | null }
function HarnessList({ bot, onOpenFile, say, filesTick, close }: { bot: Bot; onOpenFile: (rel: string) => void; say: Say; filesTick?: number; close: () => void }) {
  const [hz, setHz] = useState<HarnessDetail | null>(null)
  const [cmds, setCmds] = useState<CmdRow[] | null>(null)
  /** EA · 이 봇이 부를 수 있는 에이전트 정의(`.claude/agents`) — 폴더 것과 사용자 것. 읽기만 한다 */
  const [agents, setAgents] = useState<AgentDef[] | null>(null)
  const [all, setAll] = useState(false)
  useEffect(() => { void api<HarnessDetail>(`/harness?rel=${encodeURIComponent(bot.rel)}`).then(setHz).catch(() => setHz(null)) }, [bot.rel])
  useEffect(() => { void api<CmdRow[]>(`/bots/${bot.id}/commands`).then(setCmds).catch(() => setCmds([])) }, [bot.id, filesTick])
  useEffect(() => { void api<AgentDef[]>(`/bots/${bot.id}/agents`).then(setAgents).catch(() => setAgents([])) }, [bot.id, filesTick])
  const guides = hz ? [hz.claudeMd ? 'CLAUDE.md' : null, hz.agentsMd ? 'AGENTS.md' : null].filter(Boolean) as string[] : []
  /**
   * V · **한 목록에 명령·스킬·커넥터를 함께** (2026-09-22 Dave: «커맨드랑 스킬을 따로 구분하지 말고 한 공간에서 한 번에 볼 수는 없을까»).
   * 차례는 «내가 부르는 것 → 봇이 쓰는 것» — 슬래시 명령(`/이름`)이 먼저, 그다음 에이전트(봇이 일을 맡기는 상대 · EA), 스킬, 커넥터.
   * ⚠ 종류는 왼쪽 아이콘과 오른쪽 범위 칩이 말한다 — 섹션을 둘로 가르면 같은 것을 두 군데서 찾게 된다.
   */
  const rows = [
    ...(cmds ?? []).map((c) => ({ key: `cmd:${c.scope}:${c.name}`, icon: 'run' as const, name: `/${c.name}`, desc: c.desc, kind: '명령', scope: SCOPE_T[c.scope === 'root' ? 'root' : c.scope === 'user' ? 'user' : 'folder'], rel: c.rel ?? '', folder: c.scope === 'folder' })),
    ...(agents ?? []).map((a) => ({ key: `agent:${a.scope}:${a.name}`, icon: 'sub' as const, name: a.name, desc: a.desc, kind: '에이전트', scope: SCOPE_T[a.scope], rel: '', folder: a.scope === 'folder' })),
    ...(hz?.skillList ?? []).map((i) => ({ key: `skill:${i.name}`, icon: 'run' as const, name: i.name, desc: '', kind: '스킬', scope: SCOPE_T[i.scope], rel: '', folder: i.scope === 'folder' })),
    ...(hz?.mcpList ?? []).map((i) => ({ key: `mcp:${i.name}`, icon: 'plug' as const, name: i.name, desc: '', kind: '커넥터', scope: SCOPE_T[i.scope], rel: '', folder: i.scope === 'folder' }))
  ]
  const shown = all ? rows : rows.slice(0, 6)
  const create = async () => {
    const name = await askName('새 슬래시 명령 이름 (영문·숫자·-)', 'my-command')
    if (!name) return
    try { const r = await api<{ rel: string }>(`/bots/${bot.id}/commands`, { body: { name: name.trim().replace(/\.md$/, ''), scope: 'folder' } }); onOpenFile(r.rel) } catch (e) { say(errText('명령을 못 만들었어요', e)) }
  }
  return <>
    <div className="ph"><span>명령 · 스킬</span><span className="c">{hz || cmds ? guides.length + rows.length : ''}</span><span className="sp" /><button className="ib nsb" title="새 슬래시 명령" onClick={() => { close(); void create() }}><Icon n="plus" size={12} /></button></div>
    <div className="hsec cmds">
      {guides.map((g) => <button className="hz" key={g} onClick={() => onOpenFile(g)}><Mark id={g === 'AGENTS.md' ? 'codex' : 'claude'} size={13} /><span className="n">{g}</span><span className="sc">지침 · 폴더</span></button>)}
      {shown.map((r) => <button className={`hz ${r.rel ? '' : 'ro'}`} key={r.key} title={r.rel ? '열어서 고치기' : `${r.kind} — 여기서는 못 고쳐요`} onClick={() => { if (r.rel) onOpenFile(r.rel) }}><Icon n={r.icon} size={13} color={r.folder ? 'var(--run)' : 'var(--t3)'} /><span className="n"><b>{r.name}</b>{r.desc ? <small> — {r.desc}</small> : null}</span><span className="sc">{r.kind} · {r.scope}</span></button>)}
      {(hz || cmds) && !rows.length ? <div className="kv" style={{ color: 'var(--t3)' }}>아직 없어요 — + 로 만들면 `/이름` 으로 부를 수 있어요</div> : null}
      {rows.length > 6 ? <button className="hz more" onClick={() => setAll(!all)}>{all ? '접기' : `+ ${rows.length - 6}개 더 보기`}</button> : null}
    </div>
  </>
}


export function Elapsed({ from }: { from?: number }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = window.setInterval(() => tick((x) => x + 1), 1000); return () => window.clearInterval(t) }, [])
  return <>{fmtElapsed(from)}</>
}

/**
 * 할 일 2.0 (V15, Dave 승인 2026-09-13) — 패널은 todo.md 의 거울.
 * · 목록은 **제목 한 줄만**. 설명은 더블클릭(폰은 탭)으로 그 행을 펼칠 때만 보인다 — 설명이 있는 행에만 › 표식.
 * · 편집은 펼친 자리에서 **한 칸**에 «제목: 설명» (첫 «:» 앞이 제목 — 파일 형식 그대로).
 * · 문서의 `## 제목`(절)이 그대로 섹션이고, «완료» 절은 접힌 채로 시작한다.
 * · 체크하면 «완료» 절 끝으로 내려가고(파일에서도), 끌면 그 줄이 파일에서 옮겨진다.
 * · 「todo.md」 버튼으로 원문을 열어 자유롭게 고칠 수 있다 — 저장하면 이 패널이 따라온다(파일 감시).
 */
function TodoSec({ bot, items, docs, say, loading = false, open, tog, onDelegate, onOpenFile, reload, phone, onFocus, onTask }: { /** OT · 그 일을 연다 — 문서와 대화가 함께 선다 */ onTask: (t: TodoItem, el: HTMLElement | null) => void; /** FT · 25분 집중 시작(데스크톱만 · 타이머가 돌면 없다) */ onFocus?: (t: TodoItem) => void; bot: Bot; items: TodoItem[]; /** UN · 맥의 할 일 칸 — 주면 날짜 있는 일(문서에 적은 일까지)을 오늘 · 이번 주 · 그 뒤로 묶고, 적는 줄은 칸 바닥에 붙는다 */ docs?: DatedItem[]; say: Say; /** CF ③ · 아직 못 받았다 — «없다» 와 «아직 모른다» 를 가른다 */ loading?: boolean; open: boolean; tog: () => void; onDelegate: (t: TodoItem) => void; onOpenFile: (rel: string) => void; reload: () => Promise<void>; phone?: boolean }) {
  /** TP-7 · 접을 수 있는 끝난 줄 수 — 목록이 바뀔 때마다 다시 센다 */
  const [fold, setFold] = useState<{ dated: number; all: number; past: boolean } | null>(null)
  const doneKey = items.filter((t) => t.done).map((t) => `${t.line}${t.doneAt ?? ''}`).join(',')
  useEffect(() => { let alive = true; void api<{ dated: number; all: number; past: boolean }>(`/bots/${bot.id}/todo/fold`).then((r) => { if (alive) setFold(r) }).catch(() => {}); return () => { alive = false } }, [bot.id, doneKey])
  const foldNow = async () => {
    if (!fold) return
    const first = !fold.past
    if (!(await askConfirm({ title: `끝난 줄 ${fold.all}개를 todo-past.md 로 옮길까요?`, body: first ? '지우지 않고 같은 폴더 todo-past.md 끝에 옮겨 둬요. 이번이 첫 이전이라, 다음부터는 끝낸 지 30일이 지난 줄을 저절로 옮겨요.' : '지우지 않고 todo-past.md 끝에 옮겨 둬요.', ok: '옮기기' }))) return
    try { const r = await api<{ moved: number; past: { dated: number; all: number; past: boolean } }>(`/bots/${bot.id}/todo/fold`, { body: { undated: true } }); setFold(r.past); await reload() } catch { /* 목록이 그대로면 단추도 그대로다 */ }
  }
  const [adding, setAdding] = useState<string | null>(null); const [line, setLine] = useState('')
  const [edit, setEdit] = useState<number | null>(null); const [draft, setDraft] = useState('')
  /** TD · 고른 줄(한 번 누르기) · 섹션과 줄마다 든 것. 줄 번호는 밀리므로 목록이 바뀌면 다시 읽는다 */
  const [sel, setSel] = useState(''), [side, setSide] = useState<{ sections: string[]; has: Record<number, TaskHas> }>({ sections: [], has: {} })
  const tick = useStore().s.filesTick[bot.id]
  useEffect(() => { let on = true; void api<typeof side>(`/todo/side?botId=${encodeURIComponent(bot.id)}`).then((r) => { if (on) setSide(r) }).catch(() => { /* 옛 호스트 */ }); return () => { on = false } }, [bot.id, items, tick])
  useEffect(() => setSel(''), [bot.id])
  const act: SecAct = async (body, msg) => { try { const r = await api<{ key?: string }>('/today', { body: { ...body, botId: bot.id } }); say(msg, { label: '되돌리기', run: () => { void api('/today', { body: { act: 'restore', key: r.key } }).then(reload).catch((e) => say(errText('못 되돌렸어요', e))) } }); await reload() } catch (e) { say(e instanceof ApiError ? e.message : errText('섹션을 못 바꿨어요', e)); await reload() } }
  const [openSecs, setOpenSecs] = useState<Record<string, boolean>>({})
  /** AK · 절마다 «끝난 것 더보기» 를 폈나 — 기본은 최근 몇 개만 */
  const [allDone, setAllDone] = useState<Record<string, boolean>>({})
  const [drag, setDrag] = useState<number | null>(null); const [over, setOver] = useState<number | null>(null)
  const [cfg] = useSwipeCfg()
  const [sw, setSw] = useState<{ line: number; dx: number; w: number } | null>(null); const swRef = useRef<{ line: number; x0: number; y0: number; w: number; on: boolean; last: SwipeAct | null } | null>(null)
  const [sheet, setSheet] = useState<TodoItem | null>(null)
  useEsc(() => setSheet(null), !!sheet)
  /** 폰 편집 시트 — 제목·상세·절을 한 화면에서. `line < 0` 이면 «새 할 일» */
  const [esheet, setESheet] = useState<{ line: number; title: string; desc: string; section: string; due?: string | null; /** 고치는 할 일(새 할 일이면 없다) */ it?: TodoItem } | null>(null)
  useEsc(() => setESheet(null), !!esheet)
  /** TP-4 · 새 할 일에 모아 둔 사진·프롬프트(줄이 생긴 뒤 붙인다) · 마감 칸 펼침 · 세부 칸 다시 읽기 */
  const [pend, setPend] = useState<Pending>(emptyPending)
  const [dueOpen, setDueOpen] = useState(false)
  const [xtick, setXtick] = useState(0)
  const barFile = useRef<HTMLInputElement>(null)
  const promptBox = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!esheet) { setPend(emptyPending()); setDueOpen(false) } }, [!!esheet]) // eslint-disable-line react-hooks/exhaustive-deps
  /** 도구줄 📷 · 📋 — 이미 있는 할 일이면 바로 올리고, 새 할 일이면 모아 둔다 */
  const barImages = async (files: File[]) => {
    const e = esheet; if (!e || !files.length) return
    if (e.line < 0) { setPend((p) => ({ ...p, files: [...p.files, ...files] })); return }
    const t = items.find((x) => x.line === e.line); if (!t) return
    for (const f of files) await api(`/bots/${bot.id}/todo/image`, { body: { line: t.line, title: t.title, name: f.name || 'image.png', data: await fileB64(f) } }).catch(() => {})
    setXtick((n) => n + 1)
  }
  const barPaste = () => {
    // ⚠ 누른 그 자리에서 부른다 — 사이에 await 를 두면 iOS Safari 가 제스처가 끊겼다며 거절한다
    if (!navigator.clipboard || !('read' in navigator.clipboard)) return
    navigator.clipboard.read().then(async (list) => {
      for (const it of list) {
        const img = it.types.find((x) => x.startsWith('image/'))
        if (img) { const b = await it.getType(img); await barImages([new File([b], `클립보드.${img.split('/')[1] ?? 'png'}`, { type: img })]); return }
        if (it.types.includes('text/plain')) { const tx = await (await it.getType('text/plain')).text(); if (tx) { setESheet((cur) => (cur ? { ...cur, desc: cur.desc ? `${cur.desc}\n${tx}` : tx } : cur)); return } }
      }
    }).catch(() => {})
  }
  /** 폰 «길게 눌러 끌어 옮기기» — 집힌 줄, 손가락 위치, 놓일 자리 */
  const [dr, setDr] = useState<{ line: number; dy: number; at: number } | null>(null)
  const drRef = useRef<{ line: number; y0: number; x0: number; held: boolean; timer: number; centers: number[]; lines: number[]; idx: number; /** 누른 순간의 목록 — 끄는 사이 줄이 밀려도 그때 본 할 일로 옮긴다 */ was: TodoItem[] } | null>(null)
  const [undo, setUndo] = useState<{ title: string; desc: string } | null>(null); const undoT = useRef<number | undefined>(undefined)
  /** CK-1 · 마감 칩을 눌러 연 날짜 고르기 */
  const [dueMenu, setDueMenu] = useState<{ t: TodoItem; at: Anchor } | null>(null)
  /** 줄 하나를 고치는 요청 — 내가 본 이름을 함께 보낸다. 그사이 줄이 밀렸으면 새 목록에서 그 할 일을 찾아 한 번 더 보낸다 */
  const send = async (op: string, t: TodoItem, body: Record<string, unknown> = {}, before?: TodoItem | null, lost?: Parameters<Say>[1]): Promise<TodoItem[] | null> => {
    const go = (x: TodoItem, b?: TodoItem | null) => api<TodoItem[]>(`/bots/${bot.id}/todo/${op}`, { body: { ...body, line: x.line, was: x.title, ...(before === undefined ? {} : { before: b?.line ?? null, beforeWas: b?.title }) } })
    try {
      try { return await go(t, before) } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 409) throw e
        const l = await api<TodoItem[]>(`/bots/${bot.id}/todo`), x = followItem(l, t), b = before ? followItem(l, before) : before
        if (!x || (before && !b)) throw e
        return await go(x, b)
      }
    } catch (e) { say(e instanceof ApiError ? e.message : errText('할 일을 못 바꿨어요', e), lost); await reload(); return null }
  }
  const setDue = async (t: TodoItem, due: string | null) => { setDueMenu(null); if (await send('due', t, { due })) await reload() }
  /**
   * RB · **이름으로 거르기** (2026-12-04 Dave: *«상단에 찾기 외에 필터로 왼쪽의 폴더 리스트만 추려서 보이게도 해줘. 이 기능은 파일과 할일에도 추가해줘»*).
   *    파일 칸의 거르기(⌘F · 돋보기)와 같은 모양 — 제목 줄의 돋보기를 누르면 그 아래 칸이 서고, 친 글자가 제목·설명에 든 줄만 남는다.
   *    거르는 동안은 절을 다 펴고 끝난 일도 다 보인다(찾는 줄이 접힌 절이나 «더보기» 뒤에 숨으면 안 된다). ⚠ 보여 주기만 거른다 — 파일·줄 번호는 그대로.
   *    `null` = 칸 닫힘 · `''` = 열었는데 아직 안 침.
   */
  const [q, setQ] = useState<string | null>(null)
  const qn = (q ?? '').trim().normalize('NFC').toLowerCase()
  const hitT = (t: TodoItem) => !qn || `${t.title}\n${t.desc}`.normalize('NFC').toLowerCase().includes(qn)
  /** CK-3 · 봇이 제안만 한 줄 — 정식 목록과 따로 «제안» 칸에 모은다. [넣기] 해야 정식 할 일이 된다 */
  const props = items.filter((t) => t.proposed && !t.done && hitT(t))
  const staleN = props.filter((t) => staleProposal(t)).length
  /** 제안한 지 — «오늘» · «N일 전» */
  const propAge = (d: string) => { const [y, m, dd] = d.split('-').map(Number); const n = Math.round((new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime() - new Date(y, m - 1, dd).getTime()) / 86_400_000); return n <= 0 ? '오늘' : n === 1 ? '어제' : `${n}일 전` }
  const [showStale, setShowStale] = useState(false)
  const accept = async (t: TodoItem) => { if (await send('accept', t)) await reload() }

  // 절 순서는 파일 순서 그대로. 절이 없는 파일이면 빈 이름 하나로 모인다
  const secs = useMemo(() => {
    const m = new Map<string, TodoItem[]>()
    for (const t of items) { if (t.proposed && !t.done) continue; if (!hitT(t)) continue; const k = t.section; (m.get(k) ?? m.set(k, []).get(k)!).push(t) }
    if (!qn) for (const n of side.sections) if (!m.has(n)) m.set(n, [])   // TD · 갓 만든 빈 섹션도 선다
    // AK · 안 끝난 일이 있는 절이 먼저 (차례만 바꾼다 — 파일은 그대로). 빈 섹션은 파일의 자리를 지킨다
    const at = (n: string) => (n ? side.sections.indexOf(n) : -1), l = [...m.entries()].sort((a, b) => (at(a[0]) < 0 && a[0] ? 999 : at(a[0])) - (at(b[0]) < 0 && b[0] ? 999 : at(b[0])))
    const live = ([n, r]: [string, TodoItem[]]) => !isDoneSection(n) && (!r.length || r.some((t) => !t.done)); return [...l.filter(live), ...l.filter((x) => !live(x))]
  }, [items, qn, side.sections])
  const left = items.filter((t) => !t.done && !t.proposed).length + (docs ?? []).filter((x) => !x.t.done).length
  const doneN = items.filter((t) => t.done).length
  // RB · «완료» 절도 펴진 채로 시작한다 — 끝난 일은 마지막 1개만 보이고 나머지는 «더보기» 뒤라 펴 둬도 목록을 덮지 않는다(종전: 9/13 «완료 절은 접힌 채로»). 거르는 동안은 다 편다
  const secOpen = (name: string) => !!qn || (openSecs[name] ?? true)

  const toggle = async (t: TodoItem) => { const r = await send('toggle', t, { done: !t.done }); setEdit(null); if (r) await reload(); if (r && !t.done) tellDone({ act: 'done', on: true, botId: bot.id, line: t.line, title: t.title }, [{ ...t, botId: bot.id }]) }
  const startEdit = (t: TodoItem) => { editT.current = t; setEdit(t.line); setDraft(t.desc ? `${t.title}: ${t.desc}` : t.title) }
  /** 편집을 시작할 때의 글 — 안 바뀌었으면 저장하지 않고, 원래 끝이 «3일»·«금요일» 같은 말이면 그것을 마감으로 읽지 않는다(리뷰 10/16: «연차 3일» 이 마감이 됐다) */
  const editT = useRef<TodoItem | null>(null)
  // 고치는 사이 줄이 밀리면 칸도 그 할 일을 따라간다
  useEffect(() => {
    if (edit !== null && editT.current) { const n = followItem(items, editT.current); if (n && n.line !== edit) { editT.current = { ...editT.current, line: n.line }; setEdit(n.line) } }
    setESheet((c) => { const n = c?.it && followItem(items, c.it); return c && n && n.line !== c.line ? { ...c, line: n.line, it: { ...c.it!, line: n.line } } : c })
  }, [items])   // eslint-disable-line react-hooks/exhaustive-deps
  /** 폰 편집 창이 붙든 할 일 — 그 줄에 다른 할 일이 와 있으면 없는 것으로 본다 */
  const sheetT = esheet?.it ? items.find((x) => x.line === esheet.line && x.title === esheet.it!.title) : undefined
  /** 고치던 할 일이 사라졌을 때 — 적은 글은 새 할 일로 넣을 수 있다 */
  const asNew = (title: string, desc: string, section = '') => ({ label: '새 할 일로 넣기', run: () => { void api(`/bots/${bot.id}/todo`, { body: { title, desc, section } }).then(reload).catch((e) => say(errText('할 일을 못 넣었어요', e))) } })
  const save = async () => {
    if (edit === null) return
    const t = editT.current; editT.current = null; if (!t) { setEdit(null); return }
    const orig = t.desc ? `${t.title}: ${t.desc}` : t.title
    if (draft.trim() === orig.trim()) { setEdit(null); return }
    const { text: raw, due } = splitDue(orig) .due ? { text: draft.trim(), due: undefined } : splitDue(draft.trim()); if (!raw) { setEdit(null); return }
    const c = raw.indexOf(':')
    const title = c > 0 ? raw.slice(0, c).trim() : raw
    const desc = c > 0 ? raw.slice(c + 1).trim() : ''
    setEdit(null); if (await send('edit', t, { title, desc, ...(due ? { due } : {}) }, undefined, asNew(title, desc))) await reload()
  }
  const add = async (section: string) => {
    // CK-1 · 끝에 «내일»·«10/20»·«금요일» 을 쓰면 마감이 된다 — 입력칸 아래에 «10월 20일(화) 마감» 으로 되읽어 준다
    const { text: raw, due } = splitDue(line.trim()); if (!raw) { setAdding(null); setLine(''); return }
    const c = raw.indexOf(':')
    await api(`/bots/${bot.id}/todo`, { body: { title: c > 0 ? raw.slice(0, c).trim() : raw, desc: c > 0 ? raw.slice(c + 1).trim() : '', section, ...(due ? { due } : {}) } })
    setLine(''); await reload()
  }
  const remove = async (t: TodoItem) => {
    setEdit(null); if (!(await send('delete', t))) return
    setUndo({ title: t.title, desc: t.desc }); window.clearTimeout(undoT.current); undoT.current = window.setTimeout(() => setUndo(null), 5000)
    await reload()
  }
  const undoRemove = async () => { if (!undo) return; await api(`/bots/${bot.id}/todo`, { body: { title: undo.title, desc: undo.desc } }); setUndo(null); await reload() }
  const dragT = useRef<TodoItem | null>(null)
  const drop = async (before: TodoItem | null) => {
    const from = drag === null ? null : dragT.current; setDrag(null); setOver(null)
    if (!from || from.line === before?.line) return
    if (await send('move', from, {}, before)) await reload()
  }

  /** 절을 바꾼다 — «완료» 경계를 넘으면 체크가 함께 바뀌고, 그 밖은 자리 이동만으로 절이 바뀐다 */
  const moveToSection = async (t: TodoItem, to: string) => {
    if (to === t.section) return
    if (isDoneSection(to) !== isDoneSection(t.section)) { await toggle(t); return }
    const first = items.find((x) => x.section === to)
    if (await send('move', t, {}, first ?? null)) await reload()
  }

  /** 편집 시트 저장 — 제목·상세를 쓰고, 절이 바뀌었으면 이어서 옮긴다 */
  const saveSheet = async () => {
    const e = esheet; if (!e) return
    // 고치는 줄은 원래 제목 끝이 날짜 말이었으면 그대로 둔다(그건 제목이다)
    const origT = e.line >= 0 ? e.it?.title ?? '' : ''
    const sp = e.line >= 0 && splitDue(origT).due ? { text: e.title.trim(), due: undefined } : splitDue(e.title.trim()); const title = sp.text; if (!title) { setESheet(null); return }
    const due = e.due === undefined ? sp.due : e.due   // 시트에서 고른 마감이 먼저, 없으면 제목 끝의 «내일» 같은 말
    if (e.line < 0) {
      const list = await api<TodoItem[]>(`/bots/${bot.id}/todo`, { body: { title, desc: e.desc.trim(), section: e.section, ...(due ? { due } : {}) } })
      // TP-3 · 새 할 일에 모아 둔 사진·프롬프트 — 방금 생긴 줄(같은 제목 · 안 끝남 · 가장 아래)에 붙인다
      if (pend.files.length || pend.prompt.trim()) { const made = list.filter((x) => x.title === title && !x.done).pop(); if (made) await flushPending(bot, made, pend).catch(() => {}) }
      setESheet(null); setPend(emptyPending()); await reload(); return
    }
    const t = e.it; if (!t) return
    const r = await send('edit', t, { title, desc: e.desc.trim(), ...(due !== undefined ? { due } : {}) }, undefined, asNew(title, e.desc.trim(), e.section))
    setESheet(null); if (!r) return
    await reload()
    // 고친 뒤의 이름으로 찾는다(끝의 #말은 태그로 빠진다)
    const same = r.filter((x) => title.startsWith(x.title) && x.done === t.done), now = same.find((x) => x.line === t.line) ?? (same.length === 1 ? same[0] : undefined)
    if (now && e.section !== t.section) await moveToSection(now, e.section)
  }

  /** 쓸어서 처리 — 폰에서만. 처음 움직임이 세로면 목록 스크롤에 양보하고 다시는 가로로 보지 않는다 */
  const run = async (t: TodoItem, act: SwipeAct) => {
    if (act === 'edit' || act === 'expand') onTask(t, null)
    else if (act === 'done') await toggle(t)
    else if (act === 'delete') await remove(t)
    else if (act === 'delegate') onDelegate(t)
    else if (act === 'menu') setSheet(t)
  }
  /**
   * 폰 목록 손가락 하나 — **쓸기 · 집기 · 스크롤을 한 핸들러에서 가른다**.
   * 🔴 종전에 두 핸들러(`swipeOn`·`dragOn`)를 따로 두고 JSX 에서 두 번 펼쳤더니 **뒤에 펼친 쪽이 앞을 덮어써서**
   *    쓸기가 통째로 죽었다(스모크가 잡았다). 같은 이벤트를 두 곳에서 받지 않는다.
   * 국면 판정은 `client/gesture.ts` 의 순수 함수 하나(유닛테스트로 고정).
   */
  const touchOn = (t: TodoItem, list: TodoItem[]) => (!phone ? {} : {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' || edit === t.line || fromLeftEdge(e.clientX)) return   // 맨 왼쪽 가장자리는 목록을 끌어 오는 손짓의 자리다(`App` 의 swDown)
      const el = e.currentTarget as HTMLElement
      swRef.current = { line: t.line, x0: e.clientX, y0: e.clientY, w: el.getBoundingClientRect().width, on: false, last: null }
      const wrap = el.closest('.secb') as HTMLElement | null
      const rows = wrap ? (Array.from(wrap.querySelectorAll('[data-line]')) as HTMLElement[]) : []
      const mine = rows.filter((r) => list.some((x) => x.line === Number(r.dataset.line)))
      drRef.current = {
        line: t.line, y0: e.clientY, x0: e.clientX, held: false, idx: -1, was: list,
        centers: mine.map((r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2 }),
        lines: mine.map((r) => Number(r.dataset.line)),
        timer: window.setTimeout(() => {
          const r = drRef.current; if (!r || r.line !== t.line) return
          r.held = true; swRef.current = null; setSw(null); buzz(cfg.haptics, 16)
          setDr({ line: t.line, dy: 0, at: r.lines.indexOf(t.line) })
        }, HOLD_MS)
      }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drRef.current; if (!d || d.line !== t.line) return
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0
      const ph = decide(dx, dy, d.held)
      if (ph === 'drag') {
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 합성 이벤트에서 던질 수 있다 */ }
        const rest = d.centers.filter((_, i) => d.lines[i] !== t.line)
        const at = dropIndex(rest, e.clientY)
        if (at !== d.idx) { d.idx = at; buzz(cfg.haptics, 6) }
        setDr({ line: t.line, dy, at }); return
      }
      if (ph === 'scroll') { window.clearTimeout(d.timer); drRef.current = null; swRef.current = null; setSw(null); return }
      if (ph !== 'swipe') return
      window.clearTimeout(d.timer)                       // 가로로 먼저 움직였다 — 집기는 취소
      const r = swRef.current; if (!r) return
      if (!r.on) { r.on = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch { /* 무시 */ } }
      const act = actOf(cfg, slotOf(dx, r.w))
      if (act !== r.last) { r.last = act; if (act) buzz(cfg.haptics) }
      setSw({ line: t.line, dx, w: r.w })
    },
    onPointerUp: () => {
      const d = drRef.current; drRef.current = null
      const r = swRef.current; swRef.current = null
      const curSw = sw; setSw(null)
      const curDr = dr; setDr(null)
      if (d) window.clearTimeout(d.timer)
      if (d?.held && curDr) {                            // 놓는다 — 그 자리에 들어간다
        const rest = d.lines.filter((l) => l !== t.line)
        const before = curDr.at >= rest.length ? null : rest[curDr.at]
        const from = d.was.find((x) => x.line === d.line), to = before === null ? null : d.was.find((x) => x.line === before)
        if (from && to !== undefined && before !== d.line) void send('move', from, {}, to).then((ok) => ok && reload())
        return
      }
      if (!r || !r.on || !curSw) return
      const act = actOf(cfg, slotOf(curSw.dx, curSw.w)); if (act) void run(t, act)
    },
    onPointerCancel: () => { const d = drRef.current; if (d) window.clearTimeout(d.timer); drRef.current = null; swRef.current = null; setSw(null); setDr(null) }
  })

  /**
   * CK-1 · 마감 칩 — `오늘`(주황) · `N일 지남`(빨강) · `내일`·`D-3`(강조) · 그 뒤 `D-N`/`M/D`. 끝난 일에는 안 단다.
   * 누르면 날짜 고르기(오늘 · 내일 · 이번 주 금 · 다음 주 월 · 날짜 고르기 · 지우기). 폰은 편집 시트에서 고른다.
   */
  const same = (name: string, i: number) => !i && name.trim() === '할 일'
  const dueBadge = (t: TodoItem, small: boolean) => {
    // 마감이 없으면 칩을 두지 않는다 — 마감 정하기는 손을 올리면 뜨는 오른쪽 도구 칸의 📅 하나로 한다(2026-11-01 Dave «왜 캘린더 아이콘이 두 개야» · 종전엔 제목 옆에 흐린 📅 가 하나 더 떴다)
    if (!t.due || t.done) return null
    const ch = dueChipOf(t.due); if (!ch) return null
    return small ? <span className={`duec sm ${ch.tone}`} title={`${dueText(t.due)} 마감`}>{ch.text}</span>
      : <button className={`duec ${ch.tone}`} title={`${dueText(t.due)} 마감 — 눌러 바꾸기`} onClick={(e) => { e.stopPropagation(); setDueMenu({ t, at: anchorOf(e.currentTarget as HTMLElement, { gap: 4 }) }) }}>{ch.text}</button>
  }
  /**
   * 폰 행 (V19 승인분) — 동그란 체크 22px · 제목이 남은 폭을 **전부** 쓰고 두 줄까지 · ↳ 설명 한 줄.
   * ⛔ 오른쪽에 꺾쇠를 두지 않는다(그 자리가 «오른쪽 여백» 의 원인이었다) · ⛔ 태그·칩을 두지 않는다(Dave).
   * 누르면 상세 편집이 전체 화면으로 열린다(TD · 2026-12-26 — 종전엔 그 자리에서 펼쳤다).
   */
  const phoneRow = (t: TodoItem) => <div className={`ptodo ${t.done ? 'done' : ''}`} onClick={() => onTask(t, null)}>
    <button className="ring" onClick={(e) => { e.stopPropagation(); void toggle(t) }} aria-label={t.done ? '되돌리기' : '완료'}>{t.done ? <Icon n="check" size={12} color="var(--onAccent)" /> : null}</button>
    <div className="tdb">
      <div className="tt">{t.title}{dueBadge(t, true)}{t.flag ? <span className="mk-i" role="img" aria-label="중요"><Icon n="imp" size={16} /></span> : null}</div>
      {t.desc || side.has[t.line] ? <div className="dsub">{t.desc ? <><span className="ar">↳</span><span className="tx">{t.desc.replace(/\s*\n+\s*/g, ' · ').trim()}</span></> : null}<Marks t={{ has: side.has[t.line] }} size={14} /></div> : null}
    </div>
  </div>

  /** UN · 날짜로 묶인 줄. 거르는 동안은 파일의 절 그대로 보인다 */
  const today = ymd(new Date()), groups = docs && !qn ? dayGroups([...items.map((t) => ({ t })), ...docs], today) : [], up = (t: TodoItem) => !!docs && !qn && isDated(t)
  const main = secs.find(([n]) => !isDoneSection(n))?.[0] ?? '', named = namedSections(side.sections), [overSec, setOverSec] = useState('')
  /** 끌어 온 줄의 할 날을 바꾼다 — 날짜 없는 자리에 놓으면 빠지고, «오늘» 에 놓으면 오늘이 된다 */
  const plan = async (t: TodoItem, day: string | null) => {
    const put = (d: string | null, at: number | null) => api('/today', { body: { act: 'plan', botId: bot.id, line: t.line, title: t.title, day: d, at } })
    try { await put(day, null); const was = t.at ? Number(t.at.slice(0, 2)) * 60 + Number(t.at.slice(3)) : null; say(day ? '오늘로 옮겼어요' : '날짜를 뺐어요', { label: '되돌리기', run: () => { void put(t.sched ?? null, was).then(reload).catch(() => {}) } }); await reload() }
    catch (e) { say(errText('할 날을 못 바꿨어요', e)) }
  }
  const held1 = () => items.find((x) => x.line === drag)

  const row = (t: TodoItem) => {
    const cur = sw && sw.line === t.line ? sw : null
    const act = cur ? actOf(cfg, slotOf(cur.dx, cur.w)) : null
    const long = !!cur && Math.abs(cur.dx) / Math.max(1, cur.w) >= LONG
    if (phone) {
      const lifted = dr && dr.line === t.line
      const secList = secs.find(([, l]) => l.some((x) => x.line === t.line))?.[1] ?? []
      return <div key={t.line} data-line={t.line} className={`swwrap pj-sw ${act ? 'armed' : ''} ${lifted ? 'lift' : ''}`}
        style={lifted ? { transform: `translateY(${dr!.dy}px)`, zIndex: 3 } : act ? { background: `color-mix(in srgb, ${ACT_COLOR[act]} ${long ? 100 : 45}%, var(--bg))` } : undefined}>
        {act && !lifted ? <div className={`swhint ${cur!.dx > 0 ? 'l' : 'r'}`}><span className={`cir ${long ? 'on' : ''}`} style={long ? { color: ACT_COLOR[act] } : undefined}><Icon n={ACT_ICON[act] as 'edit'} size={15} /></span>{long ? <b>{ACT_LABEL[act]}</b> : null}</div> : null}
        <div className="swrow" style={cur && !lifted ? { transform: `translateX(${Math.max(-0.72 * cur.w, Math.min(0.72 * cur.w, cur.dx))}px)`, transition: 'none' } : undefined}
          {...touchOn(t, secList)}>{phoneRow(t)}</div>
      </div>
    }
    return <div key={t.line}
      className={`todo ${t.done ? 'done' : ''} ${sel === t.title ? 'on' : ''} ${over === t.line ? 'over' : ''} ${drag === t.line ? 'dragging' : ''}`}
      draggable={!phone} onDragStart={(e) => { dragT.current = t; setDrag(t.line); lift(e, bot.id, t) }} onDragEnd={() => { setDrag(null); setOver(null); held.cur = null }}
      onDragOver={(e) => { if (drag === null || up(t)) return; e.preventDefault(); setOver(t.line) }} onDragLeave={() => setOver((o) => (o === t.line ? null : o))}
      onDrop={(e) => { if (up(t)) return; const h = held1(); if (h && up(h)) return; e.preventDefault(); e.stopPropagation(); void drop(t) }}
      tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); onTask(t, e.currentTarget) } }}
      onClick={(e) => { setSel(t.title); onTask(t, e.currentTarget) }}>
      <button className="bx" onClick={(e) => { e.stopPropagation(); void toggle(t) }} aria-label={t.done ? '되돌리기' : '완료'}>{t.done ? <Icon n="check" size={9} /> : null}</button>
      <div className="tdb">
        {/* CK-1 · 마감 칩은 제목 바로 옆 — 오른쪽 끝은 손을 올리면 도구 줄이 덮는 자리라 칩을 누를 수 없다(스모크가 잡았다) */}
        <div className="tt dueln" title={t.title}><span className="ttx">{t.title}</span>{t.by === 'bot' ? <span className="byb" title="봇이 적음"><Icon n="sub" size={10} /></span> : null}{dueBadge(t, false)}</div>
        {docs && !t.done ? <TaskMeta t={t} today={ymd(new Date())} /> : null}
      </div>
      <TaskDot t={t} /><Tags t={t} /><Marks t={{ has: side.has[t.line] ?? (t.desc ? { text: true } : undefined) }} />
      <span className="tools" onClick={(e) => e.stopPropagation()}>
        {!t.done && onFocus ? <FocusGo cls="fgo" start={() => onFocus(t)} /> : null}
        {!t.done ? <button title={t.due ? `마감 ${dueText(t.due)} — 바꾸기` : '마감 정하기'} onClick={(e) => setDueMenu({ t, at: anchorOf(e.currentTarget as HTMLElement, { gap: 4 }) })}><Icon n="cal" size={12} /></button> : null}
        <button title="고치기" onClick={(e) => onTask(t, e.currentTarget.closest('.todo'))}><Icon n="edit" size={12} /></button>
        {!t.done ? <button title="새 대화에 채우기 — 읽고 고쳐서 보내요" data-give onClick={() => onDelegate(t)}><Icon n="give" size={12} /></button> : null}
        <button title="지우기" onClick={() => void remove(t)}><Icon n="x" size={12} /></button>
      </span>
    </div>
  }

  /** «새 할 일» 줄 — 누르면 데스크톱은 그 자리 입력칸, 폰은 편집기 */
  const addRow = (name: string) => adding === name ? <div className="todo add"><span className="bx ghost" /><div className="tdb"><input autoFocus className="ein" placeholder="제목: 설명 (⏎) · 끝에 «내일»·«10/20» 이면 마감" value={line} onChange={(e) => setLine(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void add(name); if (e.key === 'Escape') { setAdding(null); setLine('') } }} onBlur={() => { if (!line.trim()) setAdding(null) }} />{(() => { const d = splitDue(line).due; if (d) return <div className="duehint"><Icon n="cal" size={10} />{dueText(d)} 마감</div>; const n = bareDayAsk(line); return n ? <div className="duehint ask"><Icon n="cal" size={10} />«{n}» 은 마감으로 안 읽어요 — {n}일 마감이면 «{n}일» 로 써 주세요</div> : null })()}</div></div>
    : !isDoneSection(name) ? <button className={`todo addbtn ${phone ? 'ph' : ''}`} onClick={() => (phone ? setESheet({ line: -1, title: '', desc: '', section: name }) : setAdding(name))}><span className="bx ghost dash" /><span>새 할 일</span></button> : null
  return <>
    <button className="sech" onClick={tog}><Icon n={open ? 'chevd' : 'chev'} size={9} /><span>할 일</span><span className="c">{loading ? '' : left}{doneN ? ` · 완료 ${doneN}` : ''}</span>
      <span className="tools">
        {/* MA · 폰은 목록의 «새 할 일» 줄 하나 — 이 단추는 올리기(hover)로만 보여 폰에서는 투명한데 눌렸다 */}
        {phone ? null : <span className="ib" title="새 할 일" onClick={(e) => { e.stopPropagation(); const sec0 = secs.find(([n2]) => !isDoneSection(n2))?.[0] ?? ''; setAdding(sec0) }}><Icon n="plus" size={12} /></span>}
        <span className={`ib flt ${q !== null ? 'on' : ''}`} title="이름으로 거르기" aria-label="할 일 거르기" onClick={(e) => { e.stopPropagation(); setQ(q === null ? '' : null); if (!open) tog() }}><Icon n="search" size={12} /></span>
        <span className="ib mdb" title="todo.md 를 열어 원문 고치기" onClick={(e) => { e.stopPropagation(); onOpenFile('todo.md') }}><Icon n="doc" size={11} /><span>todo.md</span></span>
      </span>
    </button>
    {open && q !== null ? <div className="tfilter"><Icon n="search" size={12} /><input autoFocus placeholder="할 일 거르기…" aria-label="할 일 거르기" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setQ(null) } }} /><span onClick={() => setQ(null)} style={{ cursor: 'pointer' }} aria-label="거르기 닫기"><Icon n="x" size={11} /></span></div> : null}
    {open ? <div className="secb" style={{ padding: '0 0 6px' }} onDragOver={(e) => { if (drag !== null) e.preventDefault() }} onDrop={(e) => { e.preventDefault(); const h = held1(); if (h && up(h)) { setDrag(null); setOver(null); if (h.sched) void plan(h, null); return } void drop(null) }}>
      {/* 🔴 CF ③ (2026-10-19 Dave · 목업 «할 일 칸») — 받는 중에 «할 일이 없어요» 는 틀린 말이다. 받는 중이면 회색 줄 둘, 받았는데 비었을 때만 «없어요» */}
      {qn && items.length && !props.length && !secs.length ? <div className="kv tnohit" style={{ color: 'var(--t3)' }}>«{q?.trim()}» 이 든 할 일이 없어요</div> : null}
      {!items.length ? (loading ? <div className="tskel" role="status" aria-label="할 일을 읽는 중"><div className="skel" style={{ width: '80%' }} /><div className="skel" style={{ width: '64%' }} /></div> : <div className="kv" style={{ color: 'var(--t3)' }}>할 일이 없어요</div>) : null}
      {/* 🔴 CK-3 · 봇의 제안 — [넣기] 한 것만 정식 할 일이 된다. [버리기] 는 그 줄을 지운다 */}
      {props.length ? <div className="tprops">
        <div className="tsec ph"><Icon n="sub" size={10} /><span>제안</span><span className="c">{props.length}</span><span className="sp" /><span className="why">봇이 올림 · 넣어야 할 일이 돼요</span></div>
        {props.filter((t) => showStale || !staleProposal(t)).map((t) => <div key={t.line} className={`tprop ${staleProposal(t) ? 'stale' : ''}`} data-line={t.line}>
          {edit === t.line && !phone ? <div className="tdb"><input autoFocus className="ein" value={draft} placeholder="제목: 설명" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void save(); if (e.key === 'Escape') { e.preventDefault(); setEdit(null) } }} onBlur={() => void save()} /></div>
            : <div className="tdb"><div className="tt">{t.title}{dueBadge(t, true)}</div><div className="dsub"><span className="pby">{bot.displayName || bot.name} 봇{t.proposedAt ? ` · ${propAge(t.proposedAt)}` : ''}</span>{t.desc ? <span className="tx"> · {t.desc.replace(/\s*\n+\s*/g, ' · ').trim()}</span> : null}</div></div>}
          <span className="pacts"><button className="ok" onClick={() => void accept(t)}>넣기</button><button onClick={() => (phone ? setESheet({ it: t, line: t.line, title: t.title, desc: t.desc, section: t.section, due: t.due ?? null }) : startEdit(t))}>고치기</button><button className="no" onClick={() => void remove(t)}>버리기</button></span>
        </div>)}
        {staleN ? <button className="todo addbtn more pstale" onClick={() => setShowStale(!showStale)}><span className="bx ghost" /><span>{showStale ? '7일 지난 제안 접기' : `7일 지난 제안 ${staleN}개 — 접어 뒀어요`}</span></button> : null}
      </div> : null}
      {groups.map((g) => <div key={g.key} className="tday" data-g={g.key} onDragOver={(e) => { if (drag !== null) e.preventDefault() }} onDrop={(e) => { if (drag === null) return; e.preventDefault(); e.stopPropagation(); const h = held1(); setDrag(null); setOver(null); if (h && g.key === 'today' && h.sched !== today) void plan(h, today) }}>
        <div className="tsec st day"><span>{g.title}</span><span className="c">{g.rows.length}</span></div>
        {g.rows.map((x) => (x.rel ? <DocRowView key={`${x.rel}:${x.t.id}`} bot={bot} rel={x.rel} t={x.t} onOpen={onOpenFile} onFocus={onFocus} say={say} /> : row(x.t)))}
      </div>)}
      {secs.map(([name, all], i) => [name, all.filter((t) => !up(t)), i, all.length] as const).filter(([, l, , n]) => l.length || !n || !groups.length).map(([name, list, i]) => <div key={name || '_'} data-sg={name} className={overSec === name && drag !== null ? 'tsg over' : 'tsg'} onDragOver={(e) => { const h = held1(); if (!h || h.section === name || up(h) || isDoneSection(name) || !side.sections.includes(name)) return; e.preventDefault(); setOverSec(name) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as HTMLElement | null)) setOverSec('') }}
        onDrop={(e) => { const h = held1(); setOverSec(''); if (!h || h.section === name || up(h) || isDoneSection(name) || !side.sections.includes(name)) return; e.preventDefault(); e.stopPropagation(); setDrag(null); setOver(null); void act({ act: 'section', line: h.line, title: h.title, section: name }, same(name, i) ? '섹션에서 뺐어요' : `«${name}» 섹션으로 옮겼어요`) }}>
        {/* UN · 맨 앞 절 이름이 «할 일» 이면 칸 제목과 같은 말이라 한 번만 쓴다 */}
        {!name || (same(name, i) && !groups.length) ? null : same(name, i) || !named.includes(name) || qn ? <button className="tsec" onClick={() => setOpenSecs({ ...openSecs, [name]: !secOpen(name) })}><Icon n={secOpen(name) ? 'chevd' : 'chev'} size={9} /><span>{same(name, i) ? '날짜 없음' : name}</span><span className="c">{list.length}</span></button>
          : <SecHead name={name} n={list.filter((t) => !t.done).length} secs={named} phone={phone} on={secOpen(name)} toggle={() => setOpenSecs({ ...openSecs, [name]: !secOpen(name) })} act={act} />}
        {secOpen(name) || (same(name, i) && !groups.length) ? <>
          {/* 🔴 AK · 안 끝난 것이 위, 끝난 것은 **최근 몇 개**만 (2026-09-24 Dave). 차례 규칙은 `core/todo` */}
          {orderItems(list).filter((t) => !t.done).map(row)}
          {(() => { const { rows, hidden } = peekDone(list, undefined, !!allDone[name] || !!qn); return <>
            {rows.map(row)}
            {hidden ? <button className="todo addbtn more" onClick={() => setAllDone({ ...allDone, [name]: true })}><span className="bx ghost" /><span>끝난 일 {hidden}개 더보기</span></button>
              : allDone[name] && !qn && rows.length > DONE_PEEK ? <button className="todo addbtn more" onClick={() => setAllDone({ ...allDone, [name]: false })}><span className="bx ghost" /><span>끝난 일 접기</span></button> : null}
          </> })()}
          {docs && name === main ? null : addRow(name)}
        </> : null}
      </div>)}
      {/* MA · 할 일이 없거나 «완료» 절만 남은 폴더에도 적을 줄이 있어야 한다 */}
      {!docs && !loading && !qn && !secs.some(([n2]) => !isDoneSection(n2)) ? addRow('') : null}
      {!loading && !qn ? <SecAdd have={side.sections} act={act} /> : null}
      {undo ? <div className="kv" style={{ color: 'var(--t3)' }}><span className="n">지웠어요</span><button style={{ color: 'var(--t2)' }} onClick={() => void undoRemove()}>되돌리기</button></div> : null}
      {/* TP-7 · 끝난 지 30일 넘은 줄(첫 이전 땐 날짜 없는 끝난 줄도)을 todo-past.md 로 — 지우지 않고 옮긴다. 첫 이전은 사람이 이 단추로 승인한다 */}
      {fold && fold.all > 0 ? <button className="todo addbtn more tfold" onClick={() => void foldNow()}><span className="bx ghost" /><span>끝난 줄 {fold.all}개 todo-past.md 로 옮기기</span></button> : null}
    </div> : null}
    {docs && open && !loading && !qn ? <div className="tfoot">{addRow(main)}</div> : null}
    {dueMenu ? <Float at={dueMenu.at} onClose={() => setDueMenu(null)} className="menu duem">
      <div className="h">{dueMenu.t.due ? `${dueText(dueMenu.t.due)} 마감` : '마감 정하기'}</div>
      {quickDues().map((q) => <button key={q.label} className={dueMenu.t.due === q.date ? 'on' : ''} onClick={() => void setDue(dueMenu.t, q.date)}><span style={{ flex: 1 }}>{q.label}</span><span className="k">{dueText(q.date)}</span>{dueMenu.t.due === q.date ? <Icon n="check" size={11} /> : null}</button>)}
      <label className="dpick"><span style={{ flex: 1 }}>날짜 고르기</span><input type="date" defaultValue={dueMenu.t.due ?? ''} onChange={(e) => { if (e.target.value) void setDue(dueMenu.t, e.target.value) }} /></label>
      {dueMenu.t.due ? <button onClick={() => void setDue(dueMenu.t, null)}><span style={{ flex: 1, color: 'var(--err)' }}>마감 지우기</span></button> : null}
    </Float> : null}
    {sheet ? <><div className="backdrop" onClick={() => setSheet(null)} /><div className="tsheet">
      <div className="grip" />
      <div className="ti">{sheet.title}</div>
      {([['edit', '고치기'], ['delegate', '봇에게 맡기기'], ['done', sheet.done ? '되돌리기' : '완료로'], ['delete', '지우기']] as [SwipeAct, string][]).map(([a2, l]) => <button key={a2} onClick={() => { const t = sheet; setSheet(null); void run(t, a2) }}><Icon n={ACT_ICON[a2] as 'edit'} size={16} />{l}</button>)}
    </div></> : null}
    {/*
      🔴 **TP-4 · 폰 할 일 편집 = 전체 화면 + 키보드 위 도구줄** (2026-12-08 Dave: «모바일 화면에서 할일 입력시 키보드가 올라오면 화면이
         제대로 안보이는 화면이 너무 많아. 키보드 사용 화면을 고려해서 전면 개편해줘» → 목업 «전체 화면 편집기» 확정).
         바닥 시트는 키보드가 뜨면 남는 높이(iPhone SE 가로 약 200px)에 제목·상세·마감·절·단추를 다 넣어야 했고, 패널 화면에서는
         하단 탭 높이까지 겹쳐 시트가 떠 있었다. 이제 ① 저장은 **맨 위 오른쪽**이라 키보드에 안 가리고 ② 칸들은 그 사이에서 스크롤되고
         ③ 마감·사진·붙이기·프롬프트는 **키보드 바로 위 도구줄**에 붙는다. 높이는 시각 뷰포트(--vvh · --vvt)를 그대로 쓴다.
      ⚠ body 로 띄운다(포털) — 패널은 transform 을 쓰는 서랍 안이라 그 안의 fixed 는 서랍 기준이 된다.
      ⚠ 단추는 초점을 뺏지 않는다(onMouseDown preventDefault) — 초점이 빠지면 키보드가 내려가며 단추가 움직여 click 이 사라진다(AD · 9/23).
    */}
    {esheet ? createPortal(<div className="tfull esheet" role="dialog" aria-label={esheet.line < 0 ? '새 할 일' : '할 일 고치기'}>
      <div className="tf-top">
        <button className="tf-x" onMouseDown={(e) => e.preventDefault()} onClick={() => setESheet(null)}>취소</button>
        <b>{esheet.line < 0 ? '새 할 일' : '할 일'}</b>
        <button className="tf-ok" onMouseDown={(e) => e.preventDefault()} onClick={() => void saveSheet()}>{esheet.line < 0 ? '추가' : '저장'}</button>
      </div>
      <div className="tf-body">
        <input className="tf-title" autoFocus value={esheet.title} placeholder="무엇을 할까요" enterKeyHint="next" onChange={(e) => setESheet({ ...esheet, title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); (e.currentTarget.parentElement?.querySelector('.tf-desc') as HTMLTextAreaElement | null)?.focus() } }} />
        <textarea className="tf-desc" rows={3} value={esheet.desc} placeholder="설명 (없어도 돼요)" onChange={(e) => setESheet({ ...esheet, desc: e.target.value })} />
        {(() => { const cur = esheet.due === undefined ? sheetT?.due ?? splitDue(esheet.title).due ?? null : esheet.due; return <>
          {cur && !dueOpen ? <button className="tf-due" onMouseDown={(e) => e.preventDefault()} onClick={() => setDueOpen(true)}><Icon n="cal" size={13} />{dueText(cur)} 마감</button> : null}
          {dueOpen ? <div className="fsec fdue"><span>마감</span><span className="seg">
            {quickDues().map((q) => <button key={q.label} className={cur === q.date ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setESheet({ ...esheet, due: q.date })}>{q.label}</button>)}
            <label className="dpick"><input type="date" value={cur ?? ''} onChange={(e) => setESheet({ ...esheet, due: e.target.value || null })} /><span>{cur && !quickDues().some((q) => q.date === cur) ? dueText(cur) : '날짜'}</span></label>
            {cur ? <button className="clr" onMouseDown={(e) => e.preventDefault()} onClick={() => setESheet({ ...esheet, due: null })}>지우기</button> : null}
          </span></div> : null}
        </> })()}
        <div className="fsec"><span>절</span><span className="seg">{secs.map(([n2]) => <button key={n2 || '_'} className={esheet.section === n2 ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setESheet({ ...esheet, section: n2 })}>{n2 || '할 일'}</button>)}</span></div>
        <div ref={promptBox}><TodoExtras key={xtick} bot={bot} phone item={sheetT ?? null} pending={pend} onPending={setPend} onStart={(t) => { setESheet(null); onDelegate(t) }} /></div>
        {esheet.line >= 0 ? <button className="tf-del" onClick={() => { setESheet(null); if (esheet.it) void remove(esheet.it) }}>이 할 일 지우기</button> : null}
      </div>
      <div className="tf-bar">
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => setDueOpen(!dueOpen)} className={dueOpen ? 'on' : ''}><Icon n="cal" size={15} />마감</button>
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => barFile.current?.click()}>📷 사진</button>
        {navigator.clipboard && 'read' in navigator.clipboard ? <button onMouseDown={(e) => e.preventDefault()} onClick={barPaste}>📋 붙이기</button> : null}
        <button onMouseDown={(e) => e.preventDefault()} onClick={() => { const ta = promptBox.current?.querySelector('textarea'); ta?.scrollIntoView({ block: 'center' }); ta?.focus() }}>✨ 프롬프트</button>
        <input ref={barFile} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; void barImages(fs) }} />
      </div>
    </div>, document.body) : null}
  </>
}

function InboxSec({ open, tog, onSend }: { open: boolean; tog: () => void; onSend: (t: string) => void }) {
  const { s } = useStore()
  const [items, setItems] = useState<{ rel: string; name: string; dir: boolean; mtime: number }[]>([])
  useEffect(() => { void api<typeof items>('/inbox').then(setItems).catch(() => {}) }, [s.inbox])
  return <>
    <button className="sech" onClick={tog}><Icon n={open ? 'chevd' : 'chev'} size={9} /><span>Inbox</span><span className="c">{items.length}</span>{items.length ? <span className="tools on"><span className="ib" title="정리 제안 받기" onClick={(e) => { e.stopPropagation(); onSend('Inbox 를 규칙대로 정리해 줘. 어디로 옮길지 먼저 제안해.') }}><Icon n="sub" size={12} /></span></span> : null}</button>
    {open ? <div className="secb" style={{ padding: '0 0 6px' }}>{items.slice(0, 20).map((i) => <div key={i.rel} className="trow" style={{ ['--pad' as string]: '16px' }}><Icon n={i.dir ? 'folder' : 'doc'} size={12} color="var(--t3)" /><span className="n"><Mid s={i.name} /></span></div>)}{!items.length ? <div className="kv" style={{ color: 'var(--t3)' }}>정리할 게 없어요</div> : null}</div> : null}
  </>
}

/* ── 파일 트리 (게으른 로드) ── */
/**
 * 끄는 동안 칸 위·아래 끝에 가까이 가면 저절로 굴린다 (10/18) — 트리를 펼쳐 두면 목적지가 화면 밖에 있다.
 * dragover 는 커서가 멈춰 있어도 계속 오므로, 끝에서 가까울수록 한 번에 더 많이 굴린다.
 */
const EDGE_PX = 36
function edgeScroll(from: HTMLElement, y: number): void {
  let el: HTMLElement | null = from
  while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement
  if (!el) return
  const r = el.getBoundingClientRect()
  if (y < r.top + EDGE_PX) el.scrollTop -= Math.ceil((r.top + EDGE_PX - y) / 3)
  else if (y > r.bottom - EDGE_PX) el.scrollTop += Math.ceil((y - (r.bottom - EDGE_PX)) / 3)
}

/**
 * UN · 왼쪽 «지금 폴더» 칸의 파일 (2026-12-26 Dave *«왼쪽에서 폴더를 선택하면 거기에서 파일이 보이는건 아주 좋은 아이디어»*)
 * 트리는 종전 것 그대로다. 접었는지는 부르는 쪽이 쥐고(칸 높이가 함께 바뀐다 · PL), 트리를 짚어 달라는 부탁(`focusSec`)이 오면 편다.
 */
export function RailFiles({ focusSec, setOpen, ...p }: Omit<Parameters<typeof Tree>[0], 'tog'> & { setOpen: (v: boolean) => void; focusSec?: { sec: string; n: number } | null }) {
  useEffect(() => { if (focusSec?.sec === 'files') setOpen(true) }, [focusSec?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="rfiles"><Tree {...p} tog={() => setOpen(!p.open)} /></div>
}
function Tree({ bot, phone, open, tog, onOpen, onAttach, onStartAt, touched, tick, say, active }: { bot: Bot; phone?: boolean; open: boolean; tog: () => void; onOpen: (rel: string, pin?: boolean) => void; onAttach: (rel: string, dir?: boolean) => void; onStartAt: (vaultRel: string, botId?: string) => void; touched: string[]; tick?: number; say: Say; active: string | null }) {
  const [dirs, setDirs] = useState<Record<string, Node[]>>({})
  const refRootsRef = useRef<string[]>([])   // 참조 폴더의 봇 기준 rel — loadDir 이 먼저 정의돼서 ref 로 넘긴다
  const [exp, setExp] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(`fb:tree:${bot.id}`) ?? '[""]')) } catch { return new Set(['']) } })
  const [sort, setSort] = useState<'name' | 'mtime'>(() => (localStorage.getItem('fb:tsort') as 'name' | 'mtime') || 'name')
  const [filter, setFilter] = useState<string | null>(null)
  const [flash, setFlash] = useState<Set<string>>(new Set())
  const [ctx, setCtx] = useState<{ x: number; y: number; n: Node } | null>(null)
  const [sortMenu, setSortMenu] = useState<Anchor | null>(null); const sortDown = useRef(false)
  /**
   * 여러 개 고르기 (Rondo 이식 A6) — ⌘/⌃ 는 하나씩 더하고, ⇧ 는 **보이는 줄** 기준으로 사이를 채운다.
   * 🔴 «보이는 줄» 이 기준인 이유: 접힌 폴더 속까지 고르면 사람이 **안 본 것을 지우게** 된다.
   * ⚠ 고른 것은 화면에만 산다(새로 고치면 풀린다) — 되돌리기 어려운 일에 낡은 선택이 끼면 안 된다.
   */
  const [sel, setSel] = useState<Set<string>>(new Set())
  const lastSel = useRef<string | null>(null)
  const [hidden, setHidden] = useState(() => localStorage.getItem('fb:thidden') === '1')
  const [dropOn, setDropOn] = useState<string | null>(null)
  useEffect(() => { localStorage.setItem('fb:thidden', hidden ? '1' : '0') }, [hidden])
  /**
   * ⚠ `../` 로 시작하는 폴더는 **지금 이 봇의 참조 폴더 안일 때만** 읽는다 (BC · 2026-09-27 스모크가 잡았다).
   * 펼친 폴더 기억(`fb:tree:<봇>`)이 봇을 바꾸는 틈에 옆 봇으로 새는 일이 원래 있었는데, 참조 폴더 경로가 섞이자
   * 오케스트레이터가 `../../3. Area/…` 를 읽으려다 볼트 밖이 되어 호스트가 500 을 냈다.
   */
  const isRefRel = (rel: string) => !rel.startsWith('../') || refRootsRef.current.some((r) => rel === r || rel.startsWith(r + '/'))
  /**
   * CF-1 · 같은 폴더를 동시에 세 번 읽지 않는다 — 봇을 열 때 이펙트 셋이 같은 `ls` 를 겹쳐 쏘았다(2026-10-12 실측 A8).
   * ⚠ 읽는 도중에 또 부르면 **버리지 않고 끝난 뒤 한 번 더** 읽는다 — 그 사이 파일이 생겼을 수 있다(스모크 M-1 이 잡았다).
   */
  const lsReq = useRef(new Map<string, boolean>())
  const loadDir = async (rel: string): Promise<void> => {
    if (!isRefRel(rel)) return
    const k = `${bot.id}\n${rel}\n${hidden}`
    if (lsReq.current.has(k)) { lsReq.current.set(k, true); return }
    lsReq.current.set(k, false)
    try { const l = await api<Node[]>(`/bots/${bot.id}/ls?dir=${encodeURIComponent(rel)}${hidden ? '&all=1' : ''}`); setDirs((d) => ({ ...d, [rel]: l })) } catch { /* */ }
    const again = lsReq.current.get(k); lsReq.current.delete(k)
    if (again) return loadDir(rel)
  }
  useEffect(() => { setDirs({}); for (const d of exp) void loadDir(d) }, [hidden])
  useEffect(() => { setDirs({}); try { setExp(new Set(JSON.parse(localStorage.getItem(`fb:tree:${bot.id}`) ?? '[""]'))) } catch { setExp(new Set([''])) } }, [bot.id])
  useEffect(() => { localStorage.setItem(`fb:tree:${bot.id}`, JSON.stringify([...exp])); for (const d of exp) if (!dirs[d]) void loadDir(d) }, [exp, bot.id])
  useEffect(() => { localStorage.setItem('fb:tsort', sort) }, [sort])
  /**
   * 채팅의 **폴더 칩**이 «이 폴더 보여 줘» 하고 쏜다(`fb:reveal` · App.tsx `reveal`). 조상을 다 펼치고,
   * 그 폴더 자체도 펼치고, 1.4초 비춘다 — 봇이 파일을 건드렸을 때와 같은 몸짓이다.
   */
  /**
   * 🔴 **고른 것의 자리를 상자로 남긴다** (2026-10-02 Dave: «특정 폴더나 파일을 채팅이나 문서에서 선택하면 폴더에서도 해당
   *    폴더나 파일이 박싱이 되어서 위치를 표시해줘야 해» · 시안 C). 종전에는 폴더 칩만 1.4초 비추고 사라졌고, 파일 칩·문서 속
   *    링크는 트리에 아무 표시가 없었다(열린 문서는 옅은 바탕뿐이라 조상이 접혀 있으면 안 보였다).
   *  - 폴더 → 조상과 그 폴더를 펴고 상자 · 파일 → 조상만 펴고 상자 · 그 줄까지 스크롤
   *  - 상자는 사라지지 않는다 — 다른 것을 고르거나 트리에서 직접 누를 때까지 남는다
   * ⚠ `detail` 은 문자열(옛 폴더 칩 · 폴더로 본다) 또는 `{ rel, file }`.
   */
  const [box, setBox] = useState('')
  // 스크롤 요청은 **1.5초만 산다** — 줄이 늦게 그려지면 그때 한 번. 남아 있다가 엉뚱한 때(우클릭 메뉴가 뜬 직후) 칸을 밀면
  //  메뉴가 스크롤에 닫힌다(검사에서 실제로 그랬다)
  const scrollTo = useRef<{ rel: string; until: number } | null>(null)
  const showAt = (rel: string, file: boolean) => {
    if (!rel || rel.startsWith('..')) return
    const parts = rel.split('/').filter(Boolean)
    setExp((x) => { const n = new Set(x); for (let i = 1; i <= parts.length - (file ? 1 : 0); i++) n.add(parts.slice(0, i).join('/')); return n })
    setBox(rel); scrollTo.current = { rel, until: Date.now() + 1500 }
  }
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent).detail as string | { rel: string; file?: boolean } | undefined
      if (typeof d === 'string') showAt(d, false); else if (d?.rel) showAt(d.rel, !!d.file)
    }
    window.addEventListener('fb:reveal', f); return () => window.removeEventListener('fb:reveal', f)
  }, [])
  // 열린 문서 탭이 바뀌면 상자도 그 파일로 — «이 문서가 폴더 어디에 있나» 가 늘 보인다
  useEffect(() => { if (active) showAt(active, true) }, [active])
  // 상자 줄까지 스크롤 — 조상 폴더를 읽어 와 줄이 그려진 **뒤에** 한 번만(그 뒤로는 사람이 스크롤해도 끌어오지 않는다)
  useEffect(() => {
    const want = scrollTo.current; if (!want) return
    if (Date.now() > want.until) { scrollTo.current = null; return }
    if (document.querySelector('.menu.ctx')) return   // 우클릭 메뉴가 떠 있으면 칸을 밀지 않는다(메뉴가 스크롤에 닫힌다)
    const el = document.querySelector(`.trow[data-rel="${CSS.escape(want.rel)}"]`) as HTMLElement | null
    if (!el) return
    scrollTo.current = null
    // ⛔ `scrollIntoView` 를 쓰지 않는다 — 넘침을 숨긴 바깥 틀(앱 전체)까지 밀어 화면이 통째로 어긋난다(검사에서 다음 클릭이 빗나갔다).
    //    줄을 품은 **가장 가까운 스크롤 칸** 하나만 움직인다
    let sc = el.parentElement
    while (sc && !(sc.scrollHeight > sc.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement
    if (!sc) return
    const er = el.getBoundingClientRect(), cr = sc.getBoundingClientRect()
    if (er.top < cr.top) sc.scrollTop -= cr.top - er.top + 6
    else if (er.bottom > cr.bottom) sc.scrollTop += er.bottom - cr.bottom + 6
  })
  // 봇이 파일을 쓰면: 펼친 폴더는 다시 읽고, 건드린 파일의 조상을 펼쳐 1.4초 비춘다
  useEffect(() => { if (!tick) return; for (const d of exp) void loadDir(d) }, [tick])
  useEffect(() => {
    if (!touched.length) return
    const rels = touched.map((p) => (p.startsWith(bot.abs + '/') ? p.slice(bot.abs.length + 1) : null)).filter((x): x is string => !!x)
    if (!rels.length) return
    setExp((e) => { const n = new Set(e); for (const r of rels) { const parts = r.split('/'); for (let i = 1; i < parts.length; i++) n.add(parts.slice(0, i).join('/')) } return n })
    setFlash(new Set(rels)); const t = window.setTimeout(() => setFlash(new Set()), 1400); return () => window.clearTimeout(t)
  }, [touched])
  /**
   * ⌘F — 🔴 **지금 보고 있는 칸에서 찾는다** (2026-09-13 Dave). 문서 열에 커서가 있으면 편집기의
   *    찾기(CodeMirror)가 이기고, 파일 칸이면 여기서 이름을 거른다.
   * ⚠ 판정 순서가 중요하다: 글 쓰는 중(입력칸·`contenteditable`)이면 **아무것도 가로채지 않는다** —
   *    맥 기본과 편집기의 것이 이겨야 한다(단축키 계약).
   */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'f' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (t?.closest?.('.col.doc')) return
      e.preventDefault()
      setFilter((f) => (f === null ? '' : f))
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  /**
   * 새로 만들기 · 복제 · Finder — 전부 **호스트**가 한다(가드도 거기 있다).
   * ⚠ 만드는 자리는 «누른 것이 폴더면 그 안, 파일이면 그 옆» 이다 — 사람이 기대하는 자리가 그쪽이다.
   */
  // Finder 를 여는 주체는 **언제나 호스트**다 — 원격에서는 이름으로 그걸 먼저 말한다
  const store = useStore().s
  const refreshStore = useStore().refresh
  const main = store.device.main, hostName = store.hostName
  /**
   * 참조 폴더 (BC · B안 · 2026-09-27 Dave 선택) — 파일 트리 **맨 아래에** 구분선 뒤로 잇는다. 🔴 **읽기만**:
   * 파일은 「폴더 외 문서」 창으로 열리고(rel 이 `../` 로 시작), 끌어 옮기기·이름 바꾸기·지우기·여러 개 고르기에 끼지 않는다
   * (내 파일 `rows` 와 따로 모은다 — 섞으면 ⇧ 고르기가 참조 파일까지 집어 지우기 메뉴에 올린다).
   * ＋ 는 파일 머리 도구와 맨 아래 줄 둘 다. ⋯ 에 빼기 · Finder · 여기서 봇 시작.
   */
  const refRoots = useMemo(() => {
    const root = store.root; const ups = bot.rel ? bot.rel.split('/').length : 0
    return (bot.refs ?? []).filter((a) => !!root && a.startsWith(root + '/')).map((a) => {
      const vrel = a.slice(root.length + 1)
      return { abs: a, vrel, rel: `${'../'.repeat(ups)}${vrel}`, name: vrel.slice(vrel.lastIndexOf('/') + 1) }
    })
  }, [bot.refs, bot.rel, store.root])
  refRootsRef.current = refRoots.map((r) => r.rel)
  type RefRoot = (typeof refRoots)[number]
  const [picking, setPicking] = useState(false)
  const [refMenu, setRefMenu] = useState<{ x: number; y: number; r: RefRoot } | null>(null)
  const addRef = async (vrel: string) => {
    await api(`/bots/${bot.id}/refs`, { body: { path: `${store.root}/${vrel}` } })   // 실패하면 고르기 창이 그 말을 띄운다
    await refreshStore(); setPicking(false); say('참조 폴더로 더했어요 — 새 대화부터 이 봇이 그 폴더를 읽어요')
  }
  const removeRef = async (r: RefRoot) => {
    try { await api(`/bots/${bot.id}/refs`, { body: { path: r.abs, remove: true } }); await refreshStore(); say(`${r.name} 을(를) 참조에서 뺐어요`) } catch (e) { say(errText('참조에서 못 뺐어요', e)) }
  }
  const dirOf = (n: Node) => (n.dir ? n.rel : n.rel.includes('/') ? n.rel.slice(0, n.rel.lastIndexOf('/')) : '')
  const newDoc = (n?: Node) => window.dispatchEvent(new CustomEvent('fb:newdoc', { detail: n ? dirOf(n) : '' }))   // UN · 이름을 먼저 묻지 않는다 — 만들어 열고 제목 칸에서 적는다
  const makeNew = async (n: Node, kind: 'folder') => {
    const name = await askName('새 폴더 이름', '새 폴더')
    if (!name) return
    try {
      const r = await api<{ rel: string }>(`/bots/${bot.id}/new`, { body: { dir: dirOf(n), name, kind } })
      say(`${r.rel} 만들었어요`)
    } catch (e) { say(errText('못 만들었어요', e)) }
  }
  const dup = async (n: Node) => {
    try { const r = await api<{ rel: string }>(`/bots/${bot.id}/copy`, { body: { rel: n.rel } }); say(`${r.rel} 로 복제했어요`) } catch (e) { say(errText('못 복제했어요', e)) }
  }
  const reveal = async (n: Node) => {
    // ⛔ 훅을 콜백 안에서 부르지 않는다 — 호스트 이름은 컴포넌트에서 미리 받아 둔다
    await openOnThisDevice(bot, n.rel, 'reveal', { main, hostName, phone: !!phone, say })   // 원격이면 이 기기의 Finder (E)
  }
  /**
   * 이미지 복사 — 🔴 **그림 그대로** 클립보드에. 경로를 복사해 봐야 붙여넣는 쪽은 글자를 받는다.
   * ⚠ 브라우저가 클립보드에 바로 받아 주는 것은 **PNG 뿐**이라, 다른 형식은 캔버스로 한 번 굽는다.
   */
  const copyImage = async (rel: string) => { const r = await copyImageWhy(`/api/bots/${bot.id}/raw?rel=${encodeURIComponent(rel)}&token=${encodeURIComponent(localStorage.getItem('folderbot:token') ?? '')}`, main ? `${bot.abs}/${rel}` : undefined); say(r.ok ? '이미지를 복사했어요' : r.why ?? '이 환경에서는 이미지 복사를 못 해요') }
  /** 지금 다루는 대상 — 우클릭한 줄이 **고른 것 안에 있으면** 고른 것 전부, 아니면 그 줄 하나 */
  const targets = (n: Node): string[] => (sel.has(n.rel) && sel.size > 1 ? [...sel] : [n.rel])
  const many = !!ctx && sel.has(ctx.n.rel) && sel.size > 1
  /**
   * 휴지통으로 — 🔴 **지우지 않고 옮긴다**(볼트 안 `.folderbot/trash/`). ⌘Z 로 되돌아온다.
   * ⚠ 여럿을 고르고 눌렀으면 **몇 개인지** 를 물어본다 — «하나인 줄 알았는데 열 개» 가 제일 아프다.
   */
  const toTrash = async (n: Node) => {
    const rels = targets(n)
    const what = rels.length > 1 ? `${rels.length}개` : n.name
    // 묻지 않는다 — 볼트 안 `.folderbot/trash` 로 옮길 뿐이라 되돌릴 수 있다(2026-11-13 «지우기 확인 규칙»). 토스트의 되돌리기와 ⌘Z 가 같은 스냅샷을 무른다(폰에는 ⌘Z 가 없다)
    try {
      const r = await api<{ to: string[]; failed: string[] }>(`/bots/${bot.id}/trash`, { body: { rels } })
      setSel(new Set())
      const back = async () => {
        try {
          const list = await api<{ t: number; op: string; from: string; to: string }[]>('/undo')
          const hits = list.filter((e) => r.to.includes(e.to))
          for (const e of hits) await api('/undo', { body: { t: e.t } })
          say(hits.length ? `되돌렸어요 — ${hits.length > 1 ? `${hits.length}개` : hits[0].from.split('/').pop()}` : '되돌릴 게 없어요')
          refreshOpen()
        } catch (e2) { say(errText('못 되돌렸어요', e2)) }
      }
      say(r.failed.length ? `${r.to.length}개 옮기고 ${r.failed.length}개는 못 옮겼어요` : `${what} 를 휴지통으로 옮겼어요`, r.to.length ? { label: '되돌리기', run: back } : undefined)
      refreshOpen()
    } catch (e) { say(errText('휴지통으로 못 옮겼어요', e)) }
  }
  /** 끌어다 놓아 옮기기 (A7) — 목적지는 **폴더 줄**이다. 같은 자리면 아무 일도 안 한다(호스트가 안다) */
  const moveTo = async (rels0: string[], dir: string) => {
    // 이미 그 폴더에 있는 것·자기 자신은 뺀다 — 제 줄이나 옆 파일 줄에 놓으면 아무 일도 없어야 한다
    const rels = rels0.filter((r) => r !== dir && (r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : '') !== dir)
    if (!rels.length) return
    try {
      const r = await api<{ moved: { from: string; to: string }[]; failed: string[] }>(`/bots/${bot.id}/move`, { body: { rels, dir } })
      setSel(new Set())
      if (r.failed.length) say(`${r.moved.length}개 옮기고 ${r.failed.length}개는 못 옮겼어요`)
      else if (r.moved.length) say(`${r.moved.length > 1 ? `${r.moved.length}개를 ` : ''}${dir || '맨 위'} 로 옮겼어요`)
      refreshOpen()
    } catch (e) { say(errText('못 옮겼어요', e)) }
  }
  /** 이 줄에 놓으면 어디로 가나 — 폴더면 그 폴더, 파일이면 그 파일이 든 폴더('' = 맨 위) */
  const dropDir = (n: Node) => (n.dir ? n.rel : n.rel.includes('/') ? n.rel.slice(0, n.rel.lastIndexOf('/')) : '')
  /** 펼쳐 둔 폴더를 다시 읽는다 — 옮기고 치운 뒤에 화면이 낡아 있으면 안 된다 */
  const refreshOpen = () => { for (const d of exp) void loadDir(d) }
  /**
   * ⌘Z — **파일 쪽 되돌리기**(옮기기·치우기). 호스트가 남긴 스냅샷 중 가장 최근 것을 무른다.
   * ⛔ 글 쓰는 중(입력칸·편집기)에는 가로채지 않는다 — 맥 기본과 CodeMirror 의 것이 이긴다.
   * ⚠ 문서 열에 커서가 있으면 그쪽 편집기의 ⌘Z 다. 판정 순서는 ⌘F 와 같다.
   */
  /**
   * ⌘C = 파일 복사(고른 것) · ⌥⌘C = 경로 복사 (M-3). 판정은 `core/copyIntent` —
   * 🔴 md 를 누르면 편집기가 초점을 **가져가므로**(Y · Dave: «md 한 개만 안 된다») 「트리 행을 누른 뒤 문서 창을 안 만졌다」(`armed`)면
   *    편집기에 초점이 있어도 파일 복사다. 문서 창을 클릭·타이핑하면 풀린다. 글을 고른 채면 언제나 브라우저·편집기에 양보.
   */
  const armed = useRef(false)
  useEffect(() => {
    // ⚠ ⌘C 자체는 «만진 것» 이 아니다 — 수식키 조합(⌘·⌃)과 수식키 단독은 무장을 안 푼다(안 그러면 이 감시자가 ⌘C 를 먼저 받아 늘 풀어 버린다)
    const disarm = (e: Event) => { const ke = e as KeyboardEvent; if (e.type === 'keydown' && (ke.metaKey || ke.ctrlKey || ['Meta', 'Control', 'Alt', 'Shift'].includes(ke.key))) return; const t = e.target as HTMLElement | null; if (t?.closest?.('.col.doc')) armed.current = false }
    window.addEventListener('pointerdown', disarm, true); window.addEventListener('keydown', disarm, true)
    return () => { window.removeEventListener('pointerdown', disarm, true); window.removeEventListener('keydown', disarm, true) }
  }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      // ⚠ 글쇠 자리(`code`)도 본다 — 맥에서 ⌥ 를 누르면 글자가 «ç» 로, 한글 자판이면 «ㅊ» 로 올 수 있다. 메뉴에서 «경로 복사» 를 뺀 뒤로 ⌥⌘C 가 하나뿐인 길이다(MT)
      if ((e.key.toLowerCase() !== 'c' && e.code !== 'KeyC') || !(e.metaKey || e.ctrlKey) || e.shiftKey) return
      const t = e.target as HTMLElement | null
      const rels = sel.size ? [...sel] : active ? [active] : []
      const editable = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      const verdict = copyIntent({ picked: rels.length, hasSelection: !!window.getSelection()?.toString(), inTree: !!t?.closest?.('.trow'), editable, inDoc: !!t?.closest?.('.col.doc'), armed: armed.current })
      if (verdict !== 'files') return
      e.preventDefault()
      if (e.altKey) { void copySay(rels.map((r) => `${bot.abs}/${r}`).join('\n'), say, '경로를 복사했어요'); return }
      void copyFiles(bot, rels, { main, hostName, phone: !!phone, say })
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [sel, active, bot, main, hostName, phone]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const k = async (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.defaultPrevented || !undoIsFiles()) return   // 할 일이 먼저 받았거나 플래너에서 파일을 안 만졌으면 넘긴다
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (t?.closest?.('.col.doc')) return
      e.preventDefault()
      try {
        const list = await api<{ t: number; op: string; from: string; to: string }[]>('/undo')
        if (!list.length) { say('되돌릴 게 없어요'); return }
        await api('/undo', { body: { t: list[0].t } })
        say(`되돌렸어요 — ${list[0].from.split('/').pop()}`)
        refreshOpen()
      } catch (e2) { say(errText('못 되돌렸어요', e2)) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [exp, bot.id])
  useEffect(() => { if (!ctx) return; const off = () => setCtx(null); window.addEventListener('click', off); window.addEventListener('keydown', off); return () => { window.removeEventListener('click', off); window.removeEventListener('keydown', off) } }, [ctx])
  const [rows, refRows] = useMemo(() => {
    const q = filter?.trim() ?? ''
    const walk = (out: { n: Node; depth: number; root?: RefRoot }[], rel: string, depth: number) => {
      let list = dirs[rel] ?? []
      if (sort === 'mtime') list = [...list].sort((a, b) => (a.dir === b.dir ? b.mtime - a.mtime : a.dir ? -1 : 1))
      for (const n of list) {
        const hit = !q || scoreName(q, n.name, n.rel) > 0
        if (n.dir) { if (q ? true : true) { const before = out.length; if (exp.has(n.rel) || q) { out.push({ n, depth }); walk(out, n.rel, depth + 1); if (q && out.length === before + 1 && !hit) out.pop() } else out.push({ n, depth }) } }
        else if (hit) out.push({ n, depth })
      }
    }
    const own: { n: Node; depth: number }[] = []
    walk(own, '', 0)
    // 참조 폴더 — 같은 정렬·거르기·접기를 따른다(B안의 대가로 적은 그대로). 뿌리 줄은 거르기와 무관하게 늘 보인다
    const refs: { n: Node; depth: number; root?: RefRoot }[] = []
    for (const r of refRoots) {
      refs.push({ n: { name: r.name, rel: r.rel, dir: true, mtime: 0 } as Node, depth: 0, root: r })
      if (exp.has(r.rel) || q) walk(refs, r.rel, 1)
    }
    return [own, refs] as const
  }, [dirs, exp, sort, filter, refRoots])
  const vaultRel = (rel: string) => (bot.rel ? `${bot.rel}/${rel}` : rel)
  const toggleDir = (rel: string) => setExp((e) => { const n = new Set(e); if (n.has(rel)) n.delete(rel); else n.add(rel); return n })
  const rename = async (n: Node) => { const name = await askName(`${n.dir ? '폴더' : '파일'} 이름 바꾸기`, n.name); if (!name || name === n.name) return; try { const r = await api<{ rel: string }>(`/bots/${bot.id}/rename`, { body: { rel: n.rel, name } }); say(`→ ${r.rel}`); const parent = n.rel.includes('/') ? n.rel.slice(0, n.rel.lastIndexOf('/')) : ''; void loadDir(parent) } catch (e) { say(errText('이름을 못 바꿨어요', e)) } }
  useEsc(() => setCtx(null), !!ctx && !!phone)   // 데스크톱은 Float 가 스스로 선다
  const ctxItems = (ctx: { n: Node }) => <>
      {/**
        * 🔴 MT · 메뉴 줄이기 (2026-12-10 Dave «쓸데없는 메뉴가 너무 많아» → 목업 `03_디자인/2026-12-10_메뉴-줄이기-목업` «이대로 좋다»).
        *    다른 길과 겹치는 것을 뺐다 — 열기(누르기 · 더블클릭), @ 언급(첨부와 같은 파일), 경로 복사 둘(⌥⌘C 는 남는다), 펼치기(누르기), 모두 접기(머리 단추), 새 폴더 만들기 → 시작.
        * ⚠ 여럿을 고른 채 우클릭했으면 **몇 개를 다루는지** 를 먼저 말하고, 고른 것 전부에 듣는 두 가지만 둔다 — 한 파일에만 듣는 항목이 섞이면 «세 개를 복제했다» 고 믿게 된다.
        * ⚠ «Finder에서 열기» 는 원격 맥에서도 보인다(2026-09-14 Dave: «폴더에서 우클릭 메뉴에 finder에서 보기가 없네»). 폰에만 없다 — 거기서는 «공유…» 가 그 일을 한다.
        */}
      {many ? <div className="h">{sel.size}개 고름</div> : null}
      {!many && ctx.n.dir ? <>{ctx.n.botId
        ? <button className="on" onClick={() => onStartAt(vaultRel(ctx.n.rel), ctx.n.botId)}><Icon n="sub" size={13} /><span>봇 열기</span></button>
        : <button className="on" onClick={() => onStartAt(vaultRel(ctx.n.rel))}><Icon n="sub" size={13} /><span>{bot.orchestrator ? '여기서 봇 시작' : '이 하위 폴더로 새 봇 시작'}</span></button>}<hr /></> : null}
      {many ? null : <button onClick={() => onAttach(ctx.n.rel, ctx.n.dir || undefined)}><Icon n="plus" size={13} /><span>{ctx.n.dir ? '폴더째 첨부' : '첨부로 보내기'}</span></button>}
      {many || (phone && !main && !localBridge()) ? null : <button onClick={() => void reveal(ctx.n)}><Icon n="folder" size={13} /><span>Finder에서 열기</span>{main || localBridge() ? null : <span className="k">내려받기</span>}</button>}
      {many ? null : <hr />}
      {/* M-3 · 파일 자체를 복사 — Finder ⌘V·카톡 첨부. 원격은 캐시로 받은 사본(진행·취소), 폰은 공유 시트 */}
      <button onClick={() => void copyFiles(bot, targets(ctx.n), { main, hostName, phone: !!phone, say })}><Icon n={phone ? 'up' : 'copy'} size={13} /><span>{phone ? '공유…' : `${ctx.n.dir && !many ? '폴더' : '파일'} 복사${many ? ` (${sel.size}개)` : ''}`}</span>{phone ? null : <span className="k">⌘C</span>}</button>
      {many ? null : <>
        {/* 이미지는 **그림 그대로** 클립보드에 — 붙여넣기로 슬랙·문서에 바로 들어간다 */}
        {!ctx.n.dir && IMG_RE.test(ctx.n.rel) ? <button onClick={() => void copyImage(ctx.n.rel)}><Icon n="copy" size={13} /><span>이미지 복사</span></button> : null}
        <button onClick={() => rename(ctx.n)}><Icon n="edit" size={13} /><span>이름 바꾸기</span></button>
        <button onClick={() => void dup(ctx.n)}><Icon n="file" size={13} /><span>복제</span></button>
        <hr />
        <button onClick={() => newDoc(ctx.n)}><Icon n="doc" size={13} /><span>새 문서</span></button>
        <button onClick={() => void makeNew(ctx.n, 'folder')}><Icon n="fplus" size={13} /><span>새 폴더</span></button>
      </>}
      <hr />
      {/* 🔴 **지우지 않고 옮긴다** — 볼트 안 `.folderbot/trash/` 로. ⌘Z 로 돌아온다. ⚠ 트리에는 ⌫ 단축키가 없다 — 종전 메뉴의 «⌫» 표시는 없는 기능을 적은 것이라 뺐다 */}
      <button className="warn" onClick={() => void toTrash(ctx.n)}><Icon n="trash" size={13} /><span>휴지통으로{many ? ` (${sel.size}개)` : ''}</span></button>
  </>
  return <>
    {/* 🔴 «파일» 제목 줄 = 맨 위(봇 폴더)로 옮길 자리 (10/18 Dave: 트리 밑의 «여기로 끌면 맨 위로» 띠는 트리를 펼치면 닿지 않았다) */}
    <button className={`sech ${dropOn === '' ? 'dover' : ''}`} onClick={tog}
      onDragOver={(e) => { if (!e.dataTransfer.types.includes('text/x-fb-rels')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropOn('') }}
      onDragLeave={(e) => { if (e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) return; setDropOn((x) => (x === '' ? null : x)) }}
      onDrop={(e) => { setDropOn(null); const raw = e.dataTransfer.getData('text/x-fb-rels'); if (!raw) return; e.preventDefault(); try { void moveTo(JSON.parse(raw) as string[], '') } catch { /* */ } }}><Icon n={open ? 'chevd' : 'chev'} size={9} /><span>파일</span>{dropOn === '' ? <span className="dhint">여기 놓으면 맨 위로</span> : null}
      <span className={`tools ${sort !== 'name' || filter !== null ? 'on' : ''}`} onClick={(e) => e.stopPropagation()}>
        {/* MA · 2026-12-10 — 제자리에 그리면 머리줄(`.sech` overflow:hidden)에 잘려 고를 수 없었다. 다른 메뉴처럼 맨 위에 띄운다 */}
        <span className={`ib srt ${sort !== 'name' ? 'on' : ''}`} title="정렬" onMouseDown={() => { sortDown.current = !!sortMenu }} onClick={(e) => setSortMenu(sortDown.current ? null : anchorOf(e.currentTarget, { right: true }))}><Icon n="sort" size={12} /></span>{sortMenu ? <Float at={sortMenu} onClose={() => setSortMenu(null)}><div style={{ display: 'contents' }} onClick={() => setSortMenu(null)}><div className="h">정렬</div><button className={sort === 'name' ? 'on' : ''} onClick={() => setSort('name')}><span style={{ flex: 1 }}>이름 (폴더 먼저)</span>{sort === 'name' ? <Icon n="check" size={11} /> : null}</button><button className={sort === 'mtime' ? 'on' : ''} onClick={() => setSort('mtime')}><span style={{ flex: 1 }}>고친 순 — 최근에 고친 것</span>{sort === 'mtime' ? <Icon n="check" size={11} /> : null}</button><hr /><button className={hidden ? 'on' : ''} onClick={() => setHidden(!hidden)}><span style={{ flex: 1 }}>숨김 파일 보기</span>{hidden ? <Icon n="check" size={11} /> : null}</button></div></Float> : null}
        <span className={`ib flt ${filter !== null ? 'on' : ''}`} title="이름으로 거르기 (⌘F)" onClick={() => setFilter(filter === null ? '' : null)}><Icon n="search" size={12} /></span>
        <span className="ib" data-newdoc role="button" title="새 문서" onClick={() => newDoc()}><Icon n="plus" size={12} /></span>
        <span className="ib clps" title="모두 접기" onClick={() => setExp(new Set(['']))}><Icon n="collapse" size={12} style={{ transform: 'rotate(90deg)' }} /></span>
      </span></button>
    {open ? <>
      {filter !== null ? <div className="tfilter"><Icon n="search" size={12} /><input autoFocus placeholder="이름으로 거르기…" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setFilter(null) }} /><span onClick={() => setFilter(null)} style={{ cursor: 'pointer' }}><Icon n="x" size={11} /></span></div> : null}
      <div className="secb" style={{ padding: '0 6px 8px' }} onDragOver={(e) => { if (e.dataTransfer.types.includes('text/x-fb-rels')) edgeScroll(e.currentTarget, e.clientY) }}>
        {rows.map(({ n, depth }, ri) => <button key={n.rel} data-rel={n.rel} onPointerDown={() => { if (box && box !== n.rel) setBox('') }} className={`trow ${n.dir ? 'dir' : ''} ${active === n.rel ? 'on' : ''} ${sel.has(n.rel) ? 'sel' : ''} ${dropOn === n.rel ? 'dover' : ''} ${flash.has(n.rel) ? 'flash' : ''} ${box === n.rel ? 'box' : ''}`} style={{ ['--pad' as string]: `${10 + depth * 14}px` }}
          /**
           * ⌘/⌃ 하나씩 더하기 · ⇧ 사이 채우기 · 맨 클릭은 **열기**(고른 것은 풀린다).
           * ⚠ 「고르기」와 「열기」를 같은 클릭에 태우면 파일을 고를 때마다 문서가 열려 탭이 쌓인다.
           */
          onClick={(e) => {
            armed.current = true   // 트리를 만졌다 — 문서 창이 초점을 가져가도 다음 ⌘C 는 파일 복사(copyIntent)
            if (e.metaKey || e.ctrlKey) { setSel((p2) => { const x = new Set(p2); if (x.has(n.rel)) x.delete(n.rel); else x.add(n.rel); return x }); lastSel.current = n.rel; return }
            if (e.shiftKey && lastSel.current) {
              const a = rows.findIndex((r) => r.n.rel === lastSel.current)
              if (a >= 0) { const [lo, hi] = a < ri ? [a, ri] : [ri, a]; setSel(new Set(rows.slice(lo, hi + 1).map((r) => r.n.rel))); return }
            }
            setSel(new Set()); lastSel.current = n.rel
            if (n.dir) toggleDir(n.rel); else onOpen(n.rel)
          }}
          onDoubleClick={() => { if (!n.dir) onOpen(n.rel, true) }}
          onContextMenu={(e) => { e.preventDefault(); if (!sel.has(n.rel)) setSel(new Set()); setCtx({ x: e.clientX, y: e.clientY, n }) }} title={n.rel}
          draggable
          onDragStart={(e) => {
            // 고른 것 안을 끌면 **고른 것 전부**가 따라온다 — 하나만 가면 «내가 고른 건 뭐였지» 가 된다
            const rels = targets(n)
            e.dataTransfer.setData('text/x-fb-rel', n.rel)
            e.dataTransfer.setData('text/x-fb-rels', JSON.stringify(rels))
            e.dataTransfer.setData('text/x-fb-dir', n.dir ? '1' : '0')
            e.dataTransfer.setData('text/plain', rels.map((r) => `${bot.abs}/${r}`).join('\n'))
          }}
          /* 파일 줄에 놓으면 **그 파일이 든 폴더**로 — Finder 와 같다. 밝아지는 것도 그 폴더 줄(맨 위면 «파일» 제목 줄)이다 */
          onDragOver={(e) => { if (!e.dataTransfer.types.includes('text/x-fb-rels')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropOn(dropDir(n)) }}
          onDragLeave={() => setDropOn((x) => (x === dropDir(n) ? null : x))}
          onDrop={(e) => {
            setDropOn(null)
            const raw = e.dataTransfer.getData('text/x-fb-rels')
            if (!raw) return
            e.preventDefault(); e.stopPropagation()
            try { void moveTo(JSON.parse(raw) as string[], dropDir(n)) } catch { /* */ }
          }}>
          <span className="cv">{n.dir ? <Icon n={exp.has(n.rel) ? 'chevd' : 'chev'} size={9} /> : null}</span><Icon n={n.dir ? 'folder' : 'doc'} size={12} color={n.dir && exp.has(n.rel) ? 'var(--wait)' : 'var(--t3)'} /><span className="n"><Mid s={n.name} /></span>{n.botId ? <span className="dot run" title="봇 있음" style={{ width: 5, height: 5 }} /> : null}<time>{flash.has(n.rel) ? '방금' : fmtTime(n.mtime)}</time>{n.dir ? <span className="tadd" role="button" title={`${n.name} 에 새 문서`} aria-label={`${n.name} 에 새 문서`} onClick={(e) => { e.stopPropagation(); newDoc(n) }}><Icon n="plus" size={12} /></span> : null}
          {/* PF · 폰은 길게 누르면 끌기라 우클릭 메뉴가 안 뜬다 — 줄 끝 ⋯ 가 그 길이다. ⚠ stopPropagation 이 줄의 «열기» 와 아래 window click(메뉴 닫기)을 함께 막는다 */}
          {phone ? <span className="frowmore" role="button" aria-label={`${n.name} 메뉴`} onClick={(e) => { e.stopPropagation(); setSel(new Set()); setCtx({ x: 0, y: 0, n }) }}><Icon n="more" size={16} /></span> : null}
        </button>)}
        {!rows.length ? <div className="kv" style={{ color: 'var(--t3)' }}>{dirs[''] ? '비어 있어요' : <><div className="skel" style={{ width: '70%' }} /></>}</div> : null}
        {bot.rel ? <>
          <div className="trefsep" />
          {refRows.map(({ n, depth, root }) => root
            ? <button key={n.rel} className={`trow dir tref ${exp.has(n.rel) ? 'open' : ''}`} style={{ ['--pad' as string]: '10px' }} onClick={() => toggleDir(n.rel)} title={`참조 폴더 · ${root.vrel}`}
                onContextMenu={(e) => { e.preventDefault(); setRefMenu({ x: e.clientX, y: e.clientY, r: root }) }}>
                <span className="cv"><Icon n={exp.has(n.rel) ? 'chevd' : 'chev'} size={9} /></span><Icon n="folder" size={12} color="var(--t2)" /><span className="n"><Mid s={n.name} /></span>
                <span className="trefro">읽기만</span>
                <span className="trefmore" title="참조 폴더 메뉴" onClick={(e) => { e.stopPropagation(); setRefMenu({ x: e.clientX, y: e.clientY, r: root }) }}><Icon n="more" size={12} /></span>
              </button>
            : <button key={n.rel} className={`trow trefin ${n.dir ? 'dir' : ''} ${active === n.rel ? 'on' : ''}`} style={{ ['--pad' as string]: `${10 + depth * 14}px` }} title={n.rel.replace(/^(\.\.\/)+/, '')}
                onClick={() => { if (n.dir) toggleDir(n.rel); else onOpen(n.rel) }}>
                <span className="cv">{n.dir ? <Icon n={exp.has(n.rel) ? 'chevd' : 'chev'} size={9} /> : null}</span><Icon n={n.dir ? 'folder' : 'doc'} size={12} color="var(--t3)" /><span className="n"><Mid s={n.name} /></span>
              </button>)}
          <button className="trow trefadd" style={{ ['--pad' as string]: '10px' }} onClick={() => setPicking(true)}><span className="cv" /><Icon n="fplus" size={12} color="var(--t3)" /><span className="n">참조 폴더 더하기</span></button>
        </> : null}
      </div>
    </> : null}
    {refMenu ? <Float at={{ x: refMenu.x, y: refMenu.y }} onClose={() => setRefMenu(null)} className="menu ctx">
      <div className="h">참조 · {refMenu.r.vrel}</div>
      <button onClick={() => { void openOnThisDevice(bot, refMenu.r.rel, 'reveal', { main, hostName, phone: !!phone, say }); setRefMenu(null) }}><span style={{ flex: 1 }}>Finder에서 열기</span></button>
      <button onClick={() => { onStartAt(refMenu.r.vrel); setRefMenu(null) }}><span style={{ flex: 1 }}>여기서 봇 시작</span></button>
      <hr />
      <button className="warn" onClick={() => { void removeRef(refMenu.r); setRefMenu(null) }}><span style={{ flex: 1 }}>참조에서 빼기</span></button>
    </Float> : null}
    {picking ? <FolderPicker onClose={() => setPicking(false)} onStarted={() => setPicking(false)}
      pick={{ title: '참조 폴더로 더할 폴더를 고르세요', sub: `이 봇이 읽기만 하는 폴더예요 — 작업 폴더는 그대로 · 최대 5개 · 지금 ${refRoots.length}개`, go: '참조 폴더로 더하기', onPick: addRef }} /> : null}
    {/* PF · 폰은 할 일 줄과 같은 바닥 시트, 데스크톱은 떠 있는 메뉴 — 항목은 `ctxItems` 하나다. ⚠ 시트는 body 로 띄운다(패널은 transform 을 쓰는 서랍 안이라 fixed 가 서랍 기준이 되고 하단 탭이 위에 남는다) */}
    {!ctx ? null : phone
      ? createPortal(<><div className="backdrop" onClick={() => setCtx(null)} /><div className="tsheet fmenu" role="dialog" aria-label={`${ctx.n.name} 메뉴`}><div className="grip" /><div className="ti">{ctx.n.name}</div>{ctxItems(ctx)}</div></>, document.body)
      : <Float at={{ x: ctx.x, y: ctx.y }} onClose={() => setCtx(null)} className="menu ctx">{ctxItems(ctx)}</Float>}
  </>
}

export function BotGlyph({ bot, size = 16, working = false }: { bot: Bot; size?: number; working?: boolean }) { return <FolderBot color={bot.color} size={size} mood={working ? 'work' : 'idle'} mono /> }
export const useTick = (ms = 1000) => { const [, set] = useState(0); const r = useRef(0); useEffect(() => { const t = window.setInterval(() => set(++r.current), ms); return () => window.clearInterval(t) }, [ms]) }
