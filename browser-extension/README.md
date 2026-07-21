# Recorder Smart Capture extension

This optional Manifest V3 extension supplies click and focus coordinates for Recorder automatic zoom choreography.

Privacy boundaries:

- It records only normalized coordinates, timestamps, interaction type, and a coarse target category.
- It never records keys, typed values, selected text, element text, URLs, form contents, or page HTML.
- Capture scripts are authorized only by `openvid.dev`, `localhost`, or `127.0.0.1` while a Recorder recording is active.
- A page is armed only when you explicitly click the Recorder Smart Capture extension button in the tab you chose to record. Switching tabs never transfers capture to another page.
- Events remain local, are bounded to 100,000 per recording, and are delivered directly to the Recorder editor.

Development install:

1. Open `chrome://extensions` in Chrome, Edge, Brave, or another Chromium browser.
2. Enable Developer mode.
3. Choose **Load unpacked** and select this `browser-extension` directory.
4. Reload Recorder before starting a recording.
5. After choosing a browser tab in the screen-share picker, open that tab and click the Recorder Smart Capture extension button once to arm interaction capture for that tab.
