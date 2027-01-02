import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { DayLine, PhoneHead, PhoneRow, TIDY, Tidy, TidyBox, TodayPhone } from './PhoneTodo'
import { PhoneDays } from './PhoneDays'
import { Seg } from './Modal'
import { useEsc } from './esc'
import { NotePane, NoteState, type NoteCtl } from './Note'
import type { Say } from './Sheets'
import { Cs, DayPop, Due, FolderPop, Marks, Rep, Slots, Tags, dayWord, keyOf, makeActs, minText, useKept, useMinute, useSplit, type Go } from './dayParts'
import { drag, dragProps, useDrop } from './TimeGrid'
import { HabitBoard, TodayHabits } from './Habits'
import { NowCard, Proposals, type TodayCtl } from './Today'
import { Moved } from './Replan'
import { SecAdd, SecHead, type SecAct } from './Sections'
import { usePasteTo } from './TaskDetail'
import { GiveBtn, SessLine, useSessOf } from './TaskSess'
import { Face, GroupHd, StateGroups, TalkRow, type TGroups, type TWork } from './Work'
import type { SessionInfo } from '../core/types'
import { Later, TimePane, ctxOf, secsOf, type Bulk, type Ctx, type TodoCtl } from './TaskKit'
import { botDueChip } from '../core/botName'
import { docName, plainTitle } from '../core/docTodo'
import { INBOX_ID, hasMin, hm } from '../core/day'
import { dueText } from '../core/due'
import { stateOf } from '../core/taskSess'
import type { TodayView } from '../core/place'
import { liftedIds } from '../core/oneTask'
import { baseSection, bySection, findTasks, idsOf, isLate, namedSections, planGroups, somedayGroups, todayParts, whenOf, type PlanGroup, type TaskRow, type TasksData } from '../core/tasks'

/**
 * 오늘과 모든 일 (PL · 2026-12-26 → OT · 2027-01-02 Dave «메뉴가 복잡해지는건 원치 않아서» · 시안 `할일-대화-시안_2.html`)
 *
 * 메뉴 넷 가운데 앞의 둘을 그린다.
 * - **오늘** — 답을 기다리는 일 · 하는 중 · 확인할 것 · 오늘 할 것. 안에 한 주 · 한 달 · 습관이 있고, 그 셋은 넓게 쓴다.
 * - **모든 일** — 같은 묶음 아래에 날짜와 프로젝트로 가른 할 일 전부. 언젠가는 탭으로.
 *
 * 줄을 한 번 누르면 그 일이 열린다(문서와 대화는 `App` 이 옆 칸에 그린다). ⌘ · ⇧ 를 누르면 여러 개를 고른다.
 * 넓은 창에서는 둘로 나뉘어 선다 — `list` 는 왼쪽 목록 칸, `rest` 는 아무 일도 안 열었을 때 가운데에 서는 시간표와 노트. 나머지 폭은 `all` 한 장이다.
 * 끌기로 되는 것은 모두 단추로도 된다.
 */
export type PlanView = TodayView | 'all'
export interface PlannerP {
  c: TodoCtl; t: TodayCtl; n: NoteCtl; go: Go; say: Say; phone?: boolean
  view: PlanView
  part: 'list' | 'rest' | 'all'
  /** 모든 일에서 바로 펼칠 묶음 — 폴더 id 나 옛 목록 이름(inbox · soon · done). `someday` 는 «언젠가» 탭이다 */
  focus: string
  /** 폰 — 하루 시간표 한 장 */
  whole: boolean
  open: (list: string, time?: boolean) => void
  /** 오늘 노트 칸을 펴 두었는가 */
  side: boolean; setSide: (on: boolean) => void
  /** 시간표 옆에 노트 칸이 설 자리가 있나 — 오른쪽이 재서 왼쪽 목록에 알린다. 자리가 없으면 목록에 «오늘 노트» 줄이 선다 */
  seat: boolean; setSeat: (on: boolean) => void
  onFind: () => void
  openDoc: (botId: string, rel: string) => void
  /** PT · 폰 — 대화에서 돌아왔다. «하나씩 정리» 를 하던 데서 잇는다 */
  again?: { key: string; n: number } | null; onAgain?: () => void
  /** 왼쪽 목록의 폴더 차례 — 폴더 id 를 `|` 로 이은 글 */
  order: string
  /** 봇이 하고 있는 일들의 묶음 */
  g: TGroups
  /** 일을 연다 — 할 일이면 그 지금 대화와 함께 */
  onOpen: (v: { t?: TaskRow; x?: SessionInfo }) => void
  /** 지금 연 일 — 할 일의 열쇠(`keyOf`)나 대화 id */
  cur: string
  /** 폰 머리 오른쪽의 관리자 */
  admin?: ReactNode
}
/** 노트 칸이 시간표 옆에 설 수 있는 너비 */
const NOTE_AT = 620
const SPAN = { day: 'today', week: 'week', month: 'month', hab: 'hab', all: 'plan' } as const

