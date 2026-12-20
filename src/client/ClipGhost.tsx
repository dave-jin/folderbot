import { useEffect, useRef, useState } from 'react'
import { Icon } from './FolderBot'

/**
 * 🔴 **TP-6 · 클립보드 흐린 칩** (2026-12-08 Dave: «클립보드에 텍스트나 이미지가 있으면 불러오기 쉽게 채팅창 또는 할일 첨부 공간에
 *    흐리게 표시되어 선택해서 바로 불러오고 싶어» → 목업 «새로 복사한 것만» 확정).
 *
 * 기기마다 할 수 있는 것이 다르다 — 목업에 적은 그대로다.
 * · **맥 앱**(Electron 다리 `clipPeek`)은 클립보드를 직접 읽어 글 첫 줄·그림 썸네일을 흐리게 보여 준다. 누르면 바로 붙는다.
 *   맥의 «바뀐 횟수»(NSPasteboard changeCount)로 **새로 복사한 것만** 띄우고, 한 번 넣거나 × 를 누르면 같은 것은 다시 안 띄운다.
 *   1Password 같은 앱이 «숨김» 표시(`org.nspasteboard.ConcealedType`)를 단 복사는 띄우지 않는다.
 * · **iPhone·브라우저**는 사람이 누르기 전에는 클립보드를 못 읽는다(WebKit 정책 — 제스처 + iOS «붙여넣기» 말풍선).
 *   그래서 «📋 클립보드에서 붙이기» 흐린 단추만 서고, 누르는 그 자리에서(기다림 없이) `navigator.clipboard.read()` 를 부른다.
 *   HTTPS 가 아닌 주소에서는 `navigator.clipboard` 가 없어 단추도 안 선다.
 *
 * 🔴 **채팅에서는 입력 상자 «안» 아랫줄에 선다**(`bar` · CB · 2026-12-20 Dave: «클립보드 위치가 기존의 메시지나 내용을 가려서 보기 안좋아»).
 *   종전에는 상자 위에 떠 있어(absolute) 안내 문구·대화·대기 줄을 덮었다. ⛔ 자리 없이 띄우지 않는다. 검사 `test/clip-bar.mjs`.
 */

export type ClipPeek = { kind: 'text'; text: string; cc: number } | { kind: 'image'; data: string; mime: string; cc: number } | { kind: 'secret'; cc: number } | { kind: 'empty'; cc: number }
type Bridge = { clipPeek?: () => Promise<ClipPeek | null> }
const bridge = (): Bridge | undefined => (window as unknown as { folderbotDesktop?: { local?: Bridge } }).folderbotDesktop?.local
const SEEN = 'fb:clipSeen'
const seenCc = (): number | null => { const v = localStorage.getItem(SEEN); return v === null ? null : Number(v) }
const markSeen = (cc: number) => { try { localStorage.setItem(SEEN, String(cc)); window.dispatchEvent(new Event('fb:clipseen')) } catch { /* */ } }

