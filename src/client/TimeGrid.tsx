import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { CAL_TEXT, Cs, SlotCtl, keyOf, minText, whenText, type Acts } from './dayParts'
import { plainTitle } from '../core/docTodo'
import { WHOLE, clashOf, hm, layoutCols, looseOf, snap, timedOf, type CalEvent, type DayTodo, type Span } from '../core/day'

/**
 * 시간표 (TS · 2026-12-25 Dave «24시까지가 안 나오고 밑에가 잘려 · 위아래가 꽉 채워져야 해 · 간격도 내가 조정 · 칸에서 바로 완료»)
 * «오늘» 의 하루와 «할 일» 의 하루 · 한 주가 같은 것을 쓴다. 날마다 `Acts` 하나를 받아 열로 세운다.
 *
 * - 늘 0시부터 24시. 제 스크롤 칸을 가져 창 아래까지 닿고, 간격을 아무리 줄여도 하루가 칸 높이보다 짧아지지 않는다(아래가 비지 않는다).
 * - 간격: [−][＋] · ⌘(또는 ctrl)+휠 · 트랙패드 벌리기. 기기마다 기억한다. 바꿀 때 보던 시각은 제자리에 있다.
 * - 칸: 왼쪽 네모로 끝내고, 끌어서 옮기고, 아래 가장자리를 끌어 길이를 바꾼다. 폰은 길게 눌러 옮긴다. 모두 칸을 누르면 나오는 단추로도 된다.
 * - 빈 자리를 두 번 누르면 그 시각에 바로 적는다.
 */
const PAD = 12            // 0:00 과 24:00 글자가 안 잘리게 위아래로 두는 자리
const STEP = 15
const DAY = 24 * 60
const NEAR = 80           // 폰 «오늘» 의 세 시간짜리는 늘 이 간격

// ───────── 간격 ─────────
const STEPS = [32, 40, 48, 56, 64, 80, 96, 120, 160], ZKEY = 'fb:day-gap'
export interface Gap { /** 고른 간격(한 시간의 높이 px) */ px: number; /** 칸 높이에 하루가 꽉 차는 간격 — 이보다 좁게는 안 된다 */ fit: number; set: (px: number) => void; setFit: (px: number) => void }
export function useGap(phone?: boolean): Gap {
  const [px, setPx] = useState(() => { try { return Number(localStorage.getItem(ZKEY)) || (phone ? 64 : 56) } catch { return 56 } }); const [fit, setFit] = useState(0)
  const set = (v: number) => { const n = Math.min(200, Math.max(20, v)); setPx(n); try { localStorage.setItem(ZKEY, String(Math.round(n))) } catch { /* 꽉 찬 저장소 */ } }
  return { px, fit, set, setFit }
}
export function GapBtns({ g }: { g: Gap }) {
  const now = Math.max(g.px, g.fit), up = STEPS.find((x) => x > now + 1), down = [...STEPS].reverse().find((x) => x < now - 1 && x > g.fit) ?? (now > g.fit + 1 ? g.fit : undefined)
  return <span className="tg-gap" role="group" aria-label="시간 간격"><button disabled={down === undefined} onClick={() => g.set(down!)} aria-label="시간 간격 좁게" title="간격 좁게 (⌘ 누르고 휠)">−</button><button disabled={up === undefined} onClick={() => g.set(up!)} aria-label="시간 간격 넓게" title="간격 넓게 (⌘ 누르고 휠)">+</button></span>
}

