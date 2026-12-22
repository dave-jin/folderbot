/**
 * 하루 노트 (NT · 2026-12-21 Dave 카드 «오늘 오른쪽 칸 · 개인_비서실/데일리 · 이대로 만들기»)
 * 하루에 md 하나 — `<노트 폴더>/YYYY-MM-DD.md`. 폴더는 앱에 박지 않고 볼트의 `.folderbot/notes.json` 이 정한다(`host/note.ts`).
 * 여기는 순수한 셈만: 이름 · 한 줄 덧붙이기 · 두 곳에서 고친 글 합치기.
 */
export const NOTE_DIR_DEFAULT = '데일리'
/** 노트 폴더를 정하는 볼트 파일 — `{ "dir": "2. Area/…/데일리" }` */
export const NOTES_CONF = '.folderbot/notes.json'

export interface NoteRecord { botId: string; sid?: string; name: string; folder: string; at: number; ok: boolean }
export interface NoteData {
  day: string
  /** 볼트 기준 경로 — 아직 안 쓴 날은 파일이 없어도 «여기에 생긴다» 는 자리다 */
  rel: string
  text: string
  /** 그날 끝난 루틴 — 새것부터 */
  records: NoteRecord[]
  /** 내 글이 옆에 따로 저장됐을 때 그 사본의 경로 */
  copy?: string
}

export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)

/** 설정에 적힌 폴더를 볼트 안 상대 경로로 — 볼트 밖이나 점 폴더를 가리키면 기본값 */
export function noteDir(v: unknown): string {
  if (typeof v !== 'string') return NOTE_DIR_DEFAULT
  const parts = v.normalize('NFC').split('/').map((x) => x.trim()).filter(Boolean)
  return !parts.length || v.trim().startsWith('/') || v.includes('\\') || parts.some((x) => x.startsWith('.')) ? NOTE_DIR_DEFAULT : parts.join('/')
}
export const noteRel = (dir: string, day: string): string => `${dir}/${day}.md`
/** 이 경로가 하루 노트면 그 날짜 */
export function noteDayOf(dir: string, rel: string): string | undefined {
  const r = rel.normalize('NFC'); if (!r.startsWith(`${dir}/`) || !r.endsWith('.md')) return undefined
  const d = r.slice(dir.length + 1, -3); return isDay(d) ? d : undefined
}

/** 떠오른 생각 한 줄 — 목록으로 쌓는다. 마지막 줄이 목록이면 바로 이어 붙이고, 아니면 한 줄 띄운다 */
export function addLine(text: string, line: string): string {
  const body = text.replace(/\s+$/, ''), item = `- ${line.trim().replace(/\s*\r?\n\s*/g, ' ')}`
  if (!body) return `${item}\n`
  return `${body}${/^\s*(?:[-*+]|\d+\.) /.test(body.split('\n').pop()!) ? '\n' : '\n\n'}${item}\n`
}

interface Hunk { from: number; to: number; ins: string[] }
/** `a` 를 `b` 로 바꾸는 한 덩이 — 앞뒤로 같은 줄을 걷어 낸 가운데 */
function hunk(a: string[], b: string[]): Hunk {
  let p = 0; const max = Math.min(a.length, b.length)
  while (p < max && a[p] === b[p]) p++
  let z = 0
  while (z < max - p && a[a.length - 1 - z] === b[b.length - 1 - z]) z++
  return { from: p, to: a.length - z, ins: b.slice(p, b.length - z) }
}
/**
 * 두 곳에서 고친 글 합치기 — 폰이 끊긴 사이 적은 글과 그동안 맥에서 적은 글.
 * `was` 는 내가 고치기 시작한 글, `mine` 은 내 글, `cur` 는 지금 파일. 서로 다른 줄을 고쳤으면 둘 다 살린다.
 * 같은 줄을 둘 다 고쳤으면 `null` — 부르는 쪽이 내 글을 옆에 따로 둔다(어느 글도 지우지 않는다).
 */
export function mergeNote(was: string, mine: string, cur: string): string | null {
  if (cur === was || cur === mine) return mine
  if (mine === was) return cur
  if (!was.trim()) return `${cur.replace(/\s+$/, '')}\n\n${mine.replace(/^\s+/, '')}`
  const w = was.split('\n'), m = hunk(w, mine.split('\n')), c = hunk(w, cur.split('\n'))
  const sameSpot = m.from === m.to && c.from === c.to && m.from === c.from
  if (!sameSpot && m.from < c.to && c.from < m.to) return null
  // 덧붙임이 남이 고친 덩이 한가운데로 들어가면 순서를 알 수 없다
  if ((m.from === m.to && c.from < m.from && m.from < c.to) || (c.from === c.to && m.from < c.from && c.from < m.to)) return null
  const [first, second] = c.from < m.from || (c.from === m.from && c.to <= m.to) ? [c, m] : [m, c]
  return [...w.slice(0, first.from), ...first.ins, ...w.slice(first.to, second.from), ...second.ins, ...w.slice(second.to)].join('\n')
}

/** 한 줄 미리보기 — 표시 글자를 걷고 앞에서부터 이어 붙인다 */
export function notePeek(text: string, max = 80): string {
  const t = text.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n').map(plainLine).filter(Boolean).join(' ')
  return t.length > max ? `${t.slice(0, max)}…` : t
}
/** md 한 줄에서 표시 글자를 걷는다 */
export function plainLine(l: string): string {
  return l.replace(/<!--.*?-->/g, '').replace(/^\s*(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)+/, '').replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|~~|`/g, '').replace(/^\s*[-|: ]+$/, '').trim()
}
