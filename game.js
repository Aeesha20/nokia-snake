const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const highScoreEl = document.getElementById("highScore");
const statusEl = document.getElementById("status");

const TILE = 10;
const COLS = canvas.width / TILE;
const ROWS = canvas.height / TILE;
const HIGH_SCORE_KEY = "nokia_3310_snake_high_score";

let snake, dir, nextDir, food, score, gameOver;
let highScore = loadHighScore();
let audioCtx = null;
let touchStartX = 0;
let touchStartY = 0;

// --- Saved High Score ---
function loadHighScore() {
  try {
    const saved = parseInt(localStorage.getItem(HIGH_SCORE_KEY), 10);
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch (e) {
    return 0;
  }
}

function saveHighScore(val) {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(val));
  } catch (e) {}
}

function formatScore(val) {
  return String(val).padStart(4, "0");
}

// --- Retro Nokia Beeps (Web Audio API) ---
function unlockAudio() {
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  } catch (e) {}
}

function playTone(freq, duration, delay = 0, volume = 0.08) {
  if (!audioCtx) return;
  try {
    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "square";
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + duration);
  } catch (e) {}
}

function playEatSound() {
  playTone(880, 0.06, 0, 0.08);
  playTone(1320, 0.08, 0.06, 0.08);
}

function playTurnSound() {
  playTone(520, 0.025, 0, 0.03);
}

function playStartSound() {
  playTone(660, 0.06, 0, 0.07);
  playTone(990, 0.08, 0.07, 0.07);
}

function playGameOverSound() {
  playTone(330, 0.12, 0, 0.09);
  playTone(260, 0.12, 0.13, 0.09);
  playTone(180, 0.25, 0.26, 0.09);
}

// --- Core Game Logic ---
function spawnFood() {
  if (snake.length >= COLS * ROWS) return null;
  let pos;
  do {
    pos = {
      x: Math.floor(Math.random() * COLS),
      y: Math.floor(Math.random() * ROWS),
    };
  } while (snake.some(seg => seg.x === pos.x && seg.y === pos.y));
  return pos;
}

function restart(silent = false) {
  if (!silent) {
    unlockAudio();
    playStartSound();
  }
  snake = [{ x: 6, y: 8 }, { x: 5, y: 8 }, { x: 4, y: 8 }];
  dir = { x: 1, y: 0 };
  nextDir = { x: 1, y: 0 };
  score = 0;
  gameOver = false;
  food = spawnFood();
  scoreEl.textContent = formatScore(score);
  highScoreEl.textContent = formatScore(highScore);
  statusEl.textContent = "PLAY";
  draw();
}

function setDir(x, y) {
  unlockAudio();
  if (gameOver) return;
  if (x === -dir.x && y === -dir.y) return;
  if (x === nextDir.x && y === nextDir.y) return;
  nextDir = { x, y };
  playTurnSound();
}

// --- Keyboard Controls ---
window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") setDir(0, -1);
  if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") setDir(0, 1);
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") setDir(-1, 0);
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") setDir(1, 0);
  if (e.key === "Enter" || e.key === " ") restart();
});

// --- Touch-Swipe Controls ---
document.addEventListener("touchstart", (e) => {
  if (e.target.closest("button")) return;
  unlockAudio();
  const touch = e.changedTouches[0];
  touchStartX = touch.clientX;
  touchStartY = touch.clientY;
}, { passive: true });

document.addEventListener("touchmove", (e) => {
  if (!e.target.closest("button")) {
    e.preventDefault();
  }
}, { passive: false });

document.addEventListener("touchend", (e) => {
  if (e.target.closest("button")) return;
  const touch = e.changedTouches[0];
  const dx = touch.clientX - touchStartX;
  const dy = touch.clientY - touchStartY;
  const minSwipe = 24;

  if (Math.abs(dx) < minSwipe && Math.abs(dy) < minSwipe) return;

  if (Math.abs(dx) > Math.abs(dy)) {
    setDir(dx > 0 ? 1 : -1, 0);
  } else {
    setDir(0, dy > 0 ? 1 : -1);
  }
}, { passive: true });

// --- Game Loop & Drawing ---
function tick() {
  if (gameOver) return;

  dir = nextDir;
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  const hitWall = head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS;
  const hitSelf = snake.some(seg => seg.x === head.x && seg.y === head.y);

  if (hitWall || hitSelf) {
    gameOver = true;
    statusEl.textContent = "GAME OVER";
    playGameOverSound();
    return;
  }

  snake.unshift(head);

  if (food && head.x === food.x && head.y === food.y) {
    score += 10;
    scoreEl.textContent = formatScore(score);
    if (score > highScore) {
      highScore = score;
      highScoreEl.textContent = formatScore(highScore);
      saveHighScore(highScore);
    }
    playEatSound();
    food = spawnFood();
    if (!food) {
      gameOver = true;
      statusEl.textContent = "YOU WIN!";
      playStartSound();
    }
  } else {
    snake.pop();
  }

  draw();
}

function draw() {
  ctx.fillStyle = "#9bbc0f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#0f380f";
  snake.forEach(seg => {
    ctx.fillRect(seg.x * TILE + 1, seg.y * TILE + 1, TILE - 2, TILE - 2);
  });

  if (food) {
    ctx.fillRect(food.x * TILE + 2, food.y * TILE + 2, TILE - 4, TILE - 4);
  }
}

restart(true);
setInterval(tick, 140);

