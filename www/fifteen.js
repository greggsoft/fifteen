/* global PIXI */

(function () {
    'use strict';

    const GRID_SIZE = 4;
    const CELL_COUNT = GRID_SIZE * GRID_SIZE;
    const EMPTY = 0;
    const MOVE_DURATION = 180;
    const SHUFFLE_DURATION = 48;
    const SHUFFLE_STEPS = 48;
    const COLORS = {
        background: 0x0b1020,
        board: 0x111a30,
        boardBorder: 0x334166,
        tile: 0xf2c14e,
        tileText: 0x18213a,
        primaryText: 0xf7f8ff,
        secondaryText: 0xaab4d2,
        accent: 0x6c8cff,
        success: 0x58d68d,
    };

    const state = {
        cells: [],
        moves: 0,
        won: false,
        animating: false,
        shuffling: false,
        tileSize: 0,
        gap: 0,
    };

    const app = new PIXI.Application();
    let board;
    let boardSurface;
    let title;
    let subtitle;
    let movesText;
    let statusText;
    let newGameButton;
    const tiles = new Map();

    function isSolved(cells) {
        return cells.every((value, index) => value === (index + 1) % CELL_COUNT);
    }

    function neighborsOf(index) {
        const row = Math.floor(index / GRID_SIZE);
        const column = index % GRID_SIZE;
        const neighbors = [];

        if (row > 0) neighbors.push(index - GRID_SIZE);
        if (row < GRID_SIZE - 1) neighbors.push(index + GRID_SIZE);
        if (column > 0) neighbors.push(index - 1);
        if (column < GRID_SIZE - 1) neighbors.push(index + 1);

        return neighbors;
    }

    function solvedCells() {
        return Array.from({ length: CELL_COUNT }, (_, index) => (index + 1) % CELL_COUNT);
    }

    function createShuffleMoves() {
        const cells = solvedCells();
        const moves = [];
        let emptyIndex = CELL_COUNT - 1;
        let previousEmptyIndex = -1;

        for (let step = 0; step < SHUFFLE_STEPS; step += 1) {
            const candidates = neighborsOf(emptyIndex).filter((index) => index !== previousEmptyIndex);
            const nextIndex = candidates[Math.floor(Math.random() * candidates.length)];
            moves.push(cells[nextIndex]);
            [cells[emptyIndex], cells[nextIndex]] = [cells[nextIndex], cells[emptyIndex]];
            previousEmptyIndex = emptyIndex;
            emptyIndex = nextIndex;
        }

        return isSolved(cells) ? createShuffleMoves() : moves;
    }

    function cellPosition(index) {
        return {
            x: state.gap + (index % GRID_SIZE) * (state.tileSize + state.gap),
            y: state.gap + Math.floor(index / GRID_SIZE) * (state.tileSize + state.gap),
        };
    }

    function drawTile(tile) {
        tile.background.clear()
            .roundRect(0, 0, state.tileSize, state.tileSize, state.tileSize * 0.16)
            .fill(COLORS.tile);

        tile.label.style.fontSize = Math.round(state.tileSize * 0.4);
        tile.label.position.set(state.tileSize / 2, state.tileSize / 2);
    }

    function createTile(value) {
        const tile = new PIXI.Container();
        const background = new PIXI.Graphics();
        const label = new PIXI.Text({
            text: String(value),
            style: {
                fill: COLORS.tileText,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontWeight: '700',
                align: 'center',
            },
        });

        label.anchor.set(0.5);
        tile.background = background;
        tile.label = label;
        tile.eventMode = 'static';
        tile.cursor = 'pointer';
        tile.addChild(background, label);
        tile.on('pointertap', () => moveTile(value));
        board.addChild(tile);
        tiles.set(value, tile);
        return tile;
    }

    function redrawBoard() {
        const size = state.tileSize * GRID_SIZE + state.gap * (GRID_SIZE + 1);
        boardSurface.clear()
            .roundRect(0, 0, size, size, Math.max(18, size * 0.045))
            .fill(COLORS.board)
            .stroke({ color: COLORS.boardBorder, width: Math.max(1, size * 0.004) });

        state.cells.forEach((value, index) => {
            if (value === EMPTY) return;
            const tile = tiles.get(value) || createTile(value);
            const position = cellPosition(index);
            drawTile(tile);
            tile.position.set(position.x, position.y);
            tile.alpha = 1;
            tile.scale.set(1);
        });
    }

    function updateLabels() {
        movesText.text = `Ходы: ${state.moves}`;
        statusText.text = state.shuffling
            ? 'Перемешиваем поле…'
            : state.won
                ? 'Собрано! Отличная партия.'
                : 'Нажимайте на фишки рядом с пустой клеткой';
        statusText.style.fill = state.won ? COLORS.success : COLORS.secondaryText;
    }

    function animateTile(tile, destination, onComplete, duration = MOVE_DURATION) {
        const startX = tile.x;
        const startY = tile.y;
        let elapsed = 0;

        const tick = (ticker) => {
            elapsed += ticker.deltaMS;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 4);
            tile.position.set(
                startX + (destination.x - startX) * eased,
                startY + (destination.y - startY) * eased,
            );

            if (progress === 1) {
                app.ticker.remove(tick);
                onComplete();
            }
        };

        app.ticker.add(tick);
    }

    function celebrate() {
        tiles.forEach((tile, value) => {
            setTimeout(() => {
                let elapsed = 0;
                const tick = (ticker) => {
                    elapsed += ticker.deltaMS;
                    const wave = Math.sin(Math.min(elapsed / 260, 1) * Math.PI);
                    tile.scale.set(1 + wave * 0.08);
                    if (elapsed >= 260) {
                        tile.scale.set(1);
                        app.ticker.remove(tick);
                    }
                };
                app.ticker.add(tick);
            }, value * 28);
        });
    }

    function moveTile(value) {
        if (state.animating || state.won) return;

        const tileIndex = state.cells.indexOf(value);
        const emptyIndex = state.cells.indexOf(EMPTY);
        if (!neighborsOf(emptyIndex).includes(tileIndex)) return;

        state.animating = true;
        [state.cells[tileIndex], state.cells[emptyIndex]] = [state.cells[emptyIndex], state.cells[tileIndex]];
        state.moves += 1;

        animateTile(tiles.get(value), cellPosition(emptyIndex), () => {
            state.animating = false;
            state.won = isSolved(state.cells);
            updateLabels();
            if (state.won) celebrate();
        });
        updateLabels();
    }

    function newGame() {
        if (state.animating) return;

        startShuffle();
    }

    function startShuffle() {
        const moves = createShuffleMoves();
        let moveIndex = 0;

        state.cells = solvedCells();
        state.moves = 0;
        state.won = false;
        state.animating = true;
        state.shuffling = true;
        redrawBoard();
        updateLabels();

        const playNextMove = () => {
            if (moveIndex === moves.length) {
                state.animating = false;
                state.shuffling = false;
                updateLabels();
                return;
            }

            const value = moves[moveIndex];
            const tileIndex = state.cells.indexOf(value);
            const emptyIndex = state.cells.indexOf(EMPTY);
            [state.cells[tileIndex], state.cells[emptyIndex]] = [state.cells[emptyIndex], state.cells[tileIndex]];
            moveIndex += 1;

            animateTile(tiles.get(value), cellPosition(emptyIndex), playNextMove, SHUFFLE_DURATION);
        };

        playNextMove();
    }

    function createButton() {
        const button = new PIXI.Container();
        const background = new PIXI.Graphics();
        const label = new PIXI.Text({
            text: 'Новая игра',
            style: {
                fill: COLORS.primaryText,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 17,
                fontWeight: '600',
            },
        });

        label.anchor.set(0.5);
        button.background = background;
        button.label = label;
        button.eventMode = 'static';
        button.cursor = 'pointer';
        button.addChild(background, label);
        button.on('pointertap', newGame);
        button.on('pointerover', () => drawButton(button, true));
        button.on('pointerout', () => drawButton(button, false));
        return button;
    }

    function drawButton(button, hovered) {
        const width = 146;
        const height = 44;
        button.background.clear()
            .roundRect(0, 0, width, height, 13)
            .fill(hovered ? 0x7c99ff : COLORS.accent);
        button.label.position.set(width / 2, height / 2);
    }

    function layout() {
        const screenWidth = app.screen.width;
        const screenHeight = app.screen.height;
        const compact = screenHeight < 650;
        const horizontalPadding = Math.max(18, Math.min(32, screenWidth * 0.05));
        const headerHeight = compact ? 110 : 150;
        const footerHeight = compact ? 92 : 122;
        const available = Math.min(
            screenWidth - horizontalPadding * 2,
            screenHeight - headerHeight - footerHeight,
            620,
        );
        const boardSize = Math.max(250, available);

        state.gap = Math.max(7, Math.round(boardSize * 0.018));
        state.tileSize = (boardSize - state.gap * (GRID_SIZE + 1)) / GRID_SIZE;

        title.style.fontSize = compact ? 29 : Math.min(46, Math.max(34, screenWidth * 0.06));
        title.position.set(screenWidth / 2, compact ? 28 : 38);
        subtitle.visible = !compact;
        subtitle.position.set(screenWidth / 2, 91);
        statusText.visible = screenHeight >= 430;

        const boardY = compact ? 82 : 130;
        board.position.set((screenWidth - boardSize) / 2, boardY);
        movesText.position.set((screenWidth - boardSize) / 2, boardY + boardSize + (compact ? 18 : 24));
        newGameButton.position.set((screenWidth + boardSize) / 2 - 146, boardY + boardSize + (compact ? 8 : 14));
        statusText.position.set(screenWidth / 2, boardY + boardSize + (compact ? 70 : 84));

        drawButton(newGameButton, false);
        redrawBoard();
    }

    function handleKeyboard(event) {
        if (state.animating || state.won) return;

        const emptyIndex = state.cells.indexOf(EMPTY);
        const row = Math.floor(emptyIndex / GRID_SIZE);
        const column = emptyIndex % GRID_SIZE;
        const targets = {
            ArrowLeft: column < GRID_SIZE - 1 ? emptyIndex + 1 : -1,
            ArrowRight: column > 0 ? emptyIndex - 1 : -1,
            ArrowUp: row < GRID_SIZE - 1 ? emptyIndex + GRID_SIZE : -1,
            ArrowDown: row > 0 ? emptyIndex - GRID_SIZE : -1,
        };

        if (!(event.key in targets) || targets[event.key] < 0) return;
        event.preventDefault();
        moveTile(state.cells[targets[event.key]]);
    }

    function exposeTestApi() {
        if (!new URLSearchParams(window.location.search).has('test')) return;

        window.__fifteenTest = {
            getState() {
                return {
                    cells: [...state.cells],
                    moves: state.moves,
                    won: state.won,
                    animating: state.animating,
                    shuffling: state.shuffling,
                };
            },
            setCells(cells) {
                const isValid = Array.isArray(cells)
                    && cells.length === CELL_COUNT
                    && new Set(cells).size === CELL_COUNT
                    && cells.every((value) => Number.isInteger(value) && value >= 0 && value < CELL_COUNT);

                if (!isValid) throw new Error('The test board must contain every value from 0 to 15 exactly once.');

                state.cells = [...cells];
                state.moves = 0;
                state.won = isSolved(state.cells);
                state.animating = false;
                state.shuffling = false;
                redrawBoard();
                updateLabels();
            },
            getTileCenter(value) {
                const tile = tiles.get(value);
                if (!tile) throw new Error(`Tile ${value} does not exist.`);

                return {
                    x: board.x + tile.x + state.tileSize / 2,
                    y: board.y + tile.y + state.tileSize / 2,
                };
            },
        };
    }

    async function start() {
        await app.init({
            resizeTo: window,
            background: COLORS.background,
            antialias: true,
            autoDensity: true,
            resolution: Math.min(window.devicePixelRatio || 1, 2),
        });

        app.canvas.setAttribute('aria-label', 'Игра «Пятнашки». Управляйте фишками мышью, касанием или стрелками.');
        app.canvas.setAttribute('role', 'application');
        document.getElementById('game').appendChild(app.canvas);

        title = new PIXI.Text({
            text: 'Пятнашки',
            style: { fill: COLORS.primaryText, fontFamily: 'Inter, system-ui, sans-serif', fontWeight: '800' },
        });
        subtitle = new PIXI.Text({
            text: 'Соберите числа по порядку от 1 до 15',
            style: { fill: COLORS.secondaryText, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 18 },
        });
        movesText = new PIXI.Text({
            style: { fill: COLORS.primaryText, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 18, fontWeight: '600' },
        });
        statusText = new PIXI.Text({
            style: { fill: COLORS.secondaryText, fontFamily: 'Inter, system-ui, sans-serif', fontSize: 15 },
        });

        title.anchor.set(0.5, 0);
        subtitle.anchor.set(0.5, 0);
        statusText.anchor.set(0.5, 0);
        board = new PIXI.Container();
        boardSurface = new PIXI.Graphics();
        board.addChild(boardSurface);
        newGameButton = createButton();
        app.stage.addChild(title, subtitle, board, movesText, newGameButton, statusText);

        state.cells = solvedCells();
        layout();
        updateLabels();
        exposeTestApi();
        startShuffle();

        window.addEventListener('resize', layout);
        window.addEventListener('keydown', handleKeyboard);
    }

    start().catch((error) => {
        console.error(error);
        document.getElementById('game').textContent = 'Не удалось запустить игру. Обновите страницу.';
    });
})();
