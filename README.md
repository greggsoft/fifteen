# Fifteen puzzle

A responsive Fifteen puzzle rendered with [PixiJS](https://pixijs.com/).

## Run locally

```sh
npm install
npm start
```

Then open <http://127.0.0.1:8080>.

Move tiles with a mouse, touch, or the arrow keys. Every generated board is solvable.

PixiJS is stored locally in `www`, so the GitHub Pages version does not depend on a CDN.

## Build for Yandex Games

```sh
npm run build:yandex
```

The command creates `dist/fifteen-yandex.zip`. This build adds the Yandex Games SDK,
uses the portal language on the first launch, and sends Game Ready after the opening
shuffle. The regular `www` directory remains the GitHub Pages version without the SDK.

When a GitHub Release is published, GitHub Actions builds the same archive from the
release tag and attaches `fifteen-yandex.zip` to that release automatically.

The Yandex Games icon is stored in `assets/yandex/icon.png`. To regenerate the
desktop and mobile gameplay screenshots after a visual change, run:

```sh
npm run screenshots:yandex
```

The command writes two 1920×1080 desktop screenshots and two 1080×1920 mobile
screenshots to `assets/yandex/screenshots`.

## Test

```sh
npx playwright install chromium
npm test
```

Try out my [Fifteen puzzle](http://greggsoft.github.io/fifteen/).

More about the original game on [Wikipedia](https://en.wikipedia.org/wiki/15_puzzle).
