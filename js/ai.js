(function (G) {
  'use strict';

  /**
   * Smart 3-Level Pokémon GOITA AI (easy / normal / hard)
   * Understands:
   *  - Double-score (倍付け) setup when holding matching pairs
   *  - Teammate synergy (passing to let teammate win Free Lead when ahead)
   *  - Remaining unseen tile counting (attacking with exhausted types so nobody can block!)
   *  - Preserving King (Mewtwo/Mew) to block high-value opponent attacks or finish for 50/100pt
   *  - 5-Pidgey partner continue vs redeal evaluation
   */
  class GoitaAI {
    static chooseAction(engine, seat, level = 'normal') {
      const s = engine.state;
      if (s.phase === 'five_pidgey') {
        return {
          type: 'five_pidgey',
          redeal: this.decideFivePidgey(engine, seat, level)
        };
      }

      if (s.phase === 'fused') {
        const tile = this.chooseFused(engine, seat, level);
        return { type: 'play', tileUid: tile.uid };
      }

      if (s.phase === 'attack') {
        const tile = this.chooseAttack(engine, seat, level);
        return { type: 'play', tileUid: tile.uid };
      }

      if (s.phase === 'defend') {
        const tile = this.chooseDefend(engine, seat, level);
        if (!tile) return { type: 'pass' };
        return { type: 'play', tileUid: tile.uid };
      }

      return null;
    }

    static decideFivePidgey(engine, seat, level) {
      const hand = engine.state.hands[seat];
      if (level === 'easy') return Math.random() < 0.5;
      // Partner has 5 Pidgeys -> 5 of 10 Pidgeys are in partner's hand.
      // Good to continue if WE have strong high-point pairs or Kings or few Pidgeys.
      const myPawns = hand.filter((t) => t.type === 'pawn').length;
      const myKings = hand.filter((t) => t.type === 'king').length;
      const counts = this._countByType(hand);
      const pairs = Object.values(counts).filter((c) => c >= 2).length;
      // If we also hold >= 3 pawns (8+ pawns on our team!), keep playing for huge pawn control!
      if (myPawns >= 3) return false;
      if (myKings >= 1 && pairs >= 2) return false;
      // Otherwise, 5 pawns in partner hand is weak unless our hand is strong -> redeal!
      return myPawns === 0 && pairs < 2;
    }

    static chooseFused(engine, seat, level) {
      const hand = engine.state.hands[seat];
      const legal = engine.getLegalTiles(seat);
      if (legal.length === 1) return legal[0];

      // Last 2 tiles! Check for Double-Score (倍付け) opportunity!
      if (hand.length === 2) {
        if (hand[0].type === hand[1].type) {
          return hand[0]; // Guaranteed 2x score!
        }
        // Otherwise hide the LOWER-point tile and attack with the HIGHER-point tile!
        return hand[0].points <= hand[1].points ? hand[0] : hand[1];
      }

      if (level === 'easy') {
        return legal[Math.floor(Math.random() * legal.length)];
      }

      const unseen = engine.getUnseenCounts(seat);
      const counts = this._countByType(hand);

      // Score each candidate for placing face-down (higher score = better to hide)
      let bestTile = legal[0];
      let bestScore = -Infinity;

      for (const tile of legal) {
        let score = 0;

        // Avoid hiding a tile that leaves us with an unplayable single King if hand has only 2 tiles (handled above)
        // Prefer hiding single low-value tiles (Pawn, Lance, Knight) rather than pairs or Kings
        if (tile.type === 'pawn') score += 35;
        else if (tile.type === 'lance' || tile.type === 'knight') score += 22;
        else if (tile.type === 'gold' || tile.type === 'silver') score += 10;
        else if (tile.type === 'rook' || tile.type === 'bishop') score -= 12;
        else if (tile.type === 'king') score -= 40;

        // Hard AI: hiding a tile that is a singleton when other copies are unseen denies opponents defense,
        // while keeping pairs (count >= 2) lets us set up a double-score finish!
        if (counts[tile.type] === 2) {
          score -= level === 'hard' ? 25 : 12;
        }
        if (counts[tile.type] === 1 && tile.points >= 30 && unseen[tile.type] === 1 && level === 'hard') {
          // Hiding the 2nd Rook/Bishop traps opponents if they hold the other one? Actually attacking with it is even better if unseen==0!
          score += 5;
        }
        // If we hold 3+ Pawns, hiding 1 Pawn is very safe
        if (tile.type === 'pawn' && counts.pawn >= 3) score += 15;

        // Make sure remaining hand has at least ONE legal attack tile!
        const remaining = hand.filter((t) => t.uid !== tile.uid);
        const canStillAttack = remaining.some(
          (t) => t.type !== 'king' || remaining.length === 1 || remaining.filter((x) => x.type === 'king').length >= 2 || engine.isKingVisibleOnBoard()
        );
        if (!canStillAttack) score -= 9999;

        score += Math.random() * (level === 'hard' ? 3 : 10);
        if (score > bestScore) {
          bestScore = score;
          bestTile = tile;
        }
      }
      return bestTile;
    }

    static chooseAttack(engine, seat, level) {
      const legal = engine.getLegalTiles(seat);
      if (legal.length === 1) return legal[0];

      if (level === 'easy') {
        return legal[Math.floor(Math.random() * legal.length)];
      }

      const hand = engine.state.hands[seat];
      const unseen = engine.getUnseenCounts(seat);
      const counts = this._countByType(hand);
      const partnerSeat = engine.partnerOf(seat);
      const partnerHandLen = engine.state.hands[partnerSeat].length;
      const opp1Len = engine.state.hands[(seat + 1) % 4].length;
      const opp2Len = engine.state.hands[(seat + 3) % 4].length;
      const minOppLen = Math.min(opp1Len, opp2Len);

      let bestTile = legal[0];
      let bestScore = -Infinity;

      for (const tile of legal) {
        let score = 0;
        const remainingUnseen = unseen[tile.type];

        // 1. UNBLOCKABLE ATTACK! If unseen[type] === 0:
        //    - For Pawn or Lance: NOBODY can defend (not even King!). Guaranteed Free Lead!
        //    - For others: ONLY a hidden King can defend!
        if (remainingUnseen === 0) {
          if (tile.type === 'pawn' || tile.type === 'lance') {
            score += 95; // 100% guaranteed Free Lead!
          } else if (unseen.king === 0) {
            score += 90; // 100% guaranteed Free Lead!
          } else {
            score += 55; // Forces opponent to spend a King!
          }
        }

        // 2. If we have a pair (count === 2) and hand is down to 3 tiles, keep the pair for 2x finish if possible!
        if (hand.length === 3 && counts[tile.type] === 2) {
          score -= 50;
        }

        // 3. When holding 2 of a high-value piece (e.g. both Rooks / both Bishops / 2 Golds), attacking with 1
        //    is super safe if remainingUnseen is low (0 or 1)!
        if (counts[tile.type] >= 2 && remainingUnseen <= 1 && hand.length > 3) {
          score += 32;
        }

        // 4. Mid-game strategy: prefer playing low-to-mid tiles that are hard for opponents to match
        if (level === 'hard') {
          score += (4 - Math.min(4, remainingUnseen)) * 14;
          // If opponents are close to winning (<= 2 tiles), play high-block or scarce tiles (avoid feeding common Pawns!)
          if (minOppLen <= 2) {
            score -= remainingUnseen * 12;
            if (tile.type === 'king') score += 25;
          } else if (partnerHandLen <= 2) {
            // Partner is close to winning! Feed something likely to match partner or keep tempo
            score += tile.points * 0.2;
          } else {
            // Early game: keep high-point finishers (40/50pt) for later unless we own both
            if (tile.points >= 40 && counts[tile.type] === 1 && remainingUnseen > 0) {
              score -= 18;
            }
          }
        } else {
          // Normal level
          score += (3 - Math.min(3, remainingUnseen)) * 8;
          if (tile.points >= 40 && hand.length > 3) score -= 12;
        }

        score += Math.random() * (level === 'hard' ? 4 : 14);
        if (score > bestScore) {
          bestScore = score;
          bestTile = tile;
        }
      }
      return bestTile;
    }

    static chooseDefend(engine, seat, level) {
      const legal = engine.getLegalTiles(seat);
      if (legal.length === 0) return null;

      const s = engine.state;
      const hand = s.hands[seat];
      const attack = s.currentAttack;
      const attackerSeat = attack.seat;
      const isPartnerAttack = engine.teamOf(attackerSeat) === engine.teamOf(seat);
      const attackerHandLen = s.hands[attackerSeat].length;
      const nextSeat = (seat + 1) % 4;
      const nextIsOpp = engine.teamOf(nextSeat) !== engine.teamOf(seat);
      const nextOppHandLen = s.hands[nextSeat].length;

      // Pick best defending tile (prefer exact match over spending King!)
      const exactMatch = legal.find((t) => t.type === attack.tile.type);
      const kingMatch = legal.find((t) => t.type === 'king');
      const chosenTile = exactMatch || kingMatch;

      // ALWAYS defend if we can WIN THIS VERY TURN (hand.length === 2)!
      if (hand.length === 2) {
        // Verify after defending with chosenTile, the remaining 1 tile can legally attack (always true since last tile can always attack, even King!)
        return chosenTile;
      }

      if (level === 'easy') {
        if (isPartnerAttack && Math.random() < 0.45) return null;
        return Math.random() < 0.78 ? chosenTile : null;
      }

      // TEAMMATE SYNERGY:
      if (isPartnerAttack) {
        // Partner is attacking!
        // If partner is on 2 tiles (will win if everyone passes!), almost ALWAYS PASS so partner wins!
        if (attackerHandLen === 2) {
          // Only interrupt if next opponent has 2 tiles and might steal it, AND we have a great follow-up
          if (level === 'hard' && nextIsOpp && nextOppHandLen === 2 && hand.length <= 4 && exactMatch) {
            return exactMatch;
          }
          return null;
        }
        // If partner attacked with a high-value or scarce piece, let it pass to give partner a Free Lead!
        const unseen = engine.getUnseenCounts(seat);
        if (!exactMatch && kingMatch) {
          // Never waste our King to block our own partner!
          return null;
        }
        if (attack.tile.points >= 30 || unseen[attack.tile.type] <= 1) {
          if (hand.length >= attackerHandLen) return null;
        }
        // If partner attacked with Pawn/20pt early and we have a strong hand, defending can be fine ~55%
        if (Math.random() < (level === 'hard' ? 0.55 : 0.45)) return null;
        return chosenTile;
      }

      // OPPONENT IS ATTACKING!
      // If opponent only has 2 tiles left, MUST BLOCK if possible!
      if (attackerHandLen === 2) {
        return chosenTile;
      }

      // If we only have King to block:
      if (!exactMatch && kingMatch) {
        // Don't waste King early on a 20pt Knight unless opponent is low on tiles (<= 4)
        if (attack.tile.points <= 20 && attackerHandLen > 4) {
          return level === 'hard' ? null : (Math.random() < 0.2 ? kingMatch : null);
        }
        // Against 30pt/40pt or opponent with <= 4 tiles, blocking with King is strong!
        if (attack.tile.points >= 40 || attackerHandLen <= 4) {
          return kingMatch;
        }
        return Math.random() < 0.6 ? kingMatch : null;
      }

      // Exact match against opponent: almost always defend unless saving a critical double-score pair late
      if (level === 'hard' && hand.length === 4 && attackerHandLen >= 6 && attack.tile.points === 10) {
        // Sometimes let teammate handle low pawn attacks if we want to keep pairs
        if (Math.random() < 0.15) return null;
      }
      return exactMatch;
    }

    static _countByType(hand) {
      const counts = {};
      for (const t of hand) {
        counts[t.type] = (counts[t.type] || 0) + 1;
      }
      return counts;
    }
  }

  G.GoitaAI = GoitaAI;
})(window.Goita = window.Goita || {});
