<p align="right"><a href="README.md">한국어</a> · <b>English</b></p>

# Folder Bot

**An AI teammate for every folder.** Hand a task to a folder and that folder’s bot does the work.

<p align="center"><a href="https://folderbot.dev/en"><img src="docs/img/demo-en.gif" alt="A 12-second look at the Folder Bot screens. Click to watch the 66-second film on the website" width="880"></a></p>

<p align="center"><a href="https://folderbot.dev/en"><b>Watch the film (66 s)</b></a> · <a href="https://github.com/dave-jin/folderbot/releases/latest"><b>Download for Mac</b></a> · <a href="docs/INSTALL.md">Install guide (Korean)</a></p>

Folder Bot is a free, open-source app for Apple Silicon Macs. Bots run on your own Mac with [Claude Code](https://claude.ai/code), and everything they make stays in your folders.

> The app’s interface and documentation are Korean only for now.

## How it works

### Pick a folder, get a bot

<img src="docs/img/folder.jpg" alt="A book club folder open in the app, with the folder list, tasks, a document and the chat side by side" width="800">

Keep the PARA folders you already have. A bot reads that folder’s instructions (`CLAUDE.md`), tasks (`todo.md`) and material before it works. Folders, tasks, documents and chat share one screen.

### Plan your day from every folder

<img src="docs/img/planner.jpg" alt="The planner, with a task dragged from the list onto the timeline" width="800">

The planner gathers tasks from all your folders and lays them out by day, week or month. Drag a task onto the timeline to book the time.

### Hand it to a bot

<img src="docs/img/handoff.jpg" alt="A task handed to its folder, marked as in progress by the bot" width="800">

Send a task to its folder and the bot works from the material there. Its progress shows under the task. Hand off several and the bots work side by side.

### Results are files

<img src="docs/img/result.jpg" alt="A class handout made by a bot, open in the document pane" width="800">

Open what a bot made in the app and edit it right there.

### Keep going from your phone

<img src="docs/img/phone.jpg" alt="A bot asking for permission on an iPhone, with an Allow button" width="800">

When a bot needs permission, it asks on your phone. Tap Allow and the work continues on the Mac you left running.

<sub>Folders and chats shown are examples.</sub>

## New since September

| | September | Now |
|---|---|---|
| **Hand off from the task** | You opened a folder and started a chat | Write a task in the planner and send it to its folder from there |
| **See it on one screen** | There was a bot list and a chat | Folders, tasks, documents and chat sit side by side, with each bot’s status next to the task |
| **Pick up anywhere** | It ran on one Mac and your phone | Move between several Macs, and approve or continue from your phone |

## How it differs from a coding agent

| | Coding agents | Folder Bot |
|---|---|---|
| Works in | A code repository | Your folders: a class, the budget, a move |
| Reads | Code | That folder’s instructions, tasks and material |
| Many jobs at once | Split windows or tabs | A bot per folder, and an orchestrator that sees them all |

The orchestrator is the bot that looks after the whole set of folders. It suggests where files in your inbox belong, moves them once you approve, and passes work to other folders’ bots.

## Install

**What you need**

- An Apple Silicon Mac on macOS 14 or later
- A [Claude Code](https://claude.ai/code) login (Claude subscription or API key)
- [Tailscale](https://tailscale.com) is recommended for your phone or a second Mac

**Steps**

1. Download the `.dmg` from [Releases](https://github.com/dave-jin/folderbot/releases/latest) and drag the app into Applications.
2. If macOS says the developer can’t be verified, run this line in Terminal. The app isn’t signed with an Apple developer certificate yet.
   ```bash
   xattr -dr com.apple.quarantine "/Applications/Folder Bot.app"
   ```
3. Open the app and turn on Full Disk Access and notifications when it asks.
4. Choose to run the host on this Mac (「이 맥에서 호스트 실행」) and pick the place where your folders live.
5. On your iPhone, open the host address in Safari and add it to the Home Screen. On another Mac, install the same app and enter the host address and pairing code.

After that, the app checks for a new release every 30 minutes and downloads it by itself.

## Not yet

- The interface is Korean only.
- The host Mac has to be on for bots to work.
- It doesn’t run on Windows or Intel Macs.
- Using [Codex CLI](https://github.com/openai/codex) in a session is in beta. There is no approval screen in the app, so the Codex sandbox decides permissions, and Folder Bot’s own tools work only in Claude Code sessions.

## Under the hood

```
iPhone (web app) ─┐                           ┌─ Bot A (1. Projects/…)  Claude Code session
MacBook (app)    ─┼── HTTPS/SSE ──▶ Host Mac ─┼─ Bot B (2. Area/…)      Claude Code session
Host Mac         ─┘      (Tailscale)          └─ Orchestrator (top folder) + MCP
```

| Folder | What it does |
|---|---|
| `src/core` | Types, folder rules, `todo.md` parsing and state, in plain TypeScript with no Electron or DOM |
| `src/host` | Bot registry, Claude Code workers, HTTP and SSE server, MCP server, routines, push |
| `src/client` | The interface shared by Mac and phone |
| `desktop` | The Electron app: host mode, remote client, menu bar, self-update, permissions |
| `bin` | The `folderbot` command-line tool |

Bot state lives in `.folderbot/` inside the folder you picked. Chats and settings live in `~/Library/Application Support/Folder Bot/`. There is no separate database.

### Build it yourself

```bash
npm install
npm run qa          # type check, unit tests, build, checks on the real screens
npm run build && node bin/folderbot.mjs init <your top folder> && node bin/folderbot.mjs start
```

Tests use a stand-in instead of the real `claude` (`FOLDERBOT_CLI_BIN=test/fixtures/stub-claude.mjs`). Build the desktop app from `desktop/` with `npx electron-builder --mac --arm64`.

## License

[MIT](LICENSE). Use it, change it, share it. The sounds in [`sounds/`](sounds/README.md) were made with ElevenLabs and are not covered by MIT.

Made by [Dave Jin](https://github.com/dave-jin) with Claude Code. Music in the film: [Digital Lemonade](https://incompetech.com) by Kevin MacLeod ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
