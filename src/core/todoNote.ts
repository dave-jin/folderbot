/**
 * 🔴 **TP-3 · 할 일 세부 파일** (2026-12-08 Dave: «현재 할일에 이미지를 첨부하고 싶어» · «todo.md 도 너무 내용이 지나치게 많아서
 *    이를 더 깔끔하게 정리할 방법도 고민해줘» → 목업 «세부 파일 + 끝난 줄 접기» 안 확정).
 *
 * todo.md 한 줄은 «제목: 짧은 설명 📅 마감» 까지만 둔다. 사진 · 봇에게 맡길 프롬프트 · 지난 경위는 줄 끝 `<!-- note:ID -->` 가
 * 가리키는 `todo.assets/notes/ID.md` 에 산다. 사진 파일은 `todo.assets/` 바로 아래(옵시디언 첨부 규칙 `<파일명>.assets` · 이름 고정 폴더).
 *
 * 세부 파일은 사람이 옵시디언에서 열어도 읽히는 마크다운이다:
 * ```
 * # 강의 슬라이드 검토
 *
 * ## 내용
 * ### 정할 것
 * - [ ] 회차와 주제
 *
 * ## 링크
 * - [트랙 소개](https://…)
 *
 * ## 첨부
 * - [초안.pdf](<../../02_작업/초안.pdf>)
 *
 * ## 프롬프트
 * PARA AI 2회차 슬라이드 뒷부분을 읽고 …
 *
 * ## 사진
 * ![](../ab12-1.png)
 *
 * ## 지난 경위
 * 11/20 … (봇이 줄에서 덜어 낸 설명)
 * ```
 * 내용 · 링크 · 첨부는 TD(2026-12-26 상세 편집)에서 생겼다. 내용 안의 제목은 `###` 부터다 — `##` 는 이 파일의 절이라 부딪친다.
 * ⚠ 모르는 절은 그대로 둔다(`rest`) — 사람이 손으로 적은 것을 잃지 않는다. 링크 · 첨부 · 사진 절 안의 모르는 줄(`extra`)과 줄 뒤에 붙인 말(`tails`)도 같다.
 * ⚠ 안 닫힌 코드 상자는 쓸 때 우리가 닫고(`SHUT`) 읽을 때 뗀다 — 안 그러면 뒤의 절이 모두 코드로 읽힌다.
 */

import { codeLines, openFence } from './fence'

export const NOTE_DIR = 'todo.assets/notes'
export const ASSET_DIR = 'todo.assets'

export interface NoteLink { url: string; title: string }
export interface TodoNote {
  title: string
  prompt: string
  /** `todo.assets/` 안 파일 이름들 */
  images: string[]
  history: string
  /** TD · 긴 내용 — 마크다운. 짧은 한 줄이면 비어 있고 줄의 설명이 그 자리를 한다 */
  body: string
  links: NoteLink[]
  /** TD · 첨부 — 봇 폴더 기준 경로. 우리가 복사해 둔 것은 `todo.assets/<id>-이름`, 볼트 안 파일은 제자리 경로 */
  files: string[]
  /** 우리가 모르는 절들 — 원문 그대로 */
  rest: string
  /** 링크 · 첨부 · 사진 절에서 우리가 못 읽은 줄들 */
  extra: Partial<Record<'links' | 'files' | 'images', string[]>>
  /** 링크 주소나 첨부 경로 → 그 줄 뒤에 붙어 있던 말 */
  tails: Record<string, string>
}

export const emptyNote = (title = ''): TodoNote => ({ title, prompt: '', images: [], history: '', body: '', links: [], files: [], rest: '', extra: {}, tails: {} })
export const noteRel = (id: string): string => `${NOTE_DIR}/${id}.md`
export const validNoteId = (id: string): boolean => /^[a-z0-9-]{3,40}$/i.test(id)

/** 새 id — 시각(36진) + 무작위 두 자. 사람이 봐도 짧다 */
export function newNoteId(now = Date.now(), rnd = Math.random): string {
  return `${now.toString(36)}${Math.floor(rnd() * 1296).toString(36).padStart(2, '0')}`
}