// ───────── 끌기 ─────────
/** 끌고 있는 할 일 — 브라우저는 끄는 동안 dataTransfer 를 못 읽게 해서 여기 적어 둔다 */
export const drag: { cur: { t: DayTodo; off: number } | null } = { cur: null }
/** UN · 폴더 화면의 할 일 칸 — 시간표가 떠 있는 동안 목록의 줄을 시간표가 아는 할 일로 바꿔 준다 */
export const book: { find: ((botId: string, line: number, title: string, rel?: string) => DayTodo | undefined) | null; unplace: ((t: DayTodo) => void) | null } = { find: null, unplace: null }
/** 목록 줄을 집었다 — 시간표가 없으면 아무 일도 없다 */
export function lift(e: React.DragEvent, botId: string, t: { line: number; title: string; done: boolean }, rel?: string): void {
  const x = t.done ? undefined : book.find?.(botId, t.line, t.title, rel); if (!x) return
  drag.cur = { t: x, off: 0 }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title)
}
export function dragProps(t: DayTodo, off = false) {
  return { draggable: !off, onDragStart: (e: React.DragEvent) => { drag.cur = { t, off: 0 }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title) }, onDragEnd: () => { drag.cur = null } }
}
/** 놓을 자리 — 레일 줄 · 종일 칸 · 목록. 끌고 있는 동안만 켜진다 */
export function useDrop(onDrop: (t: DayTodo) => void, ok: (t: DayTodo) => boolean = () => true) {
  const [over, setOver] = useState(false); const cur = () => (drag.cur && ok(drag.cur.t) ? drag.cur.t : null)
  return { over, props: { onDragOver: (e: React.DragEvent) => { if (!cur()) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true) }, onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }, onDrop: (e: React.DragEvent) => { const t = cur(); setOver(false); if (!t) return; e.preventDefault(); e.stopPropagation(); drag.cur = null; onDrop(t) } } }
}
/** 손가락 끌기가 시간표에 알리는 길 — 화면에 선 시간표 하나가 건다 */
const finger: { over: ((x: number, y: number) => void) | null; drop: ((go: boolean) => void) | null } = { over: null, drop: null }
/** 폰 — 길게 누르면 집힌다. 그 전에 움직이면 스크롤이다 */
export function hold(e: React.TouchEvent, t: DayTodo): void {
  if (e.touches.length !== 1 || t.done) return
  const p0 = { x: e.touches[0].clientX, y: e.touches[0].clientY }; let chip: HTMLElement | null = null
  const move = (ev: TouchEvent) => {
    const p = ev.touches[0]; if (!p) return
    if (!chip) { if (Math.hypot(p.clientX - p0.x, p.clientY - p0.y) > 8) end(false); return }
    ev.preventDefault(); chip.style.transform = `translate(${p.clientX}px, ${p.clientY}px)`; finger.over?.(p.clientX, p.clientY)
  }
  const up = (ev: TouchEvent) => { if (chip) ev.preventDefault(); end(ev.type === 'touchend') }   // 놓은 손가락이 그 자리를 «누른» 것으로 이어지지 않게
  const end = (go: boolean) => {
    window.clearTimeout(tm); document.removeEventListener('touchmove', move); document.removeEventListener('touchend', up); document.removeEventListener('touchcancel', up)
    if (chip) { chip.remove(); chip = null; finger.drop?.(go); drag.cur = null }
  }
  const tm = window.setTimeout(() => { chip = document.createElement('div'); chip.className = 'tg-chip'; chip.textContent = t.title; chip.style.transform = `translate(${p0.x}px, ${p0.y}px)`; document.body.appendChild(chip); drag.cur = { t, off: 0 }; navigator.vibrate?.(10); finger.over?.(p0.x, p0.y) }, 380)
  document.addEventListener('touchmove', move, { passive: false }); document.addEventListener('touchend', up, { passive: false }); document.addEventListener('touchcancel', up)
}

// ───────── 시간표 ─────────
type Cell = Span & ({ k: 't'; t: DayTodo } | { k: 'e'; e: CalEvent })
const nameOf = (x: Cell) => (x.k === 't' ? x.t.title : x.e.title)
interface Ghost { day: string; at: number; min: number; over: boolean }

