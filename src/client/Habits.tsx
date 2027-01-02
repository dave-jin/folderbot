import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { ApiError, api } from './api'
import { errText } from './errText'
import { Icon } from './FolderBot'
import { Modal, Seg, Sw } from './Modal'
import { Step } from './FocusSet'
import { startHabit, useFocusIdle } from './Focus'
import { goOf, type Acts, type Go } from './dayParts'
import type { Say } from './Sheets'
import { WHENS, addYmd, amount, dateOf, goalText, parseHabitInput, repText, weekStart, type Habit, type HabitView, type Off } from '../core/habit'
import { cellAt, type Cell, type HabitRow } from '../core/habitStat'

/**
 * 습관 화면 (HB · 2026-12-27 Dave «습관 관리를 클릭하면 세부적으로 어떤 습관을 어떻게 관리할지, 주 단위로 할지 설정하고 달성률 같은 것들도 확인할 수 있어야 해»)
 * 승인 시안 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-27_습관-포커스-시안`.
 *
 * - `HabitBoard` — 플래너의 네 번째 보기. 왼쪽은 이번 주(지난 4주) 표, 오른쪽은 고른 습관의 달성률과 설정이다. 좁으면 상세가 목록 자리에, 폰은 아래 시트로 선다.
 * - `TodayHabits` — «오늘» 화면의 습관. 누르기만 한다. 4주 동안 비어 있던 것은 수만 적는다.
 * 셈과 파일은 모두 메인이 한다(`host/habits.ts` · `core/habitStat.ts`) — 여기는 받아 그리고 누른 것을 보낸다. 안 한 날은 빈칸이다. «실패» 라고 적지 않는다.
 */
interface DayPut { key: string; d: string; n: number; small: boolean }
interface Data { today: string; rows: HabitRow[]; ask: { key: string; name: string; since?: string; cut?: number } | null }
interface Ans extends Data { undo?: DayPut[]; note: string; back?: string; made?: string }
type Act = (body: Record<string, unknown>) => Promise<Ans | null>
interface Ctl { v: Data | null; err: string; act: Act; /** 누른 뒤 되돌리기가 달린 알림 */ did: (r: Ans | null, m: string) => void }

function useHabits(say: Say): Ctl {
  const { s } = useStore(), [v, setV] = useState<Data | null>(null), [err, setErr] = useState(''), gen = useRef(0)
  useEffect(() => { const g = ++gen.current; void api<Data>('/habits').then((r) => { if (g === gen.current) { setV(r); setErr('') } }).catch((e: unknown) => { if (g === gen.current) setErr(e instanceof ApiError && e.status === 404 ? '습관 화면은 메인의 앱이 새 판이어야 보여요' : errText('습관을 못 읽었어요', e)) }) }, [s.todayTick])
  const act: Act = async (body) => { try { const r = await api<Ans>('/habits', { body }); gen.current++; setV(r); return r } catch (e) { say(e instanceof ApiError ? e.message : errText('못 바꿨어요', e)); return null } }
  return { v, err, act, did: (r, m) => { if (r) say(m, r.undo?.length ? { label: '되돌리기', run: () => void act({ act: 'put', days: r.undo }) } : undefined) } }
}

