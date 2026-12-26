import { Icon } from './FolderBot'
import { useStore } from './store'
import { calName, tint } from './GCal'
import { keyOf, type Acts } from './dayParts'
import { useDrop } from './TimeGrid'
import type { Ctx } from './TaskKit'
import type { EvCtl } from './EventEdit'
import { plainTitle } from '../core/docTodo'
import { hm, type CalEvent, type DayTodo } from '../core/day'
import { ruleText, wdOf } from '../core/repeat'
import { dayOf } from '../core/tasks'

/**
 * 한 달 보기 (EV · 2026-12-26 · 승인 시안 `03_디자인/2026-12-26_캘린더-반복-재배치-시안`)
 * 맥은 칸마다 셋까지 적고 «N개 더» 를 붙인다 — 칸을 누르면 그날 하루로 간다. 목록의 할 일을 끌어 놓으면 그날로 옮긴다.
 * 폰은 점 셋짜리 달력 아래에 고른 날의 목록이 선다. 할 일은 네모, 일정은 캘린더 색 점이다.
 */
type Item = { at?: number; to?: number; title: string } & ({ k: 't'; t: DayTodo } | { k: 'e'; e: CalEvent })
function itemsOf(x: Ctx, day: string): Item[] {
  const b = dayOf(x.d, day)
  return [...b.cal.events.map((e): Item => ({ k: 'e', e, title: e.title, ...(e.allDay ? {} : { at: e.from, to: e.to }) })), ...b.todos.filter((t) => !t.done).map((t): Item => ({ k: 't', t, title: plainTitle(t.title), ...(t.at !== undefined ? { at: t.at, to: t.at + t.min } : {}) }))]
    .sort((a, c) => Number(a.k === 't' && a.at === undefined) - Number(c.k === 't' && c.at === undefined) || (a.at ?? -1) - (c.at ?? -1))   // 종일 일정 → 시각이 있는 것 → 시각 없는 할 일
}
const HEAD = [...'일월화수목금토']
export function MonthGrid({ x, days, ev, onOpen, onDay }: { x: Ctx; days: string[]; ev: EvCtl; onOpen: (key: string) => void; onDay: (day: string) => void }) {
  const { s } = useStore(), { c, d, phone } = x, cur = c.day.slice(0, 7), hue = (i: Item) => (i.k === 't' ? tint(s.bots.find((b) => b.id === i.t.botId)) : tint(d.cal.cals?.find((v) => v.id === i.e.cal)))
  if (!phone) return <div className="mo" style={{ gridTemplateRows: `28px repeat(${days.length / 7}, minmax(0, 1fr))` }} aria-label="한 달">{HEAD.map((w) => <div key={w} className="mo-h">{w}</div>)}{days.map((k) => <Cell key={k} x={x} k={k} out={k.slice(0, 7) !== cur} hue={hue} onDay={onDay} />)}</div>
  const list = itemsOf(x, c.day), a: Acts = x.acts(c.day)
  return <div className="mo-p">
    <div className="mo-c">{HEAD.map((w) => <span key={w}>{w}</span>)}{days.map((k) => { const l = itemsOf(x, k); return <button key={k} className={`${k.slice(0, 7) !== cur ? 'out' : ''} ${k === d.day ? 'now' : ''} ${k === c.day ? 'on' : ''}`} aria-pressed={k === c.day} aria-label={`${Number(k.slice(5, 7))}월 ${Number(k.slice(8))}일 ${HEAD[wdOf(k)]}요일${l.length ? ` · ${l.length}개` : ''}`} onClick={() => c.setDay(k)}><b>{Number(k.slice(8))}</b><em>{l.slice(0, 3).map((i, n) => <i key={n} className={i.k} style={hue(i)} />)}</em></button> })}</div>
    <div className="mo-l">{list.map((i, n) => <button key={n} className={i.k} style={hue(i)} onClick={(e) => { if (i.k === 't') onOpen(keyOf(i.t)); else { c.setSel(`e:${i.e.id}`); ev.show(a, { k: 'ev', e: i.e, day: c.day }, e.currentTarget) } }}><i /><span className="b"><span className="el">{i.title}</span><small>{i.at === undefined ? (i.k === 'e' ? '하루 종일' : '시간을 안 정함') : `${hm(i.at)}–${hm(i.to!)}`} · {i.k === 't' ? '할 일' : (() => { const v = d.cal.cals?.find((q) => q.id === i.e.cal); return v ? calName(v) : '구글' })()}</small></span>{i.k === 't' ? i.t.rep ? <span className="rp"><Icon n="loop" size={13} />{ruleText(i.t.rep)}</span> : null : i.e.rep ? <span className="rp"><Icon n="loop" size={13} /></span> : null}</button>)}{list.length ? null : <div className="td-none">이날은 비어 있어요.</div>}</div>
  </div>
}
function Cell({ x, k, out, hue, onDay }: { x: Ctx; k: string; out: boolean; hue: (i: Item) => React.CSSProperties | undefined; onDay: (day: string) => void }) {
  const l = itemsOf(x, k), dr = useDrop((t) => { if (t.sched !== k) void x.toDay(t as Parameters<Ctx['toDay']>[0], k) }, () => k >= x.d.day)
  return <button type="button" className={`mo-d ${out ? 'out' : ''} ${k === x.d.day ? 'now' : ''} ${dr.over ? 'over' : ''}`} data-day={k} onClick={() => onDay(k)} title="이날만 보기" aria-label={`${Number(k.slice(5, 7))}월 ${Number(k.slice(8))}일${l.length ? ` · ${l.length}개` : ''}`} {...dr.props}><b>{Number(k.slice(8))}</b>
    {l.slice(0, 3).map((i, n) => <span key={n} className={`mo-i ${i.k}`} style={hue(i)}><i /><span className="el">{i.title}</span>{i.at !== undefined ? <small>{hm(i.at)}</small> : null}</span>)}{l.length > 3 ? <span className="mo-m">{l.length - 3}개 더</span> : null}</button>
}
