import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { splitAttach } from '../../src/core/attach'
import type { Bot, SessionInfo } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import { giveTask, type GiveDeps } from '../../src/host/give'

let root: string, day: DayService, made: (Partial<SessionInfo> & { id: string })[], sent: { bot: string; sid: string; text: string }[], failed: string[], full: string | null, wrote: number, d: GiveDeps
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8')
const bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
const tick = () => new Promise((r) => setTimeout(r, 5))
const row = (title: string) => day.tasks('2026-12-26', 1).todos.find((t) => t.title === title)!
const at = (title: string) => { const t = row(title); return { who: t.botId, line: t.line, title } }
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fb-give-')); made = []; sent = []; failed = []; full = null; wrote = 0
  mkdirSync(join(root, '강의/todo.assets/notes'), { recursive: true }); mkdirSync(join(root, '책')); writeFileSync(join(root, '강의/슬라이드.md'), '#')
  writeFileSync(join(root, '강의/todo.md'), '# 할 일\n\n- [ ] 강의안: 초안 다듬기 📅 2026-12-30\n- [ ] 봇 제안 <!-- bot:proposed -->\n- [x] 끝난 일\n'); writeFileSync(join(root, 'todo.md'), '# todo\n\n- [ ] 우유 사기\n')
  const bots = [bot('orch', '', true), bot('b1', '강의'), bot('b2', '책')]
  day = new DayService({ root, dataDir: mkdtempSync(join(tmpdir(), 'fb-dd-')), host: () => 'mac', bots: () => bots, inboxRel: () => undefined, broadcast: () => {}, noteTitle: () => {} })
  d = {
    day, orchId: 'orch', bot: (id) => bots.find((b) => b.id === id), sessions: (t) => made.filter((s) => s.task === t) as SessionInfo[], room: () => full,
    open: (botId, name, task) => { const id = `s_${made.length + 1}`; made.push({ id, botId, name, task, state: 'idle', cliSessionId: null, createdAt: Date.now(), lastActivity: Date.now(), pending: [] }); return id },
    send: (b, sid, text) => { if (text.includes('터져라')) throw new Error('자리가 없어요'); sent.push({ bot: b, sid, text }) }, fail: (sid, why) => failed.push(`${sid} ${why}`), write: async () => { wrote++; return '초안을 읽고 다듬어 줘.' }
  }
})
afterEach(() => day.sync.close())

