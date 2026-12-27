import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { escPush } from './esc'
import { Sheet, useSheet } from './Sheet'

/**
 * 떠 있는 것 — 팝업·메뉴를 **화면 맨 위(body)** 에 그린다 (2026-09-13 Dave: *«팝업이 짤리니깐»*).
 *
 * 🔴 **왜 제자리에 못 그리나**: 패널의 절(`.sec`)은 `overflow:hidden` 으로 자기 높이 안에서 자른다 —
 *    접었다 폈다 하는 칸이라 그래야 한다. 그런데 그 안에서 연 메뉴도 **같이 잘린다**.
 *    `z-index` 로는 못 푼다 — 잘림은 쌓임 순서가 아니라 **부모의 자르기**라서, 부모 밖으로 나가는 수밖에 없다.
 * ⚠ 그래서 좌표는 **열 때 한 번 재서 고정(fixed)** 으로 쓴다. 기준이 되던 칸이 스크롤되면 따라가지 않으므로,
 *    스크롤·크기 변화에는 **닫는다** — 엉뚱한 자리에 떠 있는 메뉴보다 닫힌 메뉴가 낫다.
 * ⚠ 화면 밖으로 나가지 않게 가장자리에서 접어 넣는다(오른쪽·아래를 넘으면 반대쪽으로 붙인다).
 */
export interface Anchor { x: number; y: number; right?: boolean; up?: boolean }

/** 단추 기준 좌표 — 아래로 펼치되, 아래가 좁으면 위로. `right` 면 오른쪽 끝을 맞춘다 */
export function anchorOf(el: HTMLElement, opt: { right?: boolean; gap?: number } = {}): Anchor {
  const r = el.getBoundingClientRect()
  const gap = opt.gap ?? 4
  const up = window.innerHeight - r.bottom < 200 && r.top > 200
  return { x: opt.right ? r.right : r.left, y: up ? r.top - gap : r.bottom + gap, right: opt.right, up }
}

