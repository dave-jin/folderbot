import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api'
import { dayShort, minText } from './dayParts'
import { errText } from './errText'
import { FocusGo } from './Focus'
import { Float, type Anchor } from './Float'
import { Icon } from './FolderBot'
import { askJump } from './jump'
import type { Say } from './Sheets'
import { useStore } from './store'
import { drag, lift } from './TimeGrid'
import { docName, plainTitle } from '../core/docTodo'
import { hasMin, readDesc } from '../core/day'
import { dueChipOf, dueText, quickDues, ymd } from '../core/due'
import { isDated, type DatedItem } from '../core/tasks'
import type { LineMeta } from '../core/todo'
import type { Bot, TodoItem } from '../core/types'

/** 문서 속 할 일의 화면 쪽 (UN · 2026-12-26 · docs/PRD.md §4.9) — 폴더의 «문서에 적은 일» 목록과 편집기 칩의 날짜 메뉴 */
interface DocRow { rel: string; items: TodoItem[] }
/** 그 문서의 그 줄로 */
export function goDoc(botId: string, rel: string, line: number, title: string, open: (rel: string) => void): void { askJump(`${botId}\u0000${rel}`, line + 1, [title.normalize('NFC').toLowerCase()]); open(rel) }

/** 줄 아래 한 마디 — 할 날 · 시각 · 걸리는 시간 · 어느 문서. 오늘 할 일이면 «오늘» 은 묶음 이름이 이미 말한다 */
export function TaskMeta({ t, rel, today }: { t: TodoItem; rel?: string; today: string }) {
  const d = t.sched && t.sched !== today ? dayShort(t.sched, today) : '', when = t.sched ? [d.length === 1 ? `${d}요일` : d, t.at ?? ''].filter(Boolean).join(' ') : '', min = hasMin(t.desc) ? readDesc(t.desc).min : 0
  if (!when && !min && !rel) return null
  return <span className="dmeta">{when ? <span className={`dwhen ${t.sched! < today ? 'late' : ''}`}>{when}</span> : null}{min ? <span>{minText(min)}</span> : null}{rel ? <span className="dfrom"><Icon n="doc" size={11} /><span className="el">{docName(rel)}</span></span> : null}</span>
}

export function useDocRows(botId: string, on = true): DatedItem[] {
  const { s } = useStore(), tick = s.docTick[botId] ?? 0
  const [got, setGot] = useState<{ id: string; rows: DocRow[] } | null>(null), gen = useRef(0)
  useEffect(() => { if (!on) return; const g = ++gen.current; void api<DocRow[]>(`/bots/${botId}/doctodo`).then((rows) => { if (g === gen.current) setGot({ id: botId, rows }) }).catch(() => { /* 옛 호스트 — 목록이 없을 뿐이다 */ }) }, [botId, tick, on])
  return useMemo(() => (got && got.id === botId ? got.rows.flatMap((r) => r.items.map((t) => ({ rel: r.rel, t }))) : []), [got, botId])
}

/** 문서에 적은 일 한 줄 */
export function DocRowView({ bot, rel, t, phone, onOpen, onFocus, say }: { bot: Bot; rel: string; t: TodoItem; phone?: boolean; onOpen: (rel: string) => void; /** 집중 시작 — 폰에는 없다 */ onFocus?: (t: TodoItem, rel: string) => void; say: Say }) {
  const today = ymd(new Date()), due = t.done || !t.due ? null : dueChipOf(t.due)
  const set = (on: boolean) => api('/today', { body: { act: 'done', botId: bot.id, rel, line: t.line, title: t.title, on } })
  const toggle = async () => { try { await set(!t.done); if (!t.done) say('끝냈어요', { label: '되돌리기', run: () => { void set(false).catch(() => {}) } }) } catch (e) { say(errText('할 일을 못 고쳤어요', e)) } }
  return <div className={`todo dtodo ${t.done ? 'done' : ''} ${phone ? 'ph' : ''}`} data-doc={rel} draggable={!phone && !t.done} onDragStart={(e) => lift(e, bot.id, t, rel)} onDragEnd={() => { drag.cur = null }}>
    <button className="bx" onClick={() => void toggle()} aria-label={t.done ? '되돌리기' : '완료'}>{t.done ? <Icon n="check" size={phone ? 13 : 9} /> : null}</button>
    <button className="tdb" onClick={() => goDoc(bot.id, rel, t.line, t.title, onOpen)} title={`${rel} 에서 보기`}><span className="tt">{plainTitle(t.title)}{due ? <span className={`duec sm ${due.tone}`} title={`${dueText(t.due!)} 마감`}>{due.text}</span> : null}</span><TaskMeta t={t} rel={rel} today={today} /></button>
    {onFocus && !t.done ? <span className="tools"><FocusGo cls="fgo" start={() => onFocus(t, rel)} /></span> : null}
  </div>
}

