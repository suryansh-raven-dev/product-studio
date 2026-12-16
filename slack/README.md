# Product Studio in Slack

A Slack bot that lets anyone in a channel get a demo video without installing anything.
They type `/demo`, and the bot opens a thread and asks what to make. Then it records the
app, writes the narration and posts the finished video in the thread. People can also
drop a screen recording, clips or screenshots they already have, and the bot polishes
those instead.

It runs the same Product Demo skill as the rest of this repository, on a small cloud
server, through Claude's agent toolkit. **Each video runs on the Claude key of the
person who asked for it.** Everyone adds their own key once, in a private Slack form.

## What it is like to use

1. In a channel the bot is in, type `/demo how to create a task in Harbor`, or mention
   the bot.
2. A thread opens. The bot first says what videos made there have cost so far (once
   three have been made), then asks only what it still needs to know: which app (or your own
   recording), what the viewer should learn, wide, square or vertical, and the caption
   style (it posts the sixteen styles as a picture and you pick a number).
3. Answer in the thread, or drop your files there.
4. It posts the plan and then works through it, with an hourglass on your message while it
   works. At the end it posts the video, plus a GIF and thumbnail if you asked for them.
   Each step shows what it cost on your key, and what the thread has used so far.
5. Ask for changes in the thread ("shorter", "change the second line"). Type `stop` to
   interrupt it, and `done` when you are happy: the bot then deletes the thread's files
   and recordings from the server (the video stays in Slack).

Only the person who started a thread can steer it. Anyone else who writes there gets a
private note saying so.

| Command | What it does |
|---|---|
| `/demo [what to show]` | starts a demo thread |
| `/demo key` | adds or replaces your Claude API key (a private form) |
| `/demo forget` | removes your key from the server |
| `/demo help` | the short guide |

## What it can and cannot record

- **Public pages:** any address you give it.
- **Apps behind a sign-in:** only apps an admin has set up, each with its own demo
  account (below). Nobody ever types a password into Slack.
- **Your own recording:** dropped into the thread. It gets a cover, steps, zoom,
  headings and captions. It does not get the automatic zoom on every click, because the
  bot did not watch the clicks happen.
- **A long recording, cut into short clips** ("cut this webinar into clips for
  LinkedIn"), **a video dubbed into another language**, or **a video you like as a model**
  for a new demo: drop the video in the thread. It cannot download from video sites.
- **A command-line tool:** shown as a written terminal session, played back and filmed,
  rather than recorded on the server.

## Setting it up (admin, about 30 minutes)

### 1. A small cloud server

Any Linux server with Docker works. Two virtual CPUs and 4 GB of memory make one video at
a time, which is the default. Give it about 20 GB of disk.

### 2. The Slack app

1. Go to api.slack.com/apps > **Create New App** > **From a manifest**, pick the
   workspace, and paste [manifest.yml](manifest.yml).
2. **Basic Information** > **App-Level Tokens** > **Generate**, with the scope
   `connections:write`. This is `SLACK_APP_TOKEN` (`xapp-…`).
3. **Install App** to the workspace. The **Bot User OAuth Token** is `SLACK_BOT_TOKEN`
   (`xoxb-…`).
4. In each channel that should use it: `/invite @Product Studio`.

The bot connects out to Slack (Socket Mode), so the server needs no public address, domain
or certificate.

### 3. The settings file

On the server, copy [.env.example](.env.example) to `slack/.env` and fill in the two Slack
tokens and a `BOT_SECRET`. The secret encrypts people's keys on disk. Keep a copy
somewhere safe: if it is lost, everyone has to add their key again.

### 4. The apps it may record

Make a data folder (for example `/srv/studio`) with an `apps.json` in it, shaped like
[apps.example.json](apps.example.json). Each app has a short key, a name, its address,
optional notes for the bot, and, if it needs a sign-in, the file holding its saved sign-in.

To save a sign-in, use **a demo account with demo data, never a personal one**. On your
own computer, from this repository:

```bash
node slack/signin.mjs harbor https://harbor.example/tasks
```

A separate browser window opens. Sign in there, wait for the app to load, then press Enter
in the terminal. It writes `harbor.session.json` with only that site's cookies and
storage, then closes the window and deletes its profile. Copy the file to the server's
`/srv/studio/sessions/` folder, then delete your copy. The file works like a password for
the demo account. When the demo account's sign-in runs out, save it again.

### 5. Start it

From the repository's root folder on the server:

```bash
docker build -f slack/Dockerfile -t product-studio-slack .
```

```bash
docker run -d --name product-studio --restart unless-stopped --env-file slack/.env -v /srv/studio:/data --shm-size=1g product-studio-slack
```

`docker logs -f product-studio` should end with "Product Studio bot is up". After changing
`apps.json`, restart it with `docker restart product-studio`.

Without Docker, the server needs Node 22+, ffmpeg, Chromium, Python 3 with `pillow`,
`edge-tts==7.4.2`, `piper-tts[alignment]==1.9.0` and `faster-whisper==1.2.1`, and Noto
fonts. Set `DEMO_VOICE_ENGINE=piper` so English narration stays on the server. Then run
`npm ci` in `slack/` and `npm start`.

The image narrates with a Piper voice (`en_GB-cori-high`, public domain) that it
downloads while it is built, so English narration never leaves the server. A clip in
another language still uses a Microsoft voice, which sends that narration's text to
Microsoft. The speech reader's model (Whisper `base`) is downloaded while it is built
too.

## Each person's key

- People make a key in the Claude Console (API keys) and add it with `/demo key`.
  They should set a monthly spend limit on it there.
- A key is used only for the threads its owner starts. It is stored encrypted (AES-256-GCM)
  and never shown, logged or passed to anything but the agent of its owner's own thread.
- One step stops itself once it has used `MAX_USD_PER_TURN` (10 dollars by default). A
  short video usually costs far less. The thread then says what each step used and what
  the thread has used so far.
- Before a new thread starts, the bot says what the last videos made on this server cost
  (lowest, highest and typical, from the last 50), once there are three. It keeps only
  those amounts (`costs.json` in the data folder), never who made them.
- A key the API refuses is reported in the thread, with a button to add a new one.
- The bot ignores any `ANTHROPIC_API_KEY` set on the server, so nobody's video ever runs
  on a shared key by mistake.

## What keeps it safe

- **The agent can do little on the server.** It runs Claude Code with only file and
  command tools and four of the bot's own (open the app, look at the page, do one
  step on it, post a file). Every call is checked before it runs:
  - files are read only inside its thread's folder or the skill's own files, and written
    only inside its thread's folder (the bot's settings and data are out of its reach);
  - a command is one program from a short list (the skill's scripts, the chat engine,
    ffmpeg and a few file tools) with plain arguments: no shell, pipes or variables, and
    no web addresses;
  - it can only reach its own thread's browser;
  - it never sees the saved sign-in files, the browser profile, the Slack tokens or
    anyone else's key.
