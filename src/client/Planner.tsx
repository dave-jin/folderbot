import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useStore } from './store'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Sheet } from './Sheet'
import { PhoneHead, PhoneRow, TIDY, Tidy, TidyBox, TodayPhone } from './PhoneTodo'
import { Seg } from './Modal'
import { useEsc } from './esc'
import { NotePane, NoteState, type NoteCtl } from './Note'
import type { Say } from './Sheets'
import { Cs, DayPop, Due, FolderPop, Marks, Rep, Slots, Tags, calOn, dayWord, keyOf, makeActs, minText, useKept, useMinute, useSplit, useUndoKey, type Go } from './dayParts'
import { drag, dragProps, useDrop } from './TimeGrid'
import { HabitBoard, TodayHabits } from './Habits'
import { FocusGo, openFocusStart, useFocusIdle } from './Focus'
import { NowCard, Proposals, type TodayCtl } from './Today'
import { Moved } from './Replan'
import { SecAdd, SecHead, type SecAct } from './Sections'
import { TaskWindow, useKeptTask, usePasteTo } from './TaskDetail'
import { GiveBtn, SessLine, useSessOf } from './TaskSess'
import { OverPane, SessHead, SessPane, SessTask, SyncDot } from './Sessions'
import type { SessionInfo } from '../core/types'
import { Later, TimePane, ctxOf, secsOf, type Bulk, type Ctx, type TodoCtl } from './TaskKit'
import { botDueChip } from '../core/botName'
import { docName, plainTitle } from '../core/docTodo'
import { INBOX_ID, addDays, hasMin, hm, nextDay, readTask } from '../core/day'
import { dueText } from '../core/due'
import { ruleText } from '../core/repeat'
import { findFolders } from '../core/home'
import { baseSection, bySection, findTasks, idsOf, isLate, namedSections, planGroups, somedayGroups, todayParts, whenOf, type PlanGroup, type TaskRow, type TasksData } from '../core/tasks'

/**
 * 플래너 (PL · 2026-12-26 Dave «할일 섹션을 완전히 없애고 … 전체 할일을 한곳에서 정리하고 매니징 하는 1개의 화면 … 오늘 할일만 포커스»)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-26_플래너-시안` · 기획 `01_기획/2026-12-26_기획_플래너와-왼쪽-목록.md`
 *
 * 한 화면에 보기가 넷이다. 다른 화면으로 넘어가는 것이 아니라 칸 하나가 열리고 닫힌다.
 * - **오늘** — 오늘 | 시간표 | 오늘 노트. 오늘 할 일만 본다.
 * - **계획** — 할 일 · 언젠가(탭 둘, SD) | 오늘 | 시간표. 골라서 오늘이나 시간표로 옮긴다: 끌기 · 줄의 [오늘로] · ⌘ 눌러 여러 개 골라 한 번에.
 * - **세션** — 볼트 전체 세션 | 고른 대화 | 오케스트레이터 (PO).
 * - **습관** — 습관 표 | 고른 습관의 달성률과 설정 (HB · `Habits.tsx`). 폰은 «오늘» 의 «습관 ›» 으로 들어간다.
 * 오케스트레이터는 모든 보기에 있다: 오늘 = 오른쪽 칸(노트와 번갈아) · 계획 = 시간표 자리 · 세션 = 늘 오른쪽. 자리가 모자라면 오른쪽에서 덮으며 열린다.
 * 폰은 한 장씩이다. 끌기로 되는 것은 모두 단추로도 된다.
 * 한 번 누르면 고르기, 두 번 누르면(또는 Enter) 누른 줄 옆에 상세 편집이 뜬다.
 */
type View = 'today' | 'plan' | 'sess' | 'hab'
export interface PlannerP {
  c: TodoCtl; t: TodayCtl; n: NoteCtl; go: Go; say: Say; phone?: boolean
  view: View
  /** 계획에서 바로 펼칠 묶음 — 폴더 id 나 옛 목록 이름(inbox · soon · done). `someday` 는 «언젠가» 탭이다 */
  focus: string
  /** 폰 — 하루 시간표 한 장 */
  whole: boolean
  open: (list: string, time?: boolean) => void
  /** 오늘 노트 칸을 펴 두었는가(⌘⇧B) — 자리가 모자라면 펴 두었어도 줄 하나로 선다 */
  side: boolean; setSide: (on: boolean) => void
  onList?: () => void
  onFind: () => void
  /** `key` 는 열려 있던 할 일 — 폰에서 돌아오면 다시 연다 */
  openDoc: (botId: string, rel: string, key?: string) => void
  /** PT · 폰 — 문서나 대화에서 돌아왔다. 이 할 일을 다시 연다 */
  again?: { key: string; n: number } | null; onAgain?: () => void
  /** 왼쪽 목록의 폴더 차례 — 폴더 id 를 `|` 로 이은 글 */
  order: string
  /** PO · 세션 하나를 본다 */
  see: (x: Pick<SessionInfo, 'id' | 'botId'>) => void
  /** 세션 보기의 가운데에 세울 세션 · 사람이 고른 것인가(저절로 세운 것이면 좁은 창에서는 목록을 먼저 보인다) */
  ss?: string; picked: boolean
  /** 세션 보기 — 목록으로 */
  unpick: () => void
  onClean: () => void
  /** 볼트 전체에서 내 답을 기다리는 세션 수 */
  waitN: number
  /** 대화 칸 — `App` 이 그린다. 오케스트레이터 칸과 고른 세션의 칸 */
  orchCell: (head: ReactNode) => ReactNode
  sessCell: (sid: string, head: ReactNode, sub?: ReactNode) => ReactNode
  /** 오케스트레이터 얼굴 · 칸 머리의 ＋ 와 ⋯ */
  face: (size: number) => ReactNode; orchMenu: ReactNode
  /** 오케스트레이터 칸을 열라는 신호 — 바뀔 때마다 */
  orchReq: number; onOrchReq: () => void
}
/** 노트 칸이 설 수 있는 너비 */
const NOTE_AT = 900
/** «오늘» 에서 오케스트레이터 칸이 설 수 있는 너비 — 입력칸의 단추까지 들어가려면 노트보다 넓어야 한다 */
const ORCH_AT = 1008, ORCH_MIN = 304
/** 세션 보기에서 칸 셋이 설 수 있는 너비 */
const SESS_AT = 1080
/** `n` 은 연 차례 — 이름을 고쳐 열쇠가 바뀌어도 같은 창이다 */
interface Edit { key: string; n: number; by: HTMLElement | null }

