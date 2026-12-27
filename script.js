// ===== 圖片網址貼在引號裡；留空或載入失敗時顯示表情符號 =====
const IMAGES = {
  player: "",      // 接東西的籃子
  food1: "",       // 雞排
  food2: "",       // 珍奶
  food3: "",       // 丸子
  bomb: "",
  background: ""
};
const EMOJI = { player:"🧺", food1:"🍗", food2:"🧋", food3:"🍡", bomb:"💣",
  magnet:"🧲", shield:"🛡️", slow:"🐢", heart:"❤️" };
const MODES = { easy:{speed:130, gap:.9, bomb:.15}, normal:{speed:180, gap:.7, bomb:.25}, hard:{speed:250, gap:.5, bomb:.35} };
const ACHIEVEMENTS = { combo:"連擊高手：連接 10 個", level:"夜市常客：到達第 5 關", score:"大胃王：得到 500 分", shield:"有驚無險：用護盾擋炸彈" };

const $ = id => document.getElementById(id);
const canvas = $("game"), ctx = canvas.getContext("2d");
const imgs = {};
for (const [key, src] of Object.entries(IMAGES)) {
  if (!src) continue;
  const img = new Image();
  img.onload = () => imgs[key] = img;
  img.src = src;
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

let W, H, mode = "normal", state = "menu", muted = false, audio;
let player, items, particles, score, level, lives, combo, fx, timer, shake, last;
let unlocked = load("achv", []);
const keys = {};

function resize() {
  const r = canvas.getBoundingClientRect();
  W = r.width; H = r.height;
  canvas.width = W * devicePixelRatio;
  canvas.height = H * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  if (player) player.x = Math.min(player.x, W);
}

function beep(freq, dur = .1, type = "square") {
  if (muted || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(.08, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.classList.remove("show");
  void t.offsetWidth; // 重新觸發動畫
  t.classList.add("show");
}

function unlock(id) {
  if (unlocked.includes(id)) return;
  unlocked.push(id);
  save("achv", unlocked);
  toast("🏆 " + ACHIEVEMENTS[id].split("：")[0]);
}

function renderMenu() {
  $("best").textContent = load("best-" + mode, 0);
  $("achievements").innerHTML = Object.entries(ACHIEVEMENTS)
    .map(([id, text]) => `<li class="${unlocked.includes(id) ? "done" : ""}">🏆 ${text}</li>`).join("");
}

function updateHud() {
  $("score").textContent = score;
  $("level").textContent = level;
  $("lives").textContent = "❤️".repeat(lives) + (fx.shield ? "🛡️" : "");
}

function start() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  $("menu").hidden = true;
  $("startBtn").blur();
  resize();
  player = { x: W / 2 };
  items = []; particles = [];
  score = combo = timer = shake = 0;
  level = 1; lives = 3;
  fx = { magnet: 0, slow: 0, shield: false };
  state = "play";
  updateHud();
  toast("開始！");
}

function pause() {
  if (state === "play") {
    state = "pause";
    $("menu").hidden = false;
    $("message").textContent = "暫停中";
    $("startBtn").textContent = "繼續遊戲";
  } else if (state === "pause") {
    state = "play";
    $("menu").hidden = true;
  }
}

function gameOver() {
  state = "over";
  const record = score > load("best-" + mode, 0);
  if (record) save("best-" + mode, score);
  $("message").textContent = `${record ? "🎉 新紀錄！" : "遊戲結束！"}得到 ${score} 分`;
  $("startBtn").textContent = "再玩一次";
  $("menu").hidden = false;
  renderMenu();
}

function spawn() {
  const r = Math.random(), cfg = MODES[mode];
  let type;
  if (r < .08) type = ["magnet", "shield", "slow", "heart"][Math.floor(Math.random() * 4)];
  else if (r < .08 + cfg.bomb) type = "bomb";
  else type = "food" + (1 + Math.floor(Math.random() * 3));
  items.push({ type, x: 25 + Math.random() * (W - 50), y: -30, v: cfg.speed * (.85 + Math.random() * .4) });
}

function burst(x, y, color) {
  for (let i = 0; i < 14; i++)
    particles.push({ x, y, vx: (Math.random() - .5) * 300, vy: -Math.random() * 250, life: .6, color });
}

function catchItem(it) {
  if (it.type === "bomb") {
    combo = 0; shake = .3;
    burst(it.x, it.y, "#e8463c");
    beep(90, .3, "sawtooth");
    navigator.vibrate?.(150);
    if (fx.shield) { fx.shield = false; unlock("shield"); }
    else lives--;
  } else if (it.type.startsWith("food")) {
    combo++;
    const points = 10 * Math.min(5, 1 + Math.floor(combo / 5)); // 每 5 連擊加倍率
    score += points;
    burst(it.x, it.y, "#ffb627");
    beep(440 + Math.min(combo, 20) * 30);
    if (combo % 5 === 0) toast(`${combo} 連擊！`);
    if (combo >= 10) unlock("combo");
    if (score >= 500) unlock("score");
    const next = 1 + Math.floor(score / 150);
    if (next > level) {
      level = next; toast(`第 ${level} 關`); beep(880, .3, "triangle");
      if (level >= 5) unlock("level");
    }
  } else {
    if (it.type === "magnet") fx.magnet = 6;
    if (it.type === "slow") fx.slow = 5;
    if (it.type === "shield") fx.shield = true;
    if (it.type === "heart") lives = Math.min(5, lives + 1);
    toast(EMOJI[it.type] + " 道具！");
    beep(660, .25, "sine");
  }
  updateHud();
  if (lives <= 0) gameOver();
}

function update(dt) {
  const dir = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0);
  player.x = Math.max(30, Math.min(W - 30, player.x + dir * Math.max(450, W) * dt));
  fx.magnet = Math.max(0, fx.magnet - dt);
  fx.slow = Math.max(0, fx.slow - dt);
  shake = Math.max(0, shake - dt);

  const slow = fx.slow ? .5 : 1;
  timer += dt * slow;
  if (timer > Math.max(.25, MODES[mode].gap - level * .03)) { timer = 0; spawn(); }

  const py = H - 45;
  for (const it of items) {
    it.y += it.v * (1 + (level - 1) * .1) * slow * dt;
    if (fx.magnet && it.type.startsWith("food")) it.x += (player.x - it.x) * 3 * dt;
    if (Math.abs(it.x - player.x) < 45 && Math.abs(it.y - py) < 30) {
      it.gone = true;
      catchItem(it);
      if (state !== "play") return;
    } else if (it.y > H + 30) {
      it.gone = true;
      if (it.type.startsWith("food")) combo = 0; // 漏接就中斷連擊
    }
  }
  items = items.filter(it => !it.gone);
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.life -= dt;
  }
  particles = particles.filter(p => p.life > 0);
}

