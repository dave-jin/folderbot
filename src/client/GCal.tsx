import { type ReactNode, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { errText } from './errText'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { Modal } from './Modal'
import type { Say } from './Sheets'
import { minText, whenText, type Acts, type Ctl } from './dayParts'
import { hm, toMin, type CalEvent, type CalInfo, type TodayData } from '../core/day'

/**
 * 구글 캘린더 (GC · 2026-12-26 Dave «정보가 수정될 수 있어야 하며, 캘린더별 보기가 가능해야 한다») — 로그인 · 캘린더 고르기 · 일정 하나 고치기.
 * 시간표(`TimeGrid`)와 «오늘» · «할 일» 이 같은 것을 쓴다. 약속은 PRD 4.10.
 * 화면이 막는 것(보기만 하는 일정)과 별개로 메인이 다시 살핀다 — 여기의 `canEdit` 는 단추를 보일지만 정한다.
 */
type Cal = TodayData['cal']
/** 이 일정을 여기서 고칠 수 있나 */
export const canEdit = (e: CalEvent, cal: Pick<Cal, 'by' | 'login'>): boolean => !!e.cal && !e.lock && !e.allDay && !cal.by && !cal.login?.need
const whyNot = (e: CalEvent, cal: Pick<Cal, 'by' | 'login'>): string => (cal.by ? `구글 일정은 ${cal.by} 에서 고쳐요` : !e.cal ? '구글에 직접 이으면 여기서 고칠 수 있어요' : cal.login?.need ? '구글 로그인이 풀려서 지금은 볼 수만 있어요' : e.lock ?? (e.allDay ? '종일 일정' : ''))
/** 기본 캘린더의 이름은 구글이 메일 주소로 준다 — 좁은 자리에 주소를 늘어놓지 않는다 */
export const calName = (c: CalInfo): string => (c.primary && c.name.includes('@') ? '내 캘린더' : c.name)

// ───────── 고치기 ─────────
export interface EvTo { title: string; day: string; at: number; min: number }
export const slotOf = (e: CalEvent, day: string): EvTo => ({ title: e.title, day, at: e.from, min: e.to - e.from })
export const editEvent = (c: Ctl, e: CalEvent, was: EvTo, to: EvTo, today: string): Promise<boolean> => c.during(edit(c, e, was, to, today))
const dropEvent = (c: Ctl, e: CalEvent, was: EvTo): Promise<boolean> => c.during(drop(c, e, was))
async function edit(c: Ctl, e: CalEvent, was: EvTo, to: EvTo, today: string): Promise<boolean> {
  const r = await c.act({ act: 'ev-edit', cal: e.cal, id: e.id, was, to }); if (!r) return false
  const moved = to.day !== was.day || to.at !== was.at
  c.did(moved ? `«${to.title}» 을 ${whenText(to.day, to.at, today)} 로 옮겼어요` : to.min !== was.min ? `«${to.title}» 을 ${minText(to.min)}으로 바꿨어요` : '일정 이름을 바꿨어요', () => c.act({ act: 'ev-edit', cal: e.cal, id: e.id, was: to, to: was }))
  return true
}
async function drop(c: Ctl, e: CalEvent, was: EvTo): Promise<boolean> {
  const r = await c.act({ act: 'ev-drop', cal: e.cal, id: e.id, was }); if (!r) return false
  c.did(`«${e.title}» 을 구글에서 지웠어요`, () => c.act({ act: 'ev-revive', cal: e.cal, id: e.id })); return true
}

/** 일정 하나 — 고칠 수 있으면 적는 칸이, 아니면 까닭이 선다 */
export function EventCard({ a, e, after }: { a: Acts; e: CalEvent; after?: () => void }) {
  const { cal } = a.d, day = a.d.day, was = slotOf(e, day), c = cal.cals?.find((x) => x.id === e.cal), edit = canEdit(e, cal)
  const [v, setV] = useState({ title: e.title, day, from: hhmm(e.from), to: hhmm(e.to) }), [busy, setBusy] = useState(false)
  const from = toMin(v.from), end = v.to === '00:00' ? 1440 : toMin(v.to), min = from !== undefined && end !== undefined ? end - from : 0
  const ok = !!v.title.trim() && /^20\d\d-\d\d-\d\d$/.test(v.day) && (min >= 5 || (min > 0 && min === was.min)), to: EvTo = { title: v.title.trim(), day: v.day, at: from ?? 0, min }
  const same = to.title === was.title && to.day === was.day && to.at === was.at && to.min === was.min
  const run = async (f: Promise<boolean>) => { setBusy(true); const r = await f; setBusy(false); if (r) after?.() }
  const link = e.url ? <a className="ib" href={e.url} target="_blank" rel="noreferrer" title="구글 캘린더에서 열기" aria-label="구글 캘린더에서 열기"><Icon n="open" size={14} /></a> : null
  const src = <span className="src"><Dot c={c} /><span className="el">{c ? calName(c) : '구글 캘린더'}</span></span>
  if (!edit) { const why = whyNot(e, cal); return <div className="gc-ev"><div className="hd">{src}<span className="sp" />{link}</div><b className="tt">{e.title}</b><span className="wh">{e.allDay ? `${whenText(day, undefined, a.today)} 하루 종일` : `${whenText(day, e.from, a.today)}–${hm(e.to)}`}</span>{why ? <span className="why">{why}{cal.by || !e.cal || cal.login?.need ? '' : ' — 여기서는 볼 수만 있어요'}</span> : null}</div> }
  return <form className="gc-ev" onSubmit={(x) => { x.preventDefault(); if (ok && !same && !busy) void run(editEvent(a.c, e, was, to, a.today)) }}>
    <div className="hd">{src}<span className="sp" />{link}<button type="button" className="ib" disabled={busy} onClick={() => void run(dropEvent(a.c, e, was))} title="일정 지우기" aria-label="일정 지우기"><Icon n="trash" size={14} /></button></div>
    <input className="nm" value={v.title} onChange={(x) => setV({ ...v, title: x.target.value })} aria-label="일정 이름" />
    <div className="rw"><input type="date" value={v.day} onChange={(x) => setV({ ...v, day: x.target.value })} aria-label="날짜" /></div>
    <div className="rw"><input type="time" value={v.from} onChange={(x) => { const n = toMin(x.target.value); setV({ ...v, from: x.target.value, ...(n !== undefined && min > 0 && n + min <= 1440 ? { to: hhmm(n + min) } : {}) }) }} aria-label="시작" /><span>–</span><input type="time" value={v.to} onChange={(x) => setV({ ...v, to: x.target.value })} aria-label="끝" /><span className="len">{min > 0 ? minText(min) : ''}</span></div>
    {min < 5 && min !== was.min && from !== undefined && end !== undefined ? <span className="why">{min > 0 ? '5분보다 짧게는 못 바꿔요' : '끝이 시작보다 늦어야 해요'}</span> : null}
    <button className="btn primary" disabled={!ok || same || busy}>{busy ? '보내는 중' : '저장'}</button>
  </form>
}
const hhmm = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const tint = (c?: { color?: string }) => (c?.color ? ({ '--c': c.color } as React.CSSProperties) : undefined)
export function Dot({ c }: { c?: CalInfo }) { return <i className="gc-dot" style={tint(c)} aria-hidden /> }

// ───────── 캘린더 고르기 ─────────
export function CalBtn({ a, login, phone }: { a: Acts; login: Login; phone?: boolean }) {
  const [at, setAt] = useState<Anchor | null>(null), on = a.d.cal.cals?.filter((c) => c.on).length ?? 0
  return <><button className="ib gc-btn" onClick={(e) => setAt(anchorOf(e.currentTarget, { right: true }))} title={on ? `캘린더 고르기 · ${on}개 보는 중` : '구글 캘린더'} aria-label="캘린더 고르기" aria-haspopup="menu"><Icon n="cal" size={phone ? 18 : 14} />{on ? <span>{on}</span> : null}</button>
    {at ? <CalPop a={a} at={at} login={login} onClose={() => setAt(null)} /> : null}</>
}
export function CalPop({ a, at, login, onClose }: { a: Acts; at: Anchor; login: Login; onClose: () => void }) {
  const { cal } = a.d, [mine, setMine] = useState<Record<string, boolean>>({}), [busy, setBusy] = useState(false)
  const flip = async (c: CalInfo, on: boolean) => { setMine((m) => ({ ...m, [c.id]: on })); await a.c.act({ act: 'cal-show', id: c.id, on }); setMine(({ [c.id]: _, ...m }) => m) }
  return <Float at={at} onClose={onClose} className="menu gc-pop" width={264}>
    <div className="hd"><span className="b"><b>구글 캘린더</b><span className="el">{cal.account}</span></span><button className="ib" disabled={busy} onClick={() => { setBusy(true); void a.c.act({ act: 'cal-refresh' }).then(() => setBusy(false)) }} title="일정 새로 읽기" aria-label="일정 새로 읽기"><Icon n="sync" size={14} /></button></div>
    {cal.cals?.length ? <div className="l">{cal.cals.map((c) => { const on = mine[c.id] ?? c.on; return <button key={c.id} role="menuitemcheckbox" aria-checked={on} className={on ? 'on' : ''} data-cal={c.id} onClick={() => void flip(c, !on)}><i className="gc-ck" style={tint(c)}>{on ? <Icon n="check" size={12} /> : null}</i><span className="el">{calName(c)}</span>{c.bad ? <span className="k bad">못 읽음</span> : c.write ? null : <span className="k">보기만</span>}</button> })}</div> : null}
    {cal.via === 'gog' && cal.login?.can ? <button onClick={() => { onClose(); login.go() }}><Icon n="plug" size={14} />구글에 직접 잇기</button> : null}
    <button onClick={() => { onClose(); void a.c.act({ act: 'cal', on: false }) }}><Icon n="x" size={14} />캘린더 그만 보기</button>
  </Float>
}

// ───────── 로그인 ─────────
interface Bridge { loginCatch?: (port: number, state: string) => Promise<{ ok: boolean; back?: string; own?: boolean }>; loginStop?: () => Promise<void> }
const bridge = (): Bridge | undefined => (window as unknown as { folderbotDesktop?: Bridge }).folderbotDesktop
export interface Login { go: () => void; stop: () => void; busy: boolean; ui: ReactNode; /** 돌아온 주소를 붙여 넣는 창 — 앱이 다시 읽혀 창을 잃었을 때도 연다. 맥 앱은 스스로 받으니 없다 */ paste?: () => void }
/**
 * 로그인은 사람이 앞에 있는 기기의 브라우저에서 한다. 맥 앱이면 돌아온 주소를 앱이 받아 메인에 넘기고(메인이면 메인의 문이 바로 받는다),
 * 폰이나 브라우저로 쓰는 중이면 돌아온 주소를 붙여 넣는다.
 */
export function useLogin(cal: Cal | undefined, say: Say): Login {
  const [busy, setBusy] = useState(false), [box, setBox] = useState<{ url?: string } | null>(null), waited = useRef(false)
  const wait = !!cal?.login?.wait
  const linked = cal?.via === 'google' && !cal.login?.need && !cal.out; useEffect(() => { if (linked) setBox(null) }, [linked])   // 기다리는 모습을 못 볼 만큼 빨리 이어질 수도 있다
  useEffect(() => { if (wait) waited.current = true; else if (waited.current) { waited.current = false; setBox(null) } }, [wait])   // 이어졌거나 그만뒀다
  const send = async (body: Record<string, unknown>) => { try { await api('/today/cal/login', { body }); return true } catch (e) { say(errText('구글에 못 이었어요', e)); return false } }
  const go = async () => {
    if (busy) return; setBusy(true)
    try {
      const r = await api<{ url: string; port: number; state: string }>('/today/cal/login', { body: { act: 'start' } }), b = bridge()
      if (!b?.loginCatch) { setBox({ url: r.url }); return }
      const got = b.loginCatch(r.port, r.state); window.open(r.url, '_blank', 'noopener'); setBusy(false)
      const back = await got; if (back.ok && back.back) await send({ act: 'finish', back: back.back })
    } catch (e) { say(errText('구글 로그인을 못 열었어요', e)) } finally { setBusy(false) }
  }
  const stop = () => { setBox(null); void bridge()?.loginStop?.(); void send({ act: 'cancel' }) }
  return { go: () => void go(), stop, busy, ...(bridge()?.loginCatch ? {} : { paste: () => setBox((b) => b ?? {}) }), ui: box ? <PasteBox url={box.url} onSend={(back) => send({ act: 'finish', back })} onClose={stop} onDone={() => setBox(null)} /> : null }
}
function PasteBox({ url, onSend, onClose, onDone }: { url?: string; onSend: (back: string) => Promise<boolean>; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(''), [busy, setBusy] = useState(false), ok = /^https?:\/\/(127\.0\.0\.1|localhost):\d+\/.*[?&]state=/.test(v.trim())
  return <Modal size="s" cls="td-sheet gc-login" title="구글 캘린더 잇기" onClose={onClose}><form className="gc-in" onSubmit={(e) => { e.preventDefault(); if (!ok || busy) return; setBusy(true); void onSend(v.trim()).then((r) => { setBusy(false); if (r) onDone() }) }}>
    {url ? <><p>구글에서 로그인하고 «허용» 을 눌러 주세요.</p>
    <a className="btn primary" href={url} target="_blank" rel="noreferrer">구글에서 로그인</a></> : null}
    <p>허용한 뒤 «연결할 수 없음» 화면이 나오면 정상이에요. 그 화면의 주소를 모두 복사해 붙여 넣어 주세요.</p>
    <input value={v} onChange={(e) => setV(e.target.value)} placeholder="http://127.0.0.1:…" aria-label="돌아온 주소" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
    {v.trim() && !ok ? <span className="why">http://127.0.0.1 로 시작하는 주소여야 해요</span> : null}
    <button className="btn" disabled={!ok || busy}>{busy ? '잇는 중' : '잇기'}</button>
  </form></Modal>
}
