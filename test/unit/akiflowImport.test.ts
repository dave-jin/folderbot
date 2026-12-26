import { describe, expect, it } from 'vitest'
import { firstOf, htmlToMd, mapTasks, weekOf, type AkTask } from '../../scripts/akiflow/map'
import { splitTags } from '../../src/core/todo'

const t = (p: Partial<AkTask>): AkTask => ({ id: 'a1', url: 'https://link.example/a1', title: '일', ...p })
const run = (l: AkTask[], rules = {}) => mapTasks(l, rules, { today: '2026-12-26', now: 720, folderOf: (p) => (p === '강의' ? '1. Projects/강의' : null) })
const S = '11111111-2222-4333-8444-555555555555'

describe('Akiflow 옮기기', () => {
  it('설명 — 글과 링크와 체크 목록을 잃지 않는다', () => {
    expect(htmlToMd('<p>가 &amp; 나</p><p>주소: <a href="https://x.kr/a?b=1&amp;c=2">https://x.kr/a?b=1&amp;c=2</a><br><a href="https://y.kr">노트</a></p>')).toBe('가 & 나\n\n주소: https://x.kr/a?b=1&c=2\n[노트](https://y.kr)')
    expect(htmlToMd('<ol><li data-list="unchecked"><span class="ql-ui"></span>하나 </li><li data-list="bullet">둘</li><li>셋</li></ol>')).toBe('- [ ] 하나\n- 둘\n1. 셋')
  })
  it('첫 5분 → 첫 행동', () => { expect(firstOf('👉 첫 5분 (10/18 할일이): https://x.kr 을 열어 제목만 훑는다. 다음 주에 잡았다.')).toBe('링크를 열어 제목만 훑는다'); expect(firstOf('그냥 글')).toBe('') })
  it('주', () => { expect(weekOf('2026-51')).toEqual(['2026-12-20', '2026-12-26']); expect(weekOf('2027-1')).toEqual(['2027-01-03', '2027-01-09']); expect(() => weekOf('2030-2')).toThrow() })
  it('날짜 · 시각 · 마감 · 소요 · 중요 · 봇', () => {
    const [a] = run([t({ title: '🤖 메일: 답장', datetime: '2026-12-29T14:00:00', deadline: '2026-12-30', duration: 90, priority: 'HIGH', project_name: '강의', links: ['https://z.kr'] })]).rows
    expect(a).toMatchObject({ folder: '1. Projects/강의', title: '메일 — 답장', by: 'bot', sched: '2026-12-29', at: '14:00', due: '2026-12-30', desc: '약 90분', flag: true, links: ['https://z.kr', 'https://link.example/a1'] }); expect(a.someday).toBeUndefined()
  })
  it('태그 일곱 — 봇이 함은 봇 줄로, 나머지는 글자 태그로 · todo.md 에서 그대로 읽힌다', () => {
    const tags = ['🤖 봇이 함', '🙋 Dave 몫', '❓ 정보 필요', '⌛ 시간필요', '🙏🏻 요청 및 기다림', '🤔', '🧠'].map((name) => ({ name })), [a, b] = run([t({ tags }), t({ tags: [tags[1]] })]).rows
    expect(a.by).toBe('bot'); expect(b.by).toBe('me'); expect(a.tags).toEqual(['🙋-Dave-몫', '❓-정보-필요', '⌛-시간필요', '🙏🏻-요청-및-기다림', '🤔', '🧠'])
    expect(splitTags(`일: 약 5분 ${a.tags.map((x) => `#${x}`).join(' ')}`)).toEqual({ text: '일: 약 5분', tags: a.tags })
  })
  it('지난 시각은 되살리지 않고 글로 남긴다', () => { const [a] = run([t({ datetime: '2026-12-21T13:40:00' })]).rows; expect(a.at).toBeUndefined(); expect(a.sched).toBe('2026-12-21'); expect(a.body).toContain('원래 12/21 13:40') })
  it('주 · 달 · 언젠가 · 묶음 · 모르는 프로젝트', () => {
    const { rows, miss } = run([t({ plan_week: '2026-51' }), t({ plan_month: '2027-01' }), t({ priority: 'LOW', parent_task_title: '🤖 큰 일', project_name: '없는 곳' })])
    expect(rows[0].sched).toBe('2026-12-26'); expect(rows[1]).toMatchObject({ someday: true, desc: '1월 중' }); expect(rows[2]).toMatchObject({ someday: true, folder: '' }); expect(rows[2].body).toMatch(/묶음 «큰 일».*중요도 낮음.*없는 곳/); expect(miss).toEqual(['없는 곳'])
  })
  it('반복은 회차가 아니라 한 줄 — 지난 회차면 다음 날짜로', () => {
    const r = { [S]: { rule: 'FREQ=WEEKLY;BYDAY=MO', folder: '강의' } }
    expect(run([t({ id: `${S}_2026-11-30`, datetime: '2026-12-21T11:45:00' }), t({ id: `${S}_2026-12-28`, date: '2026-12-28' })], r).rows).toMatchObject([{ ak: S, sched: '2026-12-28', rep: 'FREQ=WEEKLY;BYDAY=MO', folder: '1. Projects/강의' }])
    expect(run([t({ id: `${S}_2026-11-30`, date: '2026-12-21' })], r).rows[0].sched).toBe('2026-12-28'); expect(run([t({ id: `${S}_2026-11-30`, date: '2026-12-21' })]).miss).toEqual(['반복 «일»'])
  })
  it('같은 시각에 겹친 일은 차례로 세운다', () => {
    const at = { datetime: '2026-12-29T14:00:00' }, { rows } = run([t({ ...at, title: '4) 보험', duration: 25, parent_task_title: '이사' }), t({ ...at, title: '3) 공과금', duration: 5, parent_task_title: '이사' }), t({ ...at, title: '이사', duration: 50 })])
    expect(Object.fromEntries(rows.map((r) => [r.title, r.at]))).toEqual({ 이사: '14:00', '3) 공과금': '14:50', '4) 보험': '14:55' })
  })
})
