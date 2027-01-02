import type { ReactNode } from 'react'
import { Icon } from './FolderBot'
import { useEvent } from './EventEdit'
import { GroupHd } from './Work'
import type { Ctx } from './TaskKit'
import { addDays, hm } from '../core/day'
import { dayOf, monthOf, monthStep, weekOf, whenOf, type TaskRow } from '../core/tasks'

/**
 * 폰의 한 주와 한 달 (OT · 2027-01-02 · 시안 `폰_2_한-주` `폰_4_한-달`).
 * 폰에서 시간표를 이레치 늘어놓으면 글자를 읽을 수 없다 — 한 주는 날짜별 목록, 한 달은 점 달력과 고른 날의 목록이다.
 * 하루의 시간표는 «오늘» 의 일정 한 마디를 누르면 나온다.
 */
const WD = '일월화수목금토', wd = (k: string) => WD[new Date(`${k}T12:00`).getDay()], md = (k: string) => `${Number(k.slice(5, 7))}월 ${Number(k.slice(8))}일`
export function PhoneDays({ x, month, row, onTime }: { x: Ctx; month: boolean; /** 고른 날의 시간표 — 일정을 만들고 시간을 잡는 자리 */ onTime: () => void; ids: Map<TaskRow, string>; cur: string; onOpen: (t: TaskRow) => void; row: (t: TaskRow) => ReactNode }) {
  const { c, d } = x, ev = useEvent(true), wk = weekOf(c.day), days = month ? monthOf(c.day) : wk, [y, m] = c.day.split('-').map(Number), here = month ? c.day.slice(0, 7) === d.day.slice(0, 7) : wk.includes(d.day)
  const go = (by: 1 | -1) => c.setDay(month ? ((k) => (k.slice(0, 7) === d.day.slice(0, 7) ? d.day : k))(monthStep(c.day, by)) : addDays(c.day, by * 7))
  const at = (k: string) => { const b = dayOf(d, k), todos = d.todos.filter((t) => !t.done && whenOf(t) === k).sort((p, q) => (p.at ?? 9999) - (q.at ?? 9999)); return { b, todos, evs: [...b.cal.events].sort((p, q) => Number(!!q.allDay) - Number(!!p.allDay) || p.from - q.from) } }
  const list = (k: string, empty: boolean) => { const { b, todos, evs } = at(k); return <section key={k} className={`wg pd ${k === d.day ? 'now' : ''}`} data-day={k}><GroupHd name={`${md(k)} ${wd(k)}요일${k === d.day ? ' · 오늘' : ''}`} n={todos.length + evs.length || undefined}>{month ? <button className="btn ghost" data-pd-time onClick={onTime}>시간표</button> : null}</GroupHd>
    {evs.map((e) => <button key={e.id} className="pd-ev" onClick={(v) => ev.show(x.acts(k), { k: 'ev', e, day: k }, v.currentTarget)}><span className="el">{e.title}</span><time>{e.allDay ? '하루' : hm(e.from)}</time></button>)}{todos.map(row)}{b && !todos.length && !evs.length && empty ? <div className="td-none">정한 일이 없어요.</div> : null}</section> }
  return <div className="pl-pane pd-p"><div className="pd-h"><button className="ib" onClick={() => go(-1)} aria-label={month ? '앞 달' : '앞 주'}><Icon n="back" size={18} /></button><b>{y === Number(d.day.slice(0, 4)) ? '' : `${y}년 `}{month ? `${m}월` : `${md(wk[0])} – ${wk[0].slice(5, 7) === wk[6].slice(5, 7) ? `${Number(wk[6].slice(8))}일` : md(wk[6])}`}</b><button className="ib" onClick={() => go(1)} aria-label={month ? '다음 달' : '다음 주'}><Icon n="chev" size={18} /></button><span className="sp" />{here ? null : <button className="btn ghost" onClick={() => c.setDay(d.day)}>오늘</button>}</div>
    <div className="pl-sc">{month ? <><div className="pd-m" role="grid" aria-label={`${m}월 달력`}>{[...WD].map((v) => <span key={v}>{v}</span>)}{days.map((k) => { const { todos, evs } = at(k); return <button key={k} className={`${k === c.day ? 'on' : ''} ${k === d.day ? 'now' : ''} ${k.slice(0, 7) === c.day.slice(0, 7) ? '' : 'off'}`} aria-pressed={k === c.day} aria-label={`${md(k)}${todos.length ? `, 할 일 ${todos.length}개` : ''}${evs.length ? `, 일정 ${evs.length}개` : ''}`} onClick={() => c.setDay(k)}><b>{Number(k.slice(8))}</b><i>{todos.length ? <em /> : null}{evs.length ? <em className="ev" /> : null}</i></button> })}</div>{list(c.day, true)}</> : days.map((k) => list(k, k >= d.day))}</div>{ev.ui}
  </div>
}
