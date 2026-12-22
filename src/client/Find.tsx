import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useEsc } from './esc'
import { Icon } from './FolderBot'
import { errText } from './errText'
import { findWords, markParts, pickNeedle, type FindHit, type FindResult } from '../core/find'
import { ymd } from '../core/due'

/**
 * 글 내용 찾기 (NT · 2026-12-21) — 볼트 md 의 본문. ⌘K 와 폰의 찾기 화면이 같은 훅과 같은 줄 모양을 쓴다.
 * 이름 찾기와 달리 볼트를 훑으므로 0.25초 멈췄을 때 떠나고, 새로 치면 앞 것을 끊는다(메인도 훑기를 멈춘다).
 */
export type OpenHit = (h: FindHit, words: string[]) => void
const ARCH = 'fb:find-arch'
export interface FindCtl { hits: FindHit[]; more: boolean; partial: boolean; busy: boolean; err: string; words: string[]; arch: boolean; setArch: (v: boolean) => void; /** 찾을 만큼 쳤나 — 두 글자부터 */ live: boolean }
export function useFind(q: string): FindCtl {
  const [arch, setArchS] = useState(() => { try { return localStorage.getItem(ARCH) === '1' } catch { return false } })
  const setArch = (v: boolean) => { setArchS(v); try { localStorage.setItem(ARCH, v ? '1' : '0') } catch { /* 이번만 */ } }
  const words = findWords(q), live = pickNeedle(words).length >= 2, key = `${arch ? 1 : 0}|${words.join(' ')}`
  const [r, setR] = useState<{ key: string; d: FindResult; err: string }>({ key: '', d: { hits: [], more: false }, err: '' })
  useEffect(() => {
    if (!live) return
    const ac = new AbortController()
    const t = window.setTimeout(() => {
      api<FindResult>(`/find?q=${encodeURIComponent(words.join(' '))}${arch ? '&arch=1' : ''}`, { signal: ac.signal })
        .then((d) => setR({ key, d, err: '' }))
        .catch((e) => { if (!ac.signal.aborted) setR({ key, d: { hits: [], more: false }, err: errText('글 내용을 못 찾아봤어요', e) }) })
    }, 250)
    return () => { window.clearTimeout(t); ac.abort() }
  }, [key, live]) // eslint-disable-line react-hooks/exhaustive-deps
  const mine = live && r.key === key
  return { hits: live ? r.d.hits : [], more: mine && r.d.more, partial: mine && !!r.d.partial, busy: live && !mine, err: mine ? r.err : '', words, arch, setArch, live }
}

/** 오늘 · 어제 · 12/9 · 2024 */
export function whenOf(t: number, now = new Date()): string {
  const d = new Date(t), y = new Date(now); y.setDate(y.getDate() - 1)
  return ymd(d) === ymd(now) ? '오늘' : ymd(d) === ymd(y) ? '어제' : d.getFullYear() === now.getFullYear() ? `${d.getMonth() + 1}/${d.getDate()}` : String(d.getFullYear())
}
export function hitName(h: FindHit): string {
  if (!h.day) return h.name
  const [, m, d] = h.day.split('-').map(Number); return `${h.day === ymd(new Date()) ? '오늘 노트' : '노트'} · ${m}월 ${d}일`
}
export function HitBody({ h, words }: { h: FindHit; words: string[] }) {
  const mk = (s: string) => markParts(s, words).map((p, i) => (p.on ? <mark key={i}>{p.t}</mark> : p.t))
  const when = h.day ? whenOf(new Date(`${h.day}T12:00:00`).getTime()) : whenOf(h.mtime)
  return <><span className="l1"><Icon n="doc" size={13} /><span className="n">{h.day ? hitName(h) : mk(h.name)}</span><span className="wh">{h.day ? '하루 노트' : h.arch ? '보관함' : h.folder} · {when}</span></span>
    <span className="l2">{mk(h.text)}</span></>
}
export function ArchCheck({ f }: { f: FindCtl }) { return <label className="fd-arch"><input type="checkbox" className="chk" checked={f.arch} onChange={(e) => f.setArch(e.target.checked)} />보관함도 찾기</label> }
/** 결과 아래 한 줄 — 찾는 중 · 없음 · 다 못 봄 */
export function findNote(f: FindCtl): string {
  if (!f.live) return ''
  if (f.err) return f.err
  if (f.busy) return f.hits.length ? '' : '글 내용을 찾는 중…'
  if (f.partial) return '글이 많아 다 못 봤어요. 말을 더 적으면 줄어들어요.'
  if (!f.hits.length) return `맞는 글이 없어요${f.arch ? '' : '. 보관함에 있을 수도 있어요'}`
  return f.more ? '더 있어요. 말을 더 적으면 줄어들어요.' : ''
}

/** 폰의 찾기 화면 */
export function FindPage({ q0, onClose, openHit }: { q0: string; onClose: () => void; openHit: OpenHit }) {
  useEsc(onClose)
  const [q, setQ] = useState(q0); const f = useFind(q); const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  const note = findNote(f)
  return <div className="fdpage" role="dialog" aria-modal="true" aria-label="글 찾기">
    <div className="hdr td-h"><button className="rb glassb" onClick={onClose} aria-label="찾기 닫기"><Icon n="back" size={20} /></button><span className="ttl">찾기</span></div>
    <div className="fd-in"><Icon n="search" size={18} color="var(--t2)" /><input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="글에 적은 말" aria-label="글 내용에서 찾기" enterKeyHint="search" onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
      {q ? <button className="x" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => setQ('')} aria-label="지우기"><Icon n="x" size={16} /></button> : null}</div>
    <div className="fd-scr">
      {f.hits.length ? <div className="fd-cap">글 내용</div> : null}
      {f.hits.map((h) => <button key={`${h.botId}|${h.rel}`} className="fd-hit" onClick={() => openHit(h, f.words)}><HitBody h={h} words={f.words} /></button>)}
      {note ? <div className="td-none">{note}</div> : f.live ? null : <div className="td-none">두 글자부터 볼트의 모든 글을 찾아요.</div>}
      <ArchCheck f={f} />
    </div>
  </div>
}
