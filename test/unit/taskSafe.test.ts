import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lostDone, lostMove, lostOf, lostPut, revive } from '../../src/client/lostText'
import type { Bot } from '../../src/core/types'
import { emptyLedger, planSync, pullRemote } from '../../src/core/akiflowSync'
import { ymd } from '../../src/core/due'
import { readText, splitPast, writeText } from '../../src/core/taskText'
import { addLine, followItem, moveSection, moveToSection, parseTodo, todoSections } from '../../src/core/todo'
import { calmHeads, emptyNote, formatNote, parseNote } from '../../src/core/todoNote'
import { DayService } from '../../src/host/day'
import { Gcal } from '../../src/host/gcal'
import { FakeGoogle } from '../fixtures/fake-google'

/** TD · 적은 글과 자료를 잃지 않는다 (2026-12-26 배포 앞 코드 검토에서 나온 것들) */
const NOTE0 = { body: '', history: '' }
describe('세부 파일 — 무엇을 적어도 뒤 절을 삼키지 않는다', () => {
  const full = { links: [{ url: 'https://a.kr', title: '가' }], files: ['todo.assets/abc-계획.pdf'], prompt: '해 줘\n```\n예시\n```', images: ['abc-1.png'], history: '→ 12/1: 시작' }
  it.each(['```\nnpm run dev', '```npm run dev```', '앞\n~~~js\n# 주석\n', '- ```\n## 코드\n```\n끝', '````\n```\n안쪽'])('내용 %j', (body) => {
    const n = { ...emptyNote('일'), ...full, body: calmHeads(body.trim()) }, one = parseNote(formatNote(n)); expect(one).toEqual(n); expect(parseNote(formatNote(one))).toEqual(n)
  })
  it('맡길 글이 안 닫힌 코드로 끝나도 사진과 경위가 남는다', () => { const n = { ...emptyNote('일'), ...full, prompt: '```\n열린 채' }; expect(parseNote(formatNote(n))).toEqual(n) })
  it('사람이 손으로 적다 만 코드 상자도 다음 절을 삼키지 않는다', () => { const n = parseNote('# 일\n\n## 내용\n```\n코드\n\n## 링크\n- [가](https://a.kr)\n'); expect(n.links).toHaveLength(1); expect(n.body).toBe('```\n코드') })
  it('주소의 괄호와 이름의 % 를 지킨다', () => {
    const n = { ...emptyNote('일'), links: [{ url: 'https://ko.wikipedia.org/wiki/A_(B)', title: 'A' }, { url: 'https://a.kr/%ED%95%9C?q=(1', title: 'B' }], files: ['todo.assets/ab-report%20final.pdf', '02/100% 확인 #1.pdf', '02/a%2Fb.md'] }
    expect(parseNote(formatNote(n))).toEqual(n)
  })
  it('손이나 봇이 적은 줄을 지우지 않는다', () => {
    const src = '# 일\n\n머리말\n\n## 링크\n- https://a.com\n- [나](https://b.com) — 꼭 볼 것\n- 전화로 물어볼 것\n\n## 첨부\n- [[x.pdf]]\n- [표](<../ab-표.xlsx>) (3쪽)\n\n## 사진\n![](../ab-1.png)\n찍은 날 12/1\n'
    const n = parseNote(src), out = formatNote({ ...n, body: `${n.body}\n더` }); expect(n.links.map((l) => l.url)).toEqual(['https://a.com', 'https://b.com']); expect(n.files).toEqual(['todo.assets/ab-표.xlsx'])
    for (const s of ['머리말', 'https://a.com', '— 꼭 볼 것', '- 전화로 물어볼 것', '- [[x.pdf]]', '(3쪽)', '찍은 날 12/1']) expect(out).toContain(s)
    expect(formatNote(parseNote(out))).toBe(out)
  })
})
describe('줄의 글 — 날짜 · 시간 · 첫 행동', () => {
  it('날짜 사이의 화살표는 경위가 아니다', () => {
    const D = '일정 12/5 → 12/11 — 약 30분 · 첫 행동: 메일 열기'; expect(splitPast(D)).toEqual({ head: D, past: [] }); expect(readText(D, NOTE0)).toMatchObject({ body: '일정 12/5 → 12/11', min: 30, first: '메일 열기', past: [] })
    const w = writeText('마감 12/5 → 12/11', NOTE0, { body: '마감 12/5 → 12/11 로 미룸' }); expect(w.desc).toContain('12/11'); expect(splitPast('읽는다 → 12/11 Dave 확인 → 12/12: 끝').past).toHaveLength(2)
  })
  it('내용에 시간이 여러 번 나와도 걸리는 시간은 그대로고 경위가 쌓이지 않는다', () => {
    for (const body of ['강의 약 60분, 실습 약 30분으로 짠다', '약 1시간 반 걷고 약 20분 쉰다 · 첫 행동: 신발', '첫 행동: 가 · 첫 행동: 나']) {
      let w = writeText('', NOTE0, { body }); expect(readText(w.desc, w)).toMatchObject({ body, hasMin: false, past: [] }); w = writeText(w.desc, w, { body: `${body}!`, min: 45 }); w = writeText(w.desc, w, { body: `${body}!!` }); expect(readText(w.desc, w)).toMatchObject({ body: `${body}!!`, min: 45, past: [] })
    }
  })
  it('첫 행동의 · 와 → 뒤를 잃지 않는다', () => {
    for (const [first, want] of [['파일 · 폴더 열기', '파일·폴더 열기'], ['메일 → 답장', '메일→답장'], ['표 — 3쪽', '표—3쪽'], ['약 10분 읽기', '10분 읽기']]) { const w = writeText('읽는다 → 12/11 03:13: 받았다', NOTE0, { first }), r = readText(w.desc, w); expect(r).toMatchObject({ first: want, body: '읽는다' }); expect(r.past).toHaveLength(1); expect(r.hasMin).toBe(false) }
  })
})
describe('todo.md — 코드 상자와 자리', () => {
  const M = '# todo\n\n- [ ] 가\n\n## 준비\n- [ ] 나\n```\n# 주석\n## 가짜\n```\n- [ ] 다\n\n## 당일\n- [ ] 라\n'
  it('코드 상자 안의 # 은 섹션이 아니다', () => {
    expect(todoSections(M)).toEqual(['준비', '당일']); expect(parseTodo(M).find((t) => t.title === '다')!.section).toBe('준비')
    const m = moveToSection(M, 2, '준비'); expect(m).toContain('```\n# 주석\n## 가짜\n```\n- [ ] 다\n- [ ] 가\n'); expect(moveSection(M, '준비', null)).toContain('- [ ] 나\n```\n# 주석\n## 가짜\n```\n- [ ] 다'); expect(addLine(M, '새', '', 'me', '준비')).toContain('- [ ] 다\n- [ ] 새')
  })
  it('섹션을 안 주면 섹션 없는 자리에 선다', () => { expect(parseTodo(addLine(M, '새', '', 'me')).find((t) => t.title === '새')!.section).toBe(''); expect(parseTodo(addLine('# todo\n\n## 할 일\n- [ ] 가\n\n## 준비\n- [ ] 나\n', '새', '', 'me')).find((t) => t.title === '새')!.section).toBe('할 일') })
  it('같은 제목이 둘이면 뒤엣것에 번호가 붙는다', () => { expect(parseTodo('- [ ] 회의\n- [ ] 회의: 둘째\n- [ ] 다른 일\n').map((t) => t.nth)).toEqual([undefined, 1, undefined]) })
})
describe('Akiflow — 태그를 따로 읽어도 저쪽 제목을 안 건드린다', () => {
  const file = (l: string) => [{ rel: 'a', name: 'a', items: parseTodo(l) }], pair = { rel: 'a', title: '보고 #돈', desc: '', done: false, due: null, bot: false, syncedAt: 1 }, o = { vaultAbs: '/v', now: 2 }
  const led = (x = {}) => ({ ...emptyLedger(), mode: 'live' as const, scanned: true, startedAt: 1, pairs: { k1: pair }, ...x })
  it('그대로면 아무것도 안 하고, 이름을 고치면 태그를 달고 간다', () => {
    expect(planSync(file('- [ ] 보고 #돈 <!-- ak:k1 -->'), led(), o).plan.ops).toEqual([])
    expect(planSync(file('- [ ] 보고서 #돈 <!-- ak:k1 -->'), led(), o).plan.ops).toMatchObject([{ op: 'update', title: '보고서 #돈' }])
  })
  it('처음부터 있던 봇 줄을 새로 올리지 않는다', () => { expect(planSync(file('- [ ] 봇 일 #돈 <!-- bot -->'), led({ pairs: {}, legacy: { a: ['봇 일 #돈'] } }), o).plan.ops).toEqual([]) })
  it('저쪽에서 고친 제목은 카드 없이 내려온다', () => {
    const f = file('- [ ] 보고 #돈 <!-- ak:k1 -->'); expect(pullRemote(f, led(), [{ id: 'k1', title: '보고 #돈', done: false }], 3).fixes).toEqual([])
    const r = pullRemote(f, led(), [{ id: 'k1', title: '최종 보고 #돈', done: false }], 3); expect(r.fixes).toMatchObject([{ kind: 'title', title: '최종 보고' }]); expect(r.ledger.conflicts).toEqual([])
  })
})

