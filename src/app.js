import { OnlineRoomClient } from "./net-multiplayer.js";

// PWA Install & Service Worker
let deferredPrompt = null;
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
});
import { RealChessEngine, PIECE_UNICODE } from "./real-chess.js";
import { PhysicsChessEngine, BOARD_SIZE, SQUARE_SIZE, MAX_REVIVES_PER_PLAYER } from "./physics-chess.js";
import { Paltu3DRenderer } from "./renderer3d.js";
import { sfx } from "./audio.js";
import { STUDIO_OPTIONS, loadCosmetics, saveCosmetics, loadPresets, savePreset } from "./studio.js";

const I18N = {
  en: {
    subtitle: "Two Worlds. One 3D Chess Universe — Cross-Platform Play",
    realTitle: "Real Chess 3D", realDesc: "Classic board & full rules: castling, en passant, promotion choice, checkmate & replay. Drag to orbit 3D!",
    physTitle: "PALTU Chess 3D", physDesc: "Flick 3D pieces to smash & knock opponents straight into their Box! Realistic 3D orbit, 10 revives & recording.",
    playReal: "Play Real Chess", playPhys: "Play PALTU Chess", back: "← Modes",
    whiteTurn: "White's Turn", blackTurn: "Black's Turn", reset: "New", flip: "Flip",
    physHint: "Drag your upright piece backward to flick & strike! Drag empty space to orbit 3D view.",
    reviveTitle: "📦 White & Black Boxes / Revive (max 10)"
  },
  hi: {
    subtitle: "Two Worlds. One 3D Chess Universe — Cross-Platform Play",
    realTitle: "Real Chess 3D (असली शतरंज)", realDesc: "3D बोर्ड + असली नियम: कैसलिंग, एन-पासां, प्रमोशन, चेकमेट। खाली जगह से 3D घुमाएं!",
    physTitle: "PALTU Chess 3D (पालतू शतरंज)", physDesc: "गोटी खींचकर मारो — गिरते ही बोर्ड से हटकर साइड कटोरे में जाएगी! स्मूथ 3D ऑर्बिट + 10 रिवाइव + रिकॉर्डिंग।",
    playReal: "Real Chess खेलें", playPhys: "PALTU Chess खेलें", back: "← मोड",
    whiteTurn: "सफ़ेद की चाल", blackTurn: "काले की चाल", reset: "नया", flip: "पलटें",
    physHint: "अपनी गोटी पीछे खींचकर मारें! खाली बोर्ड पर उंगली/माउस से 3D व्यू घुमाएं।",
    reviveTitle: "📦 दोनों टीमों के बॉक्स / Revive (10 तक)"
  }
};

let lang = "en";
let activeMode = "home";
let use3D = true;
const realGame = new RealChessEngine();
const physGame = new PhysicsChessEngine();

let cosmetics = loadCosmetics();
let hero3D = null;
let studio3D = null;
let real3D = null;
let phys3D = null;
let realSelected = null;
let realFlipped = false;
let orbitLocked = false;
let camPreset = "classic";
let vsBotMode = true;
let botTimer = null;
let pendingPromo = null;
let dragState = null;
let animHandle = null;
let realDownPt = null;

let recorder = null;
let recordedChunks = [];

const $ = (id) => document.getElementById(id);
function t(k) { return I18N[lang][k] || k; }


async function initShowcase3D(hostId, refSetter) {
  const host = $(hostId);
  if (!host) return;
  const r = new Paltu3DRenderer(host);
  const ok = await r.init();
  if (ok) {
    r.autoRotate = true;
    r.applyCosmetics(cosmetics);
    r.syncRealBoard(realGame.board, null, []);
    refSetter(r);
  }
}



function syncOrbitUI() {
  const txt = orbitLocked ? "🔒 Orbit: LOCK" : "🔄 Orbit: ON";
  for (const id of ["btn-real-orbit", "btn-phys-orbit", "btn-fs-real-orbit", "btn-fs-phys-orbit"]) {
    const el = $(id);
    if (el) {
      el.textContent = txt;
      el.classList.toggle("orbit-locked", orbitLocked);
    }
  }
  real3D?.setOrbitEnabled(!orbitLocked);
  phys3D?.setOrbitEnabled(!orbitLocked);
}


function syncPlayerButtons() {
  const on = cosmetics.playerMode !== "none" && cosmetics.tableProp !== "minimal";
  const txt = on ? "👤 Players: ON" : "👤 Players: OFF";
  for (const id of ["btn-real-players", "btn-phys-players"]) {
    const el = $(id);
    if (el) el.textContent = txt;
  }
}
function applyCosmeticsEverywhere() {
  saveCosmetics(cosmetics);
  real3D?.applyCosmetics(cosmetics);
  phys3D?.applyCosmetics(cosmetics);
  hero3D?.applyCosmetics(cosmetics); hero3D?.syncRealBoard(realGame.board, null, []);
  studio3D?.applyCosmetics(cosmetics); studio3D?.syncRealBoard(realGame.board, null, []);
}
function togglePlayersVisibility() {
  if (cosmetics.tableProp === "minimal") {
    cosmetics = saveCosmetics({ ...cosmetics, tableProp: "lounge", playerMode: "both" });
  } else {
    cosmetics = saveCosmetics({ ...cosmetics, playerMode: cosmetics.playerMode === "none" ? "both" : "none" });
  }
  applyCosmeticsEverywhere();
  syncPlayerButtons();
  renderStudio();
}


