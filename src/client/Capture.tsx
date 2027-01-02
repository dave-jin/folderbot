import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useEsc } from './esc'
import { FolderBot, Icon } from './FolderBot'
import { anchorOf, type Anchor } from './Float'
import { Sheet } from './Sheet'
import { DayPop, FolderPop, dayWord, minText } from './dayParts'
import { NoFolder } from './Work'
import { useStore } from './store'
import { INBOX_ID, hm, nextDay, readTask } from '../core/day'
import { dueText } from '../core/due'
import { findFolders } from '../core/home'
import { plainTitle } from '../core/docTodo'
import { ruleText } from '../core/repeat'
import type { TaskRow } from '../core/tasks'

/**
 * 새로 적기 (OT · 2027-01-02 Dave «손쉽게 어디서나 새세션 혹은 새할일을 진행하기 쉬운 구조로» · 시안 `할일-대화-시안_2.html`).
 *
 * 할 일을 적는 칸과 새 대화를 여는 단추와 찾기가 따로 있던 것을 한 칸으로 모았다. ⌘N 과 ⌘K 가 같은 칸을 연다.
 * - **담기** — 할 일로 남긴다. 첫 줄이 이름이고 나머지 줄은 내용이 된다. 글에 적힌 날 · 시각 · #프로젝트가 고른 것보다 먼저다.
 * - **바로 대화** — 그 글을 첫마디로 보내고 대화가 열린다. 프로젝트를 안 골라도 된다.
 * - 적는 말이 이미 있는 일이나 프로젝트와 맞으면 아래에 뜬다 — ↓ 로 골라 Enter 로 연다. 고르지 않으면 Enter 는 늘 담기다.
 */
export interface CaptureP {
  todos: readonly TaskRow[]; today: string; phone: boolean
  /** 지금 보던 프로젝트 — 칩에 미리 선다 */
  bot?: { id: string; name: string }
  /** 한 달에서 고른 날처럼 이미 정해진 날 */
  day?: string | null
  onClose: () => void
  /** 할 일로 담는다 */
  add: (text: string, to: string, when: { day: string | null; someday?: boolean }) => void
  /** 그 글로 대화를 연다 — 날을 골랐으면 할 일로도 남긴다 */
  talk: (text: string, to: string, when: { day: string | null; someday?: boolean }) => void
  /** 오늘 노트에 적는다 */
  note: (text: string) => void
  open: (t: TaskRow) => void
  go: (botId: string) => void
  find: (q: string) => void
}
const flat = (s: string) => s.normalize('NFC').toLowerCase()
type Hit = { k: string; run: () => void; el: ReactNode }

