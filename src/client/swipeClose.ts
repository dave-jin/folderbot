import { useRef } from 'react'
import { fromLeftEdge, lockOf, scrollableEats, swipeVerdict } from '../core/drawer'

/**
 * PT · 폰에서 화면을 덮는 층은 왼쪽 끝을 쓸면 **그 층 하나만** 닫힌다 (2026-12-28 Dave «상세만 닫기»).
 *
 * 할 일 상세 · 하나씩 정리 · 아래에서 올라오는 창이 쓴다. 종전에는 이 층들이 앱 틀의 React 자식이라, 상세에서 왼쪽 끝을 쓸면
 * 그 밑의 틀(`App` `swDown`)이 손가락을 받아 폴더 목록을 열었다 — «뒤로» 를 하려다 엉뚱한 화면으로 갔다.
 * - 이 층에는 `ph-layer` 를 붙인다. 틀은 그 안에서 시작한 손가락을 받지 않는다.
 * - 층 위에 또 뜬 창(포털)에서 온 손가락은 React 로는 여기까지 올라오지만 DOM 으로는 남이다 — `contains` 로 가른다.
 * - 판정(왼쪽 24px · 방향 잠금 · 30%)은 폴더 목록과 같은 `core/drawer` 를 쓴다. 손이 배운 거리가 같아야 한다.
 * `still` 이면 그림은 안 민다(아래에서 올라온 창은 옆으로 밀리면 이상하다).
 */
interface G { id: number; x0: number; y0: number; t0: number; on: boolean; from: HTMLElement }
export function useSwipeClose(close: () => void, on = true, still = false) {
  const g = useRef<G | null>(null), f = useRef(close); f.current = close
  if (!on) return {}
  const back = (el: HTMLElement) => { el.classList.add('ph-back'); el.style.translate = ''; window.setTimeout(() => el.classList.remove('ph-back'), 260) }
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (g.current || e.button !== 0 || e.pointerType === 'mouse' || !fromLeftEdge(e.clientX) || !e.currentTarget.contains(e.target as Node)) return
      g.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), on: false, from: e.target as HTMLElement }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const v = g.current, el = e.currentTarget; if (!v || v.id !== e.pointerId) return
      const dx = e.clientX - v.x0
      if (!v.on) {
        const k = lockOf(dx, e.clientY - v.y0); if (!k) return
        if (k === 'v' || dx < 0) { g.current = null; return }
        for (let p: HTMLElement | null = v.from; p && p !== el; p = p.parentElement) if (scrollableEats(p, 'r') && /auto|scroll/.test(getComputedStyle(p).overflowX)) { g.current = null; return }
        v.on = true; (document.activeElement as HTMLElement | null)?.blur?.()
        try { el.setPointerCapture(e.pointerId) } catch { /* 합성 이벤트 */ }
      }
      if (!still) el.style.translate = `${Math.max(0, dx)}px 0`
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const v = g.current, el = e.currentTarget; if (!v || v.id !== e.pointerId) return
      g.current = null; if (!v.on) return
      const dx = e.clientX - v.x0
      if (dx <= 0 || !swipeVerdict(dx, performance.now() - v.t0, window.innerWidth)) { back(el); return }
      if (still) { f.current(); return }
      el.classList.add('ph-back'); el.style.translate = '100% 0'
      window.setTimeout(() => { f.current(); requestAnimationFrame(() => { if (el.isConnected) back(el) }) }, 160)
    },
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => { const v = g.current; if (!v || v.id !== e.pointerId) return; g.current = null; if (v.on) back(e.currentTarget) }
  }
}