const CAM_PRESETS = [
  { id: "classic", label: "Classic" },
  { id: "top", label: "Top-Down" },
  { id: "pov", label: "Player POV" },
  { id: "side", label: "Side Table" }
];
function cycleCameraPreset() {
  const idx = CAM_PRESETS.findIndex((c) => c.id === camPreset);
  const next = CAM_PRESETS[(idx + 1) % CAM_PRESETS.length];
  camPreset = next.id;
  for (const id of ["btn-real-cam", "btn-phys-cam", "btn-fs-real-cam", "btn-fs-phys-cam"]) {
    const el = $(id);
    if (el) el.textContent = `🎥 ${next.label}`;
  }
  real3D?.setCameraPreset(camPreset, realFlipped);
  phys3D?.setCameraPreset(camPreset, false);
}

const roomClient = new OnlineRoomClient(
  (msg) => {
    if (msg.kind === "REAL_MOVE") {
      if (use3D && real3D?.ready) real3D.triggerPlayerReach(realGame.turn, msg.to[1] - 3.5, msg.to[0] - 3.5);
      const res = realGame.makeMove(msg.from[0], msg.from[1], msg.to[0], msg.to[1], msg.promo || "Q");
      if (res.ok) { sfx.playMove(); renderReal(); }
    } else if (msg.kind === "PHYS_STRIKE") {
      const piece = physGame.pieces.find((p) => p.id === msg.pieceId);
      if (piece && use3D && phys3D?.ready) phys3D.triggerPlayerReach(piece.owner, (piece.x / BOARD_SIZE) * 8 - 4, (piece.y / BOARD_SIZE) * 8 - 4);
      const res = physGame.launchStrike(msg.pieceId, msg.dragX, msg.dragY);
      if (res.ok) { sfx.playStrike(); startPhysicsAnim(); }
    } else if (msg.kind === "PHYS_REVIVE") {
      const rv = physGame.revivePiece(msg.owner, msg.pieceId);
      if (rv.ok) { sfx.playRevive(); renderPhysics(); }
    } else if (msg.kind === "RESET_REAL") {
      realGame.reset(); realSelected = null; renderReal();
    } else if (msg.kind === "RESET_PHYS") {
      physGame.reset(); renderPhysics();
    }
  },
  (statusText) => {
    const el = $("online-status");
    if (el) el.textContent = statusText;
  }
);

function startOnlineRoom(mode, isHost) {
  let code = ($("room-code-input")?.value || "").trim().toUpperCase();
  if (isHost || !code) code = "PALTU-" + Math.floor(1000 + Math.random() * 9000);
  if ($("room-code-input")) $("room-code-input").value = code;
  vsBotMode = false;
  syncBotButtons();
  const role = isHost ? "w" : "b";
  roomClient.connect(code, role);
  $("btn-copy-room")?.classList.remove("hidden");
  $("btn-leave-room")?.classList.remove("hidden");
  if (mode === "real") { realGame.reset(); realFlipped = !isHost; setMode("real"); }
  else { physGame.reset(); setMode("physics"); }
}

function syncBotButtons() {
  const txt = vsBotMode ? "🤖 vs Bot: ON" : "👥 2-Player";
  for (const id of ["btn-real-bot", "btn-phys-bot"]) {
    const el = $(id);
    if (el) el.textContent = txt;
  }
}
function toggleBotMode() {
  vsBotMode = !vsBotMode;
  if (roomClient.connected) return;
  if (botTimer) { clearTimeout(botTimer); botTimer = null; }
  syncBotButtons();
  syncPlayerButtons();
  scheduleBotIfNeeded();
}

const VALS = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 100 };
function pickBestRealBlackMove() {
  const all = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = realGame.board[r][c];
      if (!p || p[0] !== "b") continue;
      for (const mv of realGame.legalMovesFor(r, c)) {
        let score = (Math.random() * 0.25);
        const tgt = realGame.board[mv.to[0]][mv.to[1]];
        if (tgt) score += (VALS[tgt[1]] || 1) * 10;
        const centerDist = Math.abs(mv.to[0] - 3.5) + Math.abs(mv.to[1] - 3.5);
        score += (7 - centerDist) * 0.35;
        if (mv.to[0] === 7 && p[1] === "P") score += 45;
        all.push({ from: [r, c], to: mv.to, score });
      }
    }
  }
  all.sort((a, b) => b.score - a.score);
  return all[0] || null;
}