function sprite(key, x, y, size) {
  if (imgs[key]) ctx.drawImage(imgs[key], x - size / 2, y - size / 2, size, size);
  else {
    ctx.font = `${size * .85}px sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff";
    ctx.fillText(EMOJI[key], x, y);
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (imgs.background) ctx.drawImage(imgs.background, 0, 0, W, H);
  if (shake) ctx.translate((Math.random() - .5) * 14, (Math.random() - .5) * 14);
  for (const it of items) sprite(it.type, it.x, it.y, 50);
  sprite("player", player.x, H - 45, 75);
  if (fx.shield) {
    ctx.strokeStyle = "#7fe0ff"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(player.x, H - 45, 45, 0, Math.PI * 2); ctx.stroke();
  }
  for (const p of particles) { ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 6, 6); }
  ctx.restore();
}

function loop(now) {
  const dt = Math.min((now - (last ?? now)) / 1000, .05);
  last = now;
  if (state === "play") update(dt);
  if (player) draw();
  requestAnimationFrame(loop);
}

function pointer(e) {
  if (state === "play") player.x = e.clientX - canvas.getBoundingClientRect().left;
}
canvas.addEventListener("pointermove", pointer);
canvas.addEventListener("pointerdown", pointer);
addEventListener("keydown", e => {
  keys[e.key] = true;
  if (e.key.toLowerCase() === "p" || e.key === "Escape") pause();
});
addEventListener("keyup", e => keys[e.key] = false);
addEventListener("resize", resize);
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") pause(); });

$("startBtn").onclick = () => state === "pause" ? pause() : start();
$("pauseBtn").onclick = e => { e.currentTarget.blur(); pause(); };
$("muteBtn").onclick = e => { muted = !muted; e.currentTarget.textContent = muted ? "🔇" : "🔊"; };
document.querySelectorAll("#modes button").forEach(btn => btn.onclick = () => {
  if (state === "pause") { // 換難度就重新開始
    state = "over";
    $("startBtn").textContent = "開始遊戲";
    $("message").textContent = "難度已更換，按「開始遊戲」重新挑戰。";
  }
  mode = btn.dataset.mode;
  document.querySelectorAll("#modes button").forEach(b => b.classList.toggle("on", b === btn));
  renderMenu();
});

renderMenu();
resize();
requestAnimationFrame(loop);