export interface TimeGridP {
  /** 날마다 하나 — 하루면 하나, 한 주면 일곱 */
  days: Acts[]
  gap: Gap
  phone?: boolean
  /** 이 창만 — 폰 «오늘» 의 지금부터 세 시간. 스크롤 칸 없이 바깥 스크롤에 얹힌다 */
  near?: Span
  /** 칸을 누르면 옆에 메뉴를 띄운다. 아니면 고르기만 하고 화면이 시트를 연다 */
  menu: boolean
  /** 이 폴더의 화면이면 그 폴더 — 다른 폴더의 일은 한 발 물러나 보인다 */
  mine?: string
  /** 일정을 눌렀을 때 그 자리에 작은 설명 — «고른 일» 칸이 없는 화면 */
  evPop?: boolean
  /** 요일 머리 — 한 주일 때 */
  head?: boolean
  onDay?: (day: string) => void
  /** 할 일 하나를 자세히 — 주면 종일 줄과 칸 메뉴의 제목, 메뉴가 없는 화면(폰)의 칸이 이것을 부른다 */
  onOpen?: (key: string) => void
  /** 빈 자리에 적기 */
  onAdd?: (text: string, day: string, at: number) => void
}
export function TimeGrid(p: TimeGridP) {
  const { days, gap, phone, near } = p; const sc = useRef<HTMLDivElement>(null); const [h, setH] = useState(0)
  const ppm = near ? NEAR / 60 : Math.max(gap.px / 60, h ? (h - PAD * 2) / DAY : 0), nowA = days.find((a) => a.d.day === a.today), now = nowA?.now ?? 0
  useEffect(() => { const el = sc.current; if (!el || near) return; const f = () => { setH(el.clientHeight); gap.setFit(((el.clientHeight - PAD * 2) / DAY) * 60) }; f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect() }, [!!near]) // eslint-disable-line react-hooks/exhaustive-deps
  // 간격이나 창 높이가 바뀌어도 보던 시각은 제자리에 — 짚은 자리(휠)가 있으면 그 시각, 없으면 칸 가운데
  const was = useRef(0), keep = useRef<{ m: number; y: number } | null>(null), mid = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = sc.current; if (!el || !h || near) return
    if (!was.current) el.scrollTop = (nowA ? now : 9 * 60) * ppm + PAD - h * 0.3   // 처음에는 지금이 위에서 세 번째쯤 줄에
    else if (was.current !== ppm) { const flat = was.current * DAY + PAD * 2 <= h + 1, k = keep.current ?? (flat || mid.current === null ? { m: now, y: Math.min(h * 0.3, now * was.current + PAD) } : { m: mid.current, y: h / 2 }); el.scrollTop = k.m * ppm + PAD - k.y }
    was.current = ppm; keep.current = null; mid.current = (el.scrollTop + h / 2 - PAD) / ppm
  }, [ppm, h]) // eslint-disable-line react-hooks/exhaustive-deps
  const live = useRef({ ppm, gap }); live.current = { ppm, gap }
  useEffect(() => {
    const el = sc.current; if (!el || near) return
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const v = live.current, y = e.clientY - el.getBoundingClientRect().top; keep.current = { m: (el.scrollTop + y - PAD) / v.ppm, y }; v.gap.set(v.ppm * 60 * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01)) }
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel)
  }, [!!near]) // eslint-disable-line react-hooks/exhaustive-deps

  const [ghost, setGhost] = useState<Ghost | null>(null); const box = useRef<HTMLDivElement>(null)
  const win = near ?? WHOLE
  /** 화면의 한 점 → 어느 날 몇 시 */
  const spot = (x: number, y: number): Ghost | null => {
    const c = drag.cur, el = c && [...(box.current?.querySelectorAll<HTMLElement>('.tg-col') ?? [])].find((q) => { const r = q.getBoundingClientRect(); return x >= r.left && x < r.right }); if (!c || !el) return null
    const a = days.find((v) => v.d.day === el.dataset.day); if (!a || a.d.day < a.today) return null   // 지난 날에는 못 놓는다
    const at = Math.max(win.from, Math.min(win.to - STEP, DAY - Math.min(DAY, Math.max(STEP, c.t.min)), snap((y - el.getBoundingClientRect().top - PAD - c.off) / ppm + win.from)))
    return { day: a.d.day, at: Math.floor(at / STEP) * STEP, min: c.t.min, over: !!clashOf(a.d.todos, a.d.cal.events, { ...c.t, at }) }
  }
  const show = (g: Ghost | null) => setGhost((o) => (o && g && o.day === g.day && o.at === g.at ? o : g))
  const put = (g: Ghost | null) => { const t = drag.cur?.t, a = g && days.find((v) => v.d.day === g.day); drag.cur = null; setGhost(null); if (t && a && g && !(t.sched === g.day && t.at === g.at)) void a.place(t, g.at) }
  const fg = useRef<Ghost | null>(null)
  useEffect(() => {
    if (!phone || near) return
    const over = (x: number, y: number) => { const el = sc.current, r = el?.getBoundingClientRect(); if (!el || !r) return; if (y < r.top || y > r.bottom) { fg.current = null; show(null); return } if (y < r.top + 44) el.scrollTop -= 10; else if (y > r.bottom - 44) el.scrollTop += 10; fg.current = spot(x, y - 24); show(fg.current) }
    const drop = (go: boolean) => { put(go ? fg.current : null); fg.current = null }
    finger.over = over; finger.drop = drop; return () => { if (finger.over === over) { finger.over = null; finger.drop = null } }
  })
  const hours: number[] = []; for (let m = Math.ceil(win.from / 60) * 60; m <= win.to; m += 60) hours.push(m)
  const y = (m: number) => (m - win.from) * ppm + PAD, showNow = !!nowA && now >= win.from && now <= win.to
  const inner = <div ref={box} className={`td-grid ${ghost ? 'drop' : ''} ${days.length > 1 ? 'wk' : ''}`} style={{ height: (win.to - win.from) * ppm + PAD * 2 }} aria-label="시간표"
    onDragOver={(e) => { if (!drag.cur) return; const g = spot(e.clientX, e.clientY); show(g); if (g) { e.preventDefault(); e.dataTransfer.dropEffect = 'move' } }}
    onDragLeave={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setGhost(null) }}
    onDrop={(e) => { if (!drag.cur) return; e.preventDefault(); put(spot(e.clientX, e.clientY)) }}>
    {hours.map((m) => <div key={m} className={`hr ${showNow && Math.abs(m - now) * ppm < 13 ? 'hid' : ''}`} style={{ top: y(m) }}><span>{hm(m)}</span></div>)}
    {ppm * 60 >= 72 ? hours.slice(0, -1).map((m) => <div key={`h${m}`} className="hf" style={{ top: y(m + 30) }} />) : null}
    {showNow ? <div className="nwt" style={{ top: y(now) }}>{hm(now)}</div> : null}
    <div className="tg-cols">{days.map((a) => <DayCol key={a.d.day} a={a} p={p} win={win} ppm={ppm} ghost={ghost?.day === a.d.day ? ghost : null} end={() => setGhost(null)} />)}</div>
  </div>
  if (near) return inner
  return <div className="tg">
    {p.head ? <div className="tg-h"><span className="tg-g" />{days.map((a) => { const [, , dd] = a.d.day.split('-'); const w = new Date(`${a.d.day}T12:00`).getDay(); return <button key={a.d.day} className={`${a.d.day === a.today ? 'now' : ''} ${w === 0 || w === 6 ? 'end' : ''}`} onClick={() => p.onDay?.(a.d.day)} title="이날만 보기">{'일월화수목금토'[w]}<b>{Number(dd)}</b></button> })}</div> : null}
    <AllDay days={days} head={!!p.head} onOpen={p.onOpen} />
    <div ref={sc} className="tg-sc" onScroll={(e) => { if (was.current) mid.current = (e.currentTarget.scrollTop + h / 2 - PAD) / was.current }}>{inner}</div>
  </div>
}

