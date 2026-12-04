/**
 * 🔴 EC · 위임 결과 자동 회수 — 순수 함수 (2026-12-04 Dave 승인 · 할일이 편지 20261204-090111-halili-a521).
 *
 * 바깥 상대(할일이)가 채널에 편지를 보내면, 채널 세션이 일을 폴더 봇에 `bot_send` 로 넘긴다. 종전에는 그 봇의 최종 결과가
 * 채널로 돌아오지 않아 상대는 다음 태스크 싱크(최대 약 2시간)를 기다렸다. 이제 호스트가 «위임 표»(원 편지 id → 받은 봇·세션)를
 * 들고 있다가, 받은 봇의 그 턴이 끝나면 결과를 채널 세션에 넣는다. 채널은 원 편지 id 를 `re` 로 단 `done` 편지로 돌려준다.
 * 여기에는 Electron·파일이 없다 — 대화 줄(items)만 읽는다. 상태와 파일은 `host/delegate.ts`.
 */

export interface ChatLine { kind: string; text?: string }

const LETTER_RE = /<letter id="([^"]+)" from="([^"]+)"/g
const RESULT_RE = /<delegation-result re="([^"]+)" peer="([^"]+)"/g
/** 편지 id 꼴 — `YYYYMMDD-HHMMSS-<보낸쪽>-<난수>` */
export const LETTER_ID = /^\d{8}-\d{6}-[a-z0-9-]+-[0-9a-f]{4}$/

/**
 * 채널 세션의 지금 턴이 다루는 상대 편지 id — 마지막 사람 줄(편지 묶음 · 위임 결과)에서 읽는다.
 * 다른 상대의 편지는 안 센다(채널은 상대 하나다).
 */
export function turnLetters(items: readonly ChatLine[], peerId: string): string[] {
  let last: ChatLine | undefined
  for (let i = items.length - 1; i >= 0; i--) if (items[i].kind === 'user') { last = items[i]; break }
  const t = last?.text ?? ''
  const out: string[] = []
  for (const re of [LETTER_RE, RESULT_RE]) for (const m of t.matchAll(re)) if (m[2] === peerId && !out.includes(m[1])) out.push(m[1])
  return out
}

/**
 * `bot_send` 가 어느 편지의 일인지 — `re` 를 줬으면 그것, 아니면 이 턴의 편지가 하나일 때 그것.
 * @returns `{ re }` · 편지가 없으면 `{ none }` · 여럿이고 `re` 가 없으면 `{ many }`(회수를 걸지 않는다 — 지어내지 않는다)
 */
export function pickRe(items: readonly ChatLine[], peerId: string, re?: string): { re: string } | { none: true } | { many: string[] } | { bad: string } {
  const want = (re ?? '').normalize('NFC').trim()
  if (want) return LETTER_ID.test(want) ? { re: want } : { bad: want }
  const ids = turnLetters(items, peerId)
  if (!ids.length) return { none: true }
  if (ids.length > 1) return { many: ids }
  return { re: ids[0] }
}

/**
 * 표지가 든 사람 줄의 턴이 낸 마지막 봇 말 — 그 줄부터 다음 사람 줄 앞까지.
 * @returns 표지가 아직 안 들어갔으면(큐에 있음) null · 들어갔는데 봇 말이 없으면 빈 글
 */
export function turnAnswer(items: readonly ChatLine[], needle: string): string | null {
  let at = -1
  for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (it.kind === 'user' && (it.text ?? '').includes(needle)) { at = i; break } }
  if (at < 0) return null
  let end = items.length
  for (let i = at + 1; i < items.length; i++) if (items[i].kind === 'user') { end = i; break }
  for (let i = end - 1; i > at; i--) { const it = items[i]; if (it.kind === 'assistant' && (it.text ?? '').trim()) return (it.text ?? '').trim() }
  return ''
}

/** 넘기는 말 끝에 붙는 위임 표지 — 받은 봇이 «끝내면 결과가 돌아간다» 를 알게 · 호스트는 이 글로 그 턴을 찾는다 */
export function delegMark(did: string, peerName: string, re: string): string {
  return `[위임 ${did} · ${peerName} 편지 ${re} 의 일 — 이 턴의 마지막 답이 결과로 원래 채널에 돌아간다. 끝낼 때 한 일 · 남은 일 · 근거 파일을 한 문단으로 답한다]`
}
export const delegNeedle = (did: string): string => `[위임 ${did} ·`

/** 결과 한 건 — 너무 길면 앞만(나머지는 세션에) */
export const RESULT_MAX = 4000
export interface DelegResult { bot: string; botName: string; sid: string; ok: boolean; text: string }

/** 채널 세션에 넣는 결과 묶음 — 원 편지 하나에 넘긴 일이 여럿이면 **한 통**으로 모은다 */
export function resultBatch(gid: string, peer: { id: string; name: string }, re: string, results: readonly DelegResult[]): string {
  const n = results.length
  return [
    `<delegation-result re="${re}" peer="${peer.id}" key="${gid}">`,
    `[위임 결과 ← ${results.map((r) => r.botName).join(' · ')} · ${peer.name} 편지 ${re}${n > 1 ? ` · ${n}건` : ''}]`,
    `(이 채널이 넘긴 일이 끝났다. ${peer.name} 는 최종 결과를 기다린다 — bridge_send(peer: ${peer.id}, kind: done, re: ${re}) 한 통으로 돌려준다. 결과는 아래 글에서 옮기고 지어내지 않는다. 실패한 것은 실패했다고 쓴다. 이 턴에 답 편지를 안 쓰면 호스트가 이 턴의 마지막 답으로 done 편지를 쓴다.)`,
    ...results.map((r) => `<result bot="${r.botName}" session="${r.sid}" ok="${r.ok}">\n${r.text.length > RESULT_MAX ? `${r.text.slice(0, RESULT_MAX)}\n…(뒤는 세션 ${r.sid} 에 있다 — bot_sessions 로 읽는다)` : r.text || '(답 없이 턴이 끝났다)'}\n</result>`),
    '</delegation-result>',
  ].join('\n\n')
}
export const resultNeedle = (gid: string): string => `key="${gid}">`