/** 데이터 URL → 파일(올리기용) */
export async function dataUrlFile(data: string, mime: string, base = '클립보드'): Promise<File> {
  const b = await (await fetch(data)).blob()
  const ext = (mime.split('/')[1] ?? 'png').replace('jpeg', 'jpg')
  const d = new Date(); const hm = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`
  return new File([b], `${base}_${hm}.${ext}`, { type: mime })
}

/**
 * 맥 앱 — 새로 복사한 것(바뀐 횟수가 «본 것» 과 다른 것)만 돌려준다. 다리가 없으면 null.
 * 처음 쓰는 기기는 지금 들어 있는 것을 «본 것» 으로 삼는다 — 앱을 켜자마자 옛 복사가 뜨지 않게.
 */
function usePeek(want: { text: boolean; image: boolean }, active: boolean): [ClipPeek | null, () => void] {
  const [p, setP] = useState<ClipPeek | null>(null)
  const busy = useRef(false)
  useEffect(() => {
    const b = bridge(); if (!b?.clipPeek || !active) { setP(null); return }
    let alive = true
    const look = async () => {
      if (busy.current || document.visibilityState !== 'visible') return
      busy.current = true
      try {
        const r = await b.clipPeek!(); if (!alive) return
        if (!r) { setP(null); return }
        const seen = seenCc(); if (seen === null) { markSeen(r.cc); setP(null); return }
        if (r.cc === seen || r.kind === 'secret' || r.kind === 'empty') { setP(null); return }
        if ((r.kind === 'text' && !want.text) || (r.kind === 'image' && !want.image)) { setP(null); return }
        setP(r)
      } catch { setP(null) } finally { busy.current = false }
    }
    void look()
    const t = window.setInterval(() => void look(), 4000)
    const f = () => void look()
    window.addEventListener('focus', f); window.addEventListener('fb:clipseen', f)
    return () => { alive = false; window.clearInterval(t); window.removeEventListener('focus', f); window.removeEventListener('fb:clipseen', f) }
  }, [want.text, want.image, active])
  return [p, () => { if (p) markSeen(p.cc); setP(null) }]
}

/** 붙일 수 있는 기기인가 — 맥 앱이거나 클립보드 읽기 API 가 있는 보안 주소 */
export const canClip = (): boolean => !!bridge()?.clipPeek || !!(navigator.clipboard && 'read' in navigator.clipboard)

/**
 * 흐린 칩 하나. `onText`·`onImage` 중 받는 것만 준다(할 일 사진 칸은 그림만).
 * `active` 가 false 면 엿보지 않는다(입력칸에 글이 있을 때 · 칸이 안 보일 때).
 */
export function ClipGhost({ onText, onImage, active = true, tap = true, bar = false, className = '' }: { /** 채팅 입력 상자 아랫줄 모양 — 선 아이콘 · 짧은 말 */ bar?: boolean; onText?: (t: string) => void; onImage?: (f: File) => void; active?: boolean; /** 다리가 없을 때 «클립보드에서 붙이기» 단추를 세우나(맥 브라우저는 ⌘V 가 있어 안 세운다) */ tap?: boolean; className?: string }) {
  const want = { text: !!onText, image: !!onImage }
  const [peek, dismiss] = usePeek(want, active)
  const [err, setErr] = useState('')
  const b = bridge()
  const ic = <span className="clg-ic">{bar ? <Icon n="clip" size={14} /> : '📋'}</span>
  // 맥 앱 — 미리 본 내용
  if (b?.clipPeek) {
    if (!peek || !active) return null
    const use = async () => {
      if (peek.kind === 'text') onText?.(peek.text)
      else if (peek.kind === 'image') onImage?.(await dataUrlFile(peek.data, peek.mime))
      dismiss()
    }
    return <span className={`clipg ${bar ? 'cg-bar' : ''} ${className}`} data-kind={peek.kind}>
      <button className="clg-use" onMouseDown={(e) => e.preventDefault()} onClick={() => void use()} title="방금 복사한 것을 붙여요">
        {peek.kind === 'image' ? <img className="clg-th" src={peek.data} alt="" /> : ic}
        <span className="clg-tx">{peek.kind === 'image' ? '방금 복사한 그림' : `«${peek.kind === 'text' ? peek.text.replace(/\s+/g, ' ').trim().slice(0, 28) : ''}${peek.kind === 'text' && peek.text.length > 28 ? '…' : ''}»`}</span>
        <span className="clg-go">붙이기</span>
      </button>
      <button className="clg-x" aria-label="이 복사는 숨기기" onMouseDown={(e) => e.preventDefault()} onClick={dismiss}>×</button>
    </span>
  }
  // 폰·브라우저 — 누르면 그 자리에서 읽는다(iOS 는 «붙여넣기» 말풍선이 한 번 더 뜬다)
  if (!tap || !active || !(navigator.clipboard && 'read' in navigator.clipboard)) return null
  const read = () => {
    setErr('')
    // ⚠ await 앞에 다른 비동기를 두지 않는다 — 사용자 제스처가 끊기면 Safari 가 거절한다
    navigator.clipboard.read().then(async (items) => {
      for (const it of items) {
        const img = it.types.find((t) => t.startsWith('image/'))
        if (img && onImage) { const blob = await it.getType(img); const f = await dataUrlFile(URL.createObjectURL(blob), img); onImage(f); return }
        if (it.types.includes('text/plain') && onText) { const t = await (await it.getType('text/plain')).text(); if (t) { onText(t); return } }
      }
      setErr(onImage && !onText ? '클립보드에 그림이 없어요' : '붙일 것이 없어요')
    }).catch(() => setErr('클립보드를 못 읽었어요'))
  }
  return <span className={`clipg tap ${bar ? 'cg-bar' : ''} ${className}`}>
    <button className="clg-use" onMouseDown={(e) => e.preventDefault()} onClick={read} aria-label={bar ? err || '클립보드에서 붙이기' : undefined}>{ic}<span className="clg-go">{bar ? err || '붙이기' : '클립보드에서 붙이기'}</span></button>
    {err && !bar ? <small className="clg-err">{err}</small> : null}
  </span>
}
