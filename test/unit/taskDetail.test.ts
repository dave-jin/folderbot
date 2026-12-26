import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Bot } from '../../src/core/types'
import { ymd } from '../../src/core/due'
import { brief, fitsLine, readText, splitPast, writeText } from '../../src/core/taskText'
import { addSection, dropSection, moveSection, moveToSection, parseTodo, renameSection, setMetaLine, splitTags, todoSections } from '../../src/core/todo'
import { calmHeads, emptyNote, fileName, formatNote, parseNote, rebase } from '../../src/core/todoNote'
import { DayService } from '../../src/host/day'
import { assetSweep, todoContext } from '../../src/host/todoStore'
import { Gcal } from '../../src/host/gcal'
import { FakeGoogle } from '../fixtures/fake-google'

/** TD · 할 일 상세 편집과 섹션 (2026-12-26) */
const NOTE0 = { body: '', history: '' }
describe('줄의 중요와 태그', () => {
  it('읽고 바이트 그대로 다시 쓴다', () => {
    const l = '- [ ] 보고서: 초안 — 약 30분 #강의 #돈 ⏫ 📅 2026-12-30 <!-- note:abc123 -->'
    const [t] = parseTodo(l); expect(t).toMatchObject({ title: '보고서', desc: '초안 — 약 30분', tags: ['강의', '돈'], flag: true, due: '2026-12-30', note: 'abc123' })
    expect(setMetaLine(l, 0, { due: t.due })).toBe(l)
    expect(setMetaLine(l, 0, { flag: undefined, tags: [] })).toBe('- [ ] 보고서: 초안 — 약 30분 📅 2026-12-30 <!-- note:abc123 -->')
  })
  it('숫자나 문장 가운데의 # 은 태그가 아니다', () => { expect(splitTags('이슈 #123')).toEqual({ text: '이슈 #123', tags: [] }); expect(splitTags('C# 배우기').tags).toEqual([]); expect(splitTags('#강의 준비').tags).toEqual([]) })
})
describe('지난 경위와 짧은 요약', () => {
  const D = '계약서를 읽는다 → 12/11 03:13: 초안을 받았다 → 12/12 9:00: 고칠 곳을 보냈다 — 약 20분 · 첫 행동: 메일 열기'
  it('날짜별로 나누고 끝의 시간 · 첫 행동은 머리말로 돌린다', () => {
    const { head, past } = splitPast(D); expect(head).toBe('계약서를 읽는다 — 약 20분 · 첫 행동: 메일 열기'); expect(past).toEqual([{ when: '12/11 03:13', text: '초안을 받았다' }, { when: '12/12 9:00', text: '고칠 곳을 보냈다' }])
    expect(readText(D, NOTE0)).toMatchObject({ body: '계약서를 읽는다', first: '메일 열기', min: 20, hasMin: true, past: [{ when: '12/12 9:00' }, { when: '12/11 03:13' }] })
  })
  it('날짜가 아닌 화살표는 본문이다', () => { expect(splitPast('A → 처방: B').past).toEqual([]) })
  it('첫 행동만 고치면 경위는 줄에 그대로, 내용을 고치면 세부 파일로 내려간다', () => {
    const a = writeText(D, NOTE0, { first: '전화' }); expect(a.desc).toContain('→ 12/11 03:13: 초안을 받았다'); expect(a.desc).toContain('첫 행동: 전화'); expect(a.history).toBe('')
    const b = writeText(D, NOTE0, { body: '## 정할 것\n- [ ] 금액\n- [ ] 날짜' }); expect(b.desc).toBe('금액 — 약 20분 · 첫 행동: 메일 열기'); expect(b.body).toContain('- [ ] 금액'); expect(b.history.split('\n')).toHaveLength(2)
    expect(readText(b.desc, b)).toMatchObject({ body: '## 정할 것\n- [ ] 금액\n- [ ] 날짜', first: '메일 열기', min: 20 }); expect(readText(b.desc, b).past).toHaveLength(2)
  })
  it('내용의 «약 30분» 이나 #말이 걸리는 시간 · 태그가 되지 않는다', () => {
    for (const s of ['회의는 약 30분 걸린다', '정리한다 #강의', '끝 📅 2026-12-30', '보고 → 12/11 3:00: 끝']) { expect(fitsLine(s)).toBe(false); const w = writeText('', NOTE0, { body: s }); expect(w.body).toBe(s); const [t] = parseTodo(`- [ ] 일: ${w.desc}`); expect(t?.tags).toBeUndefined(); expect(t?.due).toBeUndefined(); expect(readText(w.desc, w)).toMatchObject({ body: s, hasMin: false }) }
  })
  it('짧은 한 줄은 줄에만 산다', () => { const w = writeText('옛 글', NOTE0, { body: '새 글' }); expect(w).toEqual({ desc: '새 글', body: '', history: '' }); expect(brief('# 제목\n\n**굵은** 글')).toBe('굵은 글') })
  it('봇이 줄의 설명을 따로 고치면 잃지 않고 경위로 보인다', () => { expect(readText('봇이 새로 쓴 말', { body: '긴 내용\n둘째 줄', history: '' }).past[0]).toEqual({ when: '', text: '봇이 새로 쓴 말' }) })
})
describe('세부 파일의 내용 · 링크 · 첨부', () => {
  it('쓰고 읽으면 그대로다 — 코드 상자 안의 ## 과 괄호 든 이름까지', () => {
    const n = { ...emptyNote('일'), body: '### 할 것\n```\n## 코드\n```\n- [x] 하나', links: [{ url: 'https://a.kr/x?y=1', title: '제목 [초안]' }], files: ['todo.assets/abc-계획.pdf', '../b/표 (1).xlsx'], prompt: '해 줘', images: ['abc-1.png'], history: '→ 12/1: 시작' }
    expect(parseNote(formatNote(n))).toEqual(n)
  })
  it('내용의 큰 제목은 ### 로 내린다', () => { expect(calmHeads('# 가\n## 나\n#태그\n~~~\n# 코드\n~~~')).toBe('### 가\n### 나\n#태그\n~~~\n# 코드\n~~~') })
  it('폴더가 바뀌면 볼트 안 파일의 경로를 다시 센다', () => { expect(rebase('02_작업/a.pdf', '1. Projects/강의', '2. Area/제품')).toBe('../../1. Projects/강의/02_작업/a.pdf'); expect(rebase('../../2. Area/제품/x.md', '1. Projects/강의', '2. Area/제품')).toBe('x.md') })
  it('사본 이름은 겹치지 않고 길 밖으로 못 나간다', () => { expect(fileName('ab', '../계획.pdf', [])).toBe('ab-계획.pdf'); expect(fileName('ab', '계획.pdf', ['ab-계획.pdf'])).toBe('ab-계획-2.pdf') })
})
describe('섹션 — todo.md 의 ## 제목', () => {
  const M = '# todo\n\n- [ ] 가\n\n## 준비\n- [ ] 나\n  들여쓴 글\n- [ ] 다\n\n## 확인 필요\n- 답을 기다린다\n\n## 완료\n- [x] 라\n'
  it('할 일이 없는 글 절과 «완료» 는 섹션이 아니다', () => { expect(todoSections(M)).toEqual(['준비']) })
  it('더하면 «완료» 앞에 서고, 빈 섹션도 보인다', () => { const a = addSection(M, '당일'); expect(todoSections(a)).toEqual(['준비', '당일']); expect(a.indexOf('## 당일')).toBeLessThan(a.indexOf('## 완료')); expect(addSection(a, '당일')).toBe(a); expect(todoSections(addSection('', '첫'))).toEqual(['첫']) })
  it('이름과 차례를 바꾸고, 같은 이름은 막는다', () => { const a = addSection(M, '당일'); expect(todoSections(renameSection(a, '당일', '행사'))).toEqual(['준비', '행사']); expect(renameSection(a, '당일', '준비')).toBe(a); const m = moveSection(a, '당일', '준비'); expect(todoSections(m)).toEqual(['당일', '준비']); expect(todoSections(moveSection(m, '당일', null))).toEqual(['준비', '당일']) })
  it('지워도 할 일은 섹션 없는 자리에 남는다', () => { const d = dropSection(M, '준비'); expect(todoSections(d)).toEqual([]); expect(parseTodo(d).filter((t) => !t.done).map((t) => t.title)).toEqual(['가', '나', '다']); expect(d).toContain('  들여쓴 글') })
  it('할 일을 옮기면 들여 쓴 줄도 같이 간다', () => { const a = addSection(M, '당일'), m = moveToSection(a, 5, '당일'); expect(m).toMatch(/## 당일\n- \[ \] 나\n {2}들여쓴 글/); expect(parseTodo(m).find((t) => t.title === '나')!.section).toBe('당일'); const back = moveToSection(m, parseTodo(m).find((t) => t.title === '나')!.line, ''); expect(parseTodo(back).map((t) => t.title)).toEqual(['가', '나', '다', '라']) })
  it('윈도우 줄바꿈을 지킨다', () => { const w = M.replace(/\n/g, '\r\n'); for (const x of [addSection(w, 'ㄱ'), dropSection(w, '준비'), moveToSection(w, 2, '준비')]) expect(x.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/) })
})

const today = ymd(new Date()), A = '1. Projects/강의', B = '2. Area/제품'
let root: string, day: DayService, frames: string[]
const md = (rel: string) => readFileSync(join(root, rel, 'todo.md'), 'utf8'), rows = () => day.tasks(today, 7), one = (t: string) => rows().todos.find((x) => x.title === t)!, L = (t: string) => one(t).line, det = (t: string, id = one(t).botId) => day.detail(id, L(t), t)
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'fb-td-')); frames = []
  for (const d of ['0. Inbox', A, B]) mkdirSync(join(root, d), { recursive: true })
  writeFileSync(join(root, A, 'todo.md'), `# 할 일\n\n- [ ] 강의안: 다듬기 → 12/11 03:13: 받았다 — 약 40분 📅 ${today} <!-- bot -->\n\n## 준비\n- [ ] 자료: 모으기\n- [ ] 장소\n\n## 완료\n- [x] 옛 일 ✅ ${today}\n`); writeFileSync(join(root, A, '계획.pdf'), 'PDF')
  const dataDir = mkdtempSync(join(tmpdir(), 'fb-td-d-')), g = new FakeGoogle(() => Date.now()), bot = (id: string, rel: string, orch = false) => ({ id, rel, name: rel.split('/').pop() || 'root', abs: join(root, rel), orchestrator: orch }) as unknown as Bot
  day = new DayService({ root, dataDir, host: () => 'mac', bots: () => [bot('orch', '', true), bot('a', A), bot('b', B)], inboxRel: () => '0. Inbox', broadcast: (f) => frames.push(f.ev), noteTitle: () => {}, gcal: new Gcal({ dataDir, changed: () => {}, bin: () => '/x', run: g.run }) })
})
afterEach(() => day.sync.close())
describe('상세 편집 — 저장', () => {
  it('이름만 고치면 세부 파일이 안 생기고 경위도 줄에 남는다', () => {
    expect(day.save('a', L('강의안'), '강의안', { name: '강의안: 2회차' })).toBe('강의안： 2회차'); expect(existsSync(join(root, A, 'todo.assets'))).toBe(false); expect(md(A)).toContain('→ 12/11 03:13: 받았다')
  })
  it('긴 내용은 세부 파일로, 줄에는 짧은 말만 — 표식은 다 지킨다', () => {
    day.save('a', L('강의안'), '강의안', { body: '## 정할 것\n- [ ] 회차\n- [ ] 주제', flag: true, tags: ['강의', '#새 태그', '강의'], min: 60, due: null })
    const l = md(A).split('\n').find((x) => x.includes('강의안'))!; expect(l).toMatch(/^- \[ \] 강의안: 회차 — 약 60분 #강의 #새-태그 ⏫ <!-- note:[a-z0-9]+ --> <!-- bot -->$/)
    const d = det('강의안'); expect(d).toMatchObject({ min: 60, flag: true, tags: ['강의', '새-태그'], past: [{ when: '12/11 03:13', text: '받았다' }] }); expect(d.body).toBe('### 정할 것\n- [ ] 회차\n- [ ] 주제'); expect(one('강의안').has).toEqual({ text: true }); expect(one('강의안')).toMatchObject({ flag: true, tags: ['강의', '새-태그'] })
  })
  it('안 준 칸은 그대로다', () => { day.save('a', L('자료'), '자료', { links: [{ url: 'https://a.kr', title: '가' }] }); day.save('a', L('자료'), '자료', { body: '한 줄\n두 줄' }); day.save('a', L('자료'), '자료', { flag: true }); expect(det('자료')).toMatchObject({ body: '한 줄\n두 줄', links: [{ url: 'https://a.kr', title: '가' }], flag: true, section: '준비' }) })
  it('웹 주소가 아니면 링크로 안 받는다', () => { day.save('a', L('자료'), '자료', { links: [{ url: 'javascript:alert(1)', title: 'x' }, { url: 'https://ok.kr/a', title: '' }] }); expect(det('자료').links).toEqual([{ url: 'https://ok.kr/a', title: 'https://ok.kr/a' }]) })
  it('줄이 바뀌었으면 409', () => { expect(() => day.save('a', L('자료'), '다른 일', { flag: true })).toThrow(/그사이/); expect(() => day.detail('a', 999, 'x')).toThrow(/그사이/) })
  it('봇에게 주는 목록에 중요와 태그가 간다', () => { day.save('a', L('장소'), '장소', { flag: true, tags: ['행사'] }); expect(todoContext(join(root, A))).toContain('- 장소 #행사 (중요)') })
})
describe('상세 편집 — 첨부', () => {
  it('그림과 파일은 사본, 볼트 안 파일은 가리키기만 한다', () => {
    day.attach('a', L('자료'), '자료', { name: '화면.png', data: Buffer.from('P') }); day.attach('a', L('자료'), '자료', { name: '표.xlsx', data: Buffer.from('X') }); day.attach('a', L('자료'), '자료', { path: join(root, A, '계획.pdf') })
    const f = det('자료').files; expect(f.map((x) => [x.name, x.own, !!x.image])).toEqual([['1.png', true, true], ['표.xlsx', true, false], ['계획.pdf', false, false]]); expect(readdirSync(join(root, A, 'todo.assets')).filter((x) => x.includes('계획'))).toEqual([]); expect(one('자료').has).toEqual({ files: 3 })
  })
  it('볼트 밖 파일은 가리키지 못한다', () => { const out = join(mkdtempSync(join(tmpdir(), 'fb-out-')), 'x.txt'); writeFileSync(out, 'x'); expect(() => day.attach('a', L('자료'), '자료', { path: out })).toThrow(/볼트 안/); day.save('a', L('자료'), '자료', { files: ['../../../../../../../../etc/hosts'] }); expect(det('자료').files).toEqual([]) })
  it('떼어도 사본은 되돌릴 틈까지 남고, 다시 붙으면 안 지워진다', () => {
    day.attach('a', L('자료'), '자료', { name: '표.xlsx', data: Buffer.from('X') }); const rel = det('자료').files[0].rel, id = rel.split('/')[1].split('-')[0], name = rel.split('/')[1]
    day.save('a', L('자료'), '자료', { files: [] }); expect(existsSync(join(root, A, rel))).toBe(true); day.save('a', L('자료'), '자료', { files: [rel] }); assetSweep(join(root, A), id, name); expect(existsSync(join(root, A, rel))).toBe(true); day.save('a', L('자료'), '자료', { files: [] }); assetSweep(join(root, A), id, name); expect(existsSync(join(root, A, rel))).toBe(false)
  })
})
describe('상세 편집 — 폴더 옮기기', () => {
  it('내용 · 링크 · 첨부 · 표식이 다 따라가고 옛 자리는 비운다', () => {
    day.save('a', L('강의안'), '강의안', { body: '하나\n둘', links: [{ url: 'https://a.kr', title: '가' }], flag: true, tags: ['강의'] }); day.attach('a', L('강의안'), '강의안', { name: '화면.png', data: Buffer.from('P') }); day.attach('a', L('강의안'), '강의안', { path: join(root, A, '계획.pdf') })
    day.assign(L('강의안'), '강의안', 'b', 'a'); expect(md(A)).not.toContain('강의안'); expect(md(B)).toMatch(/<!-- bot -->/)
    const d = det('강의안', 'b'); expect(d).toMatchObject({ body: '하나\n둘', flag: true, tags: ['강의'], links: [{ url: 'https://a.kr' }] }); expect(d.files.map((f) => [f.rel.replace(/\/[a-z0-9]+-/, '/'), !!f.gone])).toEqual([['todo.assets/1.png', false], ['../../1. Projects/강의/계획.pdf', false]]); expect(readdirSync(join(root, A, 'todo.assets/notes'))).toEqual([]); expect(readdirSync(join(root, A, 'todo.assets')).filter((x) => x.endsWith('.png'))).toEqual([])
    day.assign(L('강의안'), '강의안', 'a', 'b', '준비'); expect(det('강의안', 'a')).toMatchObject({ section: '준비' }); expect(det('강의안', 'a').files[1].rel).toBe('계획.pdf')
  })
  it('인박스로도 간다', () => { day.save('a', L('자료'), '자료', { body: '하나\n둘' }); day.assign(L('자료'), '자료', 'inbox', 'a'); expect(det('자료', 'inbox')).toMatchObject({ body: '하나\n둘', base: '0. Inbox' }) })
})
describe('섹션 고치기와 되돌리기', () => {
  it('할 일을 섹션으로 옮기고 통째로 되돌린다', () => { const was = md(A), k = day.toSection('a', L('강의안'), '강의안', '준비'); expect(one('강의안').section).toBe('준비'); day.restore(k); expect(md(A)).toBe(was) })
  it('더하기 · 이름 · 차례 · 지우기', () => {
    day.section('a', { k: 'add', name: '당일' }); const secs = () => rows().folders.find((f) => f.id === 'a')!.sections; expect(secs()).toEqual(['준비', '당일']); day.section('a', { k: 'move', name: '당일', before: '준비' }); expect(secs()).toEqual(['당일', '준비']); day.section('a', { k: 'name', from: '당일', name: '행사 날' }); expect(secs()).toEqual(['행사 날', '준비'])
    expect(() => day.section('a', { k: 'add', name: '준비' })).toThrow(/이미/); expect(() => day.section('a', { k: 'add', name: '완료' })).toThrow(/끝낸/); const k = day.section('a', { k: 'drop', name: '준비' }); expect(one('자료').section).toBeUndefined(); day.restore(k); expect(one('자료').section).toBe('준비')
  })
  it('그사이 파일이 바뀌었으면 되돌리지 않고 알린다', () => { const k = day.section('a', { k: 'drop', name: '준비' }); day.save('a', L('자료'), '자료', { flag: true }); const now = md(A); expect(() => day.restore(k)).toThrow(/되돌리지 못/); expect(md(A)).toBe(now) })
  it('인박스에도 섹션이 선다', () => { day.section('inbox', { k: 'add', name: '살 것' }); expect(rows().inboxSections).toEqual(['살 것']) })
  it('끝낸 것을 무르면 있던 섹션으로 돌아온다', () => { day.done('a', L('자료'), '자료', true); expect(parseTodo(md(A)).find((t) => t.title === '자료')!.section).toBe('완료'); day.done('a', L('자료'), '자료', false); expect(one('자료')).toMatchObject({ section: '준비', done: false }) })
  it('지운 것을 되살리면 중요 · 태그 · 섹션도 돌아온다', () => { day.save('a', L('자료'), '자료', { flag: true, tags: ['ㄱ'], body: '하나\n둘' }); const k = day.remove('a', L('자료'), '자료'); day.restore(k); expect(det('자료')).toMatchObject({ flag: true, tags: ['ㄱ'], section: '준비', body: '하나\n둘' }) })
})
