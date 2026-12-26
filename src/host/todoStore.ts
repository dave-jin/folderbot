import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ymd } from '../core/due'
import { PAST_FILE, PAST_HEAD, addLine, deleteLine, editLine, foldDone, moveLine, newTodoId, parseTodo, pastBlock, rollLine, setDueLine, setMetaLine, toggleAndMove, toggleLine, type LineMeta } from '../core/todo'
import { docItems } from '../core/docTodo'
import { ASSET_DIR, NOTE_DIR, emptyNote, fileName, formatNote, imageName, newNoteId, noteRel, parseNote, rebase, splitDesc, validNoteId, type TodoNote } from '../core/todoNote'
import type { TodoItem } from '../core/types'
import { atomicWrite } from './paths'

export function todoPath(botAbs: string): string { return join(botAbs, 'todo.md') }
export function readTodo(botAbs: string): TodoItem[] {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return []
  return parseTodo(readFileSync(p, 'utf8'))
}
export function todoToggle(botAbs: string, line: number, done: boolean): TodoItem[] { return todoCheck(botAbs, line, done).items }
/** 끝냄 · 무르기 — `line` 은 그 줄이 지금 선 자리(무를 때), `next` 는 반복이라 새로 선 날 */
export function todoCheck(botAbs: string, line: number, done: boolean): { items: TodoItem[]; line: number; next?: string } {
  const p = todoPath(botAbs)
  if (!existsSync(p)) return { items: [], line }
  const r = done ? roll(botAbs, undefined, line) : unroll(botAbs, undefined, line)
  atomicWrite(p, toggleAndMove(readFileSync(p, 'utf8'), r.line, done, done ? ymd(new Date()) : undefined))   // TP-7 · 끝낸 날
  // TP-7 · 첫 이전(사람이 누른 «옮기기»)을 마친 폴더만 — 끝낸 지 30일 넘은 줄을 저절로 접는다(날짜 없는 줄은 건드리지 않는다)
  if (done && existsSync(join(botAbs, PAST_FILE))) todoFold(botAbs, false)
  return { items: readTodo(botAbs), ...r }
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
export function todoAdd(botAbs: string, title: string, desc: string, by: 'me' | 'bot', section = '', meta: Omit<Partial<LineMeta>, 'by'> = {}, done = false): TodoItem[] {
  const p = todoPath(botAbs)
  const md = existsSync(p) ? readFileSync(p, 'utf8') : ''
  // 🔴 TP-7 · 봇 줄 설명은 120자까지 — 넘친 경위는 그 할 일의 세부 파일 «지난 경위» 로(사람이 쓴 줄은 그대로).
  //    세부 파일이 이미 달린 줄은 되돌리거나 옮기는 줄이라 자르지 않는다 — 넘긴 글을 받을 곳을 못 찾아 잃는다
  const { head, rest } = by === 'bot' && !meta.note ? splitDesc(desc) : { head: desc, rest: '' }
  atomicWrite(p, addLine(md, title, head, by, section, meta, done))
  if (rest) {
    const it = readTodo(botAbs).filter((t) => t.title === title && t.desc === head && t.done === done && !t.note).pop()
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
/**
 * RP · 반복하는 일을 끝내면 다음 날짜의 줄이 생긴다(`core/todo` 의 rollLine). 어디서 끝내든(플래너 · 폴더 화면 · 집중 · 봇 도구) 이 길을 지난다.
 * 세부 파일은 새 번호로 베낀다 — 내용 속 체크는 비우고, 우리가 복사해 둔 첨부는 같은 파일을 가리킨다. 돌려주는 것은 끝낼 줄의 자리다.
 */
function roll(botAbs: string, rel: string | undefined, line: number, over = false): { line: number; next?: string } {
  const p = rel ? join(botAbs, rel) : todoPath(botAbs), md = readFileSync(p, 'utf8'), was = (rel ? docItems(md) : parseTodo(md)).find((t) => t.line === line); if (!was?.rep || was.done !== over) return { line }
  const fresh = { id: newTodoId(), note: newNoteId() }, r = rollLine(md, line, ymd(new Date()), fresh); if (!r) return { line }
  if (r.next?.note && validNoteId(r.next.note)) { const n = noteRead(botAbs, r.next.note, was.title), dir = join(botAbs, NOTE_DIR); if (!existsSync(dir)) mkdirSync(dir, { recursive: true }); atomicWrite(join(botAbs, noteRel(fresh.note)), formatNote({ ...n, history: '', body: n.body.replace(/^(\s*[-*] )\[[xX]\]/gm, '$1[ ]') })) }
  atomicWrite(p, r.md); rolled.set(`${botAbs}|${rel ?? ''}|${was.title}`, { rep: r.rep, ...(r.next ? { id: r.next.id } : {}) }); return { line: r.line, ...(r.next ? { next: r.next.day } : {}) }
}
/** RP · 봇이나 편집기가 파일에서 바로 `[x]` 로 바꾼 반복 — 다음 줄을 마저 만든다. 고친 것이 없으면 null */
export function rollDone(botAbs: string, rel?: string): TodoItem[] | null {
  const p = rel ? join(botAbs, rel) : todoPath(botAbs), read = () => { const md = readFileSync(p, 'utf8'); return rel ? docItems(md) : parseTodo(md) }; let n = 0
  for (let i = 0; i < 20; i++) { const t = read().find((x) => x.done && x.rep); if (!t) break; roll(botAbs, rel, t.line, true); n++ }
  return n ? read() : null
}
/** 끝냄을 무르면 방금 생긴 다음 줄을 거두고 반복을 돌려준다. 앱을 다시 켰거나 다음 줄에 손을 댔으면 둘 다 그대로 둔다 */
const rolled = new Map<string, { rep: string; id?: string }>()
function unroll(botAbs: string, rel: string | undefined, line: number): { line: number } {
  const p = rel ? join(botAbs, rel) : todoPath(botAbs), md = readFileSync(p, 'utf8'), l = rel ? docItems(md) : parseTodo(md), was = l.find((t) => t.line === line); if (!was?.done) return { line }
  const k = `${botAbs}|${rel ?? ''}|${was.title}`, r = rolled.get(k); if (!r) return { line }
  rolled.delete(k); const next = r.id ? l.find((t) => t.id === r.id && !t.done && t.title === was.title) : undefined; if (r.id && !next) return { line }
  const back = setMetaLine(md, line, { rep: r.rep }); atomicWrite(p, next ? deleteLine(back, next.line) : back)
  if (next?.note && next.note !== was.note && validNoteId(next.note)) { try { rmSync(join(botAbs, noteRel(next.note))) } catch { /* 이미 없음 */ } }
  return { line: next && next.line < line ? line - 1 : line }
}

/** UN · 문서의 체크 — 제자리에서 바꾼다(문서에는 «완료» 절이 없다) */
export function docToggle(botAbs: string, rel: string, line: number, done: boolean): { items: TodoItem[]; next?: string } { const r = done ? roll(botAbs, rel, line) : unroll(botAbs, rel, line); return { ...r, items: rewrite(botAbs, rel, (md) => toggleLine(md, r.line, done, done ? ymd(new Date()) : undefined)) } }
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
  return `현재 todo.md 미완료 ${items.length}건:\n` + items.map((t) => `- ${t.title}${t.desc ? `: ${t.desc}` : ''}${t.tags ? ` ${t.tags.map((v) => `#${v}`).join(' ')}` : ''}${t.flag ? ' (중요)' : ''}${t.note ? ` (자세한 내용 ${noteRel(t.note)})` : ''}${t.due ? ` (마감 ${t.due})` : ''}${t.sched ? ` (할 날 ${t.sched}${t.at ? ` ${t.at}` : ''})` : ''}${t.proposed ? ' (봇 제안 · 사람이 아직 안 넣음)' : t.by === 'bot' ? ' (봇이 남김)' : ''}`).join('\n')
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

export type NotePatch = Partial<Omit<TodoNote, 'title' | 'rest' | 'extra' | 'tails'>>
/**
 * 그 줄의 세부 파일을 고친다 — 없으면 id 를 새로 만들고 줄 끝에 `<!-- note:ID -->` 를 단다.
 * `patch` 에 없는 칸은 그대로 둔다. 돌려주는 `items` 는 표식이 붙은 뒤의 목록이다.
 */
export function noteWrite(botAbs: string, line: number, patch: NotePatch, rel?: string): { items: TodoItem[]; note: TodoNote; id: string } | null {
  const p = rel ? join(botAbs, rel) : todoPath(botAbs), list = () => { const md = readFileSync(p, 'utf8'); return rel ? docItems(md) : parseTodo(md) }
  if (!existsSync(p)) return null
  const item = list().find((t) => t.line === line)
  if (!item) return null
  let id = item.note && validNoteId(item.note) ? item.note : ''
  if (!id) { id = newNoteId(); atomicWrite(p, setMetaLine(readFileSync(p, 'utf8'), line, { note: id })) }
  const cur = noteRead(botAbs, id, item.title)
  const next: TodoNote = { ...cur, title: item.title, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) }
  const dir = join(botAbs, NOTE_DIR); if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  atomicWrite(join(botAbs, noteRel(id)), formatNote(next))
  return { items: list(), note: next, id }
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

/* ───────── TD · 상세 편집 — 첨부와 폴더 옮기기 ───────── */

/** 첨부 더하기 — 그림은 «사진» 으로, 나머지는 `todo.assets/<id>-이름` 으로 복사해 «첨부» 에 잇는다 */
export function noteFileAdd(botAbs: string, line: number, original: string, buf: Buffer, rel?: string): { items: TodoItem[]; note: TodoNote; id: string; file: string } | null {
  const base = noteWrite(botAbs, line, {}, rel); if (!base) return null
  const dir = join(botAbs, ASSET_DIR); if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const taken = existsSyncList(dir), img = imageName(base.id, original, base.note.images.concat(taken)), file = img ?? fileName(base.id, original, taken)
  writeFileSync(join(dir, file), buf)
  const r = noteWrite(botAbs, line, img ? { images: [...base.note.images, file] } : { files: [...base.note.files, `${ASSET_DIR}/${file}`] }, rel)!
  return { ...r, file }
}
/** 떼어 낸 우리 사본을 지운다 — 되돌릴 틈을 준 뒤에 부른다. 그사이 다시 붙었으면 그대로 */
export function assetSweep(botAbs: string, id: string, file: string): void {
  if (!validNoteId(id) || !file.startsWith(`${id}-`) || file.includes('/')) return
  const n = noteRead(botAbs, id); if (n.images.includes(file) || n.files.includes(`${ASSET_DIR}/${file}`)) return
  try { rmSync(join(botAbs, ASSET_DIR, file)) } catch { /* 이미 없음 */ }
}
/**
 * 세부 파일과 우리 사본을 다른 폴더로 **복사**한다. 줄까지 옮긴 뒤 `noteDrop` 으로 옛것을 지운다 — 중간에 죽어도 잃지 않는다.
 * `from` · `to` 는 볼트 기준 폴더다. 볼트 안 파일을 가리키는 첨부는 새 자리에서 본 경로로 고친다.
 */
export function noteCopy(from: { abs: string; rel: string }, to: { abs: string; rel: string }, id: string): boolean {
  if (!validNoteId(id) || !existsSync(join(from.abs, noteRel(id)))) return false
  const n = noteRead(from.abs, id), own = existsSyncList(join(from.abs, ASSET_DIR)).filter((f) => f.startsWith(`${id}-`))
  // 우리가 이름 짓지 않은 것(사람이 손으로 넣은 파일)은 원본을 둔 채 — 첨부는 새 자리에서 가리키고, 사진은 그 폴더의 것만 보여서 사본을 만든다
  const ours = (f: string) => own.includes(f)
  mkdirSync(join(to.abs, NOTE_DIR), { recursive: true })
  for (const f of own) copyFileSync(join(from.abs, ASSET_DIR, f), join(to.abs, ASSET_DIR, f))
  const images = n.images.map((f) => {
    const src = join(from.abs, ASSET_DIR, f); if (ours(f) || !existsSync(src)) return f
    const name = imageName(id, f, n.images.concat(existsSyncList(join(to.abs, ASSET_DIR)))) ?? f
    copyFileSync(src, join(to.abs, ASSET_DIR, name), constants.COPYFILE_EXCL); return name
  })
  const path = (f: string) => (f.startsWith(`${ASSET_DIR}/`) && ours(f.slice(ASSET_DIR.length + 1)) ? f : rebase(f, from.rel, to.rel)), files = n.files.map(path)
  atomicWrite(join(to.abs, noteRel(id)), formatNote({ ...n, images, files, tails: { ...n.tails, ...Object.fromEntries(n.files.filter((f) => n.tails[f]).map((f) => [path(f), n.tails[f]])) } }))
  return true
}
export function noteDrop(botAbs: string, id: string): void {
  if (!validNoteId(id)) return
  for (const f of [noteRel(id), ...existsSyncList(join(botAbs, ASSET_DIR)).filter((x) => x.startsWith(`${id}-`)).map((x) => `${ASSET_DIR}/${x}`)]) { try { rmSync(join(botAbs, f)) } catch { /* 이미 없음 */ } }
}
/** 섹션 고치기 — todo.md 한 장을 통째로 바꾼다. 바뀐 것이 없으면 null */
export function todoRewrite(botAbs: string, f: (md: string) => string): { items: TodoItem[]; before: string; after: string } | null {
  const p = todoPath(botAbs), before = existsSync(p) ? readFileSync(p, 'utf8') : '', after = f(before)
  if (after === before) return null
  atomicWrite(p, after); return { items: parseTodo(after), before, after }
}
