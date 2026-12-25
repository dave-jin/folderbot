import { describe, it, expect } from 'vitest'
import { atQuery, citeText, rankCites } from '../../src/core/cite'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { NameIndex } from '../../src/host/nameIndex'

/** UN · 문서에서 `@` 로 다른 문서 인용 (2026-12-26 Dave «폴더 밖 문서 포함하여 볼트 문서라면 가능하도록» · docs/PRD.md §4.9) */
describe('`@` 를 언제 여나', () => {
  it('줄 맨 앞 · 띄어쓰기 · 여는 괄호 뒤에서 연다', () => { expect(atQuery('@')).toEqual({ at: 0, q: '' }); expect(atQuery('답은 @사전')).toEqual({ at: 3, q: '사전' }); expect(atQuery('(@강의')).toEqual({ at: 1, q: '강의' }) })
  it('이메일처럼 글자 바로 뒤에서는 안 연다', () => { expect(atQuery('mail@innate')).toBeNull(); expect(atQuery('보내기@')).toBeNull() })
  it('띄어 쓴 말도 찾되, 띄어쓰기로 시작하거나 두 칸이면 닫힌다', () => { expect(atQuery('@사전 설문')).toEqual({ at: 0, q: '사전 설문' }); expect(atQuery('@ ')).toBeNull(); expect(atQuery('@사전  ')).toBeNull() })
  it('이미 닫힌 인용 뒤에서는 안 연다', () => { expect(atQuery('[[가]] 나')).toBeNull(); expect(atQuery('@[[가')).toBeNull() })
})

const V = ['1. Projects/강의/강의안.md', '1. Projects/강의/readme.md', '1. Projects/강의/02_작업/사전설문-정리.md', '2. Area/메일/readme.md', '2. Area/메일/강의 소개.md', '4. Archive/옛강의/강의 후기.md']
const rank = (q: string) => rankCites(q, V, '1. Projects/강의', ['4. Archive']).map((c) => c.vrel)
describe('고르는 차례', () => {
  it('빈 말이면 이 폴더 문서만', () => { expect(rank('')).toEqual(['1. Projects/강의/강의안.md', '1. Projects/강의/readme.md', '1. Projects/강의/02_작업/사전설문-정리.md']) })
  it('이 폴더 → 볼트 → 보관', () => { expect(rank('강의')[0]).toBe('1. Projects/강의/강의안.md'); expect(rank('강의').slice(-2)).toEqual(['2. Area/메일/강의 소개.md', '4. Archive/옛강의/강의 후기.md']) })
  it('폴더 이름으로도 좁힌다', () => { expect(rank('메일 readme')).toEqual(['2. Area/메일/readme.md']) })
  it('조합 방식이 다른 한글도 같은 말이다', () => { expect(rankCites('강의안', V.map((x) => x.normalize('NFD')), '1. Projects/강의'.normalize('NFD'), []).length).toBe(1) })
})
describe('적는 글', () => {
  it('볼트에 하나뿐이면 이름만', () => { expect(citeText('1. Projects/강의/강의안.md', V)).toBe('강의안') })
  it('같은 이름이 둘 이상이면 자리까지 적고 보이는 이름을 붙인다', () => { expect(citeText('2. Area/메일/readme.md', V)).toBe('2. Area/메일/readme|readme') })
})
describe('이름 색인', () => {
  it('같은 이름이 다섯을 넘어도 md 를 다 안다', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fb-cite-')); for (let i = 0; i < 8; i++) { mkdirSync(join(root, `f${i}`)); writeFileSync(join(root, `f${i}`, 'readme.md'), '') } writeFileSync(join(root, 'a.png'), '')
    expect((await new NameIndex().mds(root)).length).toBe(8)
  })
})