/** 종일 줄 — 종일 일정과, 한 주에서는 시각 없이 그날 하기로 한 일. 여기에 놓으면 그날로만 옮긴다 */
function AllDay({ days, head, onOpen }: { days: Acts[]; head: boolean; onOpen?: (key: string) => void }) {
  if (!head && !days.some((a) => a.d.cal.events.some((e) => e.allDay))) return null
  return <div className="tg-ad"><span className="tg-g">종일</span>{days.map((a) => <AllCell key={a.d.day} a={a} head={head} onOpen={onOpen} />)}</div>
}
const PEEK = 3
function AllCell({ a, head, onOpen }: { a: Acts; head: boolean; onOpen?: (key: string) => void }) {
  const dr = useDrop((t) => { if (!(t.sched === a.d.day && t.at === undefined)) a.toDay(t) }, () => a.d.day >= a.today); const [all, setAll] = useState(false)
  const ev = a.d.cal.events.filter((e) => e.allDay), todo = head ? looseOf(a.d.todos).filter((t) => !t.done) : [], n = ev.length + todo.length, room = all || n <= PEEK ? n : PEEK - 1
  return <div className={`cell ${dr.over ? 'over' : ''}`} data-day={a.d.day} {...dr.props}>
    {ev.slice(0, room).map((e) => <button key={e.id} className="ev el" onClick={() => a.c.setSel(`e:${e.id}`)} title={e.title}>{e.title}</button>)}
    {todo.slice(0, Math.max(0, room - ev.length)).map((t) => <button key={keyOf(t)} className={`el ${a.c.sel === keyOf(t) ? 'on' : ''}`} onClick={() => { a.c.setSel(keyOf(t)); onOpen?.(keyOf(t)) }} title={`${t.title} · ${t.folder}`} {...dragProps(t)}>{plainTitle(t.title)}</button>)}
    {n > PEEK ? <button className="mo" onClick={() => setAll(!all)}>{all ? '접기' : `+${n - room}`}</button> : null}
  </div>
}