/** PT · 폰 — 보던 자리. 문서나 대화에 다녀와도, 탭을 오가도 목록이 처음으로 돌아가지 않는다 */
const spots = new Map<string, number>()
/** PT · 폰 — 상세의 위아래 화살표가 오갈 차례. 문서나 대화에 다녀와도 이어진다 */
let around: string[] = []
function useSpot(ref: React.RefObject<HTMLDivElement | null>, key: string, on: boolean) {
  useLayoutEffect(() => { const el = ref.current; if (!el || !on) return; el.scrollTop = spots.get(key) ?? 0; const f = () => { spots.set(key, el.scrollTop) }; el.addEventListener('scroll', f, { passive: true }); return () => el.removeEventListener('scroll', f) }, [key, on])   // eslint-disable-line react-hooks/exhaustive-deps
}
export function Planner(p: PlannerP) {
  const { s } = useStore(); const { c, n, phone } = p, { d } = c, now = useMinute(), box = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useLayoutEffect(() => { const el = box.current; if (!el) return; const f = () => setW(el.clientWidth); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect() }, [])
  useUndoKey(c.undo, p.say, c.id)
  const off = s.online === 'off', held = p.t.held.length + n.waiting
  // 노트 칸이 없으면 노트가 화면을 다 쓴다 — ‹ 는 «오늘» 로. 너비를 재기 전(0)에는 세우지 않는다 — 잠깐 섰다 바뀌면 찾은 말의 칠이 그 편집기와 함께 사라진다
  if (w > 0 && !(p.side && w >= NOTE_AT) && n.screen && p.view === 'today') return <div className={`col planner today nts ${phone ? 'ph' : ''}`} ref={box} data-view="note" data-today={d?.day ?? ''}>
    <div className="hdr td-h"><button className={phone ? 'rb glassb' : 'ib'} onClick={() => n.setScreen(false)} title="오늘로" aria-label="오늘로"><Icon n="back" size={phone ? 20 : 14} /></button><span className="ttl">노트</span><NoteState n={n} /><span className="sp" />{phone ? <button className="rb glassb" onClick={p.onFind} title="글 찾기" aria-label="글 찾기"><Icon n="search" size={20} /></button> : null}</div>
    <div className="td-scr"><NotePane n={n} go={p.go} say={p.say} openDoc={p.openDoc} phone={phone} /></div>
  </div>
  return <div className={`col planner today ${phone ? 'ph' : ''}`} ref={box} data-view={p.view} data-today={d?.day ?? ''}>
    {d && p.t.d ? <Body p={p} d={d} now={now} w={w} note={off || held ? <div className="td-off" role="status"><b>{off ? '연결이 끊겼어요' : '보내는 중이에요'}</b> — {held ? `적어 둔 ${held}개는 이어지면 보내요` : `적은 것은 ${phone ? '폰' : '여기'}에 두었다가 이어지면 보내요`}</div> : null} />
      : <><Head p={p} /><div className="empty" style={{ flex: 1 }}><div>{(c.err || p.t.err) === 'old' ? '플래너는 메인의 앱이 새 판이어야 보여요. 메인에서 왼쪽 아래 버전을 눌러 주세요.' : c.err || p.t.err || '할 일을 읽는 중…'}</div></div></>}
  </div>
}
const PHONE = [['today', '오늘'], ['plan', '계획'], ['cal', '캘린더']] as const, VIEWS = [['today', '오늘'], ['plan', '계획'], ['sess', '세션'], ['hab', '습관']] as const
function Head({ p, end }: { p: PlannerP; end?: ReactNode }) {
  const { phone } = p
  if (phone && p.view === 'sess') return <div className="hdr td-h pl-h">{p.onList ? <button className="rb glassb" onClick={p.onList} title="목록" aria-label="목록"><Icon n="list" size={20} /></button> : null}<span className="ttl">세션</span><span className="sp" />{end}</div>
  if (phone && p.view === 'hab') return <div className="hdr td-h pl-h"><button className="rb glassb" onClick={() => p.open('today')} title="오늘로" aria-label="오늘로"><Icon n="back" size={20} /></button><span className="ttl">습관</span><span className="sp" />{end}</div>
  return <div className="hdr td-h pl-h">{p.onList ? <button className={phone ? 'rb glassb' : 'ib'} onClick={p.onList} title="목록" aria-label="목록"><Icon n="list" size={phone ? 20 : 14} /></button> : null}{phone ? <span className="sp" /> : null}{phone ? <Seg label="플래너 보기" cls="pl-v" value={p.whole && p.view === 'today' ? 'cal' : p.view === 'plan' ? 'plan' : 'today'} options={PHONE} onChange={(v) => p.open(v === 'plan' ? 'all' : 'today', v === 'cal')} /> : <Seg label="플래너 보기" cls="pl-v" value={p.view} options={[VIEWS[0], VIEWS[1], ['sess', p.waitN ? <>세션<span className="cn">{p.waitN}</span></> : '세션'], VIEWS[3]] as const} onChange={(v) => p.open(v === 'plan' ? 'all' : v)} />}<span className="sp" />{end}</div>
}