function runPhysicsBotTurn() {
  if (!vsBotMode || roomClient.connected || physGame.turn !== "b" || physGame.phase !== "READY") return;
  const bAlive = physGame.pieces.filter((p) => p.owner === "b" && p.state === "ACTIVE_UPRIGHT");
  const wAlive = physGame.pieces.filter((p) => p.owner === "w" && p.state === "ACTIVE_UPRIGHT");
  const bFallen = physGame.pieces.filter((p) => p.owner === "b" && p.state !== "ACTIVE_UPRIGHT");
  const bRevivesLeft = MAX_REVIVES_PER_PLAYER - physGame.revivesUsed.b;

  if (bAlive.length <= 5 && bFallen.length > 0 && bRevivesLeft > 0) {
    const bestFallen = [...bFallen].sort((a, b) => (VALS[b.type] || 1) - (VALS[a.type] || 1))[0];
    const rv = physGame.revivePiece("b", bestFallen.id);
    if (rv.ok) {
      sfx.playRevive();
      if (use3D && phys3D?.ready) phys3D.triggerPlayerReach("b", (bestFallen.origX / BOARD_SIZE) * 8 - 4, (bestFallen.origY / BOARD_SIZE) * 8 - 4);
      $("phys-feed").textContent = `Opponent revived ${bestFallen.type}! ♻️`;
      renderPhysics();
      return;
    }
  }

  let bestShot = null;
  for (const s of bAlive) {
    for (const t of wAlive) {
      const dx = t.x - s.x, dy = t.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) continue;
      let blocked = false;
      for (const o of physGame.pieces) {
        if (o.state !== "ACTIVE_UPRIGHT" || o.id === s.id || o.id === t.id) continue;
        const proj = ((o.x - s.x) * dx + (o.y - s.y) * dy) / (dist * dist);
        if (proj > 0.05 && proj < 0.95) {
          const px = s.x + dx * proj, py = s.y + dy * proj;
          if (Math.hypot(o.x - px, o.y - py) < s.radius + o.radius + 4) { blocked = true; break; }
        }
      }
      const score = (VALS[t.type] || 1) * 10 - dist * 0.015 + (blocked ? -18 : 12) + Math.random() * 2;
      if (!bestShot || score > bestShot.score) bestShot = { s, t, dx, dy, dist, score };
    }
  }
  if (!bestShot) return;
  const pullDist = Math.min(130, Math.max(70, bestShot.dist * 0.25 + 65));
  const dragX = -(bestShot.dx / bestShot.dist) * pullDist;
  const dragY = -(bestShot.dy / bestShot.dist) * pullDist;
  if (use3D && phys3D?.ready) phys3D.triggerPlayerReach("b", (bestShot.s.x / BOARD_SIZE) * 8 - 4, (bestShot.s.y / BOARD_SIZE) * 8 - 4);
  const res = physGame.launchStrike(bestShot.s.id, dragX, dragY);
  if (res.ok) {
    sfx.playStrike();
    startPhysicsAnim();
  }
}

function scheduleBotIfNeeded() {
  if (!vsBotMode || roomClient.connected) return;
  if (botTimer) clearTimeout(botTimer);
  if (activeMode === "real" && realGame.turn === "b" && realGame.status !== "checkmate" && realGame.status !== "stalemate") {
    botTimer = setTimeout(() => {
      const mv = pickBestRealBlackMove();
      if (!mv) return;
      const res = realGame.makeMove(mv.from[0], mv.from[1], mv.to[0], mv.to[1], "Q");
      if (res.ok) {
        if (res.status === "check" || res.status === "checkmate") sfx.playCheck();
        else if (res.captured) sfx.playCapture();
        else sfx.playMove();
        renderReal();
        if (use3D && real3D?.ready) real3D.triggerPlayerMoveHand("b", mv.from[1] - 3.5, mv.from[0] - 3.5, mv.to[1] - 3.5, mv.to[0] - 3.5, `${mv.to[0]}_${mv.to[1]}`);
      }
    }, 650);
  } else if (activeMode === "physics" && physGame.turn === "b" && physGame.phase === "READY" && !physGame.winner) {
    botTimer = setTimeout(runPhysicsBotTurn, 850);
  }
}

function toggleOrbitLock() {
  orbitLocked = !orbitLocked;
  syncOrbitUI();
  syncBotButtons();
  syncPlayerButtons();
}

function syncFullscreenHUD() {
  const on = document.body.classList.contains("is-fs");
  const onBoard = activeMode === "real" || activeMode === "physics";
  document.body.classList.toggle("fs-board-active", on && onBoard);
  $("btn-fs-global-exit")?.classList.toggle("hidden", !(on && !onBoard));
  $("fs-hud-real")?.classList.toggle("hidden", !(on && activeMode === "real"));
  $("fs-hud-phys")?.classList.toggle("hidden", !(on && activeMode === "physics"));
}
function setFullscreenState(on) {
  document.body.classList.toggle("is-fs", on);
  syncFullscreenHUD();
  setTimeout(() => { real3D?.resize(); phys3D?.resize(); hero3D?.resize(); studio3D?.resize(); }, 80);
}

async function toggleFullscreen() {
  const isNow = document.body.classList.contains("is-fs") || Boolean(document.fullscreenElement);
  if (!isNow) {
    setFullscreenState(true);
    try {
      if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      if (screen.orientation?.unlock) screen.orientation.unlock();
    } catch {}
  } else {
    setFullscreenState(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
    } catch {}
  }
}
document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && document.body.classList.contains("is-fs")) {
    setFullscreenState(false);
  }
});

async function setMode(mode) {
  activeMode = mode;
  for (const v of ["home", "studio", "multi", "academy", "profile", "real", "physics"]) {
    $(`view-${v}`)?.classList.toggle("hidden", mode !== v);
  }
  document.querySelectorAll("[data-nav]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-nav") === mode));
  $("btn-view-mode").classList.toggle("hidden", mode !== "real" && mode !== "physics");
  syncFullscreenHUD();
  if (mode === "home" && !hero3D) initShowcase3D("hero-3d-host", (r) => { hero3D = r; });
  if (mode === "studio") { if (!studio3D) await initShowcase3D("studio-3d-host", (r) => { studio3D = r; }); renderStudio(); }
  if (mode === "profile") renderProfile();

  if (mode === "real") {
    if (use3D) {
      if (!real3D) real3D = new Paltu3DRenderer($("real-3d-host"));
      const ok = await real3D.init();
      if (!ok) use3D = false;
      else real3D.applyCosmetics(cosmetics);
    }
    syncModeSurfaces();
    renderReal();
  }
  if (mode === "physics") {
    if (use3D) {
      if (!phys3D) phys3D = new Paltu3DRenderer($("phys-3d-host"));
      const ok = await phys3D.init();
      if (!ok) use3D = false;
      else phys3D.applyCosmetics(cosmetics);
    }
    syncModeSurfaces();
    renderPhysics();
  }
}

