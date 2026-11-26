// ===== ① 준비 (canvas, ctx) =====
﻿const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

// ===== ② 상태 변수 =====
// ===== 화면과 고정된 물체의 위치, 크기 =====
const screenWidth = 800;
const screenHeight = 600;
const laneCount = 6;
const laneWidth = screenWidth / laneCount;
const dividerWidth = 2;
const laneColors = ["#38bdf8", "#818cf8", "#f472b6", "#fb923c", "#a3e635", "#2dd4bf"];

// ===== 적의 개수와 크기: 이 값을 바꾸면 한꺼번에 조절할 수 있습니다. =====
const enemyCount = 3;
const enemySize = 30;
const itemScore = 10; // 아이템 하나를 먹으면 얻는 점수입니다.
const targetScore = 500;
const highScoreKey = "game-it.highScore";
let score = 0;
let highScore = 0;
try {
  const savedScore = Number(window.localStorage.getItem(highScoreKey));
  if (Number.isFinite(savedScore) && savedScore > 0) highScore = savedScore;
} catch {
  // 저장소에 접근할 수 없으면 현재 페이지에서 최고 점수를 기록합니다.
}
const maxMisses = 20; // 이 개수만큼 노트를 놓치면 게임이 끝납니다.
let missedCount = 0;
let gameState = "start";
let gameStartedAt = 0;
let finalElapsedMs = 0;
let lastBiteTime = -Infinity;
const cloneCooldown = 10000;
const cloneDuration = 3000;
let nextCloneAt = 0;
let clone = null;
let showDebug = false;
let showHitbox = showDebug;

// 게임이 끝났을 때만 보여 줄 재시작 버튼입니다.
const restartButton = document.createElement("button");
restartButton.id = "restart-button";
restartButton.textContent = "재시작";
restartButton.hidden = true;
canvas.insertAdjacentElement("afterend", restartButton);

const judgmentX = 0;
const judgmentY = 500;
const judgmentWidth = screenWidth;
const judgmentHeight = 50;

// ===== 플레이어의 위치, 크기, 이동 속도 =====
const playerWidth = 28;
const playerHeight = 30;
const playerSpeed = 8; // 매 프레임 이동할 거리(픽셀)입니다.
let playerX = laneWidth * 2.5 - playerWidth / 2;
let playerY = judgmentY + (judgmentHeight - playerHeight) / 2;

// 누르고 있는 키는 true, 뗀 키는 false로 기록합니다.
const keys = {};

// 각 적의 위치, 속도, 크기를 객체로 묶어서 배열에 담습니다.
const enemies = [];
const noteBursts = [];
// ===== ③ 이벤트 =====
restartButton.addEventListener("click", restartGame);

// 키를 누를 때마다 눌린 키 이름을 콘솔에 출력합니다.
// document.addEventListener("keydown", (event) => {
//   console.log(event.key);
// });

// 이벤트에서는 키 상태만 기록하고, 실제 이동은 게임 루프에서 계산합니다.
document.addEventListener("keydown", (event) => {
  preventGameKeyScroll(event);
  if (gameState === "start") {
    gameState = "playing";
    gameStartedAt = performance.now();
    nextCloneAt = gameStartedAt + cloneCooldown;
  } else if ((gameState === "gameOver" || gameState === "gameClear") && event.code === "KeyR" && !event.repeat) {
    restartGame();
  } else if (gameState === "playing" && event.code === "KeyT" && !event.repeat) {
    const now = performance.now();
    if (now >= nextCloneAt) {
      clone = { x: playerX, y: playerY, expiresAt: now + cloneDuration, lastBiteTime: -Infinity };
      nextCloneAt = now + cloneCooldown;
    }
  } else if (event.code === "KeyD" && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
    showDebug = !showDebug;
    showHitbox = showDebug;
  }
  keys[event.key] = true;
});

document.addEventListener("keyup", (event) => {
  preventGameKeyScroll(event);
  keys[event.key] = false;
});

// 게임 화면의 왼쪽/오른쪽 절반을 클릭하면 해당 방향으로 한 칸 이동합니다.
canvas.addEventListener("click", (event) => {
  if (gameState !== "playing") return;
  const bounds = canvas.getBoundingClientRect();
  const direction = event.clientX < bounds.left + bounds.width / 2 ? -1 : 1;
  playerX += direction * laneWidth;

  // 플레이어의 크기를 고려하여 화면 양옆을 벗어나지 않게 막습니다.
  playerX = Math.max(0, Math.min(playerX, canvas.width - playerWidth));
});