function Body({ p, d, now, w, note }: { p: PlannerP; d: TasksData; now: number; w: number; note: ReactNode }) {
  const { s } = useStore()
  const { c, phone, say } = p, plan = p.view === 'plan', at = useRef<string | undefined>(undefined), x0 = ctxOf(c, d, now, p.go, say, phone, (b, rel) => p.openDoc(b, rel, at.current))
  const one = !!phone || (w > 0 && w < 620), sess = p.view === 'sess', hab = p.view === 'hab', idle = useFocusIdle(), grid = !phone && !sess && !hab && (plan ? w >= 960 : true), stack = !plan && one
  const cals = d.cal.via === 'google' && (d.cal.cals ?? []).some((v) => v.on), month = !phone && c.span === 'month'
  // PO · 오케스트레이터의 자리 — 오늘은 오른쪽 칸에서 노트와 번갈아, 계획은 시간표 자리, 세션은 늘 오른쪽. 자리가 모자라면 덮으며 연다
  const [tab, setTab] = useKept<'orch' | 'note'>('fb:pl-side', 'orch'), [po, setPo] = useKept<'0' | '1'>('fb:pl-orch', '0'), [over, setOver] = useState(false)
  const room = !plan && !sess && !hab && !phone && p.side && w >= NOTE_AT, side = room && (tab === 'note' || w >= ORCH_AT)
  const planOrch = plan && grid && po === '1', sess3 = sess && w >= SESS_AT, shown = (side && tab === 'orch') || planOrch || sess3
  const openOrch = () => { if (sess3) return; if (plan && grid) setPo('1'); else if (!plan && !sess && !hab && w >= ORCH_AT) { p.n.setScreen(false); setTab('orch'); p.setSide(true) } else setOver(true) }
  const openNote = () => { setTab('note'); if (!phone && w >= NOTE_AT) p.setSide(true); else p.n.setScreen(true) }
  useEffect(() => { if (p.orchReq && w > 0 && !phone) { openOrch(); p.onOrchReq() } }, [p.orchReq, w > 0])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p.n.screen && room) setTab('note') }, [p.n.screen, room])   // 노트에서 찾은 말로 왔다
  useEffect(() => setOver(false), [p.view]); useEffect(() => { if (shown) setOver(false) }, [shown])
  const flip = useRef(() => {}); flip.current = () => { if (planOrch) setPo('0'); else if (over) setOver(false); else openOrch() }
  useEffect(() => { const f = () => flip.current(); window.addEventListener('fb:orch', f); return () => window.removeEventListener('fb:orch', f) }, [])
  const [find, setFind] = useState(false)
  const [edit, setEdit] = useState<Edit | null>(null), [tidy, setTidy] = useState<{ only?: 'late'; back?: boolean } | null>(null), [choose, setChoose] = useState(false), [picked, setPicked] = useState<string[]>([])
  at.current = edit?.key
  const ids = useMemo(() => idsOf(d.todos), [d])
  const chosen = useMemo(() => d.todos.filter((t) => picked.includes(ids.get(t)!)), [d, picked, ids])
  useEffect(() => { setChoose(false); setPicked([]); setEdit(null) }, [p.view, p.focus === 'someday'])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!p.again) return; if (p.again.key === TIDY) setTidy({ back: true }); else setEdit({ key: p.again.key, n: p.again.n, by: null }); p.onAgain?.() }, [p.again?.n])   // eslint-disable-line react-hooks/exhaustive-deps
  useEsc(() => { setPicked([]); setChoose(false) }, choose || picked.length > 1)
  // 여러 개를 옮기면(끌기 · 막대) 고른 표시도 푼다
  const x: Ctx = { ...x0, many: async (l, to) => { const r = await x0.many(l, to); if (r) setPicked([]); return r } }
  const bulk = async (to: Bulk) => { const l = chosen; if (l.length && await x.many(l, to)) { setPicked([]); setChoose(false) } }

  const openEdit = (key: string, el?: HTMLElement | null) => { const by = el ?? document.querySelector<HTMLElement>('.planner .blk.on, .planner .tg-ad button.on'); c.setSel(key); if (phone) around = rowKeys(d.todos, ids); setEdit({ key, n: Date.now(), by }) }
  const step = (key: string) => { c.setSel(key); setEdit({ key, n: Date.now(), by: null }) }, live = new Set(phone && edit ? d.todos.map(keyOf) : []), near = phone && edit ? around.filter((k) => k === edit.key || live.has(k)) : [], spot = edit ? near.indexOf(edit.key) : -1
  const et = useKeptTask(d.todos, edit?.key ?? '', () => setEdit(null), edit?.n)
  // 창을 열지 않아도 줄을 하나 고른 채 ⌘V 로 링크 · 첨부를 넣는다. 창이 떠 있으면 창이 받는다
  usePasteTo(phone ? null : x, () => (edit || choose || chosen.length > 1 ? undefined : chosen[0] ?? d.todos.find((t) => keyOf(t) === c.sel)))
  const det = et && edit ? <TaskWindow key={edit.n} from={plan ? '계획' : p.whole ? '캘린더' : '오늘'} x={x} t={et} by={edit.by} nav={spot < 0 || near.length < 2 ? undefined : { at: spot, n: near.length, go: (by) => step(near[spot + by]) }} onKey={(k) => { if (edit) around = around.map((v) => (v === edit.key ? k : v)); setEdit((e) => (e ? { ...e, key: k } : e)) }} close={() => setEdit(null)} /> : null

  const ends = phone ? hab ? <button className="rb glassb" onClick={() => window.dispatchEvent(new Event('fb:habit-new'))} title="습관 더하기" aria-label="습관 더하기"><Icon n="plus" size={20} /></button> : (plan ? <button className="btn ghost pl-ch" onClick={() => setChoose(true)}>고르기</button> : <button className={`rb glassb ${sess ? '' : 'orchb'}`} data-orch-btn={sess ? undefined : ''} onClick={sess ? () => setFind(!find) : () => p.go('orch')} title={sess ? '세션 찾기' : '오케스트레이터'} aria-label={sess ? '세션 찾기' : '오케스트레이터'}>{sess ? <Icon n="search" size={20} /> : p.face(26)}</button>)
    : <>{idle ? <button className="btn sm" data-focus-new onClick={() => openFocusStart()} title="포커스 모드 — 한 가지에 집중하기"><Icon n="play" size={12} />포커스</button> : null}{sess ? <button className="btn sm" data-clean onClick={p.onClean}>세션 정리</button> : null}{shown && !planOrch ? null : <button className={`btn sm orch-t ${planOrch || over ? 'on' : ''}`} data-orch-btn aria-pressed={planOrch || over} onClick={() => flip.current()} title="오케스트레이터 (⌘⇧B)">{p.face(16)}오케스트레이터</button>}{grid ? <Seg label="시간표 보기" cls="pl-s" value={planOrch ? '' as 'day' : c.span === 'cals' && !cals ? 'day' : c.span} options={[['day', '하루'], ['week', '한 주'], ['month', '한 달'], ...(cals ? [['cals', '캘린더별'] as const] : [])] as const} onChange={(v) => { if (planOrch) setPo('0'); c.setSpan(v) }} /> : null}</>
  const head = phone && choose ? <div className="hdr td-h pl-h ch"><button className="btn ghost" onClick={() => { setChoose(false); setPicked([]) }}>취소</button><b>{chosen.length ? `${chosen.length}개 고름` : '할 일 고르기'}</b><button className="btn ghost" onClick={() => setPicked([...document.querySelectorAll<HTMLElement>('.pl-all .pl-row[data-id]')].map((e) => e.dataset.id!))}>모두</button></div>
      : <Head p={p} end={ends} />
  const time = <TimePane x={x} plan one={false} onOpen={(k) => openEdit(k)} onMany={(l, day, at) => void x.many(l as TaskRow[], { k: 'at', day, at })} />
  const today = <TodayPane x={x} p={p} onTidy={() => setTidy({ only: 'late' })} plan={plan} now={now} openEdit={openEdit} stack={stack} onNote={side ? null : openNote} />
  const all = <AllPane x={x} p={p} ids={ids} choose={choose} picked={picked} setPicked={setPicked} chosen={chosen} openEdit={openEdit} bulk={bulk} onTidy={() => setTidy({})} />
  const cur = p.ss ? Object.values(s.sessionsByBot).flat().find((v) => v.id === p.ss) : undefined, ct = cur?.task ? d.todos.find((v) => v.id === cur.task) : undefined
  const orchCell = (seg?: ReactNode) => p.orchCell(<>{seg ?? <>{p.face(18)}<span className="ttl">오케스트레이터</span></>}<span className="sp" /><SyncDot />{p.orchMenu}{side || planOrch || over ? <button className="ib" onClick={() => (over ? setOver(false) : planOrch ? setPo('0') : p.setSide(false))} title={over ? '닫기' : '접기 (⌘⇧B)'} aria-label="오케스트레이터 접기"><Icon n={over ? 'x' : 'panelr'} size={over ? 12 : 14} /></button> : null}</>)
  const sideSeg = <Seg label="오른쪽 칸" cls="pl-sd" value={tab} options={[['orch', <>{p.face(14)}오케스트레이터</>], ['note', '노트']] as const} onChange={(v) => (v === 'orch' ? openOrch() : setTab(v))} />
  const right = side ? tab === 'orch' ? orchCell(sideSeg) : <NoteCol p={p} seg={sideSeg} /> : null
  const talk = (back: boolean) => cur ? p.sessCell(cur.id, <>{back ? <button className="ib" onClick={p.unpick} title="세션 목록으로" aria-label="세션 목록으로"><Icon n="back" size={14} /></button> : null}<SessHead x={cur} bot={s.bots.find((b) => b.id === cur.botId)} go={() => p.go(cur.botId, cur.id)} /></>, ct ? <SessTask x={cur} t={ct} done={() => void x.done(ct)} open={(el) => openEdit(keyOf(ct), el)} /> : undefined)
    : <div className="pl-pane pl-pick"><div className="empty"><div><b>세션을 고르세요</b><br />왼쪽에서 누르면 주고받은 말이 여기에 서요.</div></div></div>
  const s1 = useSplit('fb:pl-s1', 30, 22, 42), s2 = useSplit('fb:pl-s2', 70, 56, 80)
  const list = <SessPane sel={phone ? undefined : p.ss} see={p.see} phone={phone} find={find} todos={d.todos} />
  const three = (l: ReactNode, m: ReactNode, e: ReactNode, f1: { w: number; bar: object }, f2: { w: number; bar: object }) => <div className="pl-cols three" style={{ gridTemplateColumns: `minmax(0,${f1.w}%) 0 minmax(0,${f2.w - f1.w}%) 0 minmax(${ORCH_MIN}px,1fr)` }}>{l}<i className="td-div" {...f1.bar} />{m}<i className="td-div" {...f2.bar} />{e}</div>
  const sessBody = () => phone ? <>{list}<div className="pl-cl"><button className="btn ghost" data-clean onClick={p.onClean}>세션 정리</button></div></> : one ? (p.picked ? talk(true) : list) : sess3 ? three(list, talk(false), orchCell(), s1, s2) : <div className="pl-cols" style={{ gridTemplateColumns: 'minmax(0,38%) 0 minmax(0,1fr)' }}>{list}<i className="td-div" />{talk(false)}</div>
  const a = useSplit('fb:pl-today', 38, 26, 60), b = useSplit('fb:pl-all', 36, 24, 50), m = useSplit('fb:pl-mid', 63, 44, 82), na = useSplit('fb:pl-n1', 34, 24, 46), nb = useSplit('fb:pl-n2', 73, 58, 84), mid = Math.max(m.w, b.w + 18)
  const body = hab ? <HabitBoard w={w} phone={phone} go={p.go} say={say} openFile={() => p.openDoc('orch', '.folderbot/habits.md')} /> : sess ? sessBody() : phone ? (p.whole && !plan ? <TimePane x={x} one={false} onOpen={(k) => openEdit(k)} /> : plan ? all : today)
    : plan ? grid ? planOrch ? three(all, today, orchCell(), b, { w: mid, bar: m.bar }) : month ? <div className="pl-cols" style={{ gridTemplateColumns: `minmax(0,${b.w}%) 0 minmax(0,1fr)` }}>{all}<i className="td-div" {...b.bar} />{time}</div> : <div className="pl-cols three" style={{ gridTemplateColumns: `minmax(0,${b.w}%) 0 minmax(0,${mid - b.w}%) 0 minmax(0,1fr)` }}>{all}<i className="td-div" {...b.bar} />{today}<i className="td-div" {...m.bar} />{time}</div>
      : one ? all : <div className="pl-cols" style={{ gridTemplateColumns: 'minmax(0,58%) 0 minmax(0,1fr)' }}>{all}<i className="td-div" />{today}</div>
      : month && grid && !one ? side ? <div className="pl-cols" style={{ gridTemplateColumns: `minmax(0,${nb.w}%) 0 minmax(${tab === 'orch' ? ORCH_MIN : 0}px,1fr)` }}>{time}<i className="td-div" {...nb.bar} />{right}</div> : <div className="pl-cols" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>{time}</div>
      : one ? <div className="pl-stack">{today}{time}</div> : side ? <div className="pl-cols three" style={{ gridTemplateColumns: `minmax(0,${na.w}%) 0 minmax(0,${nb.w - na.w}%) 0 minmax(${tab === 'orch' ? ORCH_MIN : 0}px,1fr)` }}>{today}<i className="td-div" {...na.bar} />{time}<i className="td-div" {...nb.bar} />{right}</div> : <div className="pl-cols" style={{ gridTemplateColumns: `minmax(0,${a.w}%) 0 minmax(0,1fr)` }}>{today}<i className="td-div" {...a.bar} />{time}</div>
  return <>{head}{note}{body}
    {over && !shown ? <OverPane close={() => setOver(false)}>{orchCell()}</OverPane> : null}
    {det}{tidy && phone ? <Tidy x={x} only={tidy.only} back={tidy.back} close={() => setTidy(null)} onToday={() => { setTidy(null); p.open('today') }} /> : null}
  </>
}

