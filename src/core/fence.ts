/**
 * 코드 상자(``` · ~~~) — 절과 제목을 가르는 셈이 상자 안의 `#` 에 속지 않게 (TD · 2026-12-26 배포 앞 검토)
 *
 * ⚠ 한 줄짜리 ` ```npm run dev``` ` 는 상자가 아니다(여는 줄의 나머지에 ` 가 있다). 닫는 줄에는 울타리만 있다.
 */
const MARK = /^\s{0,3}(`{3,}|~{3,})(.*)$/
/** 한 줄 지나고 난 뒤 열려 있는 울타리 — 없으면 '' */
export function fenceStep(on: string, l: string): string {
  const m = MARK.exec(l)
  if (on) return m && m[1][0] === on[0] && m[1].length >= on.length && !m[2].trim() ? '' : on
  return m && !(m[1][0] === '`' && m[2].includes('`')) ? m[1] : ''
}
/** 끝까지 읽고도 열려 있는 울타리 */
export const openFence = (md: string): string => { let on = ''; for (const l of md.split('\n')) on = fenceStep(on, l); return on }
/**
 * 상자에 든 줄(울타리까지). 끝내 안 닫힌 울타리는 상자로 안 본다 — 적다 만 하나가 뒤의 절을 다 삼키지 않게.
 * `open` 이면 안 닫힌 것도 끝까지 상자다(지금 치는 중인 글).
 */
export function codeLines(lines: readonly string[], open = false): boolean[] {
  const out: boolean[] = []; if (!lines.some((l) => MARK.test(l))) return out
  for (let i = 0; i < lines.length; i++) {
    const on = fenceStep('', lines[i]); if (!on) continue
    let z = i + 1; while (z < lines.length && fenceStep(on, lines[z])) z++
    if (z >= lines.length && !open) continue
    for (let k = i; k <= Math.min(z, lines.length - 1); k++) out[k] = true
    i = z
  }
  return out
}
