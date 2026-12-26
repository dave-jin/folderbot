import { describe, expect, it } from 'vitest'
import { anchor, commonRules, firstDayOf, formatRule, nextDayOf, okRule, parseRule, readRepeat, rollOf, ruleText, shiftRule } from '../../src/core/repeat'
import { readTask } from '../../src/core/day'
import { formatLine, parseTodo, rollLine, splitMeta } from '../../src/core/todo'

const R = (s: string) => parseRule(s)!
describe('RP · 반복 규칙', () => {
  it('구글이 준 글을 읽고 같은 뜻으로 적는다', () => {
    for (const s of ['FREQ=DAILY', 'FREQ=WEEKLY;BYDAY=MO,WE', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH', 'FREQ=MONTHLY;BYMONTHDAY=29', 'FREQ=MONTHLY;BYDAY=3TU', 'FREQ=MONTHLY;BYDAY=-1FR', 'FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=29', 'FREQ=WEEKLY;BYDAY=SA;COUNT=5']) expect(formatRule(R(s))).toBe(s)
    expect(formatRule(R('RRULE:FREQ=WEEKLY;WKST=SU;BYDAY=SA'))).toBe('FREQ=WEEKLY;BYDAY=SA')
    expect(formatRule(R('FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2'))).toBe('FREQ=MONTHLY;BYDAY=2TU')
  })
  it('다 못 읽는 규칙은 null — 멋대로 줄여 읽지 않는다', () => { for (const s of ['FREQ=HOURLY', 'FREQ=MONTHLY;BYDAY=1MO,3MO,2TU', 'FREQ=MONTHLY;BYMONTHDAY=1,15', 'FREQ=WEEKLY;BYHOUR=9', 'FREQ=MONTHLY;BYMONTHDAY=-1', '', 'X', 'FREQ=DAILY;FREQ=DAILY']) expect(parseRule(s), s).toBeNull(); expect(ruleText('FREQ=HOURLY')).toBe('구글에서 정한 반복') })
  it('끝나는 날 — 시각이 있는 일정은 그날 밤까지, 다시 읽으면 같은 날', () => { const r = { ...R('FREQ=WEEKLY;BYDAY=SA'), until: '2027-01-30' }; expect(formatRule(r)).toBe('FREQ=WEEKLY;BYDAY=SA;UNTIL=20270130'); expect(formatRule(r, true)).toMatch(/UNTIL=20270\d{3}T\d{6}Z$/); expect(R(formatRule(r, true)).until).toBe('2027-01-30') })
  it('다음 날', () => {
    expect(nextDayOf(R('FREQ=WEEKLY;BYDAY=SA'), '2026-12-26', '2026-12-26')).toBe('2027-01-02')
    expect(nextDayOf(R('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH'), '2026-12-29', '2026-12-29')).toBe('2026-12-31')
    expect(nextDayOf(R('FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH'), '2026-12-29', '2026-12-31')).toBe('2027-01-12')
    expect(nextDayOf(R('FREQ=MONTHLY;BYMONTHDAY=31'), '2027-01-31', '2027-01-31')).toBe('2027-02-28')
    expect(nextDayOf(R('FREQ=MONTHLY;BYDAY=-1FR'), '2026-12-25', '2026-12-25')).toBe('2027-01-29')
    expect(nextDayOf(R('FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29'), '2028-02-29', '2028-02-29')).toBe('2029-02-28')
    expect(nextDayOf(R('FREQ=DAILY;UNTIL=20261227'), '2026-12-26', '2026-12-27')).toBeNull()
  })
  it('늦게 끝내도 지난 것을 쌓지 않는다 · 횟수를 다 채우면 끝', () => {
    expect(rollOf('FREQ=DAILY', '2026-12-20', '2026-12-26')).toEqual({ day: '2026-12-27', rule: 'FREQ=DAILY' })
    expect(rollOf('FREQ=WEEKLY;BYDAY=SA', '2026-12-22', '2026-12-22')).toEqual({ day: '2026-12-26', rule: 'FREQ=WEEKLY;BYDAY=SA' })   // 밀려서 화요일로 옮긴 것도 다음은 토요일
    expect(rollOf('FREQ=WEEKLY;BYDAY=SA', '2027-01-02', '2026-12-30')!.day).toBe('2027-01-09')   // 미리 끝냈으면 그다음
    expect(rollOf('FREQ=WEEKLY;BYDAY=SA;COUNT=2', '2026-12-26', '2026-12-26')!.rule).toBe('FREQ=WEEKLY;BYDAY=SA;COUNT=1'); expect(rollOf('FREQ=WEEKLY;BYDAY=SA;COUNT=1', '2026-12-26', '2026-12-26')).toBeNull()
  })
  it('화면 글 · 고르는 목록 · 끌어 옮기기', () => {
    expect(['FREQ=DAILY', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', 'FREQ=WEEKLY;BYDAY=SA', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH', 'FREQ=MONTHLY;BYMONTHDAY=29', 'FREQ=MONTHLY;BYDAY=3TU'].map((s) => ruleText(s))).toEqual(['매일', '평일마다', '매주 토', '2주마다 화 · 목', '매달 29일', '매달 셋째 화요일'])
    expect(commonRules('2026-12-29').map((s) => ruleText(s, true))).toEqual(['매일', '평일마다', '매주 화요일', '매달 29일', '매년 12월 29일'])
    expect(formatRule(shiftRule(R('FREQ=WEEKLY;BYDAY=MO,WE'), '2026-12-28', '2026-12-29'))).toBe('FREQ=WEEKLY;BYDAY=TU,TH')
    expect(formatRule(shiftRule(R('FREQ=MONTHLY;BYDAY=3TU'), '2026-12-15', '2026-12-23'))).toBe('FREQ=MONTHLY;BYDAY=4WE')
    expect(formatRule(anchor({ f: 'W', n: 1 }, '2026-12-26'))).toBe('FREQ=WEEKLY;BYDAY=SA'); expect(firstDayOf(R('FREQ=WEEKLY;BYDAY=SA'), '2026-12-26')).toBe('2026-12-26')
  })
  it('말로 적은 반복', () => {
    const now = new Date(2026, 11, 26, 10, 0), t = (s: string) => { const r = readTask(s, now); return [r.text, r.rep, r.day, r.at] }
    expect(t('매주 토 9시 발행')).toEqual(['발행', 'FREQ=WEEKLY;BYDAY=SA', '2027-01-02', 540])   // 오늘이 토요일이지만 9시가 지났다
    expect(t('매주 토 11시 발행')).toEqual(['발행', 'FREQ=WEEKLY;BYDAY=SA', '2026-12-26', 660])
    expect(t('매주 화 목 저녁 7시 운동')).toEqual(['운동', 'FREQ=WEEKLY;BYDAY=TU,TH', '2026-12-29', 1140]); expect(t('운동 매주 화·목요일')).toEqual(['운동', 'FREQ=WEEKLY;BYDAY=TU,TH', '2026-12-29', undefined])
    expect(t('매일 약 먹기')).toEqual(['약 먹기', 'FREQ=DAILY', '2026-12-26', undefined]); expect(t('매달 5일 관리비 내기')).toEqual(['관리비 내기', 'FREQ=MONTHLY;BYMONTHDAY=5', '2027-01-05', undefined]); expect(t('2주마다 화 회고')).toEqual(['회고', 'FREQ=WEEKLY;INTERVAL=2;BYDAY=TU', '2026-12-29', undefined])
    // 반복이 아닌 말은 제목이다
    for (const s of ['매일경제 읽기', '매주 토론 준비', '매주 일정 정리', '매일']) expect(readTask(s, now), s).toMatchObject({ text: s }); expect(readTask('매주 일정 정리', now).rep).toBeUndefined()
    expect(readRepeat('매주')).toBeNull()
  })
})
describe('RP · 줄의 표식', () => {
  it('적고 읽는다 — 본문 바로 뒤에 선다(모르는 옛 판도 뒤의 표식은 읽는다)', () => {
    const s = formatLine('발행', '약 60분', 'me', false, { rep: 'FREQ=WEEKLY;BYDAY=SA', sched: '2026-12-26', at: '09:00', id: 'abcd1234', tags: ['글'] })
    expect(s).toBe('- [ ] 발행: 약 60분 #글 <!-- rep:FREQ=WEEKLY;BYDAY=SA --> ⏳ 2026-12-26 <!-- at:09:00 --> <!-- t:abcd1234 -->')
    expect(parseTodo(s)[0]).toMatchObject({ title: '발행', desc: '약 60분', tags: ['글'], rep: 'FREQ=WEEKLY;BYDAY=SA', sched: '2026-12-26', at: '09:00', id: 'abcd1234' })
    expect(splitMeta('일 <!-- rep:HELLO -->').text).toBe('일 <!-- rep:HELLO -->'); expect(okRule('FREQ=DAILY --><b>')).toBe(false)
  })
  it('끝내면 다음 줄이 위에 서고 끝낸 줄에서는 반복이 빠진다 — 마감도 같은 만큼', () => {
    const md = ['# todo', '', '- [ ] 앞', '- [ ] 발행: 약 60분 <!-- rep:FREQ=WEEKLY;BYDAY=SA --> ⏫ 📅 2026-12-27 ⏳ 2026-12-26 <!-- at:09:00 --> <!-- gcal:G1 --> <!-- t:abcd1234 --> <!-- ak:X --> <!-- note:n1 -->', '- [ ] 뒤', ''].join('\n')
    const r = rollLine(md, 3, '2026-12-26', { id: 'zzzz9999', note: 'n2' })!, l = r.md.split('\n')
    expect(l[3]).toBe('- [ ] 발행: 약 60분 <!-- rep:FREQ=WEEKLY;BYDAY=SA --> ⏫ 📅 2027-01-03 ⏳ 2027-01-02 <!-- at:09:00 --> <!-- t:zzzz9999 --> <!-- note:n2 -->')
    expect(l[4]).toContain('<!-- gcal:G1 --> <!-- t:abcd1234 -->'); expect(l[4]).not.toContain('rep:'); expect(r.line).toBe(4); expect(r.next).toEqual({ id: 'zzzz9999', day: '2027-01-02', note: 'n1' }); expect(l[5]).toBe('- [ ] 뒤')
    expect(rollLine(r.md, 4, '2026-12-26', { id: 'a', note: 'b' })).toBeNull()
  })
})