/** 지금 화면에 선 줄의 차례 — 본 순서대로 넘긴다. 같은 일이 두 자리에 서면 처음 것만 */
function rowKeys(todos: TaskRow[], ids: Map<TaskRow, string>): string[] {
  const by = new Map<string, string>(); for (const t of todos) { by.set(ids.get(t)!, keyOf(t)); by.set(keyOf(t), keyOf(t)) }
  return [...new Set([...document.querySelectorAll<HTMLElement>('.planner [data-id]')].map((e) => by.get(e.dataset.id!)).filter((k): k is string => !!k))]
}

// ───────── 줄 ─────────
export interface RowP {
  x: Ctx; t: TaskRow; id: string; on: boolean
  /** 폴더 이름을 보일까 — 폴더로 묶인 자리에서는 뺀다 */
  folder: boolean
  /** 줄에 뜨는 단추 — 오늘로 · 시간 잡기 */
  quick?: 'today' | 'slot'
  /** SD · 언젠가로 미루기 · 할 일로 꺼내기 — 계획의 왼쪽 칸에서만 */
  shelf?: boolean
  choose?: boolean; chosen?: boolean
  onPick: (e: React.MouseEvent) => void
  onEdit: (el: HTMLElement) => void
  many?: () => TaskRow[] | null
  /** PT · 맥 «계획» 의 목록 칸 — 이름이 두 줄까지 폭을 다 쓰고, 날짜와 시간은 아래 작은 줄로 */
  l2?: boolean
}
/** 폰과 맥은 줄의 모양도 손짓도 다르다. 폰의 줄은 `PhoneTodo.tsx` */
function Row(p: RowP) { return p.x.phone ? <PhoneRow {...p} /> : <DeskRow {...p} /> }
function DeskRow({ x, t, id, on, folder, quick, shelf, choose, chosen, onPick, onEdit, many, l2 }: RowP) {
  const { d } = x, el = useRef<HTMLDivElement>(null), [pop, setPop] = useState<Anchor | null>(null), ss = useSessOf(t), line = !t.done && !choose ? ss[0] : undefined
  const w = t.done ? t.doneAt : whenOf(t), late = isLate(t, d.day), timed = t.sched === d.day && t.at !== undefined, onlyDue = !t.done && !t.sched && !!t.due
  const right = timed && !t.done ? hm(t.at!) : w && !onlyDue && !(t.sched === d.day && !t.done) ? `${dayWord(w, d.day)}${!t.done && !late && t.at !== undefined && t.sched ? ` ${hm(t.at)}` : ''}` : ''
  const f = folder ? <span className="f el">{t.botId === INBOX_ID ? '인박스' : t.folder}{t.rel ? ` · ${docName(t.rel)}` : ''}</span> : t.rel ? <span className="f el">{docName(t.rel)}</span> : null
  const cs = t.cal && t.cal !== 'ok' && !t.done ? <Cs cal={t.cal} /> : null, mi = hasMin(t.desc) && !t.done ? <span className="mi">{minText(t.min)}</span> : null, due = t.due && !t.done ? <Due due={t.due} /> : null, dy = right ? <span className={`dy ${late ? 'late' : ''}`}>{right}</span> : null, rep = t.rep && !t.done ? <Rep rule={t.rep} size={12} /> : null
  const marks = t.flag || t.has?.text || t.has?.links || t.has?.files ? <Marks t={t} size={12} /> : null, tags = t.tags?.length ? <Tags t={t} /> : null, sub = [dy, f, mi, due, rep, cs, marks, tags].some(Boolean)
  return <div ref={el} className={`pl-row ${on ? 'on' : ''} ${t.done ? 'fin' : ''} ${line ? 'two' : ''} ${l2 ? 'l2' : ''}`} data-id={id} data-bot={t.botId} aria-selected={on} {...dragProps(t, t.done, many)}>
    {choose ? <span className={`rnd ${chosen ? 'on' : ''}`} aria-hidden>{chosen ? <Icon n="check" size={12} /> : null}</span>
      : <label className="hit"><input type="checkbox" className="chk" checked={t.done} onChange={() => void x.done(t)} aria-label={`«${t.title}» 끝냄`} /></label>}
    <button className="b" title={t.memo ? `${plainTitle(t.title)}\n${t.memo.slice(0, 200)}` : plainTitle(t.title)} aria-pressed={choose ? !!chosen : undefined}
      onClick={(e) => { if (choose) onPick(e); else if (e.detail === 0) onEdit(el.current!); else onPick(e) }}
      onDoubleClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) onEdit(el.current!) }}>
      {l2 ? <><span className="n">{plainTitle(t.title)}</span>{sub ? <span className="m">{dy}{f}{mi}{due}{rep}{cs}{marks}{tags}</span> : null}</> : <><span className="n el">{plainTitle(t.title)}</span>{marks}{f}</>}
    </button>
    {l2 ? null : <>{cs}{tags}{rep}{mi}{due}{dy}</>}
    {t.done || choose ? null : <span className="pl-q">{shelf && t.someday ? <button className="btn sm" onClick={() => void x.toDay(t, null)}>할 일로</button> : null}{quick === 'today' ? <button className="btn sm" onClick={() => void x.toDay(t, d.day)}>오늘로</button> : quick ? <button className="btn sm" title={timed ? '시간 바꾸기' : '시간 잡기'} aria-label={timed ? '시간 바꾸기' : '시간 잡기'} onClick={(e) => setPop(anchorOf(e.currentTarget, { right: true }))}><Icon n="clock" size={12} /></button> : null}{shelf && !t.someday ? <button className="btn sm pl-sm" onClick={() => void x.someday(t)}>언젠가</button> : null}{t.someday ? null : <GiveBtn t={t} slim={shelf} onDone={() => void x.done(t)} />}<FocusGo start={() => x.acts(d.day).start(t)} /></span>}
    {line ? <SessLine x={line} n={ss.length} /> : null}
    {pop ? <Float at={pop} onClose={() => setPop(null)} className="menu td-pop" width={268}><Slots a={x.acts(d.day)} t={t} after={() => setPop(null)} /></Float> : null}
  </div>
}