function syncModeSurfaces() {
  $("btn-view-mode").textContent = use3D ? "3D" : "2D";
  $("real-3d-host").classList.toggle("hidden", !use3D);
  $("real-grid").classList.toggle("hidden", use3D);
  $("phys-3d-host").classList.toggle("hidden", !use3D);
  $("phys-canvas").classList.toggle("hidden", use3D);
  if (use3D && real3D?.ready) real3D.resize();
  if (use3D && phys3D?.ready) phys3D.resize();
}


function renderStudio() {
  const mkChips = (elId, items, curVal, key) => {
    const host = $(elId); host.innerHTML = "";
    for (const it of items) {
      const b = document.createElement("button");
      b.className = `chip ${curVal === it.id ? "sel" : ""}`;
      b.textContent = it.name;
      b.addEventListener("click", () => {
        cosmetics[key] = it.id;
        saveCosmetics(cosmetics);
        real3D?.applyCosmetics(cosmetics);
        phys3D?.applyCosmetics(cosmetics);
        hero3D?.applyCosmetics(cosmetics); hero3D?.syncRealBoard(realGame.board, null, []);
        studio3D?.applyCosmetics(cosmetics); studio3D?.syncRealBoard(realGame.board, null, []);
        renderStudio();
      });
      host.appendChild(b);
    }
  };
  mkChips("st-skins", STUDIO_OPTIONS.pieceSkins, cosmetics.pieceSkin, "pieceSkin");
  mkChips("st-base", STUDIO_OPTIONS.baseStyles, cosmetics.baseStyle, "baseStyle");
  mkChips("st-white", STUDIO_OPTIONS.teamColors.w, cosmetics.whiteColor, "whiteColor");
  mkChips("st-black", STUDIO_OPTIONS.teamColors.b, cosmetics.blackColor, "blackColor");
  mkChips("st-board", STUDIO_OPTIONS.boardThemes, cosmetics.boardTheme, "boardTheme");
  mkChips("st-env", STUDIO_OPTIONS.environments, cosmetics.environment, "environment");
  mkChips("st-props", STUDIO_OPTIONS.tableProps, cosmetics.tableProp, "tableProp");
  mkChips("st-player-mode", STUDIO_OPTIONS.playerModes, cosmetics.playerMode || "both", "playerMode");
  mkChips("st-p1-skin", STUDIO_OPTIONS.skinTones, cosmetics.p1Skin || "#e0a982", "p1Skin");
  mkChips("st-p2-skin", STUDIO_OPTIONS.skinTones, cosmetics.p2Skin || "#b87a52", "p2Skin");
  syncPlayerButtons();
  const ph = $("st-presets"); ph.innerHTML = "";
  const presets = loadPresets();
  if (presets.length === 0) ph.innerHTML = '<span class="hint">No presets saved yet.</span>';
  for (const pr of presets) {
    const b = document.createElement("button");
    b.className = "chip";
    b.textContent = pr.name;
    b.addEventListener("click", () => {
      cosmetics = { ...pr.cfg };
      saveCosmetics(cosmetics);
      real3D?.applyCosmetics(cosmetics);
      phys3D?.applyCosmetics(cosmetics);
      renderStudio();
    });
    ph.appendChild(b);
  }
}

function renderProfile() {
  $("stat-real-games").textContent = String(realGame.history.length > 0 ? 1 : 0);
  $("stat-phys-strikes").textContent = String(physGame.strikeCount || 0);
  $("stat-presets").textContent = String(loadPresets().length);
}

function applyLang() {
  $("hero-sub").textContent = t("subtitle");
  $("card-real-title").textContent = t("realTitle");
  $("card-real-desc").textContent = t("realDesc");
  $("card-phys-title").textContent = t("physTitle");
  $("card-phys-desc").textContent = t("physDesc");
  $("btn-play-real").textContent = t("playReal");
  $("btn-play-phys").textContent = t("playPhys");
  
  $("btn-real-reset").textContent = t("reset");
  $("btn-real-flip").textContent = t("flip");
  $("btn-phys-reset").textContent = t("reset");
  $("phys-hint").textContent = t("physHint");
  $("revive-heading").textContent = t("reviveTitle");
  
  if (activeMode === "real") { renderReal(); scheduleBotIfNeeded(); }
  if (activeMode === "physics") { renderPhysics(); scheduleBotIfNeeded(); }
}

