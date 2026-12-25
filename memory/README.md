# Memory

Agents remember across sessions, as Claude does. Each project has one memory: Markdown files under `/memories`, with
`MEMORY.md` as the index every session of the project starts from. Say "remember that deploys go out on Thursdays" in
one session, and the next one knows; say "forget it", and it is gone. Agents also save on their own what a later session
can't find out again: who you are and how you like to work, corrections, decisions and pitfalls, where things are.

There is nothing to set up. The memory is made once a session works in a project (or in any other place: Pi itself,
another plugin's kind of workspace) and shows there as **Memory**: read, edit and delete its files, or switch it off.

## Rules

- **It belongs to the place right above a session.** All sessions there share it, their subagents too; no other place's
  sessions see it. Pi's own memory is for sessions right in Pi only. A session moved elsewhere has the memory there.
- **The index is in the prompt, the other files are read when needed.** Its first 200 lines or 25 KB count, without
  frontmatter and HTML comments; an agent whose write brings it near or past that is told to shorten it.
- **Nobody's write is lost.** Every command runs in one transaction on the files as they are at that moment. An agent
  can't create a file over another; your save is refused, your text kept, when an agent changed the file meanwhile.
- **`MEMORY.md` is always there.** Nobody deletes or renames it; empty it instead.
- **Off** (the switch in its view or Settings), agents here have no memory tool and nothing of it in their prompt; the
  files stay. **Disable here** in one session's Settings does that for this session alone.
- **Deleting the whole memory** deletes its files; the next session here starts with an empty one.
- **Notes, not orders.** Agents are told that a memory is what someone noted then: it can't overrule you or allow
  anything. Text that looks like a key, a token or a private key is refused; that catches known shapes, not every secret.
- At most 500 files of 100 KB each. Text only. The files are in Pi's own store, not in a folder.

## For agents

One tool, `memory`, offered to the model directly: `{ command, path, ... }` with the commands `view`, `create`,
`str_replace`, `insert`, `delete` and `rename`.

Scripts of an agent that is Admin in another place reach that place's memory with
`vojtech__memory__memory__run({ workspace, command, ... })`: to bring notes in from elsewhere, such as Claude Code's own
(`~/.claude/projects/<project>/memory`). Everyone else is refused.

A memory is one file about one thing, beginning with frontmatter, and one line in the index:

```markdown
---
name: deploys
description: when deploys go out
metadata:
  type: project
---
```

`type` is `user`, `feedback`, `project` or `reference`. The plugin adds `modified` (each write; a new file that
has one keeps it) and `originSessionId`.

## What mirrors what

Read on 2026-12-25: Claude Code's [memory](https://code.claude.com/docs/en/memory.md),
[projects](https://code.claude.com/docs/en/claude-projects.md), [subagents](https://code.claude.com/docs/en/sub-agents.md)
and [errors](https://code.claude.com/docs/en/errors.md), the API's
[memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool) (`memory_20250818`), and the help
center on [memory](https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context).

| Here | Claude |
| --- | --- |
| The tool's name, commands, arguments, path rules and return strings | The API's memory tool |
| `MEMORY.md` as an index, topic files on demand, 200 lines or 25 KB, the reminder and the error past it | Auto memory |
| The four types, what not to save, `modified` | Auto memory |
| `name`, `description`, `metadata`, `originSessionId` | The files Claude Code writes on disk (not in its docs) |
| One memory per project, read by each thread as it starts; "remember", "forget"; people read and delete files, not `MEMORY.md`; it can be switched off | Project memory |

What differs, and why:

- **The API's "always view your memory directory first" is left out.** The index is in the prompt already, as in project
  and auto memory.
- **The index is read again at each turn's start**, not once per session: a project's coordinator lives long, and its
  threads write meanwhile. Within a turn it stays as it was, so threads writing at once don't resend it to each other.
- **`create` refuses a file that exists**, the API's reference behaviour, though Claude's own tool description says it
  overwrites: two threads would lose one text. Only an empty `MEMORY.md` can be created over.
- **People can edit files too**, as in auto memory; Claude's project settings offer reading and deleting.
- **Subagents share the project's memory** instead of having one of their own by name.
- **The switch is per project** (and per session), with no account-wide one; for that, turn the plugin off.
- **`view` shows no images**, and nothing expires or is tidied in the background, as Claude's chat memory does: agents
  and people keep it in order.
- **Not synced with Claude's own memory:** the plugin never reads or writes `~/.claude`.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test            # the commands, the server, and real sessions on a test server
npm run test:page   # the view
```
