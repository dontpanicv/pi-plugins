# Limits

What is left of the Claude subscriptions Pi is signed in to, and whether it will last: a quiet row of thin bars at the
foot of the sidebar, above Pi Roam's own controls.

![The row and its details](docs/limits.png)

- **A bar per limit**: the running five hours, the week, a single model's week.
- **The fill** is what is left of the limit. **The notch** is how much of its time is left.
- **Fill past the notch**: it lasts to the reset, with that much to spare. **Fill short of it**: it is used too fast,
  the missing piece in amber. Under 10% left the fill turns red.
- **Hover or press** the row for the same in words: percent left, the reset, the pace, when it would run out.

## What it reads

Every Anthropic account signed in to this Pi at its top (Settings, model providers), not API keys. The server asks
Anthropic with that sign-in, every five minutes at most and only while a page is open; the access token never reaches a
page. It is what Claude Code's `/usage` asks, not a documented API, so it may change. A failed read dims the bars and
says why in the details. A provider whose address or models were changed in its settings can't be read.

Only owners of the Pi see the row; it is absent where there is no subscription.

## Good to know

It replaces the sidebar's foot (`RailFootView`), the only way to add a row there, and draws the built-in controls again
as Pi Roam 1.10 does (`foot.tsx`). When a new Pi Roam changes its foot, carry the change over; with the plugin off, Pi
Roam's own foot is back.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
CHROMIUM_BIN=<a Chromium> [WITH=<another plugin's folder>] npm run preview -- /tmp/limits   # pictures, on a Pi of its own
```
