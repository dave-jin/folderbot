import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { findChips } from '../core/chipFind'
import { moveChip } from '../core/chipMove'
import { putChips, type Span } from '../core/attachPlace'
import { CLIP_MIME, decodeClip, encodeClip, planPaste, type ClipChip } from '../core/chipClip'
import { hide as hidePreview, hoverable, type Target } from './previews'

/**
 * 입력창 — **글 속에 칩이 선다** (2026-09-15 Dave: «칩이 채팅 창 안으로 들어가야 해», Rondo 입력창과 같은 꼴).
 *
 * 🔴 **모델은 그대로 글자열이다.** 첨부는 글 속 `@이름` 토큰이고, 이 칸은 그 토큰을 **칩으로 그릴 뿐**이다.
 *    보내기·슬래시·@ 고르기·캐럿 계산은 종전 textarea 시절의 `text`·`caret` 를 그대로 쓴다 — 그래서 이 파일이 하는 일은
 *    «DOM ↔ 글자열» 왕복 둘뿐이다: `serialize`(DOM → 글) 와 `render`(글 → DOM).
 * ⚠ CodeMirror 를 안 쓴 이유 — 번들 계약(«편집기는 지연 로드, 본체에 CodeMirror 를 섞지 않는다»). 입력창은 첫 화면에
 *    있어야 하므로 contenteditable 로 직접 한다. 평평한 구조(글자 · <br> · 칩)만 허용해 왕복을 단순하게 지킨다.
 * ⚠ **한글 조합 중에는 DOM 을 다시 그리지 않는다** — 조합 중에 노드를 갈아끼우면 IME 가 끊겨 «안녕» 이 «ㅇ» 으로 남는다.
 *    조합이 끝난 뒤 한 번 맞춘다.
 * ⚠ 칩은 `contenteditable=false` 라 ⌫ 한 번에 통째로 지워진다(크롬이 원자로 다룬다). × 단추는 없다.
 */
/**
 * `preview` · `thumb` (DX · 2026-11-29 Dave: *«채팅 창에서 첨부 이미지 박스를 자유롭게 이동시키거나 마우스 오버 미리보기 기능이 많이 취약한데»*).
 *  - `preview` 가 있으면 칩에 마우스를 올렸을 때 답 속 파일 칩과 **같은 카드**(`previews.hoverable`)가 뜬다. 종전에는 브라우저 말풍선(경로 글자)뿐이었다.
 *  - `thumb` 는 칩 머리의 작은 그림 — 그림 첨부는 아이콘 대신 그 그림이 선다.
 */
export interface ChipInfo { /** AP2 · 이름 대신 보일 말 — 그림은 «이미지 #1» */ label?: string; abs: string; dir?: boolean; folder?: string; busy?: boolean; icon: ReactNode; preview?: Target; thumb?: string }
/** DX · 끌고 있는 칩 — 다른 데서 온 끌기(파일·트리)와 가른다 */
const CHIP_MIME = 'application/x-fb-chip'
export interface InlineInputHandle {
  focus: () => void; setSelection: (pos: number) => void; el: () => HTMLDivElement | null
  /** AP2 · 칩을 글 속에 세운다. 자리를 안 주면 커서(고른 글이 있으면 그 글을 갈아 끼움), 커서를 둔 적이 없으면 글 끝 */
  insert: (names: string[], at?: Span | null, focus?: boolean) => void
  /** AP2 · 바깥 파일을 끄는 동안 — 놓일 자리에 커서를 세우고 그 자리를 돌려준다. 칸 밖이면 가까운 줄로 당긴다 */
  aim: (x: number, y: number) => Span | null
  unaim: () => void
}
interface Props {
  value: string
  chips: Record<string, ChipInfo>
  placeholder?: string
  className?: string
  onChange: (text: string, caret: number) => void
  onCaret: (caret: number) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>) => void
  onFocus?: () => void
  onBlur?: () => void
  onChipClick?: (name: string) => void
  /** DY · 붙여 넣은 칩 중 이 칸이 모르는 것 — 첨부로 들인다(잘라낸 뒤·다른 세션·다른 봇에서 온 칩) */
  onAdopt?: (chips: ClipChip[]) => void
}


const BLOCK = new Set(['DIV', 'P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TR', 'UL', 'OL'])
/**
 * DOM → 글. 평소에는 평평하다: 글자 · <br>(줄바꿈) · 칩(`@이름`). 맨 끝의 <br> 은 크롬이 두는 자리표라 셈하지 않는다.
 * 🔴 **BM-1 · 낯선 요소 속 줄바꿈을 살린다** (2026-10-07 Dave · IMG_2304). 붙여넣기·폰 키보드가 줄을 `<div>`·`<p>` 로 나누거나
 *    `<span>…<br>…</span>` 로 감싸 넣으면, 종전에는 그 요소의 `textContent` 만 이어 붙여 **줄바꿈이 통째로 사라진 채 보내졌다**
 *    (실제로 «정리:• 크진 않지만 …• 이번 행사의 …» 가 한 줄로 저장됐다). 이제 안까지 내려가며 블록은 줄로, <br> 은 줄바꿈으로 센다.
 *    목록 칸(<li>)은 마크다운 목록(`- `)으로 남긴다. 화면은 다음 그리기(`render`)에서 다시 평평해진다.
 */
