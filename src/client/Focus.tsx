import { useEffect, useState } from 'react'
import { useStore } from './store'
import { api, ApiError } from './api'
import { Modal } from './Modal'
import { Icon } from './FolderBot'
import { FOCUS_MS, REST_MS, clock, leftMs, type FocusChoice, type FocusTimer } from '../core/focus'
import type { Bot, TodoItem } from '../core/types'

/**
 * 집중 타이머 1판 화면 (FT · 2026-12-18 Dave 카드 «집중 타이머 시작»)
 * 목업 `PARA/2. Area/제품_FolderBot/03_디자인/2026-12-17_오늘-화면-목업/오늘-화면.html` 의 흐름 그대로:
 * - 맥에서 할 일 줄의 [25분] → 그 폴더 채팅이 열리고 채팅 위에 집중 띠(남은 시간 · 멈추기 · 진행 막대)
 * - 끝나면 «끝남 · 한 번 더 · 여기까지» 창 — 무엇을 골라도 집중한 분은 그 폴더에 기록된다
 * - 폰은 시작하지 않는다. 띠에서 남은 시간을 보고 멈추고, 끝날 때 고른다
 * 상태는 호스트가 든다 — 화면은 받아 그리고 1초마다 시계만 다시 센다.
 */

type Go = (botId: string, sid?: string) => void
/** 닫은 고르기 창을 다시 여는 신호 — 띠의 «고르기» 가 쏜다(창은 App 한 곳에 있다) */
const REOPEN = 'fb:focuspick'
export const reopenPick = (): void => { window.dispatchEvent(new Event(REOPEN)) }
/** DY · Inbox 의 일은 봇이 없는 폴더라 오케스트레이터에게 간다 */
const homeOf = (id: string): string => (id === 'inbox' ? 'orch' : id)

/** 1초마다 다시 그린다 — 타이머가 돌 때만 */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (!on) return; setNow(Date.now()); const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t) }, [on])
  return now
}

export async function focusAct(body: Record<string, unknown>, say?: (m: string) => void): Promise<{ focus: FocusTimer | null; min?: number; note?: string; habits?: string[] } | null> {
  try { return await api<{ focus: FocusTimer | null; min?: number; note?: string; habits?: string[] }>('/focus', { body }) }
  catch (e) { say?.(e instanceof ApiError || e instanceof Error ? e.message : '집중 타이머 요청이 실패했어요'); return null }
}

/** 할 일 줄에서 25분 시작 — 맥에서만(폰은 단추가 없다). 시작하면 그 폴더 채팅으로 간다 */
export async function startFocus(bot: Pick<Bot, 'id'>, t: Pick<TodoItem, 'line' | 'title'>, go: Go, say: (m: string) => void): Promise<void> {
  const r = await focusAct({ act: 'start', botId: bot.id, line: t.line, title: t.title, tier: 'desktop' }, say)
  if (r?.focus) { go(bot.id); say(`25분 집중을 시작했어요 · ${t.title}`) }
}

/**
 * 집중 띠 — 채팅 위(그 폴더일 때) · 레일과 폰 홈(어느 폴더든, `rail`).
 * 쉬는 중에는 «쉬는 중 · 그만 쉬기», 고를 때는 «어떻게 할지 고르기»(창을 닫았을 때 다시 여는 길).
 */
