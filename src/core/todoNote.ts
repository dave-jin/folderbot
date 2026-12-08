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
 * ## 프롬프트
 * PARA AI 2회차 슬라이드 뒷부분을 읽고 …
 *
 * ## 사진
 * ![](../ab12-1.png)
 *
 * ## 지난 경위
 * 11/20 … (봇이 줄에서 덜어 낸 설명)
 * ```
 * ⚠ 모르는 절은 그대로 둔다(`rest`) — 사람이 손으로 적은 것을 잃지 않는다.
 */

export const NOTE_DIR = 'todo.assets/notes'
export const ASSET_DIR = 'todo.assets'

export interface TodoNote {
  title: string
  prompt: string
  /** `todo.assets/` 안 파일 이름들 */
  images: string[]
  history: string
  /** 우리가 모르는 절들 — 원문 그대로 */
  rest: string
}

export const emptyNote = (title = ''): TodoNote => ({ title, prompt: '', images: [], history: '', rest: '' })
export const noteRel = (id: string): string => `${NOTE_DIR}/${id}.md`
export const validNoteId = (id: string): boolean => /^[a-z0-9-]{3,40}$/i.test(id)

/** 새 id — 시각(36진) + 무작위 두 자. 사람이 봐도 짧다 */
export function newNoteId(now = Date.now(), rnd = Math.random): string {
  return `${now.toString(36)}${Math.floor(rnd() * 1296).toString(36).padStart(2, '0')}`
}

const SEC = { prompt: '프롬프트', images: '사진', history: '지난 경위' } as const

export function parseNote(md: string): TodoNote {
  const n = emptyNote()
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  let cur: 'prompt' | 'images' | 'history' | 'rest' | null = null
  const buf: Record<'prompt' | 'images' | 'history' | 'rest', string[]> = { prompt: [], images: [], history: [], rest: [] }
  for (const l of lines) {
    const h1 = /^#\s+(.*)$/.exec(l)
    if (h1 && !n.title && cur === null) { n.title = h1[1].trim(); continue }
    const h2 = /^##\s+(.*)$/.exec(l)
    if (h2) {
      const t = h2[1].trim()
      cur = t === SEC.prompt ? 'prompt' : t === SEC.images ? 'images' : t === SEC.history ? 'history' : 'rest'
      if (cur === 'rest') buf.rest.push(l)
      continue
    }
    if (cur) buf[cur].push(l)
  }
  const trim = (a: string[]) => a.join('\n').replace(/^\n+|\n+$/g, '')
  n.prompt = trim(buf.prompt)
  n.history = trim(buf.history)
  n.rest = trim(buf.rest)
  for (const l of buf.images) {
    const m = /!\[[^\]]*\]\(([^)]+)\)/.exec(l) ?? /!\[\[([^\]|]+)/.exec(l)
    if (!m) continue
    const name = decodeURI(m[1].trim()).replace(/^\.\.\//, '').replace(/^todo\.assets\//, '')
    if (name && !name.includes('/') && !n.images.includes(name)) n.images.push(name)
  }
  return n
}

export function formatNote(n: TodoNote): string {
  const out: string[] = [`# ${n.title.trim() || '할 일'}`, '']
  if (n.prompt.trim()) out.push(`## ${SEC.prompt}`, n.prompt.trim(), '')
  if (n.images.length) out.push(`## ${SEC.images}`, ...n.images.map((f) => `![](../${encodeURI(f)})`), '')
  if (n.history.trim()) out.push(`## ${SEC.history}`, n.history.trim(), '')
  if (n.rest.trim()) out.push(n.rest.trim(), '')
  return out.join('\n')
}

export const isEmptyNote = (n: TodoNote): boolean => !n.prompt.trim() && !n.images.length && !n.history.trim() && !n.rest.trim()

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
