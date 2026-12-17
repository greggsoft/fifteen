const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, expect } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..');

test('Yandex adapter initializes the SDK and reports Game Ready', async () => {
    let readyCalls = 0;
    const ysdk = {
        environment: { i18n: { lang: 'en' } },
        features: {
            LoadingAPI: {
                ready() {
                    readyCalls += 1;
                },
            },
        },
    };
    const context = {
        window: {},
        YaGames: {
            async init() {
                return ysdk;
            },
        },
    };

    vm.runInNewContext(
        readFileSync(path.join(ROOT, 'platforms', 'yandex.js'), 'utf8'),
        context,
    );

    const platformState = await context.window.fifteenPlatform.initialize();
    expect(platformState.language).toBe('en');
    context.window.fifteenPlatform.gameReady();
    expect(readyCalls).toBe(1);
});

test('Yandex build creates a root-level publication archive', () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-yandex.js')], { cwd: ROOT });

    const index = readFileSync(path.join(ROOT, 'dist', 'yandex', 'index.html'), 'utf8');
    const archiveFiles = execFileSync(
        'unzip',
        ['-Z1', path.join(ROOT, 'dist', 'fifteen-yandex.zip')],
        { encoding: 'utf8' },
    ).trim().split('\n');

    expect(index).toContain('<script src="/sdk.js"></script>');
    expect(index).toContain('<script src="platform.js"></script>');
    expect(index).not.toContain('cdn.jsdelivr.net');
    expect(archiveFiles).toContain('index.html');
    expect(archiveFiles).toContain('pixi.min.js');
    expect(archiveFiles).toContain('platform.js');
    expect(archiveFiles.every((file) => !file.includes('/'))).toBe(true);
});