export function FocusBand({ botId, rail, phone, go }: { botId?: string; rail?: boolean; phone?: boolean; go?: Go }) {
  const { s } = useStore()
  const f = s.focus ?? null
  const now = useNow(!!f && f.phase !== 'pick')
  if (!f || (botId && homeOf(f.botId) !== botId)) return null
  const bot = s.bots.find((b) => b.id === f.botId)
  const folder = bot ? (bot.orchestrator ? '오케스트레이터' : bot.displayName || bot.name) : f.botId === 'inbox' ? 'Inbox' : ''
  const total = f.phase === 'rest' ? REST_MS : FOCUS_MS
  // 화면 시계가 호스트보다 조금 앞설 수 있다 — 전체 길이를 넘겨 «5:01» 로 보이지 않게 묶는다
  const left = Math.min(total, leftMs(f, now))
  const pct = f.phase === 'pick' ? 100 : Math.min(100, Math.max(0, (1 - left / total) * 100))
  const toFolder = rail && go ? () => go(homeOf(f.botId)) : undefined
  const lab = f.phase === 'focus' ? '집중 중' : f.phase === 'rest' ? '쉬는 중' : `${f.spentMin}분 집중했어요`
  return <div className={`fband ${rail ? 'rail' : ''} ${phone ? 'ph' : ''} k-${f.phase}`} role="status" aria-label={`${lab} · ${f.title}`} data-focus={f.phase}>
    <div className="fb-row">
      {f.phase === 'pick' ? <Icon n="check" size={13} /> : <span className="fb-clock" data-left={Math.ceil(left / 1000)}>{clock(left)}</span>}
      <button className="fb-t" onClick={toFolder} disabled={!toFolder} title={toFolder ? `${folder} 로 가기` : undefined}>
        <span className="fb-l">{lab}</span>
        <span className="fb-n">{f.phase === 'rest' ? (f.again ? `끝나면 다시 25분 · ${f.title}` : '물 한 잔 마시고 오세요') : f.title}{rail && folder ? <small> · {folder}</small> : null}</span>
      </button>
      {f.phase === 'focus' ? <button className="btn sm" onClick={() => void focusAct({ act: 'stop' })}>멈추기</button>
        : f.phase === 'rest' ? <button className="btn sm" onClick={() => void focusAct({ act: 'skiprest' })}>그만 쉬기</button>
          : <button className="btn sm" onClick={reopenPick}>고르기</button>}
    </div>
    {f.phase === 'pick' ? null : <div className="fb-bar"><i style={{ width: `${pct}%` }} /></div>}
  </div>
}

const CHOICES: { k: FocusChoice; t: string; d: string }[] = [
  { k: 'done', t: '끝남', d: '할 일에 완료 표시하고 5분 쉬기' },
  { k: 'again', t: '한 번 더', d: '5분 쉬고 같은 일 25분' },
  { k: 'stop', t: '여기까지', d: '할 일은 남겨 두고 마치기' },
]

/**
 * 끝낼 때 고르기 — 화면 어디에 있든 뜬다(맥·폰 같은 창). 닫으면 띠의 «고르기» 로 다시 연다.
 * 한 번 닫은 회차는 다시 저절로 안 뜬다(같은 `startedAt` 이면).
 */
export function FocusPick({ say }: { say: (m: string) => void }) {
  const { s } = useStore()
  const f = s.focus ?? null
  const [shut, setShut] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => { const on = () => setShut(0); window.addEventListener(REOPEN, on); return () => window.removeEventListener(REOPEN, on) }, [])
  if (!f || f.phase !== 'pick' || shut === f.startedAt) return null
  const bot = s.bots.find((b) => b.id === f.botId)
  const folder = bot ? (bot.orchestrator ? '오케스트레이터' : bot.displayName || bot.name) : f.botId === 'inbox' ? 'Inbox' : '이 폴더'
  const pick = async (k: FocusChoice) => {
    if (busy) return
    setBusy(true)
    const r = await focusAct({ act: 'pick', choice: k }, say)
    setBusy(false)
    if (r) say(`${r.min ?? f.spentMin}분을 ${folder}에 기록했어요${r.habits?.length ? ` · ${r.habits.map((h) => `«${h}»`).join(' ')} 습관에도 더했어요` : ''}${r.note ? ` · ${r.note}` : ''}`)
  }
  return <Modal size="s" cls="fpick" title={`${f.spentMin}분 집중했어요`} sub={f.title} onClose={() => setShut(f.startedAt)}>
    <div className="fp-c">
      {CHOICES.map((c, i) => <button key={c.k} className={`btn ${i ? '' : 'primary'} fp-ch`} data-choice={c.k} disabled={busy} onClick={() => void pick(c.k)}><b>{c.t}</b><small>{c.d}</small></button>)}
    </div>
    <p className="fp-note">무엇을 골라도 {f.spentMin}분은 {folder}에 기록돼요</p>
  </Modal>
}

/** 할 일 줄의 [25분] 단추를 보일까 — 타이머가 돌고 있으면 숨긴다(한 번에 하나) */
export function useFocusIdle(): boolean {
  const { s } = useStore()
  return !s.focus
}