// 창을 벗어났을 때 키가 계속 눌린 상태로 남지 않게 초기화합니다.
window.addEventListener("blur", () => {
  for (const key in keys) {
    keys[key] = false;
  }
});

// ===== ④ 함수들 =====
// 방향키와 스페이스바의 기본 동작인 페이지 스크롤을 막습니다.
function preventGameKeyScroll(event) {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(event.key)) {
    event.preventDefault();
  }
}

function resetNotes() {
  enemies.length = 0;
  for (let i = 0; i < enemyCount; i++) {
    enemies.push({
      x: Math.floor((i * laneCount) / enemyCount) * laneWidth,
      y: -enemySize,
      speed: 2 + i, // 처음에는 각각 2, 3, 4의 속도로 떨어집니다.
      size: enemySize,
    });
  }
}

// 점수, 입력 상태, 플레이어와 노트를 모두 처음 상태로 되돌립니다.
function restartGame() {
  lastBiteTime = -Infinity;
  clone = null;
  gameStartedAt = performance.now();
  finalElapsedMs = 0;
  nextCloneAt = gameStartedAt + cloneCooldown;
  noteBursts.length = 0;
  score = 0;
  missedCount = 0;
  gameState = "playing";
  playerX = laneWidth * 2.5 - playerWidth / 2;
  playerY = judgmentY + (judgmentHeight - playerHeight) / 2;
  for (const key in keys) keys[key] = false;
  resetNotes();
  restartButton.hidden = true;
}


function touchesNote(x, y, note) {
  return x <= note.x + laneWidth &&
    x + playerWidth >= note.x &&
    y <= note.y + note.size &&
    y + playerHeight >= note.y;
}

