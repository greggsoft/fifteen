const { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const outputRoot = path.join(root, 'dist');
const outputDirectory = path.join(outputRoot, 'yandex');
const archive = path.join(outputRoot, 'fifteen-yandex.zip');

rmSync(outputDirectory, { recursive: true, force: true });
rmSync(archive, { force: true });
mkdirSync(outputDirectory, { recursive: true });
cpSync(path.join(root, 'www'), outputDirectory, { recursive: true });
cpSync(path.join(root, 'platforms', 'yandex.js'), path.join(outputDirectory, 'platform.js'));

const indexPath = path.join(outputDirectory, 'index.html');
const index = readFileSync(indexPath, 'utf8');
const pixiScript = '    <script src="pixi.min.js"></script>';
const yandexScripts = [
    '    <!-- Yandex Games SDK -->',
    '    <script src="/sdk.js"></script>',
    '    <script src="platform.js"></script>',
    pixiScript,
].join('\n');

if (!index.includes(pixiScript)) {
    throw new Error('Could not find the PixiJS script tag in www/index.html.');
}

writeFileSync(indexPath, index.replace(pixiScript, yandexScripts));

const result = spawnSync('zip', ['-q', '-r', archive, '.'], {
    cwd: outputDirectory,
    encoding: 'utf8',
});

if (result.status !== 0) {
    throw new Error(result.stderr || 'Could not create the Yandex Games ZIP archive.');
}

console.log(`Created ${path.relative(root, archive)}`);
