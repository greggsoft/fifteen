const { spawn } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const outputDirectory = path.join(root, 'assets', 'yandex', 'screenshots');
const port = 4174;
const baseUrl = `http://127.0.0.1:${port}`;
const almostSolved = [
    1, 2, 3, 4,
    5, 6, 7, 8,
    9, 10, 11, 12,
    13, 14, 0, 15,
];
const midGame = [
    5, 1, 2, 4,
    9, 6, 3, 8,
    13, 10, 7, 12,
    14, 11, 15, 0,
];

async function waitForServer() {
    for (let attempt = 0; attempt < 50; attempt += 1) {
        try {
            const response = await fetch(baseUrl);
            if (response.ok) return;
        } catch {
            // The server may still be starting.
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('The screenshot server did not start.');
}

async function capture(browser, options) {
    const context = await browser.newContext({
        viewport: options.viewport,
        deviceScaleFactor: options.deviceScaleFactor || 1,
        isMobile: options.isMobile || false,
        hasTouch: options.isMobile || false,
    });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${baseUrl}/?test`);
    await page.waitForFunction(() => (
        window.__fifteenTest && !window.__fifteenTest.getState().shuffling
    ));

    if (options.cells) {
        await page.evaluate((cells) => window.__fifteenTest.setCells(cells), options.cells);
    }

    await page.screenshot({
        path: path.join(outputDirectory, options.filename),
        fullPage: false,
    });
    await context.close();
}

async function main() {
    mkdirSync(outputDirectory, { recursive: true });
    const server = spawn(
        process.execPath,
        [require.resolve('http-server/bin/http-server'), 'www', '-a', '127.0.0.1', '-p', String(port)],
        { cwd: root, stdio: 'ignore' },
    );

    try {
        await waitForServer();
        const browser = await chromium.launch();
        try {
            await capture(browser, {
                filename: 'desktop-01.png',
                viewport: { width: 1920, height: 1080 },
                cells: midGame,
            });
            await capture(browser, {
                filename: 'desktop-02.png',
                viewport: { width: 1920, height: 1080 },
                cells: almostSolved,
            });
            await capture(browser, {
                filename: 'mobile-01.png',
                viewport: { width: 360, height: 640 },
                deviceScaleFactor: 3,
                isMobile: true,
                cells: midGame,
            });
            await capture(browser, {
                filename: 'mobile-02.png',
                viewport: { width: 360, height: 640 },
                deviceScaleFactor: 3,
                isMobile: true,
                cells: almostSolved,
            });
        } finally {
            await browser.close();
        }
    } finally {
        server.kill('SIGTERM');
    }

    console.log(`Created screenshots in ${path.relative(root, outputDirectory)}`);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
