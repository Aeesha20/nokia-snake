const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const statusEl = document.getElementById("status");

const TILE = 10;
const COLS = canvas.width / TILE;
const ROWS = canvas.height / TILE;

let snake, dir, nextDir, food, score, gameOver;

function spawnFood() {
  let pos;
  do {
    pos = {
      x: Math.floor(Math.random() * COLS),
      y: Math.floor(Math.random() * ROWS),
    };
  } while (snake.some(seg => seg.x === pos.x && seg.y === pos.y));
  return pos;
}

function restart() {
  snake = [{ x: 6, y: 8 }, { x: 5, y: 8 }, { x: 4, y: 8 }];
  dir = { x: 1, y: 0 };
  nextDir = { x: 1, y: 0 };
  score = 0;
  gameOver = false;
  food = spawnFood();
  scoreEl.textContent = "0000";
  statusEl.textContent = "PLAY";
}

function setDir(x, y) {
  if (x === -dir.x && y === -dir.y) return;
  nextDir = { x, y };
}

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w") setDir(0, -1);
  if (e.key === "ArrowDown" || e.key === "s") setDir(0, 1);
  if (e.key === "ArrowLeft" || e.key === "a") setDir(-1, 0);
  if (e.key === "ArrowRight" || e.key === "d") setDir(1, 0);
  if (e.key === "Enter" || e.key === " ") restart();
});

function tick() {
  if (gameOver) return;

  dir = nextDir;
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  const hitWall = head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS;
  const hitSelf = snake.some(seg => seg.x === head.x && seg.y === head.y);

  if (hitWall || hitSelf) {
    gameOver = true;
    statusEl.textContent = "GAME OVER";
    return;
  }

  snake.unshift(head);

  if (head.x === food.x && head.y === food.y) {
    score += 10;
    scoreEl.textContent = String(score).padStart(4, "0");
    food = spawnFood();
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

  ctx.fillRect(food.x * TILE + 2, food.y * TILE + 2, TILE - 4, TILE - 4);
}

restart();
setInterval(tick, 140);

