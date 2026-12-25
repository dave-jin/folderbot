import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ymd } from '../core/due'
import { PAST_FILE, PAST_HEAD, addLine, deleteLine, editLine, foldDone, moveLine, parseTodo, pastBlock, setDueLine, setMetaLine, toggleAndMove, toggleLine, type LineMeta } from '../core/todo'
import { docItems } from '../core/docTodo'
import { ASSET_DIR, NOTE_DIR, emptyNote, formatNote, imageName, newNoteId, noteRel, parseNote, splitDesc, validNoteId, type TodoNote } from '../core/todoNote'
import type { TodoItem } from '../core/types'
import { atomicWrite } from './paths'

export function todoPath(botAbs: string): string { return join(botAbs, 'todo.md') }
export function readTodo(botAbs: string): TodoItem[] {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return []
  return parseTodo(readFileSync(p, 'utf8'))
}
export function todoToggle(botAbs: string, line: number, done: boolean): TodoItem[] {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return []
  atomicWrite(p, toggleAndMove(readFileSync(p, 'utf8'), line, done, done ? ymd(new Date()) : undefined))   // TP-7 · 끝낸 날
  // TP-7 · 첫 이전(사람이 누른 «옮기기»)을 마친 폴더만 — 끝낸 지 30일 넘은 줄을 저절로 접는다(날짜 없는 줄은 건드리지 않는다)
  if (done && existsSync(join(botAbs, PAST_FILE))) todoFold(botAbs, false)
  return readTodo(botAbs)
}
/**
 * TP-7 · 끝난 줄 접기 — todo.md 에서 빼서 todo-past.md 끝에 덧붙인다(지우지 않는다).
 * `undated` = 날짜 없는 끝난 줄도(첫 이전 — 사람이 패널 단추로 누른다). 옮긴 줄 수를 돌려준다.
 */
export function todoFold(botAbs: string, undated: boolean): number {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return 0
  const r = foldDone(readFileSync(p, 'utf8'), new Date(), { undated })
  if (!r.count) return 0
  const pp = join(botAbs, PAST_FILE)
  const past = existsSync(pp) ? readFileSync(pp, 'utf8') : PAST_HEAD
  atomicWrite(pp, past.replace(/\n*$/, '\n') + pastBlock(r.moved, ymd(new Date())))   // 먼저 옮길 곳에 쓰고
  atomicWrite(p, r.md)                                                                // 그다음 뺀다 — 중간에 죽어도 줄이 사라지지 않는다
  return r.count
}
/** TP-7 · 접을 수 있는 줄 수 — 패널 단추에 «N개» 로 보인다 */
export function todoFoldPeek(botAbs: string): { dated: number; all: number; past: boolean } {
  const p = todoPath(botAbs)
  const past = existsSync(join(botAbs, PAST_FILE))
  if (!existsSync(p)) return { dated: 0, all: 0, past }
  const md = readFileSync(p, 'utf8'); const now = new Date()
  return { dated: foldDone(md, now).count, all: foldDone(md, now, { undated: true }).count, past }
}
export function todoAdd(botAbs: string, title: string, desc: string, by: 'me' | 'bot', section = '', meta: Omit<Partial<LineMeta>, 'by'> = {}): TodoItem[] {
  const p = todoPath(botAbs)
  const md = existsSync(p) ? readFileSync(p, 'utf8') : ''
  // 🔴 TP-7 · 봇 줄 설명은 120자까지 — 넘친 경위는 그 할 일의 세부 파일 «지난 경위» 로(사람이 쓴 줄은 그대로)
  const { head, rest } = by === 'bot' ? splitDesc(desc) : { head: desc, rest: '' }
  atomicWrite(p, addLine(md, title, head, by, section, meta))
  if (rest) {
    const it = readTodo(botAbs).filter((t) => t.title === title && t.desc === head && !t.done && !t.note).pop()
    if (it) noteWrite(botAbs, it.line, { history: rest })
  }
  return readTodo(botAbs)
}
export function todoEdit(botAbs: string, line: number, title: string, desc: string, due?: string | null, rel?: string): TodoItem[] { return rewrite(botAbs, rel, (md) => editLine(md, line, title, desc, due)) }
/** UN · 한 줄 고치기 — `rel` 이 없으면 todo.md, 있으면 그 문서(번호가 붙은 줄만 할 일) */
function rewrite(botAbs: string, rel: string | undefined, f: (md: string) => string): TodoItem[] {
  const p = rel ? join(botAbs, rel) : todoPath(botAbs)
  if (!existsSync(p)) return []
  const md = readFileSync(p, 'utf8'), next = f(md); if (next !== md) atomicWrite(p, next)
  return rel ? docItems(next) : parseTodo(next)
}
/** UN · 문서의 체크 — 제자리에서 바꾼다(문서에는 «완료» 절이 없다) */
export function docToggle(botAbs: string, rel: string, line: number, done: boolean): TodoItem[] { return rewrite(botAbs, rel, (md) => toggleLine(md, line, done, done ? ymd(new Date()) : undefined)) }
/** UN · 문서에서 지운 줄 되돌리기 — 있던 자리에 그대로 */
export function docInsert(botAbs: string, rel: string, line: number, raw: string): TodoItem[] {
  return rewrite(botAbs, rel, (md) => { const nl = md.includes('\r\n') ? '\r\n' : '\n', lines = md.split(/\r?\n/); lines.splice(Math.min(line, lines.length), 0, raw); return lines.join(nl) })
}
/** CK-1 · 마감만 바꾸기(칩 → 날짜 고르기) */
export function todoDue(botAbs: string, line: number, due: string | null): TodoItem[] {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return []
  atomicWrite(p, setDueLine(readFileSync(p, 'utf8'), line, due))
  return readTodo(botAbs)
}
/** 표식만 바꾸기 — 제안 → 정식(CK-3 [넣기]) · 짝 id 달기(CK-2) */
export function todoMeta(botAbs: string, line: number, patch: Partial<LineMeta>, rel?: string): TodoItem[] { return rewrite(botAbs, rel, (md) => setMetaLine(md, line, patch)) }
export function todoDelete(botAbs: string, line: number, rel?: string): TodoItem[] { return rewrite(botAbs, rel, (md) => deleteLine(md, line)) }
export function todoMove(botAbs: string, from: number, before: number | null): TodoItem[] {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return []
  atomicWrite(p, moveLine(readFileSync(p, 'utf8'), from, before))
  return readTodo(botAbs)
}
export function todoContext(botAbs: string): string {
  const items = readTodo(botAbs).filter((t) => !t.done)
  if (!items.length) return ''
  return `현재 todo.md 미완료 ${items.length}건:\n` + items.map((t) => `- ${t.title}${t.desc ? `: ${t.desc}` : ''}${t.due ? ` (마감 ${t.due})` : ''}${t.sched ? ` (할 날 ${t.sched}${t.at ? ` ${t.at}` : ''})` : ''}${t.proposed ? ' (봇 제안 · 사람이 아직 안 넣음)' : t.by === 'bot' ? ' (봇이 남김)' : ''}`).join('\n')
}