describe('못 보낸 글', () => {
  const l = { v: '적던 글', was: '처음' }
  it('서버의 글이 그대로면 되살리고, 달라졌으면 내용만 뒤에 덧붙인다', () => {
    expect(revive('body', l, '처음\n')).toBe('적던 글'); expect(revive('body', l, '봇이 고친 글')).toBe('봇이 고친 글\n\n적던 글'); expect(revive('body', l, '봇 글\n\n적던 글')).toBeNull()
    expect(revive('name', l, '봇이 고친 이름')).toBeNull(); expect(revive('first', l, '적던 글')).toBeNull(); expect(revive('body', { v: '', was: '처음' }, '처음')).toBe('')
  })
  it('저장된 것만 지우고, 그사이 더 적은 글은 남긴다', () => {
    const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) })
    lostPut('a', 'body', '하나', '처음'); lostPut('a', 'body', '하나 둘', '딴것'); expect(lostOf('a').body).toEqual({ v: '하나 둘', was: '처음' })
    lostDone('a', 'body', '하나'); expect(lostOf('a').body).toEqual({ v: '하나 둘', was: '하나' }); lostMove('a', 'b'); expect(lostOf('a')).toEqual({}); lostDone('b', 'body', '하나 둘'); expect(m.size).toBe(0)
    for (let i = 0; i < 30; i++) lostPut(`k${i}`, 'body', 'x', ''); expect(lostOf('k0')).toEqual({}); expect(lostOf('k29').body.v).toBe('x'); vi.unstubAllGlobals()
  })
})