/** PT · 폰 — 보던 자리. 문서나 대화에 다녀와도, 탭을 오가도 목록이 처음으로 돌아가지 않는다 */
const spots = new Map<string, number>()
function useSpot(ref: React.RefObject<HTMLDivElement | null>, key: string, on: boolean) {
  useLayoutEffect(() => { const el = ref.current; if (!el || !on) return; el.scrollTop = spots.get(key) ?? 0; const f = () => { spots.set(key, el.scrollTop) }; el.addEventListener('scroll', f, { passive: true }); return () => el.removeEventListener('scroll', f) }, [key, on])   // eslint-disable-line react-hooks/exhaustive-deps
}
export function Planner(p: PlannerP) {
  const { s } = useStore(); const { c, n, phone } = p, { d } = c, now = useMinute(), box = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useLayoutEffect(() => { const el = box.current; if (!el) return; const f = () => setW(el.clientWidth); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect() }, [])
  useEffect(() => { if (w > 0 && p.part === 'rest') p.setSeat(w >= NOTE_AT) }, [w > 0, w >= NOTE_AT, p.part])   // eslint-disable-line react-hooks/exhaustive-deps
  const off = s.online === 'off', held = p.t.held.length + n.waiting
  // 노트 칸이 없으면 노트가 칸을 다 쓴다 — ‹ 는 «오늘» 로. 너비를 재기 전(0)에는 세우지 않는다 — 잠깐 섰다 바뀌면 찾은 말의 칠이 그 편집기와 함께 사라진다
  if (w > 0 && p.part !== 'list' && !(p.part === 'rest' && w >= NOTE_AT) && n.screen && p.view === 'day') return <div className={`col planner today nts ${phone ? 'ph' : ''}`} ref={box} data-view="note" data-part={p.part} data-today={d?.day ?? ''}>
    <div className="hdr td-h"><button className={phone ? 'rb glassb' : 'ib'} onClick={() => n.setScreen(false)} title="오늘로" aria-label="오늘로"><Icon n="back" size={phone ? 20 : 14} /></button><span className="ttl">노트</span><NoteState n={n} /><span className="sp" />{phone ? <button className="rb glassb" onClick={p.onFind} title="글 찾기" aria-label="글 찾기"><Icon n="search" size={20} /></button> : null}</div>
    <div className="td-scr"><NotePane n={n} go={p.go} say={p.say} openDoc={p.openDoc} phone={phone} /></div>
  </div>
  return <div className={`col planner today ${phone ? 'ph' : ''} p-${p.part}`} ref={box} data-view={SPAN[p.view]} data-part={p.part} data-today={d?.day ?? ''}>
    {d && p.t.d ? <Body p={p} d={d} now={now} w={w} note={p.part !== 'rest' && (off || held) ? <div className="td-off" role="status"><b>{off ? '연결이 끊겼어요' : '보내는 중이에요'}</b> — {held ? `적어 둔 ${held}개는 이어지면 보내요` : `적은 것은 ${phone ? '폰' : '여기'}에 두었다가 이어지면 보내요`}</div> : null} />
      : <>{p.part === 'rest' ? null : <Head p={p} />}<div className="empty" style={{ flex: 1 }}><div>{p.part === 'rest' ? null : (c.err || p.t.err) === 'old' ? '할 일은 메인의 앱이 새 판이어야 보여요. 메인에서 왼쪽 아래 관리자를 눌러 판을 올려 주세요.' : c.err || p.t.err || '할 일을 읽는 중…'}</div></div></>}
  </div>
}
const VIEWS = [['day', '오늘'], ['week', '한 주'], ['month', '한 달'], ['hab', '습관']] as const
/** 머리 — 자리의 이름과, 오늘이면 보기 넷. 폰은 큰 이름과 관리자가 한 줄, 보기 넷이 그 아래 줄이다 */
function Head({ p, end }: { p: PlannerP; end?: ReactNode }) {
  const { phone } = p, all = p.view === 'all', seg = all ? null : <Seg label="오늘 보기" cls="pl-v" value={p.view as TodayView} options={VIEWS} onChange={(v) => p.open(v === 'day' ? 'today' : v)} />
  if (phone) return <><div className="hdr td-h pl-h big"><h1>{all ? '모든 일' : '오늘'}</h1><span className="sp" />{end}{p.admin}</div>{seg ? <div className="pl-vr">{seg}</div> : null}</>
  return <div className="hdr td-h pl-h"><b className="pl-nm">{all ? '모든 일' : VIEWS.find(([k]) => k === p.view)?.[1] ?? '오늘'}</b><span className="sp" />{end}{seg}</div>
}

