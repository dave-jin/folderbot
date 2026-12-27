import { useState, type ReactNode } from 'react'
import { dayWord, type AlarmRef } from '../core/alarms'
import { ymd } from '../core/due'
import { spoken } from '../core/timeText'
import type { NotifyEvent } from '../core/types'
import { api } from './api'
import { errText } from './errText'
import { Modal } from './Modal'

/**
 * 일정 · 할 일 알림을 누르면 뜨는 창 (AL · 2026-12-27 승인 시안 `03_디자인/2026-12-27_일정알림-문서폭-시안` 04~06).
 * 맥은 작은 창, 폰은 아래에서 올라오는 시트다. 이미 끝난 일정이나 지난 날의 할 일이면 «다시» 처럼 뜻이 없는 단추는 세우지 않는다.
 */
const HOUR = 3_600_000
export function AlarmCard({ n, onClose, onPlan, say }: { n: NotifyEvent & { ref: AlarmRef }; onClose: () => void; /** 플래너로 — `week` 면 오늘이 아닌 날이라 한 주를 편다 */ onPlan: (week?: boolean) => void; say: (m: string) => void }) {
  const [busy, setBusy] = useState(false), r = n.ref, now = Date.now(), today = ymd(new Date(now))
  const act = async (what: 'later' | 'done' | 'start', ok: string, then?: () => void) => { setBusy(true); try { await api('/alarms/act', { body: { id: n.id, act: what } }); say(ok); onClose(); then?.() } catch (e) { say(errText('못 했어요', e)); setBusy(false) } }
  const b = (t: string, on: () => void, primary = false) => <button key={t} className={`btn ${primary ? 'primary' : ''}`} disabled={busy} onClick={on}>{t}</button>
  let sub = '', acts: ReactNode[] = []
  if (r.k === 'event') {
    const day = dayWord(r.start, now), live = now < r.end
    sub = [`${day ? `${day} ` : ''}${r.allDay ? '종일' : spoken(r.start, r.end)}`, r.place, r.join ? '화상 회의 있음' : ''].filter(Boolean).join(' · ')
    const plan = () => { onClose(); onPlan(!!day) }, join = live && r.join
    acts = [join ? <a key="join" className="btn primary" href={r.join} target="_blank" rel="noreferrer" onClick={onClose}>회의 들어가기</a> : null, live ? b('10분 뒤 다시', () => void act('later', '10분 뒤에 다시 알려 드려요')) : null, b('플래너에서 보기', plan, !join)]
    if (!join) acts.reverse()
  } else if (r.k === 'task') {
    const [y, m, d] = r.day.split('-').map(Number), at = new Date(y, m - 1, d, 0, r.at).getTime(), same = r.day === today
    sub = `${dayWord(at, now) ? `${dayWord(at, now)} ` : ''}${spoken(at, at + r.min * 60_000)} · ${r.folder}`
    acts = [same && !r.rel ? b('25분 시작', () => void act('start', '25분을 시작했어요', () => onPlan()), true) : null, same ? b('10분 뒤 다시', () => void act('later', '10분 뒤에 다시 알려 드려요')) : null, b('끝냄', () => void act('done', '끝냈어요'), !same || !!r.rel)]
  } else {
    sub = '시간을 아직 안 잡은 할 일이에요'
    acts = [b('플래너에서 시간 잡기', () => { onClose(); onPlan() }, true), r.day === today && now - n.t < 12 * HOUR ? b('한 시간 뒤 다시', () => void act('later', '한 시간 뒤에 다시 알려 드려요')) : null]
  }
  return <Modal size="s" cls="alcard" title={n.title} onClose={onClose}>
    <p className="al-sub">{sub}</p>{r.k === 'day' ? <p className="al-list">{n.body}</p> : null}
    <div className="al-acts">{acts}</div>
  </Modal>
}
