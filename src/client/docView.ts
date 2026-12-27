import { useEffect, useReducer, useSyncExternalStore } from 'react'
import type { DocRef } from '../core/docRef'

/**
 * VD · **지금 보고 있는 문서 하나** (2026-12-27 · `core/docRef.ts` 머리말). 문서 칸이 알리고(어느 문서 · 보이는 줄 · 고른 글),
 * 입력칸 위의 칩(`Cite.tsx`)만 듣는다.
 *
 * ⚠ React 상태가 아니라 모듈에 둔다 — 굴릴 때마다 바뀌는 값이라 App 에 두면 대화 전체가 프레임마다 다시 그려진다. 보내는 순간에는 그냥 읽는다.
 * ⚠ 저절로 선 안내문(`markAuto`)은 사람이 누르거나 굴리기 전까지 «보고 있는 문서» 가 아니다 — 폴더를 열기만 해도 모든 말에 readme 가 붙는다.
 *    새로 고침 뒤에도 그 탭이 그대로 서므로 표시도 이 기기에 남긴다.
 */
export interface DocSel { text: string; sec?: string; from?: number; to?: number }
interface View { key: string; botId: string; rel: string; abs: string; name: string; sec?: string; from?: number; to?: number; sel?: DocSel; /** 문서 칸이 화면에 있다 */ open: boolean; /** 마지막으로 화면에 있던 때 */ t: number }
/** 폰은 문서와 채팅이 한 화면에 없다 — 이만큼 안에 본 문서만 따라온다 */
export const NEAR_MS = 10 * 60_000

let view: View | null = null
let spent = ''            // 이미 보냈거나 뗀 고른 글 — 고른 것이 바뀌면 풀린다
let about = ''            // «이 문서로 말하기» 를 누른 문서
let ver = 0
const off = new Set<string>()   // `세션|문서` — ✕ 로 뗀 문서
const subs = new Set<() => void>()
const tell = () => { ver++; for (const f of subs) f() }
const selId = (s: DocSel) => `${s.from ?? ''}:${s.to ?? ''}:${s.text}`

const AUTO = 'fb:docauto'
const readAuto = (): string[] => { try { const j = JSON.parse(localStorage.getItem(AUTO) ?? '[]'); return Array.isArray(j) ? j : [] } catch { return [] } }
let auto: Set<string> | null = null
const autos = () => (auto ??= new Set(readAuto()))
const saveAuto = () => { try { localStorage.setItem(AUTO, JSON.stringify([...autos()].slice(-200))) } catch { /* 못 남겨도 이번에는 안다 */ } }
export const viewKey = (botId: string, rel: string): string => `${botId}\u0000${rel}`
export function markAuto(key: string): void { autos().add(key); saveAuto(); tell() }
/** 사람이 만졌다(누름 · 굴림 · 글쇠) — 이제부터 보고 있는 문서다 */
export function touchDoc(key: string): void { if (autos().delete(key)) { saveAuto(); tell() } }

export function showView(v: Pick<View, 'key' | 'botId' | 'rel' | 'abs' | 'name'>): void {
  if (view?.key !== v.key) { spent = ''; if (about !== v.key) about = '' }
  view = { ...(view?.key === v.key ? view : {}), ...v, open: true, t: Date.now() }; tell()
}
export function leaveView(key: string): void { if (view?.key === key) { view = { ...view, open: false, t: Date.now() }; tell() } }
/** 탭을 닫은 문서는 폰에서도 따라오지 않는다 */
export function keepViews(botId: string, rels: readonly string[]): void { if (view?.botId === botId && !rels.includes(view.rel)) { view = null; tell() } }
export function seeLines(key: string, p: { sec?: string; from?: number; to?: number }): void {
  if (view?.key !== key || (view.sec === p.sec && view.from === p.from && view.to === p.to)) return
  view = { ...view, sec: p.sec, from: p.from, to: p.to }; tell()
}
export function pickText(key: string, sel: DocSel | null): void {
  if (view?.key !== key) return
  const s = sel?.text.trim() ? sel : undefined
  if ((view.sel ? selId(view.sel) : '') === (s ? selId(s) : '')) return
  if (!s || selId(s) !== spent) spent = ''
  view = { ...view, sel: s }; tell()
}
export const pickedText = (key: string): DocSel | undefined => (view?.key === key && view.sel && selId(view.sel) !== spent ? view.sel : undefined)

/** 어느 대화의 입력칸인가 */
export interface CiteAt { botId: string; /** 세션이 아직 없으면 `newSid` */ sid: string; /** 문서와 채팅이 한 화면에 없다(폰 · 좁은 창) */ near: boolean; /** 이미 첨부한 파일 */ attached: readonly string[] }
export const newSid = (botId: string): string => `new:${botId}`
export function citeOf(at: CiteAt, now = Date.now()): DocRef | null {
  const v = view
  if (!v || v.botId !== at.botId || !(v.open || (at.near && now - v.t < NEAR_MS)) || autos().has(v.key)) return null
  if (v.sel && selId(v.sel) !== spent) return { kind: 'sel', abs: v.abs, name: v.name, ...v.sel }
  if (off.has(`${at.sid}|${v.key}`) || at.attached.includes(v.abs)) return null
  return { kind: 'doc', abs: v.abs, name: v.name, sec: v.sec, from: v.from, to: v.to, ...(about === v.key ? { about: true } : {}) }
}
/** ✕ — 고른 글이면 고른 글만, 문서면 이 대화에서 이 문서를 */
export function dropCite(at: CiteAt): void {
  if (!view) return
  if (view.sel && selId(view.sel) !== spent) spent = selId(view.sel)
  else { off.add(`${at.sid}|${view.key}`); about = '' }
  tell()
}
/** 보냈다 — 고른 글은 한 번만 간다. 문서는 계속 따라온다 */
export function sentCite(): void { if (view?.sel) spent = selId(view.sel); about = ''; tell() }
/** 첫 말이 세션을 만들었다 — 뗀 문서가 다시 서지 않게 옮긴다 */
export function moveOff(from: string, to: string): void {
  for (const k of [...off]) if (k.startsWith(`${from}|`)) { off.add(to + k.slice(from.length)); if (from.startsWith('new:')) off.delete(k) }
  tell()
}
/** 폰의 «이 문서로 말하기» — 뗀 적이 있어도 다시 세운다. 누르는 순간 고른 것이 풀리는 기기가 있어 눌렀을 때의 글을 받는다 */
export function talkAbout(key: string, sel?: DocSel): void {
  autos().delete(key); saveAuto(); about = key
  for (const k of [...off]) if (k.endsWith(`|${key}`)) off.delete(k)
  if (view?.key === key && sel) { view = { ...view, sel }; spent = '' }
  tell()
}

const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export function useCite(at: CiteAt): DocRef | null {
  useSyncExternalStore(sub, () => ver, () => ver)
  const [, again] = useReducer((n: number) => n + 1, 0)
  const ref = citeOf(at), left = ref && view && !view.open ? view.t + NEAR_MS - Date.now() : 0
  useEffect(() => { if (left <= 0) return; const t = window.setTimeout(again, left + 50); return () => window.clearTimeout(t) }, [left > 0, view?.t])   // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}
/** 문서 칸의 단추 글 — 고른 글이 있나 */
export function usePicked(key: string): boolean { return useSyncExternalStore(sub, () => !!pickedText(key), () => false) }
