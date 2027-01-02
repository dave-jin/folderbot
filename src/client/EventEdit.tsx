import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from './api'
import { errText } from './errText'
import { useEsc } from './esc'
import { useSwipeClose } from './swipeClose'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Modal, Seg } from './Modal'
import { Dot, calName, canOpen, tint, whyNot } from './GCal'
import { DayPop, FolderPop, minText, whenText, type Acts } from './dayParts'
import { INBOX_ID, addDays, hm, toMin, type CalEvent, type CalInfo } from '../core/day'
import { dueText } from '../core/due'
import { EV_STATE, MAIL_RE, alarmText, daysBetween, type EvAlarm, type EvDetail, type EvForm, type EvPerson, type EvScope, type EvState, type FoundPerson, type PeopleFound } from '../core/event'
import { commonRules, formatRule, parseRule, ruleText, wdOf, type Freq, type Repeat } from '../core/repeat'

/**
 * 일정 하나를 만들고 고치는 창 (EV · 2026-12-26 · 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-26_캘린더-반복-재배치-시안`)
 *
 * - 맥은 누른 칸 옆에 뜨고 폰은 아래에서 올라온다. 새로 만들 때는 위에서 할 일과 일정 가운데 고른다.
 * - 저장 단추가 있다(할 일 상세와 다르다) — 구글에 바로 적히고 남에게 메일이 갈 수 있어서, 다 고친 뒤 한 번에 보낸다.
 * - 반복이면 어디까지 바꿀지, 사람이 있으면 메일을 보낼지 묻는다. **초대 메일은 여기서 받는 사람을 보고 누를 때만 나간다.**
 * - 남이 연 일정은 내 답(참석 · 미정 · 불참)만 바꾼다.
 */