export function serialize(el: HTMLElement): string {
  let out = ''
  let pendingNL = false
  const put = (s: string) => { if (!s) return; if (pendingNL) { if (!out.endsWith('\n')) out += '\n'; pendingNL = false } out += s }
  const walk = (parent: Node, top: boolean) => {
    const kids = Array.from(parent.childNodes)
    kids.forEach((n, i) => {
      if (n.nodeType === Node.TEXT_NODE) { put(n.textContent ?? ''); return }
      if (!(n instanceof HTMLElement)) return
      if (n.dataset.chip !== undefined) { put(`@${n.dataset.chip}`); return }
      if (n.tagName === 'BR') {
        // 맨 끝 <br> 은 자리표 — 맨 위에서는 늘, 블록 안에서는 앞에 글이 있을 때
        if (i === kids.length - 1 && (top || i > 0)) return
        pendingNL = false; out += '\n'; return
      }
      if (BLOCK.has(n.tagName)) {
        if (out && !out.endsWith('\n')) out += '\n'
        pendingNL = false
        if (n.tagName === 'LI') out += n.parentElement?.tagName === 'OL' ? `${Array.from(n.parentElement.children).indexOf(n) + 1}. ` : '- '
        walk(n, false)
        pendingNL = true
        return
      }
      walk(n, false)   // <span>·<b> 같은 글 속 요소 — 안의 글과 줄바꿈을 그대로
    })
  }
  walk(el, true)
  return out
}

/**
 * 캐럿의 글자열 자리.
 * 🔴 **TP-1 · `serialize` 와 같은 셈으로 센다** (2026-12-08 Dave: «입력 후 커서 위치가 어그러지는 등»).
 *    종전에는 맨 위 노드만 훑어서 ① 캐럿이 `<span>`·`<div>` 로 감싼 글 안에 있으면 그 요소의 **맨 앞**으로 셌고
 *    ② 칸 자체를 가리키는 오프셋 0(첫 칩 앞)은 **글 끝**으로 셌다. iPhone 키보드·받아쓰기·붙여넣기가 글을 감싸 넣으면
 *    다음 그리기에서 커서가 엉뚱한 자리로 튀었다. 이제 칸 머리부터 캐럿까지를 떼어 `serialize` 로 센다 — 두 셈이 어긋날 수 없다.
 *    끝의 `<br>` 은 serialize 가 자리표로 보고 빼므로, 뒤에 표지 한 자를 붙여 세고 뺀다.
 */
function caretOf(el: HTMLElement): number {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) return serialize(el).length
  const r = sel.getRangeAt(0)
  if (!el.contains(r.startContainer)) return serialize(el).length
  const head = document.createRange(); head.setStart(el, 0); head.setEnd(r.startContainer, r.startOffset)
  const box = document.createElement('div'); box.appendChild(head.cloneContents())
  // 표지는 가장 안쪽 마지막 요소 안에 둔다 — 블록 뒤에 두면 serialize 가 줄바꿈을 하나 더 센다
  let host: Node = box
  while (host.lastChild instanceof HTMLElement && host.lastChild.dataset.chip === undefined && host.lastChild.tagName !== 'BR') host = host.lastChild
  host.appendChild(document.createTextNode('\u0001'))
  return serialize(box).length - 1
}

/** 노드 길이 — 글자열에서 몇 자인가(칩은 `@이름`) */
const lenOf = (n: Node): number => n.nodeType === Node.TEXT_NODE ? (n.textContent ?? '').length : n instanceof HTMLElement && n.dataset.chip !== undefined ? n.dataset.chip.length + 1 : n instanceof HTMLElement && n.tagName === 'BR' ? 1 : (n.textContent ?? '').length
/** (노드, 오프셋) → 글자열 자리. DX · 끌어 놓을 자리 계산용 — 칸 자체(`el`)를 가리키는 오프셋 0 도 바르게 센다 */
export function posOf(el: HTMLElement, node: Node, off: number): number {
  const kids = Array.from(el.childNodes)
  if (node === el) return kids.slice(0, off).reduce((p, n) => p + lenOf(n), 0)
  let p = 0
  for (const n of kids) {
    if (n === node || n.contains(node)) return p + (n.nodeType === Node.TEXT_NODE ? off : 0)
    p += lenOf(n)
  }
  return p
}

