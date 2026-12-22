import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NOTE_DIR_DEFAULT, addLine, isDay, mergeNote, noteDayOf, noteDir, notePeek, plainLine } from '../../src/core/note'
import { clipAt, findWords, markParts, matchDoc, pickNeedle } from '../../src/core/find'
import { NoteService } from '../../src/host/note'
import { ConflictBook } from '../../src/host/docSave'
import { findText } from '../../src/host/find'
import type { Bot, Frame } from '../../src/core/types'

describe('노트 자리', () => {
  it('볼트 안 상대 경로만 받는다', () => {
    expect(noteDir('2. Area/비서실/데일리/')).toBe('2. Area/비서실/데일리')
    for (const x of [undefined, '', '/tmp/x', '../밖', 'a/../b', '.folderbot', 'a/.숨김', 3]) expect(noteDir(x)).toBe(NOTE_DIR_DEFAULT)
  })
  it('날짜 이름만 하루 노트다', () => {
    expect(isDay('2026-12-21')).toBe(true); expect(isDay('2026-13-01')).toBe(false); expect(isDay('../x')).toBe(false)
    expect(noteDayOf('데일리', '데일리/2026-12-21.md')).toBe('2026-12-21'); expect(noteDayOf('데일리', '데일리/메모.md')).toBeUndefined(); expect(noteDayOf('데일리', '다른/2026-12-21.md')).toBeUndefined()
  })
})
describe('한 줄 덧붙이기', () => {
  it('목록 뒤에는 붙이고 글 뒤에는 한 줄 띄운다', () => {
    expect(addLine('', ' 우유 ')).toBe('- 우유\n'); expect(addLine('- 하나\n', '둘')).toBe('- 하나\n- 둘\n')
    expect(addLine('글이다.\n\n', '둘')).toBe('글이다.\n\n- 둘\n'); expect(addLine('- [ ] 할 일', '둘\n셋')).toBe('- [ ] 할 일\n- 둘 셋\n')
  })
})
describe('두 곳에서 고친 글', () => {
  const was = '# 하루\n\n하나\n둘\n셋\n'
  it('한쪽만 고쳤으면 그쪽', () => { expect(mergeNote(was, was + '넷\n', was)).toBe(was + '넷\n'); expect(mergeNote(was, was, was + '넷\n')).toBe(was + '넷\n') })
  it('서로 다른 줄은 둘 다 산다', () => {
    expect(mergeNote(was, was.replace('하나', '하나!'), was.replace('셋', '셋!'))).toBe('# 하루\n\n하나!\n둘\n셋!\n')
    expect(mergeNote(was, was.replace('셋', '셋!'), was.replace('하나', '하나!'))).toBe('# 하루\n\n하나!\n둘\n셋!\n')
  })
  it('둘 다 끝에 덧붙였으면 먼저 적힌 것 뒤에 내 것', () => expect(mergeNote(was, was + '폰\n', was + '맥\n')).toBe(was + '맥\n폰\n'))
  it('빈 노트에서 따로 시작했으면 이어 붙인다', () => expect(mergeNote('', '폰에서\n', '맥에서\n')).toBe('맥에서\n\n폰에서\n'))
  it('같은 줄을 둘 다 고쳤으면 합치지 않는다', () => { expect(mergeNote(was, was.replace('둘', '둘 폰'), was.replace('둘', '둘 맥'))).toBeNull(); expect(mergeNote(was, '# 하루\n\n하나\n새 줄\n둘\n셋\n', '# 하루\n\n전부 바꿈\n셋\n')).toBeNull() })
  it('합친 글에는 두 사람이 더한 줄이 모두 있다(아무 데나 덧붙여 보기)', () => {
    const base = Array.from({ length: 8 }, (_, i) => `줄${i}`)
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
      const m = [...base]; m.splice(a, 0, '폰'); const c = [...base]; c.splice(b, 0, '맥')
      const r = mergeNote(base.join('\n'), m.join('\n'), c.join('\n'))!.split('\n')
      expect(r.length).toBe(10); expect(r.filter((x) => x !== '폰' && x !== '맥')).toEqual(base)
      if (a !== b) { expect(r.indexOf('폰')).toBe(a + (b < a ? 1 : 0)) }
    }
  })
})
describe('미리보기', () => {
  it('표시 글자를 걷는다', () => {
    expect(plainLine('## **오후** 통화')).toBe('오후 통화'); expect(plainLine('- [ ] [안내문](a.md) 고치기 <!-- bot -->')).toBe('안내문 고치기'); expect(plainLine('| --- | --- |')).toBe('')
    expect(notePeek('---\na: 1\n---\n# 제목\n\n- 하나\n- 둘')).toBe('제목 하나 둘')
  })
})
describe('본문 찾기 셈', () => {
  it('낱말이 다 든 글만, 가장 많이 든 줄을 보여 준다', () => {
    const w = findWords(' 환불  규정 환불 '); expect(w).toEqual(['환불', '규정']); expect(pickNeedle(['가', '안내문'])).toBe('안내문')
    expect(matchDoc('환불\n\n- **환불** 규정이다', 'a.md', w)).toEqual({ line: 3, text: '환불 규정이다' }); expect(matchDoc('환불만', 'a.md', w)).toBeNull()
    expect(matchDoc('# 첫 줄\n글', '환불-규정.md', w)).toEqual({ line: 1, text: '첫 줄' })
  })
  it('풀어쓴 한글(NFD)도 맞는다', () => expect(matchDoc('안내문'.normalize('NFD'), 'a.md', ['안내문'])?.line).toBe(1))
  it('맞은 말이 보이게 자르고 칠할 곳을 나눈다', () => { const s = `${'가'.repeat(60)}환불${'나'.repeat(200)}`; expect(clipAt(s, ['환불'])).toMatch(/^…가+환불나+…$/); expect(markParts('a.b 환불', ['환불', '.'])).toEqual([{ t: 'a', on: false }, { t: '.', on: true }, { t: 'b ', on: false }, { t: '환불', on: true }]) })
})