describe('PO · 폴더로 넘기기', () => {
  it('할 일 이름의 새 세션에 시킬 말 · 내용 · 링크 · 첨부를 실어 보내고, 줄에는 번호만 남긴다', async () => {
    const t = row('강의안'); day.save('b1', t.line, '강의안', { body: '한 번에 읽히게\n\n- 표 줄이기', links: [{ url: 'https://a.kr/x', title: '참고' }], files: ['슬라이드.md'] })
    const r = giveTask(d, at('강의안')); expect(r).toMatchObject({ sid: 's_1', botId: 'b1', made: true }); expect(made[0].name).toBe('강의안'); await tick()
    const id = row('강의안').id!; expect(id).toHaveLength(8); expect(made[0].task).toBe(id); expect(md('강의')).not.toContain('s_1')
    const { body, files } = splitAttach(sent[0].text); expect(body.startsWith('초안을 읽고 다듬어 줘.')).toBe(true); expect(body).toContain('- 표 줄이기'); expect(body).toContain('- 참고 https://a.kr/x'); expect(body).toContain('적힌 곳: todo.md'); expect(files.map((f) => f.abs)).toEqual([join(root, '강의/슬라이드.md')])
  })
  it('지은 시킬 말은 할 일에 남아 다음에는 다시 짓지 않는다. 고쳐 쓴 말이 있으면 그 말로 간다', async () => {
    giveTask(d, at('강의안')); await tick(); giveTask(d, { ...at('강의안'), again: true }); await tick(); expect(wrote).toBe(1)
    giveTask(d, { ...at('강의안'), again: true, prompt: '표만 고쳐 줘' }); await tick(); expect(wrote).toBe(1); expect(sent[2].text.startsWith('표만 고쳐 줘')).toBe(true)
  })
  it('두 번 눌러도 세션은 하나다. 더 열라고 하면 하나 더 연다', () => {
    const a = giveTask(d, at('강의안')), b = giveTask(d, at('강의안')); expect(b).toMatchObject({ sid: a.sid, made: false }); expect(made).toHaveLength(1)
    giveTask(d, { ...at('강의안'), again: true }); expect(made).toHaveLength(2)
  })
  it('도는 세션이 없으면 다시 넘길 때 새 세션이 열린다', () => { giveTask(d, at('강의안')); Object.assign(made[0], { cliSessionId: 'c', lastReplyAt: 5, readAt: 5 }); expect(giveTask(d, at('강의안'))).toMatchObject({ sid: 's_2', made: true }) })
  it('인박스의 일은 폴더를 골라야 하고, 고르면 그 폴더로 옮겨 간 뒤 시작한다', async () => {
    expect(() => giveTask(d, at('우유 사기'))).toThrow('어느 폴더로'); expect(made).toHaveLength(0)
    giveTask(d, { ...at('우유 사기'), to: 'b2' }); await tick(); expect(md('책')).toContain('우유 사기'); expect(md('')).not.toContain('우유'); expect(row('우유 사기')).toMatchObject({ botId: 'b2', id: made[0].task }); expect(sent[0].bot).toBe('b2')
  })
  it('오케스트레이터에게 맡기면 할 일은 제자리에 있고 세션만 거기서 돈다', () => { giveTask(d, { ...at('강의안'), to: 'orch' }); expect(made[0].botId).toBe('orch'); expect(row('강의안').botId).toBe('b1'); giveTask(d, { ...at('우유 사기'), to: 'orch' }); expect(row('우유 사기').botId).toBe('inbox') })
  it('자리가 없으면 옮기기 전에 거절한다', () => { full = '세션 4개가 모두 일하는 중이에요'; expect(() => giveTask(d, { ...at('우유 사기'), to: 'b2' })).toThrow('4개가'); expect(md('')).toContain('우유 사기'); expect(made).toHaveLength(0) })
  it('제안 · 끝낸 일 · 그사이 바뀐 줄은 넘기지 않는다', () => {
    const p = day.tasks('2026-12-26', 1).proposals[0]; expect(() => giveTask(d, { who: 'b1', line: p.line, title: p.title })).toThrow('제안'); expect(() => giveTask(d, { who: 'b1', line: 4, title: '끝난 일' })).toThrow('이미 끝낸'); expect(() => giveTask(d, { who: 'b1', line: 2, title: '다른 이름' })).toThrow('바뀌었'); expect(made).toHaveLength(0)
  })
  it('시작하지 못하면 까닭을 세션에 남긴다', async () => { giveTask(d, { ...at('강의안'), prompt: '터져라' }); await tick(); expect(failed).toEqual(['s_1 자리가 없어요']) })
  it('이름을 고치고 폴더를 옮겨도 번호가 따라가고, 세션을 지우면 한 일이 지난 경위에 한 번만 남는다', () => {
    giveTask(d, at('강의안')); const id = made[0].task!; day.edit('b1', row('강의안').line, '강의안', { title: '강의안 2판' }); day.assign(row('강의안 2판').line, '강의안 2판', 'b2', 'b1'); expect(row('강의안 2판')).toMatchObject({ id, botId: 'b2' })
    day.trace(id, '세션 «강의안» — 표를 셋으로 줄였어요'); day.trace(id, '세션 «강의안» — 표를 셋으로 줄였어요'); expect(day.byTask(id)!.note.past.map((x) => x.text)).toEqual(['세션 «강의안» — 표를 셋으로 줄였어요'])
  })
})
