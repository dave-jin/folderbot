/**
 * 입력칸 칩을 클립보드로 — **복사·잘라내기·붙여넣기에서 칩이 살아남고, 바깥 앱에는 쓸 수 있는 글로 간다** (DY · 2026-11-30 Dave:
 * *«이미지 칩은 복사 했다가 다시 붙여넣기 하니깐 없어지네»* · *«이 블록 하나가 뭔가 클립보드에도 잘 붙고 이식도 좋고 하면 좋겠다»*).
 *
 * 🔴 종전에는 브라우저 기본 복사에 맡겼다. 칩(`contenteditable=false` span)은 **화면 글자**(이름+폴더 «스크린샷.png첨부»)로 들어가
 *    `@이름` 토큰이 아니었고, 잘라내면 글에서 칩이 빠지는 순간 첨부 목록에서도 빠져 되살릴 근거가 없었다 — 그래서 사라졌다.
 * - 우리 칸끼리는 `CLIP_MIME` 에 글 조각과 칩 정보(이름·절대 경로·폴더인가)를 싣는다. 붙이는 칸이 모르는 칩은 첨부로 들인다 —
 *   다른 세션·다른 봇의 입력칸에 붙여도 칩으로 선다.
 * - 바깥(터미널·메모·다른 채팅)에는 `text/plain` 으로 **칩 자리에 파일의 절대 경로**를 둔다. `@이름` 은 이 앱 밖에서 뜻이 없다.
 * ⚠ 미리보기 주소(`/api/…raw?token=`)는 싣지 않는다 — 토큰이 OS 클립보드로 새 나간다. 붙인 칸이 경로로 다시 만든다.
 */
import { findChips } from './chipFind'

export const CLIP_MIME = 'application/x-fb-chips'

export interface ClipChip { name: string; abs: string; dir?: boolean }
export interface ChipClip { v: 1; text: string; chips: ClipChip[] }
/** 칸이 아는 칩 — 이름 → 경로 */
export type KnownChips = Record<string, { abs: string; dir?: boolean; busy?: boolean }>

/** 바깥 앱용 글 — 칩 토큰을 절대 경로로(폴더는 끝에 `/`) */
export function plainOf(text: string, known: KnownChips): string {
  let out = ''; let at = 0
  for (const h of findChips(text, Object.keys(known))) {
    const k = known[h.name]
    out += text.slice(at, h.index) + (k.dir ? `${k.abs.replace(/\/+$/, '')}/` : k.abs)
    at = h.end
  }
  return out + text.slice(at)
}

/** 고른 글 조각 → 클립보드 두 갈래. 올리는 중인 칩은 경로가 아직 없으니 칩으로 싣지 않는다(글자 `@이름` 으로 남는다) */
export function encodeClip(text: string, known: KnownChips): { plain: string; data: ChipClip } {
  const ready: KnownChips = Object.fromEntries(Object.entries(known).filter(([, k]) => !k.busy && !!k.abs))
  const seen = new Set<string>()
  const chips: ClipChip[] = []
  for (const h of findChips(text, Object.keys(ready))) {
    if (seen.has(h.name)) continue
    seen.add(h.name)
    const k = ready[h.name]
    chips.push(k.dir ? { name: h.name, abs: k.abs, dir: true } : { name: h.name, abs: k.abs })
  }
  return { plain: plainOf(text, ready), data: { v: 1, text, chips } }
}

/** 클립보드 글 → 칩 묶음. 모양이 틀리면 null(바깥이 평문으로 붙인다) */
export function decodeClip(raw: string): ChipClip | null {
  let d: unknown
  try { d = JSON.parse(raw) } catch { return null }
  if (!d || typeof d !== 'object') return null
  const o = d as { v?: unknown; text?: unknown; chips?: unknown }
  if (o.v !== 1 || typeof o.text !== 'string' || !Array.isArray(o.chips)) return null
  const chips: ClipChip[] = []
  for (const c of o.chips) {
    if (!c || typeof c !== 'object') return null
    const x = c as { name?: unknown; abs?: unknown; dir?: unknown }
    if (typeof x.name !== 'string' || !x.name || typeof x.abs !== 'string' || !x.abs.startsWith('/')) return null
    chips.push(x.dir === true ? { name: x.name, abs: x.abs, dir: true } : { name: x.name, abs: x.abs })
  }
  return { v: 1, text: o.text, chips }
}

/**
 * 붙일 계획 — 넣을 글과 새로 들일 첨부.
 * - 이 칸이 이미 같은 파일(같은 경로)을 알면 토큰 그대로, 들일 것 없음.
 * - 이름은 같은데 **다른 파일**이면 칩으로 세우지 않고 그 자리에 경로를 쓴다 — 엉뚱한 파일이 붙어 가면 안 된다.
 * - 모르는 이름이면 첨부로 들인다.
 */
export function planPaste(clip: ChipClip, known: KnownChips): { text: string; adopt: ClipChip[] } {
  const clash: KnownChips = {}
  const adopt: ClipChip[] = []
  for (const c of clip.chips) {
    const k = known[c.name]
    if (!k) adopt.push(c)
    else if (k.abs !== c.abs) clash[c.name] = { abs: c.abs, dir: c.dir }
  }
  return { text: Object.keys(clash).length ? plainOf(clip.text, clash) : clip.text, adopt }
}
