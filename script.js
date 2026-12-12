const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("scoreValue");
const levelEl = document.getElementById("levelValue");
const arrowsEl = document.getElementById("arrowsValue");
const highScoreEl = document.getElementById("highScoreValue");
const comboPillEl = document.getElementById("comboPill");
const comboValueEl = document.getElementById("comboValue");
const soundBtn = document.getElementById("soundBtn");

const overlay = document.getElementById("overlay");
const overlayBadge = document.getElementById("overlayBadge");
const overlayTitle = document.getElementById("overlayTitle");
const overlayDesc = document.getElementById("overlayDesc");
const finalStats = document.getElementById("finalStats");
const finalScoreEl = document.getElementById("finalScore");
const finalLevelEl = document.getElementById("finalLevel");
const finalHighScoreEl = document.getElementById("finalHighScore");
const startBtn = document.getElementById("startBtn");

const HIGH_SCORE_KEY = "ormon_kamonchisi_rekord_v1";

let width = 0;
let height = 0;
let groundY = 0;

let state = "menu"; // "menu" | "playing" | "gameover"
let score = 0;
let level = 1;
let arrowsLeft = 12;
let combo = 0;
let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
highScoreEl.textContent = highScore;

let soundEnabled = true;
let audioCtx = null;

const archer = {
  x: 115,
  y: 0,
  angle: -0.45,
  minAngle: -1.25,
  maxAngle: 0.22,
  drawing: false,
  pullPower: 0, // 0..1
  maxPullSpeed: 1.45,
  minLaunchSpeed: 520,
  maxLaunchSpeed: 1180,
  gravity: 690
};

const keys = {
  up: false,
  down: false,
  charging: false
};

let activeArrow = null;
let stuckArrows = [];
let targets = [];
let clouds = [];
let leaves = [];
let popups = [];
let sparkles = [];
let lastTimestamp = 0;

const TARGET_TYPES = {
  bunny: {
    name: "Quvnoq quyon",
    points: 20,
    bonusArrows: 0,
    radius: 22,
    speedRange: [45, 85],
    kind: "bunny"
  },
  squirrel: {
    name: "Chaqqon olmaxon",
    points: 35,
    bonusArrows: 0,
    radius: 20,
    speedRange: [75, 125],
    kind: "squirrel"
  },
  fox: {
    name: "Ayyor tulki",
    points: 50,
    bonusArrows: 0,
    radius: 26,
    speedRange: [60, 105],
    kind: "fox"
  },
  deer: {
    name: "Shoxdor bug'u",
    points: 80,
    bonusArrows: 1,
    radius: 33,
    speedRange: [40, 75],
    kind: "deer"
  },
  goldTarget: {
    name: "Oltin nishon",
    points: 120,
    bonusArrows: 3,
    radius: 24,
    speedRange: [55, 95],
    kind: "goldTarget"
  }
};

function ensureAudio() {
  if (!soundEnabled) return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, type = "sine", volume = 0.08, slideTo = null) {
  const ctxAudio = ensureAudio();
  if (!ctxAudio) return;

  const now = ctxAudio.currentTime;
  const osc = ctxAudio.createOscillator();
  const gain = ctxAudio.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(45, slideTo), now + duration);
  }

  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctxAudio.destination);

  osc.start(now);
  osc.stop(now + duration);
}

function playShootSound(power) {
  const startFreq = 260 + power * 180;
  playTone(startFreq, 0.14, "triangle", 0.08, startFreq * 1.65);
}

function playHitSound(isBonus) {
  playTone(587.33, 0.11, "sine", 0.09, 880);
  if (isBonus) {
    setTimeout(() => playTone(880, 0.16, "triangle", 0.09, 1174.66), 75);
  }
}

function playMissSound() {
  playTone(210, 0.15, "sine", 0.05, 130);
}

function playLevelUpSound() {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    setTimeout(() => playTone(freq, 0.14, "triangle", 0.08), i * 75);
  });
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  groundY = Math.max(260, height - Math.max(78, height * 0.14));
  archer.x = Math.max(78, Math.min(150, width * 0.14));
  archer.y = groundY - 22;
}