// ───────── 글 ─────────
const DOW = '일월화수목금토', MON = [1, 2, 3, 4, 5, 6, 0], md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`
const josa = (w: string, a: string, b: string): string => { const c = w.charCodeAt(w.length - 1) - 0xac00; return `${w}${c >= 0 && c < 11172 && c % 28 ? a : b}` }
const many = (h: Pick<Habit, 'per'>): string => (h.per === 'day' ? '일' : h.per === 'week' ? '주' : '달')
const sub = (h: HabitRow): string => (h.stat.ended ? '그만둔 습관' : h.stat.off ? '쉬는 중 · 셈에서 빠져요' : [h.per === 'day' ? `${repText(h)} ${goalText(h)}` : goalText(h), h.when].filter(Boolean).join(' · '))
/** 묶음 이름 — «아침» 으로 적어도 «아침 묶음» 으로 적어도 같은 글로 보인다 */
const groupName = (g: string): string => (/묶음$/.test(g) ? g : `${g} 묶음`)
const CELL: Record<Cell, string> = { x: '한 날', s: '작게 한 날', p: '하다 만 날', q: '조금 한 날 · 하기로 한 날은 아니에요', '.': '빈 날', '-': '쉬는 날', o: '오늘 아직' }
const CLS: Record<Cell, string> = { x: 'd', s: 's', p: 'p', q: 'p', '.': '', '-': 'x', o: 'n' }
/** 이번 주에 한 날 수 */
const weekDays = (h: HabitRow, today: string): number => { let n = 0; for (let d = weekStart(today); d <= today; d = addYmd(d, 1)) if ('xs'.includes(cellAt(h.stat, d))) n++; return n }
const now = (h: HabitRow, today: string): string => (h.per === 'day' ? `${weekDays(h, today)}일` : `${h.value}/${amount(h, h.goal)}`)
/** 한 번 눌러 더하는 양 — 분은 10분, 나머지는 하나 */
const bit = (h: Pick<Habit, 'unit'>): number => (h.unit === 'min' ? 10 : 1)

// ───────── 칸 ─────────
function Dot({ h, d, c, today }: { h: HabitRow; d: string; c: Ctl; today: string }) {
  const k = d > today ? '-' : cellAt(h.stat, d), dead = k === '-' || h.stat.ended
  return <button className={`hb-dc ${CLS[k]}`} disabled={dead} title={dead ? undefined : `${md(d)} ${DOW[dateOf(d).getDay()]} · ${CELL[k]}`} aria-label={`${h.name} ${md(d)} ${CELL[k]}`} onClick={(e) => { e.stopPropagation(); void c.act({ act: 'turn', key: h.key, d }).then((r) => { if ('xspq'.includes(k)) c.did(r, `${md(d)} 기록을 바꿨어요`) }) }}><i /></button>
}
/** 13주 — 한 칸이 하루. 화살표 키로 옮겨 다닌다 */
function Heat({ h, c, today }: { h: HabitRow; c: Ctl; today: string }) {
  const { stat } = h, box = useRef<HTMLDivElement>(null), days = [...stat.cells].map((_, i) => addYmd(stat.start, i)), lab = [0, 28, 56].map((n) => addYmd(stat.start, n))
  const key = (e: KeyboardEvent) => { const by = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key]; if (!by) return; const l = [...box.current!.querySelectorAll('button')], to = l[l.indexOf(e.target as HTMLButtonElement) + by]; e.preventDefault(); to?.focus() }
  return <><div className="hb-hm" ref={box} onKeyDown={key}>{MON.map((w, i) => <span key={w}>{i % 2 ? '' : DOW[w]}</span>)}
    {days.map((d, i) => { const k = stat.cells[i] as Cell; return <button key={d} tabIndex={d === today ? 0 : -1} className={CLS[k]} title={`${md(d)} ${DOW[dateOf(d).getDay()]} · ${CELL[k]}`} aria-label={`${md(d)} ${CELL[k]}`} aria-disabled={k === '-' || undefined} onClick={() => { if (k !== '-') void c.act({ act: 'turn', key: h.key, d }).then((r) => c.did(r, `${md(d)} 기록을 바꿨어요`)) }} /> })}</div>
    <div className="hb-hl num">{lab.map((d) => <span key={d}>{Number(d.slice(5, 7))}/{Number(d.slice(8))}</span>)}</div>
    <p className="hb-p">{stat.days ? `13주 동안 ${stat.days}일${stat.best ? ` · ${DOW[stat.best.dow]}요일에 가장 자주 했어요(${stat.best.n}번)` : ''}` : '13주 동안 기록이 없어요'}</p></>
}

// ───────── 표 ─────────
type Span = 'wk' | '4'
interface RowP { h: HabitRow; c: Ctl; today: string; span: Span; on: boolean; pick: () => void; focus?: () => void }
function Row({ h, c, today, span, on, pick, focus }: RowP) {
  const s = h.stat, wk = weekStart(today), pct = Math.min(100, (h.value / h.goal) * 100)
  return <div className={`hb-row ${on ? 'on' : ''}`} data-habit={h.key} onClick={pick}>
    <button className="nn" aria-pressed={on}><b className="el">{h.name}</b><small className="el">{sub(h)}</small></button>
    {span === '4' ? <span className="hb-sq" aria-hidden>{Array.from({ length: 28 }, (_, i) => { const d = addYmd(today, i - 28); return <i key={d} className={CLS[cellAt(s, d)]} title={`${md(d)} · ${CELL[cellAt(s, d)]}`} /> })}</span>
      : h.per === 'day' ? Array.from({ length: 7 }, (_, i) => <Dot key={i} h={h} d={addYmd(wk, i)} c={c} today={today} />)
        : <span className="hb-wb" role="img" aria-label={`${amount(h, h.goal)} 중 ${amount(h, h.value)}`}><i style={{ width: `${pct}%` }} /></span>}
    <span className="wk num">{span === 'wk' ? now(h, today) : s.last.of ? `${s.last.of}${many(h)} 중 ${s.last.did}${many(h)}` : ''}</span>
    {focus && h.unit === 'min' && !s.off && !s.ended ? <button className="ib" onClick={(e) => { e.stopPropagation(); focus() }} title="이 습관에 집중하기" aria-label={`${h.name} 집중 시작`}><Icon n="play" size={14} /></button> : <span />}
  </div>
}
function PhoneRow({ h, c, today, pick }: Omit<RowP, 'span' | 'on' | 'focus'>) {
  const wk = weekStart(today)
  return <div className="hb-pr" data-habit={h.key}>
    <div className="t1"><Tick h={h} on={h.done} small={h.small && h.value < h.goal} size={14} tap={() => void tapRow(h, c)} /><button className="nm el" onClick={pick}>{h.name}</button><span className="k num">{now(h, today)}</span></div>
    {h.per === 'day' ? <div className="wk7">{Array.from({ length: 7 }, (_, i) => <Dot key={i} h={h} d={addYmd(wk, i)} c={c} today={today} />)}</div> : <div className="hb-wb"><i style={{ width: `${Math.min(100, (h.value / h.goal) * 100)}%` }} /></div>}
  </div>
}
/** 하루 목표는 켜고 끄기, 주 · 달 목표는 조금씩 더하기 */
function Tick({ h, on, size, tap, small }: { h: HabitView; on: boolean; size: number; tap: () => void; small?: boolean }) {
  const add = h.per !== 'day' && !on
  return <button className="hb-ck" onClick={tap} aria-pressed={h.per === 'day' ? on : undefined} aria-label={h.per === 'day' ? h.name : `${h.name} ${amount(h, bit(h))} 더하기`} title={h.per === 'day' ? undefined : `${amount(h, bit(h))} 더하기`}><span className={`${on ? 'on' : ''} ${small ? 'sm' : ''}`}>{on && !small ? <Icon n="check" size={size - 2} /> : add ? <Icon n="plus" size={size - 2} /> : null}</span></button>
}
async function tapRow(h: HabitRow, c: Ctl): Promise<void> {
  if (h.per !== 'day') { const n = bit(h), r = await c.act({ act: 'plus', key: h.key, n }); if (r) c.did({ ...r, undo: [{ key: h.key, d: r.today, n: h.today, small: h.small }] }, `${h.name} ${amount(h, n)} 더했어요`); return }
  const d = c.v!.today; if (h.done) c.did(await c.act({ act: 'put', days: [{ key: h.key, d, n: 0, small: false }] }).then((r) => r && { ...r, undo: [{ key: h.key, d, n: h.today, small: h.small }] }), `${h.name} 오늘 것을 뺐어요`)
  else c.did(await c.act({ act: 'full', key: h.key }), `${h.name} 오늘 했어요`)
}

// ───────── 새 습관 ─────────
function NewHabit({ c, done }: { c: Ctl; done: (key?: string) => void }) {
  const [v, setV] = useState(''), h = parseHabitInput(v)
  const send = async () => { if (!h) return; const r = await c.act({ act: 'add', text: v }); if (r) { c.did({ ...r, undo: undefined }, `«${h.name}» 습관을 더했어요`); done(r.made) } }
  return <form className="hb-add" onSubmit={(e) => { e.preventDefault(); void send() }}>
    <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done() } }} placeholder="읽기 25분 월수금" aria-label="새 습관" autoComplete="off" enterKeyHint="done" />
    {h ? <span className="chips">{[h.name, repText(h), goalText(h), h.when].filter(Boolean).map((x) => <span key={x} className="hb-chp">{x}</span>)}</span> : null}
    <button className="btn sm primary" disabled={!h}>더하기</button>
  </form>
}

// ───────── 상세 ─────────
function Text({ v, put, ph, label, list }: { v: string; put: (v: string) => void; ph: string; label: string; list?: string }) {
  const [x, setX] = useState(v); useEffect(() => setX(v), [v]); const save = () => { if (x.trim() !== v) put(x.trim()) }
  return <input className="sin" value={x} list={list} onChange={(e) => setX(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save() } }} placeholder={ph} aria-label={label} autoComplete="off" />
}
/** − 값 + 를 빨리 여러 번 눌러도 마지막 값 하나만 보낸다 */
function Count({ v, set, ...p }: { v: number; unit: string; by?: number; min: number; max: number; label: string; set: (n: number) => void }) {
  const [x, setX] = useState(v), t = useRef<number | undefined>(undefined), last = useRef<(() => void) | null>(null); useEffect(() => { if (!last.current) setX(v) }, [v])
  useEffect(() => () => { window.clearTimeout(t.current); last.current?.() }, [])
  return <Step {...p} v={x} set={(n) => { setX(n); window.clearTimeout(t.current); last.current = () => { last.current = null; set(n) }; t.current = window.setTimeout(() => last.current?.(), 500) }} />
}
function Adder({ word, type, put, ph }: { word: string; type: 'time' | 'text'; put: (v: string) => void; ph?: string }) {
  const [on, setOn] = useState(false), [v, setV] = useState(''), send = () => { if (v.trim()) put(v.trim()); setV(''); setOn(false) }
  return on ? <input autoFocus type={type} className="sin add" value={v} onChange={(e) => setV(e.target.value)} onBlur={send} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} placeholder={ph} aria-label={`${word} 더하기`} /> : <button type="button" className="btn ghost sm" onClick={() => setOn(true)}><Icon n="plus" size={12} />{word}</button>
}
const Chip = ({ x, drop }: { x: string; drop: () => void }) => <button type="button" className="hb-chp num" onClick={drop} title="빼기" aria-label={`${x} 빼기`}>{x}<Icon n="x" size={10} /></button>
const UNITS = ['번', '분', '쪽', '잔', '장', '개', '세트', '걸음']

function Detail({ h, c, phone, go, say, gone }: { h: HabitRow; c: Ctl; phone?: boolean; go: Go; say: Say; /** 지웠다 */ gone: () => void }) {
  const { s } = useStore(), idle = useFocusIdle(), [more, setMore] = useState(false), v = c.v!, { today } = v, st = h.stat, day = h.per === 'day', min = h.unit === 'min', did = h.small || h.done
  const edit = (to: Record<string, unknown>) => void c.act({ act: 'edit', key: h.key, to })
  const start = (len?: number) => void startHabit(h.key, (id) => goOf(go, id), say, len)
  const R = (n: string, x: ReactNode) => <div className="hb-sr" data-t={n}><span className="k">{n}</span><span className="v">{x}</span></div>
  const today1 = () => tapRow({ ...h, done: h.done && !h.small }, c), little = async () => { const was = { key: h.key, d: today, n: h.today, small: h.small }, r = await c.act({ act: 'put', days: [{ key: h.key, d: today, small: !h.small, ...(h.small ? {} : { n: 0 }) }] }); if (r) c.did({ ...r, undo: [was] }, h.small ? `${h.name} 오늘 것을 뺐어요` : `${h.name} 오늘은 작게 했어요`) }
  const ended = st.ended, big = st.last.of ? (day ? `${st.last.of}일 중 ${st.last.did}일` : (() => { const l = [...(st.spans ?? '')].filter((x) => x !== '-'); return `${l.length}${many(h)} 중 ${l.filter((x) => x === 'x').length}${many(h)}` })()) : ''
  const rep = h.dates ? 'dates' : h.every ? 'every' : 'days', off = h.off?.find(([a, b]) => a <= today && (!b || b >= today)), changed = !!h.past?.some((p) => p.to === addYmd(today, -1))
  const drop = async () => { const r = await c.act({ act: 'remove', key: h.key }); if (!r) return; gone(); say(`«${h.name}» 습관을 지웠어요. 지난 기록은 남아 있어요`, { label: '되돌리기', run: () => void c.act({ act: 'restore', back: r.back }) }) }
  const bots = s.bots.filter((b) => !b.orchestrator), others = v.rows.filter((x) => x.key !== h.key && !x.stat.ended)
  const groups = [...new Set(v.rows.map((x) => x.group).filter((x): x is string => !!x))]
  return <div className="hb-det">
    {phone ? null : <div className="h"><h3>{h.name}</h3><p>{sub(h)}</p></div>}
    <div className="acts">{ended ? <button className="btn primary" onClick={() => edit({ until: null, total: null })}>다시 시작</button>
      : day ? <><button className={`btn ${did ? '' : 'primary'}`} aria-pressed={h.done && !h.small} onClick={() => void today1()}>{h.done && !h.small ? <Icon n="check" size={14} /> : null}오늘 했어요</button>
        {h.tiny ? <button className="btn" aria-pressed={h.small} title={h.tiny} onClick={() => void little()}>{h.small ? <Icon n="check" size={14} /> : null}작게 했어요</button> : null}
        {min && idle && !phone ? <button className="btn" onClick={() => start()}><Icon n="play" size={12} />{Math.min(120, Math.max(5, h.goal))}분 집중</button> : null}</>
        : <>{min && idle && !phone ? <button className="btn primary" onClick={() => start()}><Icon n="play" size={12} />{s.focusCfg.len}분 집중</button> : null}<button className={`btn ${min && idle && !phone ? '' : 'primary'}`} onClick={() => void tapRow(h, c)}>{min ? '10분 더하기' : h.word ? `${amount(h, 1)} 더하기` : '한 번 더하기'}</button></>}</div>
    {h.steps?.length && day && !ended ? <div className="hb-stp">{h.steps.map((t) => { const on = !!h.ticked?.includes(t); return <label key={t}><input type="checkbox" className="chk" checked={on} onChange={() => void c.act({ act: 'step', key: h.key, t, on: !on })} />{t}</label> })}</div> : null}
    <div className="big num">{big || (h.from === today ? '오늘 시작했어요' : '아직 셀 날이 없어요')}</div>
    <p className="hb-p">{!big ? '하루가 끝나면 기록이 쌓여요' : day ? `${st.last.of === 28 ? '지난 4주 기록이에요.' : '지난 4주에 하기로 한 날만 셌어요.'}${st.prev.of ? ` 그 앞 4주에는 ${st.prev.did}일이었어요` : ''}` : `이번 ${many(h)}는 ${amount(h, h.goal)} 중 ${amount(h, h.value)} 했어요`}{big && st.streak > 2 ? ` · ${st.streak}${many(h)} 이어 왔어요` : ''}</p>
    <Heat h={h} c={c} today={today} />
    <div className="set">
      {R('목표', <><Count label="목표" v={h.goal} unit={min ? '분' : h.word ?? '번'} by={min ? 5 : h.goal >= 100 ? 10 : 1} min={1} max={min ? 1440 * 7 : 99999} set={(goal) => edit({ goal })} />
        <select className="ssel" aria-label="단위" value={min ? '분' : h.word ?? '번'} onChange={(e) => edit(e.target.value === '분' ? { unit: 'min', word: null } : { unit: 'rep', word: e.target.value === '번' ? null : e.target.value })}>{[...new Set([...UNITS, ...(h.word ? [h.word] : [])])].map((u) => <option key={u}>{u}</option>)}</select>
        <Seg label="목표를 세는 기간" value={h.per} options={[['day', '하루'], ['week', '한 주'], ['month', '한 달']]} onChange={(per) => edit(per === 'day' ? { per } : { per, days: null, every: null, dates: null })} /></>)}
      {day ? R('반복', <><Seg label="반복" value={rep} options={[['days', '요일'], ['every', '며칠마다'], ['dates', '매달']]} onChange={(k) => { if (k !== rep) edit({ days: null, every: k === 'every' ? 2 : null, dates: k === 'dates' ? [dateOf(today).getDate()] : null }) }} />
        {rep === 'days' ? <span className="dy">{MON.map((d) => { const on = !h.days || h.days.includes(d); return <button key={d} type="button" aria-pressed={on} aria-label={`${DOW[d]}요일`} onClick={() => { const l = (h.days ?? MON).filter((x) => x !== d); if (on && !l.length) { say('하루는 남겨 두세요'); return } edit({ days: on ? l : [...h.days!, d] }) }}>{DOW[d]}</button> })}</span>
          : rep === 'every' ? <Count label="며칠마다" v={h.every!} unit="일마다" min={2} max={60} set={(every) => edit({ every })} />
            : <Text label="매달 며칠" v={h.dates!.join(', ')} ph="1, 15" put={(t) => { const l = t.split(/[^\d]+/).map(Number).filter((x) => x >= 1 && x <= 31); if (l.length) edit({ dates: l }); else say('날짜를 1에서 31 사이로 적어 주세요') }} />}</>) : null}
      {R('때', <Seg label="때" value={h.when ?? ''} options={[...WHENS.map((w) => [w, w] as const), ['', '언제든'] as const]} onChange={(w) => edit({ when: w || null })} />)}
      {R('알림', <>{(h.alarms ?? []).map((t) => <Chip key={t} x={t} drop={() => edit({ alarms: h.alarms!.filter((x) => x !== t) })} />)}<Adder word="시각" type="time" put={(t) => edit({ alarms: [...(h.alarms ?? []), t] })} /></>)}
      {changed ? <p className="hb-nt">오늘부터 바뀐 설정으로 세요. 지난 기록은 그대로예요.</p> : null}
      {more ? <>
        {R('이름', <Text label="이름" v={h.name} ph="습관 이름" put={(name) => { if (name) edit({ name }) }} />)}
        {R('아주 작게', <Text label="아주 작게" v={h.tiny ?? ''} ph="힘든 날 이만큼만 해도 한 날" put={(tiny) => edit({ tiny: tiny || null })} />)}
        {day ? R('작은 단계', <>{(h.steps ?? []).map((t) => <Chip key={t} x={t} drop={() => edit({ steps: h.steps!.filter((x) => x !== t) })} />)}<Adder word="단계" type="text" ph="물 한 잔" put={(t) => edit({ steps: [...(h.steps ?? []), t] })} /></>) : null}
        {R('묶음', <><Text label="묶음" v={h.group ?? ''} ph="아침처럼 함께 하는 것" list="hb-groups" put={(group) => edit({ group: group || null })} /><datalist id="hb-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist></>)}
        {R('이어진 폴더', <><select className="ssel" aria-label="이어진 폴더" value={h.folder ?? ''} onChange={(e) => edit({ folder: e.target.value || null })}><option value="">없음</option>{h.folder && !bots.some((b) => b.name === h.folder) ? <option value={h.folder}>{h.folder}</option> : null}{bots.map((b) => <option key={b.id} value={b.name}>{b.displayName || b.name}</option>)}</select>{h.folder ? <small>여기서 집중하면 저절로 더해져요</small> : null}</>)}
        {R('이어서 알림', <select className="ssel" aria-label="이어서 알림" value={h.after ?? ''} onChange={(e) => edit({ after: e.target.value || null })}><option value="">없음</option>{h.after && !others.some((x) => x.name === h.after) ? <option value={h.after}>{h.after}</option> : null}{others.map((x) => <option key={x.key} value={x.name}>{x.name} 뒤에</option>)}</select>)}
        {R('끝나는 날', <><Seg label="끝나는 날" value={h.until ? 'date' : h.total ? 'sum' : ''} options={[['', '없음'], ['date', '날짜'], ['sum', '모두 합쳐']]} onChange={(k) => edit(k === 'date' ? { until: addYmd(today, 30), total: null } : k === 'sum' ? { total: Math.max(h.goal * 30, 1), until: null } : { until: null, total: null })} />
          {h.until ? <input type="date" className="sin" aria-label="끝나는 날짜" value={h.until} min={today} onChange={(e) => { if (e.target.value) edit({ until: e.target.value }) }} /> : h.total ? <Count label="모두 합쳐" v={h.total} unit={min ? '분' : h.word ?? '번'} by={min ? 10 : 1} min={1} max={99999} set={(total) => edit({ total })} /> : null}</>)}
        {R('왜', <Text label="왜" v={h.why ?? ''} ph="이 습관을 하는 이유 한 줄" put={(why) => edit({ why: why || null })} />)}
        {R('쉬기', <><Sw on={!!off} label="쉬기" flip={() => edit({ off: off ? h.off!.flatMap((x) => (x !== off ? [x] : x[0] < today ? [[x[0], addYmd(today, -1), ...x.slice(2)] as Off] : [])) : [...(h.off ?? []), [today, '']] })} /><small>쉬는 날은 셈에서 빠져요</small></>)}
        <div className="end">{ended ? null : <button type="button" className="btn sm" onClick={() => { edit({ until: addYmd(today, -1) }); say(`${josa(h.name, '을', '를')} 그만뒀어요. 지난 기록은 남아 있어요`, { label: '되돌리기', run: () => void c.act({ act: 'edit', key: h.key, to: { until: h.until ?? null } }) }) }}>그만두기</button>}<button type="button" className="btn sm danger" onClick={() => void drop()}>지우기</button></div>
      </> : null}
      <button type="button" className="hb-lnk" onClick={() => setMore(!more)} aria-expanded={more}>{more ? '줄여 보기' : '더 정하기 · 아주 작게, 묶음, 이어진 폴더, 쉬기'}</button>
    </div>
  </div>
}

// ───────── 보기 ─────────
/** 상세가 옆에 설 수 있는 너비 */
const WIDE = 1000
export function HabitBoard({ w, phone, go, say, openFile }: { w: number; phone?: boolean; go: Go; say: Say; openFile: () => void }) {
  const c = useHabits(say), { v } = c, idle = useFocusIdle(), [span, setSpan] = useState<Span>('wk'), [sel, setSel] = useState(''), [adding, setAdding] = useState(false), [open, setOpen] = useState<Record<string, boolean>>({}), wide = !phone && w >= WIDE, held = useRef({ key: '', n: 0 })
  useEffect(() => { const f = () => setAdding(true); window.addEventListener('fb:habit-new', f); return () => window.removeEventListener('fb:habit-new', f) }, [])
  if (!v) return <div className="empty" style={{ flex: 1 }}><div>{c.err || '습관을 읽는 중…'}</div></div>
  const { today, rows } = v, live = rows.filter((h) => !h.stat.idle && !h.stat.ended), quiet = rows.filter((h) => h.stat.idle), over = rows.filter((h) => h.stat.ended)
  // 손으로 적은 습관은 처음 고칠 때 번호가 붙어 열쇠가 이름에서 번호로 바뀐다 — 고르던 것과 펴 둔 상세를 놓치지 않는다
  const isOne = (h: HabitRow, key: string) => h.key === key || h.name === key || !!h.was?.includes(key)
  const cur = rows.find((h) => h.key === sel) ?? (sel ? rows.find((h) => isOne(h, sel)) : undefined) ?? (wide ? live[0] ?? rows[0] : undefined), wk = weekStart(today), pick = (h: HabitRow) => setSel(h.key)
  const row = (h: HabitRow) => (phone ? <PhoneRow key={h.key} h={h} c={c} today={today} pick={() => pick(h)} /> : <Row key={h.key} h={h} c={c} today={today} span={span} on={wide && cur?.key === h.key} pick={() => pick(h)} focus={idle ? () => void startHabit(h.key, (id) => goOf(go, id), say) : undefined} />)
  const G = (t: string, l: HabitRow[], x?: ReactNode) => (l.length ? <section key={t} data-g={t}><div className="hb-gr"><b>{t}</b><span className="sp" />{x}</div>{l.map(row)}</section> : null)
  const Fold = (k: string, t: string, d: string, l: HabitRow[]) => (l.length ? <section data-g={k}><button className="hb-fd" aria-expanded={!!open[k]} onClick={() => setOpen({ ...open, [k]: !open[k] })}><Icon n={open[k] ? 'chevd' : 'chev'} size={10} /><b>{t} {l.length}개</b><span className="el">{d}</span></button>{open[k] ? l.map(row) : null}</section> : null)
  const groups = [...new Set(live.map((h) => h.group).filter((x): x is string => !!x))], loose = live.filter((h) => !h.group)
  const bundle = (g: string) => { const l = live.filter((h) => h.group === g && h.on && h.per === 'day' && !h.stat.off), left = l.filter((h) => !h.done).length; return l.length ? <button className="btn sm" disabled={!left} onClick={() => void c.act({ act: 'group', name: g }).then((r) => c.did(r, `${groupName(g)} ${left}개를 체크했어요`))}>{left ? '오늘 것 한 번에 체크' : '오늘 것을 다 했어요'}</button> : null }
  const ask = v.ask, tell = async (how: string) => { const r = await c.act({ act: 'answer', key: ask!.key, how }); if (r) say(r.note) }
  const list = <div className="pl-pane hb-list">
    {phone ? null : <div className="pl-t"><h2>습관</h2><span className="dd el">{span === 'wk' ? `${md(wk)} – ${wk.slice(5, 7) === addYmd(wk, 6).slice(5, 7) ? `${Number(addYmd(wk, 6).slice(8))}일` : md(addYmd(wk, 6))}` : `${md(addYmd(today, -28))} – ${md(addYmd(today, -1))}`}</span><span className="sp" /><Seg label="보는 기간" value={span} options={[['wk', '이번 주'], ['4', '지난 4주']]} onChange={setSpan} /><button className="btn" onClick={() => setAdding(!adding)} aria-expanded={adding}><Icon n="plus" size={12} />습관</button></div>}
    <div className="pl-sc">
      {adding ? <NewHabit c={c} done={(k) => { setAdding(false); if (k && !phone) setSel(k) }} /> : null}
      {!rows.length ? <div className="pl-empty"><b>아직 적어 둔 습관이 없어요</b><span>«읽기 25분 월수금», «운동 주 3번» 처럼 한 줄로 적으면 돼요.</span>{adding ? null : <button className="btn primary" onClick={() => setAdding(true)}>첫 습관 적기</button>}</div>
        : span === 'wk' && live.length ? phone ? <div className="hb-pr wh"><div className="wk7">{MON.map((d) => <span key={d} className={d === dateOf(today).getDay() ? 'td' : ''}>{DOW[d]}</span>)}</div></div> : <div className="hb-row hd"><span />{MON.map((d) => <span key={d} className={d === dateOf(today).getDay() ? 'td' : ''}>{DOW[d]}</span>)}<span className="wk">이번 주</span><span /></div> : null}
      {groups.map((g) => G(groupName(g), live.filter((h) => h.group === g), bundle(g)))}
      {WHENS.map((x) => G(x, loose.filter((h) => h.per === 'day' && h.when === x)))}{G(groups.length || loose.some((h) => h.when || h.per !== 'day') ? '언제든' : '날마다', loose.filter((h) => h.per === 'day' && !h.when))}{G('주마다', loose.filter((h) => h.per === 'week'))}{G('달마다', loose.filter((h) => h.per === 'month'))}
      {ask ? <div className="hb-tip"><b>{josa(ask.name, '은', '는')} {ask.since ? `${md(ask.since)} 뒤로 기록이 없어요.` : '아직 기록이 없어요.'}</b><p>{ask.cut ? '목표가 큰 것일 수도 있어요. 어떻게 할까요?' : '어떻게 할까요?'}</p><div className="a">{ask.cut ? <button className="btn sm" onClick={() => void tell('cut')}>{ask.cut}분으로 줄이기</button> : null}<button className="btn sm" onClick={() => void tell('rest')}>잠시 쉬기</button><button className="btn sm" onClick={() => void tell('drop')}>그만두기</button><button className="btn ghost sm" onClick={() => void tell('keep')}>그대로 두기</button></div></div> : null}
      {Fold('idle', '4주 동안 비어 있던 습관', '오늘 화면에는 띄우지 않아요', quiet)}{Fold('over', '그만둔 습관', '지난 기록은 남아 있어요', over)}
      {rows.length && !phone ? <button className="hb-lnk" onClick={openFile}>습관을 적은 파일 보기</button> : null}
    </div></div>
  if (cur && cur.key !== held.current.key) held.current = { key: cur.key, n: held.current.n + (isOne(cur, held.current.key) ? 0 : 1) }
  const det = cur ? <Detail key={held.current.n} h={cur} c={c} phone={phone} go={go} say={say} gone={() => setSel('')} /> : null
  if (phone) return <>{list}{cur ? <Modal size="s" cls="hb-sheet" grip title={cur.name} sub={sub(cur)} onClose={() => setSel('')}>{det}</Modal> : null}</>
  if (!wide) return cur ? <div className="pl-pane"><div className="pl-t"><button className="ib" onClick={() => setSel('')} title="습관 목록으로" aria-label="습관 목록으로"><Icon n="back" size={14} /></button><h2>습관</h2></div><div className="pl-sc">{det}</div></div> : list
  return <div className="pl-cols" style={{ gridTemplateColumns: 'minmax(0,1fr) 0 404px' }}>{list}<i className="td-div" /><div className="pl-pane"><div className="pl-sc">{det}</div></div></div>
}

// ───────── 오늘 화면 ─────────
const right = (h: HabitView): string => (h.per !== 'day' ? `${h.per === 'week' ? '주' : '달'} ${h.value}/${amount(h, h.goal)}` : h.goal > 1 || h.unit === 'min' ? (h.value && !h.done ? `${h.value}/${amount(h, h.goal)}` : amount(h, h.goal)) : '')
export function TodayHabits({ a, phone, say, go, open, chips }: { a: Acts; phone?: boolean; say: Say; go: Go; open: () => void; /** OT · «오늘» 맨 위 — 이름만 한 줄로 늘어놓고 누르면 체크한다 */ chips?: boolean }) {
  const { habits, habitIdle: idle = 0, day } = a.d, free = useFocusIdle() && !phone
  const put = (l: { key: string; n: number; small: boolean }[]) => a.c.act({ act: 'habit-put', days: l.map((x) => ({ ...x, d: day })) }), was = (h: HabitView & { key: string }) => ({ key: h.key, n: h.today, small: h.small })
  const undo = (l: (HabitView & { key: string })[]) => ({ label: '되돌리기', run: async () => { await put(l.map(was)) } })
  const tap = async (h: HabitView & { key: string }) => {
    if (h.per !== 'day') { if (await a.c.act({ act: 'habit', key: h.key, n: bit(h) })) say(`${h.name} ${amount(h, bit(h))} 더했어요`, undo([h])); return }
    if (await put([{ key: h.key, n: h.done ? 0 : h.today + h.goal - h.value, small: false }])) say(h.done ? `${h.name} 오늘 것을 뺐어요` : `${h.name} 오늘 했어요`, undo([h]))
  }
  const row = (h: HabitView & { key: string }) => <div key={h.key} className={`hb-tr ${h.done ? 'fin' : ''}`} data-habit={h.key}><Tick h={h} on={h.done} small={h.small && h.value < h.goal} size={phone ? 16 : 12} tap={() => void tap(h)} /><button className="nm el" onClick={() => void tap(h)}>{h.name}</button>
    {free && h.unit === 'min' && !h.done ? <button className="btn sm" onClick={() => void startHabit(h.key, (id) => goOf(go, id), say)}><Icon n="play" size={12} />집중</button> : null}<span className="rt num">{right(h)}</span></div>
  if (chips) return habits.length ? <div className="hb-chs" data-g="t-hab" role="group" aria-label="오늘 습관">{habits.map((h) => <button key={h.key} className={`hb-ch ${h.done ? 'on' : ''}`} data-habit={h.key} aria-pressed={h.done} title={`${h.name} · ${right(h)}`} onClick={() => void tap(h)}><i aria-hidden /><span className="el">{h.name}</span></button>)}</div> : null
  const groups = [...new Set(habits.map((h) => h.group).filter((x): x is string => !!x))]
  return <section className="hb-td" data-g="t-hab">
    <div className="td-sec"><button className="go" onClick={open}><b>습관</b><Icon n="chev" size={phone ? 12 : 10} /></button><span className="sp" />{habits.length || idle ? null : <button className="btn ghost sm" onClick={open}>습관 더하기</button>}</div>
    {groups.map((g) => { const l = habits.filter((h) => h.group === g), left = l.filter((h) => !h.done && h.per === 'day'); return <div key={g} className="hb-gp"><div className="hh"><b>{groupName(g)}</b><span className="num">{l.filter((h) => h.done).length}/{l.length}</span><span className="sp" />{left.length > 1 ? <button className="btn sm" onClick={() => void put(left.map((h) => ({ key: h.key, n: h.today + h.goal - h.value, small: false }))).then((r) => { if (r) say(`${groupName(g)} ${left.length}개를 체크했어요`, undo(left)) })}>한 번에 체크</button> : null}</div>{l.map(row)}</div> })}
    {habits.filter((h) => !h.group).map(row)}
    {habits.length || idle ? null : <div className="td-none">날마다 하고 싶은 것을 적어 두면 여기서 누르기만 하면 돼요.</div>}
    {idle ? <button className="hb-lnk" onClick={open}>4주 동안 비어 있던 습관 {idle}개 보기</button> : null}
  </section>
}