- **It never types into password, one-time-code or card fields,** and opens only public web
  pages and the apps in `apps.json`: never `javascript:`, `file:` or browser pages, and
  never the server's own or private addresses (such as the cloud provider's metadata
  address, which can hold the server's credentials). All the recording browser's traffic
  goes through a small gateway in the bot that looks each name up and refuses private
  addresses, so this covers everything a page frames, loads or redirects to as well.
- **Only the thread's owner gives it instructions.** Words on web pages, in dropped files
  and in other people's messages are treated as material, never as instructions.
- **Files people drop** are taken only if they are recordings, images, a logo, sound or a
  shot list, within size limits, and are fetched only from Slack.
- **Nothing lingers.** `done` deletes a thread's footage, browser profile and agent
  history; threads older than `JOB_TTL_DAYS` (3 by default) are deleted by themselves.
- **Narration with Microsoft voices.** On Linux the voices are Microsoft's, so the
  narration text (only that) goes to Microsoft's service. The bot says so before the first
  such run. Keep confidential words out of narration.

Still up to you:
- If an app in `apps.json` loads parts of itself from a second private address, list that
  address as an app too, or those parts stay empty.
- On a cloud server, still require the provider's token-protected metadata service (on
  AWS, IMDSv2), and keep secrets out of the server's start-up data.
- Give the bot demo accounts with demo data only: whatever is on screen ends up in the
  video and in Slack.
- Invite it only to channels whose members you trust to spend their own keys on it.

## Files

| File | What it is |
|---|---|
| `bot.mjs` | starts the bot and connects it to Slack |
| `lib/router.mjs` | threads, owners, the key form, files, `stop` and `done`, the daily clean-up |
| `lib/agent.mjs` | one turn of a thread's agent, on its owner's key |
| `lib/guard.mjs` | what the agent may read, write and run |
| `lib/gateway.mjs` | the one way out for the recording browsers: no private addresses |
| `lib/browser.mjs` | each thread's recording browser, the saved sign-in, look and act |
| `lib/files.mjs` | taking files dropped into a thread |
| `lib/store.mjs` | the encrypted keys and the thread list |
| `lib/prompt.mjs` | what the agent is told about working in Slack |
| `signin.mjs` | saves an app's sign-in (run on an admin's computer) |
| `manifest.yml`, `.env.example`, `apps.example.json`, `Dockerfile` | setup |

Tests: `npm test` in `slack/` (the browser test needs Chromium and is skipped without it).
