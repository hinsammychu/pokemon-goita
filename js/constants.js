(function (G) {
  'use strict';

  /**
   * Official Pokémon GOITA 8 Logical Piece Types (32 Active Tiles Total)
   * Note: Mewtwo (王) and Mew (玉) share logical type 'king' and are treated identically.
   */
  const PIECE_TYPES = {
    king: {
      type: 'king',
      points: 50,
      count: 2,
      order: 8,
      color: '#4E2F7D',
      zh: '超夢／夢幻',
      ja: 'ミュウツー／ミュウ',
      rankZh: '王・玉',
      rankJa: '王・玉',
      img: 'assets/koma/50_01.png',
      variants: [
        { id: 'mewtwo', zh: '超夢', ja: 'ミュウツー', rank: '王', img: 'assets/koma/50_01.png', count: 1 },
        { id: 'mew',    zh: '夢幻', ja: 'ミュウ',     rank: '玉', img: 'assets/koma/50_02.png', count: 1 }
      ]
    },
    rook: {
      type: 'rook',
      points: 40,
      count: 2,
      order: 7,
      color: '#3D2618',
      zh: '噴火龍',
      ja: 'リザードン',
      rankZh: '飛',
      rankJa: '飛',
      img: 'assets/koma/40_01.png',
      variants: [
        { id: 'charizard', zh: '噴火龍', ja: 'リザードン', rank: '飛', img: 'assets/koma/40_01.png', count: 2 }
      ]
    },
    bishop: {
      type: 'bishop',
      points: 40,
      count: 2,
      order: 6,
      color: '#3D2618',
      zh: '快龍',
      ja: 'カイリュー',
      rankZh: '角',
      rankJa: '角',
      img: 'assets/koma/40_02.png',
      variants: [
        { id: 'dragonite', zh: '快龍', ja: 'カイリュー', rank: '角', img: 'assets/koma/40_02.png', count: 2 }
      ]
    },
    gold: {
      type: 'gold',
      points: 30,
      count: 4,
      order: 5,
      color: '#0076B6',
      zh: '雷丘',
      ja: 'ライチュウ',
      rankZh: '金',
      rankJa: '金',
      img: 'assets/koma/30_01.png',
      variants: [
        { id: 'raichu', zh: '雷丘', ja: 'ライチュウ', rank: '金', img: 'assets/koma/30_01.png', count: 4 }
      ]
    },
    silver: {
      type: 'silver',
      points: 30,
      count: 4,
      order: 4,
      color: '#0076B6',
      zh: '皮卡丘',
      ja: 'ピカチュウ',
      rankZh: '銀',
      rankJa: '銀',
      img: 'assets/koma/30_02.png',
      variants: [
        { id: 'pikachu', zh: '皮卡丘', ja: 'ピカチュウ', rank: '銀', img: 'assets/koma/30_02.png', count: 4 }
      ]
    },
    knight: {
      type: 'knight',
      points: 20,
      count: 4,
      order: 3,
      color: '#D44234',
      zh: '小火馬',
      ja: 'ポニータ',
      rankZh: '馬',
      rankJa: '馬',
      img: 'assets/koma/20_01.png',
      variants: [
        { id: 'ponyta', zh: '小火馬', ja: 'ポニータ', rank: '馬', img: 'assets/koma/20_01.png', count: 4 }
      ]
    },
    lance: {
      type: 'lance',
      points: 20,
      count: 4,
      order: 2,
      color: '#D44234',
      zh: '小拉達',
      ja: 'コラッタ',
      rankZh: '香',
      rankJa: '香',
      img: 'assets/koma/20_02.png',
      variants: [
        { id: 'rattata', zh: '小拉達', ja: 'コラッタ', rank: '香', img: 'assets/koma/20_02.png', count: 4 }
      ]
    },
    pawn: {
      type: 'pawn',
      points: 10,
      count: 10,
      order: 1,
      color: '#7A7A7A',
      zh: '波波',
      ja: 'ポッポ',
      rankZh: 'し',
      rankJa: 'し',
      img: 'assets/koma/10_01.png',
      variants: [
        { id: 'pidgey', zh: '波波', ja: 'ポッポ', rank: 'し', img: 'assets/koma/10_01.png', count: 10 }
      ]
    }
  };

  const TYPE_ORDER = ['king', 'rook', 'bishop', 'gold', 'silver', 'knight', 'lance', 'pawn'];

  const SEAT_BALLS = [
    'assets/ball1.png', // Seat 0 (Team A - Poké Ball)
    'assets/ball3.png', // Seat 1 (Team B - Ultra Ball)
    'assets/ball2.png', // Seat 2 (Team A - Great Ball)
    'assets/ball4.png'  // Seat 3 (Team B - Master Ball)
  ];

  // Authentic matte black pentagon tile back SVG data URI matching official 474x780 proportions
  const TILE_BACK_SVG =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 474 780">
        <defs>
          <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#3E4145"/>
            <stop offset="50%" stop-color="#27292C"/>
            <stop offset="100%" stop-color="#17181A"/>
          </linearGradient>
          <linearGradient id="rim" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#585C63"/>
            <stop offset="100%" stop-color="#0E0F10"/>
          </linearGradient>
        </defs>
        <path d="M237 14 L428 74 Q456 84 458 114 L468 730 Q468 766 432 766 L42 766 Q6 766 6 730 L16 114 Q18 84 46 74 Z" fill="url(#rim)" stroke="#0B0C0E" stroke-width="10"/>
        <path d="M237 36 L412 91 Q434 99 436 123 L445 722 Q445 744 422 744 L52 744 Q29 744 29 722 L38 123 Q40 99 62 91 Z" fill="url(#bg)"/>
        <circle cx="237" cy="400" r="88" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="14"/>
        <line x1="149" y1="400" x2="207" y2="400" stroke="rgba(255,255,255,0.06)" stroke-width="14"/>
        <line x1="267" y1="400" x2="325" y2="400" stroke="rgba(255,255,255,0.06)" stroke-width="14"/>
        <circle cx="237" cy="400" r="28" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="12"/>
      </svg>`
    );

  const I18N = {
    zh: {
      title: '寶可夢五板（ポケモンごいた）',
      subtitle: '日本ごいた協會認定規則 · 2對2 策略讀心牌戲',
      modeSolo: '單人對戰',
      modeSoloDesc: '1人 + 3位AI · 隨時隨地開局',
      modeLocal: '同機多人',
      modeLocalDesc: '2～4人輪流傳遞 · iPad/iPhone 聚會必備',
      modeOnline: '線上連線',
      modeOnlineDesc: '2～4人跨裝置房間 · 不足自動補AI',
      rulesBtn: '規則圖鑑',
      settingsBtn: '遊戲設定',
      startGame: '開始對戰',
      back: '返回',
      aiLevel: 'AI 難度',
      aiEasy: '初級',
      aiNormal: '中級',
      aiHard: '上級',
      targetScore: '決勝分數',
      playerCount: '玩家人數',
      twoPlayerType: '2人組隊方式',
      coopMode: '協力對戰（兩人同隊 vs 2 AI）',
      vsMode: '雙人對決（各帶1名 AI 隊友）',
      rotateView: '同機輪流自動旋轉視角',
      rotateViewDesc: '開啟時每位玩家輪到自己永遠在畫面下方',
      teamA: '紅藍隊',
      teamB: '金紫隊',
      you: '你',
      partner: '隊友',
      opponent: '對手',
      dealer: '親',
      roundLabel: (n) => `第 ${n} 局`,
      passBtn: 'なし / PASS',
      confirmPlay: '確認出牌',
      cancelSelect: '取消',
      yourTurnDefend: '輪到你！選擇接牌（受け）或 PASS',
      yourTurnAttack: '選擇一張「攻め（攻牌）」出牌！',
      yourTurnFused: '自由先手！先蓋 1 張「伏せ（蓋牌）」',
      yourTurnDealer: '你是親家！先蓋 1 張「伏せ（蓋牌）」',
      waitTurn: (name) => `等待 ${name} 思考中…`,
      actionPass: 'なし PASS',
      actionDefend: '受け！',
      actionAttack: '攻め！',
      actionFused: '伏せ！',
      actionFreeLead: '全員 PASS！獲得自由先手',
      privacyTitle: (name) => `請交給「${name}」`,
      privacySub: (team) => `${team} · 確認旁人未看到手牌後點擊繼續`,
      privacyBtn: '查看手牌並開始回合',
      fivePidgeyTitle: '宣言：五波波（五し）！',
      fivePidgeyAsk: (owner, partner) => `${owner} 起手抽到 5 張「波波（し）」！\n由隊友「${partner}」決定是否重新發牌：`,
      fivePidgeyContinue: '繼續對局',
      fivePidgeyRedeal: '重新發牌',
      roundWinTitle: 'あがり！本局獲勝',
      doubleBadge: '倍付け ×2！',
      specialHandBadge: (cnt) => `${cnt} 張波波 特殊手役！`,
      matchWinTitle: '比賽勝利！',
      nextRound: '進入下一局',
      playAgain: '再來一局',
      backToTitle: '回到主畫面',
      trackerTitle: '場上殘牌表',
      trackerUnseen: '未現',
      onlineHost: '建立房間',
      onlineJoin: '加入房間',
      onlineName: '你的暱稱',
      onlineCode: '房間代碼',
      onlineCreateBtn: '建立連線房間',
      onlineJoinBtn: '加入房間',
      onlineWaiting: '等待其他玩家加入…',
      onlineCopyLink: '複製邀請連結',
      onlineCopied: '已複製連結！',
      onlineStartNow: '立即開局（空位補 AI）',
      onlineSwapHint: '點擊玩家可交換隊伍座位',
      settingQuickTap: '單擊直接出牌（關閉則為兩段點擊防誤觸）',
      settingSound: '竹牌音效',
      settingTracker: '顯示殘牌計數器按鈕',
      settingSpeed: 'AI 出牌速度',
      speedNormal: '標準',
      speedFast: '快速',
      kingHintDefend: '超夢／夢幻可接除了「小拉達」「波波」以外的所有牌！',
      kingHintAttackBlocked: '超夢／夢幻需等場上已出現、手持2張、或作為最後1張胡牌時才可攻牌。',
      tapToConfirm: '再次點擊或按「確認出牌」送出',
      hintFused: '蓋牌（伏せ）：對手看不到此牌。若最後兩張相同且第7張蓋牌，得分加倍！',
      hintAttack: '攻牌（攻め）：下家起逆時針需用同種牌或王/玉接招。'
    },
    ja: {
      title: 'ポケモンごいた',
      subtitle: '日本ごいた協会認定ルール準拠・2対2 チーム戦',
      modeSolo: 'ひとりであそぶ',
      modeSoloDesc: '1人＋AI 3人・すぐに遊べる',
      modeLocal: 'みんなで対戦（1台）',
      modeLocalDesc: '2〜4人パス＆プレイ・iPad/iPhone対応',
      modeOnline: 'オンライン部屋',
      modeOnlineDesc: '2〜4人通信対戦・空席はAIが補充',
      rulesBtn: 'あそびかた',
      settingsBtn: 'オプション',
      startGame: '対戦スタート',
      back: 'もどる',
      aiLevel: 'AI つよさ',
      aiEasy: 'よわい',
      aiNormal: 'ふつう',
      aiHard: 'つよい',
      targetScore: '勝利ポイント',
      playerCount: 'プレイ人数',
      twoPlayerType: '2人プレイ形式',
      coopMode: '協力プレイ（味方ペア vs AI 2人）',
      vsMode: '対戦プレイ（各自AI相棒と対決）',
      rotateView: '手番ごとに画面視点を自動回転',
      rotateViewDesc: 'ONにすると手番プレイヤーが常に手前に表示されます',
      teamA: 'チームA',
      teamB: 'チームB',
      you: 'あなた',
      partner: '相棒',
      opponent: '相手',
      dealer: '親',
      roundLabel: (n) => `${n}回戦`,
      passBtn: 'なし',
      confirmPlay: 'このコマを出す',
      cancelSelect: 'もどす',
      yourTurnDefend: 'あなたのターン！受けるか「なし」を選択',
      yourTurnAttack: '「攻め」のコマを選んでください',
      yourTurnFused: '全員なし！まず「伏せ」コマを選んでください',
      yourTurnDealer: 'あなたが親です！まず「伏せ」コマを選んでください',
      waitTurn: (name) => `${name} のターンです…`,
      actionPass: 'なし',
      actionDefend: '受け！',
      actionAttack: '攻め！',
      actionFused: '伏せ！',
      actionFreeLead: '全員なし！再び親になります',
      privacyTitle: (name) => `「${name}」さんのターンです`,
      privacySub: (team) => `${team}・手札が見えないことを確認してタップ`,
      privacyBtn: '手札を見てターン開始',
      fivePidgeyTitle: '五ポッポ（五し）宣言！',
      fivePidgeyAsk: (owner, partner) => `${owner} の手札にポッポが5枚あります！\n相棒の「${partner}」が決めてください：`,
      fivePidgeyContinue: 'このまま勝負',
      fivePidgeyRedeal: '配り直す',
      roundWinTitle: 'あがり！',
      doubleBadge: '倍付け ×2！',
      specialHandBadge: (cnt) => `ポッポ${cnt}枚 役あがり！`,
      matchWinTitle: '試合勝利！',
      nextRound: '次の局へ',
      playAgain: 'もういちど遊ぶ',
      backToTitle: 'タイトルへ',
      trackerTitle: '残りコマ一覧',
      trackerUnseen: '残り',
      onlineHost: '部屋をつくる',
      onlineJoin: '部屋に入る',
      onlineName: 'プレイヤー名',
      onlineCode: 'ルームコード',
      onlineCreateBtn: '部屋を作成',
      onlineJoinBtn: '参加する',
      onlineWaiting: '参加者を待っています…',
      onlineCopyLink: '招待リンクをコピー',
      onlineCopied: 'コピーしました！',
      onlineStartNow: 'ゲーム開始（空席はAI）',
      onlineSwapHint: 'タップで席を入れ替え可能',
      settingQuickTap: '1タップで即出し（OFFで2段階確認）',
      settingSound: '効果音',
      settingTracker: '残りコマ表ボタンを表示',
      settingSpeed: 'AIスピード',
      speedNormal: 'ふつう',
      speedFast: 'はやい',
      kingHintDefend: 'ミュウツー／ミュウは「コラッタ」「ポッポ」以外すべて受けられます',
      kingHintAttackBlocked: 'ミュウツー／ミュウは場に1枚出ている・2枚持ち・あがり時のみ攻められます',
      tapToConfirm: 'もう一度タップ、またはボタンで決定',
      hintFused: '伏せコマ：裏向きに出します。7枚目と8枚目が同じ種類なら倍付け！',
      hintAttack: '攻めコマ：反時計回りに同じコマまたは王/玉で受けられます'
    }
  };

  function getPieceName(tile, lang) {
    const def = PIECE_TYPES[tile.type];
    if (!def) return '';
    const v = def.variants.find((x) => x.id === tile.variant) || def.variants[0];
    return lang === 'ja' ? `${v.ja}（${v.rank}）` : `${v.zh}（${v.rank}）`;
  }

  function getTypeName(type, lang) {
    const def = PIECE_TYPES[type];
    if (!def) return '';
    return lang === 'ja' ? `${def.ja}（${def.rankJa}）` : `${def.zh}（${def.rankZh}）`;
  }

  G.PIECE_TYPES = PIECE_TYPES;
  G.TYPE_ORDER = TYPE_ORDER;
  G.SEAT_BALLS = SEAT_BALLS;
  G.TILE_BACK_SVG = TILE_BACK_SVG;
  G.I18N = I18N;
  G.getPieceName = getPieceName;
  G.getTypeName = getTypeName;
})(window.Goita = window.Goita || {});
