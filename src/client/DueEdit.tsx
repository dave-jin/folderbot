import { useEffect, useState } from 'react'
import { useEsc } from './esc'
import type { Bot } from '../core/types'
import { botDueChip, parseFolderName, withDue } from '../core/botName'
import { api } from './api'
import { Float, type Anchor } from './Float'
import { errText } from './errText'
import type { Say } from './Sheets'

/**
 * 🔴 **DZ · 마감 칩에서 날짜 바꾸기** (2026-12-02 Dave 카드 «A안 · 목록 칩 바로» · 목업 `03_디자인/2026-12-02_마감-바꾸기-목업`).
 * 마감 칩은 폴더 이름 앞 날짜를 읽은 것이다(볼트 규칙: 폴더 날짜 = 마감). 그래서 «마감 바꾸기» = 폴더 이름의 **날짜 머리만** 바꾸기다.
 * 호스트(`/bots/:id/due`)가 옮기기와 같은 길로 바꾸므로 봇은 id·세션째 따라가고(다시 띄울 일 없음) 되돌리기 기록이 남는다.
 * Craft·드라이브 짝 이름은 앱이 못 바꿔 호스트가 오케스트레이터에게 알린다.
 *  - 데스크톱: 레일 칩을 누르면 그 자리에 뜬다(`Float`).
 *  - 폰: 목록 칩은 줄이 작아 잘못 누르기 쉬우니 그대로 두고, 폴더 개요 제목 옆 칩을 누르면 아래 시트로 뜬다.
 */
let opener: ((b: Bot, at?: Anchor) => void) | null = null
export function editDue(b: Bot, at?: Anchor): void { opener?.(b, at) }

type Mode = 'day' | 'month' | 'year'
const pad = (n: number) => String(n).padStart(2, '0')
const WD = ['일', '월', '화', '수', '목', '금', '토']
const MODE_T: Record<Mode, string> = { day: '날짜', month: '달까지', year: '해까지' }

/** 지금 폴더 날짜에서 첫 상태 — 정밀도가 곧 처음 고른 칸이다 */
function initOf(b: Bot): { mode: Mode; pick: string; y: number; m: number } {
  const p = parseFolderName(b.name), now = new Date()
  const [y, mo] = p.date ? p.date.split('-').map(Number) : [now.getFullYear(), now.getMonth() + 1]
  const mode: Mode = p.precision === 'month' ? 'month' : p.precision === 'year' ? 'year' : 'day'
  return { mode, pick: p.date, y: y || now.getFullYear(), m: mo || now.getMonth() + 1 }
}
/** 고른 값을 칩 말로 — 알림 글에 쓴다 */
function label(d: string): string { const [y, m, dd] = d.split('-').map(Number); return dd ? `${m}/${dd}` : m ? `${y}년 ${m}월` : `${y}년` }

export function DueHost({ say }: { say: Say }) {
  const [st, setSt] = useState<{ b: Bot; at?: Anchor } | null>(null)
  useEffect(() => { opener = (b, at) => setSt({ b, at }); return () => { opener = null } }, [])
  if (!st) return null
  const close = () => setSt(null)
  const body = <DueBody key={st.b.id} b={st.b} say={say} onClose={close} sheet={!st.at} />
  if (st.at) return <Float at={st.at} onClose={close} className="duepop" width={276}>{body}</Float>
  return <>
    <div className="backdrop" onClick={close} />
    <div className="tsheet duesheet" role="dialog" aria-label="마감 바꾸기"><div className="grip" />{body}</div>
  </>
}

