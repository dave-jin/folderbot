import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Bot, SessionInfo } from '../../src/core/types'
import { DayService } from '../../src/host/day'
import type { TodoAsk } from '../../src/core/todoPrompt'
import { giveTask, type GiveDeps, type GiveDraft } from '../../src/host/give'

let root: string, day: DayService, made: (Partial<SessionInfo> & { id: string })[], filled: (GiveDraft & { bot: string; sid: string })[], box: Map<string, string>, failed: string[], wrote: number, asked: TodoAsk[], d: GiveDeps
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8')
const bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
const tick = () => new Promise((r) => setTimeout(r, 5))
const row = (title: string) => day.tasks('2026-12-26', 1).todos.find((t) => t.title === title)!
const at = (title: string) => { const t = row(title); return { who: t.botId, line: t.line, title } }
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fb-give-')); made = []; filled = []; box = new Map(); failed = []; wrote = 0; asked = []
  mkdirSync(join(root, '강의/todo.assets/notes'), { recursive: true }); mkdirSync(join(root, '책')); writeFileSync(join(root, '강의/슬라이드.md'), '#')
  writeFileSync(join(root, '강의/todo.md'), '# 할 일\n\n- [ ] 강의안: 초안 다듬기 📅 2026-12-30\n- [ ] 봇 제안 <!-- bot:proposed -->\n- [x] 끝난 일\n'); writeFileSync(join(root, 'todo.md'), '# todo\n\n- [ ] 우유 사기\n')
  const bots = [bot('orch', '', true), bot('b1', '강의'), bot('b2', '책')]
  day = new DayService({ root, dataDir: mkdtempSync(join(tmpdir(), 'fb-dd-')), host: () => 'mac', bots: () => bots, inboxRel: () => undefined, broadcast: () => {}, noteTitle: () => {} })
  d = {
    day, orchId: 'orch', bot: (id) => bots.find((b) => b.id === id), sessions: (t) => made.filter((s) => s.task === t) as SessionInfo[],
    open: (botId, name, task, loose) => { const id = `s_${made.length + 1}`; made.push({ id, botId, name, task, ...(loose ? { loose } : {}), state: 'idle', unsent: 'fill', cliSessionId: null, createdAt: Date.now(), lastActivity: Date.now(), pending: [] }); return id },
    blank: (_b, sid) => !box.get(sid), refill: (sid) => { made.find((s) => s.id === sid)!.unsent = 'fill' },
    fill: (b, sid, v) => { if (v.text.includes('터져라')) throw new Error('못 적었어요'); filled.push({ bot: b, sid, ...v }); box.set(sid, v.text); made.find((s) => s.id === sid)!.unsent = 'ready' }, fail: (sid, why) => failed.push(`${sid} ${why}`), write: async (t) => { wrote++; asked.push(t); return '초안을 읽고 다듬어 줘.' }
  }
})
afterEach(() => day.sync.close())

