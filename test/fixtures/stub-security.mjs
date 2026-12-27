#!/usr/bin/env node
// 가짜 `/usr/bin/security` — 검사가 이 맥의 진짜 열쇠고리를 건드리지 않게(`FOLDERBOT_SECURITY_BIN`). 값은 `STUB_KEYCHAIN` 파일에만 산다
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const f = process.env.STUB_KEYCHAIN, all = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}, save = () => writeFileSync(f, JSON.stringify(all)), a = process.argv.slice(2), at = (k) => a[a.indexOf(k) + 1]
if (a[0] === '-i') { const m = /^add-generic-password -U -s "([^"]+)" -a "([^"]+)" -w "([^"]+)"\n$/.exec(readFileSync(0, 'utf8')); if (m && !process.env.STUB_KEYCHAIN_LOCKED) { all[`${m[1]}|${m[2]}`] = m[3]; save() } process.exit(0) }
const id = `${at('-s')}|${at('-a')}`; if (!all[id]) process.exit(44)
if (a[0] === 'find-generic-password') process.stdout.write(all[id] + '\n'); else { delete all[id]; save() }
