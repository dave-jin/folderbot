/**
 * UN · 칸 옮기기 (docs/PRD.md §4.9 · 목업 `통합-화면-최종` 의 손잡이). 손잡이를 잡으면 칸이 손을 따라오고 나머지가 비켜난다.
 * 놓으면 그 순서가 남고, 놓기 전에 ⎋ 를 누르면 제자리로 돌아간다.
 * ⚠ 끄는 동안은 React 를 안 거친다 — `.cols` 의 `--of/--ot/--od/--oc`(칸의 order)만 바꾼다. 칸이 다시 만들어지지 않아 치던 글이 산다.
 * ⚠ 맥 앱의 머리줄은 창을 끄는 자리라 칸은 손잡이로만 옮긴다.
 */
import { COL_NAME, colKeys, dropCol, stepCol, type ColKey } from '../core/columns'

const SEL: Record<ColKey, string> = { f: ':scope > .col.side.left, :scope > .strip.left', t: ':scope > .rpwrap, :scope > .strip.right', d: ':scope > .docwrap', c: ':scope > .col:not(.side), :scope > .strip:not(.left):not(.right)' }
const colEl = (cols: HTMLElement, k: ColKey) => cols.querySelector<HTMLElement>(SEL[k])
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const EASE = 'cubic-bezier(.23,1,.32,1)'

export function orderVars(order: string): Record<string, number> { return Object.fromEntries(colKeys(order).map((k, i) => [`--o${k}`, i * 2])) }

function place(cols: HTMLElement, order: string, skip?: ColKey): void {
  const els = colKeys(order).map((k) => [k, colEl(cols, k)] as const).filter((x): x is readonly [ColKey, HTMLElement] => !!x[1])
  const was = new Map(els.map(([k, el]) => [k, el.getBoundingClientRect().left]))
  for (const [v, n] of Object.entries(orderVars(order))) cols.style.setProperty(v, String(n))
  if (still()) return
  for (const [k, el] of els) {
    if (k === skip) continue
    const d = was.get(k)! - el.getBoundingClientRect().left
    if (Math.abs(d) > 1) el.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 240, easing: EASE })
  }
}

export function startColDrag(e: React.PointerEvent, cols: HTMLElement, k: ColKey, from: string, done: (order: string) => void): void {
  const el = colEl(cols, k); if (!el || e.button) return
  e.preventDefault()
  const box = cols.getBoundingClientRect(); const x0 = e.clientX; const grab = x0 - el.getBoundingClientRect().left
  const w = Object.fromEntries(colKeys(from).map((c) => [c, colEl(cols, c)?.getBoundingClientRect().width ?? 0])) as Record<ColKey, number>
  const leftOf = (o: string) => { let s = 0; for (const c of colKeys(o)) { if (c === k) return s; s += w[c] } return s }
  let order = from; let on = false; let want = 0
  const mv = (ev: PointerEvent) => {
    if (!on) { if (Math.abs(ev.clientX - x0) < 6) return; on = true; cols.classList.add('colmv'); el.classList.add('lift') }
    want = Math.max(-14, Math.min(box.width - w[k] + 14, ev.clientX - box.left - grab))
    const next = dropCol(order, k, want, w)
    if (next !== order) { order = next; place(cols, order, k) }
    el.style.transform = `translateX(${want - leftOf(order)}px)`
  }
  const end = (o: string) => {
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', no); window.removeEventListener('keydown', key, true)
    if (!on) return
    if (o !== order) { order = o; place(cols, o, k) }
    const x = want - leftOf(o); el.style.transform = ''
    const fin = () => { cols.classList.remove('colmv'); el.classList.remove('lift') }
    if (still()) fin(); else el.animate([{ transform: `translateX(${x}px)` }, { transform: 'none' }], { duration: 200, easing: EASE }).finished.then(fin, fin)
    if (o !== from) done(o)
  }
  const up = () => end(order); const no = () => end(from)
  const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(from) } }
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', no); window.addEventListener('keydown', key, true)
}

/** 손잡이에서 ← → — 한 칸씩 */
export function keyCol(e: React.KeyboardEvent, k: ColKey, order: string, done: (order: string) => void): void {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault(); const o = stepCol(order, k, e.key === 'ArrowLeft' ? -1 : 1); if (o !== order) done(o)
}
export const gripLabel = (k: ColKey) => `${COL_NAME[k]} 칸 옮기기 — 끌거나 ← → 키`
