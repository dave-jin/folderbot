import { findChips } from './chipFind'
import { ATTACH_HEAD } from './attach'

/**
 * AP2 · **첨부는 섞이지 않고 제자리에 선다** (2027-01-01 Dave: *«클립보드를 연속으로 붙여넣을때 이전 클립보드가 교체되거나 위치를 제대로 올리지 못하는 등»*).
 *
 * 🔴 글 속 칩은 이름(`@이름`)으로 첨부와 이어진다 — 그래서 **이름이 겹치면 첨부가 사라졌다.** 붙여넣은 그림의 이름이 `스크린샷_시분` 이라
 *    같은 분에 둘을 붙이면 이름이 같았고, 둘째는 칩이 안 서고, 올라간 뒤 이름을 바꿀 때 첫째의 칩을 가로챘다(첫 그림은 말없이 빠진 채 전송).
 * ⇒ 이름표는 **붙이는 순간 겹치지 않게 정하고 그 뒤로 바꾸지 않는다.** 디스크의 파일 이름이 이름표와 다르면 보낼 때 꼬리에 함께 적는다(`attachTail`).
 */
export interface PlaceAtt { rel: string; abs: string; name?: string; dir?: boolean; uploading?: boolean }
export interface Span { s: number; e: number }

const base = (p: string) => p.replace(/\/+$/, '').split('/').pop() || p
/** 글 속 이름표 — `name` 이 있으면 그것, 없으면 파일 이름 */
export const attName = (a: Pick<PlaceAtt, 'rel' | 'name'>): string => a.name ?? base(a.rel)

/** 아직 안 쓰인 이름 — `a.png` → `a_2.png`. 글에 이미 글자로 적힌 이름은 상관없다(칩 목록과만 견준다) */
export function freeName(name: string, taken: Iterable<string>): string {
  const t = new Set(taken); if (!t.has(name)) return name
  const dot = name.lastIndexOf('.'), a = dot > 0 ? name.slice(0, dot) : name, b = dot > 0 ? name.slice(dot) : ''
  for (let i = 2; ; i++) if (!t.has(`${a}_${i}${b}`)) return `${a}_${i}${b}`
}

/** 그림 번호 — 붙인 차례대로 1부터. 하나를 빼면 뒤가 당겨진다(글 속 칩과 썸네일이 같은 셈을 쓴다) */
const PIC = /\.(png|jpe?g|gif|webp|avif|heic|bmp)$/i
export const isPicAtt = (a: PlaceAtt): boolean => !a.dir && PIC.test(attName(a))
export function picNos(list: PlaceAtt[]): Map<string, number> { const m = new Map<string, number>(); for (const a of list) if (isPicAtt(a)) m.set(a.rel, m.size + 1); return m }

/** 칩을 그 자리에 — 고른 글이 있으면 갈아 끼우고, 앞뒤가 글자면 한 칸 띄운다. `caret` 은 칩 뒤(띄어쓰기 뒤) */
export function putChips(text: string, names: string[], at: Span): { text: string; caret: number } {
  if (!names.length) return { text, caret: at.e }
  const s = Math.max(0, Math.min(at.s, text.length)), e = Math.max(s, Math.min(at.e, text.length)), head = text.slice(0, s), tail = text.slice(e)
  const mid = `${head && !/\s$/.test(head) ? ' ' : ''}${names.map((n) => `@${n}`).join(' ')}`
  const sp = /^[^\S\n]/.test(tail) ? '' : ' '   // 뒤에 이미 띄어쓰기가 있으면 그것을 쓴다
  return { text: head + mid + sp + tail, caret: head.length + mid.length + 1 }
}

/** 이름표 하나를 글에서 뺀다 — 띄어쓰기 하나를 같이 거둔다 */
export function dropChip(text: string, names: string[], name: string): string {
  let out = text
  for (const h of findChips(text, names).filter((x) => x.name === name).reverse()) {
    let a = h.index, b = h.end
    if (out[b] === ' ') b++; else if (a > 0 && out[a - 1] === ' ') a--
    out = out.slice(0, a) + out.slice(b)
  }
  return out
}

/**
 * 보내는 말 — 본문 + 첨부 꼬리. 그림에는 화면에 보인 번호를, 파일 이름이 글 속 이름표와 다르면 이름표를 함께 적는다.
 * 사람이 «#2 처럼» 이라고 써도 봇이 어느 파일인지 안다. 거꾸로 읽는 것은 `attach.splitAttach`.
 */
export function attachTail(text: string, list: PlaceAtt[]): string {
  if (!list.length) return text
  const nos = picNos(list), on = new Set(findChips(text, list.map(attName)).map((h) => h.name))
  const line = (a: PlaceAtt) => {
    const no = nos.get(a.rel), nm = attName(a), note = [a.dir ? '폴더 — 안의 파일들' : '', no ? `이미지 #${no}` : '', on.has(nm) && nm !== base(a.abs) ? `글 속 @${nm}` : ''].filter(Boolean).join(' · ')
    return `- ${a.abs}${a.dir ? '/' : ''}${note ? ` (${note})` : ''}`
  }
  return `${text || '첨부한 파일을 봐 줘.'}\n\n${ATTACH_HEAD}\n${list.map(line).join('\n')}`
}

/**
 * 기기에 남은 초안을 되살린다 — 올리던 중에 창이 새로 열리면 그 첨부는 끝날 일이 없다(종전에는 경로 없는 첨부가 그대로 나갔다).
 * `done` 은 이 창에서 시작한 올리기의 결과: 있으면 그 결과로 바꾸고, `'going'` 이면 기다리고, 없거나 실패(null)면 글에서도 뺀다.
 */
export function mendDraft<T extends PlaceAtt>(text: string, list: T[], done: (key: string) => T | 'going' | null | undefined): { text: string; attach: T[] } {
  const out: T[] = [], bad: string[] = []
  for (const a of list) {
    if (!a.uploading) { out.push(a); continue }
    const r = done(a.rel); if (r === 'going') out.push(a); else if (r) out.push(r); else bad.push(attName(a))
  }
  const names = list.map(attName); return { text: bad.reduce((t, n) => dropChip(t, names, n), text), attach: out }
}

const two = (n: number) => String(n).padStart(2, '0')
/** 붙여넣은 그림의 이름 — 파인더에서 복사한 파일은 제 이름, 화면 캡처(`image.png`)는 `스크린샷_시분초` */
export function pasteName(name: string, mime: string, d = new Date()): string {
  if (name && !/^image\.\w+$/i.test(name)) return name
  return `스크린샷_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}.${(mime.split('/')[1] ?? 'png').replace('jpeg', 'jpg').replace(/\W.*$/, '')}`
}