interface FloatP { at: Anchor; onClose: () => void; children: ReactNode; className?: string; width?: number; /** 기준이 되는 것 — 주면 스크롤이 와도 이것이 제자리에 있는 동안은 안 닫는다 */ by?: HTMLElement | null; /** 글을 적는 창 — 스크롤이나 창 크기가 바뀌어도 안 닫는다(바깥을 누르거나 ⎋ 로만) */ keep?: boolean; /** PT · 폰에서는 이 제목을 달고 아래에서 올라온다(`Sheet.tsx`). 안 주면 폰에서도 누른 것 옆에 뜬다 */ sheet?: string }
export function Float(p: FloatP) {
  const on = useSheet()
  return on && p.sheet ? <Sheet title={p.sheet} onClose={p.onClose} className={p.className ?? 'menu'}>{p.children}</Sheet> : <Pop {...p} />
}
function Pop({ at, onClose, children, className = 'menu', width = 200, by, keep }: FloatP) {
  const [el] = useState(() => (typeof document === 'undefined' ? null : document.createElement('div')))
  useEffect(() => {
    if (!el) return
    document.body.appendChild(el)
    return () => { el.remove() }
  }, [el])
  const box = useRef<HTMLDivElement>(null)
  const by0 = useRef(by?.getBoundingClientRect()); const stay = () => { const a = by0.current, b = by?.isConnected ? by.getBoundingClientRect() : null; return !!a && !!b && Math.abs(a.top - b.top) < 3 && Math.abs(a.left - b.left) < 3 }; const stayRef = useRef(stay); stayRef.current = stay
  // 🔴 귀는 뜰 때 한 번만 붙인다 (2026-12-26) — 부르는 쪽이 그릴 때마다 새 함수를 주는데, 그때마다 떼었다 다음 틀에 붙이니 «문서 본문을 누르면
  //    메뉴가 안 닫혔다»: 누르는 순간 편집기가 초점을 받아 화면이 다시 그려지고, 바로 그 틈에 mousedown 이 지나갔다. 검사 `test/unified.mjs`
  const closeRef = useRef(onClose); closeRef.current = onClose
  useEffect(() => {
    // ⚠ 스크롤·리사이즈에는 닫는다 — 좌표를 열 때 고정했으므로 따라갈 수 없다
    // ⚠ 채팅의 자동 따라가기(O · data-autoscroll)가 만드는 scroll 로는 닫지 않는다 — 스트리밍 중에 연 트리 메뉴가 한 프레임 만에 사라졌다(실측)
    // 🔴 이 예외는 **scroll 에만** 건다 (2026-11-13) — 종전에는 mousedown 에도 걸려서, 채팅 본문(늘 data-autoscroll)을 눌러서는 어느 메뉴도 안 닫혔다
    // 🔴 **메뉴 자기 안의 scroll 로도 닫지 않는다** (2026-11-13 검토) — 화면보다 긴 메뉴(세션이 많은 세션 메뉴)는 안에서 스크롤하는데, 그 scroll 이 capture 로 여기까지 와서 메뉴를 닫았다
    // ⚠ 시간표처럼 자료가 바뀌며 저절로 조금 스크롤되는 칸(TS · 2026-12-25)은 `by` 를 준다 — 누른 칸이 그대로인데 메뉴만 사라졌다
    // ⚠ 메뉴 안을 눌렀는데 그 순간 그 조각이 문서에서 빠지면(글 칸의 네모 — 누르면 다시 그린다) React 는 «안» 인 줄 모른다. 처음 지나온 길로 가린다 (TD · 2026-12-26)
    const off = (e?: Event) => { const t = e?.target as Element | null; if (e?.type === 'mousedown' && box.current && e.composedPath().includes(box.current)) return; if (e?.type === 'scroll' && t && t !== (document as unknown as Element) && typeof t.closest === 'function' && (t.closest('[data-autoscroll]') || (box.current && box.current.contains(t)) || stayRef.current())) return; closeRef.current() }
    const offEsc = escPush(() => closeRef.current())
    if (!keep) { window.addEventListener('scroll', off, true); window.addEventListener('resize', off) }
    // 바깥을 누르면 닫힌다. ⚠ 여는 클릭이 그대로 이어져 바로 닫히지 않게 다음 틀에서 붙인다
    // 🔴 손가락은 따로 본다 (MA · 2026-12-10) — iPhone 은 누를 것이 없는 빈 곳을 만지면 mousedown 을 안 만들 수 있다. «취소» 줄을 뺐으니 빈 곳 누르기가 닫는 길이다.
    //    단추 위는 종전대로 mousedown 이 맡는다 — 여기서 먼저 닫으면 메뉴를 연 단추를 다시 눌렀을 때 닫혔다가 또 열린다.
    const offTouch = (e: PointerEvent) => { const t = e.target as Element | null; if (e.pointerType !== 'touch' || (t && box.current?.contains(t)) || t?.closest?.('button, a, input, textarea, select, label, [role="button"]')) return; closeRef.current() }
    const t = window.setTimeout(() => { window.addEventListener('mousedown', off); window.addEventListener('pointerdown', offTouch) }, 0)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('scroll', off, true); window.removeEventListener('resize', off)
      offEsc(); window.removeEventListener('mousedown', off); window.removeEventListener('pointerdown', offTouch)
    }
  }, [])
  // 🔴 **긴 메뉴는 위로 밀어 올린다** (M-3 · 2026-09-19 — 트리 메뉴에 «파일 복사» 가 붙자 아래로 잘렸다). 그린 뒤 높이를 재서
  //    바닥을 넘으면 그만큼 올리고, 그래도 화면보다 크면 안에서 스크롤한다. 좌표는 여는 순간 고정이므로 한 번만 잰다.
  const [lift, setLift] = useState(0)
  // UN · 칸을 왼쪽에도 놓을 수 있어서(칸 순서 · 폴더 아래 파일), 오른쪽 끝에 맞춘 메뉴가 화면 왼쪽 밖으로 나갈 수 있다 — 너비로 먼저 막고, 글이 길어 더 넓어진 만큼은 재서 민다
  const [slide, setSlide] = useState(0)
  // ⚠ useEffect 라야 한다 — 포털 그릇은 위의 useEffect 가 body 에 붙이므로, layout effect 시점엔 아직 문서 밖이라 크기가 0 이다
  useEffect(() => { setLift(0); setSlide(0); const b = box.current; if (!b) return; const r = b.getBoundingClientRect(); const over = r.bottom - (window.innerHeight - 8); if (over > 0) setLift(Math.min(over, Math.max(0, r.top - 8))); setSlide(r.left < 8 ? 8 - r.left : r.right > window.innerWidth - 8 ? Math.max(8 - r.left, window.innerWidth - 8 - r.right) : 0) }, [at.x, at.y, at.up])
  if (!el) return null
  // 🔴 **메뉴 자리는 창 끌기 영역에서 뺀다** (FD · 2026-12-10 Dave 맥북: «새 주제» 의 Claude·Codex 가 안 눌리고, 누른 채 끌면 창이 움직였다).
  //    맥 앱은 끌기 영역을 쌓임 순서(z-index)와 상관없이 자리로만 셈한다 — 위에 떠 있어도 no-drag 가 없으면 macOS 가 클릭을 먼저 가져간다.
  //    머리줄 단추의 no-drag(`.app.desktop .hdr button`)는 body 에 그리는 이 메뉴에 안 닿는다. 검사 `test/float-drag.mjs`
  const style: React.CSSProperties & { WebkitAppRegion?: 'no-drag' } = { WebkitAppRegion: 'no-drag', position: 'fixed', zIndex: 'var(--z-menu)', minWidth: width, maxWidth: `min(${Math.max(320, width)}px, 92vw)`, maxHeight: 'calc(100vh - 16px)', overflowY: 'auto' }
  if (at.right) style.right = Math.min(Math.max(8, window.innerWidth - at.x), Math.max(8, window.innerWidth - width - 8)) - slide
  else style.left = Math.min(at.x, Math.max(8, window.innerWidth - width - 8)) + slide
  if (at.up) style.bottom = Math.max(8, window.innerHeight - at.y)
  else style.top = Math.max(8, Math.min(at.y, Math.max(8, window.innerHeight - 80)) - lift)
  return createPortal(
    <div ref={box} className={className} style={style} onMouseDown={(e) => e.stopPropagation()}>{children}</div>,
    el
  )
}
