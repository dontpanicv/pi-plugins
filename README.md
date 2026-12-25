# Plugins for Pi Roam

| Plugin | What it does |
| --- | --- |
| [reminders](reminders/) | Agents wake themselves up later: "wake up in 10 minutes", "check again at 22:00". |
| [credentials](credentials/) | Agents ask for a password or token in a private form and use it in commands without seeing it. |
| [glass](glass/) | Another look for the whole page, in light and dark: an inset panel, pill tabs, floating glass. |
| [limits](limits/) | What is left of the Claude subscription Pi is signed in to, and whether it will last, as thin bars at the foot of the sidebar. |
| [memory](memory/) | Agents remember across a project's sessions, as Claude does: files under `/memories`, a `MEMORY.md` index every session starts from. |
| [pipes-ci](pipes-ci/) | The CI runs of one GitHub repository beside a project's sessions. Made for one repository: change it in `own.ts`. |
| [spaces](spaces/) | A session that runs work instead of doing it: it starts a session per task beside it, tracks them and reports back, as Claude's Projects and Amp's Spaces do. |

Each folder is a plugin of its own. Clone this repository and install the ones you want into a running Pi:

```sh
pi-roam plugin install ./reminders
pi-roam plugin install ./credentials
pi-roam plugin install ./glass
```
