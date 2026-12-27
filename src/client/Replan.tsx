import { useState } from 'react'
import { Icon } from './FolderBot'
import { useEsc } from './esc'
import { useSwipeClose } from './swipeClose'
import { planBack, type Ctl } from './dayParts'
import { plainTitle } from '../core/docTodo'
import { ymd } from '../core/due'
import { wdOf } from '../core/repeat'
import type { ReplanView } from '../core/replan'
import type { TaskRow } from '../core/tasks'

/**
 * 다시 잡은 일 (RL · 2026-12-26 Dave «끝내지 못한 일들은 하루에 두 번 … 재배치») — «오늘» 맨 위의 띠.
 * 오케스트레이터가 하루 두 번 밀린 일을 빈 시간으로 옮긴 결과를 알리고, 한 번에 되돌린다. 세 번 넘게 밀린 일은 더 옮기지 않고 여기서 묻는다.
 */
const md = (k: string) => `${Number(k.slice(5, 7))}/${Number(k.slice(8))}`
export function Moved({ v, c, todos, phone }: { v?: ReplanView; c: Ctl; todos: TaskRow[]; phone?: boolean }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  if (!v || (!v.moves.length && !v.ask.length)) return null
  const t = new Date(v.ts), day = ymd(t), today = ymd(new Date()), when = `${day === today ? '오늘' : md(day)} ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`
  const run = (f: Promise<unknown>) => { setBusy(true); void f.finally(() => setBusy(false)) }
  const back = async () => { const r = await c.act({ act: 'replan-undo', key: v.key }); if (r) { setOpen(false); c.did(r.note, async () => {}) } }
  const answer = async (a: ReplanView['ask'][number], how: 'week' | 'someday' | 'drop') => { const old = todos.find((x) => x.botId === a.botId && x.rel === a.rel && x.title === a.title && !x.done), r = await c.act({ act: 'replan-answer', id: a.id, how }); if (r) c.did(`«${plainTitle(a.title)}» ${r.note}`, () => (how === 'drop' ? c.act({ act: 'restore', key: r.key }) : old ? planBack(c, old)() : Promise.resolve())) }
  const undo = <button className="btn" disabled={busy} onClick={() => run(back())}><Icon n="undo" size={12} />{phone ? '되돌리기' : '모두 되돌리기'}</button>
  const rows = <div className="rl-l">{v.moves.map((m) => { const from = m.was.sched ?? m.was.due; return <div key={m.id}><span className="el">{plainTitle(m.title)}</span><span className="to">{from ? <s>{md(from)}</s> : null}<span>{m.now.sched < today ? md(m.now.sched) : near(m.now.sched, today)}{m.now.at ? ` ${m.now.at.replace(/^0/, '')}` : ''}</span></span></div> })}</div>
  return <div className="rl" role="region" aria-label="다시 잡은 일">
    {v.moves.length ? <><div className="h"><b>밀린 일 {v.moves.length}개를 다시 잡았어요</b><button className="ib" disabled={busy} onClick={() => run(c.act({ act: 'replan-seen', key: v.key }))} title="이 알림 닫기" aria-label="이 알림 닫기"><Icon n="x" size={phone ? 16 : 12} /></button></div>
      <p>{when} · 이번 주 빈 시간에 넣었어요{v.full ? ` · ${v.full}개는 자리가 없어 그대로 뒀어요` : ''}</p>
      <div className="a"><button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open && !phone ? '접기' : '무엇이 바뀌었나'}</button>{undo}</div>{open && !phone ? rows : null}</> : null}
    {v.ask.length ? <div className="ask"><b>세 번 넘게 밀린 일 {v.ask.length}</b><p>더 옮기지 않았어요. 정해 주세요.</p>{v.ask.map((a) => <div key={a.id} className="q"><span className="nm">{plainTitle(a.title)}</span>{([['week', '이번 주에'], ['someday', '나중에'], ['drop', '지우기']] as const).map(([k, w]) => <button key={k} className="btn" disabled={busy} onClick={() => run(answer(a, k))}>{w}</button>)}</div>)}</div> : null}
    {open && phone ? <Sheet close={() => setOpen(false)} undo={() => run(back())} busy={busy}>{rows}</Sheet> : null}
  </div>
}
/** 이레 안이면 요일만 */
const near = (k: string, today: string) => { const n = Math.round((Date.parse(`${k}T12:00`) - Date.parse(`${today}T12:00`)) / 864e5); return n === 0 ? '오늘' : n < 7 ? '일월화수목금토'[wdOf(k)] : `${md(k)} ${'일월화수목금토'[wdOf(k)]}` }
function Sheet({ close, undo, busy, children }: { close: () => void; undo: () => void; busy: boolean; children: React.ReactNode }) {
  useEsc(close); const edge = useSwipeClose(close)
  return <div {...edge} className="ev-find ph-layer" role="dialog" aria-label="다시 잡은 일"><div className="h"><button className="ib" onClick={close} aria-label="뒤로"><Icon n="back" size={20} /></button><b>다시 잡은 일</b><button className="btn ghost" disabled={busy} onClick={undo}>되돌리기</button></div><div className="sc">{children}<p>캘린더 일정과 앞으로 시각을 정한 일은 옮기지 않았어요.</p></div></div>
}