// ───────── 할 일 · 언젠가 ─────────
const FOLD = 'fb:plan-fold'
const readFold = (): Record<string, boolean> => { try { const r = JSON.parse(localStorage.getItem(FOLD) ?? '{}'); return r && typeof r === 'object' && !Array.isArray(r) ? r : {} } catch { return {} } }
/** 처음에는 완료한 일만 접혀 있다 — 그 뒤로는 이 기기에서 접고 편 대로. PT · 폰의 계획은 폴더도 접고 시작한다(다 펴면 스무 화면이다. 접힌 머리에 개수와 가까운 날이 보인다) */
const opened = (f: Record<string, boolean>, g: PlanGroup, phone?: boolean) => f[g.key] ?? (g.kind !== 'done' && !(phone && g.kind === 'folder' && g.key.startsWith('f:')))
/** PT · 폰의 묶음 차례 — 정리할 것이 앞, 폴더가 뒤 */
const AHEAD: PlanGroup['kind'][] = ['late', 'inbox', 'today', 'dated']
/** 폰에서 인박스는 이만큼만 먼저 보인다 — 나머지는 «하나씩 정리» 가 맡는다 */
const PEEK = 3
const focusKey = (f: string): string => (f === 'soon' ? 'dated' : ['inbox', 'late', 'dated', 'done'].includes(f) ? f : ['', 'all', 'any', 'lists', 'today', 'sess', 'someday'].includes(f) ? '' : `f:${f}`)
interface AllP { x: Ctx; p: PlannerP; ids: Map<TaskRow, string>; choose: boolean; picked: string[]; setPicked: (l: string[]) => void; chosen: TaskRow[]; openEdit: (key: string, el?: HTMLElement | null) => void; bulk: (to: Bulk) => Promise<void>; onTidy: () => void }
function AllPane({ x, p, ids, choose, picked, setPicked, chosen, openEdit, bulk, onTidy }: AllP) {
  const { s } = useStore(); const { c, d, phone } = x, [q, setQ] = useState(''), find = q.trim(), [fold, setFoldS] = useState(readFold), [re, setRe] = useState<string[] | null>(null), [adding, setAdding] = useState(''), sc = useRef<HTMLDivElement>(null), from = useRef('')
  const setFold = (v: Record<string, boolean>) => { setFoldS(v); try { localStorage.setItem(FOLD, JSON.stringify(v)) } catch { /* 꽉 찬 저장소 */ } }
  // SD · 탭 둘 — 주소가 정한다(`#todo=someday`). 찾을 때는 어느 탭에서든 모든 할 일에서 찾는다
  const some = p.focus === 'someday', shelf = some && !find
  const groups0 = useMemo(() => { const o = p.order.split('|'); return find ? planGroups(findTasks(d.todos, find), d.day, o, true) : some ? somedayGroups(d.todos, d.day, o) : planGroups(d.todos, d.day, o) }, [d, find, p.order, some])
  const groups = phone && !shelf ? [...AHEAD.flatMap((k) => groups0.filter((g) => g.kind === k)), ...groups0.filter((g) => !AHEAD.includes(g.kind))] : groups0, [whole, setWhole] = useState(false)
  const [total, laid] = useMemo(() => { const l = d.todos.filter((t) => !t.done), n = l.filter((t) => t.someday).length; return [l.length - n, n] }, [d])
  const folders = groups.filter((g) => g.kind === 'folder'), shut = folders.length > 0 && folders.every((g) => !opened(fold, g, phone))
  // 폴더 화면의 «전체» 나 옛 주소로 들어오면 그 묶음을 펴고 거기로
  const key = focusKey(p.focus); useSpot(sc, some ? 'someday' : 'plan', !!phone)
  useEffect(() => { if (!key) return; setFoldS((f) => ({ ...f, [key]: true })); const t = window.setTimeout(() => sc.current?.querySelector(`[data-g="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'start' }), 60); return () => window.clearTimeout(t) }, [key])
  const pick = (t: TaskRow, id: string, e: React.MouseEvent) => {
    if (choose) { setPicked(picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id]); return }
    c.setSel(keyOf(t))
    if (e.shiftKey && from.current) { const l = [...(sc.current?.querySelectorAll<HTMLElement>('.pl-row[data-id]') ?? [])].map((v) => v.dataset.id!), a = l.indexOf(from.current), b = l.indexOf(id); if (a >= 0 && b >= 0) { setPicked(l.slice(Math.min(a, b), Math.max(a, b) + 1)); return } }
    from.current = id
    setPicked(e.metaKey || e.ctrlKey ? (picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id]) : [id])
  }
  // 오늘이나 시간표의 것을 여기 놓으면 날짜를 뺀다. 언젠가 탭에 놓으면 언젠가로 — 탭 이름에 놓아도 같다
  const out = (t: unknown) => { const l = drag.many as TaskRow[] | null; if (l && l.length > 1) void x.many(l, { k: 'day', day: null }); else void x.toDay(t as TaskRow, null) }, lay = (t: unknown) => { const l = drag.many as TaskRow[] | null; if (l && l.length > 1) void x.many(l, { k: 'someday' }); else void x.someday(t as TaskRow) }
  const dr = useDrop(shelf ? lay : out, (t) => (shelf ? !(t as TaskRow).someday : !!t.sched || !!(t as TaskRow).someday)), d1 = useDrop(out, (t) => !!t.sched || !!(t as TaskRow).someday), d2 = useDrop(lay, (t) => !(t as TaskRow).someday)
  const rows = (l: TaskRow[], kind: PlanGroup['kind']) => l.map((t) => { const id = ids.get(t)!, on = picked.includes(id); return <Row key={id} x={x} t={t} id={id} on={choose ? false : on} choose={choose && !t.done} chosen={on} folder={kind !== 'folder' && kind !== 'inbox'} quick={t.sched === d.day ? undefined : 'today'} shelf l2 onPick={(e) => pick(t, id, e)} onEdit={(el) => { setPicked([id]); openEdit(keyOf(t), el) }} many={() => (on && chosen.length > 1 ? chosen : null)} /> })
  let labeled = false
  return <div className={`pl-pane pl-all ${dr.over ? 'drop' : ''}`} {...dr.props}>
    {choose ? null : <div className="pl-t pl-two" role="tablist" aria-label="할 일과 언젠가">{([['all', '할 일', total, !some, d1], ['someday', '언젠가', laid, some, d2]] as const).map(([k, name, n, on, v]) => <button key={k} role="tab" aria-selected={on} data-tab={k} className={v.over ? 'over' : ''} onClick={() => { if (!on) p.open(k) }} {...v.props}><h2>{name}</h2><span className="dd">{n}</span></button>)}</div>}
    {choose ? null : <div className="tk-find"><Icon n="search" size={phone ? 16 : 13} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="할 일이나 폴더 이름으로 찾기" aria-label="할 일이나 폴더 이름으로 찾기" onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ('') } }} />{q ? <button className="ib" onClick={() => setQ('')} aria-label="찾는 말 지우기"><Icon n="x" size={12} /></button> : null}</div>}
    <div className="pl-sc" ref={sc}>
      {phone && !shelf && !find && !choose ? <TidyBox x={x} onTidy={onTidy} /> : null}
      {groups.map((g) => {
        const on = !!find || opened(fold, g, phone), cut = !!phone && g.key === 'inbox' && !find && !choose && !whole && key !== 'inbox' && g.rows.length > PEEK + 1, sec = (g.kind === 'folder' || g.kind === 'inbox') && !find && !choose && !shelf ? () => { if (!on) setFold({ ...fold, [g.key]: true }); if (g.key === 'inbox') setWhole(true); setAdding(g.key) } : undefined, label = g.kind === 'folder' && !labeled && !shelf; if (label) labeled = true
        return <section key={g.key} data-g={g.key}>
          {label ? <div className="pl-lb"><span>날짜를 안 정한 일</span><span className="sp" />{find || folders.length < 2 ? null : <button className="btn ghost sm" onClick={() => setFold({ ...fold, ...Object.fromEntries(folders.map((f) => [f.key, shut])) })}>{shut ? '모두 펴기' : '모두 접기'}</button>}</div> : null}
          {phone ? <PhoneHead g={g} on={on} fixed={!!find} x={x} toggle={() => setFold({ ...fold, [g.key]: !on })} go={() => p.go(g.botId!)} onSec={sec} />
            : <GroupHead g={g} on={on} fixed={!!find} shelf={shelf} toggle={() => setFold({ ...fold, [g.key]: !on })} x={x} bot={g.botId ? s.bots.find((b) => b.id === g.botId) : undefined} go={() => p.go(g.botId!)} onSec={sec} onLate={g.kind === 'late' && !choose ? () => setRe(g.rows.map(keyOf)) : undefined} />}
          {!on ? null : cut ? <>{rows(g.rows.slice(0, PEEK), g.kind)}<button className="pt-more" onClick={() => setWhole(true)}>{g.rows.length - PEEK}건 더 보기</button></> : (g.kind === 'folder' || g.kind === 'inbox') && !find && !shelf ? <Secs x={x} g={g} rows={rows} adding={adding === g.key} done={() => setAdding('')} /> : rows(g.rows, g.kind)}
        </section>
      })}
      {groups.length ? null : <div className="td-none tk-none">{find ? `«${find}» 이 든 할 일이나 폴더가 없어요.` : some ? '미뤄 둔 일이 없어요. 지금 안 할 일은 언젠가로 옮겨 두세요.' : '모든 할 일을 정리했어요.'}</div>}
    </div>
    {choose || chosen.length > 1 ? <BulkBar n={chosen.length} d={d} back={chosen.length ? chosen.every((t) => t.someday) : shelf} bulk={bulk} clear={choose ? undefined : () => setPicked([])} /> : phone ? <Add x={x} phone def={{ day: null, some }} /> : null}
    {re ? <Later x={x} keys={re} close={() => setRe(null)} /> : null}
  </div>
}
/** TD · 폴더 묶음 안의 섹션들 — 머리에 놓으면 그 섹션으로 간다. 다른 폴더의 일이면 폴더까지 함께 옮긴다 */
function Secs({ x, g, rows, adding, done }: { x: Ctx; g: PlanGroup; rows: (l: TaskRow[], kind: PlanGroup['kind']) => ReactNode; adding: boolean; done: () => void }) {
  const bot = g.botId ?? INBOX_ID, secs = secsOf(x.d, bot), named = namedSections(secs), act: SecAct = (b, m) => x.section(bot, b, m), [first, ...l] = bySection(g.rows, secs)
  return <><SecDrop x={x} bot={bot} name="" to={baseSection(secs)}>{rows(first.rows, g.kind)}</SecDrop>
    {l.map((v) => <SecDrop key={v.name} x={x} bot={bot} name={v.name} to={v.name}><SecHead name={v.name} n={v.rows.length} secs={named} phone={x.phone} act={act} />{rows(v.rows, g.kind)}</SecDrop>)}
    {adding ? <SecAdd now have={secs ?? []} act={act} done={done} /> : null}</>
}
function SecDrop({ x, bot, name, to, children }: { x: Ctx; bot: string; name: string; to: string; children: ReactNode }) {
  const dr = useDrop((t) => { const v = t as TaskRow; void (v.botId === bot ? x.toSection(v, to) : x.assign(v, bot, to)) }, (t) => !t.rel && !t.done && !(drag.many && drag.many.length > 1) && !t.sched && !(t as TaskRow).someday && (t.botId !== bot || ((t as TaskRow).section ?? '') !== to))
  return <div className={`pl-sg ${dr.over ? 'over' : ''}`} data-sg={name} {...dr.props}>{children}</div>
}
function GroupHead({ g, on, fixed, shelf, toggle, x, bot, go, onLate, onSec }: { g: PlanGroup; on: boolean; fixed: boolean; /** 언젠가 탭 — 미룬 것끼리만 폴더를 옮긴다. 밖에서 온 것은 칸이 받아 언젠가로 */ shelf: boolean; toggle: () => void; x: Ctx; bot?: Parameters<typeof botDueChip>[0] & { color: string; orchestrator?: boolean }; go: () => void; onLate?: () => void; onSec?: () => void }) {
  const dr = useDrop((t) => { const l = (drag.many ?? [t]) as TaskRow[]; if (g.kind === 'someday') void (l.length > 1 ? x.many(l, { k: 'someday' }) : x.someday(l[0])); else void (l.length > 1 ? x.many(l.filter((v) => v.botId !== g.botId), { k: 'folder', id: g.botId!, name: g.title }) : x.assign(l[0], g.botId!)) }, (t) => (g.kind === 'folder' ? t.botId !== g.botId && !t.rel && (!shelf || !!(t as TaskRow).someday) : g.kind === 'someday' ? !(t as TaskRow).someday : false))
  const due = bot ? botDueChip(bot) : null
  return <div className={`pl-gh ${dr.over ? 'over' : ''}`} {...dr.props}>
    <button className="t" onClick={toggle} disabled={fixed} aria-expanded={on}><Icon n={on ? 'chevd' : 'chev'} size={10} />{g.kind === 'folder' ? <FolderBot color={bot?.color ?? '#8a8a8a'} size={16} mood="idle" mono /> : g.kind === 'inbox' ? <Icon n="inbox" size={14} /> : null}<b className="el">{g.title}</b><span>{g.rows.length}</span></button>
    {onLate ? <button className="btn ghost sm" onClick={onLate}>다시 정하기</button> : null}
    {onSec ? <button className="ib pl-op" onClick={onSec} title="섹션 추가" aria-label={`«${g.title}» 에 섹션 추가`}><Icon n="plus" size={13} /></button> : null}
    {g.kind === 'folder' ? <button className="btn ghost sm pl-op" onClick={go}>폴더 열기</button> : null}
    {due ? <span className={`due ${due.tone}`} title={due.line ? '할 일 마감' : '폴더 마감'}>{due.text}</span> : null}
  </div>
}
function BulkBar({ n, d, back, bulk, clear }: { n: number; d: TasksData; /** 고른 것이 모두 언젠가 — 할 일로 꺼낸다 */ back: boolean; bulk: (to: Bulk) => Promise<void>; clear?: () => void }) {
  const [day, setDay] = useState<Anchor | null>(null), [fold, setFold] = useState<Anchor | null>(null), [busy, setBusy] = useState(false)
  const run = (to: Bulk) => { setDay(null); setFold(null); setBusy(true); void bulk(to).finally(() => setBusy(false)) }, no = !n || busy
  return <div className="pl-bar" role="toolbar" aria-label="고른 할 일"><span className="c">{n}개 고름</span>
    <button className="btn primary" disabled={no} onClick={() => run({ k: 'day', day: d.day })}>오늘로</button><button className="btn" disabled={no} onClick={(e) => setDay(anchorOf(e.currentTarget))}>날짜</button><button className="btn" disabled={no} onClick={(e) => setFold(anchorOf(e.currentTarget))}>폴더</button><button className="btn" disabled={no} onClick={() => run(back ? { k: 'day', day: null } : { k: 'someday' })}>{back ? '할 일로' : '언젠가'}</button>
    {clear ? <button className="ib" onClick={clear} title="고르기 풀기 (Esc)" aria-label="고르기 풀기"><Icon n="x" size={12} /></button> : null}
    {day ? <DayPop at={day} day={d.day} onClose={() => setDay(null)} onPick={(k) => run({ k: 'day', day: k })} /> : null}
    {fold ? <FolderPop at={fold} inbox onClose={() => setFold(null)} onPick={(id, name) => run({ k: 'folder', id, name })} /> : null}</div>
}

// ───────── 오늘 ─────────
function TodayPane({ x, p, plan, now, openEdit, stack, onNote, onTidy }: { /** PT · 폰 — 밀린 일을 하나씩 */ onTidy: () => void; x: Ctx; p: PlannerP; plan: boolean; now: number; openEdit: (key: string, el?: HTMLElement | null) => void; stack: boolean; onNote: (() => void) | null }) {
  const { c, d, phone, say } = x, { n } = p, t = p.t.d!, a = makeActs(c, t, now, p.go, say), parts = useMemo(() => todayParts(d.todos, d.day), [d]), ids = useMemo(() => idsOf(d.todos), [d])
  const [late, setLate] = useKept<'0' | '1'>('fb:plan-late', '0'), [re, setRe] = useState<string[] | null>(null)
  const dr = useDrop((v) => { const l = drag.many as TaskRow[] | null; if (l && l.length > 1) void x.many(l, { k: 'day', day: d.day }); else if (v.sched === d.day && v.at !== undefined) x.acts(d.day).unplace(v); else void x.toDay(v as TaskRow, d.day) }, (v) => !(v.sched === d.day && v.at === undefined))
  const sc = useRef<HTMLDivElement>(null); useSpot(sc, 'today', !!phone && !plan)
  const row = (v: TaskRow, quick: 'today' | 'slot') => { const id = ids.get(v)!; return <Row key={id} x={x} t={v} id={id} on={c.sel === keyOf(v)} folder={!plan} quick={quick} onPick={() => c.setSel(keyOf(v))} onEdit={(el) => openEdit(keyOf(v), el)} /> }
  if (phone) return <div className="pl-pane pl-today"><div className="pl-sc" ref={sc}>
    <TodayPhone a={a} x={x} say={say} go={p.go} row={(v) => row(v, 'slot')} peek={n.peek} moved={<Moved v={t.replan} c={c} todos={d.todos} phone />} onEdit={openEdit} onWhole={() => p.open('today', true)} onPlan={() => p.open('all')} onNote={onNote} onHab={() => p.open('hab')} onTidy={onTidy} />
  </div><Add x={x} phone def={{ day: d.day }} note /></div>
  const list = <>
    {!plan && parts.late.length ? <section data-g="t-late"><div className="pl-late"><button className="t" onClick={() => setLate(late === '1' ? '0' : '1')} aria-expanded={late === '1'}><Icon n={late === '1' ? 'chevd' : 'chev'} size={10} />밀린 일<b>{parts.late.length}</b></button><span className="sp" /><button className="btn ghost sm" onClick={() => setRe(parts.late.map(keyOf))}>다시 정하기</button></div>{late === '1' ? parts.late.map((v) => row(v, 'today')) : null}</section> : null}
    <section data-g="t-loose">{parts.loose.map((v) => row(v, 'slot'))}</section>
    {parts.timed.length ? <section data-g="t-timed"><div className="pl-lb"><span>시간을 정한 일</span></div>{parts.timed.map((v) => row(v, 'slot'))}</section> : null}
    {plan && !parts.loose.length && !parts.timed.length ? <div className="pl-empty"><b>오늘 할 일을 아직 안 골랐어요</b><span>왼쪽에서 [오늘로] 를 누르거나 여기로 끌어 놓으세요.</span></div> : null}
  </>
  const top = <><NowCard a={a} go={p.go} onPlan={() => p.open('all')} onOpen={openEdit} />{onNote ? <button className="nt-row" onClick={onNote}><Icon n="doc" size={14} /><span className="b"><b>오늘 노트</b><span className="el">{n.peek || '떠오른 것을 적어 두세요'}</span></span><Icon n="chev" size={12} /></button> : null}</>
  const rest = <><TodayHabits a={a} say={say} go={p.go} open={() => p.open('hab')} /><Proposals a={a} /></>
  return <div className={`pl-pane pl-today ${dr.over ? 'drop' : ''} ${stack ? 'st' : ''}`} {...dr.props}>
    <div className="pl-t"><h2>오늘</h2><span className="dd el">{dueText(d.day)}</span><span className="sp" />{parts.left ? <span className="su">{parts.left}개 · 약 {minText(parts.min)}</span> : null}</div>
    <div className="pl-sc" ref={sc}>{plan ? null : <Moved v={t.replan} c={c} todos={d.todos} />}{plan ? null : top}{list}{plan ? null : rest}</div>
    <Add x={x} def={{ day: d.day }} />
    {re ? <Later x={x} keys={re} close={() => setRe(null)} /> : null}
  </div>
}

// ───────── 적기 ─────────
/** 글에 적힌 날 · 시각 · 걸리는 시간 · #폴더가 이긴다. 안 적으면 칩이 가리키는 날과 폴더로 간다. 이미 있는 일이면 새로 적지 않고 «오늘로» 올릴 수 있다 */
function Add({ x, def, phone, note: canNote }: { x: Ctx; def: { day: string | null; /** SD · 언젠가 탭에서 적으면 언젠가로 */ some?: boolean }; phone?: boolean; note?: boolean }) {
  const { s } = useStore(); const { c, d } = x, [v, setV] = useState(''), [note, setNote] = useState(false), [to, setTo] = useState<{ id: string; name: string } | null>(null), [on, setOn] = useState<string | null>(def.day), [some, setSome] = useState(!!def.some), [pop, setPop] = useState<Anchor | null>(null), [dp, setDp] = useState<Anchor | null>(null), [up, setUp] = useState(false), inp = useRef<HTMLInputElement>(null)
  /** PT · 폰 — 날짜나 폴더를 고른 뒤 적던 칸으로. 누른 그 자리에서 불러야 iOS 가 자판을 다시 올린다 */
  const focus = () => { if (phone) inp.current?.focus() }
  const reset = () => { setOn(def.day); setSome(!!def.some) }
  useEffect(reset, [def.day, def.some])   // eslint-disable-line react-hooks/exhaustive-deps
  const r = readTask(v), tag = r.tag ? findFolders(s.bots, r.tag, 1)[0] : undefined, id = to?.id ?? INBOX_ID, day = r.day ? (r.day < d.day ? d.day : r.day) : on ?? (r.at !== undefined ? d.day : null), text = v.trim()
  const w = text.normalize('NFC').toLowerCase(), hits = note || w.length < 2 ? [] : d.todos.filter((t) => !t.done && t.sched !== d.day && t.title.normalize('NFC').toLowerCase().includes(w)).slice(0, 3)
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (!text) return; setV(''); setTo(null); reset(); if (note) void c.add(text, INBOX_ID, d.day); else void c.add(text, id, undefined, some ? { day: null, someday: true } : { day: on }) }
  const found = hits.length ? <div className="td-hits"><div className="lab">이미 있는 일</div>{hits.map((t) => <div key={`${t.botId}:${t.line}:${t.rel ?? ''}`} className="td-near"><span className="el">{plainTitle(t.title)}</span><span className="f el">{t.folder}</span><button type="button" className="btn sm" onClick={() => { setV(''); void x.toDay(t, d.day) }}>오늘로</button></div>)}</div> : null
  const chips = !note && text ? <div className="tk-chips"><button type="button" onClick={(e) => setDp(anchorOf(e.currentTarget))} title="할 날"><Icon n="cal" size={12} />{day ? dayWord(day, d.day) : some ? '언젠가' : '날짜 없음'}</button>{r.at !== undefined || r.min ? <span><Icon n="clock" size={12} />{[r.at !== undefined ? hm(r.at) : '', r.min ? minText(r.min) : ''].filter(Boolean).join(' · ')}</span> : null}{r.rep ? <span><Icon n="loop" size={12} />{ruleText(r.rep, true)}</span> : null}{r.due ? <span>{dueText(r.due)} 마감</span> : null}<button type="button" onClick={(e) => setPop(anchorOf(e.currentTarget))} title="넣을 폴더"><Icon n="folder" size={12} />{tag ? tag.displayName || tag.name : to?.name ?? '인박스'}</button></div> : null
  const pops = <>{pop ? <FolderPop at={pop} inbox onClose={() => setPop(null)} title="어느 폴더에 넣을까요?" onPick={(k, name) => { setTo({ id: k, name }); setPop(null); focus() }} /> : null}{dp ? <DayPop at={dp} day={d.day} title="언제 할까요?" cur={on ?? undefined} someday={() => { setOn(null); setSome(true); setDp(null); focus() }} onClose={() => setDp(null)} onPick={(k) => { setOn(k); setSome(false); setDp(null); focus() }} /> : null}</>
  // PT · 폰 — 알약을 누르면 적는 창이 자판 위로 올라온다. 적어도 창과 자판은 그대로라 이어서 적는다
  // 단추를 눌러도 글자 칸이 초점을 잃지 않는다 — 자판이 내려가며 창이 밀리면 누른 단추가 손가락 밑에서 달아나 눌리지 않는다
  if (phone) {
    const next = nextDay(d.day), far = !!day && day !== d.day && day !== next, set = (k: string | null) => { setOn(k); setSome(false) }, ch = (name: ReactNode, sel: boolean, f: (e: React.MouseEvent<HTMLElement>) => void, k: string) => <button key={k} type="button" data-ch={k} aria-pressed={sel} onClick={f}>{name}</button>
    return <><button className="pt-add" data-add onClick={() => flushSync(() => setUp(true))}><Icon n="plus" size={18} />할 일 적기</button>
      {up ? <Sheet label="할 일 적기" className="pt-wr" onClose={() => setUp(false)}><form onSubmit={submit} onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault() }}>
        {canNote ? <Seg label="무엇으로 적을지" cls="pt-kind" value={note ? 'note' : 'todo'} options={[['todo', '할 일'], ['note', '노트']] as const} onChange={(k) => { setNote(k === 'note'); focus() }} /> : null}
        <div className="in"><input ref={inp} autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder={note ? '떠오른 생각 적기' : '할 일 적기'} aria-label={note ? '오늘 노트에 적기' : '할 일 적기'} enterKeyHint="done" /><button className="snd" disabled={!text} aria-label="적기"><Icon n="up" size={18} /></button></div>
        {found}
        {note ? null : <div className="chs">{ch('오늘', day === d.day, () => set(d.day), 'today')}{ch('내일', day === next, () => set(next), 'next')}{ch(far ? dayWord(day!, d.day) : some && !day ? '언젠가' : '다른 날', far || (some && !day), (e) => setDp(anchorOf(e.currentTarget)), 'day')}{ch('날짜 없이', !day && !some, () => set(null), 'none')}{ch(<><Icon n="folder" size={16} />{tag ? tag.displayName || tag.name : to?.name ?? '인박스'}</>, !!tag || !!to, (e) => setPop(anchorOf(e.currentTarget)), 'folder')}</div>}
        {!note && (r.at !== undefined || r.min || r.rep || r.due) ? <p className="rd">글에서 읽었어요: {[r.at !== undefined ? hm(r.at) : '', r.min ? minText(r.min) : '', r.rep ? ruleText(r.rep, true) : '', r.due ? `${dueText(r.due)} 마감` : ''].filter(Boolean).join(', ')}</p> : null}
      </form></Sheet> : null}{pops}</>
  }
  return <form className="tk-add" onSubmit={submit}>{found}<div className="r"><Icon n="plus" size={14} /><input value={v} onChange={(e) => setV(e.target.value)} placeholder="할 일 적기 — «매주 토 9시 발행» 도 돼요" aria-label="할 일 적기" title={`날 · 시각 · 걸리는 시간 · #폴더를 글에서 읽어요${calOn({ cal: { ...d.cal, events: [] } }) ? '. 시각을 정하면 구글 캘린더에도 들어가요' : ''}`} onKeyDown={(e) => { if (e.key === 'Escape') { setV(''); e.currentTarget.blur() } }} /></div>{chips}{pops}</form>
}

/** 맨 오른쪽 — 오늘 노트. 접으면 «오늘» 칸에 줄 하나로 선다 */
function NoteCol({ p, seg }: { p: PlannerP; seg: ReactNode }) {
  return <div className="pl-pane pl-note"><div className="pl-t">{seg}<span className="sp" /><NoteState n={p.n} /><button className="ib" onClick={() => p.setSide(false)} title="오늘 노트 접기 (⌘⇧B)" aria-label="오늘 노트 접기"><Icon n="panelr" size={14} /></button></div><div className="pl-sc"><NotePane n={p.n} go={p.go} say={p.say} openDoc={p.openDoc} /></div></div>
}
