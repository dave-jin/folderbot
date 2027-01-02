import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { findFolders } from '../core/home'
import { hitRange, rank } from '../core/search'
import type { Bot, Candidate } from '../core/types'
import { type Anchor, Float, anchorOf } from './Float'
import { Icon } from './FolderBot'

/**
 * ═══ 왼쪽 목록 — 지금 폴더는 위에, 모든 폴더는 아래에 (PL · 2026-12-26 Dave 카드 «이대로 만들기») ═══
 *  🔴 LS · 2026-12-28 Dave: *«해당 폴더가 위로 고정되고 리스트에서는 없어지는데 그러지 말고 왼쪽 리스트에서는 계속 보이게 해줘»* — 지금 폴더는 아래 목록의 제자리에도 있고, 거기서는 배경으로 표시한다.
 *  Dave: *«현재 보고 있는 폴더는 상시 고정해줘. 그리고 그 밑에 섹션을 구분해서 나머지 폴더들이 보이도록 해줘. 그리고 거기서 바로 폴더 검색도 할 수 있고 네비게이션 할 수 있게»*
 *  기획 `01_기획/2026-12-26_기획_플래너와-왼쪽-목록.md` §3 · 시안 `03_디자인/2026-12-26_플래너-시안`
 *
 *  왜 — 고른 폴더 바로 아래에 파일을 펴니(12/26 오전) 파일이 많으면 나머지 폴더가 화면 밖으로 밀렸고, 목록을 굴리면 지금 폴더가 어디인지 안 보였다.
 *  🔴 지금 폴더 칸의 높이는 폴더가 바뀌어도 그대로다. 파일 수에 맞춰 늘고 줄면 누를 때마다 아래 목록이 통째로 움직인다.
 */
const H_KEY = 'fb:railcur-h', H_DEF = 232, H_MIN = 84
const readH = () => { const n = Number(localStorage.getItem(H_KEY)); return Number.isFinite(n) && n >= H_MIN ? n : H_DEF }

/** 지금 폴더 — 이름 줄 + 파일. 파일은 이 칸 안에서만 굴러가고, 아래 선을 끌어 높이를 정한다(기기마다 기억) */
export function CurFolder({ row, files, open, fill = false }: { row: ReactNode; files: ReactNode; /** 파일이 펴져 있나 — 접으면 이름 줄만 남고 선도 고정된다 */ open: boolean; /** LF · 아래 폴더 목록을 접었다 — 남는 높이를 파일이 다 쓴다. 끌 자리가 없으니 선은 고정이고, 기억한 높이는 그대로 둔다 */ fill?: boolean }) {
  const [h, setH] = useState(readH), [drag, setDrag] = useState(false)
  const box = useRef<HTMLDivElement>(null), live = open && !fill
  /** 창이 낮으면 화면에는 덜 보인다(아래 목록 몫을 먼저 뗀다) — 끌기와 화살표는 보이는 높이에서 시작한다 */
  const shown = () => box.current?.querySelector('.rfiles')?.getBoundingClientRect().height ?? h
  const max = () => { const r = box.current?.closest('.side')?.getBoundingClientRect(); return Math.max(H_MIN, Math.round((r?.height ?? 900) * 0.62)) }
  const put = (n: number, save = true) => { const v = Math.round(Math.min(max(), Math.max(H_MIN, n))); setH(v); if (save) localStorage.setItem(H_KEY, String(v)) }
  const down = (e: React.PointerEvent) => {
    if (!live || e.button) return
    e.preventDefault(); const y0 = e.clientY, h0 = shown(); let v = h0
    setDrag(true)
    const mv = (ev: PointerEvent) => { v = h0 + ev.clientY - y0; put(v, false) }
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); setDrag(false); if (v !== h0) put(v) }
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up)
  }
  return <><div className={`curf ${open ? 'open' : ''} ${fill ? 'fill' : ''}`} ref={box} role="group" aria-label="지금 폴더" style={{ '--curh': `${h}px` } as React.CSSProperties}>{row}{files}</div>
    <div className={`rspl ${drag ? 'dn' : ''} ${live ? '' : 'off'}`} role="separator" aria-orientation="horizontal" aria-label="지금 폴더 칸 높이" aria-valuenow={h} aria-valuemin={H_MIN} tabIndex={live ? 0 : -1} title={live ? '끌어서 높이 바꾸기 · 두 번 누르면 처음 높이' : undefined}
      onPointerDown={down} onDoubleClick={() => put(H_DEF)} onKeyDown={(e) => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault(); put(shown() + (e.key === 'ArrowUp' ? -24 : 24)) }} /></>
}

export type SortOpt = { k: string; label: string; hint: string }
/** 정렬 단추 — 목록 갈래 셋과 «폴더 현황». 종전 목록 머리(«폴더 N» · 돋보기 · 정렬)가 폴더 찾기 한 줄로 합쳐졌다 */
export function RailSortBtn({ opts, cur, set, n, onFolders, size = 14 }: { opts: SortOpt[]; cur: string; set: (k: string) => void; n: number; onFolders: () => void; size?: number }) {
  const [menu, setMenu] = useState<Anchor | null>(null); const down = useRef(false); const now = opts.find((o) => o.k === cur)
  return <><button className={`ib sortb ${menu ? 'on' : ''}`} aria-haspopup="menu" aria-expanded={!!menu} aria-label={`정렬 — ${now?.label ?? ''}`} title={`정렬 — ${now?.label ?? ''} · 폴더 현황`}
    onMouseDown={() => { down.current = !!menu }} onClick={(e) => { const was = e.detail === 0 ? !!menu : down.current; setMenu(was ? null : anchorOf(e.currentTarget, { right: true, gap: 4 })) }}><Icon n="sort" size={size} /></button>
    {menu ? <Float at={menu} onClose={() => setMenu(null)} className="menu sortm" width={236}>
      {opts.map((o) => <button key={o.k} role="menuitemradio" aria-checked={cur === o.k} className={cur === o.k ? 'on' : ''} data-sort={o.k} onClick={() => { set(o.k); setMenu(null) }}>
        <span className="t"><b>{o.label}</b><small>{o.hint}</small></span>{cur === o.k ? <Icon n="check" size={12} /> : null}</button>)}
      <hr />
      <button className="lf" onClick={() => { setMenu(null); onFolders() }}><span className="t"><b>폴더 현황 · {n}개</b><small>일하는 중, 내 답 기다림, 오래 쉰 폴더를 봐요</small></span></button>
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

/** 폴더 찾기 한 줄 — 입력칸(늘 보인다) · 정렬 · 더하기 · 목록 접기(LF · 지금 폴더의 파일이 펴져 있을 때만) */
export function FolderFind<R extends FRow>({ f, set, onGo, onStart, sort, onAdd, addTip, inputRef, fold }: { f: Found<R>; set: (q: string) => void; onGo: (id: string) => void; onStart: (rel: string) => void; sort: ReactNode; onAdd: () => void; addTip: string; inputRef?: RefObject<HTMLInputElement | null>; fold?: { on: boolean; set: (on: boolean) => void } }) {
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
    {fold ? <button className="ib lfoldb" onClick={() => fold.set(!fold.on)} aria-expanded={!fold.on} aria-label={fold.on ? '폴더 목록 펴기' : '폴더 목록 접기'} title={fold.on ? '폴더 목록 펴기' : '폴더 목록 접기 — 파일을 더 넓게'}><Icon n={fold.on ? 'chevu' : 'chevd'} size={14} /></button> : null}
  </div>
}