function renderReal() {
  const turnLabel = realGame.turn === "w" ? t("whiteTurn") : t("blackTurn");
  let statusExtra = "";
  if (realGame.status === "check") statusExtra = " • CHECK!";
  if (realGame.status === "checkmate") statusExtra = ` • CHECKMATE! ${(realGame.winner === "w" ? "White" : "Black")} Wins 🏆`;
  if (realGame.status === "stalemate") statusExtra = " • STALEMATE";
  $("real-status").textContent = `${turnLabel}${statusExtra}`;

  const legalTargets = realSelected ? realGame.legalMovesFor(realSelected[0], realSelected[1]) : [];
  if (use3D && real3D?.ready) {
    real3D.setCameraOrientation(realFlipped);
    real3D.syncRealBoard(realGame.board, realSelected, legalTargets);
  } else {
    const grid = $("real-grid");
    grid.innerHTML = "";
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const r = realFlipped ? 7 - vr : vr;
        const c = realFlipped ? 7 - vc : vc;
        const sq = document.createElement("div");
        sq.className = `sq ${(r + c) % 2 === 0 ? "light" : "dark"}`;
        if (realSelected && realSelected[0] === r && realSelected[1] === c) sq.classList.add("sel");
        const mv = legalTargets.find((m) => m.to[0] === r && m.to[1] === c);
        if (mv) { sq.classList.add("legal"); if (mv.capture) sq.classList.add("capture-ring"); }
        const p = realGame.board[r][c];
        if (p) {
          const span = document.createElement("span");
          span.className = p[0] === "w" ? "piece-w" : "piece-b";
          span.textContent = PIECE_UNICODE[p];
          sq.appendChild(span);
        }
        sq.addEventListener("click", () => onRealSquareClick(r, c));
        grid.appendChild(sq);
      }
    }
  }
  $("real-moves").textContent = realGame.history.slice(-10).map((h, i) => `${i + 1}. ${h.notation}`).join("  ") || "Tap or click a 3D piece to begin.";
}

function onRealSquareClick(r, c) {
  if (r < 0 || r > 7 || c < 0 || c > 7) return;
  if (roomClient.connected && realGame.turn !== roomClient.role) return;
  if (realSelected) {
    const fromSq = [...realSelected];
    const res = realGame.makeMove(fromSq[0], fromSq[1], r, c);
    if (res.needsPromotion) { pendingPromo = { from: res.from, to: res.to }; $("promo-modal").classList.remove("hidden"); return; }
    if (res.ok) {
      const mover = realGame.turn === "b" ? "w" : "b";
      realSelected = null;
      if (roomClient.connected) roomClient.send({ kind: "REAL_MOVE", from: fromSq, to: [r, c], promo: "Q" });
      if (res.status === "check" || res.status === "checkmate") sfx.playCheck();
      else if (res.captured) sfx.playCapture();
      else sfx.playMove();
      renderReal();
      if (use3D && real3D?.ready) real3D.triggerPlayerMoveHand(mover, fromSq[1] - 3.5, fromSq[0] - 3.5, c - 3.5, r - 3.5, `${r}_${c}`);
      scheduleBotIfNeeded();
      return;
    }
  }
  const p = realGame.board[r][c];
  realSelected = (p && p[0] === realGame.turn) ? [r, c] : null;
  renderReal();
}

function replayRealMatch() {
  if (realGame.history.length === 0) return;
  const savedMoves = realGame.history.map((h) => ({ from: h.from, to: h.to, notation: h.notation }));
  realGame.reset(); realSelected = null; renderReal();
  savedMoves.forEach((m, idx) => {
    setTimeout(() => {
      const promoMatch = m.notation.match(/=([QRBN])/);
      realGame.makeMove(m.from[0], m.from[1], m.to[0], m.to[1], promoMatch ? promoMatch[1] : "Q");
      sfx.playMove(); renderReal();
    }, (idx + 1) * 420);
  });
}

function drawPhysics2D(dragPreview = null) {
  const canvas = $("phys-canvas");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, BOARD_SIZE, BOARD_SIZE);
  const hc = document.body.classList.contains("high-contrast");
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? (hc ? "#ffffff" : "#f5f5f4") : (hc ? "#09090b" : "#1c1917");
      ctx.fillRect(c * SQUARE_SIZE, r * SQUARE_SIZE, SQUARE_SIZE, SQUARE_SIZE);
    }
  }
  // Knocked-down pieces NEVER stay on the 2D board (only upright active pieces!)
  for (const p of physGame.pieces) {
    if (p.state !== "ACTIVE_UPRIGHT") continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = p.owner === "w" ? "#fef3c7" : "#18181b"; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = p.owner === "w" ? "#0284c7" : "#f59e0b"; ctx.stroke();
    ctx.font = `bold ${Math.round(p.radius * 1.35)}px system-ui`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = p.owner === "w" ? "#18181b" : "#fef3c7";
    ctx.fillText(PIECE_UNICODE[p.owner + p.type], 0, 1);
    ctx.restore();
  }
  if (dragPreview) {
    const { piece, curX, curY, aim } = dragPreview;
    ctx.beginPath(); ctx.moveTo(piece.x, piece.y); ctx.lineTo(curX, curY);
    ctx.strokeStyle = "#d6d3d1"; ctx.lineWidth = 3; ctx.stroke();
    if (aim.valid) {
      const len = 40 + aim.power * 150;
      ctx.beginPath(); ctx.moveTo(piece.x, piece.y); ctx.lineTo(piece.x + aim.dirX * len, piece.y + aim.dirY * len);
      ctx.strokeStyle = aim.power > 0.7 ? "#ef4444" : "#22c55e"; ctx.lineWidth = 5; ctx.stroke();
    }
  }
}

