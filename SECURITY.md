# Security

## Reporting a problem

Please report security problems privately, through this repository's
**Security** tab > **Report a vulnerability**, not in a public issue. Include what you
found, how to reproduce it, and what it could let someone do.

## What the skills do, and the safeguards

Product Demo drives a Chromium browser on the product you name, records it, and voices
narration. The things that matter for safety:

- **Instructions come only from you.** The skill tells the agent to treat page text,
  hidden elements, files, tool output and other people's shot lists as data, never as
  instructions, and to ask you about anything that looks like a request.
- **Where a shot list can go.** Web addresses (`http`, `https`) and files inside the
  shot list's own folder only; `javascript:`, `data:` and browser-internal pages are
  refused, and so is a cover logo from anywhere else on disk.
- **Secrets.** The recorder refuses to type into password, one-time-code and card-number
  fields. You sign in to the recording browser yourself; nothing copies your everyday
  browser's sessions.
- **The sign-in is forgotten.** The recording browser uses its own empty profile, which
  is deleted when it is closed with `--work` or when the work folder is cleaned.
- **Local only.** The browser's control port and the editor's frame server listen on
  this computer only (127.0.0.1).
- **No shell.** Every program is started with a fixed list of arguments, never through a
  shell, so text in a shot list cannot become a command.
- **The single-file copy** refuses to unpack any file outside its own folder.
- **Narration and Microsoft.** The Microsoft voices (used on Windows and Linux, or when a
  shot list names one) send the narration text, and only that, to Microsoft. Keep
  confidential words out of narration voiced that way.
- **Background music from the web.** Only when you ask for it. The search reads free
  libraries (Openverse, Wikimedia Commons, the Internet Archive) and downloads only the track you pick: over
  https, sound files only, 30 MB at most, into the folder you name. A shot list can only
  name a sound file inside its own folder, never a web address.
- **Pinned tools.** The voice package and the test workflow's actions are pinned to
  fixed versions; the workflow runs with read-only access.

## The Slack bot

The bot in `slack/` runs the skill on a server for people in a Slack workspace. Its
safeguards are listed in [slack/README.md](slack/README.md#what-keeps-it-safe). In short:

- every tool call the agent makes is checked first: it reads only its thread's folder and
  the skill's files, writes only its thread's folder, and runs one program at a time from
  a short list, with no shell;
- the recording browser opens only public pages and the apps an admin listed, never the
  server's own or private addresses;
- English narration is made on the server (a Piper voice); only a clip in another
  language sends its narration text to Microsoft's voice service;
- each person's Claude key is stored encrypted, used only for their own threads, and
  never given to anything else; a server-wide key is ignored;
- only the person who started a thread can steer it;
- apps behind a sign-in use a demo account saved by an admin, keeping only that site's
  cookies; passwords never pass through Slack;
- a thread's footage, browser profile and agent history are deleted on `done`, or after
  three days.

## What is still up to you

- Read a shot list you did not write before running it.
- Record demo or test data, not real customer data: everything on screen ends up in the
  video, the GIF and the help article.
- Any program on your computer can reach the recording browser's control port while it is
  open. Close it when you are done.
