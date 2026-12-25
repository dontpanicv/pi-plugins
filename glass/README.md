# Glass

Another look for the whole of Pi Roam, in light and dark: Linear's quiet density, the work on one inset panel, tabs as
pills, and glass for what floats.

![A session in light](docs/light.png)
![A session in dark](docs/dark.png)

- **Window and panel.** The sidebar lies on the window's grey without an edge; the session or screen is one rounded
  panel beside it, its splits parted by hairlines.
- **Tabs** are pills in a track, a separator only between two at rest. A phone's strip looks the same.
- **Composer.** A sheet of glass: the conversation scrolls on under it.
- **Floating things** (menus, pickers, popovers, tips, ⌘K, dialogs) are see-through and blurred, with a bright rim.
- **Type and colour.** The system's typeface, a step denser on a desktop; an indigo accent for the brand's blue.

Install it from a clone of this repository, on each Pi that should have it:

```sh
pi-roam plugin install ./glass
```

It changes the look for everyone on that Pi. Light, dark or system stays each person's choice (Preferences). Switch the
plugin off on the Plugins page and Pi Roam's own look is back.

## Change it

The knobs are the first lines of `tokens.css`: `--glass-hue` (the accent: 275 indigo, 255 blue, 150 green),
`--glass-gap` and `--glass-radius` (the panel), `--glass-blur`. The surfaces' colours follow, light first, then dark
(twice: the device's scheme and a person's choice). After an edit, Apply on the Plugins page.

| File | What |
| --- | --- |
| `tokens.css` | values over the brand's own tokens: every page and plugin that keeps to the tokens follows |
| `sidebar.css` `panel.css` `transcript.css` `phone.css` `home.css` | the places whose shape changes |
| `floating.css` | what floats over the page |

## Rules

- Stylesheets only: no component of Pi Roam's is replaced, so it goes with other plugins that do.
- It hangs on Pi Roam's `data-…` marks and the readable part of its class names. `npm test` names each one a new Pi Roam
  no longer has; until fixed, that rule does nothing and the rest stands.
- Contrast, transparency and forced colours: more contrast brings stronger lines and full text, reduced transparency
  opaque surfaces (where the browser has the setting), forced colours the system's own.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
CHROMIUM_BIN=<a Chromium> npm run preview -- /tmp/glass   # pictures of every screen, on a Pi of its own
```

`ONLY=session-light` pictures one screen, `GLASS=off` Pi Roam's own look to compare.