function placeCaret(el: HTMLElement, pos: number): void {
  const sel = window.getSelection(); if (!sel) return
  const range = document.createRange()
  let left = pos
  const kids = Array.from(el.childNodes)
  for (const n of kids) {
    const len = n.nodeType === Node.TEXT_NODE ? (n.textContent ?? '').length : n instanceof HTMLElement && n.dataset.chip !== undefined ? n.dataset.chip.length + 1 : n instanceof HTMLElement && n.tagName === 'BR' ? 1 : (n.textContent ?? '').length
    if (left <= len) {
      if (n.nodeType === Node.TEXT_NODE) { range.setStart(n, left); range.collapse(true); sel.removeAllRanges(); sel.addRange(range); return }
      // 칩·<br> 안에는 못 들어간다 — 앞(0)이면 그 앞, 아니면 그 뒤
      const idx = kids.indexOf(n) + (left === 0 ? 0 : 1)
      range.setStart(el, idx); range.collapse(true); sel.removeAllRanges(); sel.addRange(range); return
    }
    left -= len
  }
  range.selectNodeContents(el); range.collapse(false); sel.removeAllRanges(); sel.addRange(range)
}

/**
 * 🔴 **우리가 놓은 커서는 브라우저가 따라 굴려 주지 않는다** (2026-11-15 Dave: «붙여넣기 등을 했을때 커서 위치가 화면에 제대로 표시되지 않거나»).
 *    글자를 치면 크롬이 커서를 보이는 자리로 굴리지만, `placeCaret` 로 놓은 selection 은 그대로 둔다 — 그래서 긴 글을 붙여 넣거나
 *    긴 글의 끝에서 ⇧⏎ 를 누르면 입력칸은 맨 위에 머물고 커서는 칸 아래 안 보이는 곳에 있었다(실측 `test/caret-scroll.mjs` K1 · K2 · K10).
 *    커서 줄이 칸 밖이면 그만큼만 굴린다. 이미 보이면 손대지 않는다(가운데를 고칠 때 칸이 튀지 않게).
 * ⚠ 접힌 범위는 줄 머리 · 빈 줄에서 자리가 안 나올 때가 있다 — 그때는 바로 뒤 글자나 요소(<br> · 칩)의 자리를 쓰고, 뒤에 아무것도 없으면 글의 끝이다.
 */
function revealCaret(el: HTMLElement): void {
  if (el.scrollHeight <= el.clientHeight + 1) return
  const sel = window.getSelection(); if (!sel || !sel.rangeCount) return
  const r = sel.getRangeAt(0); if (!el.contains(r.startContainer)) return
  let rect: DOMRect | undefined = Array.from(r.getClientRects()).find((x) => x.height > 0)
  if (!rect) {
    const n = r.startContainer, off = r.startOffset
    if (n.nodeType === Node.TEXT_NODE && off < (n.textContent ?? '').length) { const rr = document.createRange(); rr.setStart(n, off); rr.setEnd(n, off + 1); rect = Array.from(rr.getClientRects()).find((x) => x.height > 0) }
    if (!rect) { const next = n.nodeType === Node.TEXT_NODE ? n.nextSibling : n.childNodes[off]; if (next instanceof HTMLElement) rect = next.getBoundingClientRect() }
  }
  if (!rect || !rect.height) { el.scrollTop = el.scrollHeight; return }
  const box = el.getBoundingClientRect(), pad = 2
  if (rect.bottom > box.bottom - pad) el.scrollTop += rect.bottom - (box.bottom - pad)
  else if (rect.top < box.top + pad) el.scrollTop -= box.top + pad - rect.top
}

/** AP2 · 접힌 범위의 화면 자리 — 빈 칸 · 줄 머리 · 칩 옆처럼 크롬이 자리를 안 주는 곳은 옆 글자나 칩에서 얻는다 */
function caretRect(el: HTMLElement, r: Range): { x: number; top: number; h: number } {
  const own = Array.from(r.getClientRects()).find((q) => q.height > 0); if (own) return { x: own.left, top: own.top, h: own.height }
  const n = r.startContainer, off = r.startOffset, kid = (i: number) => el.childNodes[i] as ChildNode | undefined
  const side = (c: Node | undefined, end: boolean) => {
    if (!c) return null
    const q = document.createRange(); q.selectNodeContents(c); const l = (c instanceof HTMLElement ? [c.getBoundingClientRect()] : Array.from(q.getClientRects())).filter((v) => v.height > 0), b = end ? l[l.length - 1] : l[0]
    return b ? { x: end ? b.right : b.left, top: b.top, h: b.height } : null
  }
  const hit = n === el ? side(kid(off), false) ?? side(kid(off - 1), true) : side(n, off > 0); if (hit) return hit
  const b = el.getBoundingClientRect(), cs = getComputedStyle(el); return { x: b.left + parseFloat(cs.paddingLeft), top: b.top + parseFloat(cs.paddingTop), h: parseFloat(cs.lineHeight) || 20 }
}

