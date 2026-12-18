/* global PIXI */

(function () {
    'use strict';

    const GRID_SIZE = 4;
    const CELL_COUNT = GRID_SIZE * GRID_SIZE;
    const EMPTY = 0;
    const MOVE_DURATION = 180;
    const SWIPE_THRESHOLD = 24;
    const SHUFFLE_DURATION = 48;
    const SHUFFLE_STEPS = 48;
    const SHUFFLE_ATTEMPTS = 32;
    const FALLBACK_SHUFFLE_MOVES = [
        12, 11, 15, 14, 13, 9, 5, 6, 10, 13, 9, 5, 6, 1, 2, 10, 7, 8,
        11, 15, 14, 12, 15, 14, 13, 9, 5, 6, 1, 2, 10, 7, 2, 10, 7, 3,
        8, 11, 4, 8, 3, 2, 10, 1, 6, 5, 12, 13, 14, 15, 13, 14, 9, 10,
        1, 6, 10, 12, 5, 10, 6, 7, 2, 1, 12, 9, 14, 5, 9, 12, 11, 3,
    ];
    const STORAGE_KEY = 'fifteen-game-v1';
    const TRANSLATIONS = {
        ru: {
            title: 'Пятнашки',
            subtitle: 'Соберите числа по порядку от 1 до 15',
            moves: 'Ходы',
            highScore: 'Рекорд',
            newGame: 'Новая игра',
            undo: 'Назад',
            highlight: 'Подсв.',
            shuffling: 'Перемешиваем поле…',
            won: 'Собрано! Отличная партия.',
            instruction: 'Смахивайте по полю или нажимайте на фишки',
            instructionDesktop: 'Используйте стрелки или нажимайте на фишки рядом с пустой клеткой',
            aria: 'Игра «Пятнашки». Управляйте фишками мышью, касанием или стрелками.',
            startError: 'Не удалось запустить игру. Обновите страницу.',
        },
        en: {
            title: 'Fifteen',
            subtitle: 'Arrange the numbers from 1 to 15 in order',
            moves: 'Moves',
            highScore: 'Best',
            newGame: 'New game',
            undo: 'Undo',
            highlight: 'Hints',
            shuffling: 'Shuffling the board…',
            won: 'Solved! Great game.',
            instruction: 'Swipe the board or select a tile next to the empty space',
            instructionDesktop: 'Use the arrow keys or select a tile next to the empty space',
            aria: 'Fifteen puzzle. Move tiles with a mouse, touch, or the arrow keys.',
            startError: 'The game could not start. Please refresh the page.',
        },
    };
    const COLORS = {
        background: 0x0b1020,
        board: 0x111a30,
        boardBorder: 0x334166,
        tile: 0xf2c14e,
        tileCorrect: 0x58d68d,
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
        history: [],
        highScore: null,
        language: 'ru',
        highlightCorrect: true,
        desktop: true,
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
    let undoButton;
    let languageButton;
    let highlightButton;
    let swipeStart = null;
    let languageWasRestored = false;
    const tiles = new Map();
    const platform = window.fifteenPlatform || {
        async initialize() {
            return {};
        },
        gameReady() {},
    };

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

    function hasNoCorrectTiles(cells) {
        return cells.every((value, index) => value === EMPTY || value !== index + 1);
    }

    function isValidCells(cells) {
        return Array.isArray(cells)
            && cells.length === CELL_COUNT
            && new Set(cells).size === CELL_COUNT
            && cells.every((value) => Number.isInteger(value) && value >= 0 && value < CELL_COUNT);
    }

    function translate(key) {
        return TRANSLATIONS[state.language][key];
    }

    function saveState() {
        if (state.animating || state.shuffling) return;

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                cells: state.cells,
                moves: state.moves,
                won: state.won,
                history: state.history,
                highScore: state.highScore,
                language: state.language,
                highlightCorrect: state.highlightCorrect,
            }));
        } catch (error) {
            console.warn('The game state could not be saved.', error);
        }
    }

    function restoreState() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (!saved || !isValidCells(saved.cells)) return false;

            state.highScore = Number.isInteger(saved.highScore) && saved.highScore > 0 ? saved.highScore : null;
            state.language = saved.language === 'en' ? 'en' : 'ru';
            languageWasRestored = true;
            state.highlightCorrect = saved.highlightCorrect !== false;
            if (isSolved(saved.cells)) return false;

            const history = Array.isArray(saved.history)
                && saved.history.every((value) => Number.isInteger(value) && value > 0 && value < CELL_COUNT)
                ? saved.history
                : [];

            state.cells = [...saved.cells];
            state.history = [...history];
            state.moves = Number.isInteger(saved.moves) && saved.moves >= 0 ? saved.moves : history.length;
            state.won = false;
            return true;
        } catch (error) {
            console.warn('The saved game state could not be restored.', error);
            return false;
        }
    }

    function createShuffleMoves() {
        for (let attempt = 0; attempt < SHUFFLE_ATTEMPTS; attempt += 1) {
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

            if (hasNoCorrectTiles(cells)) return moves;
        }

        // This fixed legal path is a bounded fallback ending in a solvable derangement.
        return [...FALLBACK_SHUFFLE_MOVES];
    }

    function cellPosition(index) {
        return {
            x: state.gap + (index % GRID_SIZE) * (state.tileSize + state.gap),
            y: state.gap + Math.floor(index / GRID_SIZE) * (state.tileSize + state.gap),
        };
    }

    function drawTile(tile) {
        const correctPosition = state.cells.indexOf(tile.value) === tile.value - 1;
        tile.background.clear()
            .roundRect(0, 0, state.tileSize, state.tileSize, state.tileSize * 0.16)
            .fill(state.highlightCorrect && correctPosition ? COLORS.tileCorrect : COLORS.tile);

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
        tile.value = value;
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
        document.documentElement.lang = state.language;
        document.title = state.language === 'ru' ? 'Пятнашки | Game of Fifteen' : 'Fifteen Puzzle';
        app.canvas.setAttribute('aria-label', translate('aria'));
        title.text = translate('title');
        subtitle.text = translate('subtitle');
        movesText.text = `${translate('moves')}: ${state.moves}  ·  ${translate('highScore')}: ${state.highScore ?? '—'}`;
        newGameButton.label.text = translate('newGame');
        undoButton.label.text = translate('undo');
        languageButton.label.text = state.language === 'ru' ? 'EN' : 'RU';
        highlightButton.label.text = translate('highlight');
        statusText.text = state.shuffling
            ? translate('shuffling')
            : state.won
                ? translate('won')
                : translate(state.desktop ? 'instructionDesktop' : 'instruction');
        statusText.style.fill = state.won ? COLORS.success : COLORS.secondaryText;
        updateButtonStates();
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
        state.history.push(value);

        drawTile(tiles.get(value));
        animateTile(tiles.get(value), cellPosition(emptyIndex), () => {
            state.animating = false;
            state.won = isSolved(state.cells);
            if (state.won && (state.highScore === null || state.moves < state.highScore)) {
                state.highScore = state.moves;
            }
            updateLabels();
            saveState();
            if (state.won) celebrate();
        });
        updateLabels();
    }

    function undoMove() {
        if (state.animating || state.history.length === 0) return;

        const value = state.history.pop();
        const tileIndex = state.cells.indexOf(value);
        const emptyIndex = state.cells.indexOf(EMPTY);
        if (!neighborsOf(emptyIndex).includes(tileIndex)) {
            state.history.push(value);
            return;
        }

        state.animating = true;
        state.won = false;
        state.moves = Math.max(0, state.moves - 1);
        [state.cells[tileIndex], state.cells[emptyIndex]] = [state.cells[emptyIndex], state.cells[tileIndex]];

        drawTile(tiles.get(value));
        animateTile(tiles.get(value), cellPosition(emptyIndex), () => {
            state.animating = false;
            updateLabels();
            saveState();
        });
        updateLabels();
    }

    function toggleLanguage() {
        state.language = state.language === 'ru' ? 'en' : 'ru';
        updateLabels();
        saveState();
    }

    function toggleHighlight() {
        state.highlightCorrect = !state.highlightCorrect;
        redrawBoard();
        updateLabels();
        saveState();
    }

    function newGame() {
        if (state.animating) return;

        startShuffle();
    }

    function startShuffle(onComplete) {
        const moves = createShuffleMoves();
        let moveIndex = 0;

        state.cells = solvedCells();
        state.moves = 0;
        state.won = false;
        state.history = [];
        state.animating = true;
        state.shuffling = true;
        redrawBoard();
        updateLabels();

        const playNextMove = () => {
            if (moveIndex === moves.length) {
                state.animating = false;
                state.shuffling = false;
                updateLabels();
                saveState();
                onComplete?.();
                return;
            }

            const value = moves[moveIndex];
            const tileIndex = state.cells.indexOf(value);
            const emptyIndex = state.cells.indexOf(EMPTY);
            [state.cells[tileIndex], state.cells[emptyIndex]] = [state.cells[emptyIndex], state.cells[tileIndex]];
            moveIndex += 1;

            drawTile(tiles.get(value));
            animateTile(tiles.get(value), cellPosition(emptyIndex), playNextMove, SHUFFLE_DURATION);
        };

        playNextMove();
    }

    function createButton(width, height, onTap, fontSize = 17) {
        const button = new PIXI.Container();
        const background = new PIXI.Graphics();
        const label = new PIXI.Text({
            text: '',
            style: {
                fill: COLORS.primaryText,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize,
                fontWeight: '600',
            },
        });

        label.anchor.set(0.5);
        button.background = background;
        button.label = label;
        button.buttonWidth = width;
        button.buttonHeight = height;
        button.disabled = false;
        button.hovered = false;
        button.eventMode = 'static';
        button.cursor = 'pointer';
        button.addChild(background, label);
        button.on('pointertap', () => {
            if (!button.disabled) onTap();
        });
        button.on('pointerover', () => {
            button.hovered = true;
            drawButton(button);
        });
        button.on('pointerout', () => {
            button.hovered = false;
            drawButton(button);
        });
        return button;
    }

    function createToggle(onTap) {
        const toggle = new PIXI.Container();
        const track = new PIXI.Graphics();
        const knob = new PIXI.Graphics();
        const label = new PIXI.Text({
            text: '',
            style: {
                fill: COLORS.primaryText,
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 13,
                fontWeight: '600',
            },
        });

        label.anchor.set(0, 0.5);
        label.position.set(0, 19);
        toggle.track = track;
        toggle.knob = knob;
        toggle.label = label;
        toggle.buttonWidth = 104;
        toggle.buttonHeight = 38;
        toggle.hovered = false;
        toggle.eventMode = 'static';
        toggle.cursor = 'pointer';
        toggle.hitArea = new PIXI.Rectangle(0, 0, toggle.buttonWidth, toggle.buttonHeight);
        toggle.addChild(label, track, knob);
        toggle.on('pointertap', onTap);
        toggle.on('pointerover', () => {
            toggle.hovered = true;
            drawHighlightToggle();
        });
        toggle.on('pointerout', () => {
            toggle.hovered = false;
            drawHighlightToggle();
        });
        return toggle;
    }

    function drawHighlightToggle() {
        if (!highlightButton) return;

        const trackX = 52;
        const trackY = 7;
        const trackWidth = 50;
        const trackHeight = 24;
        const knobX = state.highlightCorrect ? trackX + trackWidth - 12 : trackX + 12;

        highlightButton.track.clear()
            .roundRect(trackX, trackY, trackWidth, trackHeight, trackHeight / 2)
            .fill(state.highlightCorrect ? COLORS.success : 0x3b4664);
        highlightButton.knob.clear()
            .circle(knobX, trackY + trackHeight / 2, 9)
            .fill(COLORS.primaryText);
        highlightButton.alpha = highlightButton.hovered ? 0.82 : 1;
    }

    function drawButton(button) {
        const { buttonWidth: width, buttonHeight: height } = button;
        const color = button.disabled ? 0x2b3655 : button.hovered ? 0x7c99ff : COLORS.accent;
        button.background.clear()
            .roundRect(0, 0, width, height, 13)
            .fill(color);
        button.label.position.set(width / 2, height / 2);
        button.label.alpha = button.disabled ? 0.55 : 1;
        button.cursor = button.disabled ? 'default' : 'pointer';
    }

    function updateButtonStates() {
        if (!undoButton || !newGameButton) return;

        undoButton.disabled = state.history.length === 0;
        newGameButton.disabled = false;
        drawButton(undoButton);
        drawButton(newGameButton);
        drawButton(languageButton);
        drawHighlightToggle();
    }

    function layout() {
        const screenWidth = app.screen.width;
        const screenHeight = app.screen.height;
        const compact = screenHeight < 650;
        state.desktop = screenWidth >= 768;
        const horizontalPadding = Math.max(18, Math.min(32, screenWidth * 0.05));
        const headerHeight = compact ? 100 : 150;
        const footerHeight = compact ? 142 : 150;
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
        statusText.visible = screenHeight >= 500;
        movesText.style.fontSize = compact ? 15 : 17;

        const boardY = compact ? 72 : 130;
        const boardBottom = boardY + boardSize;
        board.position.set((screenWidth - boardSize) / 2, boardY);
        movesText.position.set(screenWidth / 2, boardBottom + 14);
        const controlsGap = 12;
        const controlsWidth = undoButton.buttonWidth
            + highlightButton.buttonWidth
            + newGameButton.buttonWidth
            + controlsGap * 2;
        const controlsScale = Math.min(1, (screenWidth - horizontalPadding * 2) / controlsWidth);
        const scaledControlsWidth = controlsWidth * controlsScale;
        const controlsX = (screenWidth - scaledControlsWidth) / 2;
        undoButton.scale.set(controlsScale);
        highlightButton.scale.set(controlsScale);
        newGameButton.scale.set(controlsScale);
        undoButton.position.set(controlsX, boardBottom + 46);
        highlightButton.position.set(
            controlsX + (undoButton.buttonWidth + controlsGap) * controlsScale,
            boardBottom + 49,
        );
        newGameButton.position.set(
            controlsX
                + (undoButton.buttonWidth + highlightButton.buttonWidth + controlsGap * 2) * controlsScale,
            boardBottom + 46,
        );
        languageButton.position.set(screenWidth - 70, compact ? 16 : 24);
        statusText.position.set(screenWidth / 2, boardBottom + 102);

        drawButton(newGameButton);
        drawButton(undoButton);
        drawButton(languageButton);
        drawHighlightToggle();
        redrawBoard();
        updateLabels();
    }

    function moveInDirection(direction) {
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

        if (!(direction in targets) || targets[direction] < 0) return;
        moveTile(state.cells[targets[direction]]);
    }

    function handleKeyboard(event) {
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        moveInDirection(event.key);
    }

    function handlePointerDown(event) {
        if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;

        const boardSize = state.tileSize * GRID_SIZE + state.gap * (GRID_SIZE + 1);
        if (
            event.clientX < board.x
            || event.clientX > board.x + boardSize
            || event.clientY < board.y
            || event.clientY > board.y + boardSize
        ) return;

        swipeStart = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    }

    function handlePointerUp(event) {
        if (!swipeStart || event.pointerId !== swipeStart.pointerId) return;

        const deltaX = event.clientX - swipeStart.x;
        const deltaY = event.clientY - swipeStart.y;
        swipeStart = null;
        if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < SWIPE_THRESHOLD) return;

        event.preventDefault();
        event.stopImmediatePropagation();
        const direction = Math.abs(deltaX) > Math.abs(deltaY)
            ? (deltaX < 0 ? 'ArrowLeft' : 'ArrowRight')
            : (deltaY < 0 ? 'ArrowUp' : 'ArrowDown');
        moveInDirection(direction);
    }

    function handlePointerCancel(event) {
        if (swipeStart?.pointerId === event.pointerId) swipeStart = null;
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
                    history: [...state.history],
                    highScore: state.highScore,
                    language: state.language,
                    highlightCorrect: state.highlightCorrect,
                };
            },
            setCells(cells) {
                if (!isValidCells(cells)) {
                    throw new Error('The test board must contain every value from 0 to 15 exactly once.');
                }

                state.cells = [...cells];
                state.moves = 0;
                state.won = isSolved(state.cells);
                state.animating = false;
                state.shuffling = false;
                state.history = [];
                redrawBoard();
                updateLabels();
                saveState();
            },
            getTileCenter(value) {
                const tile = tiles.get(value);
                if (!tile) throw new Error(`Tile ${value} does not exist.`);

                return {
                    x: board.x + tile.x + state.tileSize / 2,
                    y: board.y + tile.y + state.tileSize / 2,
                };
            },
            getControlCenter(name) {
                const controls = {
                    undo: undoButton,
                    language: languageButton,
                    highlight: highlightButton,
                    newGame: newGameButton,
                };
                const control = controls[name];
                if (!control) throw new Error(`Control ${name} does not exist.`);

                return {
                    x: control.x + control.buttonWidth * control.scale.x / 2,
                    y: control.y + control.buttonHeight * control.scale.y / 2,
                };
            },
            toggleLanguage,
            getHighlightedTiles() {
                if (!state.highlightCorrect) return [];
                return state.cells.filter((value, index) => value !== EMPTY && value === index + 1);
            },
        };
    }

    async function start() {
        const platformState = await platform.initialize();

        await app.init({
            resizeTo: window,
            background: COLORS.background,
            antialias: true,
            autoDensity: true,
            resolution: Math.min(window.devicePixelRatio || 1, 2),
        });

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
        movesText.anchor.set(0.5, 0);
        statusText.anchor.set(0.5, 0);
        board = new PIXI.Container();
        boardSurface = new PIXI.Graphics();
        board.addChild(boardSurface);
        newGameButton = createButton(136, 44, newGame);
        undoButton = createButton(110, 44, undoMove);
        languageButton = createButton(52, 38, toggleLanguage, 15);
        highlightButton = createToggle(toggleHighlight);
        app.stage.addChild(
            title,
            subtitle,
            board,
            movesText,
            undoButton,
            newGameButton,
            languageButton,
            highlightButton,
            statusText,
        );

        const restored = restoreState();
        if (!languageWasRestored && platformState.language) {
            state.language = platformState.language === 'ru' ? 'ru' : 'en';
        }
        if (!restored) state.cells = solvedCells();
        layout();
        updateLabels();
        exposeTestApi();
        if (!restored) {
            startShuffle(() => platform.gameReady());
        } else {
            platform.gameReady();
        }

        window.addEventListener('resize', layout);
        window.addEventListener('keydown', handleKeyboard);
        app.canvas.addEventListener('pointerdown', handlePointerDown);
        window.addEventListener('pointerup', handlePointerUp, true);
        window.addEventListener('pointercancel', handlePointerCancel);
    }

    start().catch((error) => {
        console.error(error);
        const language = document.documentElement.lang === 'en' ? 'en' : 'ru';
        document.getElementById('game').textContent = TRANSLATIONS[language].startError;
    });
})();
