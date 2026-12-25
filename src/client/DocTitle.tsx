import { useEffect, useRef, useState } from 'react'

/** UN · 새 문서의 제목 칸 (docs/PRD.md §4.9) — 제목이 곧 파일 이름이다. ⏎ · ↓ 는 본문으로, 비우면 지금 이름 그대로 */
export function DocTitle({ rel, onDone }: { rel: string; onDone: (name: string, next: boolean) => void }) {
  const now = (rel.split('/').pop() ?? '').replace(/\.md$/i, ''); const blank = /^제목 없음( \d+)?$/.test(now)
  const [v, setV] = useState(blank ? '' : now); const el = useRef<HTMLInputElement>(null); const sent = useRef(false)
  useEffect(() => { if (blank) el.current?.focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const done = (next: boolean) => { if (sent.current && !next) return; sent.current = true; onDone(v, next); window.setTimeout(() => { sent.current = false }, 300) }
  return <input ref={el} className="dtitle" data-doctitle value={v} maxLength={80} placeholder={now} aria-label="문서 제목" enterKeyHint="next" spellCheck={false}
    onChange={(e) => setV(e.target.value)} onBlur={() => done(false)}
    onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); done(true) } }} />
}
