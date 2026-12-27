import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEsc } from './esc'
import { useSwipeClose } from './swipeClose'

/**
 * PT · 폰에서 아래에서 올라오는 창 (2026-12-28 · 기획 `01_기획/2026-12-28_기획_폰-할일-다시-그리기.md`)
 *
 * 날짜 · 폴더 · 시각을 고르는 작은 메뉴(`Float`)는 누른 단추 옆에 떴다. 폰에서는 그 자리가 엄지에서 멀거나 손가락에 가려진다.
 * 그래서 폰(`SheetCtx`)이고 부르는 쪽이 `sheet` 로 제목을 준 메뉴만 이 창으로 선다. 맥은 그대로 누른 것 옆에 뜬다.
 * - 닫는 길은 넷이다: 어둠막 누르기 · 손잡이를 아래로 끌기 · 왼쪽 끝 쓸기(`ph-layer`) · ⎋. 스크롤이나 자판으로는 안 닫힌다.
 * - 뜰 때 밖의 글자 칸은 초점을 놓는다 — 자판이 반을 가린 채로는 고를 것이 안 보인다. 글을 적는 창은 제 칸에 `autoFocus` 를 준다.
 * - 메뉴의 클래스(`menu td-fold` …)는 본문이 그대로 물려받는다.
 */
export const SheetCtx = createContext(false)
export const useSheet = (): boolean => useContext(SheetCtx)
/** 이만큼 끌어내리면 닫힌다(px) */
const DOWN = 80

export function Sheet({ title, label, onClose, className = '', children }: { /** 비우면 손잡이도 제목도 없이 본문만 */ title?: string; label?: string; onClose: () => void; className?: string; children: ReactNode }) {
  useEsc(onClose); const edge = useSwipeClose(onClose, true, true), box = useRef<HTMLDivElement>(null), g = useRef<{ id: number; y: number } | null>(null)
  useEffect(() => { const e = document.activeElement as HTMLElement | null; if (e && e !== document.body && !box.current?.contains(e)) e.blur() }, [])
  const end = (dy: number) => { g.current = null; const b = box.current; if (!b) return; if (dy > DOWN) { onClose(); return } b.classList.add('back'); b.style.translate = ''; window.setTimeout(() => b.classList.remove('back'), 200) }
  return createPortal(<div className="shw ph-layer" {...edge} onMouseDown={(e) => e.stopPropagation()}>
    <div className="shd" onClick={onClose} />
    <div ref={box} className="sheet" role="dialog" aria-modal="true" aria-label={label ?? title}>
      {title ? <div className="sh-h" onPointerDown={(e) => { g.current = { id: e.pointerId, y: e.clientY }; try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 합성 이벤트 */ } }}
        onPointerMove={(e) => { if (g.current?.id === e.pointerId && box.current) box.current.style.translate = `0 ${Math.max(0, e.clientY - g.current.y)}px` }}
        onPointerUp={(e) => { if (g.current?.id === e.pointerId) end(e.clientY - g.current.y) }} onPointerCancel={() => end(0)}><i /><b>{title}</b></div> : null}
      <div className={`sh-b ${className}`}>{children}</div>
    </div>
  </div>, document.body)
}
