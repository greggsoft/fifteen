const { test, expect } = require('@playwright/test');

const ALMOST_SOLVED = [
    1, 2, 3, 4,
    5, 6, 7, 8,
    9, 10, 11, 12,
    13, 14, 0, 15,
];

const TWO_MOVES_FROM_SOLVED = [
    1, 2, 3, 4,
    5, 6, 7, 8,
    9, 10, 11, 12,
    13, 0, 14, 15,
];

async function openGame(page, waitForShuffle = true) {
    await page.goto('/?test');
    await page.waitForFunction(() => Boolean(window.__fifteenTest));
    if (waitForShuffle) {
        await page.waitForFunction(() => !window.__fifteenTest.getState().shuffling);
    }
}

async function setBoard(page, cells) {
    await page.evaluate((nextCells) => window.__fifteenTest.setCells(nextCells), cells);
}

async function getState(page) {
    return page.evaluate(() => window.__fifteenTest.getState());
}

async function waitForMove(page) {
    await page.waitForFunction(() => !window.__fifteenTest.getState().animating);
}

async function clickControl(page, name) {
    const center = await page.evaluate((controlName) => (
        window.__fifteenTest.getControlCenter(controlName)
    ), name);
    await page.mouse.click(center.x, center.y);
}

function isSolvable(cells) {
    const numberedTiles = cells.filter(Boolean);
    let inversions = 0;

    for (let left = 0; left < numberedTiles.length; left += 1) {
        for (let right = left + 1; right < numberedTiles.length; right += 1) {
            if (numberedTiles[left] > numberedTiles[right]) inversions += 1;
        }
    }

    const blankRowFromBottom = 4 - Math.floor(cells.indexOf(0) / 4);
    return (inversions + blankRowFromBottom) % 2 === 1;
}

function hasNoCorrectTiles(cells) {
    return cells.every((value, index) => value === 0 || value !== index + 1);
}