const DAY = 1440
const hhmm = (m: number) => `${String(Math.floor((m % DAY) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** 만들려는 칸 — 시간표에 흐리게 서 있다 */
export interface Make { day: string; at: number; min: number; allDay?: boolean; title?: string; task?: boolean; /** 캘린더별 보기에서 누른 열 */ cal?: string }
/** 창이 여는 것 — 있는 일정(끌어 옮겼으면 `to`)이거나 새로 만들 칸 */
export type EvOpen = { k: 'ev'; e: CalEvent; day: string; to?: { day: string; at: number; min: number } } | { k: 'new'; m: Make }
/** 여기서 일정을 만들 수 있는가 — 구글에 직접 이었고, 이 맥이 쓰는 맥이고, 로그인이 살아 있을 때 */
export const canMake = (cal: Omit<Acts['d']['cal'], 'events'>): boolean => cal.via === 'google' && !cal.by && !cal.login?.need && !!cal.cals?.some((c) => c.write)

/** 화면마다 창 하나 — 시간표 · 한 달 · 폰의 세 시간이 같은 것을 부른다 */
export interface EvCtl { show: (a: Acts, open: EvOpen, by?: HTMLElement | null) => void; /** 만드는 중인 칸 */ draft: Make | null; /** 옮긴 뒤 묻는 중인 일정 */ going: { id: string; title: string; day: string; at: number; min: number } | null; ui: ReactNode }
export function useEvent(phone?: boolean, mine?: { id: string; name: string }): EvCtl {
  const [w, setW] = useState<{ a: Acts; open: EvOpen; by?: HTMLElement | null; n: number } | null>(null), [draft, setDraft] = useState<Make | null>(null), cur = useRef(w); cur.current = w
  const close = () => { setW(null); setDraft(null) }
  return {
    show: (a, open, by) => { setDraft(open.k === 'new' ? open.m : null); setW({ a, open, by, n: Date.now() }) }, draft,
    going: w?.open.k === 'ev' && w.open.to ? { ...w.open.to, id: w.open.e.id, title: w.open.e.title } : null,
    ui: w ? <EventWindow key={w.n} a={w.a} open={w.open} by={w.by} phone={phone} mine={mine} close={close} onDraft={setDraft} /> : null
  }
}

interface Form extends EvForm { endDay: string; endAt: number }
const split = (f: Pick<EvForm, 'day' | 'at' | 'min' | 'allDay'>): Pick<Form, 'endDay' | 'endAt'> => {
  if (f.allDay) return { endDay: addDays(f.day, Math.max(1, Math.round(f.min / DAY)) - 1), endAt: 0 }
  const e = f.at + f.min; return e === DAY ? { endDay: f.day, endAt: 0 } : { endDay: addDays(f.day, Math.floor(e / DAY)), endAt: e % DAY }
}
/** 두 때에서 길이 — 끝이 앞서면 0 보다 작다. 같은 날 0:00 은 그날 밤 24:00 이다 */
const spanOf = (f: Form): number => { const d = daysBetween(f.day, f.endDay); if (f.allDay) return (d + 1) * DAY; return d * DAY + f.endAt - f.at + (d === 0 && f.endAt === 0 ? DAY : 0) }
const formOf = (v: EvDetail): Form => ({ title: v.title, day: v.day, at: v.at, min: v.min, allDay: v.allDay, rule: v.rule, place: v.place, alarm: v.alarm, people: v.people.filter((p) => !p.me && !p.org).map(({ mail, name }) => ({ mail, ...(name ? { name } : {}) })), meet: v.meet, desc: v.desc, ...split(v) })
const mails = (l: { mail: string }[]) => l.map((p) => p.mail.toLowerCase()).sort().join('|')
/** 고친 칸만 */
function changed(f: Form, was: Form): Partial<EvForm> {
  const min = spanOf(f), o: Partial<EvForm> = {}
  if (f.title.trim() !== was.title.trim()) o.title = f.title.trim()
  if (f.day !== was.day || f.at !== was.at || min !== was.min || f.allDay !== was.allDay) Object.assign(o, { day: f.day, at: f.allDay ? 0 : f.at, min, allDay: f.allDay })
  for (const k of ['rule', 'place', 'alarm', 'meet', 'desc'] as const) if (f[k] !== was[k]) Object.assign(o, { [k]: f[k] })
  if (mails(f.people) !== mails(was.people)) o.people = f.people
  return o
}

const W = 400
/** 누른 칸 왼쪽, 좁으면 오른쪽, 둘 다 좁으면 가운데 */
const placeBy = (el: Element | null | undefined): Anchor => {
  const H = window.innerHeight, low = Math.max(8, H - 620); if (!el) return { x: Math.max(8, (window.innerWidth - W) / 2), y: Math.min(96, low) }
  const r = el.getBoundingClientRect(), l = r.left - W - 12
  return { x: l >= 8 ? l : r.right + 10 + W <= window.innerWidth - 8 ? r.right + 10 : Math.max(8, (window.innerWidth - W) / 2), y: Math.max(8, Math.min(r.top - 40, low)) }
}

type Ask = { title: string; body: string; list?: { name: string; mail: string; note?: string }[]; opts: { t: string; main?: boolean; go: () => void }[]; no?: string }

export function EventWindow({ a, open, by, phone, mine, close, onDraft }: {
  a: Acts; open: EvOpen; by?: HTMLElement | null; phone?: boolean
  /** 폴더 화면이면 그 폴더 — 새 할 일이 거기로 간다 */
  mine?: { id: string; name: string }
  close: () => void
  /** 새로 만드는 동안 시간표의 칸이 따라온다 */
  onDraft?: (m: Make) => void
}) {
  const { cal } = a.d, nw = open.k === 'new', ev = open.k === 'ev' ? open.e : null, evs = canMake(cal), drag = open.k === 'ev' && !!open.to
  // 떠 있는 창의 그릇은 그린 뒤에야 문서에 붙는다 — autoFocus 로는 글쇠가 안 간다
  const nmRef = useRef<HTMLInputElement>(null); useEffect(() => { if (!nw || phone) return; const t = window.setTimeout(() => nmRef.current?.focus(), 0); return () => window.clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const cals = (cal.cals ?? []).filter((c) => c.write), first = open.k === 'new' && open.m.cal && cals.some((c) => c.id === open.m.cal) ? open.m.cal : cals.find((c) => c.primary)?.id ?? cals[0]?.id ?? ''
  const start = (): Form => { const w = open.k === 'new' ? { day: open.m.day, at: open.m.at, min: open.m.min, allDay: !!open.m.allDay } : { day: open.day, at: open.e.from, min: open.e.to - open.e.from, allDay: !!open.e.allDay }; return { title: open.k === 'new' ? open.m.title ?? '' : open.e.title, ...w, rule: null, place: '', alarm: 'cal', people: [], meet: false, desc: '', ...split(w) } }
  const [f, setF] = useState<Form>(start), [task, setTask] = useState(nw && (!evs || !!open.m.task)), [into, setInto] = useState(first), [folder, setFolder] = useState(mine ?? { id: INBOX_ID, name: '프로젝트 없음' }), [due, setDue] = useState<string | undefined>()
  const [v, setV] = useState<EvDetail | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState<Ask | null>(null), [find, setFind] = useState(false)
  const [pop, setPop] = useState<{ k: 'day' | 'end' | 'due' | 'rep' | 'alarm' | 'cal' | 'folder'; at: Anchor } | null>(null), [at, setAt] = useState<Anchor | null>(null)
  const was = useRef<Form>(f), touched = useRef(false), shutRef = useRef(false), box = useRef<HTMLFormElement>(null)
  const set = (p: Partial<Form>) => { touched.current = true; setF((o) => ({ ...o, ...p })) }
  useLayoutEffect(() => { if (!phone) setAt(placeBy(by?.isConnected ? by : document.querySelector('.td-grid .blk.draft, .tg-ad .draft'))) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── 있는 일정 읽기 ──
  const can = !!ev && canOpen(ev, cal)
  const load = async (): Promise<EvDetail | null> => { if (!ev) return null; try { const r = await api<EvDetail>(`/today/event?cal=${encodeURIComponent(ev.cal!)}&id=${encodeURIComponent(ev.id)}`); if (shutRef.current) return null; setV(r); const b = formOf(r); was.current = b; if (!touched.current) setF(b); return r } catch (e) { if (!shutRef.current) setErr(errText('일정을 못 읽었어요', e)); return null } }
  useEffect(() => {
    shutRef.current = false
    if (can) void load().then((r) => {
      if (shutRef.current || open.k !== 'ev' || !open.to) return
      if (!r) { a.say('일정을 못 읽어서 옮기지 않았어요'); close(); return }
      const b = formOf(r), to = { ...b, ...open.to, allDay: false }, n = { ...to, ...split(to) }; setF(n); send(n, r)
    })
    return () => { shutRef.current = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const live = nw ? JSON.stringify([f.day, f.at, spanOf(f), f.allDay, f.title, task]) : ''
  useEffect(() => { if (nw) onDraft?.({ day: f.day, at: f.at, min: Math.max(15, spanOf(f)), allDay: f.allDay && !task, title: f.title, task }) }, [live]) // eslint-disable-line react-hooks/exhaustive-deps

  const min = spanOf(f), diff = v ? changed(f, was.current) : {}, any = nw ? !!(f.title.trim() || f.place || f.desc || f.people.length) : Object.keys(diff).length > 0
  const past = task && f.day < a.today, bad = min <= 0 ? '끝이 시작보다 늦어야 해요' : past ? '지난 날에는 할 일을 만들 수 없어요' : task && min > 600 ? '할 일은 10시간까지 잡을 수 있어요' : ''
  const ok = !!f.title.trim() && !bad && !busy && (nw || any)

  // ── 보내기 ──
  const done = (msg: string, key: string | undefined, back?: () => Promise<unknown>) => { if (key || back) a.c.did(msg, back ?? (() => a.c.act({ act: 'ev-undo', key }))); else a.say(msg) }
  const post = async (body: Record<string, unknown>, msg: string, back?: (key: string) => () => Promise<unknown>) => {
    setAsk(null); setBusy(true); let r: { note: string; key?: string } | null = null
    await a.c.during((async () => { r = await a.c.act(body); if (r) done(msg, r.key, back && r.key ? back(r.key) : undefined); return !!r })())
    if (r || drag) { close(); return }   // 끌어 옮긴 것은 못 보냈으면 제자리로 돌아간다
    if (!shutRef.current) { setBusy(false); if (ev) void load() }
  }
  const cut = () => { if (drag) close(); else setAsk(null) }
  /** 반복이면 어디까지, 사람이 있으면 메일 — 하나씩 묻는다 */
  const send = (n: Form, d: EvDetail | null, scope?: EvScope, mail?: boolean) => {
    const title = n.title.trim()
    if (!d) {
      if (n.people.length && mail === undefined) { setAsk(mailAsk(title, n.people, [], '만들기', (m) => send(n, d, scope, m))); return }
      const to = { title, day: n.day, at: n.allDay ? 0 : n.at, min: spanOf(n), allDay: n.allDay, alarm: n.alarm, ...(n.rule ? { rule: n.rule } : {}), ...(n.place.trim() ? { place: n.place } : {}), ...(n.desc.trim() ? { desc: n.desc } : {}), ...(n.people.length ? { people: n.people, meet: n.meet } : {}) }
      void post({ act: 'ev-new', cal: into, to, mail: !!mail }, `${mail ? '초대를 보냈어요' : '넣었어요'} — ${title}${n.rule ? ` · ${ruleText(n.rule, true)}` : ''}`); return
    }
    const to = changed(n, was.current), keys = Object.keys(to); if (!keys.length) { close(); return }
    if (d.rep && scope === undefined) { setAsk({ title: '반복 일정이에요', body: phone ? `«${title}» 를 어디까지 바꿀까요?` : '어디까지 바꿀까요?', opts: (to.rule !== undefined ? AFTER : SCOPES).map(([k, t]) => ({ t, go: () => send(n, d, k, mail) })) }); return }
    const gone = was.current.people.filter((p) => !n.people.some((q) => q.mail.toLowerCase() === p.mail.toLowerCase()))
    if ((n.people.length || gone.length) && !keys.every((k) => k === 'alarm') && mail === undefined) { setAsk(mailAsk(title, n.people, gone, '저장', (m) => send(n, d, scope, m))); return }
    void post({ act: 'ev-save', cal: d.cal, id: d.id, etag: d.etag, to, scope: scope ?? 'one', mail: !!mail }, mail ? `저장하고 알렸어요 — ${title}` : drag ? `«${title}» 을 ${whenText(n.day, n.at, a.today)} 로 옮겼어요` : '저장했어요')
  }
  const makeTask = () => post({ act: 'new', botId: folder.id, to: { title: f.title, day: f.day, at: f.at, min, ...(due ? { due } : {}), ...(f.rule ? { rule: f.rule } : {}), ...(f.desc.trim() ? { body: f.desc } : {}) } }, `넣었어요 — ${f.title.trim()}${f.rule ? ` · ${ruleText(f.rule, true)}` : ''}`, (k) => { const [botId, line, title] = k.split('\n'); return () => a.c.act({ act: 'delete', botId, line: Number(line), title }) })
  const save = () => { if (!ok) return; if (task) void makeTask(); else send(f, v) }
  const drop = (scope?: EvScope, mail?: boolean) => {
    if (!v) return; const to = was.current.people
    if (v.rep && scope === undefined) { setAsk({ title: '반복 일정이에요', body: '어디까지 지울까요?', opts: SCOPES.map(([k, t]) => ({ t, go: () => drop(k, mail) })) }); return }
    if (to.length && mail === undefined) { setAsk({ title: '취소 메일을 보낼까요?', body: `«${v.title}» 을 지운다고 아래 사람에게 알려요.`, list: to.map((p) => ({ name: p.name ?? p.mail, mail: p.name ? p.mail : '' })), opts: [{ t: '메일 보내고 지우기', main: true, go: () => drop(scope, true) }, { t: '메일 없이 지우기', go: () => drop(scope, false) }] }); return }
    void post({ act: 'ev-del', cal: v.cal, id: v.id, etag: v.etag, scope: scope ?? 'one', mail: !!mail }, mail ? '지우고 알렸어요' : `«${v.title}» 을 구글에서 지웠어요`)
  }
  const answer = (state: EvState, scope?: EvScope) => {
    if (!v || busy) return
    if (v.rep && scope === undefined) { setAsk({ title: '반복 일정이에요', body: `어디까지 «${EV_STATE[state]}» 으로 답할까요?`, opts: [SCOPES[0], SCOPES[2]].map(([k, t]) => ({ t, go: () => answer(state, k) })) }); return }
    void post({ act: 'ev-answer', cal: v.cal, id: v.id, state, scope: scope ?? 'one' }, `${EV_STATE[state]}으로 답했어요`)
  }
  /** 고치던 것이 있으면 닫기 전에 한 번 묻는다 */
  const leave = () => { if (busy || ask || pop || find) return; if (!touched.current || !any) { close(); return } setAsk({ title: nw ? '적던 것을 버릴까요?' : '고친 것을 버릴까요?', body: '저장하지 않은 내용이 사라져요.', opts: [{ t: '버리기', go: close }], no: '계속 적기' }) }

  const asks = ask ? <Choose q={ask} phone={phone} no={cut} /> : null
  if (drag) return asks
  // ── 볼 수만 있는 것 · 초대받은 것 ──
  const c = cal.cals?.find((x) => x.id === (ev ? ev.cal : into)), url = v?.url ?? ev?.url
  const link = url ? <a className="ib" href={url} target="_blank" rel="noreferrer" title="구글 캘린더에서 열기" aria-label="구글 캘린더에서 열기"><Icon n="open" size={phone ? 18 : 14} /></a> : null
  const src = <span className="src"><Dot c={c} /><span className="el">{v?.by ? `${v.by} 님이 초대했어요` : c ? calName(c) : '구글 캘린더'}</span></span>
  const look = !nw && (!can || !v || !!v.by || !!v.lock)
  const kinds = nw && evs ? <Seg label="무엇을 만들지" value={task ? 't' : 'e'} options={[['t', '할 일'], ['e', '일정']] as const} onChange={(k) => { setTask(k === 't'); if (k === 't' && f.allDay) set({ allDay: false, at: 540, min: 60, endDay: f.day, endAt: 600 }) }} /> : null
  const icon = phone ? 18 : 14, row = (n: Parameters<typeof Icon>[0]['n'], body: ReactNode, cls = '') => <div className={`ev-f ${cls}`}><Icon n={n} size={icon} /><div className="v">{body}</div></div>
  const chip = (k: NonNullable<typeof pop>['k'], t: ReactNode, label: string) => <button type="button" className="ev-c" aria-haspopup="menu" aria-label={label} onClick={(e) => setPop({ k, at: anchorOf(e.currentTarget) })}>{t}</button>
  const sw = (on: boolean, label: string, flip: () => void) => <><span className="lbl">{label}</span><button type="button" className="ev-sw" role="switch" aria-checked={on} aria-label={label} onClick={flip} /></>
  const dayT = (k: string) => (k.slice(0, 4) === a.today.slice(0, 4) ? '' : `${k.slice(0, 4)}년 `) + `${Number(k.slice(5, 7))}월 ${Number(k.slice(8))}일 ${'일월화수목금토'[wdOf(k)]}`
  const time = (label: string, m: number, put: (m: number) => void) => { const el = <input type="time" className={phone ? undefined : 'ev-c'} value={hhmm(m)} aria-label={label} onChange={(e) => { const n = toMin(e.target.value); if (n !== undefined) put(n) }} />; return phone ? <label className="ev-c tm">{hm(m)}{el}</label> : el }
  /** 시작을 옮기면 끝도 같은 길이로 따라온다 */
  const from = (day: string, t: number) => { const m = Math.max(5, min); set({ day, at: t, ...split({ day, at: t, min: m, allDay: f.allDay }) }) }
  const alarms: EvAlarm[] = ['cal', null, 0, 5, 10, 30, 60, DAY]; if (!alarms.includes(f.alarm)) alarms.push(f.alarm)
  const repText = f.rule ? ruleText(f.rule, true) : v?.odd ? '구글에서 정한 반복' : '반복 안 함'

  const body = look ? <div className="ev-look">
    <b className="tt">{v?.title ?? ev!.title}</b>
    {row('cal', <span className="num">{v ? wordsOf(v, a.today) : ev!.allDay ? `${whenText(f.day, undefined, a.today)} 하루 종일` : `${dayT(f.day)} ${hm(ev!.from)}–${hm(ev!.to)}`}</span>)}
    {v?.rep ? row('loop', <span>{v.odd ? '구글에서 정한 반복' : ruleText(v.rule, true)}</span>) : null}
    {v?.place ? row('place', <Words t={v.place} />) : null}
    {v?.meetUrl ? row('chat', <a href={v.meetUrl} target="_blank" rel="noreferrer">화상 회의 들어가기</a>) : null}
    {v?.people.length ? <People list={v.people} /> : null}
    {v?.desc ? row('text', <Words t={v.desc} />, 'top') : null}
    {v?.by ? <div className="ev-ans" role="group" aria-label="내 답">{(['yes', 'maybe', 'no'] as const).map((s) => <button key={s} type="button" className={`btn ${v.mine === s ? 'primary' : ''}`} aria-pressed={v.mine === s} disabled={busy || !can} onClick={() => answer(s)}>{EV_STATE[s]}</button>)}</div>
      : can && !v ? <span className="why">{err || '읽는 중…'}</span> : <span className="why">{v?.lock ?? whyNot(ev!, cal)}{cal.by || !ev!.cal || cal.login?.need ? '' : ' — 여기서는 볼 수만 있어요'}</span>}
  </div> : <>
    <input className="nm" value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder={task ? '할 일 이름' : '일정 이름'} aria-label={task ? '할 일 이름' : '일정 이름'} ref={nmRef} />
    {row('cal', <>{chip('day', dayT(f.day), '날짜')}{f.allDay ? <><span className="lbl">–</span>{chip('end', dayT(f.endDay), '끝나는 날')}</> : <>{time('시작', f.at, (t) => from(f.day, t))}<span className="lbl">–</span>{f.endDay !== f.day ? chip('end', dayT(f.endDay), '끝나는 날') : null}{time('끝', f.endAt, (t) => set({ endAt: t }))}{min > 0 && min < DAY ? <span className="lbl len">{minText(min)}</span> : null}</>}</>)}
    {bad ? <span className="why bad" role="alert">{bad}</span> : null}
    {task ? null : row('clock', sw(f.allDay, '하루 종일', () => { const on = !f.allDay, w = on ? { allDay: true, at: 0, min: DAY } : { allDay: false, at: was.current.allDay || !was.current.at ? 600 : was.current.at, min: was.current.allDay ? 60 : Math.min(DAY - 1, was.current.min) }; set({ ...w, ...split({ day: f.day, ...w }) }) }))}
    {row('loop', chip('rep', repText, '반복'))}
    {task ? <>{row('folder', chip('folder', folder.name, '넣을 폴더'))}{row('flag', chip('due', due ? `${dueText(due)} 마감` : '마감 없음', '마감'))}</> : <>
      {row('place', <><input type="text" value={f.place} onChange={(e) => set({ place: e.target.value })} placeholder="장소나 링크" aria-label="장소나 링크" />{/^https:\/\/\S+$/.test(f.place.trim()) ? <a className="ib" href={f.place.trim()} target="_blank" rel="noreferrer" title="링크 열기" aria-label="링크 열기"><Icon n="open" size={icon} /></a> : null}</>)}
      {row('bell', chip('alarm', alarmText(f.alarm), '알림'))}
      {nw ? row('folder', chip('cal', <><Dot c={c} />{c ? calName(c) : '캘린더'}</>, '캘린더')) : null}
      {phone ? row('people', <button type="button" className="ev-go" onClick={() => setFind(true)}><span className="lbl">사람 초대{f.people.length ? ` ${f.people.length}` : ''}</span><Icon n="chev" size={14} /></button>) : <Finder have={f.people} onPick={(p) => set({ people: [...f.people, p] })} />}
      {f.people.length ? <People list={f.people.map((p) => v?.people.find((q) => q.mail.toLowerCase() === p.mail.toLowerCase()) ?? p)} onDrop={(m) => set({ people: f.people.filter((p) => p.mail !== m) })} /> : null}
      {f.people.length || f.meet ? row('chat', <>{sw(f.meet, '화상 회의 링크', () => set({ meet: !f.meet }))}</>) : null}
      {v?.meetUrl && f.meet ? <a className="ev-meet" href={v.meetUrl} target="_blank" rel="noreferrer">화상 회의 들어가기</a> : null}
    </>}
    {row('text', <Grow value={f.desc} set={(desc) => set({ desc })} hint={task ? '내용이나 링크' : '설명'} />, 'top')}
  </>
  const trash = look || nw ? null : <button type="button" className="ib" disabled={busy} onClick={() => drop()} title="일정 지우기" aria-label="일정 지우기"><Icon n="trash" size={icon} /></button>
  const feet = look ? null : <><button type="button" className="btn" onClick={leave}>취소</button><button type="submit" className="btn primary" disabled={!ok}>{busy ? '보내는 중' : nw ? '만들기' : '저장'}</button></>
  const pops = !pop ? null : pop.k === 'day' ? <DayPop at={pop.at} day={a.today} cur={f.day} past={!task} none={false} onClose={() => setPop(null)} onPick={(k) => { setPop(null); if (!k) return; const n = daysBetween(f.day, k); set({ day: k, endDay: addDays(f.endDay, n) }) }} />
    : pop.k === 'end' ? <DayPop at={pop.at} day={f.day} cur={f.endDay} none={false} onClose={() => setPop(null)} onPick={(k) => { setPop(null); if (k) set({ endDay: k }) }} />
      : pop.k === 'due' ? <DayPop at={pop.at} day={a.today} cur={due} past none={due ? '마감 빼기' : false} onClose={() => setPop(null)} onPick={(k) => { setPop(null); setDue(k ?? undefined) }} />
        : pop.k === 'folder' ? <FolderPop at={pop.at} inbox onClose={() => setPop(null)} onPick={(id, name) => { setPop(null); setFolder({ id, name }) }} />
          : pop.k === 'rep' ? <RepeatPop at={pop.at} phone={phone} day={f.day} rule={f.rule} onClose={() => setPop(null)} onPick={(rule) => { setPop(null); set({ rule }) }} />
            : <Float at={pop.at} onClose={() => setPop(null)} className="menu ev-pop" width={200}>{pop.k === 'alarm' ? alarms.map((x) => <button key={String(x)} type="button" role="menuitemradio" aria-checked={x === f.alarm} onClick={() => { setPop(null); set({ alarm: x }) }}><span className="el">{alarmText(x)}</span>{x === f.alarm ? <Icon n="check" size={12} /> : null}</button>) : cals.map((x: CalInfo) => <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === into} onClick={() => { setPop(null); setInto(x.id) }}><i className="gc-dot" style={tint(x)} /><span className="el">{calName(x)}</span>{x.id === into ? <Icon n="check" size={12} /> : null}</button>)}</Float>
  const onKey = (e: React.KeyboardEvent) => { if (e.key === 'Enter' && (e.nativeEvent.isComposing || (e.target as HTMLElement).tagName !== 'INPUT')) return; if (e.key === 'Enter' && !(e.target as HTMLElement).classList.contains('nm')) e.preventDefault() }
  const form = <form ref={box} className={`gc-ev ev-w ${phone ? 'ph' : ''}`} data-kind={nw ? 'new' : 'ev'} onSubmit={(e) => { e.preventDefault(); save() }} onKeyDown={onKey}>
    {phone ? null : <div className="hd">{kinds ?? (nw ? <span className="src">새 할 일</span> : src)}<span className="sp" />{link}{trash}<button type="button" className="ib" onClick={leave} title="닫기 ⎋" aria-label="닫기"><Icon n="x" size={14} /></button></div>}
    <div className="ev-b">{body}</div>{feet ? <div className="ev-ft"><span className="sp" />{feet}</div> : null}
  </form>
  return <>
    {phone ? <Modal size="s" cls="td-sheet ev-sheet" raw grip label={nw ? '새로 만들기' : '일정'} title={kinds ?? (nw ? '새 할 일' : src)} head={<>{link}{trash}</>} onClose={leave}>{form}</Modal> : at ? <Float at={at} by={by} keep onClose={leave} className="ev-float" width={W}>{form}</Float> : null}
    {pops}{asks}
    {find ? <FindSheet have={f.people} onPick={(p) => set({ people: [...f.people, p] })} onDrop={(m) => set({ people: f.people.filter((p) => p.mail !== m) })} close={() => setFind(false)} /> : null}
  </>
}
const SCOPES = [['one', '이 일정만'], ['after', '이 일정부터 뒤로'], ['all', '모든 일정']] as const
/** 반복 자체를 바꾸면 이 일정 하나만은 될 수 없다 */
const AFTER = SCOPES.slice(1)
const mailAsk = (title: string, to: { mail: string; name?: string }[], gone: { mail: string; name?: string }[], verb: string, go: (mail: boolean) => void): Ask => ({ title: '초대 메일을 보낼까요?', body: `«${title}» 을 아래 사람에게 알려요.`, list: [...to.map((p) => ({ name: p.name ?? p.mail, mail: p.name ? p.mail : '' })), ...gone.map((p) => ({ name: p.name ?? p.mail, mail: p.name ? p.mail : '', note: '뺀 사람' }))], opts: [{ t: `메일 보내고 ${verb}`, main: true, go: () => go(true) }, { t: `메일 없이 ${verb}`, go: () => go(false) }] })
const wordsOf = (v: EvDetail, today: string): string => { const e = split(v), d = (k: string) => whenText(k, undefined, today); return v.allDay ? `${d(v.day)}${e.endDay !== v.day ? ` – ${d(e.endDay)}` : ''} 하루 종일` : `${whenText(v.day, v.at, today)}–${e.endDay !== v.day ? `${dueText(e.endDay)} ` : ''}${v.min && !e.endAt && e.endDay === v.day ? '24:00' : hm(e.endAt)}` }

/** 글 속의 링크는 눌린다 */
function Words({ t }: { t: string }) { return <span className="wd">{t.split(/(https?:\/\/[^\s)<>]+)/).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noreferrer">{x}</a> : x))}</span> }
function Grow({ value, set, hint }: { value: string; set: (v: string) => void; hint: string }) {
  const el = useRef<HTMLTextAreaElement>(null); useEffect(() => { const e = el.current; if (e) { e.style.height = '0'; e.style.height = `${Math.min(180, e.scrollHeight)}px` } }, [value])
  return <textarea ref={el} rows={1} value={value} onChange={(e) => set(e.target.value)} placeholder={hint} aria-label={hint} />
}

// ───────── 묻기 ─────────
function Choose({ q, phone, no }: { q: Ask; phone?: boolean; no: () => void }) {
  // 🔴 맥의 일정 창은 body 에 뜬 메뉴 층이다 — 묻는 창도 body 에서 그 위에 선다. 안 그러면 «누구에게 메일이 가는지» 가 창 뒤에 가린다 (2026-12-26 캡처로 찾음)
  const box = <div className="ev-askw" onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}><Modal size="s" cls={`td-sheet ev-ask ${phone ? 'ph' : ''}`} title={q.title} onClose={no}>
    <p>{q.body}</p>{q.list?.length ? <div className="ls">{q.list.map((p, i) => <div key={i}><Face name={p.name} /><span className="el">{p.name} <small>{p.mail}</small></span>{p.note ? <span className="st">{p.note}</span> : null}</div>)}</div> : null}
    <div className="op">{q.opts.map((o) => <button key={o.t} type="button" className={`btn ${o.main ? 'primary' : ''}`} onClick={o.go}>{o.t}</button>)}<button type="button" className="btn ghost" onClick={no}>{q.no ?? '취소'}</button></div>
  </Modal></div>
  return phone ? box : createPortal(box, document.body)
}

// ───────── 반복 고르기 ─────────
const UNIT: Record<Freq, string> = { D: '일마다', W: '주마다', M: '달마다', Y: '년마다' }
export function RepeatPop({ at, phone, day, rule, onClose, onPick }: { at: Anchor; phone?: boolean; day: string; rule: string | null | undefined; onClose: () => void; onPick: (rule: string | null) => void }) {
  const common = commonRules(day), cur = rule ? parseRule(rule) : null, own = !!cur && !common.includes(formatRule(cur)), [more, setMore] = useState(!phone || own)
  const list = <>{[null, ...common].map((r) => <button key={r ?? ''} type="button" role="menuitemradio" aria-checked={(rule ?? null) === r} onClick={() => onPick(r)}><span className="el">{r ? ruleText(r, true) : '반복 안 함'}</span>{(rule ?? null) === r ? <Icon n="check" size={phone ? 18 : 12} /> : null}</button>)}
    {more ? <Custom day={day} cur={own ? cur : null} phone={phone} onPick={onPick} /> : <button type="button" onClick={() => setMore(true)}><span className="el">직접 정하기</span><Icon n="chev" size={14} /></button>}</>
  if (phone) return <Modal size="s" cls="td-sheet ev-rep ph" title="반복" onClose={onClose}>{list}</Modal>
  return <Float at={at} onClose={onClose} keep className="menu ev-pop ev-rep" width={248}>{list}</Float>
}
function Custom({ day, cur, phone, onPick }: { day: string; cur: Repeat | null; phone?: boolean; onPick: (rule: string) => void }) {
  const [f, setF] = useState<Freq>(cur?.f ?? 'W'), [n, setN] = useState(String(cur?.n ?? 2)), [days, setDays] = useState<number[]>(cur?.f === 'W' && cur.days?.length ? cur.days : [wdOf(day)])
  const [end, setEnd] = useState<'no' | 'day' | 'n'>(cur?.until ? 'day' : cur?.count ? 'n' : 'no'), [until, setUntil] = useState(cur?.until ?? addDays(day, 90)), [count, setCount] = useState(String(cur?.count ?? 10))
  const t = day.split('-').map(Number), k = Number(n), c = Number(count), ok = Number.isInteger(k) && k >= 1 && k <= 99 && (f !== 'W' || days.length > 0) && (end !== 'day' || until >= day) && (end !== 'n' || (Number.isInteger(c) && c >= 1 && c <= 999))
  const base: Repeat = f === 'W' ? { f, n: k, days: [...days].sort((x, y) => x - y) } : f === 'M' ? (cur?.f === 'M' && cur.nth ? { f, n: k, days: cur.days, nth: cur.nth } : { f, n: k, date: cur?.f === 'M' && cur.date ? cur.date : t[2] }) : f === 'Y' ? { f, n: k, month: cur?.f === 'Y' && cur.month ? cur.month : t[1], date: cur?.f === 'Y' && cur.date ? cur.date : t[2] } : { f, n: k }
  return <div className="cus"><b>직접 정하기</b>
    <div className="ln"><input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label="몇" /><select value={f} onChange={(e) => setF(e.target.value as Freq)} aria-label="단위">{(Object.keys(UNIT) as Freq[]).map((x) => <option key={x} value={x}>{UNIT[x]}</option>)}</select></div>
    {f === 'W' ? <div className="w" role="group" aria-label="요일">{[...'일월화수목금토'].map((d, i) => <button key={d} type="button" aria-pressed={days.includes(i)} aria-label={`${d}요일`} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}>{d}</button>)}</div> : null}
    <div className="ln"><span>끝</span><Seg label="반복의 끝" value={end} options={[['no', '없음'], ['day', '날짜'], ['n', '횟수']] as const} onChange={setEnd} /></div>
    {end === 'day' ? <div className="ln"><input type="date" min={day} value={until} onChange={(e) => setUntil(e.target.value)} aria-label="끝나는 날" /></div> : end === 'n' ? <div className="ln"><input inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 3))} aria-label="횟수" /><span>번</span></div> : null}
    <div className="ln"><span className="pv el">{ok ? ruleText(base, true) : ''}</span><button type="button" className={`btn primary ${phone ? '' : 'sm'}`} disabled={!ok} onClick={() => onPick(formatRule({ ...base, ...(end === 'day' ? { until } : end === 'n' ? { count: c } : {}) }))}>쓰기</button></div>
  </div>
}

// ───────── 사람 ─────────
function Face({ name }: { name: string }) { return <span className="av" aria-hidden>{[...name.trim()][0] ?? '?'}</span> }
function People({ list, onDrop }: { list: EvPerson[]; onDrop?: (mail: string) => void }) {
  return <div className="ev-gl">{list.map((p) => <div key={p.mail} className="gu"><Face name={p.name ?? p.mail} /><span className="el">{p.me ? '나' : p.name ?? p.mail}{p.name && !p.me ? <> <small>{p.mail}</small></> : null}</span><span className="st">{p.org ? '주최' : p.state ? EV_STATE[p.state] : ''}</span>{onDrop && !p.org && !p.me ? <button type="button" className="ib" onClick={() => onDrop(p.mail)} aria-label={`${p.name ?? p.mail} 빼기`}><Icon n="x" size={12} /></button> : null}</div>)}</div>
}
type Who = { mail: string; name?: string }
/** 구글 연락처와 메일을 주고받은 사람에서 찾는다. 주소를 다 적으면 그 주소로 초대한다 */
function useFind(have: Who[]) {
  const [q, setQ] = useState(''), [r, setR] = useState<PeopleFound | null>(null), t = q.trim(), gen = useRef(0)
  useEffect(() => { const g = ++gen.current; if (!t) { setR(null); return } const w = window.setTimeout(() => { void api<PeopleFound>(`/today/people?q=${encodeURIComponent(t)}`).catch((e: unknown): PeopleFound => ({ people: [], err: errText('연락처를 못 읽었어요', e) })).then((x) => { if (g === gen.current) setR(x) }) }, 180); return () => window.clearTimeout(w) }, [t])
  const has = (m: string) => have.some((p) => p.mail.toLowerCase() === m.toLowerCase()), people = (r?.people ?? []).filter((p) => !has(p.mail)), typed = MAIL_RE.test(t) && !has(t) && !people.some((p) => p.mail.toLowerCase() === t.toLowerCase())
  return { q, setQ, t, r, people, typed }
}
const mark = (s: string, q: string): ReactNode => { const i = s.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? s : <>{s.slice(0, i)}<mark>{s.slice(i, i + q.length)}</mark>{s.slice(i + q.length)}</> }
function Found({ x, on, pick }: { x: ReturnType<typeof useFind>; on: number; pick: (p: Who) => void }) {
  if (!x.t) return null
  const why = x.r?.need ? '연락처에서 찾으려면 구글에 다시 로그인해 주세요. 메일 주소를 다 적으면 지금도 초대할 수 있어요.' : x.r?.err ?? ''
  return <div className="ev-sg" role="listbox" aria-label="찾은 사람">
    {x.people.map((p: FoundPerson, i) => <button key={p.mail} type="button" role="option" aria-selected={i === on} className={i === on ? 'on' : ''} onClick={() => pick({ mail: p.mail, ...(p.name ? { name: p.name } : {}) })}><Face name={p.name || p.mail} /><span className="el">{p.name ? <>{mark(p.name, x.t)} <small>{mark(p.mail, x.t)}</small></> : mark(p.mail, x.t)}</span><span className="wy">{p.from === 'contact' ? '연락처' : '메일을 주고받은 사람'}</span></button>)}
    {x.typed ? <button type="button" role="option" aria-selected={!x.people.length} className={x.people.length ? '' : 'on'} onClick={() => pick({ mail: x.t })}><Icon n="plus" size={12} /><span className="el">{x.t}</span><span className="wy">이 주소로 초대</span></button> : null}
    {!x.people.length && !x.typed && x.r ? <div className="no">{why || '연락처에 없어요'}</div> : null}
  </div>
}
function Finder({ have, onPick }: { have: Who[]; onPick: (p: Who) => void }) {
  const x = useFind(have), [on, setOn] = useState(0), n = x.people.length + (x.typed ? 1 : 0); useEffect(() => setOn(0), [x.t])
  const pick = (p: Who) => { onPick(p); x.setQ('') }
  return <><div className="ev-f"><Icon n="people" size={14} /><div className="v"><input type="text" value={x.q} onChange={(e) => x.setQ(e.target.value)} placeholder="사람 초대 — 이름이나 메일" aria-label="사람 초대" autoComplete="off" autoCapitalize="off" spellCheck={false} onKeyDown={(e) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!n) return; e.preventDefault(); setOn((on + (e.key === 'ArrowDown' ? 1 : n - 1)) % n) }
    else if (e.key === 'Enter') { e.preventDefault(); const p = x.people[on]; if (p) pick({ mail: p.mail, ...(p.name ? { name: p.name } : {}) }); else if (x.typed) pick({ mail: x.t }) }
    else if (e.key === 'Escape' && x.q) { e.preventDefault(); e.stopPropagation(); x.setQ('') }
  }} /></div></div><Found x={x} on={on} pick={pick} /></>
}
/** 폰 — 사람 찾기는 한 화면을 다 쓴다. 자판이 올라와도 찾은 목록이 가려지지 않게 */
function FindSheet({ have, onPick, onDrop, close }: { have: Who[]; onPick: (p: Who) => void; onDrop: (mail: string) => void; close: () => void }) {
  const x = useFind(have); useEsc(close); const edge = useSwipeClose(close)
  return <div {...edge} className="ev-find ph-layer" role="dialog" aria-label="사람 초대"><div className="h"><button type="button" className="ib" onClick={close} aria-label="뒤로"><Icon n="back" size={20} /></button><b>사람 초대</b><button type="button" className="btn ghost" onClick={close}>끝</button></div>
    <label className="fd"><Icon n="search" size={16} /><input autoFocus type="text" value={x.q} onChange={(e) => x.setQ(e.target.value)} placeholder="이름이나 메일" aria-label="사람 찾기" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" /></label>
    <div className="sc"><Found x={x} on={-1} pick={(p) => { onPick(p); x.setQ('') }} />{have.length ? <><p>초대할 사람 {have.length}</p><People list={have} onDrop={onDrop} /></> : null}</div>
  </div>
}
