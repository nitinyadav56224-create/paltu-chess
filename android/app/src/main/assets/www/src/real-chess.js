// PALTU! Chess Universe — Real Chess Engine (Standard Rules, GDD Section 4)
// Pure ES module: works in browser & Node.js tests. Zero physics/revive mechanics.

export const PIECE_UNICODE = {
  wK: "♔", wQ: "♕", wR: "♖", wB: "♗", wN: "♘", wP: "♙",
  bK: "♚", bQ: "♛", bR: "♜", bB: "♝", bN: "♞", bP: "♟"
};

export function rcToAlg(r, c) {
  return "abcdefgh"[c] + String(8 - r);
}

export function algToRc(sq) {
  const c = "abcdefgh".indexOf(sq[0]);
  const r = 8 - Number(sq[1]);
  return [r, c];
}

export class RealChessEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
    const back = ["R", "N", "B", "Q", "K", "B", "N", "R"];
    for (let c = 0; c < 8; c++) {
      this.board[0][c] = "b" + back[c];
      this.board[1][c] = "bP";
      this.board[6][c] = "wP";
      this.board[7][c] = "w" + back[c];
    }
    this.turn = "w";
    this.castling = { wK: true, wQ: true, bK: true, bQ: true };
    this.enPassant = null; // [r, c] target square
    this.halfmoveClock = 0;
    this.fullmove = 1;
    this.history = [];
    this.captured = { w: [], b: [] };
    this.status = "playing"; // playing | check | checkmate | stalemate | draw_50
    this.winner = null;
  }

  cloneState() {
    return {
      board: this.board.map((row) => [...row]),
      turn: this.turn,
      castling: { ...this.castling },
      enPassant: this.enPassant ? [...this.enPassant] : null,
      halfmoveClock: this.halfmoveClock,
      fullmove: this.fullmove
    };
  }

  restoreState(st) {
    this.board = st.board.map((row) => [...row]);
    this.turn = st.turn;
    this.castling = { ...st.castling };
    this.enPassant = st.enPassant ? [...st.enPassant] : null;
    this.halfmoveClock = st.halfmoveClock;
    this.fullmove = st.fullmove;
  }

  isSquareAttacked(r, c, byColor) {
    const pawnDir = byColor === "w" ? 1 : -1;
    for (const dc of [-1, 1]) {
      const pr = r + pawnDir, pc = c + dc;
      if (pr >= 0 && pr < 8 && pc >= 0 && pc < 8 && this.board[pr][pc] === byColor + "P") return true;
    }
    const knightDeltas = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, dc] of knightDeltas) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && this.board[nr][nc] === byColor + "N") return true;
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const kr = r + dr, kc = c + dc;
        if (kr >= 0 && kr < 8 && kc >= 0 && kc < 8 && this.board[kr][kc] === byColor + "K") return true;
      }
    }
    const orth = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, dc] of orth) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr][nc];
        if (p) {
          if (p === byColor + "R" || p === byColor + "Q") return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }
    const diag = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (const [dr, dc] of diag) {
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = this.board[nr][nc];
        if (p) {
          if (p === byColor + "B" || p === byColor + "Q") return true;
          break;
        }
        nr += dr; nc += dc;
      }
    }
    return false;
  }

  findKing(color) {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (this.board[r][c] === color + "K") return [r, c];
      }
    }
    return null;
  }

  inCheck(color = this.turn) {
    const kp = this.findKing(color);
    if (!kp) return false;
    return this.isSquareAttacked(kp[0], kp[1], color === "w" ? "b" : "w");
  }

  pseudoMoves(r, c) {
    const p = this.board[r][c];
    if (!p) return [];
    const color = p[0], type = p[1], opp = color === "w" ? "b" : "w";
    const moves = [];
    const add = (tr, tc, extra = {}) => moves.push({ from: [r, c], to: [tr, tc], piece: p, ...extra });

    if (type === "P") {
      const dir = color === "w" ? -1 : 1;
      const startRow = color === "w" ? 6 : 1;
      const promoRow = color === "w" ? 0 : 7;
      if (r + dir >= 0 && r + dir < 8 && !this.board[r + dir][c]) {
        add(r + dir, c, { isPromo: r + dir === promoRow });
        if (r === startRow && !this.board[r + 2 * dir][c]) {
          add(r + 2 * dir, c, { doublePush: true });
        }
      }
      for (const dc of [-1, 1]) {
        const nr = r + dir, nc = c + dc;
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
        if (this.board[nr][nc] && this.board[nr][nc][0] === opp) {
          add(nr, nc, { capture: this.board[nr][nc], isPromo: nr === promoRow });
        } else if (this.enPassant && this.enPassant[0] === nr && this.enPassant[1] === nc) {
          add(nr, nc, { isEnPassant: true, capture: this.board[r][nc] });
        }
      }
    } else if (type === "N") {
      for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const t = this.board[nr][nc];
          if (!t || t[0] === opp) add(nr, nc, { capture: t || null });
        }
      }
    } else if (type === "B" || type === "R" || type === "Q") {
      const dirs = [];
      if (type !== "R") dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
      if (type !== "B") dirs.push([-1,0],[1,0],[0,-1],[0,1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr, nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const t = this.board[nr][nc];
          if (!t) add(nr, nc);
          else {
            if (t[0] === opp) add(nr, nc, { capture: t });
            break;
          }
          nr += dr; nc += dc;
        }
      }
    } else if (type === "K") {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const t = this.board[nr][nc];
            if (!t || t[0] === opp) add(nr, nc, { capture: t || null });
          }
        }
      }
      const home = color === "w" ? 7 : 0;
      if (r === home && c === 4 && !this.isSquareAttacked(home, 4, opp)) {
        if (this.castling[color + "K"] && !this.board[home][5] && !this.board[home][6] &&
            this.board[home][7] === color + "R" &&
            !this.isSquareAttacked(home, 5, opp) && !this.isSquareAttacked(home, 6, opp)) {
          add(home, 6, { castle: "K" });
        }
        if (this.castling[color + "Q"] && !this.board[home][3] && !this.board[home][2] && !this.board[home][1] &&
            this.board[home][0] === color + "R" &&
            !this.isSquareAttacked(home, 3, opp) && !this.isSquareAttacked(home, 2, opp)) {
          add(home, 2, { castle: "Q" });
        }
      }
    }
    return moves;
  }

  applyRawMove(mv, promoChoice = "Q") {
    const [r1, c1] = mv.from, [r2, c2] = mv.to;
    const p = this.board[r1][c1];
    const color = p[0], type = p[1];
    let capturedPiece = this.board[r2][c2];

    this.board[r1][c1] = null;
    if (mv.isEnPassant) {
      capturedPiece = this.board[r1][c2];
      this.board[r1][c2] = null;
    }
    if (mv.isPromo) {
      const validPromo = ["Q", "R", "B", "N"].includes(promoChoice) ? promoChoice : "Q";
      this.board[r2][c2] = color + validPromo;
    } else {
      this.board[r2][c2] = p;
    }
    if (mv.castle === "K") {
      this.board[r2][5] = color + "R";
      this.board[r2][7] = null;
    } else if (mv.castle === "Q") {
      this.board[r2][3] = color + "R";
      this.board[r2][0] = null;
    }

    if (type === "K") {
      this.castling[color + "K"] = false;
      this.castling[color + "Q"] = false;
    }
    if (type === "R") {
      if (r1 === 7 && c1 === 7) this.castling.wK = false;
      if (r1 === 7 && c1 === 0) this.castling.wQ = false;
      if (r1 === 0 && c1 === 7) this.castling.bK = false;
      if (r1 === 0 && c1 === 0) this.castling.bQ = false;
    }
    if (capturedPiece === "wR" && r2 === 7 && c2 === 7) this.castling.wK = false;
    if (capturedPiece === "wR" && r2 === 7 && c2 === 0) this.castling.wQ = false;
    if (capturedPiece === "bR" && r2 === 0 && c2 === 7) this.castling.bK = false;
    if (capturedPiece === "bR" && r2 === 0 && c2 === 0) this.castling.bQ = false;

    this.enPassant = mv.doublePush ? [(r1 + r2) / 2, c1] : null;
    this.halfmoveClock = (type === "P" || capturedPiece) ? 0 : this.halfmoveClock + 1;
    if (color === "b") this.fullmove += 1;
    this.turn = color === "w" ? "b" : "w";
    return capturedPiece;
  }

  legalMovesFor(r, c) {
    const p = this.board[r][c];
    if (!p || p[0] !== this.turn) return [];
    const color = p[0];
    const pseudo = this.pseudoMoves(r, c);
    const legal = [];
    for (const mv of pseudo) {
      const snap = this.cloneState();
      this.applyRawMove(mv, "Q");
      if (!this.inCheck(color)) legal.push(mv);
      this.restoreState(snap);
    }
    return legal;
  }

  allLegalMoves(color = this.turn) {
    const savedTurn = this.turn;
    this.turn = color;
    const all = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (this.board[r][c]?.[0] === color) all.push(...this.legalMovesFor(r, c));
      }
    }
    this.turn = savedTurn;
    return all;
  }

  makeMove(r1, c1, r2, c2, promoChoice = null) {
    if (["checkmate", "stalemate", "draw_50"].includes(this.status)) {
      return { ok: false, error: "match_finished" };
    }
    const legal = this.legalMovesFor(r1, c1);
    const mv = legal.find((m) => m.to[0] === r2 && m.to[1] === c2);
    if (!mv) return { ok: false, error: "illegal_move" };
    if (mv.isPromo && !promoChoice) {
      return { ok: false, needsPromotion: true, from: [r1, c1], to: [r2, c2] };
    }
    const cap = this.applyRawMove(mv, promoChoice || "Q");
    if (cap) this.captured[cap[0] === "w" ? "b" : "w"].push(cap);

    const notation = mv.castle === "K" ? "O-O" : mv.castle === "Q" ? "O-O-O" :
      `${mv.piece[1] === "P" ? "" : mv.piece[1]}${cap ? "x" : ""}${rcToAlg(r2, c2)}${mv.isPromo ? "=" + (promoChoice || "Q") : ""}`;

    const nextMoves = this.allLegalMoves(this.turn);
    const chk = this.inCheck(this.turn);
    if (nextMoves.length === 0) {
      this.status = chk ? "checkmate" : "stalemate";
      this.winner = chk ? (this.turn === "w" ? "b" : "w") : "draw";
    } else if (this.halfmoveClock >= 100) {
      this.status = "draw_50";
      this.winner = "draw";
    } else {
      this.status = chk ? "check" : "playing";
    }
    this.history.push({ notation, from: [r1, c1], to: [r2, c2], status: this.status });
    return { ok: true, notation, status: this.status, winner: this.winner, captured: cap };
  }
}
