/**
 * UN · 칸 순서 (2026-12-26 Dave: *«폴더 > 할일 > 문서 > 대화 순서가 가장 좋은것 같아 … 설정에서 순서를 옮길 수 있도록»* · docs/PRD.md §4.9).
 * 칸은 넷 — f 폴더 · t 할 일 · d 문서 · c 대화. 순서는 넷이 한 번씩 든 글 하나(`ftdc`)로 메인 설정에 남고 맥과 폰이 함께 쓴다.
 * 여기는 계산만 한다. 그리는 쪽은 DOM 차례를 안 바꾸고 `order` 로만 옮긴다 — 칸이 다시 만들어지면 치던 글과 읽던 자리가 사라진다.
 */
export type ColKey = 'f' | 't' | 'd' | 'c'
export const COL_DEFAULT = 'ftdc'
export const COL_NAME: Record<ColKey, string> = { f: '폴더', t: '할 일', d: '문서', c: '대화' }
export const COL_MIN: Record<ColKey, number> = { f: 200, t: 240, d: 380, c: 360 }
export const COL_MAX: Record<ColKey, number> = { f: 480, t: 480, d: Infinity, c: 720 }
/** 접은 칸이 남기는 띠 — styles.css `.strip` 과 같은 값 */
export const STRIP_W = 44

export const colKeys = (order: string): ColKey[] => [...order] as ColKey[]
export function readCols(v: unknown): string { return typeof v === 'string' && v.length === 4 && [...COL_DEFAULT].every((k) => v.includes(k)) ? v : COL_DEFAULT }
export function stepCol(order: string, k: ColKey, dir: 1 | -1): string {
  const a = [...order]; const i = a.indexOf(k); const j = i + dir
  if (i < 0 || j < 0 || j >= a.length) return order
  ;[a[i], a[j]] = [a[j], a[i]]
  return a.join('')
}
const TAB = { f: 'files', t: 'todo', d: 'doc', c: 'chat' } as const
/** 폰 아래 탭의 차례 */
export const tabOrder = (order: string) => colKeys(order).map((k) => TAB[k])

export interface ColDiv { id: string; order: number; k: ColKey; dir: 1 | -1 }
/** 칸 사이 선 — 늘어나는 칸(`flex`)에서 먼 쪽 칸의 폭을 바꾼다. 칸의 `order` 는 자리×2, 선은 왼쪽 칸 바로 뒤 */
export function colDivs(order: string, shown: string, flex: ColKey): ColDiv[] {
  const s = colKeys(order).filter((k) => shown.includes(k)); const at = s.indexOf(flex)
  return s.slice(1).map((r, i) => ({ id: s[i] + r, order: order.indexOf(s[i]) * 2 + 1, ...(i < at ? { k: s[i], dir: 1 as const } : { k: r, dir: -1 as const }) }))
}

/**
 * 창에 맞춘 실제 폭 — 저장값은 그대로 두고 그리는 값만 줄인다. 문서가 열려 있으면 문서가, 아니면 대화가 나머지를 채운다.
 * 모자라면 대화 → 할 일 → 폴더 차례로 양보한다. `on`: true 펼침 · false 접음(띠) · null 그 칸이 없는 화면
 */
export function fitCols(win: number, w: { f: number; t: number; c: number }, on: { f: boolean | null; t: boolean | null; d: boolean }): Record<ColKey, number> {
  const side = (k: 'f' | 't') => (on[k] === null ? 0 : on[k] ? w[k] : STRIP_W)
  const r = { f: side('f'), t: side('t'), d: 0, c: on.d ? w.c : 0 }
  const room = win - [on.f !== null, on.t !== null, on.d].filter(Boolean).length
  const flex = on.d ? 'd' : 'c'
  let over = r.f + r.t + r.c + COL_MIN[flex] - room
  for (const k of ['c', 't', 'f'] as const) {
    if (over <= 0) break
    if (k === flex || (k !== 'c' && !on[k])) continue
    const cut = Math.max(0, Math.min(over, r[k] - COL_MIN[k])); r[k] -= cut; over -= cut
  }
  r[flex] = Math.max(0, room - r.f - r.t - (on.d ? r.c : 0))
  return r
}

/** 끄는 칸의 왼쪽 끝(`left`)이 가장 가까운 순서. 거리가 비슷하면 지금 순서를 지킨다(손이 떨려도 안 뒤집힌다) */
export function dropCol(order: string, k: ColKey, left: number, w: Record<ColKey, number>): string {
  const x = (o: string) => { let s = 0; for (const c of colKeys(o)) { if (c === k) return s; s += w[c] } return s }
  const rest = colKeys(order).filter((c) => c !== k)
  let best = order; let bd = Math.abs(x(order) - left)
  for (let i = 0; i <= rest.length; i++) {
    const o = [...rest.slice(0, i), k, ...rest.slice(i)].join(''); const d = Math.abs(x(o) - left)
    if (d < bd - 0.5) { best = o; bd = d }
  }
  return best
}
