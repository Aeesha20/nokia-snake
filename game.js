(function () {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const hudLeft = document.getElementById("hudLeft");
  const hudMid = document.getElementById("hudMid");
  const hudRight = document.getElementById("hudRight");
  const softLeft = document.getElementById("softLeft");
  const softMid = document.getElementById("softMid");
  const softRight = document.getElementById("softRight");
  const muteBtn = document.getElementById("muteBtn");
  const centerBtn = document.getElementById("centerBtn");

  const TILE = 10;
  const COLS = canvas.width / TILE;   // 24
  const ROWS = canvas.height / TILE;  // 16
  const BG = "#9bbc0f";
  const FG = "#0f380f";

  // Clear Difficulty Modes: Easy, Medium, Hard, Extreme
  const DIFFICULTIES = [
    { name: "EASY",    short: "EASY",   speedMs: 210, foodPts: 10, bonusMs: 8000, bonusMaxPts: 40 },
    { name: "MEDIUM",  short: "MEDIUM", speedMs: 145, foodPts: 15, bonusMs: 6500, bonusMaxPts: 75 },
    { name: "HARD",    short: "HARD",   speedMs: 100, foodPts: 20, bonusMs: 5000, bonusMaxPts: 120 },
    { name: "EXTREME", short: "EXTRM",  speedMs: 68,  foodPts: 30, bonusMs: 4000, bonusMaxPts: 180 }
  ];

  // Classic Mazes (safe spawn corridor at y=8, x=3..12)
  const MAZES = [
    { name: "OPEN", wrap: true, build: () => [] },
    {
      name: "BOX",
      wrap: false,
      build: () => {
        const w = [];
        for (let x = 0; x < COLS; x++) { w.push([x, 0], [x, ROWS - 1]); }
        for (let y = 1; y < ROWS - 1; y++) { w.push([0, y], [COLS - 1, y]); }
        return w;
      }
    },
    {
      name: "TUNNEL",
      wrap: true,
      build: () => {
        const w = [];
        for (let x = 0; x < 7; x++) {
          w.push([x, 0], [COLS - 1 - x, 0], [x, ROWS - 1], [COLS - 1 - x, ROWS - 1]);
        }
        for (let y = 1; y < 5; y++) {
          w.push([0, y], [COLS - 1, y], [0, ROWS - 1 - y], [COLS - 1, ROWS - 1 - y]);
        }
        for (let x = 6; x < COLS - 6; x++) {
          w.push([x, 4], [x, ROWS - 5]);
        }
        return w;
      }
    },
    {
      name: "MILL",
      wrap: true,
      build: () => {
        const w = [];
        for (let y = 2; y <= 6; y++) w.push([7, y]);
        for (let y = 9; y <= 13; y++) w.push([16, y]);
        for (let x = 10; x <= 18; x++) w.push([x, 3]);
        for (let x = 5; x <= 13; x++) w.push([x, 12]);
        return w;
      }
    },
    {
      name: "RAILS",
      wrap: true,
      build: () => {
        const w = [];
        for (let x = 0; x < COLS; x++) { w.push([x, 0], [x, ROWS - 1]); }
        for (let x = 4; x < COLS - 4; x++) { w.push([x, 5], [x, 11]); }
        return w;
      }
    },
    {
      name: "APARTMENT",
      wrap: true,
      build: () => {
        const w = [];
        for (let x = 0; x < COLS; x++) {
          if (x < 10 || x > 13) w.push([x, 0], [x, ROWS - 1]);
        }
        for (let y = 0; y < ROWS; y++) {
          if (y < 6 || y > 9) w.push([0, y], [COLS - 1, y]);
        }
        for (let y = 3; y <= 6; y++) w.push([11, y]);
        for (let y = 10; y <= 13; y++) w.push([12, y]);
        return w;
      }
    }
  ];

  // --- Anti-Tamper Signed Local Storage ---
  const STORAGE_KEY = "snake2_vault_v3";
  const SECRET_SALT = "SNK2#ARCADE!V3";

  function fnv1aHash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  function signPayload(p) {
    return fnv1aHash(`${p.highScore}|${p.bestDiff}|${p.bestMaze}|${p.sound ? 1 : 0}|${p.vibrate ? 1 : 0}|${SECRET_SALT}`);
  }

  function loadVault() {
    const fallback = { highScore: 0, bestDiff: 1, bestMaze: 0, sound: true, vibrate: true };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.highScore !== "number" || parsed.highScore < 0 || parsed.highScore > 99999) {
        return fallback;
      }
      if (parsed.sig !== signPayload(parsed)) return fallback;
      return {
        highScore: parsed.highScore,
        bestDiff: typeof parsed.bestDiff === "number" ? parsed.bestDiff : 1,
        bestMaze: typeof parsed.bestMaze === "number" ? parsed.bestMaze : 0,
        sound: parsed.sound !== false,
        vibrate: parsed.vibrate !== false
      };
    } catch (e) {
      return fallback;
    }
  }

  function saveVault() {
    try {
      const payload = {
        highScore,
        bestDiff,
        bestMaze,
        sound: soundEnabled,
        vibrate: vibrateEnabled
      };
      payload.sig = signPayload(payload);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }

  // --- Private Game State ---
  const vault = loadVault();
  let highScore = vault.highScore;
  let bestDiff = vault.bestDiff;
  let bestMaze = vault.bestMaze;
  let soundEnabled = vault.sound;
  let vibrateEnabled = vault.vibrate;

  let state = "BOOT"; // BOOT, MENU, COUNTDOWN, PLAYING, PAUSED, GAMEOVER, TOPSCORE
  let bootProgress = 0;
  let menuIndex = 0;
  const MENU_ITEMS = ["NEW GAME", "DIFFICULTY", "MAZE", "TOP SCORE", "SOUND", "VIBRATE"];

  let diffIndex = 1; // Default: MEDIUM
  let mazeIndex = 0; // Default: OPEN
  let walls = [];
  let wallSet = new Set();

  let snake = [];
  let dir = { x: 1, y: 0 };
  let inputQueue = [];
  let bellySet = new Set();
  let food = null;
  let foodEatenCount = 0;
  let bonus = null;
  let bonusTicksLeft = 0;
  let bonusMaxTicks = 1;

  let score = 0;
  let countdownVal = 3;
  let countdownTimer = null;
  let loopTimer = null;
  let animFrame = 0;
  let audioCtx = null;

  let touchStartX = 0;
  let touchStartY = 0;

  // --- Audio & Haptics ---
  function unlockAudio() {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) {}
  }

  function tone(freq, dur, delay = 0, vol = 0.07) {
    if (!soundEnabled || !audioCtx) return;
    try {
      const now = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur);
    } catch (e) {}
  }

  function buzz(pattern) {
    if (!vibrateEnabled) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) {}
  }

  const sfx = {
    boot: () => {
      tone(659, 0.07, 0.00, 0.06);
      tone(784, 0.07, 0.08, 0.06);
      tone(1046, 0.12, 0.16, 0.06);
    },
    blip: () => tone(740, 0.03, 0, 0.04),
    turn: () => tone(480, 0.02, 0, 0.025),
    eat: () => {
      tone(880, 0.05, 0, 0.07);
      tone(1320, 0.07, 0.05, 0.07);
      buzz(20);
    },
    bonusSpawn: () => {
      tone(988, 0.05, 0, 0.05);
      tone(1175, 0.05, 0.06, 0.05);
    },
    bonusEat: () => {
      tone(1046, 0.05, 0, 0.08);
      tone(1318, 0.05, 0.06, 0.08);
      tone(1568, 0.10, 0.12, 0.08);
      buzz([30, 30, 40]);
    },
    countdown: (go) => tone(go ? 1100 : 620, go ? 0.12 : 0.06, 0, 0.06),
    pause: () => tone(500, 0.06, 0, 0.05),
    crash: () => {
      tone(300, 0.12, 0, 0.09);
      tone(220, 0.12, 0.13, 0.09);
      tone(140, 0.28, 0.26, 0.09);
      buzz([80, 40, 120]);
    }
  };

  // --- Helpers ---
  function keyOf(x, y) { return `${x},${y}`; }
  function fmt(n) { return String(n).padStart(4, "0"); }

  function buildMaze(idx) {
    walls = MAZES[idx].build();
    wallSet = new Set(walls.map(([x, y]) => keyOf(x, y)));
  }

  function isOccupied(x, y) {
    if (wallSet.has(keyOf(x, y))) return true;
    if (snake.some(s => s.x === x && s.y === y)) return true;
    if (food && food.x === x && food.y === y) return true;
    if (bonus && bonus.x === x && bonus.y === y) return true;
    return false;
  }

  function spawnFreeTile() {
    const free = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!isOccupied(x, y)) free.push({ x, y });
      }
    }
    if (free.length === 0) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  function stopTimers() {
    if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  }

  function updateHUD() {
    muteBtn.textContent = soundEnabled ? "SFX: ON" : "SFX: OFF";
    const diff = DIFFICULTIES[diffIndex];

    if (state === "BOOT") {
      hudLeft.textContent = "SNAKE II";
      hudMid.textContent = "LOADING";
      hudRight.textContent = "V3";
      softLeft.textContent = "";
      softMid.textContent = "Tap to Skip";
      softRight.textContent = "";
      centerBtn.textContent = "SKIP";
      return;
    }
    if (state === "MENU") {
      hudLeft.textContent = "MENU";
      hudMid.textContent = diff.short;
      hudRight.textContent = `HI:${fmt(highScore)}`;
      softLeft.textContent = "▲▼ Move";
      softMid.textContent = "OK: Select";
      softRight.textContent = "◀▶ Change";
      centerBtn.textContent = "OK";
      return;
    }
    if (state === "TOPSCORE") {
      hudLeft.textContent = "TOP SCORE";
      hudMid.textContent = "";
      hudRight.textContent = `HI:${fmt(highScore)}`;
      softLeft.textContent = "Menu";
      softMid.textContent = "OK: Back";
      softRight.textContent = "";
      centerBtn.textContent = "BACK";
      return;
    }

    hudLeft.textContent = `SC:${fmt(score)}`;
    if (bonus && state === "PLAYING") {
      hudMid.textContent = `★${String(bonusTicksLeft).padStart(2, "0")}`;
    } else if (state === "PAUSED") {
      hudMid.textContent = "PAUSED";
    } else if (state === "GAMEOVER") {
      hudMid.textContent = "GAME OVER";
    } else {
      hudMid.textContent = diff.short;
    }
    hudRight.textContent = `HI:${fmt(highScore)}`;
    softLeft.textContent = MAZES[mazeIndex].name;
    softMid.textContent = state === "PAUSED" ? "OK: Resume" : (state === "GAMEOVER" ? "OK: Retry" : "OK: Pause");
    softRight.textContent = "Swipe / D-Pad";
    centerBtn.textContent = state === "PAUSED" ? "PLAY" : (state === "GAMEOVER" ? "RETRY" : "PAUSE");
  }

  // --- Boot Sequence ---
  function runBoot() {
    state = "BOOT";
    bootProgress = 0;
    updateHUD();
    const bootInterval = setInterval(() => {
      if (state !== "BOOT") { clearInterval(bootInterval); return; }
      bootProgress += 5;
      draw();
      if (bootProgress >= 100) {
        clearInterval(bootInterval);
        enterMenu();
      }
    }, 60);
  }

  function enterMenu() {
    stopTimers();
    state = "MENU";
    updateHUD();
    draw();
  }

  // --- Start Game with 3-2-1 Countdown ---
  function startNewGame() {
    stopTimers();
    buildMaze(mazeIndex);
    snake = [
      { x: 6, y: 8 },
      { x: 5, y: 8 },
      { x: 4, y: 8 },
      { x: 3, y: 8 }
    ];
    dir = { x: 1, y: 0 };
    inputQueue = [];
    bellySet = new Set();
    score = 0;
    foodEatenCount = 0;
    bonus = null;
    bonusTicksLeft = 0;
    food = spawnFreeTile();

    state = "COUNTDOWN";
    countdownVal = 3;
    updateHUD();
    draw();
    sfx.countdown(false);

    countdownTimer = setInterval(() => {
      countdownVal--;
      if (countdownVal > 0) {
        sfx.countdown(false);
        draw();
      } else {
        clearInterval(countdownTimer);
        countdownTimer = null;
        sfx.countdown(true);
        state = "PLAYING";
        updateHUD();
        startLoop();
        draw();
      }
    }, 650);
  }

  function startLoop() {
    if (loopTimer) clearInterval(loopTimer);
    loopTimer = setInterval(tick, DIFFICULTIES[diffIndex].speedMs);
  }

  // --- Core Game Tick ---
  function tick() {
    if (state !== "PLAYING") return;
    animFrame++;

    if (inputQueue.length > 0) {
      dir = inputQueue.shift();
    }

    let nx = snake[0].x + dir.x;
    let ny = snake[0].y + dir.y;
    const maze = MAZES[mazeIndex];
    const diff = DIFFICULTIES[diffIndex];

    if (maze.wrap) {
      if (nx < 0) nx = COLS - 1;
      else if (nx >= COLS) nx = 0;
      if (ny < 0) ny = ROWS - 1;
      else if (ny >= ROWS) ny = 0;
    } else {
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
        return triggerGameOver();
      }
    }

    if (wallSet.has(keyOf(nx, ny))) {
      return triggerGameOver();
    }

    const willEatFood = food && nx === food.x && ny === food.y;
    const willEatBonus = bonus && nx === bonus.x && ny === bonus.y;

    const bodyToCheck = (willEatFood || willEatBonus) ? snake : snake.slice(0, -1);
    if (bodyToCheck.some(s => s.x === nx && s.y === ny)) {
      return triggerGameOver();
    }

    snake.unshift({ x: nx, y: ny });

    if (willEatFood) {
      bellySet.add(keyOf(nx, ny));
      score += diff.foodPts;
      foodEatenCount++;
      sfx.eat();
      checkHighScore();
      food = spawnFreeTile();

      if (foodEatenCount % 5 === 0 && !bonus) {
        bonus = spawnFreeTile();
        if (bonus) {
          bonusMaxTicks = Math.max(24, Math.round(diff.bonusMs / diff.speedMs));
          bonusTicksLeft = bonusMaxTicks;
          sfx.bonusSpawn();
        }
      }
      if (!food) {
        return triggerGameOver(true);
      }
    } else if (willEatBonus) {
      bellySet.add(keyOf(nx, ny));
      const bonusPts = Math.max(15, Math.round((bonusTicksLeft / bonusMaxTicks) * diff.bonusMaxPts));
      score += bonusPts;
      bonus = null;
      bonusTicksLeft = 0;
      sfx.bonusEat();
      checkHighScore();
    } else {
      const removed = snake.pop();
      bellySet.delete(keyOf(removed.x, removed.y));
    }

    if (bonus) {
      bonusTicksLeft--;
      if (bonusTicksLeft <= 0) {
        bonus = null;
      }
    }

    updateHUD();
    draw();
  }

  function checkHighScore() {
    if (score > highScore) {
      highScore = score;
      bestDiff = diffIndex;
      bestMaze = mazeIndex;
      saveVault();
    }
  }

  function triggerGameOver(won = false) {
    stopTimers();
    state = "GAMEOVER";
    checkHighScore();
    if (won) sfx.bonusEat();
    else sfx.crash();
    updateHUD();
    draw(won);
  }

  // --- Drawing Engine ---
  function draw(won = false) {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (state === "BOOT") return drawBoot();
    if (state === "MENU") return drawMenu();
    if (state === "TOPSCORE") return drawTopScore();

    drawMaze();
    drawFood();
    drawBonus();
    drawSnake();

    if (state === "COUNTDOWN") {
      drawOverlay(`${DIFFICULTIES[diffIndex].name}  •  ${MAZES[mazeIndex].name}`, `GET READY... ${countdownVal}`);
    } else if (state === "PAUSED") {
      drawOverlay("PAUSED", "OK: RESUME  |  MENU: EXIT");
    } else if (state === "GAMEOVER") {
      drawOverlay(won ? "YOU WIN!" : "GAME OVER", `SCORE: ${score}  |  OK: RETRY`);
    }
  }

  function drawBoot() {
    ctx.fillStyle = FG;
    ctx.textAlign = "center";
    ctx.font = "bold 22px monospace";
    ctx.fillText("SNAKE II", canvas.width / 2, 54);

    ctx.font = "bold 10px monospace";
    ctx.fillText("CLASSIC ARCADE EDITION", canvas.width / 2, 74);

    const barW = 144;
    const barX = (canvas.width - barW) / 2;
    ctx.strokeStyle = FG;
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, 92, barW, 14);
    ctx.fillRect(barX + 3, 95, Math.floor(((barW - 6) * bootProgress) / 100), 8);

    ctx.font = "10px monospace";
    ctx.fillText("LOADING...", canvas.width / 2, 124);
  }

  function drawMenu() {
    ctx.fillStyle = FG;
    ctx.textAlign = "left";
    ctx.font = "bold 12px monospace";

    const startY = 26;
    const rowH = 22;

    MENU_ITEMS.forEach((item, idx) => {
      let label = item;
      if (item === "DIFFICULTY") label = `MODE: ${DIFFICULTIES[diffIndex].name}`;
      if (item === "MAZE") label = `MAZE: ${MAZES[mazeIndex].name}`;
      if (item === "SOUND") label = `SOUND: ${soundEnabled ? "ON" : "OFF"}`;
      if (item === "VIBRATE") label = `VIBRATE: ${vibrateEnabled ? "ON" : "OFF"}`;

      const y = startY + idx * rowH;
      if (idx === menuIndex) {
        ctx.fillStyle = FG;
        ctx.fillRect(8, y - 13, canvas.width - 16, 18);
        ctx.fillStyle = BG;
        ctx.fillText(`▶ ${label}`, 14, y);
      } else {
        ctx.fillStyle = FG;
        ctx.fillText(`  ${label}`, 14, y);
      }
    });
  }

  function drawTopScore() {
    ctx.fillStyle = FG;
    ctx.textAlign = "center";
    ctx.font = "bold 14px monospace";
    ctx.fillText("HIGH SCORE", canvas.width / 2, 42);

    ctx.font = "bold 28px monospace";
    ctx.fillText(fmt(highScore), canvas.width / 2, 82);

    const savedDiff = DIFFICULTIES[bestDiff] || DIFFICULTIES[1];
    ctx.font = "bold 11px monospace";
    ctx.fillText(`MODE: ${savedDiff.name}`, canvas.width / 2, 110);
    ctx.fillText(`MAZE: ${MAZES[bestMaze]?.name || "OPEN"}`, canvas.width / 2, 128);
    ctx.font = "10px monospace";
    ctx.fillText("PRESS OK TO RETURN", canvas.width / 2, 148);
  }

  function drawMaze() {
    ctx.fillStyle = FG;
    for (let i = 0; i < walls.length; i++) {
      const [wx, wy] = walls[i];
      ctx.fillRect(wx * TILE, wy * TILE, TILE, TILE);
      ctx.fillStyle = BG;
      ctx.fillRect(wx * TILE + 2, wy * TILE + 2, 2, 2);
      ctx.fillStyle = FG;
    }
  }

  function drawFood() {
    if (!food) return;
    const px = food.x * TILE;
    const py = food.y * TILE;
    ctx.fillStyle = FG;
    ctx.fillRect(px + 3, py + 1, 4, 8);
    ctx.fillRect(px + 1, py + 3, 8, 4);
    ctx.fillStyle = BG;
    ctx.fillRect(px + 4, py + 4, 2, 2);
  }

  function drawBonus() {
    if (!bonus) return;
    const px = bonus.x * TILE;
    const py = bonus.y * TILE;
    const pulse = animFrame % 2 === 0;
    ctx.fillStyle = FG;
    ctx.fillRect(px + 2, py + 2, 6, 6);
    ctx.fillRect(px + (pulse ? 0 : 1), py + 1, 2, 2);
    ctx.fillRect(px + (pulse ? 8 : 7), py + 1, 2, 2);
    ctx.fillRect(px + (pulse ? 0 : 1), py + 7, 2, 2);
    ctx.fillRect(px + (pulse ? 8 : 7), py + 7, 2, 2);
    ctx.fillStyle = BG;
    ctx.fillRect(px + 3, py + 3, 1, 1);
    ctx.fillRect(px + 6, py + 3, 1, 1);
  }

  function drawSnake() {
    const head = snake[0];
    const nextX = (head.x + dir.x + COLS) % COLS;
    const nextY = (head.y + dir.y + ROWS) % ROWS;
    const mouthOpen =
      (food && food.x === nextX && food.y === nextY) ||
      (bonus && bonus.x === nextX && bonus.y === nextY);

    for (let i = 0; i < snake.length; i++) {
      const seg = snake[i];
      const px = seg.x * TILE;
      const py = seg.y * TILE;
      ctx.fillStyle = FG;

      if (i === 0) {
        ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        ctx.fillStyle = BG;
        if (dir.x === 1) ctx.fillRect(px + 5, py + 2, 2, 2);
        else if (dir.x === -1) ctx.fillRect(px + 3, py + 2, 2, 2);
        else if (dir.y === -1) ctx.fillRect(px + 2, py + 3, 2, 2);
        else ctx.fillRect(px + 2, py + 5, 2, 2);

        if (mouthOpen) {
          if (dir.x === 1) ctx.fillRect(px + 7, py + 3, 3, 4);
          else if (dir.x === -1) ctx.fillRect(px, py + 3, 3, 4);
          else if (dir.y === -1) ctx.fillRect(px + 3, py, 4, 3);
          else ctx.fillRect(px + 3, py + 7, 4, 3);
        }
      } else if (i === snake.length - 1) {
        ctx.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
      } else {
        const isBelly = bellySet.has(keyOf(seg.x, seg.y));
        if (isBelly) {
          ctx.fillRect(px, py, TILE, TILE);
          ctx.fillStyle = BG;
          ctx.fillRect(px + 4, py + 4, 2, 2);
        } else {
          ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
        }
      }
    }
  }

  function drawOverlay(title, sub) {
    ctx.fillStyle = BG;
    ctx.fillRect(14, 52, canvas.width - 28, 56);
    ctx.strokeStyle = FG;
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 52, canvas.width - 28, 56);

    ctx.fillStyle = FG;
    ctx.textAlign = "center";
    ctx.font = "bold 13px monospace";
    ctx.fillText(title, canvas.width / 2, 74);
    ctx.font = "bold 10px monospace";
    ctx.fillText(sub, canvas.width / 2, 95);
  }

  // --- Controls Router ---
  function handleDir(x, y) {
    unlockAudio();
    if (state === "BOOT") {
      sfx.boot();
      return enterMenu();
    }
    if (state === "MENU") {
      if (y !== 0) {
        menuIndex = (menuIndex + y + MENU_ITEMS.length) % MENU_ITEMS.length;
        sfx.blip();
        draw();
      } else if (x !== 0) {
        const cur = MENU_ITEMS[menuIndex];
        if (cur === "DIFFICULTY") {
          diffIndex = (diffIndex + x + DIFFICULTIES.length) % DIFFICULTIES.length;
          sfx.blip();
        } else if (cur === "MAZE") {
          mazeIndex = (mazeIndex + x + MAZES.length) % MAZES.length;
          sfx.blip();
        } else if (cur === "SOUND") {
          soundEnabled = !soundEnabled;
          saveVault();
          sfx.blip();
        } else if (cur === "VIBRATE") {
          vibrateEnabled = !vibrateEnabled;
          saveVault();
          buzz(25);
        }
        updateHUD();
        draw();
      }
      return;
    }
    if (state !== "PLAYING") return;

    const lastDir = inputQueue.length > 0 ? inputQueue[inputQueue.length - 1] : dir;
    if (x === -lastDir.x && y === -lastDir.y) return;
    if (x === lastDir.x && y === lastDir.y) return;
    if (inputQueue.length < 2) {
      inputQueue.push({ x, y });
      sfx.turn();
    }
  }

  function handleOK() {
    unlockAudio();
    if (state === "BOOT") {
      sfx.boot();
      return enterMenu();
    }
    if (state === "TOPSCORE") {
      sfx.blip();
      return enterMenu();
    }
    if (state === "MENU") {
      const cur = MENU_ITEMS[menuIndex];
      sfx.blip();
      if (cur === "NEW GAME") return startNewGame();
      if (cur === "DIFFICULTY") diffIndex = (diffIndex + 1) % DIFFICULTIES.length;
      if (cur === "MAZE") mazeIndex = (mazeIndex + 1) % MAZES.length;
      if (cur === "TOP SCORE") { state = "TOPSCORE"; updateHUD(); draw(); return; }
      if (cur === "SOUND") { soundEnabled = !soundEnabled; saveVault(); }
      if (cur === "VIBRATE") { vibrateEnabled = !vibrateEnabled; saveVault(); buzz(25); }
      updateHUD();
      draw();
      return;
    }
    if (state === "PLAYING" || state === "PAUSED") return handlePause();
    if (state === "GAMEOVER") return startNewGame();
  }

  function handlePause() {
    unlockAudio();
    if (state === "PLAYING") {
      state = "PAUSED";
      sfx.pause();
      updateHUD();
      draw();
    } else if (state === "PAUSED") {
      state = "PLAYING";
      sfx.pause();
      updateHUD();
      draw();
    }
  }

  function handleMenuBtn() {
    unlockAudio();
    sfx.blip();
    enterMenu();
  }

  function handleToggleMute() {
    unlockAudio();
    soundEnabled = !soundEnabled;
    saveVault();
    if (soundEnabled) sfx.blip();
    updateHUD();
    if (state === "MENU") draw();
  }

  window.gameUI = {
    dir: handleDir,
    ok: handleOK,
    pause: handlePause,
    menu: handleMenuBtn,
    toggleMute: handleToggleMute
  };

  // --- Keyboard Controls ---
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") handleDir(0, -1);
    else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") handleDir(0, 1);
    else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") handleDir(-1, 0);
    else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") handleDir(1, 0);
    else if (e.key === "Enter" || e.key === " ") handleOK();
    else if (e.key === "p" || e.key === "P") handlePause();
    else if (e.key === "Escape") handleMenuBtn();
    else if (e.key === "m" || e.key === "M") handleToggleMute();
  });

  // --- Touch-Swipe Controls ---
  document.addEventListener("touchstart", (e) => {
    if (e.target.closest("button")) return;
    unlockAudio();
    const t = e.changedTouches[0];
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!e.target.closest("button")) e.preventDefault();
  }, { passive: false });

  document.addEventListener("touchend", (e) => {
    if (e.target.closest("button")) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    const minSwipe = 24;

    if (Math.abs(dx) < minSwipe && Math.abs(dy) < minSwipe) {
      if (state === "BOOT" || state === "TOPSCORE" || state === "GAMEOVER") handleOK();
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) handleDir(dx > 0 ? 1 : -1, 0);
    else handleDir(0, dy > 0 ? 1 : -1);
  }, { passive: true });

  runBoot();
})();