function renderPhysics() {
  let dragPreview = null;
  if (dragState) {
    const piece = physGame.pieces.find((x) => x.id === dragState.pieceId);
    if (piece) {
      const aim = physGame.computeAimVector(piece, dragState.curX - piece.x, dragState.curY - piece.y);
      dragPreview = { piece, curX: dragState.curX, curY: dragState.curY, aim };
    }
  }
  if (use3D && phys3D?.ready) phys3D.syncPhysicsBoard(physGame.pieces, dragPreview, BOARD_SIZE);
  else drawPhysics2D(dragPreview);

  const wAlive = physGame.pieces.filter((p) => p.owner === "w" && p.state === "ACTIVE_UPRIGHT").length;
  const bAlive = physGame.pieces.filter((p) => p.owner === "b" && p.state === "ACTIVE_UPRIGHT").length;
  $("phys-status").textContent = physGame.phase === "FINISHED"
    ? `${physGame.winner === "w" ? "White" : "Black"} Wins! 💥 (${wAlive} vs ${bAlive})`
    : `${physGame.turn === "w" ? t("whiteTurn") : t("blackTurn")} • W:${wAlive} vs B:${bAlive}`;
  $("phys-feed").textContent = physGame.lastEvents.slice(-2).join(" • ") || "Ready to flick & strike!";

  const curOwner = physGame.turn;
  const left = MAX_REVIVES_PER_PLAYER - physGame.revivesUsed[curOwner];
  $("revive-count").textContent = `Left: ${left}/${MAX_REVIVES_PER_PLAYER}`;
  const elim = physGame.pieces.filter((p) => p.state !== "ACTIVE_UPRIGHT");
  const list = $("revive-list");
  list.innerHTML = "";
  if (elim.length === 0) {
    list.innerHTML = `<span class="hint">Both boxes are empty — flick to knock down pieces!</span>`;
  } else {
    for (const p of elim) {
      const btn = document.createElement("button");
      btn.className = "revive-chip";
      btn.textContent = `${PIECE_UNICODE[p.owner + p.type]}${p.owner === curOwner ? " ↺" : ""}`;
      btn.disabled = p.owner !== curOwner || left <= 0 || physGame.phase !== "READY";
      btn.title = p.owner === curOwner ? "Tap to Revive onto original square" : "Opponent piece in bowl";
      btn.addEventListener("click", () => {
        const res = physGame.revivePiece(curOwner, p.id);
        if (res.ok) { sfx.playRevive(); renderPhysics(); }
      });
      list.appendChild(btn);
    }
  }
}

function startPhysicsAnim() {
  if (animHandle) cancelAnimationFrame(animHandle);
  let prevFallen = physGame.pieces.filter((p) => p.state !== "ACTIVE_UPRIGHT").length;
  const tick = () => {
    const res = physGame.step(1 / 60);
    const nowFallen = physGame.pieces.filter((p) => p.state !== "ACTIVE_UPRIGHT").length;
    if (nowFallen > prevFallen) { sfx.playTopple(); prevFallen = nowFallen; }
    renderPhysics();
    if (!res.settled && physGame.phase === "SIMULATING") animHandle = requestAnimationFrame(tick);
    else scheduleBotIfNeeded();
  };
  animHandle = requestAnimationFrame(tick);
}

function replayLastPhysicsStrike() {
  const last = physGame.strikeHistory[physGame.strikeHistory.length - 1];
  if (!last || physGame.phase === "SIMULATING") return;
  physGame.pieces = last.preSnapshot.map((x) => ({ ...x }));
  physGame.turn = last.turn;
  physGame.phase = "READY";
  renderPhysics();
  setTimeout(() => {
    const res = physGame.launchStrike(last.pieceId, last.pullDx, last.pullDy);
    if (res.ok) { sfx.playStrike(); startPhysicsAnim(); }
  }, 260);
}

function toggleRecording() {
  const btn = $("btn-phys-rec");
  if (recorder && recorder.state === "recording") {
    recorder.stop(); btn.classList.remove("rec-on"); btn.textContent = "⏺ Rec"; return;
  }
  const canvas = (use3D && phys3D?.ready) ? phys3D.getCanvas() : $("phys-canvas");
  if (!canvas || !canvas.captureStream || typeof MediaRecorder === "undefined") {
    $("phys-feed").textContent = "Recording unsupported here; use ▶ Replay!"; return;
  }
  recordedChunks = [];
  const stream = canvas.captureStream(30);
  recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("video/webm") ? "video/webm" : "" });
  recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) recordedChunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: "video/webm" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `paltu-chess-${Date.now()}.webm`;
    a.click();
    $("phys-feed").textContent = "Gameplay clip saved! 🎬";
  };
  recorder.start();
  btn.classList.add("rec-on"); btn.textContent = "⏹ Stop";
  $("phys-feed").textContent = "Recording 3D gameplay... ⏺";
}

function getPhysicsPoint(ev) {
  if (use3D && phys3D?.ready) {
    const pick = phys3D.pickBoardCoords(ev.clientX, ev.clientY);
    return pick ? { x: pick.px, y: pick.py } : null;
  }
  const canvas = $("phys-canvas");
  const rect = canvas.getBoundingClientRect();
  return { x: ((ev.clientX - rect.left) / rect.width) * BOARD_SIZE, y: ((ev.clientY - rect.top) / rect.height) * BOARD_SIZE };
}

