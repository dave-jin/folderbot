import type { ReactNode } from 'react'
import { api } from './api'
import { fmtTime } from './store'
import { FolderBot } from './FolderBot'
import { nowLine, stateOf, type TaskState } from '../core/taskSess'
import type { Work, WorkGroups } from '../core/oneTask'
import type { TaskRow } from '../core/tasks'
import type { Bot, SessionInfo } from '../core/types'

/**
 * 목록의 한 줄과 묶음 (OT · 2027-01-02 Dave «하나만 보이기» · 시안 `할일-대화-시안_2.html`).
 *
 * 오늘 · 모든 일 · 프로젝트가 같은 줄을 쓴다. 왼쪽 얼굴은 어느 프로젝트의 일인지와 봇이 무엇을 하는지를 함께 말하고,
 * 아래 작은 줄은 상태 한 마디다. 할 일이 있는 줄은 `Planner` 의 줄이 그린다(끌기 · 쓸기 · 날짜). 여기는 할 일로 안 남긴 대화의 줄과 묶음 머리.
 */
export type TWork = Work<TaskRow>
export type TGroups = WorkGroups<TaskRow>

/** 프로젝트를 안 정한 일의 얼굴 — 점선 폴더 */
export function NoFolder({ size = 20 }: { size?: number }) {
  return <svg className="nofd" viewBox="0 0 64 64" width={size} height={size} aria-hidden><path d="M6 16a5 5 0 0 1 5-5h13l5 6h24a5 5 0 0 1 5 5v27a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="7 5" strokeLinecap="round" /></svg>
}
const MOOD = { wait: 'wait', run: 'work', draft: 'idle', err: 'error', done: 'done', idle: 'idle' } as const
export function Face({ bot, state, size = 20 }: { bot?: Pick<Bot, 'color'>; state?: TaskState; size?: number }) {
  return bot ? <FolderBot color={bot.color} size={size} mood={state ? MOOD[state] : 'idle'} mono /> : <NoFolder size={size} />
}
/** 상태 한 마디 — 색이 상태를 말하고, 글은 지금 무엇을 하는지다 */
export const stateLine = (x: SessionInfo): string => { const k = stateOf(x); return k === 'wait' ? (x.pending?.[0] && nowLine(x)) || '내 답을 기다려요' : nowLine(x) || `마지막 ${fmtTime(x.lastActivity)}` }

/** 할 일로 안 남긴 대화 한 줄 */
export function TalkRow({ w, bot, on, phone, open }: { w: TWork; bot?: Bot; on: boolean; phone?: boolean; open: (x: SessionInfo) => void }) {
  const x = w.pastWait ?? w.cur; if (!x) return null
  const k = stateOf(x)
  return <button className={`wr ${on ? 'on' : ''}`} data-work={w.key} data-sid={x.id} data-state={k} aria-current={on ? 'true' : undefined} onClick={() => open(x)}>
    <Face bot={bot} state={k} size={phone ? 24 : 18} /><span className="b"><span className="n el">{w.title}</span><span className={`st el k-${k}`}>{stateLine(x)}</span></span>{k === 'idle' ? null : <time>{fmtTime(x.lastActivity)}</time>}</button>
}
export function GroupHd({ name, n, children }: { name: string; n?: number; children?: ReactNode }) { return <div className="wg-h"><span>{name}</span><span className="sp" />{children}{n === undefined ? null : <span className="c">{n}</span>}</div> }

const NAMES = [['wait', '내 답을 기다려요'], ['run', '하는 중'], ['check', '확인할 것']] as const
/** 끝난 답을 열지 않고 읽음으로 — 옛 초록 띠의 [✓](2026-11-29 Dave «읽지 않은 끝난 업무»)가 이 자리로 왔다. 멈춘 대화는 읽어도 멈춘 채라 세지 않는다 */
const seen = (l: TWork[]) => Promise.all(l.map((w) => (w.cur ? api(`/sessions/${w.cur.id}/read`, { body: { at: w.cur.lastReplyAt } }) : null))).catch(() => undefined)
/** 맨 위 묶음 셋 — 어느 목록에서든 같은 차례로 선다 */
export function StateGroups({ g, row }: { g: TGroups; row: (w: TWork) => ReactNode }) {
  const fresh = g.check.filter((w) => w.state === 'done')
  return <>{NAMES.map(([k, name]) => (g[k].length ? <section key={k} className="wg" data-g={`w-${k}`}><GroupHd name={name} n={g[k].length}>{k === 'check' && fresh.length ? <button className="btn ghost sm" data-read-all onClick={() => void seen(fresh)}>모두 읽음</button> : null}</GroupHd>{g[k].map(row)}</section> : null))}</>
}