/** 문서에 적은 일 묶음 — `loose` 면 날짜 없는 것과 끝난 것만(날짜 있는 것은 위 묶음에 이미 섰다) */
export function DocTodoList({ bot, phone, loose, rows, onOpen, onFocus, say }: { bot: Bot; phone?: boolean; loose?: boolean; rows: DatedItem[]; onOpen: (rel: string) => void; onFocus?: (t: TodoItem, rel: string) => void; say: Say }) {
  const [all, setAll] = useState(false)
  const when = (t: TodoItem) => t.sched ?? t.due ?? '9999', open = rows.filter((x) => !x.t.done && !(loose && isDated(x.t))).sort((a, b) => when(a.t).localeCompare(when(b.t))), done = rows.filter((x) => x.t.done)
  if (!open.length && !done.length) return null
  const row = (x: DatedItem) => <DocRowView key={`${x.rel}:${x.t.id}`} bot={bot} rel={x.rel!} t={x.t} phone={phone} onOpen={onOpen} onFocus={onFocus} say={say} />
  return <div className={`dtodos ${phone ? 'ph' : ''}`} data-doctodos>
    <div className="tsec st"><span>문서에 적은 일</span><span className="c">{open.length || ''}</span></div>
    {open.map(row)}
    {done.length ? <button className="todo addbtn more" onClick={() => setAll(!all)}><span className="bx ghost" /><span>{all ? '끝난 일 접기' : `끝난 일 ${done.length}개`}</span></button> : null}
    {all ? done.map(row) : null}
  </div>
}

/** 칩을 눌렀을 때 — 할 날 · 시각 · 마감 · 할 일에서 빼기. 고른 것은 편집기가 그 줄에 바로 적는다 */
export function WhenMenu({ at, meta, onClose, onSet, onDrop }: { at: Anchor; meta: LineMeta; onClose: () => void; onSet: (m: Partial<LineMeta>) => void; onDrop?: () => void }) {
  const set = (m: Partial<LineMeta>, keep = false) => { onSet(m); if (!keep) onClose() }, day = (d: string | null) => set(d ? { sched: d, someday: undefined } : { sched: undefined, at: undefined })
  const isDay = (v: string) => /^20\d\d-\d\d-\d\d$/.test(v)
  return <Float at={at} onClose={onClose} className="menu duem whenm" width={236}>
    <div className="h">할 날</div>
    {quickDues().map((q) => <button key={q.label} className={meta.sched === q.date ? 'on' : ''} onClick={() => day(q.date)}><span className="g">{q.label}</span><span className="k">{dueText(q.date)}</span>{meta.sched === q.date ? <Icon n="check" size={11} /> : null}</button>)}
    <label className="dpick"><span className="g">날짜 고르기</span><input type="date" defaultValue={meta.sched ?? ''} onChange={(e) => { if (isDay(e.target.value)) set({ sched: e.target.value, someday: undefined }, true) }} /></label>
    {meta.sched ? <label className="dpick"><span className="g">시각</span><input type="time" defaultValue={meta.at ?? ''} onChange={(e) => set({ at: /^\d\d:\d\d$/.test(e.target.value) ? e.target.value : undefined }, true)} /></label> : null}
    {meta.sched ? <button onClick={() => day(null)}><span className="g">할 날 빼기</span></button> : null}
    <div className="sep" />
    <label className="dpick"><span className="g">마감</span><input type="date" defaultValue={meta.due ?? ''} onChange={(e) => { if (isDay(e.target.value) || !e.target.value) set({ due: e.target.value || undefined }, true) }} /></label>
    {onDrop ? <button onClick={() => { onDrop(); onClose() }}><span className="g">할 일에서 빼기</span></button> : null}
  </Float>
}
