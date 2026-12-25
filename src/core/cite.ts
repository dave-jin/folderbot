/**
 * UN · 다른 문서 인용 (2026-12-26 Dave: *«문서에서 다른 문서를 @로 쉽게 인용하는것도 가능해야 해. (폴더 밖 문서 포함하여 볼트 문서라면 가능하도록)»* · docs/PRD.md §4.9).
 * 파일에는 옵시디언과 같은 `[[이름]]` 으로 적는다. 볼트에 같은 이름이 둘 이상이면(readme 만 97개였다) 자리까지 적는다 — 이름만으로는 엉뚱한 문서가 열린다.
 */
import { norm, scoreName } from './search'

/** 커서 앞 글에서 인용을 시작한 `@` — 이메일(`mail@…`)·이미 닫힌 인용에서는 null */
export function atQuery(head: string): { at: number; q: string } | null {
  const m = /(^|[\s([{<"'“‘«·,:;|])@((?:[^\s@[\]|][^@[\]|\n]{0,40})?)$/.exec(head)
  return m && !/\s\s$/.test(m[2]) ? { at: m.index + m[1].length, q: m[2] } : null
}

export interface Cite { vrel: string; name: string; dir: string; /** 0 이 폴더 · 1 볼트 · 2 보관 */ tier: 0 | 1 | 2 }
const stem = (vrel: string) => (vrel.split('/').pop() ?? vrel).replace(/\.md$/i, '')

/** 목록 하나에 한 번만 편다 — 글자를 칠 때마다 1.6만 개를 다시 다듬으면 한 글자에 0.3초가 든다(맥미니 실측 2026-12-26) */
interface Row { vrel: string; name: string; n: string; path: string }
const memo = new WeakMap<string[], { rows: Row[]; count: Map<string, number> }>()
function open(all: string[]) {
  let x = memo.get(all)
  if (!x) {
    const count = new Map<string, number>()
    const rows = all.map((vrel) => { const name = stem(vrel); const n = norm(name); count.set(n, (count.get(n) ?? 0) + 1); return { vrel, name, n, path: norm(vrel.replace(/\.md$/i, '')) } })
    x = { rows, count }; memo.set(all, x)
  }
  return x
}

/** 볼트 md 목록(볼트 기준 경로)에서 고를 것 — 빈 말이면 이 폴더 문서만. 이 폴더 → 볼트 → 보관, 그 안에서는 이름이 잘 맞는 것부터 */
export function rankCites(q: string, all: string[], here: string, archive: string[], max = 40): Cite[] {
  const whole = norm(q).trim(); const words = whole.split(/\s+/).filter(Boolean)
  const h = here ? `${norm(here)}/` : ''; const arch = archive.map((a) => `${norm(a)}/`)
  const seen = new Map<string, number>()   // 같은 이름은 한 번만 견준다
  const score = (n: string) => { let v = seen.get(n); if (v === undefined) { v = scoreName(whole, n); seen.set(n, v) } return v }
  const hits: { r: Row; tier: 0 | 1 | 2; s: number }[] = []
  for (const r of open(all).rows) {
    const tier = r.path.startsWith(h) ? 0 : arch.some((a) => r.path.startsWith(a)) ? 2 : 1
    if (!whole) { if (tier === 0) hits.push({ r, tier, s: -r.path.split('/').length }); continue }
    const s = score(r.n) || (words.every((w) => r.path.includes(w)) ? 0.001 : 0)
    if (s) hits.push({ r, tier, s })
  }
  return hits.sort((a, b) => a.tier - b.tier || b.s - a.s || a.r.name.length - b.r.name.length || (a.r.path < b.r.path ? -1 : 1)).slice(0, max)
    .map(({ r, tier }) => ({ vrel: r.vrel, name: r.name, dir: r.vrel.slice(0, Math.max(0, r.vrel.lastIndexOf('/'))), tier }))
}

/** `[[ ]]` 안에 적을 글 */
export function citeText(vrel: string, all: string[]): string {
  const name = stem(vrel)
  return (open(all).count.get(norm(name)) ?? 0) > 1 ? `${vrel.replace(/\.md$/i, '')}|${name}` : name
}
