<p align="center">
  <img src="docs/readme/banner.svg" alt="Unerhört" width="100%">
</p>

<p align="center">
  Voice chat that runs directly between browsers: no accounts, no installation, no voice server.<br>
  You open a room, share the link and talk, in stereo with up to 510 kbit/s.
</p>

<p align="center">
  <a href="https://unerhört.app/"><img src="docs/readme/open.svg" alt="Open the app" height="52"></a>
</p>

<p align="center">
  <a href="#getting-started">Getting started</a> ·
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#troubleshooting">Troubleshooting</a> ·
  <a href="#the-beasts">The beasts</a> ·
  <a href="#development">Development</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/room-dark.png">
    <img src="docs/readme/room-light.png" alt="A room with six people: one shares a game, next to it the channels and the chat" width="100%">
  </picture>
</p>

## Getting started

1. Open the app, enter your name and click **Open room**.
2. Allow access to the microphone.
3. Send the invite link to the others with **Copy link**. They only have to open it and join.

> [!TIP]
> On your first visit the lobby offers a short recording setup that adjusts the microphone for you.
> It is worth the minute.

## Features

### 🎧 Sound

- Send quality from 64 to 510 kbit/s, 128 by default
- Headphone mode without the browser's echo cancellation, noise suppression and automatic gain.
  Turn it off when you use speakers, otherwise the others hear themselves.
- Voice threshold: nothing below the level you choose is sent
- Guided recording setup that measures background, typing and voice, then sets the microphone
  volume and voice threshold. You can also ask others in the room to run it.
- Master volume and a separate volume for each person

### 🖥️ Screen sharing

- Share a screen, a window or a browser tab with your channel, in 720p or 1080p at 30 fps
- The picture keeps its proportions: an ultrawide screen arrives as an ultrawide picture
- Sound can be included for browser tabs in Chrome and Edge
- Watch next to the channels or in full screen. If several people share, you choose whose screen
  you see.
- Phones can watch. Browsers on Android cannot share.

### 🚪 Rooms

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/channels-dark.png">
    <img src="docs/readme/channels-light.png" alt="The lobby with four people, a second channel and the chat" width="720">
  </picture>
</p>

- A lobby and any number of channels. You only hear the people in your own channel.
- A text chat in each channel, for links and for those who cannot talk. It reaches whoever is in the
  channel at that moment and is stored nowhere.
- Drag people to another channel, or click them and pick one. They are told who moved them and can go
  back with one click.
- Everyone has the same rights: anyone can create, rename and delete channels, move people or remove
  someone from the room. Whoever was removed can come back with the link.
- A reload takes you back to the same room and channel, muted if you were muted before
- Mute key of your choice (default <kbd>M</kbd>), which works while the tab has the focus

### 🔧 When something goes wrong

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/engine-room-dark.png">
    <img src="docs/readme/engine-room-light.png" alt="The engine room: rates as a waveform, ping, jitter and loss for each person" width="720">
  </picture>
</p>

- Bitrate, latency, packet loss and connection type for each person
- The engine room for the curious, switched on in the settings: the current rates in the header, the
  last minute as a waveform, details for each connection and for the screen you watch
- Notices when the microphone is lost, a VPN extension blocks connections or the clock is wrong
- A connection log you can copy or save

### 🌍 Languages and themes

The app is available in English and German, with a light and a dark theme.

## How it works

<p align="center">
  <img src="docs/readme/how-it-works.svg" alt="First the browsers find each other through a public relay, then they talk directly" width="100%">
</p>