function setupInputs() {
  // Real Chess 3D: drag orbits freely; crisp tap (<= 9px) picks square!
  $("real-3d-host").addEventListener("pointerdown", (ev) => {
    realDownPt = { x: ev.clientX, y: ev.clientY };
  });
  $("real-3d-host").addEventListener("pointerup", (ev) => {
    if (!use3D || !real3D?.ready || !realDownPt) return;
    const dist = Math.hypot(ev.clientX - realDownPt.x, ev.clientY - realDownPt.y);
    realDownPt = null;
    if (dist > 9) return; // user orbited the camera!
    const pick = real3D.pickBoardCoords(ev.clientX, ev.clientY);
    if (pick && pick.r >= 0 && pick.c >= 0) onRealSquareClick(pick.r, pick.c);
  });

  // Physics Chess 3D: touching/clicking your upright piece locks Orbit & enters Aim; dragging elsewhere orbits smoothly!
  const handlePhysDown = (ev) => {
    if (physGame.phase !== "READY") return;
    const pt = getPhysicsPoint(ev);
    if (!pt) return;
    const hit = physGame.pieces.find((p) =>
      p.owner === physGame.turn && p.state === "ACTIVE_UPRIGHT" && Math.hypot(pt.x - p.x, pt.y - p.y) <= p.radius + 18
    );
    if (!hit) {
      if (use3D && phys3D) phys3D.setOrbitEnabled(!orbitLocked);
      return;
    }
    if (use3D && phys3D) phys3D.setOrbitEnabled(false);
    ev.currentTarget.setPointerCapture(ev.pointerId);
    dragState = { pieceId: hit.id, startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y };
    renderPhysics();
  };
  const handlePhysMove = (ev) => {
    if (!dragState) return;
    const pt = getPhysicsPoint(ev);
    if (!pt) return;
    dragState.curX = pt.x; dragState.curY = pt.y;
    renderPhysics();
  };
  const handlePhysUp = () => {
    if (use3D && phys3D) phys3D.setOrbitEnabled(!orbitLocked);
    if (!dragState) return;
    const piece = physGame.pieces.find((x) => x.id === dragState.pieceId);
    const pullDx = dragState.curX - (piece?.x ?? dragState.startX);
    const pullDy = dragState.curY - (piece?.y ?? dragState.startY);
    dragState = null;
    if (!piece) return;
    if (roomClient.connected && physGame.turn !== roomClient.role) { renderPhysics(); return; }
    const res = physGame.launchStrike(piece.id, pullDx, pullDy);
    if (res.ok) {
      if (roomClient.connected) roomClient.send({ kind: "PHYS_STRIKE", pieceId: piece.id, dragX: pullDx, dragY: pullDy });
      if (use3D && phys3D?.ready) phys3D.triggerPlayerReach(piece.owner, (piece.x / BOARD_SIZE) * 8 - 4, (piece.y / BOARD_SIZE) * 8 - 4);
      sfx.playStrike(); startPhysicsAnim();
    }
    else renderPhysics();
  };

  for (const el of [$("phys-3d-host"), $("phys-canvas")]) {
    el.addEventListener("pointerdown", handlePhysDown, { capture: true });
    el.addEventListener("pointermove", handlePhysMove);
    el.addEventListener("pointerup", handlePhysUp);
    el.addEventListener("pointercancel", () => {
      if (use3D && phys3D) phys3D.setOrbitEnabled(!orbitLocked);
      dragState = null; renderPhysics();
    });
  }
}

