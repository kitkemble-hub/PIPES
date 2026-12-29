# Pipe Works

Single-player pipe puzzle. Rotate the mains, connect the red source to the yellow drain, and keep going level after level.

Play in the browser: [https://kitkemble-hub.github.io/PIPES/](https://kitkemble-hub.github.io/PIPES/)

## How to play

- Tap or click a pipe to rotate it clockwise.
- Liquid flows from the red source through openings that line up.
- Reach the yellow drain before time runs out.
- Locked pipes (yellow rivet) stay put.
- Pause, restart a run, or return later. Best score and highest level are saved on this device only.

## Hosting

Static files at the repo root. GitHub Pages serves `index.html` from branch `Kit`. All asset paths are relative.

The game can be installed to a phone home screen as a standalone app. A service worker caches the shell for offline play and uses a network-first strategy so updates appear as soon as the phone is online.

No build step, no accounts, and no audio.
