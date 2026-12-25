# Coordinated projects

A project is one ongoing conversation. Tell it what needs doing, as it comes up; its coordinator starts a session (a
thread) for each piece of work, keeps track of all of them and tells you what is done and what needs you. Modelled on
[Claude's Projects](https://code.claude.com/docs/en/claude-projects) (the 2026 beta), on your own machine and with any
model Pi offers.

![A project: its conversation beside its threads](docs/project.png)

## Use it

1. **+ New**, ⋯, **Coordinated project**: a goal, the folder it works in, a model. "Look around and propose first
   threads" lets the coordinator take a first turn by itself.
2. Write into the conversation: a bug report, a list of tasks, a question. New work becomes threads, follow-ups go to
   the thread already in that area, quick questions are answered in place.
3. Watch the **Overview**. Press a thread to open it whole beside the conversation: read it, write to it, stop it,
   answer its approvals.

Tell the coordinator how you want it: "propose threads before starting them", "at most two at a time", "shorter
updates". Standing rules go into **Settings, Project instructions**, which every thread gets.

## What is as in Claude

| Claude's Projects | Here |
| --- | --- |
| One conversation with a coordinator | The project's Conversation, a session whose agent has the coordinating tools |
| Threads: whole sessions with their own context | Sessions in the project; any session you make in it or move into it is a thread too |
| Own branch, pull request when the work calls for one | A git worktree and branch (`thread/<title>-<id>`) from the remote's default branch |
| A thread reports back when it finishes | Its final message goes to the conversation, also after a restart; failures and stops too |
| Overview: Ready for review, Waiting on you, Working, Landing, Idle, Resolved | The same groups |
| Resolved by you, by Claude, once merged, or after an idle week | The same |
| Auto-fix: CI failures and review comments | "Watch pull requests": the idle thread is told and works on them |
| Suggested threads | The same, with Start and Start all |
| Goal, instructions (16,000 characters) | The same; a change reaches running threads at their next step, not only new ones |
| Context: files threads produce | The files folder, and the project's documents and other things |
| Scheduled tasks | Daily or on weekdays you name; ask for them in the conversation |
| Message another project: allow once, always, deny | The same, between projects one person made |
| Pause, archive, delete | Pause in Settings; archive and delete are Pi's own |
| Project memory | The [memory](../memory/) plugin, in every session of the project. Neither plugin needs the other |
| One user | Shared as you share any place in Pi |

## What differs

- **Threads run where your folder is**, not in a cloud: nothing moves while that machine sleeps or Pi is off.
- **Worktrees only on the machine Pi runs on.** On another machine, or where the folder is no git repository, threads
  share the folder. The coordinator can also ask for that (`worktree: false`).
- **One folder per project.** Claude clones several repositories into every thread; here the instructions name the others.
- **No file upload in Context.** Put files into the files folder, or attach them in the conversation.
- **No usage per thread** in the Overview: each session's composer shows its own.
- **No "continue when the limit resets"**: a thread that failed shows under Waiting on you.
- **One model setting for new threads and the conversation at the start.** Later, change the conversation's own in its
  composer and the threads' under "Model, folder and access"; the coordinator can start a thread on another when asked.

## Rules

- Only the conversation's agent coordinates. Threads hold the project's context, and none of its tools.
- Threads are made for the person who made the project, and work with what that person may use.
- A report is marked as an agent's, never as your words, and neither is a review comment.
- At most 20 threads of a project work at once. How many you want is the coordinator's to follow, not enforced.
- A worktree with nothing uncommitted is removed when its session is deleted for good. Branches always stay.
- Pull requests are read with `gh`, as it is signed in on the machine Pi runs on; without it, threads show without them.
- Worktrees and files are in `~/.pi-projects/<project>/`.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
CHROMIUM_BIN=<a Chromium> npm run preview   # walks through the page on a Pi of its own and pictures it
```

`engine.ts` is what a project does, `server.ts` who may ask for it, `prompt.ts` and `tools.ts` what the agents get.