function formatElapsedTime(elapsedMs) {
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function finishGame(result, now) {
  finalElapsedMs = now - gameStartedAt;
  gameState = result;
  restartButton.hidden = false;
  if (score <= highScore) return;

  highScore = score;
  try {
    window.localStorage.setItem(highScoreKey, String(highScore));
  } catch {
    // 저장에 실패해도 현재 페이지의 최고 점수는 표시합니다.
  }
}

function updateGame(now) {
  // ===== 2. 계산: 플레이어와 적의 위치를 바꿉니다. =====
  // 각 방향을 따로 확인하므로 두 키를 함께 누르면 대각선으로 이동합니다.
  if (keys.ArrowLeft) playerX -= playerSpeed;
  if (keys.ArrowRight) playerX += playerSpeed;
  //if (keys.ArrowUp) playerY -= playerSpeed;
  //if (keys.ArrowDown) playerY += playerSpeed;

  // 플레이어 크기를 고려하여 네 벽 밖으로 나가지 않게 막습니다.
  playerX = Math.max(0, Math.min(playerX, canvas.width - playerWidth));
  playerY = Math.max(0, Math.min(playerY, canvas.height - playerHeight));

  // 뒤에서부터 확인하면 아이템을 제거해도 다른 아이템을 건너뛰지 않습니다.
  for (let i = enemies.length - 1; i >= 0; i--) {
    const enemy = enemies[i];
    enemy.y += enemy.speed; // y가 커질수록 화면 아래로 움직입니다.

    const playerCaught = touchesNote(playerX, playerY, enemy);
    const cloneCaught = clone !== null && touchesNote(clone.x, clone.y, enemy);
    if (playerCaught || cloneCaught) {
      score += itemScore;
      if (playerCaught) {
        lastBiteTime = now;
      } else {
        clone.lastBiteTime = now;
      }
      noteBursts.push({ note: enemy, startedAt: now });
      enemies.splice(i, 1); // 닿은 아이템 객체를 배열에서 제거합니다.
      // 같은 속도와 크기의 새 아이템을 화면 위쪽의 랜덤한 칸에 만듭니다.
      enemies.push({
        x: Math.floor(Math.random() * laneCount) * laneWidth,
        y: -enemy.size,
        speed: enemy.speed,
        size: enemy.size,
      });
      if (score >= targetScore) {
        finishGame("gameClear", now);
        return;
      }
      continue;
    }

    // 적 전체가 화면 아래로 사라지면 위쪽의 랜덤한 칸에서 다시 떨어집니다.
    if (enemy.y >= canvas.height) {
      missedCount += 1;
      if (missedCount >= maxMisses) {
        finishGame("gameOver", now);
        return; // 게임이 끝난 프레임부터 나머지 이동과 판정을 멈춥니다.
      }
      enemy.x = Math.floor(Math.random() * laneCount) * laneWidth;
      enemy.y = -enemy.size;
    }
  }
}

function drawDebug() {
  // 매 프레임 연결하므로 코드에서 showDebug를 바꿔도 함께 적용됩니다.
  showHitbox = showDebug;
  if (!showDebug) return;

  ctx.save();
  if (showHitbox) {
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = "#e11d48";
    ctx.strokeRect(playerX, playerY, playerWidth, playerHeight);
    ctx.strokeStyle = "#f97316";
    for (const enemy of enemies) {
      ctx.strokeRect(enemy.x, enemy.y, laneWidth, enemy.size);
    }
    ctx.setLineDash([]);
  }

  // 점수판 아래에 표시하고, 게임 오버 화면에서도 읽을 수 있게 합니다.
  const lines = [
    "DEBUG [D: 켜기/끄기]",
    `플레이어 x: ${playerX.toFixed(1)}, y: ${playerY.toFixed(1)}`,
    `노트 개수: ${enemies.length}`,
    `gameState: ${gameState}`,
    `점수: ${score}`,
  ];
  ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
  ctx.fillRect(10, 78, 270, 108);
  ctx.font = "13px monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "#e2e8f0";
  lines.forEach((line, index) => ctx.fillText(line, 20, 88 + index * 18));
  ctx.restore();
}

function drawStartScreen() {
  const centerX = canvas.width / 2;
  const centerY = canvas.height / 2;

  ctx.save();
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 64px sans-serif";
  ctx.fillText("게임 잇", centerX, centerY - 70);
  ctx.font = "24px sans-serif";
  ctx.fillText(`${targetScore}점을 모을 떄까지 살아남기`, centerX, centerY + 10);
  ctx.fillText("방향키로 이동", centerX, centerY + 50);

  ctx.font = "16px sans-serif";
  ctx.fillStyle = "#bae6fd";
  ctx.globalAlpha = Math.floor(performance.now() / 600) % 2 === 0 ? 1 : 0.45;
  ctx.fillText("아무 키나 눌러 시작", centerX, canvas.height - 65);
  ctx.restore();
}

function drawNote(note) {
  const lane = Math.round(note.x / laneWidth);
  const x = note.x + 8;
  const width = laneWidth - 16;
  const height = 18;
  const y = note.y + (note.size - height) / 2;
  const color = laneColors[lane];

  ctx.save();
  ctx.shadowColor = "rgba(203, 213, 225, 0.35)";
  ctx.shadowBlur = 5;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 5);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#9ca3af";
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.fillRect(x + 6, y + 3, width - 12, 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.25)";
  ctx.fillRect(x + 6, y + height - 4, width - 12, 2);
  ctx.restore();
}

