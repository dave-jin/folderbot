# 소리 묶음

`sounds.enc` 는 포커스 모드의 소리 열 가지와 맥 알림음을 잠근 파일입니다. ElevenLabs 로 만들었습니다.

**이 폴더의 소리는 MIT 라이선스에 들어가지 않습니다.** 앱에 넣어 함께 나누는 것은 되지만, 소리 파일만 떼어 따로 나누거나 파는 것은 ElevenLabs 약관이 막습니다. 그래서 열쇠 없이는 풀리지 않게 두었습니다.

- 소스만 받아 지어도 앱은 그대로 돕니다. 소리는 화면이 스스로 만들어 냅니다(`src/client/focusSound.ts`).
- 배포(CI)는 저장소 비밀값 `SOUND_KEY` 로 풀어 넣습니다. 풀린 파일은 `open/` 에 생기고 저장소에 올라가지 않습니다.
- 쓰는 법은 `scripts/sounds.mjs` 머리말에 있습니다.

**The sounds in this folder are not covered by the MIT license.** They were generated with ElevenLabs and may ship only as part of the app. Building from source works without them; the app synthesizes its own sounds instead.