/* ───────── TP-3 · 할 일 세부 파일(사진 · 프롬프트 · 지난 경위) ───────── */

/** 세부 파일 읽기 — 표식이 없거나 파일이 없으면 빈 것 */
export function noteRead(botAbs: string, id: string | undefined, title = ''): TodoNote {
  if (!id || !validNoteId(id)) return emptyNote(title)
  const p = join(botAbs, noteRel(id))
  if (!existsSync(p)) return emptyNote(title)
  const n = parseNote(readFileSync(p, 'utf8'))
  return { ...n, title: title || n.title }
}

/**
 * 그 줄의 세부 파일을 고친다 — 없으면 id 를 새로 만들고 줄 끝에 `<!-- note:ID -->` 를 단다.
 * `patch` 에 없는 칸은 그대로 둔다. 돌려주는 `items` 는 표식이 붙은 뒤의 목록이다.
 */
export function noteWrite(botAbs: string, line: number, patch: Partial<Pick<TodoNote, 'prompt' | 'images' | 'history'>>): { items: TodoItem[]; note: TodoNote; id: string } | null {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return null
  const item = parseTodo(readFileSync(p, 'utf8')).find((t) => t.line === line)
  if (!item) return null
  let id = item.note && validNoteId(item.note) ? item.note : ''
  if (!id) { id = newNoteId(); atomicWrite(p, setMetaLine(readFileSync(p, 'utf8'), line, { note: id })) }
  const cur = noteRead(botAbs, id, item.title)
  const next: TodoNote = { ...cur, title: item.title, ...(patch.prompt !== undefined ? { prompt: patch.prompt } : {}), ...(patch.images !== undefined ? { images: patch.images } : {}), ...(patch.history !== undefined ? { history: patch.history } : {}) }
  const dir = join(botAbs, NOTE_DIR); if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  atomicWrite(join(botAbs, noteRel(id)), formatNote(next))
  return { items: readTodo(botAbs), note: next, id }
}

/** 사진 더하기 — `todo.assets/<id>-<n>.<ext>` 로 저장하고 세부 파일 «사진» 에 잇는다 */
export function noteImageAdd(botAbs: string, line: number, original: string, buf: Buffer): { items: TodoItem[]; note: TodoNote; file: string } | { error: string } {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return { error: 'todo.md 가 없어요' }
  const item = parseTodo(readFileSync(p, 'utf8')).find((t) => t.line === line)
  if (!item) return { error: '그 할 일을 못 찾았어요' }
  // 먼저 id 를 정한다(표식 달기) — 사진 이름이 id 를 머리로 쓴다
  const base = noteWrite(botAbs, line, {}); if (!base) return { error: '세부 파일을 못 만들었어요' }
  const dir = join(botAbs, ASSET_DIR); if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const file = imageName(base.id, original, base.note.images.concat(existsSyncList(dir)))
  if (!file) return { error: '그림 파일만 붙일 수 있어요(png · jpg · gif · webp · heic)' }
  writeFileSync(join(dir, file), buf)
  const r = noteWrite(botAbs, line, { images: [...base.note.images, file] })!
  return { items: r.items, note: r.note, file }
}
function existsSyncList(dir: string): string[] { try { return readdirSync(dir) } catch { return [] } }

/** 사진 빼기 — 세부 파일에서 떼고, 우리가 만든 이름(`<id>-n.ext`)이면 파일도 지운다(사람이 × 를 누른 일이다) */
export function noteImageDel(botAbs: string, line: number, file: string): { items: TodoItem[]; note: TodoNote } | null {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return null
  const item = parseTodo(readFileSync(p, 'utf8')).find((t) => t.line === line)
  if (!item?.note) return null
  const cur = noteRead(botAbs, item.note, item.title)
  if (!cur.images.includes(file)) return { items: readTodo(botAbs), note: cur }
  const r = noteWrite(botAbs, line, { images: cur.images.filter((f) => f !== file) })
  if (r && file.startsWith(`${item.note}-`) && !file.includes('/')) { try { rmSync(join(botAbs, ASSET_DIR, file)) } catch { /* 이미 없음 */ } }
  return r ? { items: r.items, note: r.note } : null
}