test.describe('Fifteen puzzle', () => {
    test.beforeEach(async ({ page }) => {
        await openGame(page);
    });

    test('renders the game on a canvas', async ({ page }) => {
        const canvas = page.locator('canvas');
        const state = await getState(page);

        await expect(canvas).toBeVisible();
        await expect(canvas).toHaveAttribute('role', 'application');
        expect(state.cells).toHaveLength(16);
        expect([...state.cells].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, index) => index));
    });

    test('generates a solvable board', async ({ page }) => {
        const state = await getState(page);

        expect(isSolvable(state.cells)).toBe(true);
        expect(hasNoCorrectTiles(state.cells)).toBe(true);
        expect(state.won).toBe(false);
    });

    test('animates the opening shuffle', async ({ page }) => {
        await page.addInitScript(() => {
            Math.random = () => 0.5;
        });
        await page.evaluate(() => localStorage.clear());
        await page.goto('/?test');
        await page.waitForFunction(() => Boolean(window.__fifteenTest));

        const openingState = await getState(page);
        expect(openingState.shuffling).toBe(true);
        expect(openingState.animating).toBe(true);

        await page.waitForFunction(() => !window.__fifteenTest.getState().shuffling);
        const shuffledState = await getState(page);
        expect(shuffledState.moves).toBe(0);
        expect(shuffledState.won).toBe(false);
        expect(isSolvable(shuffledState.cells)).toBe(true);
        expect(hasNoCorrectTiles(shuffledState.cells)).toBe(true);
    });

    test('moves an adjacent tile with the keyboard', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        await page.keyboard.press('ArrowLeft');
        await waitForMove(page);

        const state = await getState(page);
        expect(state.cells).toEqual([
            1, 2, 3, 4,
            5, 6, 7, 8,
            9, 10, 11, 12,
            13, 14, 15, 0,
        ]);
        expect(state.moves).toBe(1);
    });

    test('moves an adjacent tile with pointer input', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        const center = await page.evaluate(() => window.__fifteenTest.getTileCenter(15));

        await page.mouse.click(center.x, center.y);
        await waitForMove(page);

        const state = await getState(page);
        expect(state.cells.at(-1)).toBe(0);
        expect(state.moves).toBe(1);
    });

    test('moves an adjacent tile with a swipe', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        const center = await page.evaluate(() => window.__fifteenTest.getTileCenter(15));

        await page.mouse.move(center.x, center.y);
        await page.mouse.down();
        await page.mouse.move(center.x - 60, center.y, { steps: 4 });
        await page.mouse.up();
        await waitForMove(page);

        const state = await getState(page);
        expect(state.cells.at(-1)).toBe(0);
        expect(state.moves).toBe(1);
    });

    test('undoes the latest move with the undo button', async ({ page }) => {
        await setBoard(page, TWO_MOVES_FROM_SOLVED);
        await page.keyboard.press('ArrowLeft');
        await waitForMove(page);

        await clickControl(page, 'undo');
        await waitForMove(page);

        const state = await getState(page);
        expect(state.cells).toEqual(TWO_MOVES_FROM_SOLVED);
        expect(state.moves).toBe(0);
        expect(state.history).toEqual([]);
    });

    test('restores the current game from local storage', async ({ page }) => {
        await setBoard(page, TWO_MOVES_FROM_SOLVED);
        await page.keyboard.press('ArrowLeft');
        await waitForMove(page);
        const savedState = await getState(page);

        await page.reload();
        await page.waitForFunction(() => Boolean(window.__fifteenTest));

        const restoredState = await getState(page);
        expect(restoredState.cells).toEqual(savedState.cells);
        expect(restoredState.moves).toBe(1);
        expect(restoredState.history).toEqual([14]);
        expect(restoredState.shuffling).toBe(false);
    });

    test('persists the selected English language', async ({ page }) => {
        await page.evaluate(() => window.__fifteenTest.toggleLanguage());
        expect((await getState(page)).language).toBe('en');

        await page.reload();
        await page.waitForFunction(() => Boolean(window.__fifteenTest));

        expect((await getState(page)).language).toBe('en');
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page).toHaveTitle('Fifteen Puzzle');
    });

    test('toggles and persists correct-tile highlighting', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        const highlightedBefore = await page.evaluate(() => window.__fifteenTest.getHighlightedTiles());
        expect(highlightedBefore).toEqual(Array.from({ length: 14 }, (_, index) => index + 1));

        await clickControl(page, 'highlight');
        expect((await getState(page)).highlightCorrect).toBe(false);
        expect(await page.evaluate(() => window.__fifteenTest.getHighlightedTiles())).toEqual([]);

        await page.reload();
        await page.waitForFunction(() => Boolean(window.__fifteenTest));

        expect((await getState(page)).highlightCorrect).toBe(false);
    });

    test('ignores a non-adjacent tile', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        const center = await page.evaluate(() => window.__fifteenTest.getTileCenter(1));

        await page.mouse.click(center.x, center.y);

        const state = await getState(page);
        expect(state.cells).toEqual(ALMOST_SOLVED);
        expect(state.moves).toBe(0);
    });

    test('detects a completed puzzle', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        await page.keyboard.press('ArrowLeft');
        await waitForMove(page);

        const state = await getState(page);
        expect(state.won).toBe(true);
        expect(state.moves).toBe(1);
        expect(state.highScore).toBe(1);
    });

    test('starts a new game after a saved win and preserves the high score', async ({ page }) => {
        await setBoard(page, ALMOST_SOLVED);
        await page.keyboard.press('ArrowLeft');
        await waitForMove(page);

        await page.reload();
        await page.waitForFunction(() => Boolean(window.__fifteenTest));
        await page.waitForFunction(() => !window.__fifteenTest.getState().shuffling);

        const state = await getState(page);
        expect(state.highScore).toBe(1);
        expect(state.won).toBe(false);
        expect(state.moves).toBe(0);
        expect(state.history).toEqual([]);
        expect(hasNoCorrectTiles(state.cells)).toBe(true);
        expect(isSolvable(state.cells)).toBe(true);
    });
});

test('uses the host platform language and reports Game Ready', async ({ page }) => {
    await page.addInitScript(() => {
        window.__platformReadyCalls = 0;
        window.fifteenPlatform = {
            async initialize() {
                return { language: 'en' };
            },
            gameReady() {
                window.__platformReadyCalls += 1;
            },
        };
        localStorage.clear();
    });

    await openGame(page);

    expect((await getState(page)).language).toBe('en');
    expect(await page.evaluate(() => window.__platformReadyCalls)).toBe(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('keeps the controls inside a narrow mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await openGame(page);

    const centers = await page.evaluate(() => [
        window.__fifteenTest.getControlCenter('undo'),
        window.__fifteenTest.getControlCenter('highlight'),
        window.__fifteenTest.getControlCenter('newGame'),
    ]);

    expect(centers.every(({ x }) => x > 0 && x < 360)).toBe(true);
});