function DueBody({ b, say, onClose, sheet }: { b: Bot; say: Say; onClose: () => void; sheet: boolean }) {
  const init = initOf(b)
  const [mode, setMode] = useState<Mode>(init.mode)
  const [pick, setPick] = useState(init.pick)
  const [view, setView] = useState({ y: init.y, m: init.m })
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  useEsc(onClose, sheet)   // 데스크톱은 Float 가 Esc 를 받는다
  const name = b.name.normalize('NFC'), oldHead = name.slice(0, name.indexOf('_')), rest = name.slice(name.indexOf('_'))
  // 고른 칸의 정밀도에 맞춘 값 — 날짜 칸에서 고른 뒤 «달까지» 로 바꾸면 그 달로 줄인다
  const next = (() => { if (!pick) return ''; const [y, m, d] = pick.split('-'); return mode === 'year' ? y : mode === 'month' ? (m ? `${y}-${m}` : '') : d ? pick : '' })()
  const ok = !!next && !!withDue(name, next) && next !== oldHead
  const line = botDueChip(b)?.line ? b.todoDue : undefined
  const t = new Date(), today = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`

  const save = async () => {
    if (!ok || busy) return
    setBusy(true); setErr('')
    try {
      const r = await api<{ rel: string; t: number; sessions: number }>(`/bots/${b.id}/due`, { body: { due: next } })
      onClose()
      say(`마감을 ${label(next)} 로 바꿨어요${r.sessions ? ` · 세션 ${r.sessions}개도 따라갔어요` : ''}`, { label: '되돌리기', ms: 10000, run: async () => {
        try { await api('/undo', { body: { t: r.t } }); say('마감을 되돌렸어요') } catch (e) { say(errText('못 되돌렸어요', e)) }
      } })
    } catch (e) { setErr(errText('마감을 못 바꿨어요', e)) } finally { setBusy(false) }
  }

  const grid = (() => {
    if (mode === 'day') {
      const first = new Date(view.y, view.m - 1, 1).getDay(), last = new Date(view.y, view.m, 0).getDate()
      const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: last }, (_, i) => i + 1)]
      return <div className="dcal day">
        {WD.map((w) => <span key={w} className="h">{w}</span>)}
        {cells.map((d, i) => { if (d === null) return <span key={`e${i}`} />; const v = `${view.y}-${pad(view.m)}-${pad(d)}`; return <button key={v} className={`${v === next ? 'pick' : ''} ${v === today ? 'today' : ''}`} aria-pressed={v === next} onClick={() => setPick(v)}>{d}</button> })}
      </div>
    }
    if (mode === 'month') return <div className="dcal mon">{Array.from({ length: 12 }, (_, i) => { const v = `${view.y}-${pad(i + 1)}`; return <button key={v} className={v === next ? 'pick' : ''} aria-pressed={v === next} onClick={() => setPick(`${v}-01`)}>{i + 1}월</button> })}</div>
    const y0 = view.y - 4
    return <div className="dcal mon">{Array.from({ length: 12 }, (_, i) => { const v = String(y0 + i); return <button key={v} className={v === next ? 'pick' : ''} aria-pressed={v === next} onClick={() => setPick(`${v}-01-01`)}>{v}</button> })}</div>
  })()
  const step = (k: number) => setView((v) => mode === 'day' ? (() => { const d = new Date(v.y, v.m - 1 + k, 1); return { y: d.getFullYear(), m: d.getMonth() + 1 } })() : { y: v.y + k * (mode === 'year' ? 12 : 1), m: v.m })
  const head = mode === 'day' ? `${view.y}년 ${view.m}월` : mode === 'month' ? `${view.y}년` : `${view.y - 4} – ${view.y + 7}`

  return <div className="duebody">
    <b className="dt">마감 바꾸기</b>
    <div className="dseg" role="tablist">{(Object.keys(MODE_T) as Mode[]).map((k) => <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => { setMode(k); if (!pick) setPick(`${view.y}-${pad(view.m)}-01`) }}>{MODE_T[k]}</button>)}</div>
    <div className="dnav"><button className="ib" onClick={() => step(-1)} aria-label="앞으로">‹</button><span>{head}</span><button className="ib" onClick={() => step(1)} aria-label="뒤로">›</button></div>
    {grid}
    {line ? <div className="dnote warn">지금 칩은 todo.md 할 일 마감({label(line)})이에요. 폴더 마감보다 이른 할 일이 있으면 칩은 그 날을 보여요 — 폴더 마감을 바꿔도 그 할 일이 남아 있으면 칩은 그대로예요.</div> : null}
    <div className="dname">{ok ? <><del>{oldHead}</del><ins>{next}</ins></> : <span>{oldHead}</span>}{rest}</div>
    {err ? <div className="dnote warn" role="alert">{err}</div> : <div className="dnote">봇과 세션은 그대로 따라가요 · Craft·드라이브 이름은 오케스트레이터가 맞춰요</div>}
    <div className="dbtns"><button className="btn" onClick={onClose}>취소</button><button className="btn primary" disabled={!ok || busy} onClick={() => void save()}>{busy ? '바꾸는 중…' : '바꾸기'}</button></div>
  </div>
}

