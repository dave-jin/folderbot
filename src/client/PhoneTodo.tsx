import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from './store'
import { FolderBot, Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { useEsc } from './esc'
import { useSwipeClose } from './swipeClose'
import { SwipeRow } from './SwipeRow'
import { buzz, usePlanSwipe, type SwipeAct } from './swipe'
import { Asks, CalLine, Cs, DayPop, Due, FolderPop, Marks, Rep, dayShort, dayWord, keyOf, minText, useKept, type Acts, type Go } from './dayParts'
import { useLogin } from './GCal'
import { useEvent } from './EventEdit'
import { TodayHabits } from './Habits'
import { Proposals } from './Today'
import { Dot, SessLine, useGive, useSessOf } from './TaskSess'
import { Face, GroupHd } from './Work'
import type { Say } from './Sheets'
import type { Ctx } from './TaskKit'
import type { RowP } from './Planner'
import { botDueChip } from '../core/botName'
import { docName, plainTitle } from '../core/docTodo'
import { INBOX_ID, hasMin, hm, leftCount, nextDay, nowTodo } from '../core/day'
import { dueText } from '../core/due'
import { blocksOf, clockWord, gapOf, nearPicks, nextIn, spanOf, tidyList, tidyWhy } from '../core/phoneTodo'
import { STATE_LABEL, stateOf } from '../core/taskSess'
import { bucketOf, isLate, whenOf, type PlanGroup, type TaskRow } from '../core/tasks'

/**
 * PT · 폰의 할 일 (2026-12-28 Dave «모바일 전문 UI/UX 디자이너로서 다시 전체적으로 고민하고 기획해서 그려줘» · «셋 다 이어서»)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-28_폰-할일-다시-그리기-시안` · 기획 `01_기획/2026-12-28_기획_폰-할일-다시-그리기.md`
 *
 * 폰에서 하는 일은 셋이다 — 지금 무엇을 할지 고르고, 쌓인 일을 언제 할지 정하고, 봇이 할 일은 맡긴다. 펼쳐 놓고 견주는 일은 맥에 남긴다.
 * - 셈은 `core/phoneTodo`, 고치는 길은 맥과 같은 `Ctx` 다. 여기는 폰의 모양만 안다.
 * - 쓸기로 되는 것은 상세나 정리 화면의 단추로도 된다.
 */
const nameOf = (t: Pick<TaskRow, 'botId' | 'folder'>) => (t.botId === INBOX_ID ? '' : t.folder)
const md = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`

// ───────── 줄 ─────────
/** 제목이 먼저다 — 두 줄까지 폭을 다 쓰고, 날짜 · 폴더 · 시간은 아래 작은 줄로. 태그는 상세에서만 보인다 */
export function PhoneRow({ x, t, id, on, folder, choose, chosen, onPick }: RowP) {
  const { s } = useStore(), { d } = x, el = useRef<HTMLDivElement>(null), g = useGive(), ss = useSessOf(t), [cfg] = usePlanSwipe(), [pop, setPop] = useState<Anchor | null>(null)
  const s0 = ss[0], k = s0 && !t.done ? stateOf(s0) : undefined, live = k && k !== 'idle' && !choose
  const w = t.done ? t.doneAt : whenOf(t), late = isLate(t, d.day), today = t.sched === d.day && !t.done
  const when = today ? (t.at !== undefined ? hm(t.at) : '') : late && t.sched && t.sched < d.day ? `${md(t.sched)}에 하려던 일` : w && (t.done || t.sched) ? `${dayWord(w, d.day)}${!t.done && !late && t.at !== undefined ? ` ${hm(t.at)}` : ''}` : ''
  const small = [
    when && (t.done || late) ? <span key="d" className="dy">{when}</span> : null,
    folder && (nameOf(t) || t.rel) ? <span key="f" className="f el">{[nameOf(t), t.rel ? docName(t.rel) : ''].filter(Boolean).join(' · ')}</span> : t.rel ? <span key="f" className="f el">{docName(t.rel)}</span> : null,
    hasMin(t.desc) && !t.done ? <span key="m" className="mi">{minText(t.min)}</span> : null,
    t.due && !t.done ? <Due key="u" due={t.due} /> : null,
    t.done ? null : t.rep ? <Rep key="r" rule={t.rep} size={14} /> : null,
    t.cal && t.cal !== 'ok' && !t.done ? <Cs key="c" cal={t.cal} /> : null,
    k === 'idle' ? <span key="s" className="ss"><Dot k="idle" />{STATE_LABEL.idle}</span> : null,
    t.flag ? <span key="i" className="mk-i" role="img" aria-label="중요"><Icon n="imp" size={14} /></span> : null,
    t.has && (t.has.text || t.has.links || t.has.files) ? <Marks key="h" t={t} size={14} /> : null
  ].filter(Boolean)
  const act = (a: SwipeAct) => { if (a === 'done') buzz(cfg.haptics); if (a === 'today') void x.toDay(t, d.day); else if (a === 'day') setPop(anchorOf(el.current!)); else if (a === 'someday') void (t.someday ? x.toDay(t, null) : x.someday(t)); else if (a === 'done') void x.done(t); else if (a === 'delegate') g?.give(t, el.current); else if (a === 'delete') void x.remove(t) }
  const row = <div ref={el} className={`pl-row pt-row ${on ? 'on' : ''} ${t.done ? 'fin' : ''}`} data-id={id} data-bot={t.botId}>
    {choose ? <span className="hit"><span className={`rnd ${chosen ? 'on' : ''}`} aria-hidden>{chosen ? <Icon n="check" size={14} /> : null}</span></span>
      : t.done ? <label className="hit"><input type="checkbox" className="chk" checked onChange={() => void x.done(t)} aria-label={`«${t.title}» 끝냄`} /></label> : <span className="hit" aria-hidden><Face bot={s.bots.find((b) => b.id === t.botId)} state={k} size={24} /></span>}
    <div className="bx"><button className="b" aria-pressed={choose ? !!chosen : undefined} onClick={onPick}><span className="n">{plainTitle(t.title)}</span>{small.length ? <span className="m">{small}</span> : null}</button>
      {live ? <SessLine x={s0} /> : null}</div>
    {choose || t.done || live ? null : <button className={`dt ${late ? 'late' : ''}`} onClick={(e) => setPop(anchorOf(e.currentTarget, { right: true }))} aria-label="날짜 정하기">{today ? when || '오늘' : w && !late ? when : <Icon n="cal" size={18} />}</button>}
  </div>
  if (choose || t.done) return row
  // 오늘 할 일로 고른 것을 또 «오늘로» 보낼 수는 없다 — 그쪽은 비워 둔다
  const c = today ? { ...cfg, ...(cfg.rightShort === 'today' ? { rightShort: 'none' as const, rightLong: 'none' as const } : {}), ...(cfg.leftShort === 'today' ? { leftShort: 'none' as const, leftLong: 'none' as const } : {}) } : cfg
  return <><SwipeRow plain cfg={c} onAct={act} labelFor={(a) => (a === 'someday' && t.someday ? '할 일로' : undefined)} className="pt-sw">{row}</SwipeRow>
    {pop ? <DayPop at={pop} day={d.day} cur={t.sched} title="언제 할까요?" none={t.sched || t.someday ? '날짜 빼기' : false} someday={t.someday ? undefined : () => { setPop(null); void x.someday(t) }} onClose={() => setPop(null)} onPick={(k) => { setPop(null); void x.toDay(t, k) }} /> : null}</>
}
/** 한 줄로 서는 것 — 누르면 다른 화면으로 가거나(`go`) 그 자리에서 펴진다 */
function Line({ icon, name, n, hot, open, children, onClick }: { icon: Parameters<typeof Icon>[0]['n']; name: string; n?: string; hot?: boolean; open?: boolean; children?: ReactNode; onClick: () => void }) {
  return <><button className="pt-l" onClick={onClick} aria-expanded={open}><Icon n={icon} size={18} /><span className="el">{name}</span>{n ? <small className={hot ? 'hot' : ''}>{n}</small> : null}<Icon n={open ? 'chevd' : 'chev'} size={12} /></button>{open ? <div className="pt-in">{children}</div> : null}</>
}

// ───────── 오늘 ─────────
/** 하루를 한 마디로 — 지금 어떤 틈에 있는지. 누르면 시간표 */
export function DayLine({ a, onWhole }: { a: Acts; onWhole: () => void }) {
  const g = gapOf(blocksOf(a.d.todos, a.d.cal.events), a.now)
  const word = g.k === 'busy' ? <><b>{g.title}</b> {clockWord(g.to)}에 끝나요</> : g.k === 'free' ? <><b>{clockWord(g.at)} {g.title}</b> 전까지 {minText(g.min)} 비어요</> : g.any ? '오늘 남은 일정이 없어요' : '오늘은 시간을 정한 일이 없어요'
  return <button className="pt-day" onClick={onWhole} title="시간표 보기"><span className="w el">{word}</span></button>
}
export function TodayPhone({ a, x, say, go, left, fin, row, groups, after, busy, peek, moved, onEdit, onWhole, onPlan, onNote, onHab, onTidy }: {
  a: Acts; x: Ctx; say: Say; go: Go
  /** 오늘 할 것과 오늘 끝낸 것 — 위 묶음에 선 일은 빠져 있다 */
  left: TaskRow[]; fin: TaskRow[]
  row: (t: TaskRow) => ReactNode
  /** 답을 기다려요 · 하는 중 · 확인할 것 */
  groups: ReactNode; after: ReactNode; busy: boolean
  /** 오늘 노트의 첫 글 */
  peek?: string
  /** 날이 바뀌어 옮겨진 일 알림 */
  moved: ReactNode
  onEdit: (key: string) => void; onWhole: () => void; onPlan: () => void; onNote: () => void; onHab: () => void; onTidy: () => void
}) {
  const { d } = x, { cal, habits, proposals } = a.d, [pro, setPro] = useKept<'0' | '1'>('fb:pt-pro', '0'), [done, setDone] = useState(false)
  const login = useLogin(cal, say), ev = useEvent(true), days = cal.events.filter((e) => e.allDay), quiet = cal.state === 'none' || (cal.state === 'ok' && !cal.out && !cal.by && !cal.login?.wait)
  const late = d.todos.filter((t) => isLate(t, d.day)).length, picks = left.length || busy ? [] : nearPicks(d.todos, d.day)
  return <>
    {moved}
    <TodayHabits a={a} phone say={say} go={go} open={onHab} chips />
    <DayLine a={a} onWhole={onWhole} />
    {quiet ? null : <CalLine a={a} say={say} login={login} />}<Asks a={a} login={login} />{login.ui}
    {days.length ? <div className="td-days">{days.map((e) => <button key={e.id} className="el" onClick={(v) => ev.show(a, { k: 'ev', e, day: a.d.day }, v.currentTarget)}>{e.title}</button>)}</div> : null}{ev.ui}
    {groups}
    {left.length ? <section className="wg" data-g="t-loose"><GroupHd name="오늘 할 것" n={left.length} />{left.map(row)}</section> : busy ? null : <section className="pt-now none" data-now="empty">
      <h3>{fin.length ? '오늘 할 일을 다 했어요' : '오늘 할 일을 골라 볼까요?'}</h3>
      {picks.length ? <p>{fin.length ? '더 하고 싶다면 날짜가 가까운 일부터 골라 보세요.' : '마감과 날짜가 가까운 일부터 골랐어요.'}</p> : null}
      {picks.map((t) => <div key={keyOf(t)} className="pk" data-id={keyOf(t)}><button className="t" onClick={() => onEdit(keyOf(t))}><span className="n">{plainTitle(t.title)}</span><span className="m">{t.sched && t.sched !== d.day ? <span>{t.sched < d.day ? `${md(t.sched)}에 하려던 일` : dayWord(t.sched, d.day)}</span> : null}<span className="f el">{nameOf(t)}</span><Due due={t.due} /></span></button><button className="btn" onClick={() => void x.toDay(t, d.day)}>오늘로</button></div>)}
      <button className="btn ghost pl-go" onClick={onPlan}>모든 일에서 고르기</button>
    </section>}
    {after}
    <div className="pt-ls">
      {late ? <Line icon="cal" name="밀린 일 하나씩 정하기" n={`${late}건`} hot onClick={onTidy} /> : null}
      {fin.length ? <Line icon="check" name="오늘 끝낸 일" n={`${fin.length}건`} open={done} onClick={() => setDone(!done)}>{fin.map(row)}</Line> : null}
      {habits.length ? null : <Line icon="task" name="습관 더하기" onClick={onHab} />}
      {proposals.length ? <Line icon="chat" name="봇이 제안한 할 일" n={`${proposals.length}건`} open={pro === '1'} onClick={() => setPro(pro === '1' ? '0' : '1')}><Proposals a={a} /></Line> : null}
      <Line icon="doc" name={peek ? `오늘 노트 · ${peek}` : '오늘 노트'} onClick={onNote} />
    </div>
  </>
}

// ───────── 계획 ─────────
/** 쌓인 일이 몇 건인지와 «하나씩 정리» */
export function TidyBox({ x, onTidy }: { x: Ctx; onTidy: () => void }) {
  const l = tidyList(x.d.todos, x.d.day), late = l.filter((t) => isLate(t, x.d.day)).length, inbox = l.length - late; if (!l.length) return null
  return <div className="pt-sort"><span className="b"><b>정리할 일 {l.length}건</b><span>{[inbox ? `프로젝트 없음 ${inbox}건` : '', late ? `밀린 일 ${late}건` : ''].filter(Boolean).join(', ')}</span></span><button className="btn primary" data-tidy onClick={onTidy}>하나씩 정리</button></div>
}
/** 묶음 머리 — 폴더는 접힌 채로도 이름 · 개수 · 가장 가까운 날이 보인다 */
export function PhoneHead({ g, on, fixed, x, toggle, go, onSec }: { g: PlanGroup; on: boolean; fixed: boolean; x: Ctx; toggle: () => void; go: () => void; onSec?: () => void }) {
  const { s } = useStore(), [more, setMore] = useState<Anchor | null>(null), bot = g.botId ? s.bots.find((b) => b.id === g.botId) : undefined, fold = g.kind === 'folder', due = bot ? botDueChip(bot) : null, next = fold && g.botId ? nextIn(x.d.todos, g.botId, x.d.day) : undefined
  return <div className={`pl-gh pt-gh ${fold ? 'fo' : ''}`}>
    <button className="t" onClick={toggle} disabled={fixed} aria-expanded={on}>{fold ? <Icon n={on ? 'chevd' : 'chev'} size={12} /> : null}{fold ? <FolderBot color={bot?.color ?? '#8a8a8a'} size={20} mood="idle" mono /> : null}<b className="el">{g.title}</b><span>{g.rows.length}</span><span className="sp" />{due ? <span className={`due ${due.tone}`}>{due.text}</span> : next ? <span className="due">{dayShort(next, x.d.day)}</span> : null}{fold ? null : <Icon n={on ? 'chevd' : 'chev'} size={12} />}</button>
    {fold || onSec ? <button className="ib" aria-label={`«${g.title}» 더 보기`} aria-haspopup="menu" onClick={(e) => setMore(anchorOf(e.currentTarget, { right: true }))}><Icon n="more" size={18} /></button> : null}
    {more ? <Float at={more} onClose={() => setMore(null)} className="menu tkd-m" width={200} sheet={g.title}>
      {fold ? <button onClick={() => { setMore(null); go() }}><Icon n="folder" size={18} />폴더 열기</button> : null}
      {onSec ? <button onClick={() => { setMore(null); onSec() }}><Icon n="plus" size={18} />섹션 추가</button> : null}</Float> : null}
  </div>
}

// ───────── 하나씩 정리 ─────────
interface Step { act: string; /** 하기 앞의 자리 */ keys: string[]; i: number; undo: boolean; /** 자리를 옮기지 않은 일(밀린 일의 폴더 바꾸기) — 세지 않는다 */ stay?: boolean }
interface TidyAt { keys: string[]; i: number; hist: Step[] }
/** 맡기고 대화로 건너갔다 돌아오면 다음 건부터 잇는다 — 화면이 사라져도 남게 부품 밖에 둔다 */
let kept: TidyAt | null = null
/** 대화에서 돌아와 다시 열 것이 할 일 하나가 아니라 정리 화면임을 알리는 열쇠 */
export const TIDY = 'tidy'
const SKIP = '건너뜀'
/**
 * 쌓인 일은 하나씩 정한다 — 밀린 일 먼저, 그다음 인박스. 한 건을 크게 보여 주고, 고르면 다음 것이 온다.
 * 🔴 여섯 단추는 같은 색이다. «오늘» 만 눈에 띄면 모든 일이 오늘로 몰린다.
 */
export function Tidy({ x, only, back, close, onToday }: { x: Ctx; /** 밀린 일만 */ only?: 'late'; /** 대화에서 돌아왔다 — 하던 데서 잇는다 */ back?: boolean; close: () => void; onToday: () => void }) {
  const { d } = x, g = useGive(), [st, setSt] = useState<TidyAt>(() => (back && kept) || { keys: tidyList(d.todos, d.day, only).map(keyOf), i: 0, hist: [] }), [busy, setBusy] = useState(false), [pop, setPop] = useState<{ k: 'day' | 'folder'; at: Anchor } | null>(null), [hold, setHold] = useState(''), seen = useRef(new Map<string, TaskRow>())
  const bye = () => { kept = null; close() }, edge = useSwipeClose(bye); useEsc(bye)
  const find = (k: string) => { const t = d.todos.find((v) => keyOf(v) === k && !v.done); return t && (isLate(t, d.day) || (t.botId === INBOX_ID && bucketOf(t, d.day) === 'any')) ? t : hold === k ? seen.current.get(k) : undefined }
  let at = st.i; while (at < st.keys.length && !find(st.keys[at])) at++
  const t = at < st.keys.length ? find(st.keys[at]) : undefined; if (t) seen.current.set(keyOf(t), t)
  const late = t ? isLate(t, d.day) : false, n = st.keys.length
  const next = (act: string, undo: boolean): TidyAt => ({ ...st, i: at + 1, hist: [...st.hist.map((h) => ({ ...h, undo: false })), { act, undo, keys: st.keys, i: at }] })
  const step = async (act: string, f: () => Promise<boolean>) => { if (busy) return; setPop(null); setBusy(true); const r = await f(); setBusy(false); if (r) { setHold(''); setSt(next(act, true)) } }
  /** 폴더 — 인박스의 일은 제자리를 찾은 것이니 다음으로. 밀린 일은 아직 날이 안 정해졌으니 그대로 묻는다 */
  const folder = (id: string) => { if (!t) return; if (!late) { void step('프로젝트로', () => x.assign(t, id)); return } setPop(null); setBusy(true); void x.assign(t, id).then((r) => { setBusy(false); if (r) setSt({ ...next('프로젝트', true), i: at, keys: st.keys.map((k, i) => (i === at ? keyOf({ botId: id, title: t.title }) : k)), hist: [...next('프로젝트', true).hist.slice(0, -1), { act: '폴더', undo: true, keys: st.keys, i: at, stay: true }] }) }) }
  const top = st.hist[st.hist.length - 1], can = !!top && (top.act === SKIP || top.undo)
  const undo = () => { if (!top || !can) return; if (top.act !== SKIP) x.c.undo(); setHold(top.keys[top.i]); setSt({ keys: top.keys, i: top.i, hist: st.hist.slice(0, -1) }) }
  const give = (el: HTMLElement) => { if (t) g?.give(t, el, { after: () => { const v = next('맡김', false); kept = v; setHold(''); setSt(v) } }) }
  const sums = [...st.hist.filter((h) => !h.stay && h.act !== SKIP).reduce((m, h) => m.set(h.act, (m.get(h.act) ?? 0) + 1), new Map<string, number>())], made = sums.reduce((m, [, k]) => m + k, 0)
  const b = (name: string, on: (e: React.MouseEvent<HTMLElement>) => void) => <button className="btn" disabled={busy} onClick={on}>{name}</button>
  return createPortal(<div className="pt-tidy ph-layer" role="dialog" aria-label="하나씩 정리" {...edge}>
    <div className="hd"><button className="tk-back" onClick={bye}><Icon n="x" size={16} />{t ? '그만하기' : '닫기'}</button><span className="sp" />{t ? <span className="c">{at + 1} / {n}</span> : null}</div>
    <div className="pg" role="progressbar" aria-valuemin={0} aria-valuemax={n} aria-valuenow={t ? at : n}><i style={{ width: `${(t ? at / Math.max(1, n) : 1) * 100}%` }} /></div>
    {t ? <><div className="cd" key={`${at}${st.keys[at]}`}><h2>{plainTitle(t.title)}</h2><p>{tidyWhy(t, d.day, dueText)}</p><span className="m">{late ? <span>{nameOf(t)}</span> : null}{hasMin(t.desc) ? <span>{minText(t.min)}</span> : null}<Due due={t.due} /></span>{t.memo ? <p className="mm">{t.memo}</p> : null}</div>
      <div className="dc">{b('오늘', () => void step('오늘로', () => x.toDay(t, d.day)))}{b('내일', () => void step('내일로', () => x.toDay(t, nextDay(d.day))))}{b('다른 날', (e) => setPop({ k: 'day', at: anchorOf(e.currentTarget) }))}{b('프로젝트', (e) => setPop({ k: 'folder', at: anchorOf(e.currentTarget) }))}{b('언젠가', () => void step('언젠가로', () => x.someday(t)))}{b('맡기기', (e) => give(e.currentTarget))}
        <button className="btn ghost" disabled={!can || busy} onClick={undo}>되돌리기</button><button className="btn ghost" disabled={busy} onClick={() => void step('끝냄', () => x.done(t))}>이미 했어요</button><button className="btn ghost" disabled={busy} onClick={() => { setHold(''); setSt(next(SKIP, false)) }}>건너뛰기</button></div></>
      : <div className="ed"><h2>{made ? `${made}건을 정했어요` : '정할 일을 다 봤어요'}</h2>{sums.map(([k, v]) => <div key={k} className="pt-l"><span>{k}</span><small>{v}건</small></div>)}<div className="a"><button className="btn primary" onClick={() => { kept = null; onToday() }}>오늘 할 일 보기</button>{can ? <button className="btn" onClick={undo}>되돌리기</button> : null}</div></div>}
    {pop && t ? pop.k === 'day' ? <DayPop at={pop.at} day={d.day} title="언제 할까요?" none={false} onClose={() => setPop(null)} onPick={(k) => { if (k) void step(k === d.day ? '오늘로' : k === nextDay(d.day) ? '내일로' : '다른 날로', () => x.toDay(t, k)) }} />
      : <FolderPop at={pop.at} inbox={t.botId !== INBOX_ID} onClose={() => setPop(null)} onPick={folder} /> : null}
  </div>, document.body)
}
