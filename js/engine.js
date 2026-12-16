(function (G) {
  'use strict';

  /**
   * Official Pokémon GOITA Game Engine (Japan Goita Association certified rules)
   *
   * Seats:
   *   0 = South (Team 0)
   *   1 = East  (Team 1)
   *   2 = North (Team 0 — partner of Seat 0)
   *   3 = West  (Team 1 — partner of Seat 1)
   * Turn order: Counter-clockwise 0 -> 1 -> 2 -> 3 -> 0
   *
   * Phases:
   *   'five_pidgey' : Waiting for partner of a 5-Pidgey player to decide continue / redeal
   *   'fused'       : Current player (dealer on turn 1, or free-lead winner) must place 1 face-down tile
   *   'attack'      : Current player must place 1 face-up attack tile
   *   'defend'      : Current player may defend against currentAttack or pass
   *   'round_end'   : Round finished (normal win, double-score win, or 6/7/8-Pidgey instant win)
   *   'match_end'   : One team reached targetScore (default 150)
   */
  class GoitaEngine {
    constructor(config = {}) {
      this.targetScore = config.targetScore || 150;
      this.players = config.players || [
        { seat: 0, name: '你', isAI: false, aiLevel: 'normal' },
        { seat: 1, name: '小霞', isAI: true, aiLevel: 'normal' },
        { seat: 2, name: '小剛', isAI: true, aiLevel: 'normal' },
        { seat: 3, name: '小茂', isAI: true, aiLevel: 'normal' }
      ];
      this.teamScores = [0, 0];
      this.roundNumber = 0;
      this.dealer = Math.floor(Math.random() * 4);
      this.roundHistory = [];
      this.state = null;
    }

    static createDeck() {
      const deck = [];
      let uid = 1;
      for (const type of G.TYPE_ORDER) {
        const def = G.PIECE_TYPES[type];
        for (const variant of def.variants) {
          for (let i = 0; i < variant.count; i++) {
            deck.push({
              uid: `t${uid++}`,
              type: def.type,
              variant: variant.id,
              points: def.points,
              order: def.order,
              img: variant.img
            });
          }
        }
      }
      // Fisher-Yates shuffle
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      return deck;
    }

    static sortHand(hand) {
      return hand.sort((a, b) => {
        if (b.order !== a.order) return b.order - a.order;
        if (a.variant !== b.variant) return a.variant < b.variant ? -1 : 1;
        return a.uid < b.uid ? -1 : 1;
      });
    }

    teamOf(seat) {
      return seat % 2; // 0 & 2 -> Team 0; 1 & 3 -> Team 1
    }

    partnerOf(seat) {
      return (seat + 2) % 4;
    }

    startNewRound(isRedeal = false) {
      if (!isRedeal) {
        this.roundNumber += 1;
      }
      const deck = GoitaEngine.createDeck();
      const hands = [[], [], [], []];
      for (let i = 0; i < 32; i++) {
        hands[i % 4].push(deck[i]);
      }
      for (let s = 0; s < 4; s++) {
        GoitaEngine.sortHand(hands[s]);
      }

      this.state = {
        roundNumber: this.roundNumber,
        dealer: this.dealer,
        phase: 'fused',
        currentPlayer: this.dealer,
        hands,
        // Each player's played board: up to 4 pairs: { inner: {tile, faceDown}, outer: tile|null }
        boards: [[], [], [], []],
        currentAttack: null, // { seat, tile, pairIndex }
        passCount: 0,
        passedSeats: [],
        lastAction: null,
        fivePidgeyQueue: [], // Seats with 5 pawns awaiting partner decision
        activeFivePidgey: null, // { ownerSeat, partnerSeat }
        roundResult: null,
        turnSerial: 0
      };

      // Check 8 / 7 / 6 / 5 Pidgey special hands starting from dealer counter-clockwise
      this._checkSpecialInitialHands();
      return this.state;
    }

    _checkSpecialInitialHands() {
      const s = this.state;
      const orderedSeats = [0, 1, 2, 3].map((offset) => (s.dealer + offset) % 4);

      // Priority 1: Instant win hands (8, 7, 6 Pidgey)
      // (Note: there are only 10 Pidgeys total, so at most ONE player can hold >= 6 Pidgeys!)
      for (const seat of orderedSeats) {
        const hand = s.hands[seat];
        const pawns = hand.filter((t) => t.type === 'pawn');
        if (pawns.length >= 6) {
          this._resolveSpecialPidgeyWin(seat, pawns.length);
          return;
        }
      }

      // Priority 2: 5 Pidgey (五し) — up to 2 players can hold 5 Pidgeys
      const fiveSeats = orderedSeats.filter(
        (seat) => s.hands[seat].filter((t) => t.type === 'pawn').length === 5
      );
      if (fiveSeats.length > 0) {
        s.fivePidgeyQueue = fiveSeats;
        const ownerSeat = s.fivePidgeyQueue.shift();
        s.phase = 'five_pidgey';
        s.activeFivePidgey = {
          ownerSeat,
          partnerSeat: this.partnerOf(ownerSeat)
        };
        s.currentPlayer = s.activeFivePidgey.partnerSeat;
      }
    }

    _resolveSpecialPidgeyWin(seat, pawnCount) {
      const s = this.state;
      const hand = s.hands[seat];
      const others = hand.filter((t) => t.type !== 'pawn');
      let points = 0;
      let isDouble = false;
      let winningTile = null;

      if (pawnCount === 8) {
        points = 100;
        winningTile = hand[0];
      } else if (pawnCount === 7) {
        winningTile = others[0];
        points = winningTile.points * 2;
        isDouble = true;
      } else if (pawnCount === 6) {
        if (others[0].type === others[1].type) {
          winningTile = others[0];
          points = winningTile.points * 2;
          isDouble = true;
        } else {
          winningTile = others[0].points >= others[1].points ? others[0] : others[1];
          points = winningTile.points;
        }
      }

      this._finishRound({
        winnerSeat: seat,
        winningTeam: this.teamOf(seat),
        points,
        basePoints: isDouble ? points / 2 : points,
        isDouble,
        reason: 'special_pidgey',
        pawnCount,
        winningTile,
        revealedFusedTile: null
      });
    }

    /**
     * Partner responds to a 5-Pidgey declaration.
     * @param {boolean} redeal - true to redeal, false to continue
     */
    resolveFivePidgey(seat, redeal) {
      const s = this.state;
      if (s.phase !== 'five_pidgey' || !s.activeFivePidgey) {
        return { ok: false, error: 'Not in 5-Pidgey phase' };
      }
      if (seat !== s.activeFivePidgey.partnerSeat) {
        return { ok: false, error: 'Only partner can decide' };
      }

      if (redeal) {
        this.startNewRound(true);
        return { ok: true, redealt: true };
      }

      // Check if another player also had 5 Pidgeys
      if (s.fivePidgeyQueue.length > 0) {
        const nextOwner = s.fivePidgeyQueue.shift();
        s.activeFivePidgey = {
          ownerSeat: nextOwner,
          partnerSeat: this.partnerOf(nextOwner)
        };
        s.currentPlayer = s.activeFivePidgey.partnerSeat;
        s.turnSerial += 1;
        return { ok: true, redealt: false, nextFivePidgey: true };
      }

      // Proceed to normal round start
      s.activeFivePidgey = null;
      s.phase = 'fused';
      s.currentPlayer = s.dealer;
      s.turnSerial += 1;
      return { ok: true, redealt: false };
    }

    /**
     * Checks whether a face-up King (Mewtwo/Mew) already exists on the board.
     */
    isKingVisibleOnBoard() {
      const s = this.state;
      for (let seat = 0; seat < 4; seat++) {
        for (const pair of s.boards[seat]) {
          if (pair.inner && !pair.inner.faceDown && pair.inner.tile.type === 'king') {
            return true;
          }
          if (pair.outer && pair.outer.type === 'king') {
            return true;
          }
        }
      }
      return false;
    }

    /**
     * Official Rule: Can `tile` defend against `attackTile`?
     * - Same logical type ALWAYS defends (Mewtwo & Mew match each other).
     * - King (Mewtwo/Mew) can defend against ANY piece EXCEPT 'lance' (Rattata) and 'pawn' (Pidgey).
     */
    canDefendWith(tile, attackTile) {
      if (!tile || !attackTile) return false;
      if (tile.type === attackTile.type) return true;
      if (tile.type === 'king' && attackTile.type !== 'lance' && attackTile.type !== 'pawn') {
        return true;
      }
      return false;
    }

    /**
     * Official Rule: Can `seat` attack with `tile`?
     * - Any non-king piece can always be used to attack.
     * - King (Mewtwo/Mew) can be used to attack ONLY if:
     *   1) A King is already face-up on the board, OR
     *   2) Player currently holds BOTH Kings (2 kings in hand), OR
     *   3) This tile is the player's final (8th / winning) tile (hand.length === 1).
     */
    canAttackWith(seat, tile) {
      if (!tile) return false;
      if (tile.type !== 'king') return true;
      const hand = this.state.hands[seat];
      if (hand.length === 1) return true;
      const kingsInHand = hand.filter((t) => t.type === 'king').length;
      if (kingsInHand >= 2) return true;
      if (this.isKingVisibleOnBoard()) return true;
      return false;
    }

    /**
     * Returns all legal tiles in `seat`'s hand for the current phase.
     */
    getLegalTiles(seat) {
      const s = this.state;
      if (seat !== s.currentPlayer) return [];
      const hand = s.hands[seat];
      if (s.phase === 'fused') {
        return [...hand];
      }
      if (s.phase === 'attack') {
        return hand.filter((t) => this.canAttackWith(seat, t));
      }
      if (s.phase === 'defend') {
        return hand.filter((t) => this.canDefendWith(t, s.currentAttack.tile));
      }
      return [];
    }

    /**
     * Play a tile from `seat`'s hand (handles fused, defend, and attack phases).
     */
    playTile(seat, tileUid) {
      const s = this.state;
      if (seat !== s.currentPlayer) return { ok: false, error: 'Not your turn' };
      const hand = s.hands[seat];
      const idx = hand.findIndex((t) => t.uid === tileUid);
      if (idx === -1) return { ok: false, error: 'Tile not in hand' };
      const tile = hand[idx];

      if (s.phase === 'fused') {
        hand.splice(idx, 1);
        s.boards[seat].push({
          inner: { tile, faceDown: true },
          outer: null
        });
        s.phase = 'attack';
        s.lastAction = { seat, type: 'fused', tile: null };
        s.turnSerial += 1;
        return { ok: true, action: 'fused', tile };
      }

      if (s.phase === 'defend') {
        if (!this.canDefendWith(tile, s.currentAttack.tile)) {
          return { ok: false, error: 'Illegal defense tile' };
        }
        hand.splice(idx, 1);
        s.boards[seat].push({
          inner: { tile, faceDown: false },
          outer: null
        });
        s.currentAttack = null;
        s.passCount = 0;
        s.passedSeats = [];
        s.phase = 'attack';
        s.lastAction = { seat, type: 'defend', tile };
        s.turnSerial += 1;
        return { ok: true, action: 'defend', tile };
      }

      if (s.phase === 'attack') {
        if (!this.canAttackWith(seat, tile)) {
          return { ok: false, error: 'Illegal King attack' };
        }
        hand.splice(idx, 1);
        const board = s.boards[seat];
        const pair = board[board.length - 1];
        pair.outer = tile;

        // Check for WIN (hand empty -> 8th tile played!)
        if (hand.length === 0) {
          const isDouble = Boolean(pair.inner && pair.inner.faceDown && pair.inner.tile.type === tile.type);
          const basePoints = tile.points;
          const points = isDouble ? basePoints * 2 : basePoints;

          // Reveal 7th face-down tile if double (and actually all face-down tiles can be revealed at round end)
          s.lastAction = { seat, type: 'win', tile, isDouble };
          this._finishRound({
            winnerSeat: seat,
            winningTeam: this.teamOf(seat),
            points,
            basePoints,
            isDouble,
            reason: 'normal',
            pawnCount: 0,
            winningTile: tile,
            revealedFusedTile: pair.inner.faceDown ? pair.inner.tile : null
          });
          return { ok: true, action: 'win', tile, isDouble };
        }

        // Otherwise set active attack and advance counter-clockwise
        s.currentAttack = {
          seat,
          tile,
          pairIndex: board.length - 1
        };
        s.passCount = 0;
        s.passedSeats = [];
        s.phase = 'defend';
        s.currentPlayer = (seat + 1) % 4;
        s.lastAction = { seat, type: 'attack', tile };
        s.turnSerial += 1;
        return { ok: true, action: 'attack', tile };
      }

      return { ok: false, error: 'Invalid phase for playTile' };
    }

    /**
     * Pass (なし) during the defend phase.
     */
    pass(seat) {
      const s = this.state;
      if (s.phase !== 'defend' || seat !== s.currentPlayer) {
        return { ok: false, error: 'Cannot pass now' };
      }

      s.passCount += 1;
      s.passedSeats.push(seat);
      s.lastAction = { seat, type: 'pass', tile: null };
      s.turnSerial += 1;

      if (s.passCount >= 3) {
        // Everyone passed! Last attacker gets Free Lead (伏せ -> 攻め)
        const attackerSeat = s.currentAttack.seat;
        s.currentAttack = null;
        s.passCount = 0;
        s.passedSeats = [];
        s.phase = 'fused';
        s.currentPlayer = attackerSeat;
        s.lastAction = { seat, type: 'pass_to_free_lead', nextSeat: attackerSeat };
        return { ok: true, action: 'pass', freeLeadSeat: attackerSeat };
      }

      s.currentPlayer = (seat + 1) % 4;
      return { ok: true, action: 'pass', freeLeadSeat: null };
    }

    _finishRound(result) {
      const s = this.state;
      this.teamScores[result.winningTeam] += result.points;
      this.dealer = result.winnerSeat; // Official rule: winner becomes next dealer (親)

      const matchWinner =
        this.teamScores[0] >= this.targetScore
          ? 0
          : this.teamScores[1] >= this.targetScore
          ? 1
          : null;

      result.teamScoresAfter = [...this.teamScores];
      result.matchWinner = matchWinner;
      s.roundResult = result;
      s.phase = matchWinner !== null ? 'match_end' : 'round_end';
      s.currentAttack = null;
      s.turnSerial += 1;

      this.roundHistory.push({
        round: this.roundNumber,
        winnerSeat: result.winnerSeat,
        winningTeam: result.winningTeam,
        points: result.points,
        isDouble: result.isDouble,
        reason: result.reason,
        winningTile: result.winningTile
      });
    }

    /**
     * Count visible tiles (face-up on boards + optionally viewer's own hand + viewer's own face-down tiles).
     */
    getUnseenCounts(viewerSeat = null) {
      const s = this.state;
      const seen = {};
      for (const t of G.TYPE_ORDER) seen[t] = 0;

      for (let seat = 0; seat < 4; seat++) {
        for (const pair of s.boards[seat]) {
          if (pair.inner) {
            if (!pair.inner.faceDown || seat === viewerSeat) {
              seen[pair.inner.tile.type] += 1;
            }
          }
          if (pair.outer) {
            seen[pair.outer.type] += 1;
          }
        }
      }
      if (viewerSeat !== null && s.hands[viewerSeat]) {
        for (const tile of s.hands[viewerSeat]) {
          seen[tile.type] += 1;
        }
      }

      const unseen = {};
      for (const t of G.TYPE_ORDER) {
        unseen[t] = Math.max(0, G.PIECE_TYPES[t].count - seen[t]);
      }
      return unseen;
    }

    /**
     * Export a sanitized snapshot for a specific viewer seat (used by Online multiplayer & UI).
     * Never leaks other players' hidden hands or hidden face-down tiles until round_end/match_end.
     */
    getViewForSeat(viewerSeat) {
      const s = this.state;
      const revealAll = s.phase === 'round_end' || s.phase === 'match_end';

      const hands = s.hands.map((hand, seat) => {
        if (revealAll || seat === viewerSeat) {
          return hand.map((t) => ({ ...t }));
        }
        // Special case: during five_pidgey declaration, official rule reveals the 5 Pidgeys only
        if (s.phase === 'five_pidgey' && s.activeFivePidgey && seat === s.activeFivePidgey.ownerSeat) {
          let revealedPawns = 0;
          return hand.map((t) => {
            if (t.type === 'pawn' && revealedPawns < 5) {
              revealedPawns++;
              return { ...t };
            }
            return { hidden: true };
          });
        }
        return hand.map(() => ({ hidden: true }));
      });

      const boards = s.boards.map((board, seat) =>
        board.map((pair) => ({
          inner: pair.inner
            ? {
                faceDown: pair.inner.faceDown,
                tile: revealAll || !pair.inner.faceDown || seat === viewerSeat
                  ? { ...pair.inner.tile }
                  : null
              }
            : null,
          outer: pair.outer ? { ...pair.outer } : null
        }))
      );

      return {
        targetScore: this.targetScore,
        players: this.players.map((p) => ({ ...p })),
        teamScores: [...this.teamScores],
        roundNumber: this.roundNumber,
        roundHistory: this.roundHistory.slice(-10),
        dealer: s.dealer,
        phase: s.phase,
        currentPlayer: s.currentPlayer,
        hands,
        boards,
        currentAttack: s.currentAttack ? { ...s.currentAttack } : null,
        passCount: s.passCount,
        passedSeats: [...s.passedSeats],
        lastAction: s.lastAction ? { ...s.lastAction } : null,
        activeFivePidgey: s.activeFivePidgey ? { ...s.activeFivePidgey } : null,
        roundResult: s.roundResult ? { ...s.roundResult } : null,
        turnSerial: s.turnSerial,
        legalTileUids:
          viewerSeat === s.currentPlayer
            ? this.getLegalTiles(viewerSeat).map((t) => t.uid)
            : [],
        kingVisibleOnBoard: this.isKingVisibleOnBoard(),
        unseenCounts: this.getUnseenCounts(viewerSeat)
      };
    }
  }

  G.GoitaEngine = GoitaEngine;
})(window.Goita = window.Goita || {});