function initForestScenery() {
  clouds = Array.from({ length: 5 }, (_, i) => ({
    x: (width / 5) * i + Math.random() * 90,
    y: 42 + Math.random() * 58,
    scale: 0.72 + Math.random() * 0.5,
    speed: 9 + Math.random() * 11
  }));

  leaves = Array.from({ length: 16 }, () => ({
    x: Math.random() * width,
    y: Math.random() * groundY,
    size: 4 + Math.random() * 4,
    speedY: 22 + Math.random() * 26,
    sway: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI * 2,
    color: Math.random() < 0.5 ? "#86efac" : "#fde047"
  }));
}

function addPopup(x, y, text, color = "#ffffff") {
  popups.push({
    x,
    y,
    text,
    color,
    alpha: 1,
    vy: -46
  });
}

function addSparkles(x, y, color = "#fde047") {
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
    const speed = 55 + Math.random() * 95;
    sparkles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: 2.5 + Math.random() * 2.5,
      alpha: 1,
      color
    });
  }
}

function updateComboUI() {
  if (combo >= 2) {
    comboPillEl.classList.remove("hidden");
    comboValueEl.textContent = `x${combo} KOMBO`;
  } else {
    comboPillEl.classList.add("hidden");
  }
}

function spawnTargets(currentLevel) {
  targets = [];
  const count = Math.min(7, 4 + Math.floor((currentLevel + 1) / 2));
  const minX = Math.max(260, width * 0.34);
  const maxX = Math.max(minX + 120, width - 65);

  for (let i = 0; i < count; i++) {
    const roll = Math.random();
    let key = "bunny";
    if (roll < 0.28) key = "bunny";
    else if (roll < 0.52) key = "squirrel";
    else if (roll < 0.74) key = "fox";
    else if (roll < 0.90) key = "deer";
    else key = "goldTarget";

    const spec = TARGET_TYPES[key];
    const isGold = key === "goldTarget";
    const y = isGold
      ? Math.max(120, groundY - 125 - Math.random() * 95)
      : groundY - spec.radius * 0.72;

    const x = minX + ((maxX - minX) / Math.max(1, count - 1)) * i + (Math.random() - 0.5) * 35;
    const dir = Math.random() < 0.5 ? -1 : 1;
    const baseSpeed = spec.speedRange[0] + Math.random() * (spec.speedRange[1] - spec.speedRange[0]);

    targets.push({
      key,
      ...spec,
      x: Math.max(minX, Math.min(maxX, x)),
      y,
      baseY: y,
      vx: dir * baseSpeed * (1 + (currentLevel - 1) * 0.08),
      hopPhase: Math.random() * Math.PI * 2,
      hitAnim: 0
    });
  }
}

function awardScore(basePoints, bonusArrows, x, y, name) {
  combo += 1;
  const multiplier = Math.min(4, 1 + Math.floor((combo - 1) / 2) * 0.5);
  const totalPoints = Math.round(basePoints * multiplier);

  score += totalPoints;
  scoreEl.textContent = score;

  if (bonusArrows > 0) {
    arrowsLeft += bonusArrows;
    arrowsEl.textContent = arrowsLeft;
  }

  if (score > highScore) {
    highScore = score;
    highScoreEl.textContent = highScore;
    localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
  }

  updateComboUI();
  playHitSound(bonusArrows > 0 || multiplier >= 2);
  addSparkles(x, y, bonusArrows > 0 ? "#facc15" : "#86efac");

  const extraText = bonusArrows > 0 ? ` (+${bonusArrows} o'q)` : "";
  const comboText = multiplier > 1 ? ` [x${multiplier}]` : "";
  addPopup(x, y - 14, `${name}: +${totalPoints}${extraText}${comboText}`, bonusArrows > 0 ? "#fde047" : "#ffffff");

  const nextLevel = Math.floor(score / 220) + 1;
  if (nextLevel > level) {
    level = nextLevel;
    levelEl.textContent = level;
    arrowsLeft += 5;
    arrowsEl.textContent = arrowsLeft;
    playLevelUpSound();
    addPopup(width * 0.5, groundY - 170, `BOSQICH ${level}! +5 O'Q`, "#fde047");
    spawnTargets(level);
  }
}

function startGame() {
  ensureAudio();
  score = 0;
  level = 1;
  arrowsLeft = 12;
  combo = 0;
  activeArrow = null;
  stuckArrows = [];
  popups = [];
  sparkles = [];
  archer.drawing = false;
  archer.pullPower = 0;

  scoreEl.textContent = score;
  levelEl.textContent = level;
  arrowsEl.textContent = arrowsLeft;
  updateComboUI();

  spawnTargets(level);
  state = "playing";
  overlay.classList.remove("visible");
  finalStats.classList.add("hidden");
}

