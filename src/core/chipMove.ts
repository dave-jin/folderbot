import { findChips } from './chipFind'

/**
 * DX · **입력칸 칩을 끌어 옮기기** (2026-11-29 Dave: *«현재 채팅 창에서 첨부 이미지 박스를 자유롭게 이동시키거나 … 많이 취약한데»*).
 *
 * 🔴 모델은 그대로 글자열이다(`InlineInput` 머리말) — 칩을 옮기는 것은 글에서 `@이름` 토큰을 빼서 다른 자리에 넣는 것이다.
 *    화면(DOM)을 직접 옮기지 않는다. 그러면 칩이 글과 어긋나 보내는 글과 보이는 글이 달라진다.
 * - `nth` — 같은 이름의 칩이 둘 이상이면 몇 번째인가(0부터).
 * - `pos` — 놓은 자리(옮기기 **전** 글 기준).
 * - 앞뒤 띄어쓰기 — 뺀 자리는 공백 하나를 같이 거둬 «  » 가 남지 않게, 넣는 자리는 앞뒤가 글자면 공백을 채운다
 *   (칩 뒤는 공백·`@`·글 끝이어야 칩으로 읽힌다 — `core/chipFind`).
 * 돌려주는 `caret` 은 옮긴 칩 바로 뒤(넣은 공백 뒤)다. 글이 그대로면(같은 자리에 놓음) null.
 */
export function moveChip(text: string, names: string[], name: string, nth: number, pos: number): { text: string; caret: number } | null {
  const hits = findChips(text, names).filter((h) => h.name === name)
  const h = hits[nth] ?? hits[0]
  if (!h) return null
  // 칩 위·칩 안에 놓았으면 제자리다
  if (pos >= h.index && pos <= h.end) return null
  const tok = text.slice(h.index, h.end)
  // 뺄 범위 — 뒤 공백 하나(없으면 앞 공백 하나)를 같이
  let a = h.index, b = h.end
  if (b < text.length && text[b] === ' ') b++
  else if (a > 0 && text[a - 1] === ' ') a--
  const rest = text.slice(0, a) + text.slice(b)
  let p = pos > a ? Math.max(a, pos - (b - a)) : pos
  p = Math.min(p, rest.length)
  const before = p > 0 && !/\s/.test(rest[p - 1]) ? ' ' : ''
  const after = p < rest.length && /\s/.test(rest[p]) ? '' : ' '
  const out = rest.slice(0, p) + before + tok + after + rest.slice(p)
  if (out === text) return null
  return { text: out, caret: p + before.length + tok.length + after.length }
}