/** 글 → 자식 목록(구조 비교용). `@이름` 이 칩 목록에 있으면 칩, 아니면 글자 그대로 */
function tokens(value: string, chips: Record<string, ChipInfo>): { t: 'text' | 'chip'; s: string }[] {
  const out: { t: 'text' | 'chip'; s: string }[] = []
  let last = 0
  // CB · 이름은 칩 목록과 맞춰 찾는다 — 공백이 든 이름도 칩이 된다(`core/chipFind`)
  for (const h of findChips(value, Object.keys(chips))) {
    if (h.index > last) out.push({ t: 'text', s: value.slice(last, h.index) })
    out.push({ t: 'chip', s: h.name }); last = h.end
  }
  if (last < value.length) out.push({ t: 'text', s: value.slice(last) })
  return out
}
function structure(el: HTMLElement): { t: 'text' | 'chip'; s: string }[] {
  const out: { t: 'text' | 'chip'; s: string }[] = []
  for (const n of Array.from(el.childNodes)) {
    if (n instanceof HTMLElement && n.dataset.chip !== undefined) out.push({ t: 'chip', s: n.dataset.chip })
    else {
      const s = n instanceof HTMLElement && n.tagName === 'BR' ? '\n' : (n.textContent ?? '')
      const prev = out[out.length - 1]
      if (prev && prev.t === 'text') prev.s += s; else out.push({ t: 'text', s })
    }
  }
  // 맨 끝의 자리표 <br>
  const last = out[out.length - 1]; if (last && last.t === 'text' && last.s.endsWith('\n') && !serializeEndsNL(el)) last.s = last.s.slice(0, -1)
  return out.filter((x) => x.s.length)
}
function serializeEndsNL(el: HTMLElement): boolean { return serialize(el).endsWith('\n') }
/**
 * 🔴 **끝 줄바꿈에는 자리표 `<br>` 이 있어야 보인다** (I-1 · 2026-09-19 실측 `test/repro-enter.mjs`).
 *    pre-wrap 에서 텍스트 끝의 `\n` 은 **줄로 그려지지 않는다** — 그래서 ⇧⏎ 한 번은 값에만 남고 화면은 그대로였고,
 *    이어서 글자를 치면 크롬이 그 `\n` 을 흡수해 **줄바꿈이 사라졌다**(«두 번 눌러야 줄이 바뀐다» 의 실체 — IME 가 아니다).
 *    `render()` 는 «구조가 같으면 손대지 않는다» 라 자리표를 못 붙였다. 그래서 자리표는 **여기 한 곳**에서 맞춘다 —
 *    끝이 `\n` 이면 `<br>` 을 두고, 아니면 남은 자리표를 뗀다(크롬이 스스로 둔 자리표는 serialize 가 이미 셈하지 않는다).
 */
export function ensureTail(el: HTMLElement): void {
  const kids = Array.from(el.childNodes)
  const last = kids[kids.length - 1]
  const lastIsBr = !!last && last.nodeName === 'BR'
  const body = lastIsBr ? kids[kids.length - 2] : last
  const endsNL = !!body && body.nodeType === Node.TEXT_NODE && (body.textContent ?? '').endsWith('\n')
  if (endsNL && !lastIsBr) el.appendChild(document.createElement('br'))
  else if (!endsNL && lastIsBr && kids.length > 1 && body && body.nodeType === Node.TEXT_NODE) last.remove()
}
const same = (a: { t: string; s: string }[], b: { t: string; s: string }[]) => a.length === b.length && a.every((x, i) => x.t === b[i].t && x.s === b[i].s)