export function Capture(p: CaptureP) {
  const { s } = useStore(), { today, phone } = p, box = useRef<HTMLTextAreaElement>(null)
  const [v, setV] = useState(''), [to, setTo] = useState(p.bot), [on, setOn] = useState<string | null>(p.day ?? null), [some, setSome] = useState(false), [sel, setSel] = useState(-1)
  const [pop, setPop] = useState<{ k: 'proj' | 'day'; at: Anchor } | null>(null)
  useEsc(p.onClose, !phone && !pop)
  useLayoutEffect(() => { const el = box.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }, [v])
  /** 고른 뒤 적던 칸으로 — 누른 그 자리에서 불러야 iOS 가 자판을 다시 올린다 */
  const back = () => { setPop(null); box.current?.focus() }
  const text = v.trim(), first = text.split('\n')[0], r = readTask(first), tag = r.tag ? findFolders(s.bots, r.tag, 1)[0] : undefined
  const day = r.day ? (r.day < today ? today : r.day) : on ?? (r.at !== undefined ? today : null), next = nextDay(today), far = !!day && day !== today && day !== next
  const bot = tag ?? (to && to.id !== INBOX_ID ? s.bots.find((b) => b.id === to.id) : undefined), dest = to?.id ?? INBOX_ID
  const hits = useMemo<Hit[]>(() => {
    const ws = flat(first).split(/\s+/).filter((w) => w.length > 1); if (!ws.length) return []
    const score = (t: TaskRow) => { const n = flat(t.title); return ws.filter((w) => n.includes(w)).length }
    const rows = p.todos.filter((t) => !t.done).map((t) => ({ t, n: score(t) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 3)
    const one = first.length > 24 ? [] : findFolders(s.bots, first, 3), run = (f: () => void) => () => { p.onClose(); f() }
    return [
      ...rows.map(({ t }) => ({ k: `t-${t.botId}|${t.line}|${t.rel ?? ''}`, run: run(() => p.open(t)), el: <><Icon n="task" size={14} /><span className="n el">{plainTitle(t.title)}</span><span className="sb el">{t.botId === INBOX_ID ? '프로젝트 없음' : t.folder}</span></> })),
      ...one.map((b) => ({ k: `b-${b.id}`, run: run(() => p.go(b.id)), el: <><FolderBot color={b.color} size={14} mono mood="idle" /><span className="n el">{b.displayName || b.name}</span><span className="sb el">프로젝트로 가기</span></> })),
      { k: 'find', run: run(() => p.find(first)), el: <><Icon n="search" size={14} /><span className="n el">«{first.slice(0, 24)}» 더 찾기</span><span className="sb el">대화와 문서까지</span></> }
    ]
  }, [first, p.todos, s.bots])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSel(-1), [first])
  const when = { day: on, ...(some ? { someday: true } : {}) }, close = p.onClose
  const keep = () => { if (!text) return; close(); p.add(text, dest, when) }
  const talk = () => { if (!text) return; close(); p.talk(text, tag?.id ?? dest, when) }
  const key = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' && hits.length && !v.includes('\n')) { e.preventDefault(); setSel(Math.min(hits.length - 1, sel + 1)) }
    else if (e.key === 'ArrowUp' && sel >= 0) { e.preventDefault(); setSel(sel - 1) }
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (e.metaKey || e.ctrlKey) talk(); else if (sel >= 0) hits[sel]?.run(); else keep() }
  }
  const set = (k: string) => { setOn(on === k ? null : k); setSome(false) }
  const chip = (k: string, sel: boolean, f: (e: React.MouseEvent<HTMLElement>) => void, name: ReactNode) => <button type="button" data-ch={k} aria-pressed={sel} onClick={f}>{name}</button>
  const read = [r.at !== undefined ? hm(r.at) : '', r.min ? minText(r.min) : '', r.rep ? ruleText(r.rep, true) : '', r.due ? `${dueText(r.due)} 마감` : ''].filter(Boolean)
  const body = <form className="cpt" data-capture onSubmit={(e) => { e.preventDefault(); keep() }} onMouseDown={(e) => { if (!(e.target as HTMLElement).closest('textarea')) e.preventDefault() }}>
    <textarea ref={box} autoFocus rows={phone ? 2 : 1} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={key} placeholder="할 일, 아이디어, 질문 무엇이든" aria-label="새로 적기" enterKeyHint="done" />
    {read.length ? <p className="cpt-r">글에서 읽었어요: {read.join(', ')}</p> : null}
    <div className="cpt-c">
      {chip('folder', !!bot, (e) => setPop({ k: 'proj', at: anchorOf(e.currentTarget) }), <>{bot ? <FolderBot color={bot.color} size={16} mono mood="idle" /> : <NoFolder size={16} />}<span className="el">{bot ? bot.displayName || bot.name : '프로젝트 없음'}</span></>)}
      {chip('today', day === today, () => set(today), '오늘')}{chip('next', day === next, () => set(next), '내일')}
      {chip('day', far || some, (e) => setPop({ k: 'day', at: anchorOf(e.currentTarget) }), far ? dayWord(day!, today) : some ? '언젠가' : '다른 날')}
    </div>
    <div className="cpt-f"><button type="button" className="btn ghost" data-cap-note disabled={!text} onClick={() => { close(); p.note(text) }}>오늘 노트에</button><span className="sp" />
      <button type="submit" className="btn" data-cap-add disabled={!text}>담기</button><button type="button" className="btn primary" data-cap-talk disabled={!text} onClick={talk}>바로 대화</button></div>
    {phone ? null : <p className="cpt-k">Enter 담기, ⌘Enter 바로 대화, Esc 닫기</p>}
    {hits.length ? <div className="cpt-h" role="group" aria-label="이미 있는 것"><div className="sgrp">이미 있는 것</div>{hits.map((h, i) => <button type="button" key={h.k} data-hit={h.k} className={`prow ${i === sel ? 'on' : ''}`} onClick={h.run}>{h.el}</button>)}</div> : null}
    {pop?.k === 'proj' ? <FolderPop at={pop.at} inbox title="어느 프로젝트의 일인가요?" onClose={() => setPop(null)} onPick={(id, name) => { setTo({ id, name }); back() }} /> : null}
    {pop?.k === 'day' ? <DayPop at={pop.at} day={today} title="언제 할까요?" cur={on ?? undefined} someday={() => { setOn(null); setSome(true); back() }} onClose={() => setPop(null)} onPick={(k) => { setOn(k); setSome(false); back() }} /> : null}
  </form>
  if (phone) return <Sheet label="새로 적기" className="cpt-w" onClose={close}>{body}</Sheet>
  return <><div className="backdrop" onClick={close} /><div className="modal pal cpt-w" role="dialog" aria-modal="true" aria-label="새로 적기">{body}</div></>
}