function endGame() {
  state = "gameover";
  archer.drawing = false;
  archer.pullPower = 0;

  overlayBadge.textContent = "O'Q TUGADI";
  overlayTitle.textContent = "Ov yakunlandi!";
  overlayDesc.textContent = "Ajoyib kamondoshlik! Yangi rekord o'rnatish uchun yana bir bor sinab ko'ring.";
  finalScoreEl.textContent = score;
  finalLevelEl.textContent = level;
  finalHighScoreEl.textContent = highScore;
  finalStats.classList.remove("hidden");
  startBtn.textContent = "Qayta o'ynash";
  overlay.classList.add("visible");
}

function beginDraw() {
  if (state !== "playing" || activeArrow || arrowsLeft <= 0) return;
  archer.drawing = true;
  archer.pullPower = Math.max(archer.pullPower, 0.15);
}

function releaseArrow() {
  if (!archer.drawing || state !== "playing" || activeArrow || arrowsLeft <= 0) {
    archer.drawing = false;
    archer.pullPower = 0;
    return;
  }

  const power = Math.max(0.22, Math.min(1, archer.pullPower));
  const speed = archer.minLaunchSpeed + (archer.maxLaunchSpeed - archer.minLaunchSpeed) * power;

  const bowTipX = archer.x + Math.cos(archer.angle) * 28;
  const bowTipY = archer.y + Math.sin(archer.angle) * 28;

  activeArrow = {
    x: bowTipX,
    y: bowTipY,
    vx: Math.cos(archer.angle) * speed,
    vy: Math.sin(archer.angle) * speed,
    angle: archer.angle,
    hitAny: false
  };

  arrowsLeft -= 1;
  arrowsEl.textContent = arrowsLeft;
  archer.drawing = false;
  archer.pullPower = 0;

  playShootSound(power);
}

function update(dt) {
  // Bulutlar va barglar
  for (const c of clouds) {
    c.x += c.speed * dt;
    if (c.x - 100 > width) c.x = -100;
  }

  for (const lf of leaves) {
    lf.y += lf.speedY * dt;
    lf.sway += dt * 2.4;
    lf.rot += dt * 2.1;
    lf.x += Math.sin(lf.sway) * 18 * dt;
    if (lf.y > groundY - 6) {
      lf.y = 10;
      lf.x = Math.random() * width;
    }
  }

  // Nishonlar (hayvonlar va oltin nishon)
  for (const t of targets) {
    t.hopPhase += dt * 7;
    t.x += t.vx * dt;

    const minX = Math.max(240, width * 0.32);
    const maxX = Math.max(minX + 100, width - 50);
    if (t.x < minX) {
      t.x = minX;
      t.vx = Math.abs(t.vx);
    } else if (t.x > maxX) {
      t.x = maxX;
      t.vx = -Math.abs(t.vx);
    }

    if (t.kind === "goldTarget") {
      t.y = t.baseY + Math.sin(t.hopPhase * 0.5) * 16;
    } else {
      const hopHeight = t.kind === "bunny" || t.kind === "squirrel" ? 9 : 4;
      t.y = t.baseY - Math.abs(Math.sin(t.hopPhase)) * hopHeight;
    }

    if (t.hitAnim > 0) {
      t.hitAnim = Math.max(0, t.hitAnim - dt * 3);
    }
  }

  // Effektlar va yozuvlar
  for (let i = sparkles.length - 1; i >= 0; i--) {
    const sp = sparkles[i];
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
    sp.vy += 180 * dt;
    sp.alpha -= dt * 1.8;
    if (sp.alpha <= 0) sparkles.splice(i, 1);
  }

  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.y += p.vy * dt;
    p.alpha -= dt * 0.85;
    if (p.alpha <= 0) popups.splice(i, 1);
  }

  if (state !== "playing") return;

  // Klaviatura burchagi va tortish
  const aimRate = 1.25;
  if (keys.up) {
    archer.angle = Math.max(archer.minAngle, archer.angle - aimRate * dt);
  }
  if (keys.down) {
    archer.angle = Math.min(archer.maxAngle, archer.angle + aimRate * dt);
  }

  if (archer.drawing) {
    archer.pullPower = Math.min(1, archer.pullPower + archer.maxPullSpeed * dt);
  }

  // O'q parvozi
  if (activeArrow) {
    activeArrow.vy += archer.gravity * dt;
    activeArrow.x += activeArrow.vx * dt;
    activeArrow.y += activeArrow.vy * dt;
    activeArrow.angle = Math.atan2(activeArrow.vy, activeArrow.vx);

    const tipX = activeArrow.x + Math.cos(activeArrow.angle) * 20;
    const tipY = activeArrow.y + Math.sin(activeArrow.angle) * 20;

    // Nishon bilan to'qnashuv
    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i];
      const dist = Math.hypot(tipX - t.x, tipY - t.y);
      if (dist <= t.radius + 8) {
        activeArrow.hitAny = true;
        awardScore(t.points, t.bonusArrows, t.x, t.y, t.name);
        targets.splice(i, 1);
        activeArrow = null;

        if (targets.length < 3) {
          spawnTargets(level);
        }
        break;
      }
    }

    // Yerga yoki ekran tashqarisiga chiqish
    if (activeArrow && (tipY >= groundY || tipX > width + 40 || tipY > height + 40)) {
      if (tipY >= groundY && tipX > 0 && tipX < width) {
        stuckArrows.push({
          x: tipX,
          y: groundY - 2,
          angle: activeArrow.angle + 0.25
        });
        if (stuckArrows.length > 10) stuckArrows.shift();
      }
      combo = 0;
      updateComboUI();
      playMissSound();
      activeArrow = null;
    }

    // O'qlar tugab, havoda o'q qolmasa
    if (!activeArrow && arrowsLeft <= 0) {
      endGame();
    }
  } else if (arrowsLeft <= 0 && !archer.drawing) {
    endGame();
  }
}

