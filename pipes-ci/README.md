# Pipes CI

The CI runs of `meiroio/pipes` beside every session in the Pipes project, read with the GitHub CLI.

- **The Pipes CI pane** opens at the right of the chat the first time a session of the project shows. It lists the runs
  going on now with their running and failed jobs, then the history. Each run and job opens on GitHub.
- **CI** in the composer's footer shows how the CI stands and opens the pane again.

It reads GitHub only while a page shows it: every 15 seconds while a run is active, else every 30. It uses the login
`gh` has on this machine, so only an owner of the Pi sees it. The repository and the project are in `own.ts`.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
```
