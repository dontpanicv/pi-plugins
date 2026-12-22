# Reminders

Agents wake themselves up later: in some minutes or at a time of day, with a note to themselves. Say "wake up in 10
minutes and check the build" or "at 22:00, restart the job"; the agent sets a reminder and ends its turn, and at that
time its note comes back as a new input that starts a turn.

## For agents

`vojtech__reminders__tools__set({ note, minutes })` or `({ note, at, timezone? })`, `__list({})`, `__cancel({ reminder })`.
`at` is a time of day (`22:00`: its next occurrence), a local date and time (`2026-01-31T09:00`) or an ISO time with an
offset. Local is the time zone of the machine Pi runs on, unless `timezone` names another.

## Rules

- A reminder belongs to its session and comes to its main conversation; subagents have no reminder tools.
- It survives restarts. One that came due while Pi was off (or the machine asleep) comes once Pi runs again.
- It starts the session's agent when idle, and steers a run under way.
- One whose session is archived or gone is tried five times over ten minutes, then dropped.
- At most 100 wait in a session, at most a year ahead. No repeats: the agent sets the next one when it wakes.
- Each tool can be switched off per place: Settings, "Agent tools", Reminders.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```