const today = ymd(new Date()), A = '1. Projects/강의', B = '2. Area/제품'
let root: string, day: DayService
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8'), at = (rel: string, t: string) => parseTodo(md(rel)).find((x) => x.title === t)!
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fb-ts-')); for (const d of ['0. Inbox', A, B]) mkdirSync(join(root, d), { recursive: true })
  writeFileSync(join(root, A, 'todo.md'), `# todo\n\n## 할 일\n- [ ] 회의\n- [ ] 자료: 모으기\n\n## 완료\n- [x] 옛 일: 끝 ✅ ${today}\n`); writeFileSync(join(root, B, 'todo.md'), '# todo\n\n## 할 일\n- [ ] 다른 일\n\n## 완료\n')
  const dataDir = mkdtempSync(join(tmpdir(), 'fb-ts-d-')), g = new FakeGoogle(() => Date.now()), bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
  day = new DayService({ root, dataDir, host: () => 'mac', bots: () => [bot('orch', '', true), bot('a', A), bot('b', B)], inboxRel: () => '0. Inbox', broadcast: () => {}, noteTitle: () => {}, gcal: new Gcal({ dataDir, changed: () => {}, bin: () => '/x', run: g.run }) })
})
afterEach(() => day.sync.close())
describe('옮기고 되돌려도 그대로', () => {
  it('끝낸 일은 옮겨도 끝낸 일이다', () => { day.assign(at(A, '옛 일').line, '옛 일', 'b', 'a'); expect(at(B, '옛 일')).toMatchObject({ done: true, doneAt: today, section: '완료' }); expect(md(A)).not.toContain('옛 일') })
  it('끝낸 일을 지웠다 되돌려도 끝낸 일이다', () => { const k = day.remove('a', at(A, '옛 일').line, '옛 일'); day.restore(k); expect(at(A, '옛 일')).toMatchObject({ done: true, doneAt: today, section: '완료' }) })
  it('이름 끝의 #말은 태그가 되고, 돌려준 이름으로 다시 찾을 수 있다', () => { const n = day.save('a', at(A, '회의').line, '회의', { name: '회의 #팀' }); expect(n).toBe('회의'); expect(at(A, n).tags).toEqual(['팀']); day.save('a', at(A, n).line, n, { flag: true }) })
  it('세부 파일이 있는 긴 봇 줄을 지웠다 되돌려도 글이 안 잘린다', () => {
    const long = `${'가나다라 마바사아. '.repeat(20)}끝`; writeFileSync(join(root, B, 'todo.md'), `# todo\n\n- [ ] 긴 일: ${long} <!-- bot -->\n`); day.attach('b', 2, '긴 일', { name: 'a.txt', data: Buffer.from('x') })
    const k = day.remove('b', at(B, '긴 일').line, '긴 일'); day.restore(k); expect(at(B, '긴 일').desc).toBe(long)
  })
  it('손으로 넣은 사진은 다른 첨부를 빼도 사진으로 남는다', () => {
    day.save('a', at(A, '자료').line, '자료', { body: '하나\n둘' }); const id = at(A, '자료').note!, f = join(root, A, 'todo.assets/notes', `${id}.md`)
    for (const x of ['손으로.pdf', '사진.png']) writeFileSync(join(root, A, 'todo.assets', x), 'x')
    writeFileSync(f, `${readFileSync(f, 'utf8')}\n## 첨부\n- [손으로](<../손으로.pdf>)\n\n## 사진\n![](../사진.png)\n`)
    day.save('a', at(A, '자료').line, '자료', { files: ['todo.assets/사진.png'] }); const n = parseNote(readFileSync(f, 'utf8')); expect(n.images).toEqual(['사진.png']); expect(n.files).toEqual([])
  })
  it('우리가 이름을 안 지은 첨부도 폴더를 옮긴 뒤에 열린다', () => {
    day.save('a', at(A, '자료').line, '자료', { body: '하나\n둘' }); const id = at(A, '자료').note!, f = join(root, A, 'todo.assets/notes', `${id}.md`); writeFileSync(join(root, A, 'todo.assets/손으로.pdf'), 'P'); writeFileSync(join(root, A, 'todo.assets/사진.png'), 'I')
    writeFileSync(f, `${readFileSync(f, 'utf8')}\n## 첨부\n- [손으로](<../손으로.pdf>) 메모\n\n## 사진\n![](../사진.png)\n`)
    day.assign(at(A, '자료').line, '자료', 'b', 'a'); const d = day.detail('b', at(B, '자료').line, '자료'); expect(d.files).toHaveLength(2); expect(d.files.some((x) => x.gone)).toBe(false); expect(existsSync(join(root, A, 'todo.assets/손으로.pdf'))).toBe(true); expect(readFileSync(join(root, B, 'todo.assets/notes', `${id}.md`), 'utf8')).toContain('메모')
  })
})
describe('붙들고 있던 할 일 — 줄이 밀려도 그 할 일을 찾는다', () => {
  const was = parseTodo('# todo\n\n- [ ] 가\n- [ ] 나\n').find((t) => t.title === '나')!
  it('위에 새 줄이 서면 밀린 자리에서 찾는다', () => expect(followItem(parseTodo('# todo\n\n- [ ] 새 줄\n- [ ] 가\n- [ ] 나\n'), was)?.line).toBe(was.line + 1))
  it('이름이 같은 줄이 여럿이면 고르지 않는다', () => expect(followItem(parseTodo('# todo\n\n- [ ] 새 줄\n- [ ] 가\n- [ ] 다\n- [ ] 나\n- [ ] 나\n'), was)).toBeUndefined())
  it('사라졌으면 없다고 한다', () => expect(followItem(parseTodo('# todo\n\n- [ ] 가\n- [ ] 다\n'), was)).toBeUndefined())
})
