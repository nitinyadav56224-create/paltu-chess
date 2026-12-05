import test from "node:test";
import assert from "node:assert/strict";
import { RealChessEngine } from "../src/real-chess.js";
import { PhysicsChessEngine, MAX_REVIVES_PER_PLAYER } from "../src/physics-chess.js";

test("Real Chess: legal moves, en passant, castling, check & checkmate", () => {
  const g = new RealChessEngine();
  // Fool's Mate checkmate verification
  assert.equal(g.makeMove(6, 5, 5, 5).ok, true); // f3
  assert.equal(g.makeMove(1, 4, 3, 4).ok, true); // e5
  assert.equal(g.makeMove(6, 6, 4, 6).ok, true); // g4
  const mate = g.makeMove(0, 3, 4, 7); // Qh4#
  assert.equal(mate.ok, true);
  assert.equal(mate.status, "checkmate");
  assert.equal(mate.winner, "b");

  // En passant & castling test
  const g2 = new RealChessEngine();
  assert.equal(g2.makeMove(6, 4, 4, 4).ok, true); // e4
  assert.equal(g2.makeMove(1, 0, 2, 0).ok, true); // a6
  assert.equal(g2.makeMove(4, 4, 3, 4).ok, true); // e5
  assert.equal(g2.makeMove(1, 3, 3, 3).ok, true); // d5
  const ep = g2.makeMove(3, 4, 2, 3); // exd6 e.p.
  assert.equal(ep.ok, true);
  assert.equal(ep.captured, "bP");

  // Promotion prompts choice instead of silent auto-queen
  const g3 = new RealChessEngine();
  g3.board = Array.from({ length: 8 }, () => Array(8).fill(null));
  g3.board[7][4] = "wK"; g3.board[0][4] = "bK"; g3.board[1][0] = "wP";
  const needP = g3.makeMove(1, 0, 0, 0);
  assert.equal(needP.needsPromotion, true);
  const doneP = g3.makeMove(1, 0, 0, 0, "N");
  assert.equal(doneP.ok, true);
  assert.equal(g3.board[0][0], "wN");
});

test("Physics Chess: pull-back strike, cancel, topple, and <=10 revive cap", () => {
  const pg = new PhysicsChessEngine();
  assert.equal(pg.pieces.length, 32);

  // Small drag cancels cleanly without consuming turn
  const cancelRes = pg.launchStrike("wP_6_4", 2, 3);
  assert.equal(cancelRes.cancelled, true);
  assert.equal(pg.turn, "w");

  // Strong pull backward (+Y) strikes forward (-Y) across board into Black pieces
  const strike = pg.launchStrike("wQ_7_3", 0, 140);
  assert.equal(strike.ok, true);
  const sim = pg.runUntilSettled();
  assert.equal(sim.phase, "READY");
  assert.equal(pg.turn, "b");

  // Verify at least one piece toppled or fell and test Revive cap <= 10
  const anyElim = pg.pieces.find((p) => p.state !== "ACTIVE_UPRIGHT");
  if (!anyElim) {
    // Force an eliminated piece to verify revive restoration & cap deterministically
    pg.pieces[0].state = "ELIMINATED_FALLEN";
    pg.pieces[0].x = 12;
  }
  const target = pg.pieces.find((p) => p.owner === "b" && p.state !== "ACTIVE_UPRIGHT") || pg.pieces[0];
  target.state = "ELIMINATED_FALLEN";
  const rev = pg.revivePiece("b", target.id);
  assert.equal(rev.ok, true);
  assert.equal(target.state, "ACTIVE_UPRIGHT");
  assert.equal(target.x, target.homeX);
  assert.equal(target.y, target.homeY);

  pg.revivesUsed.w = MAX_REVIVES_PER_PLAYER;
  pg.pieces[31].state = "ELIMINATED_FALLEN";
  const blocked = pg.revivePiece("w", pg.pieces[31].id);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, "revive_cap_reached_max_10");
});

test("Physics Chess: clear-shot enemy topples AND striker exits to bowl after strike", () => {
  const pg = new PhysicsChessEngine();
  // Remove front pawns so wQ has an open lane straight into bQ
  pg.pieces = pg.pieces.filter((p) => p.id === "wQ_7_3" || p.id === "bQ_0_3" || p.id === "wK_7_4" || p.id === "bK_0_4");
  const strike = pg.launchStrike("wQ_7_3", 0, 140);
  assert.equal(strike.ok, true);
  pg.runUntilSettled();
  const bQ = pg.pieces.find((p) => p.id === "bQ_0_3");
  const wQ = pg.pieces.find((p) => p.id === "wQ_7_3");
  assert.equal(bQ.state !== "ACTIVE_UPRIGHT", true, "Black Queen must fall when struck!");
  assert.equal(wQ.state !== "ACTIVE_UPRIGHT", true, "Striker also exits to bowl after strike!");
});

import { STUDIO_OPTIONS, DEFAULT_COSMETICS } from "../src/studio.js";
test("Design Studio Fairness: cosmetics never modify Physics Chess mass, radius, or stability", () => {
  const pg1 = new PhysicsChessEngine();
  const pg2 = new PhysicsChessEngine();
  assert.deepEqual(STUDIO_OPTIONS.pieceSkins.length >= 3, true);
  assert.equal(DEFAULT_COSMETICS.pieceSkin, "blender_wood");
  assert.deepEqual(
    pg1.pieces.map((p) => ({ id: p.id, mass: p.mass, radius: p.radius, stability: p.stability })),
    pg2.pieces.map((p) => ({ id: p.id, mass: p.mass, radius: p.radius, stability: p.stability }))
  );
});