function drawNoteBursts(now) {
  const duration = 320;
  for (let i = noteBursts.length - 1; i >= 0; i--) {
    const { note, startedAt } = noteBursts[i];
    const progress = (now - startedAt) / duration;
    if (progress >= 1) {
      noteBursts.splice(i, 1);
      continue;
    }

    const centerX = note.x + laneWidth / 2;
    const centerY = note.y + note.size / 2;
    const opacity = (1 - progress) ** 2;
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.fillStyle = "#fff7d6";
    ctx.shadowColor = laneColors[Math.round(note.x / laneWidth)];
    ctx.shadowBlur = 10;
    ctx.fillRect(note.x + 10, centerY - 2, laneWidth - 20, 4);

    for (let spark = 0; spark < 8; spark++) {
      const angle = spark * Math.PI / 4;
      const x = centerX + Math.cos(angle) * (16 + 60 * progress);
      const y = centerY + Math.sin(angle) * (5 + 34 * progress);
      const size = (spark % 2 === 0 ? 5 : 3) * (1 - progress);
      ctx.beginPath();
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size / 2, y);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size / 2, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawPlayer(x, y, biteAge, isClone = false) {
  // 위쪽이 살짝 파인 동그란 캐릭터를 그립니다.
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(playerWidth / 28, playerHeight / 30);

  // 가까운 노트를 향해 입을 벌리고, 먹은 뒤에는 두 번 오물거립니다.
  const biteProgress = Math.min(biteAge / 420, 1);
  const chewing = biteAge < 420
    ? Math.sin(biteProgress * Math.PI * 2) ** 2
    : 0;
  let anticipation = 0;
  if (gameState === "playing") {
    for (const enemy of enemies) {
      const gap = y - (enemy.y + enemy.size);
      if (x < enemy.x + laneWidth && x + playerWidth > enemy.x && gap >= 0 && gap < 75) {
        anticipation = Math.max(anticipation, 1 - gap / 75);
      }
    }
  }
  const mouthOpen = Math.max(anticipation, chewing);
  const mouthLeft = 9 - mouthOpen * 3;
  const mouthRight = 19 + mouthOpen * 3;
  const mouthDepth = 8 + mouthOpen * 8;

  // 몸체의 윤곽을 직접 그려서 홈 안으로 배경이 보이게 합니다.
  const bodyColor = ctx.createLinearGradient(0, 0, 0, 30);
  bodyColor.addColorStop(0, isClone ? "#fde68a" : "#8ceaff");
  bodyColor.addColorStop(0.5, isClone ? "#fbbf24" : "#38bdf8");
  bodyColor.addColorStop(1, isClone ? "#ea580c" : "#2563eb");
  ctx.beginPath();
  ctx.moveTo(mouthLeft, 2);
  ctx.bezierCurveTo(mouthLeft + 1, mouthDepth, mouthRight - 1, mouthDepth, mouthRight, 2);
  ctx.bezierCurveTo(24, 3, 27, 9, 27, 16);
  ctx.bezierCurveTo(27, 24, 22, 29, 14, 29);
  ctx.bezierCurveTo(6, 29, 1, 24, 1, 16);
  ctx.bezierCurveTo(1, 9, 4, 3, mouthLeft, 2);
  ctx.closePath();
  ctx.fillStyle = bodyColor;
  ctx.fill();
  ctx.strokeStyle = isClone ? "#92400e" : "#164e8a";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 반짝이는 하이라이트와 볼, 눈, 웃는 입을 더합니다.
  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.beginPath();
  ctx.ellipse(6, 10, 1.5, 3, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f9a8d4";
  for (const x of [6, 22]) {
    ctx.beginPath();
    ctx.ellipse(x, 20, 2.5, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#102e56";
  for (const x of [9, 19]) {
    ctx.beginPath();
    ctx.ellipse(x, 15, 1.6, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.beginPath();
    ctx.arc(x + 0.4, 14.2, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#102e56";
  }
  ctx.beginPath();
  ctx.arc(14, 19, 3, 0.15, Math.PI - 0.15);
  ctx.strokeStyle = "#102e56";
  ctx.lineWidth = 1.3;
  ctx.lineCap = "round";
  ctx.stroke();
  // 작아진 노트가 위쪽 입으로 빨려 들어가는 효과입니다.
  if (biteAge < 180) {
    const swallow = biteAge / 180;
    ctx.save();
    ctx.globalAlpha = 1 - swallow;
    ctx.fillStyle = "#4ade80";
    const morselWidth = 14 * (1 - swallow);
    ctx.fillRect(14 - morselWidth / 2, -9 + swallow * 16, morselWidth, 5 * (1 - swallow));
    ctx.restore();
  }
  if (biteAge < 420) {
    ctx.save();
    ctx.globalAlpha = 1 - biteProgress;
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 5; i++) {
      const angle = Math.PI + (i / 4) * Math.PI;
      const distance = 12 + biteProgress * 17;
      const x = 14 + Math.cos(angle) * distance;
      const y = 2 + Math.sin(angle) * distance;
      ctx.beginPath();
      ctx.moveTo(x - 2, y);
      ctx.lineTo(x + 2, y);
      ctx.moveTo(x, y - 2);
      ctx.lineTo(x, y + 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// ===== ⑤ 게임 루프 =====
function gameLoop() {
  const now = performance.now();
  if (clone && now >= clone.expiresAt) clone = null;
  if (gameState === "playing") updateGame(now);

  // 이전 프레임의 그림을 지웁니다.
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (gameState === "start") {
    drawStartScreen();
    requestAnimationFrame(gameLoop);
    return;
  }

  // ===== 3. 그리기: 배경과 물체를 새 위치에 다시 그립니다. =====
  ctx.fillStyle = "#0b1020";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#141c30";
  for (let i = 1; i < laneCount; i += 2) {
    ctx.fillRect(i * laneWidth, 0, laneWidth, canvas.height);
  }

  // 판정 구간 위쪽에 레인별 색을 입힌 판정선을 표시합니다.
  ctx.fillStyle = "#202d47";
  ctx.fillRect(judgmentX, judgmentY, judgmentWidth, judgmentHeight);
  laneColors.forEach((color, lane) => {
    ctx.fillStyle = color;
    ctx.fillRect(lane * laneWidth + 2, judgmentY, laneWidth - 4, 3);
  });

  // 여섯 레인을 나누는 세로선을 그립니다.
  ctx.strokeStyle = "#2d3a55";
  ctx.lineWidth = dividerWidth;
  for (let i = 1; i < laneCount; i++) {
    const x = laneWidth * i;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }

  for (const enemy of enemies) {
    drawNote(enemy);
  }
  drawNoteBursts(now);

  drawPlayer(playerX, playerY, now - lastBiteTime);
  if (clone) {
    drawPlayer(clone.x, clone.y, now - clone.lastBiteTime, true);
  }

  // 다른 물체 위에 점수를 그려서 왼쪽 위에서 확인할 수 있게 합니다.
  ctx.fillStyle = "#f8fafc";
  ctx.font = "24px sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`점수: ${score}`, 10, 10);
  ctx.fillText(`놓친 노트: ${missedCount} / ${maxMisses}`, 10, 42);
  if (gameState === "playing") {
    ctx.fillText(`경과 시간: ${formatElapsedTime(now - gameStartedAt)}`, 10, 74);
    const cooldown = Math.max(0, Math.ceil((nextCloneAt - now) / 1000));
    const cloneStatus = clone
      ? `분신 활동 중 · ${Math.ceil((clone.expiresAt - now) / 1000)}초`
      : cooldown > 0 ? `분신 [T] · ${cooldown}초` : "분신 [T] · 사용 가능";
    ctx.textAlign = "right";
    ctx.font = "18px sans-serif";
    ctx.fillText(cloneStatus, canvas.width - 12, 14);
  }

  if (gameState === "gameOver" || gameState === "gameClear") {
    // 멈춘 게임 화면 위에 결과를 표시합니다.
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "white";
    ctx.font = "40px sans-serif";
    ctx.textAlign = "center";
    const resultMessage = gameState === "gameClear" ? "게임 클리어" : "게임 오버";
    ctx.fillText(resultMessage, canvas.width / 2, canvas.height / 2 - 30);
    ctx.font = "24px sans-serif";
    if (gameState === "gameOver") {
      ctx.fillStyle = "#fde68a";
      ctx.fillText(`최고 기록: ${score}점`, canvas.width / 2, canvas.height / 2 + 25);
    } else {
      ctx.fillText(`최종 점수: ${score}`, canvas.width / 2, canvas.height / 2 + 25);
      ctx.font = "20px sans-serif";
      ctx.fillStyle = "#fde68a";
      ctx.fillText(`최고 점수: ${highScore}`, canvas.width / 2, canvas.height / 2 + 55);
    }
    ctx.font = "20px sans-serif";
    ctx.fillStyle = "white";
    ctx.fillText(`걸린 시간: ${formatElapsedTime(finalElapsedMs)}`, canvas.width / 2, canvas.height / 2 + 85);
  }

  drawDebug();

  // 다음 화면 갱신 시점에 이 함수를 다시 실행하도록 예약합니다.
  requestAnimationFrame(gameLoop);
}

// ===== ⑥ 시동 =====
canvas.width = screenWidth;
canvas.height = screenHeight;
resetNotes();

// 첫 프레임을 예약해서 게임 루프를 시작합니다.
requestAnimationFrame(gameLoop);
