/**
 * VD · **보고 있는 문서가 채팅에 저절로 따라붙는다** (2026-12-27 Dave: «지금 보고 있는 문서를 자동 인용할 수 있는 좋은 UX/UI를 만들고 싶어.
 *    현재 보고 있는 문서를 가져오는거야» · 카드 «가 · 저절로 따라온다»). 글의 모양만 정한다 — 화면은 `client/docView.ts` · `client/Cite.tsx`.
 *
 * 말 끝에 꼬리로 붙는다 — 첫 줄이 사람의 말이어야 제목(`titleFromText`)과 명령(`isCliSlash`)이 그대로 산다.
 *   이거 다듬어 줘
 *
 *   보고 있는 문서 (참고만 — 물음과 상관없으면 무시해):
 *   - /abs/강의계획.md
 *   - 보던 자리: 1주차 — 일 고르기 (5–29번째 줄)
 *
 * - 문서는 **이름과 자리만** 간다. 봇이 필요하면 읽는다 — 긴 문서로 대화를 채우지 않는다. 고른 글은 글자 그대로 `> ` 로 간다.
 * - 첨부 꼬리(`attach.ts`)는 늘 맨 끝이다 — 인용은 그 앞에 든다.
 * 🔴 **고른 글은 사람의 말이 아니다.** 사람의 말을 근거로 문을 여는 자리(`lastHumanText` · `daveSaidOf`)는 반드시 `peelDocRef` 로 떼고 본다.
 *    안 그러면 문서에 적힌 «할 일로 적어 줘» · «폴더를 지워» 를 골라 물었을 뿐인데 Dave 가 시킨 말이 된다.
 */
import { ATTACH_HEAD } from './attach'
import type { Head } from './outline'

export interface DocRef { kind: 'doc' | 'sel'; abs: string; name: string; /** 사람이 «이 문서로 말하기» 를 눌렀다 — 참고가 아니라 이 문서 이야기다 */ about?: boolean; sec?: string; from?: number; to?: number; text?: string; /** 고른 글이 길어 앞부분만 옮겼다 */ cut?: boolean }

const H_SEE = '보고 있는 문서 (참고만 — 물음과 상관없으면 무시해):'
const H_ABOUT = '보고 있는 문서 (이 문서를 두고 하는 말이야):'
const H_SEL = '문서에서 고른 글 (이 글을 두고 하는 말이야):'
const P_DOC = '- 보던 자리: ', P_SEL = '- 고른 자리: '
const CUT = '앞부분만 옮김'
/** 고른 글을 옮기는 길이 — 넘으면 앞부분만 옮기고 줄 번호를 믿는다(봇이 파일에서 마저 읽는다) */
export const REF_TEXT_MAX = 4000

const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const lines = (r: DocRef) => (r.from ? `${r.to && r.to !== r.from ? `${r.from}–${r.to}` : r.from}번째 줄` : '')

function tail(r: DocRef): string {
  const sel = r.kind === 'sel' && !!r.text?.trim()
  let text = sel ? r.text!.replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '') : '', cut = !!r.cut
  if (text.length > REF_TEXT_MAX) { text = text.slice(0, REF_TEXT_MAX).replace(/[\uD800-\uDBFF]$/, ''); cut = true }
  const at = [lines(r), sel && cut ? CUT : ''].filter(Boolean).join(' · '), sec = flat(r.sec ?? '')
  const place = sec || at ? `\n${sel ? P_SEL : P_DOC}${sec}${at ? `${sec ? ' ' : ''}(${at})` : ''}` : ''
  return `${sel ? H_SEL : r.about ? H_ABOUT : H_SEE}\n- ${r.abs}${place}${sel ? `\n${text.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')}` : ''}`
}
/** 첨부 꼬리가 시작하는 자리 — 없으면 끝 */
const attachAt = (t: string) => { const i = t.lastIndexOf(`\n\n${ATTACH_HEAD}\n`); return i < 0 ? t.length : i }

/** 말에 인용을 붙인다 — 첨부 꼬리가 있으면 그 앞에. 이미 붙어 있으면 갈아 끼운다 */
export function withDocRef(text: string, ref: DocRef | null | undefined): string {
  if (!ref) return text
  const t = peelDocRef(text).text, i = attachAt(t)
  return `${t.slice(0, i)}\n\n${tail(ref)}${t.slice(i)}`
}

const AT = /^(.*?) ?(?:\((?=[^)])(?:(\d+)(?:–(\d+))?번째 줄)?(?: · )?(앞부분만 옮김)?\))?$/
/** 말에서 인용을 떼어 낸다 — 모양이 조금이라도 다르면(사람이 베껴 쓴 글) 손대지 않는다 */
export function peelDocRef(text: string): { text: string; ref: DocRef | null } {
  const none = { text, ref: null }, end = attachAt(text), said = text.slice(0, end)
  let at = -1, head = ''
  for (const h of [H_SEE, H_ABOUT, H_SEL]) { const i = said.lastIndexOf(`\n\n${h}\n- `); if (i > at) { at = i; head = h } }
  if (at < 0) return none
  const ls = said.slice(at + 2).split('\n'), sel = head === H_SEL, abs = ls[1].slice(2)
  if (!abs.startsWith('/')) return none
  const ref: DocRef = { kind: sel ? 'sel' : 'doc', abs, name: abs.split('/').pop() || abs, ...(head === H_ABOUT ? { about: true } : {}) }
  let k = 2
  const p = sel ? P_SEL : P_DOC
  if (ls[k]?.startsWith(p)) {
    const m = AT.exec(ls[k].slice(p.length)); k++
    if (m?.[1]) ref.sec = m[1]
    if (m?.[2]) { ref.from = Number(m[2]); ref.to = Number(m[3] ?? m[2]) }
    if (m?.[4]) ref.cut = true
  }
  const rest = ls.slice(k)
  if (sel) { if (!rest.length || !rest.every((l) => l === '>' || l.startsWith('> '))) return none; ref.text = rest.map((l) => l.slice(2)).join('\n') }
  else if (rest.length) return none
  return { text: text.slice(0, at) + text.slice(end), ref }
}

/** 그 줄이 드는 절 — 바로 위의 제목. 첫 제목보다 위면 없다 */
export function sectionAt(heads: readonly Head[], line: number): string | undefined {
  let s: string | undefined
  for (const h of heads) { if (h.line > line) break; s = h.text }
  return s
}
/** `/` 로 시작하는 명령에는 붙이지 않는다 — 꼬리가 명령의 인자로 읽힌다 */
export const refFits = (text: string): boolean => !/^\/[A-Za-z][\w:-]*(?:\s|$)/.test(text.trimStart())