function Body({ p, d, now, w, note }: { p: PlannerP; d: TasksData; now: number; w: number; note: ReactNode }) {
  const { c: c0, phone, say, view, part } = p, all = view === 'all', hab = view === 'hab', wide = view === 'week' || view === 'month', main = part !== 'rest'
  // 시간표의 폭은 보기가 정한다. 한 주 · 한 달에서 날을 누르면 그날의 시간표가 있는 «오늘» 로 간다
  useEffect(() => { if (!main) return; if (wide) c0.setSpan(view as 'week' | 'month'); else if (c0.span === 'week' || c0.span === 'month') c0.setSpan('day') }, [view, main])   // eslint-disable-line react-hooks/exhaustive-deps
  const c: TodoCtl = { ...c0, span: wide ? view as 'week' | 'month' : c0.span === 'cals' ? 'cals' : 'day', setSpan: (v) => { if (wide && v === 'day') p.open('today'); c0.setSpan(v) } }
  const x0 = ctxOf(c, d, now, p.go, say, phone, p.openDoc)
  const [tidy, setTidy] = useState<{ only?: 'late'; back?: boolean } | null>(null), [choose, setChoose] = useState(false), [picked, setPicked] = useState<string[]>([])
  const ids = useMemo(() => idsOf(d.todos), [d])
  const chosen = useMemo(() => d.todos.filter((t) => picked.includes(ids.get(t)!)), [d, picked, ids])
  useEffect(() => { setChoose(false); setPicked([]) }, [view, p.focus === 'someday'])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!p.again) return; if (p.again.key === TIDY) setTidy({ back: true }); p.onAgain?.() }, [p.again?.n])   // eslint-disable-line react-hooks/exhaustive-deps
  useEsc(() => { setPicked([]); setChoose(false) }, choose || picked.length > 1)
  // 여러 개를 옮기면(끌기 · 막대) 고른 표시도 푼다
  const x: Ctx = { ...x0, many: async (l, to) => { const r = await x0.many(l, to); if (r) setPicked([]); return r } }
  const bulk = async (to: Bulk) => { const l = chosen; if (l.length && await x.many(l, to)) { setPicked([]); setChoose(false) } }
  const openKey = (key: string) => { const t = d.todos.find((v) => keyOf(v) === key); if (t) p.onOpen({ t }) }
  // 일을 열지 않아도 줄을 하나 고른 채 ⌘V 로 링크 · 첨부를 넣는다. 열려 있으면 그 문서가 받는다
  usePasteTo(phone || !main || p.cur ? null : x, () => (choose || chosen.length > 1 ? undefined : chosen[0]))

  const a = useSplit('fb:pl-today', 38, 26, 60), b = useSplit('fb:pl-n2', 60, 44, 76)
  const ends = !phone ? null : hab ? <button className="rb glassb" onClick={() => window.dispatchEvent(new Event('fb:habit-new'))} title="습관 더하기" aria-label="습관 더하기"><Icon n="plus" size={20} /></button> : all ? <button className="btn ghost pl-ch" onClick={() => setChoose(true)}>고르기</button> : null
  const head = part === 'rest' ? null : phone && choose ? <div className="hdr td-h pl-h ch"><button className="btn ghost" onClick={() => { setChoose(false); setPicked([]) }}>취소</button><b>{chosen.length ? `${chosen.length}개 고름` : '할 일 고르기'}</b><button className="btn ghost" onClick={() => setPicked([...document.querySelectorAll<HTMLElement>('.pl-all .pl-row[data-id]')].map((e) => e.dataset.id!))}>모두</button></div>
    : <Head p={p} end={ends} />
  const time = <TimePane x={x} plan one={false} onOpen={openKey} onMany={(l, day, at) => void x.many(l as TaskRow[], { k: 'at', day, at })} />
  const pane = (q: Partial<PaneP> = {}) => <TodayPane x={x} p={p} now={now} ids={ids} onTidy={() => setTidy({ only: 'late' })} onNote={() => { if (part === 'list') { p.n.setScreen(true); p.setSide(true); p.open('today') } else p.n.setScreen(true) }} {...q} />
  const list = all ? <AllPane x={x} p={p} ids={ids} choose={choose} picked={picked} setPicked={setPicked} chosen={chosen} bulk={bulk} onTidy={() => setTidy({})} /> : pane()
  const two = (l: ReactNode, r: ReactNode, f: { w: number; bar: object }) => <div className="pl-cols" style={{ gridTemplateColumns: `minmax(0,${f.w}%) 0 minmax(0,1fr)` }}>{l}<i className="td-div" {...f.bar} />{r}</div>
  const only = (l: ReactNode) => <div className="pl-cols" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>{l}</div>
  const body = hab ? <HabitBoard w={w} phone={phone} go={p.go} say={say} openFile={() => p.openDoc('orch', '.folderbot/habits.md')} />
    : phone ? (wide ? <PhoneDays x={x} month={view === 'month'} onTime={() => p.open('today', true)} ids={ids} cur={p.cur} onOpen={(t) => p.onOpen({ t })} row={(t) => <Row key={ids.get(t)} x={x} t={t} id={ids.get(t)!} on={false} folder onPick={() => p.onOpen({ t })} />} /> : p.whole && !all ? <><div className="pl-wh"><button className="btn ghost" onClick={() => p.open('today')}><Icon n="back" size={14} />오늘 목록</button></div><TimePane x={x} one onOpen={openKey} /></> : list)
    : wide ? <div className="pl-cols" style={{ gridTemplateColumns: '226px 0 minmax(0,1fr)' }}><Undated x={x} p={p} ids={ids} /><i className="td-div" />{time}</div>
    : part === 'list' ? only(list)
    : part === 'rest' ? all ? two(pane({ plan: true }), time, a) : p.side && w >= NOTE_AT ? two(time, <NoteCol p={p} />, b) : only(time)
    : w >= 600 ? two(list, all ? pane({ plan: true }) : time, all ? { w: 58, bar: {} } : a) : only(list)
  return <>{head}{note}{body}
    {tidy && phone ? <Tidy x={x} only={tidy.only} back={tidy.back} close={() => setTidy(null)} onToday={() => { setTidy(null); p.open('today') }} /> : null}
  </>
}
/** 한 주 · 한 달의 왼쪽 — 날짜를 안 정한 일. 끌어서 시간표에 놓고, 시간표의 것을 여기로 끌면 날짜를 뺀다 */
function Undated({ x, p, ids }: { x: Ctx; p: PlannerP; ids: Map<TaskRow, string> }) {
  const l = useMemo(() => x.d.todos.filter((t) => !t.done && !t.someday && !whenOf(t)), [x.d]), dr = useDrop((t) => void x.toDay(t as TaskRow, null), (t) => !!t.sched)
  return <div className={`pl-pane pl-un ${dr.over ? 'drop' : ''}`} {...dr.props}><GroupHd name="날짜를 안 정한 일" n={l.length} /><div className="pl-sc">{l.map((t) => { const id = ids.get(t)!; return <Row key={id} x={x} t={t} id={id} on={p.cur === keyOf(t)} folder l2 bare onPick={() => p.onOpen({ t })} /> })}{l.length ? null : <div className="td-none">모든 일에 날짜가 있어요.</div>}</div></div>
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
  /** 누르면 연다. ⌘ · ⇧ 는 여러 개 고르기 */
  onPick: (e: React.MouseEvent) => void
  many?: () => TaskRow[] | null
  /** PT · 맥 «계획» 의 목록 칸 — 이름이 두 줄까지 폭을 다 쓰고, 날짜와 시간은 아래 작은 줄로 */
  l2?: boolean
  /** 뜨는 단추 없이 — 끌어 놓기만 하는 좁은 목록 */
  bare?: boolean
}
/** 폰과 맥은 줄의 모양도 손짓도 다르다. 폰의 줄은 `PhoneTodo.tsx` */
function Row(p: RowP) { return p.x.phone ? <PhoneRow {...p} /> : <DeskRow {...p} /> }
function DeskRow({ x, t, id, on, folder, quick, shelf, choose, chosen, onPick, many, l2, bare }: RowP) {
  const { s } = useStore(), { d } = x, el = useRef<HTMLDivElement>(null), [dp, setDp] = useState<Anchor | null>(null), [pop, setPop] = useState<Anchor | null>(null), ss = useSessOf(t), line = !t.done && !choose ? ss[0] : undefined
  const w = t.done ? t.doneAt : whenOf(t), late = isLate(t, d.day), timed = t.sched === d.day && t.at !== undefined, onlyDue = !t.done && !t.sched && !!t.due
  const right = timed && !t.done ? hm(t.at!) : w && !onlyDue && !(t.sched === d.day && !t.done) ? `${dayWord(w, d.day)}${!t.done && !late && t.at !== undefined && t.sched ? ` ${hm(t.at)}` : ''}` : t.sched === d.day && !t.done ? '오늘' : ''
  const f = folder ? <span className="f el">{t.botId === INBOX_ID ? '' : t.folder}{t.rel ? `${t.botId === INBOX_ID ? '' : ' · '}${docName(t.rel)}` : ''}</span> : t.rel ? <span className="f el">{docName(t.rel)}</span> : null
  const cs = t.cal && t.cal !== 'ok' && !t.done ? <Cs cal={t.cal} /> : null, mi = hasMin(t.desc) && !t.done ? <span className="mi">{minText(t.min)}</span> : null, due = t.due && !t.done ? <Due due={t.due} /> : null, dy = t.done || choose ? right ? <span className="dy">{right}</span> : null : bare || line ? null : <button className={`dy dt ${late ? 'late' : ''} ${right ? '' : 'no'}`} title="날짜 정하기" aria-label={right ? `${right} — 날짜 바꾸기` : '날짜 정하기'} onClick={(e) => setDp(anchorOf(e.currentTarget, { right: true }))}>{right || <Icon n="cal" size={13} />}</button>, rep = t.rep && !t.done ? <Rep rule={t.rep} size={12} /> : null
  const marks = t.flag || t.has?.text || t.has?.links || t.has?.files ? <Marks t={t} size={12} /> : null, tags = t.tags?.length ? <Tags t={t} /> : null, sub = [folder && t.botId === INBOX_ID && !t.rel ? null : f, mi, due, rep, cs, marks, tags].some(Boolean)
  return <div ref={el} className={`pl-row ${on ? 'on' : ''} ${t.done ? 'fin' : ''} ${line ? 'two' : ''} ${l2 ? 'l2' : ''}`} data-id={id} data-bot={t.botId} aria-selected={on} {...dragProps(t, t.done, many)}>
    {choose ? <span className={`rnd ${chosen ? 'on' : ''}`} aria-hidden>{chosen ? <Icon n="check" size={12} /> : null}</span>
      : <label className={`hit ${t.done ? 'fin' : ''}`}><Face bot={s.bots.find((b) => b.id === t.botId)} state={ss[0] && !t.done ? stateOf(ss[0]) : undefined} size={18} /><input type="checkbox" className="chk" checked={t.done} onChange={() => void x.done(t)} aria-label={`«${t.title}» 끝냄`} /></label>}
    <button className="b" aria-current={on ? 'true' : undefined} title={t.memo ? `${plainTitle(t.title)}\n${t.memo.slice(0, 200)}` : plainTitle(t.title)} aria-pressed={choose ? !!chosen : undefined}
      onClick={onPick}>
      {l2 ? <><span className="n">{plainTitle(t.title)}</span>{sub ? <span className="m">{f}{mi}{due}{rep}{cs}{marks}{tags}</span> : null}</> : <><span className="n el">{plainTitle(t.title)}</span>{marks}{f}</>}
    </button>
    {l2 ? dy : <>{cs}{tags}{rep}{mi}{due}{dy}</>}
    {t.done || choose || bare ? null : <span className="pl-q">{shelf && t.someday ? <button className="btn sm" onClick={() => void x.toDay(t, null)}>할 일로</button> : null}{quick === 'today' ? <button className="btn sm" data-today onClick={() => void x.toDay(t, d.day)}>오늘로</button> : quick ? <button className="btn sm" title={timed ? '시간 바꾸기' : '시간 잡기'} aria-label={timed ? '시간 바꾸기' : '시간 잡기'} onClick={(e) => setPop(anchorOf(e.currentTarget, { right: true }))}><Icon n="clock" size={12} /></button> : null}{shelf && !t.someday ? <button className="btn sm pl-sm" onClick={() => void x.someday(t)}>언젠가</button> : null}{t.someday ? null : <GiveBtn t={t} slim={shelf} onDone={() => void x.done(t)} />}</span>}
    {line ? <SessLine x={line} /> : null}
    {dp ? <DayPop at={dp} day={d.day} cur={t.sched} title="언제 할까요?" none={t.sched || t.someday ? '날짜 빼기' : false} someday={t.someday ? undefined : () => { setDp(null); void x.someday(t) }} onClose={() => setDp(null)} onPick={(k) => { setDp(null); void x.toDay(t, k) }} /> : null}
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
interface AllP { x: Ctx; p: PlannerP; ids: Map<TaskRow, string>; choose: boolean; picked: string[]; setPicked: (l: string[]) => void; chosen: TaskRow[]; bulk: (to: Bulk) => Promise<void>; onTidy: () => void }
function AllPane({ x, p, ids, choose, picked, setPicked, chosen, bulk, onTidy }: AllP) {
  const { s } = useStore(); const { c, d, phone } = x, [q, setQ] = useState(''), find = q.trim(), [fold, setFoldS] = useState(readFold), [re, setRe] = useState<string[] | null>(null), [adding, setAdding] = useState(''), sc = useRef<HTMLDivElement>(null), from = useRef('')
  const setFold = (v: Record<string, boolean>) => { setFoldS(v); try { localStorage.setItem(FOLD, JSON.stringify(v)) } catch { /* 꽉 찬 저장소 */ } }
  // SD · 탭 둘 — 주소가 정한다(`#todo=someday`). 찾을 때는 어느 탭에서든 모든 할 일에서 찾는다
  const some = p.focus === 'someday', shelf = some && !find
  const groups0 = useMemo(() => { const o = p.order.split('|'); return find ? planGroups(findTasks(d.todos, find), d.day, o, true) : some ? somedayGroups(d.todos, d.day, o) : planGroups(choose ? d.todos : unlifted(d.todos, p.g), d.day, o) }, [d, find, p.order, some, choose, p.g])
  const groups = phone && !shelf ? [...AHEAD.flatMap((k) => groups0.filter((g) => g.kind === k)), ...groups0.filter((g) => !AHEAD.includes(g.kind))] : groups0, [whole, setWhole] = useState(false)
  const [total, laid] = useMemo(() => { const l = d.todos.filter((t) => !t.done), n = l.filter((t) => t.someday).length; return [l.length - n, n] }, [d])
  const folders = groups.filter((g) => g.kind === 'folder'), shut = folders.length > 0 && folders.every((g) => !opened(fold, g, phone))
  // 폴더 화면의 «전체» 나 옛 주소로 들어오면 그 묶음을 펴고 거기로
  const key = focusKey(p.focus); useSpot(sc, some ? 'someday' : 'plan', !!phone)
  useEffect(() => { if (!key) return; setFoldS((f) => ({ ...f, [key]: true })); const t = window.setTimeout(() => sc.current?.querySelector(`[data-g="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'start' }), 60); return () => window.clearTimeout(t) }, [key])
  const pick = (t: TaskRow, id: string, e: React.MouseEvent) => {
    if (choose) { setPicked(picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id]); return }
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { from.current = id; setPicked([id]); p.onOpen({ t }); return }
    if (e.shiftKey && from.current) { const l = [...(sc.current?.querySelectorAll<HTMLElement>('.pl-row[data-id]') ?? [])].map((v) => v.dataset.id!), a = l.indexOf(from.current), b = l.indexOf(id); if (a >= 0 && b >= 0) { setPicked(l.slice(Math.min(a, b), Math.max(a, b) + 1)); return } }
    from.current = id
    setPicked(picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id])
  }
  // 오늘이나 시간표의 것을 여기 놓으면 날짜를 뺀다. 언젠가 탭에 놓으면 언젠가로 — 탭 이름에 놓아도 같다
  const out = (t: unknown) => { const l = drag.many as TaskRow[] | null; if (l && l.length > 1) void x.many(l, { k: 'day', day: null }); else void x.toDay(t as TaskRow, null) }, lay = (t: unknown) => { const l = drag.many as TaskRow[] | null; if (l && l.length > 1) void x.many(l, { k: 'someday' }); else void x.someday(t as TaskRow) }
  const dr = useDrop(shelf ? lay : out, (t) => (shelf ? !(t as TaskRow).someday : !!t.sched || !!(t as TaskRow).someday)), d1 = useDrop(out, (t) => !!t.sched || !!(t as TaskRow).someday), d2 = useDrop(lay, (t) => !(t as TaskRow).someday)
  const rows = (l: TaskRow[], kind: PlanGroup['kind']) => l.map((t) => { const id = ids.get(t)!, on = picked.includes(id); return <Row key={id} x={x} t={t} id={id} on={!choose && (picked.length > 1 ? on : p.cur === keyOf(t))} choose={choose && !t.done} chosen={on} folder={kind !== 'folder' && kind !== 'inbox'} quick={t.sched === d.day ? undefined : 'today'} shelf l2 onPick={(e) => pick(t, id, e)} many={() => (on && chosen.length > 1 ? chosen : null)} /> })
  let labeled = false
  return <div className={`pl-pane pl-all ${dr.over ? 'drop' : ''}`} {...dr.props}>
    {choose ? null : <div className="pl-t pl-two" role="tablist" aria-label="할 일과 언젠가">{([['all', '할 일', total, !some, d1], ['someday', '언젠가', laid, some, d2]] as const).map(([k, name, n, on, v]) => <button key={k} role="tab" aria-selected={on} data-tab={k} className={v.over ? 'over' : ''} onClick={() => { if (!on) p.open(k) }} {...v.props}><h2>{name}</h2><span className="dd">{n}</span></button>)}</div>}
    {choose ? null : <div className="tk-find"><Icon n="search" size={phone ? 16 : 13} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="할 일이나 프로젝트 이름으로 찾기" aria-label="할 일이나 프로젝트 이름으로 찾기" onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ('') } }} />{q ? <button className="ib" onClick={() => setQ('')} aria-label="찾는 말 지우기"><Icon n="x" size={12} /></button> : null}</div>}
    <div className="pl-sc" ref={sc}>
      {!shelf && !find && !choose ? <Groups x={x} p={p} ids={ids} /> : null}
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
      {!shelf && !find && !choose ? <Talks x={x} p={p} /> : null}
      {groups.length || (!shelf && !find && p.g.talk.length) ? null : <div className="td-none tk-none">{find ? `«${find}» 이 든 할 일이나 프로젝트가 없어요.` : some ? '미뤄 둔 일이 없어요. 지금 안 할 일은 언젠가로 옮겨 두세요.' : '모든 할 일을 정리했어요.'}</div>}
    </div>
    {choose || chosen.length > 1 ? <BulkBar n={chosen.length} d={d} back={chosen.length ? chosen.every((t) => t.someday) : shelf} bulk={bulk} clear={choose ? undefined : () => setPicked([])} /> : null}
    {re ? <Later x={x} keys={re} close={() => setRe(null)} /> : null}
  </div>
}
/** 맨 위 묶음에 이미 선 일은 아래에서 뺀다 — 한 일이 두 번 보이지 않게 */
const unlifted = (l: TaskRow[], g: TGroups): TaskRow[] => { const up = liftedIds(g); return up.size ? l.filter((t) => !t.id || !up.has(t.id)) : l }
/** 답을 기다리는 일 · 하는 중 · 확인할 것 */
function Groups({ x, p, ids }: { x: Ctx; p: PlannerP; ids: Map<TaskRow, string> }) {
  const { s } = useStore()
  return <StateGroups g={p.g} row={(w: TWork) => (w.todo ? <Row key={w.key} x={x} t={w.todo} id={ids.get(w.todo) ?? w.key} on={p.cur === keyOf(w.todo)} folder quick={w.todo.sched === x.d.day ? undefined : 'today'} l2 onPick={() => p.onOpen({ t: w.todo, x: w.pastWait })} />
    : <TalkRow key={w.key} w={w} bot={s.bots.find((b) => b.id === w.botId && !!w.botId)} on={!!w.cur && p.cur === w.cur.id} phone={x.phone} open={(v) => p.onOpen({ x: v })} />)} />
}
/** 할 일로 안 남긴 대화 — 이레가 지나면 접힌다 */
function Talks({ x, p, today }: { x: Ctx; p: PlannerP; /** 오늘 나눈 것만 */ today?: boolean }) {
  const { s } = useStore(), [old, setOld] = useState(false), from = new Date(`${x.d.day}T00:00`).getTime(), l = today ? p.g.talk.filter((w) => w.at >= from) : p.g.talk
  const row = (w: TWork) => <TalkRow key={w.key} w={w} bot={s.bots.find((b) => b.id === w.botId && !!w.botId)} on={!!w.cur && p.cur === w.cur.id} phone={x.phone} open={(v) => p.onOpen({ x: v })} />
  return <>{l.length ? <section className="wg" data-g="w-talk"><GroupHd name={today ? '오늘 나눈 대화' : '할 일로 안 남긴 대화'} n={l.length} />{l.map(row)}</section> : null}
    {!today && p.g.old.length ? <section className="wg" data-g="w-old"><button className="wg-more" aria-expanded={old} onClick={() => setOld(!old)}>이레 넘게 조용한 대화 {p.g.old.length}개 {old ? '접기' : '보기'}</button>{old ? p.g.old.slice(0, 60).map(row) : null}</section> : null}</>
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
    {g.kind === 'folder' ? <button className="btn ghost sm pl-op" onClick={go}>프로젝트 열기</button> : null}
    {due ? <span className={`due ${due.tone}`} title={due.line ? '할 일 마감' : '프로젝트 마감'}>{due.text}</span> : null}
  </div>
}
function BulkBar({ n, d, back, bulk, clear }: { n: number; d: TasksData; /** 고른 것이 모두 언젠가 — 할 일로 꺼낸다 */ back: boolean; bulk: (to: Bulk) => Promise<void>; clear?: () => void }) {
  const [day, setDay] = useState<Anchor | null>(null), [fold, setFold] = useState<Anchor | null>(null), [busy, setBusy] = useState(false)
  const run = (to: Bulk) => { setDay(null); setFold(null); setBusy(true); void bulk(to).finally(() => setBusy(false)) }, no = !n || busy
  return <div className="pl-bar" role="toolbar" aria-label="고른 할 일"><span className="c">{n}개 고름</span>
    <button className="btn primary" disabled={no} onClick={() => run({ k: 'day', day: d.day })}>오늘로</button><button className="btn" disabled={no} onClick={(e) => setDay(anchorOf(e.currentTarget))}>날짜</button><button className="btn" disabled={no} onClick={(e) => setFold(anchorOf(e.currentTarget))}>프로젝트</button><button className="btn" disabled={no} onClick={() => run(back ? { k: 'day', day: null } : { k: 'someday' })}>{back ? '할 일로' : '언젠가'}</button>
    {clear ? <button className="ib" onClick={clear} title="고르기 풀기 (Esc)" aria-label="고르기 풀기"><Icon n="x" size={12} /></button> : null}
    {day ? <DayPop at={day} day={d.day} onClose={() => setDay(null)} onPick={(k) => run({ k: 'day', day: k })} /> : null}
    {fold ? <FolderPop at={fold} inbox onClose={() => setFold(null)} onPick={(id, name) => run({ k: 'folder', id, name })} /> : null}</div>
}

// ───────── 오늘 ─────────
interface PaneP { x: Ctx; p: PlannerP; now: number; ids: Map<TaskRow, string>; /** 모든 일 옆에 선 «오늘» — 끌어다 놓는 자리라 할 일만 보인다 */ plan?: boolean; onNote: () => void; /** PT · 폰 — 밀린 일을 하나씩 */ onTidy: () => void }
function TodayPane({ x, p, plan, now, ids, onNote, onTidy }: PaneP) {
  const { c, d, phone, say } = x, { n } = p, t = p.t.d!, a = makeActs(c, t, now, p.go, say), parts = useMemo(() => todayParts(plan ? d.todos : unlifted(d.todos, p.g), d.day), [d, p.g, plan])
  const [late, setLate] = useKept<'0' | '1'>('fb:plan-late', '0'), [re, setRe] = useState<string[] | null>(null)
  const dr = useDrop((v) => { const l = drag.many as TaskRow[] | null; if (l && l.length > 1) void x.many(l, { k: 'day', day: d.day }); else if (v.sched === d.day && v.at !== undefined) x.acts(d.day).unplace(v); else void x.toDay(v as TaskRow, d.day) }, (v) => !(v.sched === d.day && v.at === undefined))
  const sc = useRef<HTMLDivElement>(null); useSpot(sc, 'today', !!phone && !plan)
  const row = (v: TaskRow, quick: 'today' | 'slot') => { const id = ids.get(v)!; return <Row key={id} x={x} t={v} id={id} on={p.cur === keyOf(v)} folder l2={!plan} quick={quick} onPick={() => p.onOpen({ t: v })} /> }
  const mine = [...parts.loose, ...parts.timed], left = mine.filter((v) => !v.done), fin = mine.filter((v) => v.done), some = d.todos.filter((v) => !v.done && !v.someday && !whenOf(v)).length
  const groups = <Groups x={x} p={p} ids={ids} />, talks = <Talks x={x} p={p} today />, undated = some ? <button className="wg-more" data-undated onClick={() => p.open('any')}>날짜를 안 정한 일 {some}개 보기</button> : null
  if (phone) return <div className="pl-pane pl-today"><div className="pl-sc" ref={sc}>
    <TodayPhone a={a} x={x} say={say} go={p.go} left={left} fin={fin} row={(v) => row(v, 'slot')} groups={groups} after={<>{talks}{undated}</>} busy={p.g.wait.length + p.g.run.length + p.g.check.length > 0} peek={n.peek} moved={<Moved v={t.replan} c={c} todos={d.todos} phone />} onEdit={(k) => { const v = d.todos.find((q) => keyOf(q) === k); if (v) p.onOpen({ t: v }) }} onWhole={() => p.open('today', true)} onPlan={() => p.open('all')} onNote={onNote} onHab={() => p.open('hab')} onTidy={onTidy} />
  </div></div>
  if (plan) return <div className={`pl-pane pl-today ${dr.over ? 'drop' : ''}`} {...dr.props}>
    <div className="pl-t"><h2>오늘</h2><span className="dd el">{dueText(d.day)}</span><span className="sp" />{parts.left ? <span className="su">{parts.left}개 · 약 {minText(parts.min)}</span> : null}</div>
    <div className="pl-sc" ref={sc}><section data-g="t-loose">{parts.loose.map((v) => row(v, 'slot'))}</section>
      {parts.timed.length ? <section data-g="t-timed"><div className="pl-lb"><span>시간을 정한 일</span></div>{parts.timed.map((v) => row(v, 'slot'))}</section> : null}
      {parts.loose.length || parts.timed.length ? null : <div className="pl-empty"><b>오늘 할 일을 아직 안 골랐어요</b><span>왼쪽에서 [오늘로] 를 누르거나 여기로 끌어 놓으세요.</span></div>}</div>
  </div>
  return <div className={`pl-pane pl-today ${dr.over ? 'drop' : ''}`} {...dr.props}>
    <div className="pl-sc" ref={sc}><Moved v={t.replan} c={c} todos={d.todos} />
      <TodayHabits a={a} say={say} />
      <DayLine a={a} onWhole={() => p.open('today')} />
      {groups}
      {left.length ? null : <NowCard a={a} go={p.go} onPlan={() => p.open('all')} onOpen={(k) => { const v = d.todos.find((q) => keyOf(q) === k); if (v) p.onOpen({ t: v }) }} />}
      {left.length ? <section className="wg" data-g="t-loose"><GroupHd name="오늘 할 것" n={left.length}>{parts.min ? <span className="su">약 {minText(parts.min)}</span> : null}</GroupHd>{left.map((v) => row(v, 'slot'))}</section> : null}
      {parts.late.length ? <section data-g="t-late"><div className="pl-late"><button className="t" onClick={() => setLate(late === '1' ? '0' : '1')} aria-expanded={late === '1'}><Icon n={late === '1' ? 'chevd' : 'chev'} size={10} />밀린 일<b>{parts.late.length}</b></button><span className="sp" /><button className="btn ghost sm" onClick={() => setRe(parts.late.map(keyOf))}>다시 정하기</button></div>{late === '1' ? parts.late.map((v) => row(v, 'today')) : null}</section> : null}
      {fin.length ? <section className="wg" data-g="t-fin"><GroupHd name="오늘 끝낸 일" n={fin.length} />{fin.map((v) => row(v, 'slot'))}</section> : null}
      {talks}{undated}
      <Proposals a={a} />
      {p.part === 'list' && p.seat && p.side && !p.cur ? null : <button className="nt-row" onClick={onNote}><Icon n="doc" size={14} /><span className="b"><b>오늘 노트</b><span className="el">{n.peek || '떠오른 것을 적어 두세요'}</span></span><Icon n="chev" size={12} /></button>}
    </div>
    {re ? <Later x={x} keys={re} close={() => setRe(null)} /> : null}
  </div>
}

/** 시간표 옆 — 오늘 노트. 접으면 «오늘» 목록에 줄 하나로 선다 */
function NoteCol({ p }: { p: PlannerP }) {
  return <div className="pl-pane pl-note"><div className="pl-t"><h2>오늘 노트</h2><span className="sp" /><NoteState n={p.n} /><button className="ib" onClick={() => { p.n.setScreen(false); p.setSide(false) }} title="오늘 노트 접기" aria-label="오늘 노트 접기"><Icon n="panelr" size={14} /></button></div><div className="pl-sc"><NotePane n={p.n} go={p.go} say={p.say} openDoc={p.openDoc} /></div></div>
}
