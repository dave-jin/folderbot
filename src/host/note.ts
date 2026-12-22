import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { NOTES_CONF, addLine, isDay, mergeNote, noteDir, noteRel, type NoteData, type NoteRecord } from '../core/note'
import { pairRuns, type RunEventLike } from '../core/routineBoard'
import { ymd } from '../core/due'
import type { Bot, Frame } from '../core/types'
import { DayError } from './day'
import { saveDoc, verOf, type ConflictBook } from './docSave'
import { resolveNFDeep } from './files'
import { atomicWrite } from './paths'

/**
 * 하루 노트의 호스트 쪽 (NT · 2026-12-21) — 읽기 · 저장 · 한 줄 덧붙이기 · 사진.
 *
 * - 자리는 볼트의 `.folderbot/notes.json` 이 정한다. 없으면 볼트의 `데일리/`. 파일은 첫 글자를 적을 때 생긴다.
 * - 저장은 «내가 고치기 시작한 글»(`was`)을 함께 받는다. 그사이 파일이 바뀌었으면 줄 단위로 합치고(`core/note` mergeNote),
 *   같은 줄을 둘 다 고쳤으면 지금 파일은 그대로 두고 내 글을 «충돌 사본» 으로 옆에 둔다(문서 칸과 같은 장부 — `docSave.ts`).
 */
export interface NoteDeps {
  root: string
  orchId: string
  bots: () => Bot[]
  events: () => RunEventLike[]
  hasSession: (id: string) => boolean
  book: ConflictBook
  broadcast: (f: Frame) => void
}
export const NOTE_IMG = '첨부'

export class NoteService {
  constructor(private d: NoteDeps) {}
  dir(): string { try { return noteDir((JSON.parse(readFileSync(join(this.d.root, NOTES_CONF), 'utf8')) as { dir?: unknown }).dir) } catch { return noteDir(undefined) } }
  private abs(rel: string): string { return resolveNFDeep(this.d.root, rel) }
  private read(rel: string): string | null { const a = this.abs(rel); return existsSync(a) ? readFileSync(a, 'utf8') : null }
  private day(v: unknown): string { if (!isDay(v)) throw new DayError(400, '날짜를 못 읽었어요'); return v }
  /** 폴더는 처음 적을 때 생긴다 */
  private write(rel: string, text: string): void { const a = this.abs(rel); mkdirSync(dirname(a), { recursive: true }); atomicWrite(a, text); this.sent() }
  /** 파일이 바뀌었다 — 화면은 오케스트레이터(볼트)의 파일 소식을 듣고 노트도 다시 읽는다 */
  private sent(): void { this.d.broadcast({ ev: 'files', botId: this.d.orchId }) }

  records(day: string): NoteRecord[] {
    const bots = new Map(this.d.bots().map((b) => [b.id, b]))
    return pairRuns(this.d.events()).filter((r) => r.end && r.result !== 'skip' && ymd(new Date(r.end)) === day && bots.has(r.botId))
      .map((r) => { const b = bots.get(r.botId)!; return { botId: r.botId, ...(this.d.hasSession(r.run) ? { sid: r.run } : {}), name: r.routine, folder: b.orchestrator ? '오케스트레이터' : b.displayName || b.name, at: r.end!, ok: r.result !== 'fail' && r.result !== 'timeout' } })
      .sort((a, b) => b.at - a.at)
  }
  data(v: unknown = ymd(new Date())): NoteData {
    const day = this.day(v), rel = noteRel(this.dir(), day)
    return { day, rel, text: this.read(rel) ?? '', records: this.records(day) }
  }

  save(v: unknown, text: string, was: string): NoteData {
    const day = this.day(v), rel = noteRel(this.dir(), day), cur = this.read(rel)
    if (cur === null && !text.trim()) return this.data(day)   // 빈 글로 빈 파일을 만들지 않는다
    if (cur === text) return this.data(day)
    const next = cur === null ? text : mergeNote(was, text, cur)
    if (next !== null) { this.write(rel, next); return this.data(day) }
    const r = saveDoc({ botId: this.d.orchId, botAbs: this.d.root, rel, abs: this.abs(rel), text, base: verOf(was), book: this.d.book })
    this.sent()
    return { ...this.data(day), ...(r.ok ? {} : { copy: r.conflict.copy }) }
  }

  /** 폰이 다시 보낸 것을 두 번 적지 않게 */
  private seen: string[] = []
  add(v: unknown, line: string, qid = ''): NoteData {
    const day = this.day(v); if (!line.trim()) throw new DayError(400, '적을 말이 비었어요')
    if (qid && this.seen.includes(qid)) return this.data(day)
    const rel = noteRel(this.dir(), day)
    this.write(rel, addLine(this.read(rel) ?? '', line))
    if (qid) this.seen = [...this.seen, qid].slice(-200)
    return this.data(day)
  }

  /** 노트에 붙인 사진 — 노트 폴더의 `첨부/` 에 두고, 노트에서 부를 경로(`첨부/이름`)를 돌려준다. 덮어쓰지 않는다 */
  image(name: string, buf: Buffer): { rel: string; abs: string; size: number } {
    const dir = this.abs(`${this.dir()}/${NOTE_IMG}`); mkdirSync(dir, { recursive: true })
    const dot = name.lastIndexOf('.'), stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : ''
    let n = name; for (let i = 2; existsSync(join(dir, n)); i++) n = `${stem}_${i}${ext}`
    writeFileSync(join(dir, n), buf); this.sent()
    return { rel: `${NOTE_IMG}/${n}`, abs: join(dir, n), size: buf.length }
  }
}
