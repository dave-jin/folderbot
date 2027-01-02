import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { findFolders } from '../core/home'
import { hitRange, rank } from '../core/search'
import type { Bot, Candidate } from '../core/types'
import { type Anchor, Float, anchorOf } from './Float'
import { Icon } from './FolderBot'

/**
 * ═══ 왼쪽 프로젝트 목록 — 찾기 · 정렬 ═══
 *  OT · 2027-01-02 — 맨 위에 붙어 있던 «지금 폴더» 칸(이름 + 파일)과 목록 접기는 없앴다. 파일은 프로젝트의 «파일» 탭에 있고, 목록은 늘 통째로 보인다.
 *  🔴 LS · 2026-12-28 Dave: *«리스트에서는 없어지는데 그러지 말고 왼쪽 리스트에서는 계속 보이게 해줘»* — 지금 프로젝트도 제자리에 있고 배경으로 표시한다.
 */
export type SortOpt = { k: string; label: string; hint: string }
/** 정렬 단추 — 목록 갈래 셋과 «폴더 현황». 종전 목록 머리(«폴더 N» · 돋보기 · 정렬)가 폴더 찾기 한 줄로 합쳐졌다 */
export function RailSortBtn({ opts, cur, set, n, onFolders, size = 14 }: { opts: SortOpt[]; cur: string; set: (k: string) => void; n: number; onFolders: () => void; size?: number }) {
  const [menu, setMenu] = useState<Anchor | null>(null); const down = useRef(false); const now = opts.find((o) => o.k === cur)
  return <><button className={`ib sortb ${menu ? 'on' : ''}`} aria-haspopup="menu" aria-expanded={!!menu} aria-label={`정렬 — ${now?.label ?? ''}`} title={`정렬 — ${now?.label ?? ''} · 프로젝트 현황`}
    onMouseDown={() => { down.current = !!menu }} onClick={(e) => { const was = e.detail === 0 ? !!menu : down.current; setMenu(was ? null : anchorOf(e.currentTarget, { right: true, gap: 4 })) }}><Icon n="sort" size={size} /></button>
    {menu ? <Float at={menu} onClose={() => setMenu(null)} className="menu sortm" width={236}>
      {opts.map((o) => <button key={o.k} role="menuitemradio" aria-checked={cur === o.k} className={cur === o.k ? 'on' : ''} data-sort={o.k} onClick={() => { set(o.k); setMenu(null) }}>
        <span className="t"><b>{o.label}</b><small>{o.hint}</small></span>{cur === o.k ? <Icon n="check" size={12} /> : null}</button>)}
      <hr />
      <button className="lf" onClick={() => { setMenu(null); onFolders() }}><span className="t"><b>프로젝트 현황 · {n}개</b><small>일하는 중, 내 답 기다림, 오래 쉰 프로젝트를 봐요</small></span></button>
    </Float> : null}</>
}

/** 아직 시작 안 한 폴더 가운데 친 말이 든 것 — 몇 개만 보인다. 나머지는 «폴더 선택 · 시작» 창에서 */
export const findCands = (cs: Candidate[], q: string, limit = 6): Candidate[] => (q.trim() ? rank(q, cs.filter((c) => !c.active), (c) => ({ name: c.name, path: c.rel }), limit) : [])

/** 이름에서 걸린 자리만 굵게 */
export function Hit({ q, name }: { q: string; name: string }) {
  const r = q.trim() ? hitRange(q, name) : null, t = name.normalize('NFC')
  return r ? <>{t.slice(0, r[0])}<mark>{t.slice(r[0], r[1])}</mark>{t.slice(r[1])}</> : <>{name}</>
}

type FRow = { b: Bot }
export type Found<R extends FRow> = { q: string; rows: [string, R[]][]; cands: Candidate[]; /** 위아래로 고르는 차례 — 봇은 id, 후보는 rel */ keys: string[]; at: string | null; move: (d: 1 | -1) => void }
/**
 * 폴더 찾기 — 치는 대로 거른다. 묶음과 차례는 목록 그대로 두고, 처음 고른 줄은 가장 잘 맞는 폴더다.
 */
export function useFolderFind<R extends FRow>(rows: [string, R[]][], bots: Bot[], cands: Candidate[], q: string): Found<R> {
  const [sel, setSel] = useState<{ q: string; k: string } | null>(null)
  const r = useMemo(() => {
    if (!q.trim()) return { rows, cands: [] as Candidate[], keys: [] as string[], best: null as string | null }
    const hits = findFolders(bots, q, 500), hit = new Set(hits.map((b) => b.id))
    const rs = rows.map(([s, l]) => [s, l.filter((x) => hit.has(x.b.id))] as [string, R[]]).filter(([, l]) => l.length)
    const cs = findCands(cands, q)
    return { rows: rs, cands: cs, keys: [...rs.flatMap(([, l]) => l.map((x) => x.b.id)), ...cs.map((c) => c.rel)], best: hits[0]?.id ?? cs[0]?.rel ?? null }
  }, [rows, bots, cands, q])
  const at = sel && sel.q === q && r.keys.includes(sel.k) ? sel.k : r.best
  return { q, rows: r.rows, cands: r.cands, keys: r.keys, at, move: (d) => { if (!r.keys.length) return; const i = r.keys.indexOf(at ?? ''); setSel({ q, k: r.keys[(i + d + r.keys.length) % r.keys.length] }) } }
}

/** 폴더 찾기 한 줄 — 입력칸(늘 보인다) · 정렬 · 더하기 */
export function FolderFind<R extends FRow>({ f, set, onGo, onStart, sort, onAdd, addTip, inputRef }: { f: Found<R>; set: (q: string) => void; onGo: (id: string) => void; onStart: (rel: string) => void; sort: ReactNode; onAdd: () => void; addTip: string; inputRef?: RefObject<HTMLInputElement | null> }) {
  // 고른 줄이 목록 밖이면 보이게 — 바깥 틀까지 밀지 않도록 목록만 굴린다
  useEffect(() => {
    if (!f.q.trim() || !f.at) return
    const l = document.querySelector<HTMLElement>('.side.left .sb-list'), el = l?.querySelector<HTMLElement>('.kb'); if (!l || !el) return
    const a = l.getBoundingClientRect(), b = el.getBoundingClientRect(); if (b.top < a.top + 28) l.scrollTop -= a.top + 28 - b.top; else if (b.bottom > a.bottom) l.scrollTop += b.bottom - a.bottom
  }, [f.q, f.at])
  const enter = () => { if (!f.at) return; if (f.cands.some((c) => c.rel === f.at)) onStart(f.at); else onGo(f.at) }
  return <div className="lhead" role="search" aria-label="프로젝트 찾기">
    <label className="lfind"><Icon n="search" size={14} /><input ref={inputRef} value={f.q} placeholder="프로젝트 찾기" aria-label="프로젝트 찾기" spellCheck={false} onChange={(e) => set(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing && e.key !== 'Escape') return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); f.move(e.key === 'ArrowDown' ? 1 : -1) }
        else if (e.key === 'Enter') { e.preventDefault(); if (f.q.trim()) enter() }
        else if (e.key === 'Escape') { e.preventDefault(); if (f.q) set(''); else e.currentTarget.blur() }
      }} />{f.q ? <button className="x" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => set('')} aria-label="찾기 지우기"><Icon n="x" size={12} /></button> : null}</label>
    {sort}
    <button className="ib ladd" onClick={onAdd} title={addTip} aria-label="폴더 선택 · 시작"><Icon n="plus" size={14} /></button>
  </div>
}