const SEC = { body: '내용', links: '링크', files: '첨부', prompt: '프롬프트', images: '사진', history: '지난 경위' } as const
type Key = keyof typeof SEC
/** 우리가 닫은 코드 상자라는 표시 — 읽을 때 닫은 줄째 뗀다 */
const SHUT = '<!-- 코드 닫음 -->'
const shut = (md: string): string => { const on = openFence(md); return on ? `${md}\n${on}\n${SHUT}` : md }
const unshut = (md: string): string => (md.endsWith(`\n${SHUT}`) ? md.slice(0, -SHUT.length - 1).replace(/\n[^\n]*$/, '') : md)
/** 내용 안의 큰 제목은 `###` 로 내린다 — `#` · `##` 는 이 파일이 쓴다 */
export const calmHeads = (md: string): string => { const l = md.split('\n'), code = codeLines(l, true); return l.map((x, i) => (code[i] ? x : x.replace(/^#{1,2}(?=\s)/, '###'))).join('\n') }
const un = (s: string): string => { try { return decodeURIComponent(s) } catch { return s } }
/** `- [이름](주소) 뒤에 붙인 말` — 주소는 `<…>` 로 두르거나, 안 두르면 짝이 맞는 괄호까지 */
const LINK = /^\s*[-*]\s*\[((?:\\.|[^\]\\])*)\]\((?:<([^>]+)>|((?:[^()]|\([^()]*\))+))\)(.*)$/, BARE = /^\s*[-*]\s*<?(https?:\/\/[^\s<>]+)>?(.*)$/

export function parseNote(md: string): TodoNote {
  const n = emptyNote()
  const buf: Record<Key | 'rest', string[]> = { body: [], links: [], files: [], prompt: [], images: [], history: [], rest: [] }
  let cur: Key | 'rest' | null = null
  const lines = md.replace(/\r\n/g, '\n').split('\n'), inCode = codeLines(lines)
  for (const [i, l] of lines.entries()) {
    const code = inCode[i], h1 = code ? null : /^#\s+(.*)$/.exec(l)
    if (h1 && !n.title && cur === null) { n.title = h1[1].trim(); continue }
    const h2 = code ? null : /^##\s+(.*)$/.exec(l)
    if (h2) {
      const t = h2[1].trim()
      cur = (Object.keys(SEC) as Key[]).find((k) => SEC[k] === t) ?? 'rest'
      if (cur === 'rest') buf.rest.push(l)
      continue
    }
    buf[cur ?? 'body'].push(l)   // 첫 절보다 앞에 적은 글도 내용이다
  }
  const trim = (a: string[]) => a.join('\n').replace(/^\n+|\n+$/g, '')
  const text = (a: string[]) => unshut(trim(a)); n.body = text(buf.body); n.prompt = text(buf.prompt); n.history = text(buf.history); n.rest = trim(buf.rest)
  const odd = (k: 'links' | 'files' | 'images', l: string) => { if (l.trim()) (n.extra[k] ??= []).push(l) }, tail = (k: string, s: string) => { if (s.trim()) n.tails[k] = s.trimEnd() }
  for (const l of buf.images) {
    const m = /!\[[^\]]*\]\(((?:[^()]|\([^()]*\))+)\)/.exec(l) ?? /!\[\[([^\]|]+)/.exec(l)
    if (!m) { odd('images', l); continue }
    const name = un(m[1].trim()).replace(/^\.\.\//, '').replace(/^todo\.assets\//, '')
    if (!name || name.includes('/')) odd('images', l); else if (!n.images.includes(name)) n.images.push(name)
  }
  for (const l of buf.links) {
    const m = LINK.exec(l), b = m ? null : BARE.exec(l), url = m?.[2] ?? m?.[3] ?? b?.[1] ?? ''
    if (!isUrl(url)) { odd('links', l); continue }
    if (!n.links.some((x) => x.url === url)) { n.links.push({ url, title: m ? m[1].replace(/\\(.)/g, '$1') : url }); tail(url, m?.[4] ?? b?.[2] ?? '') }
  }
  for (const l of buf.files) {
    const m = LINK.exec(l), to = m ? m[2] ?? m[3] : '', rel = to && !/^[a-z][a-z0-9+.-]*:/i.test(to) ? fromNote(un(to)) : ''
    if (!rel) { odd('files', l); continue }
    if (!n.files.includes(rel)) { n.files.push(rel); tail(rel, m![4]) }
  }
  return n
}
/** 세부 파일(`todo.assets/notes/`)에서 본 경로 ↔ 봇 폴더에서 본 경로 */
const fromNote = (p: string): string => norm(`${NOTE_DIR}/${p}`)
const toNote = (rel: string): string => (rel.startsWith(`${ASSET_DIR}/`) ? `../${rel.slice(ASSET_DIR.length + 1)}` : `../../${rel}`)
/** `a/../b` 를 편다. 폴더 밖으로 나가는 `../` 는 앞에 남는다 */
export function norm(p: string): string { const out: string[] = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..' && out.length && out[out.length - 1] !== '..') out.pop(); else out.push(s) } return out.join('/') }
/** 폴더가 바뀔 때 — 볼트 기준 폴더 `from` 에서 본 경로를 `to` 에서 본 경로로 */
export function rebase(rel: string, from: string, to: string): string {
  const a = norm(`${from}/${rel}`).split('/'), b = norm(to).split('/').filter(Boolean); let i = 0; while (i < b.length && i < a.length - 1 && a[i] === b[i]) i++
  return [...b.slice(i).map(() => '..'), ...a.slice(i)].join('/')
}
/** 링크로 받는 주소 — 웹만 */
export const isUrl = (s: string): boolean => /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(s.trim())
const esc = (s: string): string => s.replace(/\s+/g, ' ').replace(/([\\[\]])/g, '\\$1').trim()

export function formatNote(n: TodoNote): string {
  const out: string[] = [`# ${n.title.trim() || '할 일'}`, '']
  const list = (k: 'links' | 'files' | 'images', l: string[]) => { const x = [...l, ...(n.extra[k] ?? [])]; if (x.length) out.push(`## ${SEC[k]}`, ...x, '') }, end = (k: string) => n.tails[k] ?? ''
  // 주소에 괄호가 있으면 `<…>` 로 두른다. 경로의 % 는 풀 때 다른 글자가 되지 않게 적는다
  const url = (u: string) => { const s = u.replace(/[<>]/g, encodeURIComponent); return /[()]/.test(s) ? `<${s}>` : s }, path = (p: string) => p.replace(/[%<>]/g, encodeURIComponent)
  if (n.body.trim()) out.push(`## ${SEC.body}`, shut(calmHeads(n.body.replace(/^\n+|\s+$/g, ''))), '')
  list('links', n.links.map((l) => `- [${esc(l.title) || l.url}](${url(l.url)})${end(l.url)}`))
  list('files', n.files.map((f) => `- [${esc(f.split('/').pop()!)}](<${path(toNote(f))}>)${end(f)}`))
  if (n.prompt.trim()) out.push(`## ${SEC.prompt}`, shut(n.prompt.trim()), '')
  list('images', n.images.map((f) => `![](../${encodeURI(f).replace(/\(/g, '%28').replace(/\)/g, '%29')})`))
  if (n.history.trim()) out.push(`## ${SEC.history}`, shut(n.history.trim()), '')
  if (n.rest.trim()) out.push(n.rest.trim(), '')
  return out.join('\n')
}

export const isEmptyNote = (n: TodoNote): boolean => !n.prompt.trim() && !n.images.length && !n.history.trim() && !n.rest.trim() && !n.body.trim() && !n.links.length && !n.files.length && !Object.keys(n.extra).length
/** TD · 우리가 복사해 둔 첨부의 이름 — `<id>-원래이름`. 같은 이름이 있으면 번호 */
export function fileName(id: string, original: string, taken: readonly string[]): string {
  const base = original.normalize('NFC').replace(/[/\\:*?"<>|\x00-\x1f#[\]()]/g, ' ').replace(/\s+/g, ' ').replace(/^\.+/, '').trim().slice(-80) || '파일', dot = base.lastIndexOf('.'), stem = dot > 0 ? base.slice(0, dot) : base, ext = dot > 0 ? base.slice(dot) : ''
  for (let i = 1; ; i++) { const f = `${id}-${stem}${i > 1 ? `-${i}` : ''}${ext}`; if (!taken.includes(f)) return f }
}

/** 사진 파일 이름 — `<id>-<n>.<ext>`. 확장자는 그림 것만 받는다 */
export const IMAGE_EXT = /\.(png|jpe?g|gif|webp|heic|heif)$/i
export function imageName(id: string, original: string, taken: readonly string[]): string | null {
  const ext = (IMAGE_EXT.exec(original)?.[1] ?? '').toLowerCase()
  if (!ext) return null
  // 번호는 확장자와 상관없이 하나씩 — `-1.png` 옆에 `-1.jpg` 가 생기면 «사진 1» 이 둘이 된다
  const stems = new Set(taken.map((f) => f.replace(/\.[^.]+$/, '')))
  for (let i = 1; i < 1000; i++) { if (!stems.has(`${id}-${i}`)) return `${id}-${i}.${ext === 'jpeg' ? 'jpg' : ext}` }
  return null
}

/**
 * 🔴 **TP-7 · 봇 줄 설명은 120자까지** — 넘치면 문장 경계에서 끊고 나머지는 세부 파일 «지난 경위» 로 내린다.
 *    이 폴더 todo.md 의 봇 줄 중앙값이 334자였다(12/8 실측) — 경위·진행 기록이 줄에 계속 붙었다.
 *    끝의 «— 약 N분 · 첫 행동: …» 꼬리는 지킨다(카드가 보여 주는 시작 장벽 정보).
 */
export const BOT_DESC_MAX = 120
export function splitDesc(desc: string, max = BOT_DESC_MAX): { head: string; rest: string } {
  const d = desc.trim()
  if (d.length <= max) return { head: d, rest: '' }
  const tailM = /\s*—\s*약\s*\d+\s*(분|시간)[^—]*$/.exec(d)
  const tail = tailM ? tailM[0].trim() : ''
  const body = tailM ? d.slice(0, tailM.index).trim() : d
  const room = Math.max(40, max - (tail ? tail.length + 3 : 0))
  if (body.length <= room) return { head: d, rest: '' }
  // 문장 끝(. · 다 · ) · ·) 중 room 안의 마지막
  let cut = -1
  const re = /[.!?。](?=\s)|다\.?(?=\s)|\)(?=\s)|\s·\s/g
  for (let m = re.exec(body); m; m = re.exec(body)) { const end = m.index + m[0].length; if (end <= room) cut = end; else break }
  if (cut < 20) cut = room
  const head = body.slice(0, cut).replace(/[\s·,]+$/, '').trim()
  const rest = body.slice(cut).replace(/^[\s·,]+/, '').trim()
  return { head: `${head}…${tail ? ` ${tail}` : ''}`, rest }
}
