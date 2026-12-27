// 맥 알림음 (SO · 2026-12-27) — 앱 안(Contents/Resources)에 소리 파일이 있을 때만 이름을 준다. 없는 이름을 주면 맥이 소리 없이 띄울 수 있다
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const NAME = 'FolderBot.aiff'
const alertSound = (dir = process.resourcesPath) => (dir && existsSync(join(dir, NAME)) ? { sound: NAME } : {})
module.exports = { alertSound, NAME }
