# 할 일 창구 — 바깥 에이전트가 할 일을 바로 넣는 길 (TK)

예전 Akiflow MCP 처럼, 주소와 열쇠를 넣은 에이전트라면 어디서든 Folder Bot 에 할 일을 넣는다. 오케스트레이터(LLM)를 거치지 않는다.

| 도구 | 하는 일 |
|---|---|
| `folderbot_todo_add` | 할 일 하나를 넣는다. `title` 과 `source`(어디서 나온 일인지)는 꼭 있어야 한다 |
| `folderbot_todo_list` | 할 일을 읽는다 |
| `folderbot_folder_list` | 넣을 수 있는 폴더 이름을 읽는다 |

- 폴더를 못 가리면 인박스에 넣고, 원하던 폴더 이름을 출처 옆에 적는다.
- 같은 폴더에 같은 제목의 열린 일이 있으면 새로 만들지 않는다. 그래서 답을 못 받은 에이전트가 다시 불러도 된다.
- 고치기 · 끝내기 · 지우기는 없다.
- Folder Bot 이 꺼져 있으면 실패한다. 에이전트가 바로 안다. 따로 쌓아 두지 않는다.

## 열쇠

```sh
folderbot key add claude              # 넣기 · 읽기. 열쇠는 이때 한 번만 보인다
folderbot key add 폰 --add-only        # 넣기만
folderbot key list
folderbot key rm claude               # 바로 못 쓰게 된다. 앱을 다시 켜지 않아도 된다
```

사람이 터미널에서 실행할 때만 만든다. 봇이나 파이프로 부르면 거절한다.

## 주소

`http://127.0.0.1:7374/mcp`(본체 포트 + 1). 열쇠가 하나라도 있어야 열린다.

```sh
claude mcp add --transport http --scope user folderbot-todo http://127.0.0.1:7374/mcp --header "Authorization: Bearer <열쇠>"
```

claude.ai 와 폰은 이 맥에 직접 못 닿으므로 443 포트의 공개 https 주소가 따로 필요하다. **그 통로는 이 서버(7374)만 가리켜야 한다. 본체(7373)를 가리키면 안 된다.**

## 울타리

- **Folder Bot 이 띄운 Claude 봇에게는 이 도구를 숨긴다**(TK-2). claude.ai 커넥터나 `--scope user` 로 붙인 MCP 는 이 맥의 봇에게도 보여서, 그대로 두면 봇이 «제안» 을 건너뛴다. 도구 이름의 머리 `folderbot_` 로 거르므로 커넥터 이름은 아무렇게나 지어도 된다. **Codex 봇은 거르지 못한다 — Folder Bot 이 도는 맥의 Codex 설정에는 붙이지 않는다.**
- 본체와 서버가 다르다. 이 서버에는 `/mcp` 하나만 있다.
- 열쇠는 `Authorization` 머리말로만 받고, 파일(`door-keys.json` · 0600)에는 지문만 둔다.
- 열쇠마다 한 시간에 넣기 100번 · 부르기 600번. 틀린 열쇠는 모두 합쳐 100번까지만 답한다.
- 남는 위험: 열쇠가 새면 남이 할 일을 넣고 읽을 수 있다. 넣은 글은 폴더 봇도 읽는다. 의심되면 `folderbot key rm` 이 먼저다.