const vault = () => { const root = mkdtempSync(join(tmpdir(), 'fb-note-')); mkdirSync(join(root, '.folderbot')); writeFileSync(join(root, '.folderbot', 'notes.json'), '{"dir":"2. Area/비서실/데일리"}'); return root }
const bot = (root: string, rel: string, x: Partial<Bot> = {}) => ({ id: rel, name: rel.split('/').pop(), displayName: '', rel, abs: join(root, rel), ...x }) as Bot
describe('하루 노트 파일', () => {
  const make = (events: { ts: string }[] = []) => {
    const root = vault(), sent: Frame[] = [], book = new ConflictBook(join(root, 'c.json'))
    const s = new NoteService({ root, orchId: 'orch', bots: () => [bot(root, '1. P/강의')], events: () => events as never, hasSession: (id) => id === 's_1', book, broadcast: (f) => sent.push(f) })
    return { root, s, sent, book, f: join(root, '2. Area/비서실/데일리/2026-12-21.md') }
  }
  it('첫 글자를 적을 때 생기고, 빈 글로는 안 생긴다', () => {
    const { s, f, sent } = make(); expect(s.data('2026-12-21')).toMatchObject({ rel: '2. Area/비서실/데일리/2026-12-21.md', text: '' }); s.save('2026-12-21', ' ', ''); expect(existsSync(f)).toBe(false)
    s.save('2026-12-21', '처음', ''); expect(readFileSync(f, 'utf8')).toBe('처음'); expect(sent).toEqual([{ ev: 'files', botId: 'orch' }])
  })
  it('그사이 바뀐 글과 합치고, 같은 줄이면 내 글을 옆에 둔다', () => {
    const { s, f, book } = make(); s.save('2026-12-21', 'a\nb\n', ''); writeFileSync(f, 'a\nb\n맥\n')
    expect(s.save('2026-12-21', 'a\nb\n폰\n', 'a\nb\n').text).toBe('a\nb\n맥\n폰\n')
    writeFileSync(f, 'A맥\n'); const r = s.save('2026-12-21', 'A폰\n', 'A\n'); expect(r.text).toBe('A맥\n'); expect(r.copy).toMatch(/충돌 사본/); expect(book.of('orch', r.rel)).toHaveLength(1)
    expect(readdirSync(join(f, '..')).length).toBe(2)
  })
  it('덧붙이기는 같은 것을 두 번 적지 않는다', () => { const { s, f } = make(); s.add('2026-12-21', '하나', 'q1'); s.add('2026-12-21', '하나', 'q1'); s.add('2026-12-21', '둘', 'q2'); expect(readFileSync(f, 'utf8')).toBe('- 하나\n- 둘\n') })
  it('이상한 날짜와 빈 말은 거절한다', () => { const { s } = make(); expect(() => s.save('../x', 'a', '')).toThrow(); expect(() => s.add('2026-12-21', ' ')).toThrow() })
  it('사진은 덮어쓰지 않는다', () => { const { s } = make(); expect(s.image('a.png', Buffer.from('1')).rel).toBe('첨부/a.png'); expect(s.image('a.png', Buffer.from('2')).rel).toBe('첨부/a_2.png') })
  it('그날 끝난 루틴만 새것부터', () => {
    const e = (run: string, event: string, h: number, x = {}) => ({ ts: new Date(2026, 11, 21, h).toISOString(), event, run, botId: '1. P/강의', routine: `루틴 ${run}`, ...x })
    const { s } = make([e('s_1', 'start', 4), e('s_1', 'end', 5, { result: 'ok' }), e('s_2', 'start', 7), e('s_2', 'end', 8, { result: 'fail' }), e('s_3', 'start', 9), e('s_4', 'start', 9), e('s_4', 'end', 10, { result: 'skip' })])
    expect(s.records('2026-12-21').map((r) => [r.name, r.sid, r.ok])).toEqual([['루틴 s_2', undefined, false], ['루틴 s_1', 's_1', true]]); expect(s.records('2026-12-20')).toEqual([])
  })
})
describe('볼트 훑기', () => {
  const put = (root: string, p: string, t: string) => { mkdirSync(join(root, p, '..'), { recursive: true }); writeFileSync(join(root, p), t) }
  it('본문 · 이름에서 찾고, 보관함 · 점 폴더 · md 아닌 것은 뺀다', async () => {
    const root = vault()
    put(root, '1. P/강의/안내.md', '# 안내\n\n전액 환불한다'); put(root, '1. P/강의/깊은/곳/b.md', '환불'.normalize('NFD')); put(root, '1. P/강의/x.txt', '환불'); put(root, '1. P/강의/.claude/y.md', '환불'); put(root, 'node_modules/z.md', '환불')
    put(root, '4. A/옛것/공지.md', '환불'); put(root, '2. Area/비서실/데일리/2026-12-21.md', '- 환불 문의'); put(root, '1. P/환불-정리.md', '본문에는 없다'); put(root, '루트.md', '환불')
    const o = { root, archive: ['4. A'], bots: [bot(root, '1. P/강의')], orchId: 'orch', noteDir: '2. Area/비서실/데일리', names: async (w: string) => [join(root, '1. P/환불-정리.md')].filter((x) => x.normalize('NFC').includes(w)) }
    const r = await findText({ ...o, q: '환불', arch: false }); const by = Object.fromEntries(r.hits.map((h) => [h.name, h]))
    expect(Object.keys(by).sort()).toEqual(['2026-12-21.md', 'b.md', '루트.md', '안내.md', '환불-정리.md'])
    expect(by['안내.md']).toMatchObject({ botId: '1. P/강의', rel: '안내.md', line: 3, text: '전액 환불한다', folder: '강의' }); expect(by['2026-12-21.md']).toMatchObject({ botId: 'orch', day: '2026-12-21', folder: '비서실' })
    const a = await findText({ ...o, q: '환불', arch: true }); expect(a.hits.find((h) => h.name === '공지.md')).toMatchObject({ arch: true, rel: '4. A/옛것/공지.md' })
    expect((await findText({ ...o, q: '전액 안내', arch: false })).hits.map((h) => h.name)).toEqual(['안내.md']); expect((await findText({ ...o, q: '환', arch: false })).hits).toEqual([])
    expect((await findText({ ...o, q: '환불', arch: false, limit: 2 }))).toMatchObject({ more: true })
  })
  it('영문은 대소문자를 안 가리고, 이상한 이름의 글도 놓치지 않는다', async () => {
    const root = vault(); put(root, "a/b/홑'따옴표 $HOME `x`.md", 'GitHub 정리'); put(root, 'a/b/둘.md', 'github'); const o = { root, archive: [], bots: [], orchId: 'orch', noteDir: 'n', arch: false }
    for (const q of ['github', 'GITHUB', "g'x"]) expect((await findText({ ...o, q })).hits).toHaveLength(q === "g'x" ? 0 : 2)
    expect((await findText({ ...o, q: '$HOME' })).hits).toHaveLength(0)
  })
  it('글자 그대로 찾는다 — 정규식 · 옵션처럼 보여도', async () => { const root = vault(); put(root, 'a/b/c.md', 'x -e .* y'); const o = { root, archive: [], bots: [], orchId: 'orch', noteDir: 'n', arch: false }; expect((await findText({ ...o, q: '-e' })).hits).toHaveLength(1); expect((await findText({ ...o, q: '.*' })).hits).toHaveLength(1); expect((await findText({ ...o, q: 'z*' })).hits).toHaveLength(0) })
})