describe('PO · GD · 폴더로 넘기기', () => {
  it('할 일 이름의 새 세션 입력칸에 시킬 말 · 내용 · 링크 · 첨부를 채우고(보내지 않는다), 줄에는 번호만 남긴다', async () => {
    const t = row('강의안'); day.save('b1', t.line, '강의안', { body: '한 번에 읽히게\n\n- 표 줄이기', links: [{ url: 'https://a.kr/x', title: '참고' }], files: ['슬라이드.md'] })
    const r = giveTask(d, at('강의안')); expect(r).toMatchObject({ sid: 's_1', botId: 'b1', made: true, info: { id: 's_1', unsent: 'fill' } }); expect(made[0].name).toBe('강의안'); await tick()
    const id2 = row('강의안').id!; expect(id2).toHaveLength(8); expect(made[0].task).toBe(id2); expect(md('강의')).not.toContain('s_1'); expect(made[0].unsent).toBe('ready')
    // 입력칸에는 지시문만. 내용 · 링크는 «☐ 할 일» 칩이 가리키는 세부 파일에 있고, 짓는 쪽에는 재료로 간다
    const note = day.byTask(id2)!.t.note!; expect(filled[0].text).toBe('초안을 읽고 다듬어 줘.'); expect(filled[0].attach).toEqual([{ rel: `todo.assets/notes/${note}.md`, abs: join(root, `강의/todo.assets/notes/${note}.md`), name: '☐ 강의안' }, { rel: '슬라이드.md', abs: join(root, '강의/슬라이드.md') }])
    expect(readFileSync(filled[0].attach[0].abs, 'utf8')).toContain('- 표 줄이기'); expect(asked[0]).toMatchObject({ title: '강의안', due: '2026-12-30', links: [{ url: 'https://a.kr/x', title: '참고' }], files: ['슬라이드.md'], images: 0 }); expect(asked[0].desc).toContain('- 표 줄이기')
  })
  it('🔴 프로젝트 없이 여는 것과 관리자에게 맡기는 것은 서로의 안 보낸 대화를 열지 않는다', () => {
    const o = giveTask(d, { ...at('우유 사기'), to: 'orch' }), l = giveTask(d, at('우유 사기')); expect(l.sid).not.toBe(o.sid); expect(made.map((s) => !!s.loose)).toEqual([false, true])
    expect(giveTask(d, { ...at('우유 사기'), to: 'orch' }).sid).toBe(o.sid); expect(giveTask(d, at('우유 사기')).sid).toBe(l.sid)
  })
  it('지은 시킬 말은 할 일에 남아 다음에는 다시 짓지 않는다. 고쳐 쓴 말이 있으면 그 말로 간다', async () => {
    giveTask(d, at('강의안')); await tick(); giveTask(d, { ...at('강의안'), again: true }); await tick(); expect(wrote).toBe(1)
    giveTask(d, { ...at('강의안'), again: true, prompt: '표만 고쳐 줘' }); await tick(); expect(wrote).toBe(1); expect(filled[2].text.startsWith('표만 고쳐 줘')).toBe(true)
  })
  it('GD · 모델이 못 지으면 기본 문장으로 채우고 할 일에는 남기지 않는다. 다른 폴더의 봇에게는 그 폴더에서 본 자리로 칩을 건다', async () => {
    d.write = async () => null; giveTask(d, { ...at('강의안'), to: 'orch' }); await tick(); expect(filled[0].text).toContain('«강의안»(초안 다듬기)'); expect(day.byTask(made[0].task!)!.note.prompt).toBe('')
    expect(filled[0].attach).toEqual([{ rel: '강의/todo.md', abs: join(root, '강의/todo.md'), name: '☐ 강의안' }])
  })
  it('두 번 눌러도 세션은 하나다. 더 열라고 하면 하나 더 연다', () => {
    const a = giveTask(d, at('강의안')), b = giveTask(d, at('강의안')); expect(b).toMatchObject({ sid: a.sid, made: false }); expect(made).toHaveLength(1)
    giveTask(d, { ...at('강의안'), again: true }); expect(made).toHaveLength(2)
  })
  it('GD · 안 보낸 세션이 있으면 다시 넘겨도 그 세션이고, 고쳐 둔 글은 덮지 않는다. 비워 뒀으면 다시 채운다', async () => {
    const a = giveTask(d, at('강의안')); await tick(); box.set(a.sid, '내가 고친 글'); expect(giveTask(d, at('강의안'))).toMatchObject({ sid: a.sid, made: false, info: { unsent: 'ready' } }); await tick(); expect(filled).toHaveLength(1)
    box.set(a.sid, ''); expect(giveTask(d, at('강의안'))).toMatchObject({ sid: a.sid, info: { unsent: 'fill' } }); giveTask(d, at('강의안')); await tick(); expect(filled).toHaveLength(2); expect(made).toHaveLength(1)
  })
  it('GD · 도는 세션이 있으면 안 보낸 것보다 그것이 먼저다', () => { giveTask(d, at('강의안')); giveTask(d, { ...at('강의안'), again: true }); Object.assign(made[1], { unsent: undefined, state: 'running' }); expect(giveTask(d, at('강의안'))).toMatchObject({ sid: 's_2', made: false }) })
  it('도는 세션이 없으면 다시 넘길 때 새 세션이 열린다', () => { giveTask(d, at('강의안')); Object.assign(made[0], { unsent: undefined, cliSessionId: 'c', lastReplyAt: 5, readAt: 5 }); expect(giveTask(d, at('강의안'))).toMatchObject({ sid: 's_2', made: true }) })
  it('OT · 인박스의 일은 폴더를 안 고르면 프로젝트 없는 대화로 열리고, 고르면 그 폴더로 옮겨 간 뒤 그 세션에 채운다', async () => {
    const a = giveTask(d, at('우유 사기')); expect(a).toMatchObject({ botId: 'orch', made: true }); expect(made[0]).toMatchObject({ loose: true }); expect(md('')).toContain('우유'); made.length = 0; filled.length = 0; await tick(); filled.length = 0
    giveTask(d, { ...at('우유 사기'), to: 'b2' }); await tick(); expect(md('책')).toContain('우유 사기'); expect(md('')).not.toContain('우유'); expect(row('우유 사기')).toMatchObject({ botId: 'b2', id: made[0].task }); expect(filled[0].bot).toBe('b2')
  })
  it('오케스트레이터에게 맡기면 할 일은 제자리에 있고 세션만 거기서 돈다. 인박스의 일만 «폴더 없는 일» 로 짓는다', async () => { giveTask(d, { ...at('강의안'), to: 'orch' }); expect(made[0].botId).toBe('orch'); expect(row('강의안').botId).toBe('b1'); giveTask(d, { ...at('우유 사기'), to: 'orch' }); expect(row('우유 사기').botId).toBe('inbox'); await tick(); expect(asked.map((x) => !!x.orch)).toEqual([false, true]) })
  it('제안 · 끝낸 일 · 그사이 바뀐 줄은 넘기지 않는다', () => {
    const p = day.tasks('2026-12-26', 1).proposals[0]; expect(() => giveTask(d, { who: 'b1', line: p.line, title: p.title })).toThrow('제안'); expect(() => giveTask(d, { who: 'b1', line: 4, title: '끝난 일' })).toThrow('이미 끝낸'); expect(() => giveTask(d, { who: 'b1', line: 2, title: '다른 이름' })).toThrow('바뀌었'); expect(made).toHaveLength(0)
  })
  it('채우지 못하면 까닭을 세션에 남긴다', async () => { giveTask(d, { ...at('강의안'), prompt: '터져라' }); await tick(); expect(failed).toEqual(['s_1 못 적었어요']) })
  it('이름을 고치고 폴더를 옮겨도 번호가 따라가고, 세션을 지우면 한 일이 지난 경위에 한 번만 남는다', () => {
    giveTask(d, at('강의안')); const id = made[0].task!; day.edit('b1', row('강의안').line, '강의안', { title: '강의안 2판' }); day.assign(row('강의안 2판').line, '강의안 2판', 'b2', 'b1'); expect(row('강의안 2판')).toMatchObject({ id, botId: 'b2' })
    day.trace(id, '세션 «강의안» — 표를 셋으로 줄였어요'); day.trace(id, '세션 «강의안» — 표를 셋으로 줄였어요'); expect(day.byTask(id)!.note.past.map((x) => x.text)).toEqual(['세션 «강의안» — 표를 셋으로 줄였어요'])
  })
})
