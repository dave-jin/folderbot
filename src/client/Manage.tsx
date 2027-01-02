import { useMemo, useState } from 'react'
import { Modal } from './Modal'
import { folderGroup, type FolderGroup } from '../core/home'
import type { Bot, SessionInfo } from '../core/types'
import { FolderBot, Icon, type Mood } from './FolderBot'
import { fmtTime, useStore } from './store'

/**
 * 🔴 **CJ · 폴더 현황 시트** — 폴더봇 칸을 누르면 연다(기획안 §2-1). 확인 대기 · 일하는 중 · 쉬는 중 · 오래 쉼(14일)으로 묶는다.
 * [중단] 은 두지 않는다(결정 ② · 중단은 대화 안 단추가 제자리 — 무엇을 멈추는지 보면서 누른다). 줄을 누르면 그 대화로 간다.
 * 맨 아래 «폴더 선택 · 시작» 은 레일 메뉴와 같은 창을 연다.
 */
const GROUP_LABEL: Record<FolderGroup, string> = { wait: '내 답 기다림', run: '일하는 중', rest: '쉼', idle: '오래 쉼 · 14일 넘게' }
export function FolderSheet({ rows, onClose, go, onPick }: { rows: { b: Bot; sum: { state: SessionInfo['state'] | null; text: string; t: number; mood: Mood; unread: boolean; recent: boolean } }[]; onClose: () => void; go: (botId: string, sid?: string) => void; onPick: () => void }) {
  const { s } = useStore()
  const groups = useMemo(() => {
    const g: Record<FolderGroup, typeof rows> = { wait: [], run: [], rest: [], idle: [] }
    for (const r of rows) if (!r.b.orchestrator) g[folderGroup(r.sum.state, r.sum.t)].push(r)
    return g
  }, [rows])
  const n = rows.filter((r) => !r.b.orchestrator).length
  const cands = s.candidates.filter((c) => !c.active).length
  // 처음엔 오래 쉼을 접어 둔다 — 대부분의 폴더가 여기 있어 위 묶음을 밀어낸다
  const [idleOpen, setIdleOpen] = useState(false)
  return <Modal size="s" cls="fsheet" grip raw title="프로젝트 현황" sub={`${n}개`} onClose={onClose}>
    <div className="bbody">
      {(['wait', 'run', 'rest', 'idle'] as FolderGroup[]).map((k) => groups[k].length ? <div key={k} className={`fgrp g-${k}`}>
        <button className="gh" onClick={() => (k === 'idle' ? setIdleOpen((o) => !o) : undefined)} aria-expanded={k === 'idle' ? idleOpen : undefined}>{GROUP_LABEL[k]}<span className="c">{groups[k].length}</span>{k === 'idle' ? <Icon n={idleOpen ? 'chevd' : 'chev'} size={11} /> : null}</button>
        {k === 'idle' && !idleOpen ? null : groups[k].map(({ b, sum }) => <button key={b.id} className="frow" data-bot={b.id} onClick={() => { onClose(); go(b.id) }}>
          <FolderBot color={b.color} size={22} mood={sum.mood} unread={sum.unread} recent={sum.recent} mono />
          <span className="t"><b>{b.displayName || b.name}</b><small>{sum.text}</small></span>
          <time>{fmtTime(sum.t)}</time>
        </button>)}
      </div> : null)}
    </div>
    <div className="ffoot"><button className="btn" onClick={() => { onClose(); onPick() }}><Icon n="fplus" size={14} />폴더 선택 · 시작<span className="k">후보 {cands}</span></button></div>
  </Modal>
}
