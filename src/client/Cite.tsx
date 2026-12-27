import { type DocRef } from '../core/docRef'
import { dropCite, useCite, type CiteAt } from './docView'
import { Icon } from './FolderBot'

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()

/** VD · 입력칸 위 한 줄 — 보고 있는 문서 · 고른 글. `hold` 가 있으면(멈춘 말을 고쳐 다시 보낼 때) 그때 붙어 간 것을 그대로 보인다 */
export function CiteChip({ at, hold, onUnhold }: { at: CiteAt; hold?: DocRef | null; onUnhold: () => void }) {
  const live = useCite(at), r = hold === undefined ? live : hold
  if (!r) return null
  const sel = r.kind === 'sel'
  return <div className={`cref${sel ? ' sel' : ''}`} role="group" aria-label={sel ? '문서에서 고른 글을 함께 보내요' : '보고 있는 문서를 함께 알려요'} title={sel ? r.text : r.abs}>
    <Icon n={sel ? 'list' : 'doc'} size={12} /><b>{r.name}</b><span>{sel ? `«${flat(r.text ?? '').slice(0, 200)}»` : r.sec ?? ''}</span>
    <button className="x" aria-label={sel ? '고른 글 떼기' : '이 세션에서 문서 떼기'} title={sel ? '고른 글 떼기' : '이 세션에서 떼기'} onMouseDown={(e) => e.preventDefault()} onClick={() => (hold === undefined ? dropCite(at) : onUnhold())}><Icon n="x" size={11} /></button>
  </div>
}

/** VD · 보낸 말 아래 — 고른 글은 인용으로, 문서는 이름과 절로. 누르면 그 줄로 */
export function Cited({ r, onOpen }: { r: DocRef; onOpen: () => void }) {
  return <div className="cited">{r.text ? <blockquote>{r.text.trim()}</blockquote> : null}
    <button onClick={onOpen} title={`${r.abs} — 그때 보던 자리로`}><Icon n="doc" size={12} /><span>{r.name}{r.sec ? ` · ${r.sec}` : ''}</span></button></div>
}
/** 그 자리로 갈 때 가운데에 둘 줄 — 고른 글은 첫 줄, 보던 문서는 보이던 곳의 가운데 */
export const citeLine = (r: DocRef): number => (!r.from ? 0 : r.kind === 'sel' ? r.from : Math.round((r.from + (r.to ?? r.from)) / 2))
export const citeWords = (r: DocRef): string[] => { const l = r.kind === 'sel' ? (r.text ?? '').split('\n')[0].normalize('NFC').toLowerCase().trim() : ''; return l ? [l] : [] }
/** `jump.ts` 의 열쇠 — 어느 봇의 화면에서 열리든 같은 파일이면 찾아가게 절대 경로로 */
export const absKey = (abs: string): string => `abs:${abs}`