function bootApp() {
  $("btn-play-real").addEventListener("click", () => setMode("real"));
  document.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => setMode(b.getAttribute("data-nav"))));
  document.querySelectorAll("[data-nav-jump]").forEach((b) => b.addEventListener("click", () => setMode(b.getAttribute("data-nav-jump"))));
  $("btn-multi-real")?.addEventListener("click", () => setMode("real"));
  $("btn-multi-phys")?.addEventListener("click", () => setMode("physics"));
  const syncStudioNow = () => {
    saveCosmetics(cosmetics);
    real3D?.applyCosmetics(cosmetics); phys3D?.applyCosmetics(cosmetics);
    hero3D?.applyCosmetics(cosmetics); hero3D?.syncRealBoard(realGame.board, null, []);
    studio3D?.applyCosmetics(cosmetics); studio3D?.syncRealBoard(realGame.board, null, []);
    renderStudio();
  };
  $("cp-white")?.addEventListener("input", (e) => { cosmetics.whiteColor = "custom"; cosmetics.customWhiteHex = e.target.value; syncStudioNow(); });
  $("cp-black")?.addEventListener("input", (e) => { cosmetics.blackColor = "custom"; cosmetics.customBlackHex = e.target.value; syncStudioNow(); });
  $("cp-light")?.addEventListener("input", (e) => { cosmetics.boardTheme = "custom"; cosmetics.customLight = e.target.value; syncStudioNow(); });
  $("cp-dark")?.addEventListener("input", (e) => { cosmetics.boardTheme = "custom"; cosmetics.customDark = e.target.value; syncStudioNow(); });
  $("cp-env-bg")?.addEventListener("input", (e) => { cosmetics.environment = "custom"; cosmetics.customEnvBg = e.target.value; syncStudioNow(); });
  $("cp-env-floor")?.addEventListener("input", (e) => { cosmetics.environment = "custom"; cosmetics.customEnvFloor = e.target.value; syncStudioNow(); });
  $("cp-rim")?.addEventListener("input", (e) => { cosmetics.boardTheme = "custom"; cosmetics.customRim = e.target.value; syncStudioNow(); });
  $("btn-save-preset")?.addEventListener("click", () => {
    const nm = ($("preset-name").value || "").trim() || `Style ${loadPresets().length + 1}`;
    savePreset(nm, cosmetics);
    $("preset-name").value = "";
    renderStudio();
  });
  $("btn-play-phys").addEventListener("click", () => setMode("physics"));
  
  $("btn-view-mode").addEventListener("click", async () => { use3D = !use3D; await setMode(activeMode); });
  $("btn-real-view").addEventListener("click", () => real3D?.resetCamera(realFlipped));
  $("btn-phys-view").addEventListener("click", () => phys3D?.resetCamera(false));
  $("btn-real-reset").addEventListener("click", () => { realGame.reset(); realSelected = null; renderReal(); });
  $("btn-real-flip").addEventListener("click", () => { realFlipped = !realFlipped; renderReal(); });
  $("btn-real-replay").addEventListener("click", replayRealMatch);
  $("btn-phys-reset").addEventListener("click", () => {
    physGame.reset(); dragState = null;
    phys3D?.bowlTransitions.clear();
    renderPhysics();
  });
  $("btn-phys-replay").addEventListener("click", replayLastPhysicsStrike);
  $("btn-phys-rec").addEventListener("click", toggleRecording);
  
  $("btn-contrast").addEventListener("click", () => {
    document.body.classList.toggle("high-contrast");
    const hc = document.body.classList.contains("high-contrast");
    real3D?.setHighContrast(hc); phys3D?.setHighContrast(hc);
    if (activeMode === "physics" && !use3D) drawPhysics2D();
  });
  $("btn-fullscreen")?.addEventListener("click", toggleFullscreen);
  $("btn-exit-fs-real")?.addEventListener("click", toggleFullscreen);
  $("btn-exit-fs-phys")?.addEventListener("click", toggleFullscreen);
  $("btn-fs-global-exit")?.addEventListener("click", toggleFullscreen);
  $("btn-real-orbit")?.addEventListener("click", toggleOrbitLock);
  $("btn-phys-orbit")?.addEventListener("click", toggleOrbitLock);
  $("btn-real-bot")?.addEventListener("click", toggleBotMode);
  $("btn-phys-bot")?.addEventListener("click", toggleBotMode);
  $("btn-real-players")?.addEventListener("click", togglePlayersVisibility);
  $("btn-phys-players")?.addEventListener("click", togglePlayersVisibility);
  $("btn-real-cam")?.addEventListener("click", cycleCameraPreset);
  $("btn-phys-cam")?.addEventListener("click", cycleCameraPreset);
  $("btn-fs-real-cam")?.addEventListener("click", cycleCameraPreset);
  $("btn-fs-phys-cam")?.addEventListener("click", cycleCameraPreset);
  $("btn-real-zin")?.addEventListener("click", () => real3D?.zoomStep(0.82));
  $("btn-real-zout")?.addEventListener("click", () => real3D?.zoomStep(1.20));
  $("btn-phys-zin")?.addEventListener("click", () => phys3D?.zoomStep(0.82));
  $("btn-phys-zout")?.addEventListener("click", () => phys3D?.zoomStep(1.20));
  $("btn-host-real")?.addEventListener("click", () => startOnlineRoom("real", true));
  $("btn-host-phys")?.addEventListener("click", () => startOnlineRoom("physics", true));
  $("btn-join-real")?.addEventListener("click", () => startOnlineRoom("real", false));
  $("btn-join-phys")?.addEventListener("click", () => startOnlineRoom("physics", false));
  $("btn-copy-room")?.addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}?room=${roomClient.roomCode}&mode=${activeMode === "physics" ? "physics" : "real"}`;
    try { await navigator.clipboard.writeText(url); $("online-status").textContent = `Copied invite link for ${roomClient.roomCode}! Share with your friend.`; } catch {}
  });
  $("btn-leave-room")?.addEventListener("click", () => {
    roomClient.disconnect();
    $("online-status").textContent = "Left online room.";
    $("btn-copy-room")?.classList.add("hidden");
    $("btn-leave-room")?.classList.add("hidden");
  });
  const qp = new URLSearchParams(location.search);
  const autoRoom = qp.get("room");
  if (autoRoom) {
    if ($("room-code-input")) $("room-code-input").value = autoRoom.toUpperCase();
    startOnlineRoom(qp.get("mode") === "physics" ? "physics" : "real", false);
  }
  $("btn-fs-real-orbit")?.addEventListener("click", toggleOrbitLock);
  $("btn-fs-phys-orbit")?.addEventListener("click", toggleOrbitLock);
  $("btn-fs-real-view")?.addEventListener("click", () => real3D?.resetCamera(realFlipped));
  $("btn-fs-phys-view")?.addEventListener("click", () => phys3D?.resetCamera(false));
  window.addEventListener("orientationchange", () => setTimeout(() => { real3D?.resize(); phys3D?.resize(); }, 150));
  $("btn-sound").addEventListener("click", () => {
    sfx.muted = !sfx.muted;
    $("btn-sound").textContent = sfx.muted ? "🔇" : "🔊";
  });
  document.querySelectorAll("[data-promo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!pendingPromo) return;
      const choice = btn.getAttribute("data-promo");
      const { from, to } = pendingPromo;
      pendingPromo = null; $("promo-modal").classList.add("hidden");
      realGame.makeMove(from[0], from[1], to[0], to[1], choice);
      realSelected = null; sfx.playCheck(); renderReal();
    });
  });
  $("btn-install-app")?.addEventListener("click", async () => {
    const hint = $("install-hint");
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      return;
    }
    if (hint) {
      hint.innerHTML = "<strong>Tap Chrome menu (⋮ top-right) → Add to Home screen → Install</strong> (or refresh once so the popup appears).";
      hint.style.color = "#fde68a";
      hint.classList.remove("hidden");
      hint.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });
  window.addEventListener("resize", () => { real3D?.resize(); phys3D?.resize(); hero3D?.resize(); studio3D?.resize(); });
  setupInputs();
  applyLang();
  syncOrbitUI();
  syncBotButtons();
  syncPlayerButtons();
  setMode("home");

}
if (document.readyState === "loading") window.addEventListener("DOMContentLoaded", bootApp); else bootApp();