function DayCol({ a, p, win, ppm, ghost, end }: { a: Acts; p: TimeGridP; win: Span; ppm: number; ghost: Ghost | null; end: () => void }) {
  const { d, c } = a; const { phone } = p, many = p.days.length > 1, minPx = phone ? 44 : 20
  const [pop, setPop] = useState<{ at: Anchor; items: Cell[] } | null>(null), [evp, setEvp] = useState<{ at: Anchor; e: CalEvent } | null>(null)
  const [menu, setMenu] = useState<{ at: Anchor; key: string; by: HTMLElement } | null>(null); const mt = menu ? d.todos.find((t) => keyOf(t) === menu.key && t.at !== undefined && !t.done) : undefined
  const [draft, setDraft] = useState<number | null>(null)
  // 길이 끌기 — 놓을 때 한 번만 보낸다. 고친 자료가 오면 끌던 값을 버린다
  const [rz, setRz] = useState<{ key: string; min: number } | null>(null), rzOn = useRef(false); useEffect(() => { if (!rzOn.current) setRz(null) }, [d])
  const minOf = (t: DayTodo) => (rz?.key === keyOf(t) ? rz.min : t.min)
  const cells = useMemo<Cell[]>(() => [...timedOf(d.todos).map((t) => ({ k: 't' as const, t, from: t.at!, to: Math.min(DAY, t.at! + minOf(t)) })), ...d.cal.events.filter((e) => !e.allDay).map((e) => ({ k: 'e' as const, e, from: e.from, to: e.to }))].filter((x) => x.to > win.from && x.from < win.to).map((x) => ({ ...x, from: Math.max(x.from, win.from), to: Math.min(x.to, win.to) })), [d, win.from, win.to, rz]) // eslint-disable-line react-hooks/exhaustive-deps
  const { placed, more } = layoutCols(cells, minPx / ppm, phone || many ? 2 : 3)
  const y = (m: number) => (m - win.from) * ppm + PAD
  const pos = (from: number, to: number, col: number, cols: number) => ({ top: Math.min(y(from), y(win.to) - minPx) + 1, height: Math.max(minPx, (to - from) * ppm) - 2, left: `calc(2px + (100% - 6px) * ${col / cols})`, width: `calc((100% - 6px) / ${cols} - 2px)` })
  const open = (x: Cell, el?: HTMLElement) => {
    c.setSel(x.k === 't' ? keyOf(x.t) : `e:${x.e.id}`); if (!el) return
    const b = el.getBoundingClientRect(), at = { x: b.right + 292 > window.innerWidth ? Math.max(8, b.left - 292) : b.right + 8, y: b.top }
    if (x.k === 'e') { if (p.evPop) setEvp({ at: phone ? anchorOf(el) : at, e: x.e }) } else if (p.menu && !x.t.done) setMenu({ at, key: keyOf(x.t), by: el }); else p.onOpen?.(keyOf(x.t))
  }
  const grip = (e: React.PointerEvent, t: DayTodo) => {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); const el = e.currentTarget as HTMLElement, y0 = e.clientY, min0 = t.min, key = keyOf(t); let min = min0; rzOn.current = true; el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => { min = Math.max(STEP, Math.min(600, DAY - t.at!, snap(t.at! + min0 + (ev.clientY - y0) / ppm) - t.at!)); setRz({ key, min }) }
    const up = (ev: PointerEvent) => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); rzOn.current = false; if (ev.type === 'pointerup' && min !== min0) a.len(t, min); else setRz(null) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  const past = d.day < a.today
  return <div className={`tg-col ${d.day === a.today ? 'now' : ''}`} data-day={d.day}
    onDoubleClick={(e) => { if (e.target !== e.currentTarget || !p.onAdd || past || phone) return; setDraft(Math.max(win.from, Math.min(win.to - 30, Math.floor(((e.clientY - e.currentTarget.getBoundingClientRect().top - PAD) / ppm + win.from) / STEP) * STEP))) }}>
    {placed.map((q) => {
      const x = q.item, key = x.k === 'e' ? `e:${x.e.id}` : keyOf(x.t), px = Math.max(minPx, (q.to - q.from) * ppm), size = `${px >= (phone ? 52 : 38) ? 'tall' : ''} ${px >= (phone ? 76 : 58) ? 'xl' : ''}`, style = pos(q.from, q.to, q.col, q.cols)
      if (x.k === 'e') return <div key={key} data-kind="e" className={`blk ev ${c.sel === key ? 'on' : ''} ${size}`} style={style} title={`${x.e.title} · ${hm(x.e.from)}–${hm(x.e.to)} · 구글`}><button className="bb" onClick={(e) => open(x, e.currentTarget.parentElement!)}><span className="el">{x.e.title}</span><span className="s el">{hm(x.e.from)}–{hm(x.e.to)}</span></button></div>
      const t = x.t, min = minOf(t)
      return <div key={key} data-kind="t" data-cal={t.cal} className={`blk ${c.sel === key ? 'on' : ''} ${t.done ? 'fin' : ''} ${p.mine && t.botId !== p.mine ? 'oth' : ''} ${size}`} style={style} title={`${t.title} · ${hm(t.at!)}–${hm(t.at! + min)} · ${t.folder}${t.cal ? ` · 캘린더 ${CAL_TEXT[t.cal]}` : ''}`}
        draggable={!phone && !t.done} onDragStart={(e) => { if (rzOn.current) { e.preventDefault(); return } drag.cur = { t, off: e.clientY - e.currentTarget.getBoundingClientRect().top }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title) }} onDragEnd={() => { drag.cur = null; end() }}
        onTouchStart={phone && !p.near ? (e) => hold(e, t) : undefined}>
        <label className="hit"><input type="checkbox" className="chk" checked={t.done} onChange={() => a.done(t)} aria-label={`«${t.title}» 끝냄`} /></label>
        <button className="bb" onClick={(e) => open(x, e.currentTarget.parentElement!)}><span className="el">{plainTitle(t.title)}</span><span className="s el">{hm(t.at!)} · {minText(min)}{many || p.mine === t.botId ? '' : ` · ${t.folder}`}</span></button>
        {t.cal ? many || q.cols > 1 || t.cal === 'ok' ? <span className={`cs i ${t.cal}`} aria-label={`캘린더 ${CAL_TEXT[t.cal]}`}>{t.cal === 'ok' ? <Icon n="check" size={12} /> : null}</span> : <Cs cal={t.cal} /> : null}
        {phone || t.done ? null : <i className="rz" onPointerDown={(e) => grip(e, t)} title="끌어서 길이 바꾸기" />}
      </div>
    })}
    {more.map((m) => <button key={`m${m.from}`} className="blk ev more" style={pos(m.from, m.to, m.cols - 1, m.cols)} onClick={(e) => setPop({ at: anchorOf(e.currentTarget), items: m.items })} aria-label={`겹친 일 ${m.items.length}개 더 보기`}>+{m.items.length}</button>)}
    {ghost ? <div className={`gh ${ghost.over ? 'over' : ''}`} style={{ top: y(ghost.at), height: Math.max(minPx, ghost.min * ppm) }}>{hm(ghost.at)}{ghost.over ? ' · 겹쳐요' : ''}</div> : null}
    {draft !== null ? <form className="blk new" style={{ top: y(draft) + 1, height: Math.max(30, 30 * ppm) }} onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('t') ?? '').trim(); setDraft(null); if (v) p.onAdd!(v, d.day, draft) }}><input name="t" autoFocus placeholder={`${hm(draft)} 에 할 일`} aria-label={`${whenText(d.day, draft, a.today)} 에 할 일 적기`} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setDraft(null) } }} onBlur={(e) => { if (!e.currentTarget.value.trim()) setDraft(null) }} /></form> : null}
    {d.day === a.today && a.now >= win.from && a.now <= win.to ? <div className="nl" style={{ top: y(a.now) }} aria-label={`지금 ${hm(a.now)}`} /> : null}
    {menu && mt ? <Float at={menu.at} by={menu.by} onClose={() => setMenu(null)} className="menu td-pop" width={284}><div className="td-mh">{p.onOpen ? <button className="el" onClick={() => { setMenu(null); p.onOpen!(menu.key) }} title="자세히 보기 · 고치기">{plainTitle(mt.title)}</button> : <b className="el">{plainTitle(mt.title)}</b>}<span className="el">{whenText(d.day, mt.at, a.today)}–{hm(mt.at! + mt.min)} · {mt.folder}</span></div><SlotCtl key={menu.key} a={a} t={mt} after={() => setMenu(null)} /></Float> : null}
    {evp ? <Float at={evp.at} onClose={() => setEvp(null)} className="menu td-pop" width={260}><div className="td-mh"><b>{evp.e.title}</b><span>{hm(evp.e.from)}–{hm(evp.e.to)} · 구글 캘린더 일정</span></div></Float> : null}
    {pop ? <Float at={pop.at} onClose={() => setPop(null)} width={240}>{pop.items.map((x, i) => <button key={i} onClick={() => { setPop(null); open(x) }}><span className="el">{nameOf(x)}</span><span className="k">{hm(x.from)}</span></button>)}</Float> : null}
  </div>
}
