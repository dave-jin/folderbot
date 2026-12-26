import { describe, it, expect } from 'vitest'
import { findFolders, folderDue, folderGroup, pillEnter } from '../../src/core/home'

/** CJ · 홈 네 칸 · 할 일 보드 · 폰 알약 폴더 찾기 (2026-10-16 Dave «전부 추천대로») */
const T = new Date(2026, 9, 16, 10)
const bot = (id: string, o: { name?: string; date?: string; precision?: 'day' | 'month' | 'year' | 'none'; todoDue?: string; rel?: string; section?: string; orchestrator?: boolean } = {}) => ({
  id, name: o.name ?? id, displayName: o.name ?? id, rel: o.rel ?? `1. Projects/${o.name ?? id}`, section: o.section ?? 'Projects',
  due: o.date ? { date: o.date, precision: o.precision ?? 'day' } : null, ...(o.todoDue ? { todoDue: o.todoDue } : {}), ...(o.orchestrator ? { orchestrator: true } : {}),
})

describe('폴더의 마감 열쇠', () => {
  it('folderDue — 줄 마감이 폴더 마감보다 이르면 그것', () => {
    expect(folderDue({ due: { date: '2026-10-01', precision: 'month' }, todoDue: '2026-10-05' })).toBe('2026-10-05')
    expect(folderDue({ due: { date: '2026-10-03', precision: 'day' }, todoDue: '2026-10-05' })).toBe('2026-10-03')
    expect(folderDue({ due: null })).toBeNull()
  })
})

describe('폰 알약 — 폴더 찾기 (결정 ③ A안)', () => {
  const bots = [
    bot('orch', { name: '오케스트레이터', orchestrator: true, rel: '' }),
    bot('dc', { name: '디캠프', rel: '3. Resources/2026_멘토링-디캠프', section: 'Resources' }),
    bot('yumi', { name: '유미MCP 바이브해커톤', rel: '1. Projects/2026-10-17_유미MCP' }),
    bot('cfo', { name: '재무_CFO', rel: '2. Area/재무_CFO', section: 'Area' }),
  ]
  it('조합 중인 «디ㅋ» → 디캠프 한 줄', () => { expect(findFolders(bots, '디ㅋ').map((b) => b.id)).toEqual(['dc']) })
  it('경로·칸으로도 걸린다 · 오케스트레이터는 목록에 없다', () => {
    expect(findFolders(bots, '멘토링').map((b) => b.id)).toEqual(['dc'])
    expect(findFolders(bots, 'Area').map((b) => b.id)).toContain('cfo')
    expect(findFolders(bots, '오케스트').map((b) => b.id)).toEqual([])
  })
  it('빈 질의는 아무것도 안 건다', () => { expect(findFolders(bots, '  ')).toEqual([]) })
  it('엔터 — 맞는 폴더가 있으면 맨 위로, 없으면 오케스트레이터에게 친 말을', () => {
    expect(pillEnter(findFolders(bots, '디캠'), '디캠')).toEqual({ go: 'dc' })
    expect(pillEnter(findFolders(bots, '다음 주 강의 일정 정리해 줘'), ' 다음 주 강의 일정 정리해 줘 ')).toEqual({ ask: '다음 주 강의 일정 정리해 줘' })
    expect(pillEnter([], '  ')).toBeNull()
  })
})

describe('폴더 현황 시트 묶음', () => {
  const now = T.getTime(), day = 86_400_000
  it('확인 대기 · 일하는 중이 먼저 · 14일 넘게 안 쓴 것은 오래 쉼', () => {
    expect(folderGroup('awaiting_input', now - 30 * day, now)).toBe('wait')
    expect(folderGroup('running', now - 30 * day, now)).toBe('run')
    expect(folderGroup('idle', now - 13 * day, now)).toBe('rest')
    expect(folderGroup(null, now - 14 * day, now)).toBe('idle')
  })
})
