import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { dayShort } from './dayParts'
import { errText } from './errText'
import { Float, type Anchor } from './Float'
import { Icon } from './FolderBot'
import { askJump } from './jump'
import type { Say } from './Sheets'
import { useStore } from './store'
import { docName, plainTitle } from '../core/docTodo'
import { dueText, quickDues, ymd } from '../core/due'
import type { LineMeta } from '../core/todo'
import type { Bot, TodoItem } from '../core/types'

/** 문서 속 할 일의 화면 쪽 (UN · 2026-12-26 · docs/PRD.md §4.9) — 폴더의 «문서에 적은 일» 목록과 편집기 칩의 날짜 메뉴 */
interface DocRow { rel: string; items: TodoItem[] }
/** 그 문서의 그 줄로 */
export function goDoc(botId: string, rel: string, line: number, title: string, open: (rel: string) => void): void { askJump(`${botId}\u0000${rel}`, line + 1, [title.normalize('NFC').toLowerCase()]); open(rel) }

export function DocTodoList({ bot, phone, onOpen, say }: { bot: Bot; phone?: boolean; onOpen: (rel: string) => void; say: Say }) {
  const { s } = useStore(), tick = s.docTick[bot.id] ?? 0
  const [rows, setRows] = useState<DocRow[]>([]), [all, setAll] = useState(false), gen = useRef(0)
  useEffect(() => { const g = ++gen.current; void api<DocRow[]>(`/bots/${bot.id}/doctodo`).then((r) => { if (g === gen.current) setRows(r) }).catch(() => { /* 옛 호스트 — 목록이 없을 뿐이다 */ }) }, [bot.id, tick])
  const flat = rows.flatMap((r) => r.items.map((t) => ({ rel: r.rel, t }))), today = ymd(new Date())
  const when = (t: TodoItem) => t.sched ?? t.due ?? '9999', open = flat.filter((x) => !x.t.done).sort((a, b) => when(a.t).localeCompare(when(b.t))), done = flat.filter((x) => x.t.done)
  if (!flat.length) return null
  const toggle = async (rel: string, t: TodoItem) => {
    try { await api('/today', { body: { act: 'done', botId: bot.id, rel, line: t.line, title: t.title, on: !t.done } }); if (!t.done) say('끝냈어요', { label: '되돌리기', run: () => { void api('/today', { body: { act: 'done', botId: bot.id, rel, line: t.line, title: t.title, on: false } }).catch(() => {}) } }) }
    catch (e) { say(errText('할 일을 못 고쳤어요', e)) }
  }
  const row = ({ rel, t }: { rel: string; t: TodoItem }) => {
    const w = t.sched ? [dayShort(t.sched, today), t.at ?? ''].filter(Boolean).join(' ') : t.due ? `${dayShort(t.due, today)} 마감` : '', late = !!(t.sched ?? t.due) && (t.sched ?? t.due)! < today
    return <div key={`${rel}:${t.id}`} className={`todo dtodo ${t.done ? 'done' : ''}`} data-doc={rel}>
      <button className="bx" onClick={() => void toggle(rel, t)} aria-label={t.done ? '되돌리기' : '완료'}>{t.done ? <Icon n="check" size={9} /> : null}</button>
      <button className="tdb" onClick={() => goDoc(bot.id, rel, t.line, t.title, onOpen)} title={`${rel} 에서 보기`}><span className="tt">{plainTitle(t.title)}</span><span className="dfrom"><Icon n="doc" size={11} /><span className="el">{docName(rel)}</span></span></button>
      {!t.done && w ? <span className={`dwhen ${late ? 'late' : ''}`}>{w}</span> : null}
    </div>
  }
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
