<p align="right"><b>한국어</b> · <a href="README.en.md">English</a></p>

# Folder Bot

**폴더마다 AI 동료 하나.** 할 일을 폴더에 넘기면 그 폴더의 봇이 일합니다.

<p align="center"><a href="https://folderbot.dev"><img src="docs/img/demo.gif" alt="Folder Bot 화면을 12초로 훑는 영상. 누르면 홈페이지에서 66초 영상을 볼 수 있습니다" width="880"></a></p>

<p align="center"><a href="https://folderbot.dev"><b>66초 영상 보기</b></a> · <a href="https://github.com/dave-jin/folderbot/releases/latest"><b>맥용 앱 받기</b></a> · <a href="docs/INSTALL.md">설치 안내</a></p>

Apple Silicon 맥에서 도는 무료 오픈소스 앱입니다. 봇은 내 맥에서 [Claude Code](https://claude.ai/code)로 일하고, 만든 파일은 내 폴더에 그대로 남습니다.

## 어떻게 쓰나

### 폴더를 고르면 봇이 생깁니다

<img src="docs/img/folder.jpg" alt="독서모임 폴더를 연 화면. 왼쪽부터 폴더 목록, 할 일, 문서, 봇과 나눈 대화가 나란히 있다" width="800">

PARA로 나눈 폴더를 그대로 씁니다. 봇은 그 폴더의 지침(`CLAUDE.md`), 할 일(`todo.md`), 자료를 읽고 일합니다. 폴더, 할 일, 문서, 대화를 한 화면에서 봅니다.

### 할 일을 모아 하루를 짭니다

<img src="docs/img/planner.jpg" alt="플래너 화면. 왼쪽의 할 일을 오른쪽 시간표에 끌어다 놓았다" width="800">

플래너가 폴더마다 흩어진 할 일을 모아 하루, 한 주, 한 달로 보여 줍니다. 할 일을 시간표에 끌어다 놓으면 그 시간이 잡힙니다.

### 맡길 일은 봇에게 넘깁니다

<img src="docs/img/handoff.jpg" alt="할 일을 폴더로 넘긴 뒤 봇이 일하는 중이라고 표시된 화면" width="800">

할 일을 폴더로 넘기면 봇이 그 폴더의 자료를 읽고 일합니다. 어디까지 했는지는 할 일 바로 아래에 뜹니다. 여러 폴더에 넘기면 봇들이 나란히 일합니다.

### 결과는 파일로 남습니다

<img src="docs/img/result.jpg" alt="봇이 만든 특강 안내문을 문서 창에서 연 화면" width="800">

봇이 만든 문서를 앱에서 바로 열어 보고, 고칠 곳이 있으면 그 자리에서 고칩니다.

### 자리를 비워도 폰으로 이어집니다

<img src="docs/img/phone.jpg" alt="아이폰에서 봇이 허락을 묻는 화면. 허용 단추가 보인다" width="800">

허락이 필요한 일을 만나면 봇이 폰으로 묻습니다. 「허용」을 누르면 집에 켜 둔 맥에서 일이 이어집니다.

<sub>화면 속 폴더와 대화는 예시입니다.</sub>

## 9월과 달라진 것

| | 9월 | 지금 |
|---|---|---|
| **할 일에서 바로 맡깁니다** | 폴더를 열고 대화를 시작했습니다 | 플래너에 적은 할 일을 그 자리에서 폴더로 넘깁니다 |
| **한 화면에서 봅니다** | 봇 목록과 대화가 있었습니다 | 폴더, 할 일, 문서, 대화가 나란히 서고 봇의 상태가 할 일 옆에 뜹니다 |
| **어디서든 이어집니다** | 맥 한 대와 폰에서 썼습니다 | 맥 여러 대를 오가고, 폰에서 허락하고 이어서 시킵니다 |

## 코딩 에이전트와 무엇이 다른가

| | 코딩 에이전트 | Folder Bot |
|---|---|---|
| 일하는 단위 | 코드 저장소 | 강의, 가계부, 이사 준비 같은 내 폴더 |
| 읽는 것 | 코드 | 그 폴더의 지침, 할 일, 자료 |
| 여러 일을 할 때 | 창이나 탭을 나눕니다 | 폴더마다 봇이 있고, 오케스트레이터가 전체를 봅니다 |

오케스트레이터는 폴더 전체를 보는 봇입니다. 인박스에 넣어 둔 파일을 어느 폴더로 옮길지 제안하고, 허락을 받으면 옮깁니다. 다른 폴더의 봇에게 일을 넘기기도 합니다.

## 설치

**필요한 것**

- Apple Silicon 맥, macOS 14 이상
- [Claude Code](https://claude.ai/code) 로그인(Claude 구독 또는 API 키)
- 폰이나 다른 맥에서 쓰려면 [Tailscale](https://tailscale.com)을 권합니다

**순서**

1. [릴리스](https://github.com/dave-jin/folderbot/releases/latest)에서 `.dmg` 파일을 받아 응용 프로그램 폴더에 끌어 놓습니다.
2. 「확인되지 않은 개발자」라고 뜨면 터미널에 이 한 줄을 넣습니다. 아직 애플 개발자 서명이 없어서 뜨는 안내입니다.
   ```bash
   xattr -dr com.apple.quarantine "/Applications/Folder Bot.app"
   ```
3. 앱을 열고 권한 화면에서 「전체 디스크 접근」과 「알림」을 켭니다.
4. 「이 맥에서 호스트 실행」을 누르고 폴더들이 모여 있는 곳을 고릅니다.
5. 아이폰에서는 Safari로 호스트 주소를 열고 홈 화면에 추가합니다. 다른 맥에는 같은 앱을 깔고 호스트 주소와 페어링 코드를 넣습니다.

Claude Code나 Grok Bot에서 「할 일로 넣어 줘」라고 말하고 싶다면 설정 › 연결에서 「앱 연결」을 누릅니다. 호스트 맥에서 쓰는 앱만 연결할 수 있습니다.

다음부터는 앱이 30분마다 새 릴리스를 확인해 스스로 받아 둡니다. 막히면 [설치 안내](docs/INSTALL.md)를 봐 주세요.

## 아직 안 되는 것

- 앱 화면은 한국어만 있습니다.
- 봇이 일하려면 호스트 맥이 켜져 있어야 합니다.
- Windows와 Intel 맥에서는 돌지 않습니다.
- [Codex CLI](https://github.com/openai/codex)를 골라 쓰는 기능은 베타입니다. 앱 안에 승인 화면이 없어서 권한은 Codex 샌드박스가 정하고, 문서 열기나 오케스트레이터 요청 같은 Folder Bot 도구는 Claude Code 세션에서만 씁니다.

## 만든 방식

```
아이폰(웹앱) ─┐                            ┌─ 봇 A (1. Projects/…)  Claude Code 세션
맥북(앱)    ─┼── HTTPS/SSE ──▶ 호스트 맥 ─┼─ 봇 B (2. Area/…)      Claude Code 세션
호스트 맥   ─┘        (Tailscale)          └─ 오케스트레이터 (맨 위 폴더) + MCP (봇 사이 위임)
```

| 폴더 | 하는 일 |
|---|---|
| `src/core` | 타입, 폴더 규칙, `todo.md` 해석, 상태 관리. Electron과 화면 코드에 기대지 않는 TypeScript |
| `src/host` | 봇 관리, Claude Code 실행, HTTP·SSE 서버, MCP 서버, 루틴, 푸시 알림 |
| `src/client` | 맥과 폰에서 함께 쓰는 화면 |
| `desktop` | Electron 앱. 호스트 실행, 원격 연결, 메뉴 막대, 자동 업데이트, 권한 화면 |
| `bin` | `folderbot` 명령줄 도구 |

봇의 상태는 고른 폴더 안 `.folderbot/`에, 대화와 설정은 `~/Library/Application Support/Folder Bot/`에 저장합니다. 따로 쓰는 데이터베이스는 없습니다.

### 직접 고쳐 보기

```bash
npm install
npm run qa          # 타입 검사, 단위 검사, 빌드, 실제 화면 검사
npm run build && node bin/folderbot.mjs init <폴더들이 모인 곳> && node bin/folderbot.mjs start
```

검사할 때는 실제 `claude`를 띄우지 않고 흉내 내는 프로그램을 씁니다(`FOLDERBOT_CLI_BIN=test/fixtures/stub-claude.mjs`). 데스크톱 앱은 `desktop/`에서 `npx electron-builder --mac --arm64`로 만듭니다.

더 읽을거리: [사용 시나리오](docs/SCENARIOS.md) · [바깥 에이전트 연결](docs/BRIDGE.md) · [호스트 운영](docs/RUNBOOK-mini.md) · [기획과 결정 기록](docs/PRD.md)

## 라이선스

[MIT](LICENSE). 자유롭게 쓰고 고치고 나누세요. 단, [`sounds/`](sounds/README.md)의 소리는 ElevenLabs로 만든 것이라 MIT에 들어가지 않습니다.

[Dave(진대연)](https://github.com/dave-jin)가 Claude Code와 함께 만듭니다. 영상 음악은 Kevin MacLeod의 [Digital Lemonade](https://incompetech.com)([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))입니다.
