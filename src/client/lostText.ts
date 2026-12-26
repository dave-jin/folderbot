/**
 * 아직 저장되지 않은 글 (TD · 2026-12-26 배포 앞 검토) — 보내기 전에 이 기기에 적어 두고, 저장되면 지운다.
 * 인터넷이 끊긴 채 창을 닫거나 앱을 꺼도 그 할 일을 다시 열면 되살린다. 열쇠는 `dayParts` 의 `keyOf` 다.
 */
export interface Lost { v: string; /** 고치기 전 글 — 서버의 글이 이대로일 때만 덮는다 */ was: string }
type Book = Record<string, Record<string, Lost>>
const AT = 'fb:td-lost', MAX = 20
const read = (): Book => { try { const r = JSON.parse(localStorage.getItem(AT) ?? '{}'); return r && typeof r === 'object' && !Array.isArray(r) ? r : {} } catch { return {} } }
const write = (b: Book) => { try { const k = Object.keys(b); for (const x of k.slice(0, Math.max(0, k.length - MAX))) delete b[x]; if (Object.keys(b).length) localStorage.setItem(AT, JSON.stringify(b)); else localStorage.removeItem(AT) } catch { /* 꽉 찬 저장소 — 화면에는 있다 */ } }

export const lostOf = (key: string): Record<string, Lost> => read()[key] ?? {}
/** 적어 둔다. 이미 있으면 처음의 «고치기 전» 을 지킨다 */
export function lostPut(key: string, k: string, v: string, was: string): void { const b = read(), o = b[key] ?? {}; delete b[key]; b[key] = { ...o, [k]: { v, was: o[k]?.was ?? was } }; write(b) }
/** 저장됐다 — 그사이 더 적은 글이 있으면(`v` 가 다르면) 고치기 전 글만 새로 적고 둔다 */
export function lostDone(key: string, k: string, v: string): void { const b = read(), o = b[key]; if (!o?.[k]) return; if (o[k].v === v) delete o[k]; else o[k].was = v; if (!Object.keys(o).length) delete b[key]; write(b) }
export function lostDrop(key: string, k: string): void { const b = read(), o = b[key]; if (!o?.[k]) return; delete o[k]; if (!Object.keys(o).length) delete b[key]; write(b) }
/** 이름이나 폴더가 바뀌면 따라간다 */
export function lostMove(from: string, to: string): void { const b = read(); if (from === to || !b[from]) return; b[to] = { ...b[to], ...b[from] }; delete b[from]; write(b) }

const tidy = (s: string) => s.replace(/\r\n/g, '\n').trim()
/** 되살릴 글 — 서버의 글이 그대로면 적던 글, 내용이 그사이 달라졌으면 뒤에 덧붙인 글. 되살릴 것이 없으면 null */
export function revive(k: string, l: Lost, now: string): string | null {
  const v = tidy(l.v), n = tidy(now); if (v === n || !v && k === 'name') return null
  if (n === tidy(l.was)) return l.v
  return k === 'body' && v && !n.includes(v) ? `${n}\n\n${v}` : null
}
