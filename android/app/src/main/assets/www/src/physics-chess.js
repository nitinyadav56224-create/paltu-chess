// PALTU Chess — Physics Chess Engine
// Pull-back slingshot strike, symmetric topple detection, chain collisions,
// off-board elimination, and strict <=10 Revives per player onto immutable originalSquare.

export const PIECE_STATS = {
  P: { mass: 1.0, radius: 17, stability: 105 },
  N: { mass: 1.35, radius: 19, stability: 125 },
  B: { mass: 1.25, radius: 18, stability: 120 },
  R: { mass: 1.65, radius: 20, stability: 145 },
  Q: { mass: 1.9, radius: 21, stability: 155 },
  K: { mass: 2.1, radius: 22, stability: 170 }
};

export const BOARD_SIZE = 640;
export const SQUARE_SIZE = BOARD_SIZE / 8;
export const MAX_REVIVES_PER_PLAYER = 10;

export class PhysicsChessEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.pieces = [];
    this.turn = "w";
    this.phase = "READY";
    this.revivesUsed = { w: 0, b: 0 };
    this.winner = null;
    this.lastEvents = [];
    this.strikeCount = 0;
    this.strikeHistory = [];
    this.activeStrikerId = null;

    const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
    const add = (owner, type, r, c) => {
      const st = PIECE_STATS[type];
      const cx = c * SQUARE_SIZE + SQUARE_SIZE / 2;
      const cy = r * SQUARE_SIZE + SQUARE_SIZE / 2;
      this.pieces.push({
        id: `${owner}${type}_${r}_${c}`,
        owner,
        type,
        originalRow: r,
        originalCol: c,
        homeX: cx,
        homeY: cy,
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        hitDirX: 1,
        hitDirY: 0,
        mass: st.mass,
        radius: st.radius,
        stability: st.stability,
        tiltDeg: 0,
        state: "ACTIVE_UPRIGHT"
      });
    };

    for (let c = 0; c < 8; c++) {
      add("b", back[c], 0, c);
      add("b", "P", 1, c);
      add("w", "P", 6, c);
      add("w", back[c], 7, c);
    }
  }

  canSelect(pieceId) {
    if (this.phase !== "READY") return false;
    const p = this.pieces.find((x) => x.id === pieceId);
    return Boolean(p && p.owner === this.turn && p.state === "ACTIVE_UPRIGHT");
  }

  computeAimVector(piece, pullDx, pullDy, maxDrag = 140) {
    const dragDist = Math.hypot(pullDx, pullDy);
    if (dragDist < 12) {
      return { valid: false, power: 0, vx: 0, vy: 0, reason: "drag_cancelled_below_threshold" };
    }
    const clamped = Math.min(dragDist, maxDrag);
    const power = clamped / maxDrag;
    const nx = -pullDx / dragDist;
    const ny = -pullDy / dragDist;
    const speed = 320 + power * 1080;
    return {
      valid: true,
      power: Number(power.toFixed(2)),
      dirX: nx,
      dirY: ny,
      vx: nx * speed,
      vy: ny * speed
    };
  }

  launchStrike(pieceId, pullDx, pullDy) {
    if (!this.canSelect(pieceId)) return { ok: false, error: "invalid_turn_or_piece" };
    const p = this.pieces.find((x) => x.id === pieceId);
    const aim = this.computeAimVector(p, pullDx, pullDy);
    if (!aim.valid) {
      return { ok: false, cancelled: true, reason: aim.reason };
    }
    const preSnapshot = this.pieces.map((x) => ({ ...x }));
    this.strikeHistory.push({ turn: this.turn, pieceId, pullDx, pullDy, preSnapshot });
    p.vx = aim.vx;
    p.vy = aim.vy;
    this.activeStrikerId = pieceId;
    this.phase = "SIMULATING";
    this.strikeCount += 1;
    this.lastEvents = [`Strike #${this.strikeCount}: ${p.owner === "w" ? "White" : "Black"} ${p.type} launched (${Math.round(aim.power * 100)}% power)`];
    return { ok: true, power: aim.power };
  }

  step(dt = 1 / 60) {
    if (this.phase !== "SIMULATING") return { settled: true };
    const friction = 0.968;
    const active = this.pieces.filter((p) => p.state === "ACTIVE_UPRIGHT");

    for (const p of active) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= friction;
      p.vy *= friction;
      if (Math.hypot(p.vx, p.vy) < 5) { p.vx = 0; p.vy = 0; }

      if (p.x < 10 || p.x > BOARD_SIZE - 10 || p.y < 10 || p.y > BOARD_SIZE - 10) {
        p.state = "ELIMINATED_EDGE";
        p.vx = 0; p.vy = 0;
        p.tiltDeg = 90;
        this.lastEvents.push(`${p.id} flew off the board!`);
      }
    }

    // Symmetric pairwise collisions: whichever piece gets hit harder (especially enemy piece!) topples!
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (a.state !== "ACTIVE_UPRIGHT") continue;
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (b.state !== "ACTIVE_UPRIGHT") continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist, ny = dy / dist;
          const overlap = minDist - dist;
          a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;

          const preSpeedA = Math.hypot(a.vx, a.vy);
          const preSpeedB = Math.hypot(b.vx, b.vy);
          const dvx = b.vx - a.vx, dvy = b.vy - a.vy;
          const relVel = dvx * nx + dvy * ny;
          if (relVel < 0) {
            const restitution = 0.88;
            const impulseMag = -(1 + restitution) * relVel / (1 / a.mass + 1 / b.mass);
            a.vx -= (impulseMag / a.mass) * nx;
            a.vy -= (impulseMag / a.mass) * ny;
            b.vx += (impulseMag / b.mass) * nx;
            b.vy += (impulseMag / b.mass) * ny;

            // Identify who hit whom: faster pre-impact piece is the hitter, slower is the target!
            const aHitB = preSpeedA >= preSpeedB;
            const hitter = aHitB ? a : b;
            const target = aHitB ? b : a;
            const dirX = aHitB ? nx : -nx;
            const dirY = aHitB ? ny : -ny;

            if (target.owner !== hitter.owner && impulseMag >= 18) {
              target.state = "ELIMINATED_FALLEN";
              target.tiltDeg = 85;
              target.hitDirX = dirX;
              target.hitDirY = dirY;
              target.vx *= 0.25; target.vy *= 0.25;
              this.lastEvents.push(`TIMBER! ${target.id} knocked down!`);
            } else if (target.owner === hitter.owner && impulseMag >= target.stability * 1.45) {
              // Friendly piece only topples on very heavy chain impact (and never the active striker itself lightly)
              if (target.id !== this.activeStrikerId) {
                target.state = "ELIMINATED_FALLEN";
                target.tiltDeg = 85;
                target.hitDirX = dirX;
                target.hitDirY = dirY;
                target.vx *= 0.3; target.vy *= 0.3;
                this.lastEvents.push(`Chain knock! ${target.id} fell!`);
              }
            }
          }
        }
      }
    }

    const moving = this.pieces.some((p) => p.state === "ACTIVE_UPRIGHT" && Math.hypot(p.vx, p.vy) > 5);
    if (!moving) {
      this.finishSimulationTurn();
      return { settled: true };
    }
    return { settled: false };
  }

  runUntilSettled(maxSteps = 450) {
    let steps = 0;
    while (this.phase === "SIMULATING" && steps < maxSteps) {
      this.step(1 / 60);
      steps += 1;
    }
    if (this.phase === "SIMULATING") this.finishSimulationTurn();
    return { steps, events: this.lastEvents, phase: this.phase, winner: this.winner };
  }

  finishSimulationTurn() {
    for (const p of this.pieces) { p.vx = 0; p.vy = 0; }
    if (this.activeStrikerId) {
      const striker = this.pieces.find((p) => p.id === this.activeStrikerId);
      if (striker && striker.state === "ACTIVE_UPRIGHT") {
        striker.state = "ELIMINATED_FALLEN";
        striker.tiltDeg = 85;
        this.lastEvents.push(`${striker.id} exited to bowl after strike!`);
      }
    }
    this.activeStrikerId = null;
    const wAlive = this.pieces.some((p) => p.owner === "w" && p.state === "ACTIVE_UPRIGHT");
    const bAlive = this.pieces.some((p) => p.owner === "b" && p.state === "ACTIVE_UPRIGHT");
    if (!wAlive || !bAlive) {
      this.phase = "FINISHED";
      this.winner = wAlive ? "w" : bAlive ? "b" : "draw";
      return;
    }
    this.phase = "READY";
    this.turn = this.turn === "w" ? "b" : "w";
  }

  revivePiece(owner, pieceId) {
    if (this.phase !== "READY") return { ok: false, error: "wait_for_board_to_settle" };
    if (this.revivesUsed[owner] >= MAX_REVIVES_PER_PLAYER) {
      return { ok: false, error: "revive_cap_reached_max_10" };
    }
    const p = this.pieces.find((x) => x.id === pieceId && x.owner === owner);
    if (!p) return { ok: false, error: "piece_not_found" };
    if (p.state === "ACTIVE_UPRIGHT") return { ok: false, error: "piece_already_upright" };

    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.tiltDeg = 0;
    p.state = "ACTIVE_UPRIGHT";
    this.revivesUsed[owner] += 1;
    this.lastEvents.push(`Revived ${p.id} to original square (${this.revivesUsed[owner]}/${MAX_REVIVES_PER_PLAYER})`);
    return { ok: true, pieceId: p.id, revivesUsed: this.revivesUsed[owner], remaining: MAX_REVIVES_PER_PLAYER - this.revivesUsed[owner] };
  }
}