The app itself is a static page. To find each other, browsers use public infrastructure through
[Trystero](https://github.com/dmotz/trystero): Nostr relays by default, or BitTorrent trackers or
MQTT brokers. Public STUN servers tell each browser its own address. After that, everyone in the
room is connected to everyone else, and the audio takes the direct path.

This has consequences worth knowing:

> [!IMPORTANT]
> **The link is the key.** It contains the room name, password and connection method. Anyone who
> has it can join. All of that is in the part after the `#`, which browsers do not send to the web
> server.

> [!WARNING]
> **The others can see your IP address**, because you are connected to them directly.

- **Audio, shared screens and texts are encrypted** between the browsers, as always with WebRTC.
  The connection details that pass through the relays are encrypted with a key derived from the
  room and its password.
- **Upload grows with the channel.** Each listener gets their own copy: at 128 kbit/s and four
  listeners, that is about 0.5 Mbit/s. A shared screen is only sent to those who watch it, but takes
  far more: up to 2.5 Mbit/s for each viewer in 720p and 6 Mbit/s in 1080p, up to twice that for
  ultrawide screens.
- **Some networks do not work.** There is no TURN server to fall back on when a firewall or
  router prevents a direct connection.

## Troubleshooting

| Problem                                                           | What helps                                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Others stay on “connecting…”                                      | Turn off VPN extensions in the browser and reload the page                                                      |
| “Your browser blocks direct connections” in Vanadium (GrapheneOS) | Set Privacy and security → WebRTC IP handling policy to “Default public interface only” and reload the page     |
| People who join later cannot reach you                            | Set your computer's clock to automatic                                                                          |
| Nobody finds each other                                           | Check that everyone uses the same link, or open a new room with another connection method under **Choose room** |
| The others hear themselves                                        | Whoever uses speakers turns off headphone mode                                                                  |
| You are too quiet even at full volume                             | Turn up the input level in the system settings or the headset's software, then run the recording setup again    |

If none of this helps, the connection log in the settings shows what happened. It contains names
and connection details, but no room links.

## The beasts

Every release with new features gets a beast, one with nothing but fixes puts a plaster on the last
one. The app shows the news once to everyone who comes back.

<!-- beasts -->

<table>
  <tr>
    <td align="center">
      <img src="public/beasts/1.0.0.svg" alt="" width="190"><br>
      <b>Alphabestie</b><br>
      <a href="https://github.com/woercel/unerhoert/releases/tag/v1.0.0">1.0.0</a>
    </td>
    <td align="center">
      <img src="public/beasts/1.1.0.svg" alt="" width="190"><br>
      <b>Brüllaffe</b><br>
      <a href="https://github.com/woercel/unerhoert/releases/tag/v1.1.0">1.1.0</a>
    </td>
    <td align="center">
      <img src="public/beasts/1.2.2.svg" alt="" width="190"><br>
      <b>Clubkater</b><br>
      <a href="https://github.com/woercel/unerhoert/releases/tag/v1.2.2">1.2.2</a>
    </td>
  </tr>
</table>

<!-- /beasts -->

## Development

You need Node.js 22.22.3+, 24.15+ or 26+. The app is built with Angular and Angular Material.

```bash
npm install
npm start
```

The app then runs at http://localhost:4200.

| Command                 | Purpose                                           |
| ----------------------- | ------------------------------------------------- |
| `npm start`             | Development server with live reload               |
| `npm test`              | Unit tests (Vitest) in watch mode                 |
| `npm run test:ci`       | Unit tests, run once                              |
| `npm run test:coverage` | The same, and what they cover in `coverage/`      |
| `npm run e2e`           | Tests in a real browser, see below                |
| `npm run e2e:ui`        | The same, to watch step by step                   |
| `npm run build`         | Production build in `dist/`                       |
| `npm run format`        | Format the source with Prettier                   |
| `npm run pictures`      | Take the pictures of the app in this README again |
| `npm run release`       | Make a release, see below                         |

To try a call on your own, open the invite link in a second tab and append `&tone=1` before joining.
That tab then sends a stereo test tone instead of the microphone.

<details>
<summary><b>🗂️ Structure</b></summary>

```
src/app/core/
  audio/          microphone, playback, levels, recording measurement, sounds
  net/            room, peers, signalling, audio routing
    stats/        what is measured about the connections
    webrtc/       adjustments to what the browser negotiates
  screen/         screen sharing: capture, size and bitrate, sending to those who watch
  channels/       channel state shared between peers
  chat/           text messages within a channel
  diagnostics/    connection log
  hotkey/         mute key
  i18n/           language selection
  release/        what each release brought, which build is running
src/app/ui/
  toolbar/        the bar at the top
  entrance/       the page before joining
  room/           the page in a room, which puts the parts below together
  channels/       channels, the people in them and moving them around
  chat/           writing and reading messages
  screen/         sharing a screen and watching one
  engine-room/    rates, ping and loss for the curious
  settings/       the settings panel, one part for each tab
  recording-setup/ measuring the microphone and setting it up
  news/           what a release brought
  shared/         used in several places: logo, level meter, messages and questions
src/i18n/         translations, part of the build
public/worklets/  voice threshold as an AudioWorklet
public/beasts/    the beast of each release
docs/readme/      pictures in this README
tools/            making a release, noting the commit in a build, taking the pictures for the README
e2e/              tests in a real browser
deploy/           privacy policy, only part of the build for unerhört.app
```

In the code a user is anyone in the room, including yourself. A peer is always someone else.

</details>

<details>
<summary><b>🎭 Tests in the browser</b></summary>

The unit tests check each part on its own. The tests in `e2e/` check that the parts work together:
several people, each with a Chrome of their own, meet in a room and really talk to each other. They
use [Playwright](https://playwright.dev/), which needs its own Chrome once:

```bash
npx playwright install chromium
npm run e2e
```

The server of `npm start` is used if it is running, otherwise the tests start one. They do not need
the internet: a small Nostr relay in the tests takes the place of the public ones, and the microphone
is one that beeps. When a test fails, `npx playwright show-trace` with the file it names shows every
step that led there.

</details>

<details>
<summary><b>🌍 Translations</b></summary>

Texts are in `src/i18n/en.json` and `src/i18n/de.json`. Templates use the `translate` pipe
from [ngx-translate](https://ngx-translate.org/), code uses `I18n.text()`. A test fails if the two
files differ in keys or placeholders.

</details>

<details>
<summary><b>🚀 Deployment</b></summary>

On every push to `main`, the unit tests, the tests in the browser and the build run side by side.
Only if all three succeed, the build is deployed to GitHub Pages. Pull requests are tested and built
but not deployed. See [`ci.yml`](.github/workflows/ci.yml). When a test in the browser fails, the run
has a `playwright-report` to download.

The privacy policy is two static pages in `deploy/`, one in German and one in English. They name who
runs unerhört.app, so only the `live` build configuration adds them and the links to them, and
`ci.yml` uses it only in this repository. If you host the app yourself, write your own. Update both
pages when the app starts to contact another service or to store something new. To see them locally,
run `npm start -- --configuration live`.

</details>

<details>
<summary><b>🐾 Releases</b></summary>

```bash
npm run release
```

The command works out the next version from the commits since the last tag: `fix:` makes it 1.1.1,
`feat:` 1.2.0 and `feat!:` or `BREAKING CHANGE:` 2.0.0. It opens a draft of the news in the editor, in
German and English, and waits until you close it. Then it raises the version, draws the beast, adds it
to this README, runs the tests and the build, commits and tags. It asks before it pushes. The tag makes
[`release.yml`](.github/workflows/release.yml) publish the release on GitHub.

- `npm run release -- minor` sets the step yourself: `patch`, `minor` or `major`.
- The draft is kept in `release-draft.json` until the release is made, so you can stop and go on later.
  What you commit in the meantime is added to it.
- The editor is `VISUAL` or `EDITOR`, then the one of Git, then VS Code.
- The beasts are in [`tools/release/beasts.mjs`](tools/release/beasts.mjs). When they run out, put
  together a new one from the parts there.

</details>

## License

[Anti-Capitalist Software License 1.4](LICENSE). Individuals working for themselves, non-profits,
schools and cooperatives may use, change and share the code. Companies that belong to someone other
than the people working there may not, nor may police or military. This makes the code public, but
not open source in the usual sense.
