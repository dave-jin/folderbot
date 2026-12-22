import { plainLine } from './note'

/**
 * 글 내용 찾기 (NT · 2026-12-21) — 볼트 md 의 본문에서 찾는다. 훑는 일은 `host/find.ts`, 여기는 순수한 셈만.
 * 낱말을 여러 개 치면 **모두 든 글**만 맞는다(순서는 상관없다). 한글은 합친 꼴(NFC)로 맞춰 본다.
 */
export interface FindHit {
  /** 가장 가까운 폴더 봇과 그 폴더 기준 경로 — 봇이 없는 자리면 오케스트레이터(볼트) */
  botId: string; rel: string
  name: string; folder: string
  /** 맞은 줄(1부터)과 그 줄의 글 */
  line: number; text: string
  mtime: number
  arch?: boolean
  /** 하루 노트면 그 날짜 */
  day?: string
}
export interface FindResult { hits: FindHit[]; /** 맞은 글이 더 있다 */ more: boolean; /** 시간이 다 돼 훑다 말았다 */ partial?: boolean }

const norm = (s: string) => s.normalize('NFC').toLowerCase()
/** 찾을 낱말 — 빈칸으로 나누고 겹치는 것을 뺀다(많아야 6개) */
export function findWords(q: string): string[] { return [...new Set(norm(q).split(/\s+/).filter(Boolean))].slice(0, 6) }
/** 훑을 때 쓸 낱말 — 가장 긴 것이 가장 잘 걸러 낸다 */
export const pickNeedle = (words: string[]): string => words.reduce((a, b) => (b.length > a.length ? b : a), '')

/** 이 글에 낱말이 다 들었으면 보여 줄 줄 — 낱말이 가장 많이 든 첫 줄. `name` 에만 있는 낱말도 맞은 것으로 친다 */
export function matchDoc(text: string, name: string, words: string[]): { line: number; text: string } | null {
  if (!words.length) return null
  const all = norm(text), nm = norm(name)
  if (!words.every((w) => all.includes(w) || nm.includes(w))) return null
  let best = 0, at = 0, raw = ''; let first = 0, firstRaw = ''
  text.split('\n').forEach((l, i) => {
    if (!first && plainLine(l)) { first = i + 1; firstRaw = l }
    const n = norm(l), k = words.filter((w) => n.includes(w)).length
    if (k > best) { best = k; at = i + 1; raw = l }
  })
  return best ? { line: at, text: clipAt(plainLine(raw) || raw.trim(), words) } : { line: first || 1, text: clipAt(plainLine(firstRaw), []) }
}
/** 맞은 말이 보이게 앞을 자른다 */
export function clipAt(s: string, words: string[], max = 120): string {
  const t = s.normalize('NFC'), n = t.toLowerCase()
  const i = Math.min(...words.map((w) => n.indexOf(w)).filter((x) => x >= 0), Infinity)
  const from = i === Infinity || i < 28 ? 0 : i - 20
  const cut = t.slice(from, from + max)
  return `${from ? '…' : ''}${cut}${from + max < t.length ? '…' : ''}`
}
/** 맞은 말만 갈라 준다 — 화면이 칠한다 */
export function markParts(s: string, words: string[]): { t: string; on: boolean }[] {
  const t = s.normalize('NFC'); if (!words.length) return [{ t, on: false }]
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return t.split(re).map((x, i) => ({ t: x, on: i % 2 === 1 })).filter((x) => x.t)
}
