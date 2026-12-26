# Spaces

A Space is a session that runs work instead of doing it. Tell it what needs doing, as it comes up; it starts a session
(a thread) beside it for each piece of work, keeps track of all of them and tells you what is done and what needs you.
Modelled on [Claude's Projects](https://code.claude.com/docs/en/claude-projects) (the 2026 beta) and
[Amp's Spaces](https://ampcode.com/docs/spaces), inside the projects you already have.

![A Space: its conversation beside its threads](docs/space.png)

## Use it

1. On any start screen, press **Space** instead of **Session** under the message field and write what you want taken
   care of. Session is always the default, and what you typed stays when you switch.
2. New work becomes threads, follow-ups go to the thread already in that area, quick questions are answered in place.
3. Watch the **Overview** beside the conversation. Press a thread to open it there whole: read it, write to it, stop it,
   answer what it asks.

In the sidebar, threads stand under their Space as its branches. A thread's dot says what it needs: red waits on you,
blue works, green has a pull request, grey is idle, hollow is resolved. The group stands where its last touched session
would.

Threads are ordinary sessions in the same project: you rename, archive and delete them as any other. An archived one leaves the Overview. Your other sessions are never touched. A project may have several Spaces.

A report shows in the conversation as it is. The Space's model runs for one only where it left itself a next step (start
what builds on it, bring results together, answer what you asked), so most reports cost nothing. It reads the others
when it next runs.

**Questions** come with options to press, in the conversation and in Pi's Inbox: pick, or write an answer of your own,
there or in the chat. A thread that waits on one shows under Waiting on you, and reports once you answered.

![A thread waiting on two questions](docs/questions.png)

**Read-only threads** are for research, reviews and diagnoses: they look and report, and can change nothing.

Tell a Space how you want it: "propose threads before starting them", "at most two at a time", "shorter updates".
Standing rules go into **Settings, Instructions**, which every thread gets.

## What is as in Claude

| Claude's Projects | Here |
| --- | --- |
| One conversation with a coordinator | The Space, a session whose agent has the coordinating tools |
| Threads: whole sessions with their own context | Sessions in the same place, started by the Space |
| Own branch, pull request when the work calls for one | A git worktree and branch (`thread/<title>-<id>`) from the remote's default branch |
| A thread reports back when it finishes | The same, also after a restart; failures and stops too. It costs no run of the Space's model unless it has a next step. One that ended on a question reports once it is answered |
| Overview: Ready for review, Waiting on you, Working, Landing, Idle, Resolved | The same groups |
| Resolved by you, by Claude, once merged, or after an idle week | The same |
| Auto-fix: CI failures and review comments | "Watch pull requests": the idle thread is told and works on them |
| Suggested threads | The same, with Start and Start all |
| Goal, instructions (16,000 characters) | The same; a change reaches running threads at their next step |
| Models for the coordinator and for threads | The Space's own in its composer, the threads' in Settings |
| Context: files threads produce | The files folder |
| Scheduled tasks | Daily or on weekdays you name; ask for them in the conversation |
| Message another project: allow once, always, deny | The same, between Spaces one person made |
| Pause | In Settings |
| Project memory | The [memory](../memory/) plugin: a project's Spaces, threads and other sessions share one. Neither plugin needs the other |

## What differs

- **A Space is in your project, not a project of its own.**
- **Threads run where your folder is**, not in a cloud: nothing moves while that machine sleeps or Pi is off.
- **Worktrees only on the machine Pi runs on.** On another machine, or where the folder is no git repository, threads
  share the folder. The Space can also ask for that (`worktree: false`).
- **One folder.** Claude clones several repositories into every thread; here the instructions name the others.
- **No file upload in Context**, **no usage per thread** in the Overview, **no "continue when the limit resets"**: a
  thread that failed shows under Waiting on you.

## Rules

- A Space changes no files and runs no commands, and a read-only thread calls only what is known to read: refused at the
  call, also from a script or a subagent. Both look with `read`, `list_files`, `search_files` and `git_read` (history,
  diffs, pull requests). Connected services (MCP) stay open to a Space and closed to a read-only thread, but for reading
  web pages.
- A read-only thread works in the Space's folder, uncommitted changes and all, or on a branch the Space names.
- Only the Space's own agent coordinates. Threads get the Space's context and none of its tools.
- Threads are made for the person who made the Space, and only while they may still start sessions there.
- A report is marked as an agent's, never as your words, and neither is a review comment.
- At most 20 threads of a Space work at once. How many you want is the Space's to follow, not enforced.
- A worktree with nothing uncommitted is removed when its session is deleted for good. Branches always stay.
- Pull requests are read with `gh`, as it is signed in on the machine Pi runs on; without it, threads show without them.
- Worktrees and files are in `~/.pi-spaces/<space>/`.
- Deleting the Space thing from a session's Things makes it an ordinary session again.
- The sidebar's graph marks and orders Pi's own rows, found by marks on the page that are no public API. Should an update
  change them, the sidebar is Pi's plain list. A thread whose Space isn't in the same list shows its dot alone.
- The switch finds Pi's start block by a mark on the page that is no public API. Should an update of Pi change it, Space
  opens a screen of its own instead.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
CHROMIUM_BIN=<a Chromium> npm run preview   # walks through it on a Pi of its own and pictures it
```

`engine.ts` is what a Space does, `server.ts` who may ask for it, `prompt.ts` and `tools.ts` what the agents get,
`guard.ts` what they may not call,
`questions-form.tsx` the questions, `rail-graph.tsx` the sidebar, `start-switch.tsx` and `new-space.tsx` the start screen.

Quiet reports, read-only threads, the guard and questions in the chat follow ideas of
[pi-continuo](https://github.com/giuseppeg/pi-continuo) by Giuseppe Gurgone; the code is this plugin's own.
