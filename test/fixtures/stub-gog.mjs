#!/usr/bin/env node
// 가짜 gog — «오늘» 검사용(`test/today.mjs`). 일정은 STUB_GOG_DIR/events.json, 부른 것은 calls.log 에 한 줄씩. 진짜 구글에는 닿지 않는다
// STUB_GOG_DIR/mode 에 fail(못 닿음) · auth(로그인 풀림) 를 적어 두면 캘린더 명령이 그렇게 실패한다. 지운 것은 진짜처럼 status: cancelled 로 남는다
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = process.env.STUB_GOG_DIR, a = process.argv.slice(2), f = join(dir, 'events.json')
appendFileSync(join(dir, 'calls.log'), JSON.stringify(a) + '\n')
const v = (k) => a.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3)
const evs = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []
const save = (x) => { writeFileSync(`${f}.tmp`, JSON.stringify(x)); renameSync(`${f}.tmp`, f) }
const out = (x) => console.log(JSON.stringify(x)), die = (m) => { console.error(m); process.exit(1) }
const mode = existsSync(join(dir, 'mode')) ? readFileSync(join(dir, 'mode'), 'utf8').trim() : ''
const props = Object.fromEntries(a.filter((x) => x.startsWith('--private-prop=')).map((x) => x.slice(15).split('=')))
const updated = new Date().toISOString(), body = { summary: v('summary'), start: { dateTime: v('from') }, end: { dateTime: v('to') }, updated }
if (a[0] === 'auth') out({ accounts: [{ email: 'one@example.com', services: ['calendar'] }, { email: 'two@example.com', services: ['calendar', 'gmail'] }, { email: 'mail@example.com', services: ['gmail'] }] })
else if (mode === 'fail') die('dial tcp: lookup www.googleapis.com: no such host')
else if (mode === 'auth') die('oauth2: "invalid_grant" "Token has been expired or revoked."')
else if (a[1] === 'events') {
  const [k, val] = (v('private-prop-filter') ?? '').split('='), from = Date.parse(v('from')), to = Date.parse(v('to'))
  const inside = (e) => !(Date.parse(e.end?.dateTime ?? e.end?.date) <= from) && !(Date.parse(e.start?.dateTime ?? e.start?.date) >= to)
  out({ events: evs.filter((e) => e.status !== 'cancelled' && (!k || (e.extendedProperties?.private?.[k] === val && inside(e)))) })
} else if (a[1] === 'create') { const e = { id: `made${evs.length}`, status: 'confirmed', ...body, htmlLink: `https://calendar.example.com/${evs.length}`, extendedProperties: { private: props } }; save([...evs, e]); out({ event: e }) }
else {
  const e = evs.find((x) => x.id === a[3]); if (!e) die('Google API error (404 notFound): Not Found')
  if (a[1] === 'event') out({ event: e })
  else if (a[1] === 'update') { const n = { ...e, ...body, extendedProperties: { private: { ...e.extendedProperties?.private, ...props } } }; save(evs.map((x) => (x === e ? n : x))); out({ event: n }) }
  else if (a[1] === 'delete') { if (e.status === 'cancelled') die('Google API error (410 deleted): Resource has been deleted'); save(evs.map((x) => (x === e ? { ...e, status: 'cancelled', updated } : x))); out({}) }
  else process.exit(2)
}