function drawBackground() {
  // Osmon
  const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
  skyGrad.addColorStop(0, "#38bdf8");
  skyGrad.addColorStop(0.65, "#bae6fd");
  skyGrad.addColorStop(1, "#dcfce7");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, groundY);

  // Quyosh
  ctx.fillStyle = "rgba(254, 240, 138, 0.92)";
  ctx.beginPath();
  ctx.arc(width * 0.82, 74, 34, 0, Math.PI * 2);
  ctx.fill();

  // Bulutlar
  for (const c of clouds) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.scale, c.scale);
    ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.arc(18, -6, 26, 0, Math.PI * 2);
    ctx.arc(38, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Uzoqdagi tepaliklar va daraxtlar
  ctx.fillStyle = "#4ade80";
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  for (let x = 0; x <= width + 120; x += 120) {
    ctx.quadraticCurveTo(x + 60, groundY - 75, x + 120, groundY);
  }
  ctx.lineTo(width, groundY);
  ctx.closePath();
  ctx.fill();

  // O'rmon daraxtlari
  const treeSpacing = 150;
  for (let tx = 210; tx < width; tx += treeSpacing) {
    const trunkH = 72;
    ctx.fillStyle = "#78350f";
    ctx.fillRect(tx - 7, groundY - trunkH, 14, trunkH);

    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.arc(tx, groundY - trunkH - 14, 30, 0, Math.PI * 2);
    ctx.arc(tx - 18, groundY - trunkH, 22, 0, Math.PI * 2);
    ctx.arc(tx + 18, groundY - trunkH, 22, 0, Math.PI * 2);
    ctx.fill();
  }

  // To'kilgan barglar
  for (const lf of leaves) {
    ctx.save();
    ctx.translate(lf.x, lf.y);
    ctx.rotate(lf.rot);
    ctx.fillStyle = lf.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, lf.size, lf.size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Maysazor zamin
  const grassGrad = ctx.createLinearGradient(0, groundY, 0, height);
  grassGrad.addColorStop(0, "#22c55e");
  grassGrad.addColorStop(0.25, "#15803d");
  grassGrad.addColorStop(1, "#0b3b1e");
  ctx.fillStyle = grassGrad;
  ctx.fillRect(0, groundY, width, height - groundY);

  // Yerga sanchilgan o'qlar
  for (const sa of stuckArrows) {
    ctx.save();
    ctx.translate(sa.x, sa.y);
    ctx.rotate(sa.angle);
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(4, 0);
    ctx.stroke();
    ctx.restore();
  }
}

function drawTrajectoryPreview() {
  if (state !== "playing" || activeArrow) return;
  const power = archer.drawing ? Math.max(0.22, archer.pullPower) : 0.55;
  const speed = archer.minLaunchSpeed + (archer.maxLaunchSpeed - archer.minLaunchSpeed) * power;

  let simX = archer.x + Math.cos(archer.angle) * 28;
  let simY = archer.y + Math.sin(archer.angle) * 28;
  let simVx = Math.cos(archer.angle) * speed;
  let simVy = Math.sin(archer.angle) * speed;
  const step = 0.045;

  ctx.save();
  for (let i = 1; i <= 11; i++) {
    simVy += archer.gravity * step;
    simX += simVx * step;
    simY += simVy * step;
    if (simY > groundY || simX > width) break;

    ctx.globalAlpha = Math.max(0.12, 0.72 - i * 0.055);
    ctx.fillStyle = archer.drawing ? "#fde047" : "#ffffff";
    ctx.beginPath();
    ctx.arc(simX, simY, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawArcherAndBow() {
  drawTrajectoryPreview();

  ctx.save();
  ctx.translate(archer.x, archer.y);

  // Kamondosh gavdasi (quvnoq o'rmon qo'riqchisi)
  ctx.strokeStyle = "#14532d";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  // Oyoqlar
  ctx.beginPath();
  ctx.moveTo(-4, 4);
  ctx.lineTo(-10, 22);
  ctx.moveTo(4, 4);
  ctx.lineTo(10, 22);
  ctx.stroke();

  // Tana
  ctx.fillStyle = "#16a34a";
  ctx.beginPath();
  ctx.roundRect(-10, -18, 20, 24, 7);
  ctx.fill();

  // Bosh va shlyapa
  ctx.fillStyle = "#fed7aa";
  ctx.beginPath();
  ctx.arc(0, -27, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#15803d";
  ctx.beginPath();
  ctx.moveTo(-14, -31);
  ctx.lineTo(15, -31);
  ctx.lineTo(4, -45);
  ctx.closePath();
  ctx.fill();

  // Kamon va o'q burchagi
  ctx.save();
  ctx.translate(6, -12);
  ctx.rotate(archer.angle);

  const pullOffset = archer.drawing ? archer.pullPower * 16 : 4;

  // Kamon yoy
  ctx.strokeStyle = "#92400e";
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(8, 0, 26, -1.1, 1.1);
  ctx.stroke();

  // Kamon ipi
  ctx.strokeStyle = "#f8fafc";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(19, -23);
  ctx.lineTo(12 - pullOffset, 0);
  ctx.lineTo(19, 23);
  ctx.stroke();

  // Tayyor o'q
  if (!activeArrow && arrowsLeft > 0) {
    const tailX = 12 - pullOffset;
    const tipX = 38 - pullOffset;
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(tailX, 0);
    ctx.lineTo(tipX, 0);
    ctx.stroke();

    // O'q uchi
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(tipX + 7, 0);
    ctx.lineTo(tipX - 2, -4);
    ctx.lineTo(tipX - 2, 4);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  // Tortish kuchi ko'rsatkichi
  if (archer.drawing) {
    const barW = 48;
    const barH = 7;
    const bx = -24;
    const by = -58;
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = archer.pullPower > 0.75 ? "#facc15" : "#4ade80";
    ctx.fillRect(bx, by, barW * archer.pullPower, barH);
  }

  ctx.restore();
}

function drawTarget(t) {
  ctx.save();
  ctx.translate(t.x, t.y);
  const faceLeft = t.vx < 0;
  if (faceLeft && t.kind !== "goldTarget") {
    ctx.scale(-1, 1);
  }

  if (t.kind === "bunny") {
    // Quloqlar
    ctx.fillStyle = "#f8fafc";
    ctx.beginPath();
    ctx.ellipse(-4, -22, 4.5, 13, -0.15, 0, Math.PI * 2);
    ctx.ellipse(4, -22, 4.5, 13, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Tana
    ctx.beginPath();
    ctx.ellipse(0, 2, 18, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dum
    ctx.beginPath();
    ctx.arc(-18, 3, 5, 0, Math.PI * 2);
    ctx.fill();

    // Ko'z
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(8, -2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (t.kind === "squirrel") {
    // Katta dum
    ctx.fillStyle = "#b45309";
    ctx.beginPath();
    ctx.ellipse(-15, -4, 11, 16, -0.4, 0, Math.PI * 2);
    ctx.fill();

    // Tana
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.ellipse(2, 2, 15, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ko'z
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(10, -2, 2.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (t.kind === "fox") {
    // Dum
    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.ellipse(-20, 2, 13, 7, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff7ed";
    ctx.beginPath();
    ctx.arc(-28, 3, 5, 0, Math.PI * 2);
    ctx.fill();

    // Tana
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Quloqlar
    ctx.beginPath();
    ctx.moveTo(10, -8);
    ctx.lineTo(14, -22);
    ctx.lineTo(19, -8);
    ctx.closePath();
    ctx.fill();

    // Ko'z
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(13, -3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (t.kind === "deer") {
    // Shoxlar
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, -14);
    ctx.lineTo(12, -28);
    ctx.lineTo(6, -33);
    ctx.moveTo(12, -23);
    ctx.lineTo(19, -29);
    ctx.stroke();

    // Tana
    ctx.fillStyle = "#a16207";
    ctx.beginPath();
    ctx.ellipse(0, 4, 27, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bosh
    ctx.beginPath();
    ctx.ellipse(20, -6, 10, 8, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Ko'z
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(23, -8, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (t.kind === "goldTarget") {
    // Oltin nishon halqalari
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(0, 0, t.radius * 0.68, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(0, 0, t.radius * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawActiveArrow() {
  if (!activeArrow) return;
  ctx.save();
  ctx.translate(activeArrow.x, activeArrow.y);
  ctx.rotate(activeArrow.angle);

  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(16, 0);
  ctx.stroke();

  // Pat
  ctx.fillStyle = "#fb7185";
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(-29, -5);
  ctx.lineTo(-25, 0);
  ctx.lineTo(-29, 5);
  ctx.closePath();
  ctx.fill();

  // Uchi
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.moveTo(23, 0);
  ctx.lineTo(14, -5);
  ctx.lineTo(14, 5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawEffectsAndPopups() {
  for (const sp of sparkles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, sp.alpha);
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const p of popups) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.font = "800 16px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#071a10";
    ctx.fillText(p.text, p.x + 1.5, p.y + 1.5);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }
}

function render() {
  drawBackground();
  for (const t of targets) {
    drawTarget(t);
  }
  drawArcherAndBow();
  drawActiveArrow();
  drawEffectsAndPopups();
}

function loop(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  update(dt);
  render();

  requestAnimationFrame(loop);
}

function aimTowardPointer(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const dx = px - (archer.x + 6);
  const dy = py - (archer.y - 12);
  const angle = Math.atan2(dy, dx);
  archer.angle = Math.max(archer.minAngle, Math.min(archer.maxAngle, angle));
}

window.addEventListener("resize", () => {
  resizeCanvas();
  initForestScenery();
  if (state === "playing") {
    spawnTargets(level);
  }
});

canvas.addEventListener("pointerdown", (e) => {
  if (state !== "playing") return;
  aimTowardPointer(e.clientX, e.clientY);
  beginDraw();
});

window.addEventListener("pointermove", (e) => {
  if (state !== "playing") return;
  if (archer.drawing || e.pointerType === "mouse") {
    aimTowardPointer(e.clientX, e.clientY);
  }
});

window.addEventListener("pointerup", () => {
  if (archer.drawing) {
    releaseArrow();
  }
});

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
    keys.up = true;
  } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
    keys.down = true;
  } else if (e.key === " ") {
    if (state === "playing") {
      e.preventDefault();
      if (!keys.charging) {
        keys.charging = true;
        beginDraw();
      }
    }
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
    keys.up = false;
  } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
    keys.down = false;
  } else if (e.key === " ") {
    keys.charging = false;
    if (archer.drawing) {
      releaseArrow();
    }
  }
});

soundBtn.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundBtn.textContent = soundEnabled ? "🔊" : "🔇";
  if (soundEnabled) {
    ensureAudio();
    playTone(660, 0.08, "sine", 0.07);
  }
});

startBtn.addEventListener("click", startGame);

resizeCanvas();
initForestScenery();
spawnTargets(1);
requestAnimationFrame(loop);
