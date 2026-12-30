# AgentX Browser Companion (Chrome Extension MV3)

A lightweight, privacy-first Chrome Side Panel extension that brings AgentX voice and accessible YouTube controls directly to `https://www.youtube.com/*`.

---

## Installation (Unpacked Extension)

1. Open Google Chrome and navigate to:
   `chrome://extensions/`
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked**.
4. Select the `agentx-extension` folder inside your `AgentX` project directory.
5. Pin **AgentX Browser Companion** from the Chrome Extensions toolbar puzzle menu (optional), then click the AgentX icon to open the **Side Panel**.

---

## Supported YouTube Commands

- **Search:** `"Search Python tutorials"`, `"Search YouTube for cricket news"`
- **Select Results (skips ads):** `"Select the first video"`, `"Select the second video"`
- **Playback:** `"Pause"`, `"Resume"`
- **Volume:** `"Increase volume"`, `"Decrease volume"`, `"Mute"`, `"Unmute"`
- **Seek:** `"Forward 10 seconds"`, `"Backward 10 seconds"`
- **Navigation & View:** `"Go back"`, `"Request fullscreen"`
- **Voice Control:** `"Stop listening"`

Wake phrases supported when Hands-Free is enabled:
- `Hey Mama`
- `Hey Mava`
- `Hey Bro`
- `Hey AgentX`

---

## Privacy & Permissions

- **Minimum Permissions:** Only requests `sidePanel`, `tabs`, and host access for `https://www.youtube.com/*`.
- **No Data Collection:** Does not read passwords, cookies, browsing history, or private messages.
- **No Audio Storage:** Uses the browser Web Speech API only while explicitly active; no microphone audio is recorded or stored.
- **Strict Command Allowlist:** All messages between the side panel and YouTube content script are validated against a fixed allowlist; no arbitrary JavaScript is ever executed.

---

## Untested Browser-Dependent Features

- Live Chrome Side Panel rendering, `chrome.runtime` message passing on a live `https://www.youtube.com/*` tab, Web Speech API microphone capture inside an extension side panel, and YouTube DOM selector stability across future YouTube updates require manual testing in Chrome after loading the unpacked extension.