export const InlineInput = forwardRef<InlineInputHandle, Props>(function InlineInput({ value, chips, placeholder, className, onChange, onCaret, onKeyDown, onFocus, onBlur, onChipClick, onAdopt }, ref) {
  const el = useRef<HTMLDivElement>(null)
  const composing = useRef(false)
  /**
   * 🔴 **TP-1 · 내가 방금 올려 보낸 값** (2026-12-08 Dave: «모바일에서 채팅 입력시 … 자모분리가 간헐적으로 일어나거나»).
   *    iPhone(과 맥 Safari)의 한국어 키보드는 조합 신호(compositionstart/end)를 **보내지 않는다**(WebKit 274700) — 그래서
   *    아래 `composing` 보호는 아이폰에서 한 번도 켜지지 않았고, 글자마다 `input → onChange → setText → render` 가 돌았다.
   *    render 는 «구조가 같으면 손대지 않는다» 였지만 그 자리에서도 끝 자리표(`ensureTail`)를 떼고 붙였고, 키보드·받아쓰기가
   *    글을 `<span>`·`<div>` 로 감싸 넣으면 구조가 «다르다» 로 보여 칸 전체를 다시 그렸다. 키보드가 쥐고 있던 음절이 끊겨
   *    자모가 갈라지고, 글자가 두 번 들어가고, 커서가 튀었다. 이제 **돌아온 값이 내가 보낸 그대로면 DOM 을 건드리지 않는다.**
   *    다시 그리기는 값이 바깥에서 바뀌었을 때(고르개·초안·보내고 비우기)만 한다.
   */
  const lastEmitted = useRef<string | null>(null)
  const roots = useRef<Map<HTMLElement, Root>>(new Map())
  const latest = useRef({ value, chips, onChange, onCaret, onChipClick, onAdopt }); latest.current = { value, chips, onChange, onCaret, onChipClick, onAdopt }

  useImperativeHandle(ref, () => ({
    focus: () => el.current?.focus({ preventScroll: true }),   // P-4 · Safari 가 포커스 때 문서를 밀지 않게
    setSelection: (pos) => { const e = el.current; if (!e) return; e.focus({ preventScroll: true }); placeCaret(e, pos); revealCaret(e); last.current = { s: pos, e: pos } },
    el: () => el.current,
    insert: (names, at, focus = true) => {
      const e = el.current; if (!e || !names.length) return
      // 지금 글 = 화면에 있는 글. 같은 틱에 두 번 부르면(연달아 붙이기) 아직 안 그려진 앞의 것 위에 얹는다
      const live = selSpan() ?? (document.activeElement === e ? ((p) => ({ s: p, e: p }))(caretOf(e)) : null)
      const now = pendingVal.current ?? (latest.current.value === lastEmitted.current ? serialize(e) : latest.current.value)
      const spot = at ?? (pendingVal.current !== null && wantCaret.current !== null ? { s: wantCaret.current, e: wantCaret.current } : live ?? last.current ?? { s: now.length, e: now.length })
      const r = putChips(now, names, spot)
      composing.current = false   // 조합이 덜 끝난 채 칩이 들어오면 조합 끝의 되읽기가 칩을 지운다
      pendingVal.current = r.text; wantCaret.current = r.caret; last.current = { s: r.caret, e: r.caret }; reveal.current = true
      if (focus) e.focus({ preventScroll: true })
      latest.current.onChange(r.text, r.caret)
    },
    aim: (x, y) => {
      const e = el.current; if (!e) return null
      const b = e.getBoundingClientRect(), at = posAtPoint(Math.min(Math.max(x, b.left + 1), b.right - 1), Math.min(Math.max(y, b.top + 3), b.bottom - 3)); if (!at) return null
      showDrop(at.range); return { s: at.pos, e: at.pos }
    },
    unaim: () => hideDrop()
  }), [])
  /** AP2 · 마지막으로 커서가 있던 자리 — 파일 고르기 창이나 썸네일을 누르느라 칸을 떠나도 그 자리에 붙는다. 글이 바깥에서 바뀌면 잊는다 */
  const last = useRef<Span | null>(null)
  const pendingVal = useRef<string | null>(null)
  const reveal = useRef(false)
  const bar = useRef<HTMLDivElement | null>(null)
  /** 놓일 자리의 커서 — 글(contenteditable) 안에 넣으면 글이 되므로 화면 맨 위에 따로 세운다 */
  const showDrop = (r: Range) => {
    const e = el.current; if (!e) return
    if (!bar.current) { bar.current = document.createElement('div'); bar.current.className = 'dropcaret'; bar.current.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar.current) }
    const q = caretRect(e, r), st = bar.current.style; st.display = 'block'; st.left = `${Math.round(q.x) - 1}px`; st.top = `${q.top}px`; st.height = `${q.h}px`
  }
  const hideDrop = () => { if (bar.current) bar.current.style.display = 'none' }
  useEffect(() => () => { bar.current?.remove(); bar.current = null }, [])

  /** 글 → DOM. 구조가 이미 같으면 손대지 않는다(캐럿·IME 보호) */
  const render = () => {
    const e = el.current; if (!e || composing.current) return
    const want = tokens(latest.current.value, latest.current.chips)
    const domChips = Array.from(e.querySelectorAll<HTMLElement>('[data-chip]'))
    const chipsChanged = domChips.some((c) => { const info = latest.current.chips[c.dataset.chip ?? '']; return !info || c.dataset.busy !== (info.busy ? '1' : '') || (c.dataset.th ?? '') !== (info.thumb ?? '') || (c.dataset.lb ?? '') !== (info.label ?? '') })
    // TP-1 · 내가 보낸 값이 그대로 돌아왔고 칩도 그대로면 끝 — 자리표도 떼지 않는다(지우기 다음 넣기 사이에 옆 노드가 바뀌면 키보드가 낡은 자리에 쓴다).
    //   끝이 줄바꿈인데 자리표가 없을 때만 붙인다(그래야 빈 끝 줄이 보인다) — 붙이기는 커서 옆 노드를 바꾸지 않는다
    if (!chipsChanged && latest.current.value === lastEmitted.current && domChips.length === want.filter((t) => t.t === 'chip').length) {
      const last = e.lastChild
      if (last && last.nodeType === Node.TEXT_NODE && (last.textContent ?? '').endsWith('\n')) e.appendChild(document.createElement('br'))
      return
    }
    if (!chipsChanged && same(structure(e), want)) { e.dataset.value = latest.current.value; ensureTail(e); return }
    const want2 = wantCaret.current; wantCaret.current = null; pendingVal.current = null
    if (want2 === null && latest.current.value !== lastEmitted.current && latest.current.value !== e.dataset.value) last.current = null
    const pos = want2 ?? (document.activeElement === e ? caretOf(e) : -1)
    // 마우스가 올라간 칩을 갈아끼우면 그 칩의 미리보기 카드가 주인을 잃고 남는다 — 먼저 닫는다
    if (Array.from(e.querySelectorAll('[data-chip]')).some((c) => c.matches(':hover'))) hidePreview()
    for (const r of roots.current.values()) r.unmount(); roots.current.clear()
    e.replaceChildren()
    for (const t of want) {
      if (t.t === 'text') { e.appendChild(document.createTextNode(t.s)); continue }
      const info = latest.current.chips[t.s]
      const span = document.createElement('span')
      span.className = `ichip ${info.dir ? 'dir' : ''} ${info.busy ? 'busy' : ''}`
      span.contentEditable = 'false'; span.dataset.chip = t.s; span.dataset.busy = info.busy ? '1' : ''; span.dataset.th = info.thumb ?? ''; span.dataset.lb = info.label ?? ''
      // 미리보기 카드가 있으면 브라우저 말풍선(경로)은 뺀다 — 둘이 겹쳐 떴다
      if (info.preview) hoverable(span, info.preview); else span.title = info.abs
      span.onclick = () => latest.current.onChipClick?.(t.s)
      // 🔴 DX · 칩을 끌어 글 속 다른 자리로 옮긴다. 순서(같은 이름이 둘이면 몇 번째인가)를 실어 보낸다
      span.draggable = true
      span.ondragstart = (ev) => {
        if (!ev.dataTransfer) return
        const i = Array.from(e.querySelectorAll('[data-chip]')).filter((c) => (c as HTMLElement).dataset.chip === t.s).indexOf(span)
        ev.dataTransfer.setData(CHIP_MIME, JSON.stringify({ name: t.s, i }))
        ev.dataTransfer.effectAllowed = 'move'
        span.classList.add('dragging')
      }
      span.ondragend = () => { span.classList.remove('dragging'); e.classList.remove('chipdrop'); hideDrop() }
      const root = createRoot(span); roots.current.set(span, root)
      root.render(<>{info.busy && !info.thumb ? <span className="spin" /> : info.thumb ? <img className="ith" src={info.thumb} alt="" draggable={false} /> : info.icon}<span className="nm">{info.label ?? t.s}{info.dir ? '/' : ''}</span>{info.folder ? <span className="fb">{info.folder}</span> : null}{info.busy && info.thumb ? <span className="spin" /> : null}</>)
      e.appendChild(span)
    }
    // 끝이 줄바꿈이거나 칩이면 크롬이 빈 줄·뒤 자리를 안 그린다 — 자리표 <br>
    const lastKid = e.lastChild
    if (!lastKid || (lastKid.nodeType === Node.TEXT_NODE && (lastKid.textContent ?? '').endsWith('\n'))) e.appendChild(document.createElement('br'))
    e.dataset.value = latest.current.value
    if (pos >= 0) placeCaret(e, Math.min(pos, latest.current.value.length))
    if (reveal.current) { reveal.current = false; revealCaret(e) }
  }
  useEffect(render, [value, chips])
  /*
   * BM-1 · 폰 키보드의 줄 넣기도 우리가 넣는다 — 한글 조합 중에 누른 ⏎ 는 keydown 이 IME 몫이라 아래 onKeyDown 을 지나쳐
   *    브라우저가 `<div>` 를 만든다(insertParagraph). 그 길을 `\n` 하나로 바꾼다. 조합 중이면 확정 뒤에 넣는다.
   */
  useEffect(() => {
    const e = el.current; if (!e) return
    const f = (ev: InputEvent) => {
      if (ev.inputType !== 'insertParagraph' && ev.inputType !== 'insertLineBreak') return
      ev.preventDefault()
      if (composing.current) nlAfterCompose.current = true; else insertText('\n')
    }
    e.addEventListener('beforeinput', f)
    return () => e.removeEventListener('beforeinput', f)
  })
  useEffect(() => () => { for (const r of roots.current.values()) r.unmount() }, [])

  /** DX · 칩을 옮긴 뒤 다시 그릴 때 둘 캐럿 — 옮긴 칩 바로 뒤 */
  const wantCaret = useRef<number | null>(null)
  /** 화면 좌표 → 글자열 자리. 칩 위면 칩의 앞·뒤 중 가까운 쪽 */
  const posAtPoint = (x: number, y: number): { pos: number; range: Range } | null => {
    const e = el.current; if (!e) return null
    const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null }
    let range: Range | null = document.caretRangeFromPoint?.(x, y) ?? null
    if (!range && d.caretPositionFromPoint) { const cp = d.caretPositionFromPoint(x, y); if (cp) { range = document.createRange(); range.setStart(cp.offsetNode, cp.offset) } }
    if (!range || !e.contains(range.startContainer)) {
      // 칸 안의 빈 곳(마지막 줄 뒤 등)에 놓으면 끝
      range = document.createRange(); range.selectNodeContents(e); range.collapse(false)
    }
    const host = (range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement)?.closest('[data-chip]')
    if (host && e.contains(host)) {
      const r = host.getBoundingClientRect(); const idx = Array.from(e.childNodes).indexOf(host as ChildNode)
      range = document.createRange(); range.setStart(e, idx + (x > r.left + r.width / 2 ? 1 : 0)); range.collapse(true)
    }
    return { pos: posOf(e, range.startContainer, range.startOffset), range }
  }
  /**
   * DY · 고른 자리(글자열 [시작, 끝)). 칩은 통째로만 고를 수 있다 — 끝이 칩 안에 걸리면 그 칩 끝까지, 시작이 걸리면 그 칩 앞부터.
   *    칸 밖이거나 비어 있으면 null(브라우저 기본에 맡긴다).
   */
  const selSpan = (): { s: number; e: number } | null => {
    const e = el.current; const sel = window.getSelection(); if (!e || !sel || !sel.rangeCount) return null
    const r = sel.getRangeAt(0); if (r.collapsed || !e.contains(r.startContainer) || !e.contains(r.endContainer)) return null
    const chipOf = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest('[data-chip]') as HTMLElement | null
    const sc = chipOf(r.startContainer); const ec = chipOf(r.endContainer)
    const s = sc && e.contains(sc) ? posOf(e, sc, 0) : posOf(e, r.startContainer, r.startOffset)
    const en = ec && e.contains(ec) ? posOf(e, ec, 0) + lenOf(ec) : posOf(e, r.endContainer, r.endOffset)
    return en > s ? { s, e: en } : null
  }
  const known = () => Object.fromEntries(Object.entries(latest.current.chips).map(([n, c]) => [n, { abs: c.abs, dir: c.dir, busy: c.busy }]))
  /** 복사·잘라내기 — 우리 칸끼리는 칩 정보까지, 바깥에는 칩 자리에 경로 */
  const toClipboard = (ev: React.ClipboardEvent<HTMLDivElement>, cut: boolean) => {
    const at = selSpan(); if (!at) return
    const v = latest.current.value
    const { plain, data } = encodeClip(v.slice(at.s, at.e), known())
    ev.preventDefault()
    ev.clipboardData.setData('text/plain', plain)
    ev.clipboardData.setData(CLIP_MIME, JSON.stringify(data))
    if (!cut) return
    wantCaret.current = at.s
    latest.current.onChange(v.slice(0, at.s) + v.slice(at.e), at.s)
  }
  const emit = () => { const e = el.current; if (!e) return; const t = serialize(e); e.dataset.value = t; lastEmitted.current = t; const c = caretOf(e); last.current = { s: c, e: c }; latest.current.onChange(t, c) }
  const insertText = (s: string) => {
    const e = el.current; if (!e) return
    const sel = window.getSelection(); if (!sel || !sel.rangeCount || !e.contains(sel.getRangeAt(0).startContainer)) { e.focus(); placeCaret(e, serialize(e).length) }
    const r = window.getSelection()!.getRangeAt(0); r.deleteContents()
    const pos = caretOf(e)
    const node = document.createTextNode(s); r.insertNode(node)
    // ⚠ 글자 노드 한가운데 넣으면 크롬이 노드를 **셋으로 쪼갠다**(«abc» · «\n» · «») — 빈 꼬리가 남아 끝 판정이 틀렸다(실측).
    //   합친 뒤 자리표를 맞추고 캐럿은 글자 수로 다시 놓는다 (I-1)
    e.normalize()
    ensureTail(e)   // ⇧⏎ 로 끝에 넣은 줄바꿈이 **그 자리에서** 보이게
    placeCaret(e, pos + s.length)
    revealCaret(e)   // 붙여 넣은 글 · 넣은 줄의 끝이 칸 밖이면 거기까지 굴린다
    emit()
  }
  /**
   * 조합 중의 ⇧⏎ (I-1) — 크롬은 keydown 을 `isComposing` 으로 IME 에 넘기고 조합만 확정한다(줄은 안 넣는다).
   * 그래서 «한 번 더» 눌러야 했다. 키를 기억해 두었다가 `compositionend` 에서 줄을 넣는다 — 한 번에 «확정 + 줄».
   * ⚠ Safari 는 순서가 반대다(compositionend → keydown, isComposing=false) — 그쪽은 아래 onKeyDown 이 그대로 처리한다.
   */
  const nlAfterCompose = useRef(false)

  return <div ref={el} className={`cin ${className ?? ''}`} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true"
    // TP-1 · iOS 자동 수정·첫 글자 대문자는 키보드가 쓴 글을 뒤늦게 바꿔 넣는다(insertReplacementText) — «원치 않는 글자» 의 한 갈래
    autoCorrect="off" autoCapitalize="off" spellCheck={false} data-placeholder={placeholder ?? ''} data-value={value}
    onInput={emit}
    onDragOver={(ev) => {
      if (!ev.dataTransfer.types.includes(CHIP_MIME)) return
      ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = 'move'
      const at = posAtPoint(ev.clientX, ev.clientY); const e = el.current
      // 놓일 자리에 커서를 보여 준다 — 손을 놓기 전에 어디로 갈지 안다(바깥 파일을 끌 때와 같은 커서 · AP2)
      if (at && e) { e.classList.add('chipdrop'); showDrop(at.range) }
    }}
    onDragLeave={(ev) => { if (ev.currentTarget.contains(ev.relatedTarget as Node | null)) return; el.current?.classList.remove('chipdrop'); hideDrop() }}
    onDrop={(ev) => {
      const raw = ev.dataTransfer.getData(CHIP_MIME); if (!raw) return
      ev.preventDefault(); ev.stopPropagation()
      const e = el.current; if (!e) return
      e.classList.remove('chipdrop'); hideDrop()
      let d: { name?: string; i?: number } = {}; try { d = JSON.parse(raw) } catch { return }
      const at = posAtPoint(ev.clientX, ev.clientY); if (!at || !d.name) return
      const r = moveChip(latest.current.value, Object.keys(latest.current.chips), d.name, d.i ?? 0, at.pos)
      if (!r) return
      e.focus({ preventScroll: true })
      wantCaret.current = r.caret
      latest.current.onChange(r.text, r.caret)
    }}
    onCompositionStart={() => { composing.current = true }}
    onCompositionEnd={() => { composing.current = false; emit(); if (nlAfterCompose.current) { nlAfterCompose.current = false; insertText('\n') } requestAnimationFrame(render) }}
    onKeyUp={() => { const e = el.current; if (e) { const c = caretOf(e); last.current = selSpan() ?? { s: c, e: c }; latest.current.onCaret(c) } }}
    onClick={() => { const e = el.current; if (e) { const c = caretOf(e); last.current = selSpan() ?? { s: c, e: c }; latest.current.onCaret(c) } }}
    onFocus={onFocus}
    onBlur={() => { hideDrop(); onBlur?.() }}
    onKeyDown={(e) => {
      onKeyDown?.(e)
      // 조합 중의 ⇧⏎ — IME 가 키를 먹고 조합만 확정한다. 줄은 compositionend 에서 우리가 넣는다(브라우저 기본 삽입은 막는다 — 두 번 들어간다)
      if (e.nativeEvent.isComposing) { if (e.key === 'Enter' && e.shiftKey) { nlAfterCompose.current = true; e.preventDefault() } return }
      if (e.defaultPrevented) return
      // 줄 바꿈은 우리가 넣는다 — 크롬의 <div> 쪼개기를 막아 구조를 평평하게 지킨다
      if (e.key === 'Enter') { e.preventDefault(); insertText('\n') }
    }}
    onCopy={(ev) => toClipboard(ev, false)}
    onCut={(ev) => toClipboard(ev, true)}
    onPaste={(e) => {
      // DY · 우리 칸에서 복사한 칩 — 모르는 칩은 첨부로 들이고 글은 토큰째 넣는다. 바깥(.composer)의 그림 올리기로 새지 않게 여기서 멈춘다
      const clip = decodeClip(e.clipboardData.getData(CLIP_MIME))
      if (clip) {
        e.preventDefault(); e.stopPropagation()
        const plan = planPaste(clip, known())
        if (plan.adopt.length) latest.current.onAdopt?.(plan.adopt)
        if (plan.text) insertText(plan.text)
        return
      }
      // 그림은 바깥(.composer)이 받아 올린다 — 글만 우리가 평문으로 넣는다
      const items = Array.from(e.clipboardData.items)
      if (items.some((i) => i.type.startsWith('image/'))) return
      const t = e.clipboardData.getData('text/plain'); if (!t) return
      e.preventDefault(); insertText(t)
    }}
  />
})
