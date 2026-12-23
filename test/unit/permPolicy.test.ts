import { describe, it, expect } from 'vitest'
import { autoAllows, fallbackRules, mergeGrants, rulesLabel, sessionOnly } from '../../src/core/permPolicy'

/**
 * 권한 정책 (2026-09-18 Dave: «중간에 권한을 바꿨는데 그 이후에도 계속 실행하기 전에 물어보네 …
 * 처음에 디폴트가 오토였는데도 허용해줘야 되는 상황이 너무 많아»)
 *  - 모드는 스폰 인자라 살아 있는 워커에는 못 넣는다 → 그 턴은 호스트가 모드 대신 답한다(autoAllows)
 *  - CLI 가 «항상 허용» 규칙 제안을 안 주면(복합 Bash) 호스트가 만든다(fallbackRules)
 */
describe('autoAllows — 호스트가 모드를 대신 집행한다', () => {
  it('항상 허용이면 질문(AskUserQuestion) 빼고 전부', () => {
    expect(autoAllows('bypassPermissions', 'Bash')).toBe(true)
    expect(autoAllows('bypassPermissions', 'Write')).toBe(true)
    expect(autoAllows('bypassPermissions', 'mcp__x__y')).toBe(true)
    expect(autoAllows('bypassPermissions', 'AskUserQuestion')).toBe(false)
  })
  it('편집 자동 수락이면 편집 도구만', () => {
    for (const t of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) expect(autoAllows('acceptEdits', t)).toBe(true)
    expect(autoAllows('acceptEdits', 'Bash')).toBe(false)
    expect(autoAllows('acceptEdits', 'WebFetch')).toBe(false)
  })
  it('수동·자동(auto)·계획·미정이면 아무것도 대신 답하지 않는다', () => {
    expect(autoAllows('auto', 'Bash')).toBe(false)
    expect(autoAllows('default', 'Bash')).toBe(false)
    expect(autoAllows('plan', 'Edit')).toBe(false)
    expect(autoAllows(undefined, 'Write')).toBe(false)
  })
})

describe('fallbackRules — CLI 제안이 비면 호스트가 세션 규칙을 만든다', () => {
  const rules = (r: ReturnType<typeof fallbackRules>) => r.flatMap((u) => u.rules.map((x) => x.ruleContent ?? x.toolName))
  it('복합 Bash 는 조각마다 첫 낱말 접두어 규칙 — cd · npm · tee', () => {
    const r = fallbackRules('Bash', { command: 'cd /tmp/x && npm run qa 2>&1 | tee log.txt; git status || true' })
    expect(rules(r)).toEqual(['cd:*', 'npm:*', 'tee:*', 'git:*', 'true:*'])
    expect(r[0]).toMatchObject({ type: 'addRules', behavior: 'allow', destination: 'session' })
    expect(r[0].rules[0].toolName).toBe('Bash')
  })
  it('환경변수 대입은 명령이 아니다 · 같은 낱말은 한 번만', () => {
    expect(rules(fallbackRules('Bash', { command: 'FOO=1 npm test && npm run build' }))).toEqual(['npm:*'])
  })
  it('첫 낱말을 못 믿으면(따옴표·치환) 도구 전체', () => {
    expect(rules(fallbackRules('Bash', { command: '"$(which node)" x.js' }))).toEqual(['Bash'])
    expect(rules(fallbackRules('Bash', {}))).toEqual(['Bash'])
  })
  it('Bash 아닌 도구는 도구 전체 · 질문은 규칙이 없다', () => {
    expect(rules(fallbackRules('Edit', { file_path: 'a.md' }))).toEqual(['Edit'])
    expect(rules(fallbackRules('mcp__folderbot__todo', {}))).toEqual(['mcp__folderbot__todo'])
    expect(fallbackRules('AskUserQuestion', {})).toEqual([])
  })
})

describe('rulesLabel — 무엇을 허용하는지 사람 말로', () => {
  it('Bash(cd:*) · Bash(npm:*) 꼴', () => {
    expect(rulesLabel(fallbackRules('Bash', { command: 'cd x && npm i' }))).toBe('Bash(cd:*) · Bash(npm:*)')
    expect(rulesLabel(fallbackRules('Write', {}))).toBe('Write')
  })
  it('CLI 가 준 제안(모양이 다를 수 있다)도 읽는다 · 못 읽으면 빈 문자열', () => {
    expect(rulesLabel([{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm run qa:*' }] }])).toBe('Bash(npm run qa:*)')
    expect(rulesLabel([{ foo: 1 }])).toBe('')
  })
})

/**
 * SG · «이 세션에서 항상 허용» 은 이 세션에만 (2026-11-30 사용자 제보 · 12/22 Dave «세션 안에서만 기억»).
 * 실 CLI(2.1.332)는 Bash 규칙을 `destination: localSettings` 로 제안한다 — 그대로 돌려주면 폴더의 설정 파일에 영구로 남는다.
 */
describe('sessionOnly — CLI 제안의 저장 위치를 이 세션으로 바꾼다', () => {
  const real = [
    { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'wc -c /etc/hosts' }], behavior: 'allow', destination: 'localSettings' },
    { type: 'addRules', rules: [{ toolName: 'Read', ruleContent: '//private/etc/**' }], behavior: 'allow', destination: 'session' },
    { type: 'addDirectories', directories: ['/private/etc'], destination: 'userSettings' },
    { type: 'setMode', mode: 'acceptEdits', destination: 'projectSettings' }
  ]
  it('파일에 쓰는 자리(local · project · user)가 하나도 안 남고 나머지 값은 그대로', () => {
    const out = sessionOnly(real) as { destination: string }[]
    expect(out.map((u) => u.destination)).toEqual(['session', 'session', 'session', 'session'])
    expect(out[0]).toMatchObject({ type: 'addRules', rules: real[0].rules, behavior: 'allow' })
    expect(real[0].destination).toBe('localSettings')   // 받은 값은 안 건드린다
  })
  it('저장 위치가 없는 제안에도 붙이고, 객체가 아닌 것은 버린다', () => {
    expect(sessionOnly([{ type: 'addRules', rules: [] }, null, 'x'])).toEqual([{ type: 'addRules', rules: [], destination: 'session' }])
  })
})

describe('mergeGrants — 워커가 다시 떠도 이 세션에서 허용한 것을 기억한다', () => {
  it('허용 규칙과 폴더만 모으고 같은 것은 한 번', () => {
    const a = mergeGrants(undefined, [
      { type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'npm:*' }, { toolName: 'Edit' }], behavior: 'allow' },
      { type: 'addDirectories', directories: ['/tmp/a'] }
    ])
    expect(a).toEqual({ allow: ['Bash(npm:*)', 'Edit'], additionalDirectories: ['/tmp/a'] })
    expect(mergeGrants(a, fallbackRules('Edit', {}))).toEqual(a)
  })
  it('막는 규칙 · 지우는 규칙 · 모드는 허용으로 기억하지 않는다', () => {
    expect(mergeGrants(undefined, [
      { type: 'addRules', rules: [{ toolName: 'Bash' }], behavior: 'deny' },
      { type: 'removeRules', rules: [{ toolName: 'Bash' }], behavior: 'allow' },
      { type: 'setMode', mode: 'bypassPermissions' }
    ])).toBeUndefined()
  })
})
