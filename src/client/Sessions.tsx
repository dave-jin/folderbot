import { useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import { Icon } from './FolderBot'
import { Float, anchorOf, type Anchor } from './Float'
import { SessionRows, useSessionOps } from './SessionStrip'
import { SYNC_DOT_AFTER_MS } from '../core/loadPhase'
import type { Bot } from '../core/types'
import type { Say } from './Sheets'

// ───────── 오케스트레이터 칸 ─────────
export interface OrchActs { files: () => void; inbox: () => void; routines: () => void; present?: () => void }
/** ＋ 새 주제 · ⋯ 볼트 파일 · 정리 대기 · 볼트 루틴 · 지난 주제 — 데스크톱의 칸과 폰의 화면이 같이 쓴다 */
export function OrchMenu({ bot, sid, open, say, acts, phone }: { bot: Bot; sid?: string; /** 주제 하나를 연다 */ open: (sid?: string) => void; say: Say; acts: OrchActs; phone?: boolean }) {
  const { s } = useStore(), list = (s.sessionsByBot[bot.id] ?? []).filter((x) => !x.loose), [at, setAt] = useState<Anchor | null>(null)
  const ops = useSessionOps(bot, list, sid, (_, id) => open(id), say), run = (f: () => void) => () => { setAt(null); f() }
  const waits = s.inbox, size = phone ? 18 : 14, btn = useRef<HTMLButtonElement>(null)
  return <>
    {phone ? null : <button className="ib" data-new-topic title="새 주제 (⌘N) — 앞 내용은 그대로 두고 새로 시작해요" aria-label="새 주제" onClick={(e) => ops.askNew(e.currentTarget)}><Icon n="plus" size={14} /></button>}
    <button ref={btn} className={phone ? 'rb glassb' : 'ib'} data-orch-more title="더 보기" aria-label="더 보기" aria-haspopup="menu" aria-expanded={!!at} onClick={(e) => setAt(at ? null : anchorOf(e.currentTarget, { right: true, gap: 6 }))}><Icon n="more" size={phone ? 20 : 14} /></button>
    {at ? <Float at={at} onClose={() => setAt(null)} className={`menu orch-m ${phone ? 'ph' : ''}`} width={phone ? 280 : 268}>
      {phone ? <button data-new-topic onClick={() => { setAt(null); if (btn.current) ops.askNew(btn.current) }}><Icon n="plus" size={size} />새 주제</button> : null}
      <button data-orch-files onClick={run(acts.files)}><Icon n="folder" size={size} />볼트 파일</button>
      <button data-orch-inbox onClick={run(acts.inbox)}><Icon n="sub" size={size} />정리 대기{waits ? <span className="n">{waits}</span> : null}</button>
      <button data-orch-routines onClick={run(acts.routines)}><Icon n="cal" size={size} />볼트 루틴</button>
      {acts.present ? <button onClick={run(acts.present)}><Icon n="eye" size={size} />보여 주기</button> : null}
      <hr /><div className="h">지난 주제</div>
      <div className="orch-tp"><SessionRows bot={bot} ops={ops} rows={ops.chat} lifts={ops.lifted} sessionId={sid} go={(_, id) => open(id)} onPicked={() => setAt(null)} withAuto /></div>
    </Float> : null}
    {ops.pickEl}
  </>
}
/**
 * CF ⑤ · 다시 붙는 중 — 머리줄 작은 점 «맞추는 중». 0.4초 안에 끝나면 안 띄운다(`SYNC_DOT_AFTER_MS`). 옛 내용은 지우지 않는다.
 * 폴더 대화의 머리줄과 플래너 두 칸(오케스트레이터 · 고른 세션)이 같이 쓴다.
 */
export function SyncDot() {
  const { s } = useStore()
  const [show, setShow] = useState(false)
  useEffect(() => { if (!s.syncing) { setShow(false); return } const t = window.setTimeout(() => setShow(true), SYNC_DOT_AFTER_MS); return () => window.clearTimeout(t) }, [s.syncing])
  // 끊겨 있는 동안은 «다시 연결하는 중…» 띠가 말한다 — 점은 다시 붙은 뒤 맞추는 동안만
  return show && s.syncing && s.online === 'on' ? <span className="syncdot" role="status"><i />맞추는 중</span> : null
}
