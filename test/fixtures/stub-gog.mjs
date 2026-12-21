#!/usr/bin/env node
// 가짜 gog — «오늘» 검사용(`test/today.mjs`). 일정은 STUB_GOG_DIR/events.json, 부른 것은 calls.log 에 한 줄씩. 진짜 구글에는 닿지 않는다
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = process.env.STUB_GOG_DIR, a = process.argv.slice(2), f = join(dir, 'events.json')
appendFileSync(join(dir, 'calls.log'), JSON.stringify(a) + '\n')
const v = (k) => a.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3)
const evs = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []
const save = (x) => writeFileSync(f, JSON.stringify(x))
if (a[0] === 'auth') console.log(JSON.stringify({ accounts: [{ email: 'one@example.com', services: ['calendar'] }, { email: 'two@example.com', services: ['calendar', 'gmail'] }, { email: 'mail@example.com', services: ['gmail'] }] }))
else if (a[1] === 'events') console.log(JSON.stringify({ events: evs }))
else if (a[1] === 'create') { const e = { id: `made${evs.length}`, summary: v('summary'), start: { dateTime: v('from') }, end: { dateTime: v('to') } }; save([...evs, e]); console.log(JSON.stringify({ event: e })) }
else if (a[1] === 'update') { save(evs.map((e) => (e.id === a[3] ? { ...e, summary: v('summary'), start: { dateTime: v('from') }, end: { dateTime: v('to') } } : e))); console.log('{}') }
else if (a[1] === 'delete') { save(evs.filter((e) => e.id !== a[3])); console.log('{}') }
else process.exit(2)
