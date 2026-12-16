(function (G) {
  'use strict';

  const DEFAULT_NAMES_ZH = ['玩家 1', '小霞', '小剛', '小茂'];
  const DEFAULT_NAMES_JA = ['あなた', 'カスミ', 'タケシ', 'シゲル'];

  class GoitaApp {
    constructor() {
      // User Settings (persisted to localStorage)
      this.settings = this._loadSettings();
      G.sound.enabled = this.settings.sound;

      // Setup State
      this.mode = 'solo'; // 'solo' | 'local' | 'online'
      this.setupConfig = {
        aiLevel: 'normal',
        targetScore: 150,
        localPlayerCount: 2,
        twoPlayerType: 'coop', // 'coop' | 'vs'
        rotateView: true,
        names: [...DEFAULT_NAMES_ZH],
        onlineTab: 'host', // 'host' | 'join'
        onlineName: '訓練家',
        joinCode: ''
      };

      // Active Match State
      this.engine = null;
      this.online = new G.OnlineManager();
      this.isOnlineClient = false;
      this.currentView = null;
      this.viewerSeat = 0; // Seat rendered at bottom
      this.lastHumanViewerSeat = null;
      this.selectedTileUid = null;
      this.aiTimer = null;
      this.bubbleTimers = {};
      this.toastTimer = null;
      this.inGame = false;
      this.privacyPendingSeat = null;
      this.onlineSwapSelected = null;

      this._cacheDom();
      this._bindGlobalEvents();
      this._setupOnlineCallbacks();
      this._applySettingsToUI();
      this._applyLanguage();
      this._renderRulesModal();
      this._checkUrlRoomParam();
    }

    _loadSettings() {
      const defaults = {
        lang: 'zh',
        quickTap: false,
        sound: true,
        showTrackerBtn: true,
        aiSpeed: 'normal'
      };
      try {
        const saved = JSON.parse(localStorage.getItem('pkmn_goita_settings') || '{}');
        return { ...defaults, ...saved };
      } catch (_) {
        return defaults;
      }
    }

    _saveSettings() {
      try {
        localStorage.setItem('pkmn_goita_settings', JSON.stringify(this.settings));
      } catch (_) {}
    }

    t(key, ...args) {
      const dict = G.I18N[this.settings.lang] || G.I18N.zh;
      const val = dict[key];
      if (typeof val === 'function') return val(...args);
      return val !== undefined ? val : key;
    }

    _cacheDom() {
      this.screens = {
        title: document.getElementById('screen-title'),
        setup: document.getElementById('screen-setup'),
        game: document.getElementById('screen-game')
      };

      this.el = {
        setupTitle: document.getElementById('setup-title'),
        setupBody: document.getElementById('setup-body'),
        setupFooter: document.getElementById('setup-footer'),
        btnStartMatch: document.getElementById('btn-start-match'),

        scoreA: document.getElementById('score-team-a'),
        scoreB: document.getElementById('score-team-b'),
        barA: document.getElementById('bar-team-a'),
        barB: document.getElementById('bar-team-b'),
        hudRound: document.getElementById('hud-round-label'),
        btnTracker: document.getElementById('btn-tracker'),
        btnSound: document.getElementById('btn-sound-toggle'),

        turnBanner: document.getElementById('turn-banner'),
        turnBannerBall: document.getElementById('turn-banner-ball'),
        turnBannerText: document.getElementById('turn-banner-text'),
        centerAttack: document.getElementById('center-attack-indicator'),
        centerAttackImg: document.getElementById('center-attack-img'),
        centerAttackName: document.getElementById('center-attack-name'),
        centerAttackPts: document.getElementById('center-attack-pts'),
        phaseHint: document.getElementById('phase-hint'),

        handBottom: document.getElementById('hand-bottom'),
        selectionInfo: document.getElementById('selection-info'),
        btnConfirmPlay: document.getElementById('btn-confirm-play'),
        btnPass: document.getElementById('btn-pass'),

        trackerDrawer: document.getElementById('tracker-drawer'),
        trackerGrid: document.getElementById('tracker-grid'),

        roundIntro: document.getElementById('round-intro-overlay'),
        slashTeamA: document.getElementById('slash-team-a-names'),
        slashTeamB: document.getElementById('slash-team-b-names'),
        slashTitle: document.getElementById('slash-round-title'),

        privacyOverlay: document.getElementById('privacy-overlay'),
        privacyBall: document.getElementById('privacy-ball'),
        privacyTitle: document.getElementById('privacy-title'),
        privacySub: document.getElementById('privacy-sub'),
        btnPrivacyReady: document.getElementById('btn-privacy-ready'),

        fiveOverlay: document.getElementById('five-pidgey-overlay'),
        fiveText: document.getElementById('five-pidgey-text'),
        btnFiveContinue: document.getElementById('btn-five-continue'),
        btnFiveRedeal: document.getElementById('btn-five-redeal'),

        resultOverlay: document.getElementById('result-overlay'),
        resultBadge: document.getElementById('result-badge'),
        resultTitle: document.getElementById('result-title'),
        resultWinnerRow: document.getElementById('result-winner-row'),
        resultTiles: document.getElementById('result-tiles-showcase'),
        resultPoints: document.getElementById('result-points-display'),
        resultScoreboard: document.getElementById('result-scoreboard'),
        resultBtnRow: document.getElementById('result-btn-row'),

        modalRules: document.getElementById('modal-rules'),
        rulesContent: document.getElementById('rules-content'),
        modalSettings: document.getElementById('modal-settings'),
        ingameMenuExtra: document.getElementById('ingame-menu-extra'),
        toast: document.getElementById('toast')
      };
    }

    _bindGlobalEvents() {
      // Unlock audio on first touch/click (iOS Safari requirement)
      const unlockAudio = () => G.sound.unlock();
      window.addEventListener('pointerdown', unlockAudio, { once: true });

      // Title screen mode buttons
      document.getElementById('btn-open-solo').addEventListener('click', () => {
        G.sound.playSelect();
        this.openSetup('solo');
      });
      document.getElementById('btn-open-local').addEventListener('click', () => {
        G.sound.playSelect();
        this.openSetup('local');
      });
      document.getElementById('btn-open-online').addEventListener('click', () => {
        G.sound.playSelect();
        this.openSetup('online');
      });

      document.getElementById('btn-lang-toggle').addEventListener('click', () => {
        G.sound.playSelect();
        this.setLanguage(this.settings.lang === 'zh' ? 'ja' : 'zh');
      });

      document.getElementById('btn-title-rules').addEventListener('click', () => this.openModal('rules'));
      document.getElementById('btn-game-rules').addEventListener('click', () => this.openModal('rules'));
      document.getElementById('btn-title-settings').addEventListener('click', () => this.openModal('settings', false));
      document.getElementById('btn-game-menu').addEventListener('click', () => this.openModal('settings', true));

      document.getElementById('btn-setup-back').addEventListener('click', () => {
        G.sound.playSelect();
        this.online.destroy();
        this.showScreen('title');
      });

      this.el.btnStartMatch.addEventListener('click', () => {
        G.sound.playSelect();
        this.startConfiguredMatch();
      });

      // HUD buttons
      this.el.btnTracker.addEventListener('click', () => {
        G.sound.playSelect();
        this.el.trackerDrawer.classList.toggle('hidden');
        this.el.btnTracker.classList.toggle('active', !this.el.trackerDrawer.classList.contains('hidden'));
      });
      document.getElementById('btn-close-tracker').addEventListener('click', () => {
        this.el.trackerDrawer.classList.add('hidden');
        this.el.btnTracker.classList.remove('active');
      });

      this.el.btnSound.addEventListener('click', () => {
        this.settings.sound = !this.settings.sound;
        G.sound.enabled = this.settings.sound;
        this._saveSettings();
        this._applySettingsToUI();
        if (this.settings.sound) G.sound.playSelect();
      });

      // Action buttons
      this.el.btnConfirmPlay.addEventListener('click', () => {
        if (this.selectedTileUid) {
          this.submitHumanAction({ type: 'play', tileUid: this.selectedTileUid });
        }
      });

      this.el.btnPass.addEventListener('click', () => {
        this.submitHumanAction({ type: 'pass' });
      });

      // Privacy curtain button
      this.el.btnPrivacyReady.addEventListener('click', () => {
        G.sound.playSelect();
        this.el.privacyOverlay.classList.add('hidden');
        if (this.privacyPendingSeat !== null) {
          this.lastHumanViewerSeat = this.privacyPendingSeat;
          if (this.setupConfig.rotateView) {
            this.viewerSeat = this.privacyPendingSeat;
          }
          this.privacyPendingSeat = null;
          this.refreshViewFromEngine();
        }
      });

      // 5-Pidgey decision buttons
      this.el.btnFiveContinue.addEventListener('click', () => {
        this.submitHumanAction({ type: 'five_pidgey', redeal: false });
      });
      this.el.btnFiveRedeal.addEventListener('click', () => {
        this.submitHumanAction({ type: 'five_pidgey', redeal: true });
      });

      // Modal close triggers
      document.querySelectorAll('.modal-close-trigger').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.el.modalRules.classList.add('hidden');
          this.el.modalSettings.classList.add('hidden');
        });
      });
      [this.el.modalRules, this.el.modalSettings].forEach((overlay) => {
        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) overlay.classList.add('hidden');
        });
      });

      // Settings controls
      document.getElementById('opt-quick-tap').addEventListener('change', (e) => {
        this.settings.quickTap = e.target.checked;
        this._saveSettings();
        this.selectedTileUid = null;
        if (this.currentView) this.renderTable(this.currentView);
      });
      document.getElementById('opt-sound').addEventListener('change', (e) => {
        this.settings.sound = e.target.checked;
        G.sound.enabled = this.settings.sound;
        this._saveSettings();
        this._applySettingsToUI();
      });
      document.getElementById('opt-tracker').addEventListener('change', (e) => {
        this.settings.showTrackerBtn = e.target.checked;
        this._saveSettings();
        this._applySettingsToUI();
      });
      document.querySelectorAll('#opt-ai-speed button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.settings.aiSpeed = btn.dataset.val;
          this._saveSettings();
          this._applySettingsToUI();
        });
      });
      document.querySelectorAll('#opt-lang button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.setLanguage(btn.dataset.val);
        });
      });

      // In-game menu extra buttons
      document.getElementById('btn-restart-match').addEventListener('click', () => {
        this.el.modalSettings.classList.add('hidden');
        if (this.isOnlineClient) {
          this.showToast(this.settings.lang === 'ja' ? 'ホストのみ再戦できます' : '僅房主可重新開始');
          return;
        }
        this.startConfiguredMatch();
      });
      document.getElementById('btn-quit-to-title').addEventListener('click', () => {
        this.el.modalSettings.classList.add('hidden');
        this.quitToTitle();
      });
    }

    _setupOnlineCallbacks() {
      this.online.onLobbyUpdate = () => {
        if (this.mode === 'online' && this.screens.setup.classList.contains('active')) {
          this._renderSetupBody();
        }
      };

      this.online.onStateReceived = (view, meta) => {
        this.isOnlineClient = true;
        this.inGame = true;
        this.viewerSeat = this.online.mySeat;
        this.currentView = view;
        this.selectedTileUid = null;
        this.showScreen('game');
        if (meta && meta.roundIntro) {
          this.showRoundIntro(view);
        }
        this._triggerFeedbackForAction(view.lastAction);
        this.renderTable(view);
      };

      this.online.onClientAction = (seat, action) => {
        if (this.online.role === 'host' && this.engine) {
          this._executeActionOnHost(seat, action);
        }
      };

      this.online.onStatusChange = (status, seat) => {
        if (status === 'disconnected') {
          this.showToast(this.settings.lang === 'ja' ? 'ホストとの接続が切れました' : '與房主連線中斷');
        } else if (status === 'peer_left' && this.engine) {
          this.engine.players[seat].isAI = true;
          this.engine.players[seat].name = `AI ${seat + 1}`;
          this.showToast(`座位 ${seat + 1} 已改由 AI 接手`);
          this._broadcastAndRefresh();
          this._scheduleNextStep();
        }
      };

      this.online.onError = (msg) => {
        this.showToast(msg);
      };
    }

    _checkUrlRoomParam() {
      try {
        const params = new URLSearchParams(window.location.search);
        const room = params.get('room');
        if (room) {
          this.setupConfig.onlineTab = 'join';
          this.setupConfig.joinCode = room.toUpperCase();
          this.openSetup('online');
        }
      } catch (_) {}
    }

    setLanguage(lang) {
      this.settings.lang = lang;
      this._saveSettings();
      this._applySettingsToUI();
      this._applyLanguage();
      this._renderRulesModal();
      if (this.screens.setup.classList.contains('active')) {
        this._renderSetupBody();
      }
      if (this.currentView) {
        this.renderTable(this.currentView);
      }
    }

    _applyLanguage() {
      document.documentElement.lang = this.settings.lang === 'ja' ? 'ja' : 'zh-Hant';
      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        el.textContent = this.t(key);
      });
      this.el.btnPass.textContent = this.t('passBtn');
      this.el.btnConfirmPlay.textContent = this.t('confirmPlay');
    }

    _applySettingsToUI() {
      document.getElementById('opt-quick-tap').checked = this.settings.quickTap;
      document.getElementById('opt-sound').checked = this.settings.sound;
      document.getElementById('opt-tracker').checked = this.settings.showTrackerBtn;
      this.el.btnSound.textContent = this.settings.sound ? '🔊' : '🔇';
      this.el.btnTracker.classList.toggle('hidden', !this.settings.showTrackerBtn);
      if (!this.settings.showTrackerBtn) {
        this.el.trackerDrawer.classList.add('hidden');
      }
      document.querySelectorAll('#opt-ai-speed button').forEach((b) => {
        b.classList.toggle('active', b.dataset.val === this.settings.aiSpeed);
      });
      document.querySelectorAll('#opt-lang button').forEach((b) => {
        b.classList.toggle('active', b.dataset.val === this.settings.lang);
      });
    }

    showScreen(name) {
      Object.entries(this.screens).forEach(([k, el]) => {
        el.classList.toggle('active', k === name);
      });
    }

    openModal(which, isInGame = false) {
      G.sound.playSelect();
      if (which === 'rules') {
        this.el.modalRules.classList.remove('hidden');
      } else if (which === 'settings') {
        this.el.ingameMenuExtra.classList.toggle('hidden', !isInGame);
        this.el.modalSettings.classList.remove('hidden');
      }
    }

    showToast(msg, duration = 2400) {
      this.el.toast.textContent = msg;
      this.el.toast.classList.remove('hidden');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.el.toast.classList.add('hidden');
      }, duration);
    }

    /* ========================================================================
       SETUP LOBBY (Solo / Local 2-4P / Online 2-4P)
       ======================================================================== */
    openSetup(mode) {
      this.mode = mode;
      this.onlineSwapSelected = null;
      const defaults = this.settings.lang === 'ja' ? DEFAULT_NAMES_JA : DEFAULT_NAMES_ZH;
      if (this.setupConfig.names[0] === DEFAULT_NAMES_ZH[0] || this.setupConfig.names[0] === DEFAULT_NAMES_JA[0]) {
        this.setupConfig.names = [...defaults];
      }

      const titleMap = {
        solo: this.t('modeSolo'),
        local: this.t('modeLocal'),
        online: this.t('modeOnline')
      };
      this.el.setupTitle.textContent = titleMap[mode];
      this._renderSetupBody();
      this.showScreen('setup');
    }

    _buildPlayersFromSetup() {
      const cfg = this.setupConfig;
      const aiLvl = cfg.aiLevel;
      const n = cfg.names;

      if (this.mode === 'solo') {
        return [
          { seat: 0, name: n[0] || this.t('you'), isAI: false, aiLevel: aiLvl },
          { seat: 1, name: n[1] || '小霞', isAI: true, aiLevel: aiLvl },
          { seat: 2, name: n[2] || '小剛', isAI: true, aiLevel: aiLvl },
          { seat: 3, name: n[3] || '小茂', isAI: true, aiLevel: aiLvl }
        ];
      }

      if (this.mode === 'local') {
        const cnt = cfg.localPlayerCount;
        // Seat 0 & 2 = Team A; Seat 1 & 3 = Team B
        let humanSeats = [0, 2];
        if (cnt === 2) {
          humanSeats = cfg.twoPlayerType === 'coop' ? [0, 2] : [0, 1];
        } else if (cnt === 3) {
          humanSeats = [0, 1, 2];
        } else {
          humanSeats = [0, 1, 2, 3];
        }
        return [0, 1, 2, 3].map((seat) => {
          const isHuman = humanSeats.includes(seat);
          const fallback = isHuman ? `P${seat + 1}` : `AI ${seat + 1}`;
          return {
            seat,
            name: (n[seat] || fallback).trim() || fallback,
            isAI: !isHuman,
            aiLevel: aiLvl
          };
        });
      }

      // Online host
      return this.online.lobbySeats.map((s) => ({
        seat: s.seat,
        name: s.name,
        isAI: !s.isHuman,
        aiLevel: aiLvl
      }));
    }

    _renderSetupBody() {
      const body = this.el.setupBody;
      const cfg = this.setupConfig;
      const isJa = this.settings.lang === 'ja';

      // Reset footer visibility
      this.el.setupFooter.classList.remove('hidden');
      this.el.btnStartMatch.disabled = false;
      this.el.btnStartMatch.textContent = this.t('startGame');

      if (this.mode === 'solo') {
        body.innerHTML = `
          <div class="setup-group">
            <span class="setup-label">${this.t('aiLevel')}</span>
            <div class="seg-control" data-bind="aiLevel">
              <button type="button" data-val="easy" class="${cfg.aiLevel === 'easy' ? 'active' : ''}">${this.t('aiEasy')}</button>
              <button type="button" data-val="normal" class="${cfg.aiLevel === 'normal' ? 'active' : ''}">${this.t('aiNormal')}</button>
              <button type="button" data-val="hard" class="${cfg.aiLevel === 'hard' ? 'active' : ''}">${this.t('aiHard')}</button>
            </div>
          </div>

          <div class="setup-group">
            <span class="setup-label">${this.t('targetScore')}</span>
            <div class="seg-control" data-bind="targetScore">
              <button type="button" data-val="100" class="${cfg.targetScore === 100 ? 'active' : ''}">100 pt</button>
              <button type="button" data-val="150" class="${cfg.targetScore === 150 ? 'active' : ''}">150 pt (${isJa ? '公式' : '官方'})</button>
              <button type="button" data-val="200" class="${cfg.targetScore === 200 ? 'active' : ''}">200 pt</button>
            </div>
          </div>

          <div class="setup-group">
            <span class="setup-label">${isJa ? 'メンバー編成（対面の2人が味方ペア）' : '座位與隊伍（對家為同隊隊友）'}</span>
            <div class="seat-preview-grid">
              ${this._renderSeatCardHTML(0, true, this.t('teamA') + ' · ' + this.t('you'))}
              ${this._renderSeatCardHTML(2, false, this.t('teamA') + ' · AI ' + this.t('partner'))}
              ${this._renderSeatCardHTML(1, false, this.t('teamB') + ' · AI')}
              ${this._renderSeatCardHTML(3, false, this.t('teamB') + ' · AI')}
            </div>
          </div>
        `;
      } else if (this.mode === 'local') {
        const players = this._buildPlayersFromSetup();
        body.innerHTML = `
          <div class="setup-group">
            <span class="setup-label">${this.t('playerCount')}</span>
            <div class="seg-control" data-bind="localPlayerCount">
              <button type="button" data-val="2" class="${cfg.localPlayerCount === 2 ? 'active' : ''}">2 ${isJa ? '人' : '人'}</button>
              <button type="button" data-val="3" class="${cfg.localPlayerCount === 3 ? 'active' : ''}">3 ${isJa ? '人' : '人'}</button>
              <button type="button" data-val="4" class="${cfg.localPlayerCount === 4 ? 'active' : ''}">4 ${isJa ? '人' : '人'}</button>
            </div>
          </div>

          ${cfg.localPlayerCount === 2 ? `
          <div class="setup-group">
            <span class="setup-label">${this.t('twoPlayerType')}</span>
            <div class="seg-control" data-bind="twoPlayerType">
              <button type="button" data-val="coop" class="${cfg.twoPlayerType === 'coop' ? 'active' : ''}">${isJa ? '協力（味方ペア）' : '協力（對家同隊）'}</button>
              <button type="button" data-val="vs" class="${cfg.twoPlayerType === 'vs' ? 'active' : ''}">${isJa ? '対戦（各自AI相棒）' : '對決（各帶AI隊友）'}</button>
            </div>
          </div>` : ''}

          <div class="setup-group">
            <span class="setup-label">${this.t('targetScore')}</span>
            <div class="seg-control" data-bind="targetScore">
              <button type="button" data-val="100" class="${cfg.targetScore === 100 ? 'active' : ''}">100 pt</button>
              <button type="button" data-val="150" class="${cfg.targetScore === 150 ? 'active' : ''}">150 pt (${isJa ? '公式' : '官方'})</button>
              <button type="button" data-val="200" class="${cfg.targetScore === 200 ? 'active' : ''}">200 pt</button>
            </div>
          </div>

          ${cfg.localPlayerCount < 4 ? `
          <div class="setup-group">
            <span class="setup-label">${this.t('aiLevel')}</span>
            <div class="seg-control" data-bind="aiLevel">
              <button type="button" data-val="easy" class="${cfg.aiLevel === 'easy' ? 'active' : ''}">${this.t('aiEasy')}</button>
              <button type="button" data-val="normal" class="${cfg.aiLevel === 'normal' ? 'active' : ''}">${this.t('aiNormal')}</button>
              <button type="button" data-val="hard" class="${cfg.aiLevel === 'hard' ? 'active' : ''}">${this.t('aiHard')}</button>
            </div>
          </div>` : ''}

          <div class="setup-group">
            <span class="setup-label">${isJa ? 'プレイヤー名＆チーム編成' : '玩家名稱與隊伍配置'}</span>
            <div class="seat-preview-grid">
              ${[0, 2, 1, 3].map((seat) => {
                const p = players[seat];
                const teamTag = seat % 2 === 0 ? this.t('teamA') : this.t('teamB');
                return this._renderSeatCardHTML(seat, !p.isAI, `${teamTag} · ${p.isAI ? 'AI' : (isJa ? 'プレイヤー' : '玩家')}`);
              }).join('')}
            </div>
          </div>

          <label class="toggle-card">
            <div>
              <strong>${this.t('rotateView')}</strong>
              <small>${this.t('rotateViewDesc')}</small>
            </div>
            <input type="checkbox" id="chk-rotate-view" ${cfg.rotateView ? 'checked' : ''} style="width:22px;height:22px;accent-color:#f5d27a;" />
          </label>
        `;
      } else {
        // ONLINE 2-4P MODE
        this._renderOnlineSetupHTML(body);
      }

      this._bindSetupBodyEvents();
    }

    _renderSeatCardHTML(seat, isHuman, roleLabel) {
      const teamClass = seat % 2 === 0 ? 'team-a' : 'team-b';
      const val = this.setupConfig.names[seat] || '';
      return `
        <div class="seat-config-card ${teamClass}">
          <div class="seat-config-top">
            <img src="${G.SEAT_BALLS[seat]}" alt="" />
            <span>#${seat + 1}</span>
            <span class="seat-role-tag">${roleLabel}</span>
          </div>
          <input class="seat-name-input" data-seat="${seat}" type="text" maxlength="10" value="${this._escapeAttr(val)}" placeholder="${isHuman ? '輸入名稱' : 'AI 名稱'}" />
        </div>
      `;
    }

    _renderOnlineSetupHTML(body) {
      const cfg = this.setupConfig;
      const isJa = this.settings.lang === 'ja';

      // Active room view (Host or Joined Client)
      if (this.online.role && this.online.roomCode) {
        const isHost = this.online.role === 'host';
        const humanCount = this.online.lobbySeats.filter((s) => s.isHuman).length;
        body.innerHTML = `
          <div class="room-code-box">
            <span class="setup-label">${this.t('onlineCode')}</span>
            <div class="room-code-digits">${this.online.roomCode}</div>
            <div class="online-status-pill">● ${humanCount} / 4 ${isJa ? '人参加中' : '位玩家已加入'}</div>
            <button id="btn-copy-invite" class="pill-btn small" type="button">🔗 ${this.t('onlineCopyLink')}</button>
          </div>

          <div class="setup-group">
            <span class="setup-label">${isHost ? this.t('onlineSwapHint') : (isJa ? 'ルームメンバー（ホストの開始を待機中…）' : '房間成員（等待房主開局…）')}</span>
            <div class="seat-preview-grid">
              ${[0, 2, 1, 3].map((seat) => {
                const s = this.online.lobbySeats[seat];
                const teamClass = seat % 2 === 0 ? 'team-a' : 'team-b';
                const teamTag = seat % 2 === 0 ? this.t('teamA') : this.t('teamB');
                const selectedStyle = this.onlineSwapSelected === seat ? 'outline:2px solid #ffd84d;' : '';
                return `
                  <div class="seat-config-card ${teamClass}" data-online-seat="${seat}" style="cursor:${isHost ? 'pointer' : 'default'};${selectedStyle}">
                    <div class="seat-config-top">
                      <img src="${G.SEAT_BALLS[seat]}" alt="" />
                      <span>${teamTag}</span>
                      <span class="seat-role-tag">${s.isHuman ? (s.isHost ? 'HOST' : 'P') : 'AI'}</span>
                    </div>
                    <strong style="font-size:14px;color:${s.isHuman ? '#fff' : 'rgba(255,255,255,0.55)'}">${this._escapeHTML(s.name)}</strong>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          ${isHost ? `
          <div class="setup-group">
            <span class="setup-label">${this.t('targetScore')}</span>
            <div class="seg-control" data-bind="targetScore">
              <button type="button" data-val="100" class="${cfg.targetScore === 100 ? 'active' : ''}">100 pt</button>
              <button type="button" data-val="150" class="${cfg.targetScore === 150 ? 'active' : ''}">150 pt</button>
              <button type="button" data-val="200" class="${cfg.targetScore === 200 ? 'active' : ''}">200 pt</button>
            </div>
          </div>` : ''}
        `;

        if (isHost) {
          this.el.btnStartMatch.textContent = this.t('onlineStartNow');
          this.el.btnStartMatch.disabled = false;
        } else {
          this.el.btnStartMatch.textContent = this.t('onlineWaiting');
          this.el.btnStartMatch.disabled = true;
        }
        return;
      }

      // Create / Join Tabs
      this.el.setupFooter.classList.add('hidden');
      body.innerHTML = `
        <div class="seg-control" data-bind="onlineTab">
          <button type="button" data-val="host" class="${cfg.onlineTab === 'host' ? 'active' : ''}">${this.t('onlineHost')}</button>
          <button type="button" data-val="join" class="${cfg.onlineTab === 'join' ? 'active' : ''}">${this.t('onlineJoin')}</button>
        </div>

        <div class="setup-group">
          <span class="setup-label">${this.t('onlineName')}</span>
          <input id="inp-online-name" class="seat-name-input" type="text" maxlength="10" value="${this._escapeAttr(cfg.onlineName)}" placeholder="${isJa ? 'なまえを入力' : '輸入你的暱稱'}" />
        </div>

        ${cfg.onlineTab === 'join' ? `
        <div class="setup-group">
          <span class="setup-label">${this.t('onlineCode')}</span>
          <input id="inp-join-code" class="seat-name-input" type="text" maxlength="6" value="${this._escapeAttr(cfg.joinCode)}" placeholder="例如：A7K2" style="text-transform:uppercase;letter-spacing:0.2em;font-size:18px;text-align:center;" />
        </div>
        <button id="btn-online-join-go" class="primary-goita-btn" type="button">${this.t('onlineJoinBtn')}</button>
        ` : `
        <p style="margin:0;font-size:12px;color:rgba(255,255,255,0.72);line-height:1.6;">
          ${isJa
            ? '部屋を作成して4桁のコードを友達に共有してください。2〜4人で対戦でき、空席は自動でAIが補充されます。'
            : '建立房間後會產生 4 碼代碼與邀請連結，朋友用手機或 iPad 開啟即可加入（2～4人皆可開局，空位自動由 AI 補齊）。'}
        </p>
        <button id="btn-online-host-go" class="primary-goita-btn" type="button">${this.t('onlineCreateBtn')}</button>
        `}
      `;
    }

    _bindSetupBodyEvents() {
      const body = this.el.setupBody;
      body.querySelectorAll('.seg-control[data-bind]').forEach((seg) => {
        const key = seg.dataset.bind;
        seg.querySelectorAll('button').forEach((btn) => {
          btn.addEventListener('click', () => {
            G.sound.playSelect();
            let val = btn.dataset.val;
            if (key === 'targetScore' || key === 'localPlayerCount') val = Number(val);
            this.setupConfig[key] = val;
            this._renderSetupBody();
          });
        });
      });

      body.querySelectorAll('.seat-name-input[data-seat]').forEach((inp) => {
        inp.addEventListener('input', () => {
          const seat = Number(inp.dataset.seat);
          this.setupConfig.names[seat] = inp.value;
        });
      });

      const chkRotate = document.getElementById('chk-rotate-view');
      if (chkRotate) {
        chkRotate.addEventListener('change', () => {
          this.setupConfig.rotateView = chkRotate.checked;
        });
      }

      const inpOnlineName = document.getElementById('inp-online-name');
      if (inpOnlineName) {
        inpOnlineName.addEventListener('input', () => {
          this.setupConfig.onlineName = inpOnlineName.value;
        });
      }

      const inpJoinCode = document.getElementById('inp-join-code');
      if (inpJoinCode) {
        inpJoinCode.addEventListener('input', () => {
          this.setupConfig.joinCode = inpJoinCode.value.toUpperCase();
        });
      }

      const btnHostGo = document.getElementById('btn-online-host-go');
      if (btnHostGo) {
        btnHostGo.addEventListener('click', async () => {
          btnHostGo.disabled = true;
          btnHostGo.textContent = '...';
          try {
            const aiDefaults = this.settings.lang === 'ja' ? DEFAULT_NAMES_JA.slice(1) : DEFAULT_NAMES_ZH.slice(1);
            await this.online.createRoom(this.setupConfig.onlineName || '房主', aiDefaults);
            this._renderSetupBody();
          } catch (err) {
            this.showToast(err.message || '建立房間失敗');
            this._renderSetupBody();
          }
        });
      }

      const btnJoinGo = document.getElementById('btn-online-join-go');
      if (btnJoinGo) {
        btnJoinGo.addEventListener('click', async () => {
          btnJoinGo.disabled = true;
          btnJoinGo.textContent = '...';
          try {
            await this.online.joinRoom(this.setupConfig.joinCode, this.setupConfig.onlineName || '玩家');
            this._renderSetupBody();
          } catch (err) {
            this.showToast(err.message || '加入失敗');
            this._renderSetupBody();
          }
        });
      }

      const btnCopy = document.getElementById('btn-copy-invite');
      if (btnCopy) {
        btnCopy.addEventListener('click', () => {
          const url = new URL(window.location.href);
          url.searchParams.set('room', this.online.roomCode);
          const text = url.href;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => this.showToast(this.t('onlineCopied')));
          } else {
            this.showToast(`房間代碼：${this.online.roomCode}`);
          }
        });
      }

      if (this.online.role === 'host') {
        body.querySelectorAll('[data-online-seat]').forEach((card) => {
          card.addEventListener('click', () => {
            const seat = Number(card.dataset.onlineSeat);
            if (this.onlineSwapSelected === null) {
              this.onlineSwapSelected = seat;
              this._renderSetupBody();
            } else {
              this.online.swapSeats(this.onlineSwapSelected, seat);
              this.onlineSwapSelected = null;
              this._renderSetupBody();
            }
          });
        });
      }
    }

    /* ========================================================================
       MATCH START & TURN FLOW
       ======================================================================== */
    startConfiguredMatch() {
      clearTimeout(this.aiTimer);
      this.isOnlineClient = false;
      this.inGame = true;
      this.selectedTileUid = null;
      this.lastHumanViewerSeat = null;
      this.privacyPendingSeat = null;

      const players = this._buildPlayersFromSetup();
      this.engine = new G.GoitaEngine({
        targetScore: this.setupConfig.targetScore,
        players
      });

      this.viewerSeat = this.mode === 'online' ? this.online.mySeat : 0;
      this.showScreen('game');
      this.el.resultOverlay.classList.add('hidden');
      this.el.fiveOverlay.classList.add('hidden');
      this.el.privacyOverlay.classList.add('hidden');

      this.startRoundFlow(false);
    }

    startRoundFlow(isRedeal = false) {
      clearTimeout(this.aiTimer);
      this.selectedTileUid = null;
      this.engine.startNewRound(isRedeal);
      G.sound.playDeal();

      const view = this.engine.getViewForSeat(this.viewerSeat);
      this.currentView = view;
      this.renderTable(view);

      if (this.mode === 'online' && this.online.role === 'host') {
        this.online.broadcastState(this.engine, { roundIntro: !isRedeal });
      }

      if (!isRedeal) {
        this.showRoundIntro(view, () => this._scheduleNextStep());
      } else {
        this.showToast(this.settings.lang === 'ja' ? '配り直しました！' : '已重新發牌！');
        setTimeout(() => this._scheduleNextStep(), 600);
      }
    }

    showRoundIntro(view, onDone) {
      this.el.slashTitle.textContent = this.t('roundLabel', view.roundNumber);
      this.el.slashTeamA.textContent = `${view.players[0].name} & ${view.players[2].name}`;
      this.el.slashTeamB.textContent = `${view.players[1].name} & ${view.players[3].name}`;
      this.el.roundIntro.classList.remove('hidden');
      setTimeout(() => {
        this.el.roundIntro.classList.add('hidden');
        if (onDone) onDone();
      }, 1350);
    }

    quitToTitle() {
      clearTimeout(this.aiTimer);
      this.online.destroy();
      this.engine = null;
      this.currentView = null;
      this.inGame = false;
      this.el.resultOverlay.classList.add('hidden');
      this.el.fiveOverlay.classList.add('hidden');
      this.el.privacyOverlay.classList.add('hidden');
      this.el.trackerDrawer.classList.add('hidden');
      this.showScreen('title');
    }

    _scheduleNextStep() {
      if (!this.engine || this.isOnlineClient) return;
      clearTimeout(this.aiTimer);

      const s = this.engine.state;
      if (s.phase === 'round_end' || s.phase === 'match_end') {
        this._broadcastAndRefresh();
        return;
      }

      const activeSeat = s.currentPlayer;
      const activePlayer = this.engine.players[activeSeat];

      if (activePlayer.isAI) {
        const baseDelay = this.settings.aiSpeed === 'fast' ? 380 : 780;
        const jitter = this.settings.aiSpeed === 'fast' ? 140 : 280;
        this.aiTimer = setTimeout(() => {
          if (!this.engine) return;
          const act = G.GoitaAI.chooseAction(this.engine, activeSeat, activePlayer.aiLevel);
          if (act) this._executeActionOnHost(activeSeat, act);
        }, baseDelay + Math.random() * jitter);
        return;
      }

      // Human turn in Local Pass & Play (2-4 humans on same device)
      if (this.mode === 'local') {
        const humanCount = this.engine.players.filter((p) => !p.isAI).length;
        if (humanCount >= 2 && this.lastHumanViewerSeat !== activeSeat) {
          this._showPrivacyCurtain(activeSeat);
          return;
        }
        this.lastHumanViewerSeat = activeSeat;
        if (this.setupConfig.rotateView) {
          this.viewerSeat = activeSeat;
        }
      }

      this.refreshViewFromEngine();
    }

    _showPrivacyCurtain(seat) {
      const p = this.engine.players[seat];
      const teamName = seat % 2 === 0 ? this.t('teamA') : this.t('teamB');
      this.privacyPendingSeat = seat;
      // Hide hand underneath while curtain is shown
      this.el.handBottom.innerHTML = '';
      this.el.privacyBall.src = G.SEAT_BALLS[seat];
      this.el.privacyTitle.textContent = this.t('privacyTitle', p.name);
      this.el.privacySub.textContent = this.t('privacySub', teamName);
      this.el.privacyOverlay.classList.remove('hidden');
    }

    submitHumanAction(action) {
      if (this.isOnlineClient) {
        this.selectedTileUid = null;
        this.online.sendAction(action);
        return;
      }
      if (!this.engine) return;
      const seat = this.engine.state.currentPlayer;
      if (this.mode === 'online' && seat !== this.online.mySeat) return;
      this._executeActionOnHost(seat, action);
    }

    _executeActionOnHost(seat, action) {
      if (!this.engine) return;
      let res = null;

      if (action.type === 'five_pidgey') {
        res = this.engine.resolveFivePidgey(seat, Boolean(action.redeal));
        if (res.ok && res.redealt) {
          this.el.fiveOverlay.classList.add('hidden');
          this.startRoundFlow(true);
          return;
        }
      } else if (action.type === 'pass') {
        res = this.engine.pass(seat);
      } else if (action.type === 'play') {
        res = this.engine.playTile(seat, action.tileUid);
      }

      if (!res || !res.ok) {
        if (res && res.error) this.showToast(res.error);
        return;
      }

      this.selectedTileUid = null;
      this._triggerFeedbackForAction(this.engine.state.lastAction);
      this._broadcastAndRefresh();
      this._scheduleNextStep();
    }

    _broadcastAndRefresh() {
      if (!this.engine) return;
      if (this.mode === 'online' && this.online.role === 'host') {
        this.online.broadcastState(this.engine);
      }
      this.refreshViewFromEngine();
    }

    refreshViewFromEngine() {
      if (!this.engine) return;
      const view = this.engine.getViewForSeat(this.viewerSeat);
      this.currentView = view;
      this.renderTable(view);
    }

    _triggerFeedbackForAction(lastAction) {
      if (!lastAction) return;
      if (lastAction.type === 'pass' || lastAction.type === 'pass_to_free_lead') {
        G.sound.playPass();
        this.showSpeechBubble(lastAction.seat, this.t('actionPass'), 'pass');
        if (lastAction.type === 'pass_to_free_lead') {
          this.showToast(this.t('actionFreeLead'), 1700);
        }
      } else if (lastAction.type === 'fused') {
        G.sound.playClack(0.92, false);
        this.showSpeechBubble(lastAction.seat, this.t('actionFused'), 'fused');
      } else if (lastAction.type === 'defend') {
        G.sound.playDefend();
        this.showSpeechBubble(lastAction.seat, this.t('actionDefend'), 'defend');
      } else if (lastAction.type === 'attack') {
        G.sound.playAttack(lastAction.tile && lastAction.tile.points >= 40);
        this.showSpeechBubble(lastAction.seat, this.t('actionAttack'), 'attack');
      } else if (lastAction.type === 'win') {
        G.sound.playWin(Boolean(lastAction.isDouble));
      }
    }

    /* ========================================================================
       TABLE RENDERING
       ======================================================================== */
    _seatToPosition(seat) {
      // Relative counter-clockwise mapping around viewerSeat:
      // +0 = bottom, +1 = right, +2 = top (partner), +3 = left
      const rel = (seat - this.viewerSeat + 4) % 4;
      return ['bottom', 'right', 'top', 'left'][rel];
    }

    showSpeechBubble(seat, text, styleClass) {
      const pos = this._seatToPosition(seat);
      const el = document.getElementById(`bubble-${pos}`);
      if (!el) return;
      el.textContent = text;
      el.className = `speech-bubble ${styleClass} show`;
      clearTimeout(this.bubbleTimers[pos]);
      this.bubbleTimers[pos] = setTimeout(() => {
        el.classList.remove('show');
      }, 1150);
    }

    renderTable(view) {
      // 1. Top HUD Scores
      const target = view.targetScore;
      this.el.scoreA.textContent = view.teamScores[0];
      this.el.scoreB.textContent = view.teamScores[1];
      this.el.barA.style.width = `${Math.min(100, (view.teamScores[0] / target) * 100)}%`;
      this.el.barB.style.width = `${Math.min(100, (view.teamScores[1] / target) * 100)}%`;
      document.querySelectorAll('.target-score-num').forEach((n) => (n.textContent = target));
      this.el.hudRound.textContent = this.t('roundLabel', view.roundNumber);

      // 2. Four Seats (Headers, Hidden Fans, Played Boards)
      for (let seat = 0; seat < 4; seat++) {
        const pos = this._seatToPosition(seat);
        const player = view.players[seat];
        const hand = view.hands[seat];
        const board = view.boards[seat];
        const isTurn =
          view.currentPlayer === seat &&
          view.phase !== 'round_end' &&
          view.phase !== 'match_end';

        this._renderSeatHeader(pos, seat, player, hand.length, view.dealer === seat, isTurn);
        if (pos !== 'bottom') {
          this._renderOpponentHand(pos, hand);
        }
        this._renderPlayedBoard(pos, seat, board, view);
      }

      // 3. Center Banner & Current Attack Indicator
      this._renderCenterStatus(view);

      // 4. Bottom Interactive Hand & Selection Controls
      this._renderBottomHand(view);

      // 5. Remaining Tile Tracker
      this._renderTracker(view);

      // 6. Modals for 5-Pidgey & Round/Match End
      this._renderPhaseOverlays(view);
    }

    _renderSeatHeader(pos, seat, player, tileCount, isDealer, isTurn) {
      const header = document.getElementById(`seat-header-${pos}`);
      if (!header) return;
      header.classList.toggle('is-turn', isTurn);
      const isPartner = seat === (this.viewerSeat + 2) % 4;
      const teamDot = seat % 2 === 0 ? '#2fa4e7' : '#e7b42f';
      header.innerHTML = `
        <img src="${G.SEAT_BALLS[seat]}" alt="" />
        <span style="color:${pos === 'bottom' ? '#ffe399' : '#fff'};border-bottom:2px solid ${teamDot};">${this._escapeHTML(player.name)}${isPartner ? ` (${this.t('partner')})` : ''}</span>
        ${isDealer ? `<span class="seat-dealer-tag">${this.t('dealer')}</span>` : ''}
        <span class="seat-count-tag">${tileCount}</span>
      `;
    }

    _renderOpponentHand(pos, hand) {
      const container = document.getElementById(`hand-${pos}`);
      if (!container) return;
      container.innerHTML = hand
        .map((t) => {
          const src = t.hidden ? G.TILE_BACK_SVG : t.img;
          return `<img class="opp-mini-tile" src="${src}" alt="" />`;
        })
        .join('');
    }

    _renderPlayedBoard(pos, seat, board, view) {
      const container = document.getElementById(`board-${pos}`);
      if (!container) return;

      const isSelf = seat === this.viewerSeat;
      const revealAll = view.phase === 'round_end' || view.phase === 'match_end';
      const slots = [];

      // Build ordered 8 slots matching CSS grid geometry:
      //   bottom (4x2): Row 0 = inner (defend/fused), Row 1 = outer (attack)
      //   top    (4x2): Row 0 = outer (attack),       Row 1 = inner (defend/fused)
      //   left   (2x4): Col 0 = outer (attack),       Col 1 = inner (defend/fused)
      //   right  (2x4): Col 0 = inner (defend/fused), Col 1 = outer (attack)
      const makeSlotHTML = (pairIndex, role) => {
        const pair = board[pairIndex];
        const isAttackSlot = role === 'outer';
        const isActiveAttack =
          isAttackSlot &&
          view.currentAttack &&
          view.currentAttack.seat === seat &&
          view.currentAttack.pairIndex === pairIndex;

        let content = '';
        let filled = false;

        if (pair) {
          if (role === 'inner' && pair.inner) {
            filled = true;
            const showFace = revealAll || !pair.inner.faceDown;
            const imgSrc = showFace && pair.inner.tile ? pair.inner.tile.img : G.TILE_BACK_SVG;
            content = `<img class="board-tile-img" src="${imgSrc}" alt="" />`;
            // Subtle owner-only reminder badge on own face-down tiles so player remembers for double-score!
            if (pair.inner.faceDown && !revealAll && isSelf && pair.inner.tile) {
              const def = G.PIECE_TYPES[pair.inner.tile.type];
              const rank = this.settings.lang === 'ja' ? def.rankJa : def.rankZh;
              content += `<span class="fused-peek-badge">${rank}</span>`;
            }
          } else if (role === 'outer' && pair.outer) {
            filled = true;
            content = `<img class="board-tile-img" src="${pair.outer.img}" alt="" />`;
          }
        }

        const cls = [
          'board-slot',
          isAttackSlot ? 'slot-attack' : 'slot-inner',
          filled ? 'filled' : '',
          isActiveAttack ? 'active-attack' : ''
        ]
          .filter(Boolean)
          .join(' ');
        return `<div class="${cls}">${content}</div>`;
      };

      if (pos === 'bottom') {
        for (let c = 0; c < 4; c++) slots.push(makeSlotHTML(c, 'inner'));
        for (let c = 0; c < 4; c++) slots.push(makeSlotHTML(c, 'outer'));
      } else if (pos === 'top') {
        for (let c = 0; c < 4; c++) slots.push(makeSlotHTML(c, 'outer'));
        for (let c = 0; c < 4; c++) slots.push(makeSlotHTML(c, 'inner'));
      } else if (pos === 'left') {
        for (let r = 0; r < 4; r++) {
          slots.push(makeSlotHTML(r, 'outer'));
          slots.push(makeSlotHTML(r, 'inner'));
        }
      } else {
        // right
        for (let r = 0; r < 4; r++) {
          slots.push(makeSlotHTML(r, 'inner'));
          slots.push(makeSlotHTML(r, 'outer'));
        }
      }

      container.innerHTML = slots.join('');
    }

    _renderCenterStatus(view) {
      const isMyTurn =
        view.currentPlayer === this.viewerSeat &&
        !view.players[this.viewerSeat].isAI &&
        view.phase !== 'round_end' &&
        view.phase !== 'match_end';

      const activePlayer = view.players[view.currentPlayer];
      this.el.turnBannerBall.src = G.SEAT_BALLS[view.currentPlayer];
      this.el.turnBanner.classList.toggle('your-turn', isMyTurn);

      let bannerText = '';
      let hintText = '';

      if (view.phase === 'round_end' || view.phase === 'match_end') {
        bannerText = this.t('roundWinTitle');
      } else if (view.phase === 'five_pidgey') {
        bannerText = this.t('fivePidgeyTitle');
      } else if (isMyTurn) {
        if (view.phase === 'fused') {
          const isFirstTurn = view.boards[this.viewerSeat].length === 0 && view.dealer === this.viewerSeat;
          bannerText = isFirstTurn ? this.t('yourTurnDealer') : this.t('yourTurnFused');
          hintText = this.t('hintFused');
        } else if (view.phase === 'attack') {
          bannerText = this.t('yourTurnAttack');
          hintText = this.t('hintAttack');
        } else if (view.phase === 'defend') {
          bannerText = this.t('yourTurnDefend');
          if (view.legalTileUids.length === 0) {
            hintText = this.settings.lang === 'ja' ? '受けられるコマがありません（なしを選択）' : '手牌無可接的牌，請點擊「なし / PASS」';
          } else {
            hintText = this.t('kingHintDefend');
          }
        }
      } else {
        bannerText = this.t('waitTurn', activePlayer ? activePlayer.name : '');
      }

      this.el.turnBannerText.textContent = bannerText;
      this.el.phaseHint.textContent = hintText;

      // Active Attack Indicator
      if (view.currentAttack && view.currentAttack.tile) {
        const atk = view.currentAttack.tile;
        this.el.centerAttack.classList.remove('hidden');
        this.el.centerAttackImg.src = atk.img;
        this.el.centerAttackName.textContent = G.getPieceName(atk, this.settings.lang);
        this.el.centerAttackPts.textContent = `${atk.points} pt`;
      } else {
        this.el.centerAttack.classList.add('hidden');
      }
    }

    _renderBottomHand(view) {
      const container = this.el.handBottom;
      const hand = view.hands[this.viewerSeat] || [];
      const isMyTurn =
        view.currentPlayer === this.viewerSeat &&
        !view.players[this.viewerSeat].isAI &&
        (view.phase === 'fused' || view.phase === 'attack' || view.phase === 'defend');

      const legalSet = new Set(isMyTurn ? view.legalTileUids : []);
      if (this.selectedTileUid && !legalSet.has(this.selectedTileUid)) {
        this.selectedTileUid = null;
      }

      // Action buttons (PASS & Confirm)
      const showPass = isMyTurn && view.phase === 'defend';
      this.el.btnPass.classList.toggle('hidden', !showPass);
      if (showPass && legalSet.size === 0) {
        this.el.btnPass.style.boxShadow = '0 0 14px rgba(255, 216, 77, 0.9)';
      } else {
        this.el.btnPass.style.boxShadow = '';
      }

      const selectedTile = hand.find((t) => t.uid === this.selectedTileUid);
      this.el.btnConfirmPlay.classList.toggle('hidden', !selectedTile);

      if (selectedTile) {
        const phaseWord =
          view.phase === 'fused'
            ? this.t('actionFused')
            : view.phase === 'defend'
            ? this.t('actionDefend')
            : this.t('actionAttack');
        this.el.selectionInfo.textContent = `${phaseWord} ${G.getPieceName(selectedTile, this.settings.lang)} (${selectedTile.points}pt)`;
      } else if (isMyTurn) {
        this.el.selectionInfo.textContent =
          legalSet.size > 0
            ? (this.settings.quickTap ? '' : this.t('tapToConfirm'))
            : '';
      } else {
        this.el.selectionInfo.textContent = '';
      }

      container.innerHTML = '';
      hand.forEach((tile) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'hand-tile';
        btn.setAttribute('role', 'listitem');

        if (tile.hidden) {
          btn.classList.add('disabled');
          btn.innerHTML = `<img src="${G.TILE_BACK_SVG}" alt="" />`;
          container.appendChild(btn);
          return;
        }

        const isLegal = legalSet.has(tile.uid);
        const isSelected = tile.uid === this.selectedTileUid;

        if (isMyTurn) {
          btn.classList.add(isLegal ? 'playable' : 'disabled');
        }
        if (isSelected) {
          btn.classList.add('selected');
        }

        const badgeText = isSelected
          ? view.phase === 'fused'
            ? '伏せ'
            : view.phase === 'defend'
            ? '受け'
            : '攻め'
          : '';

        btn.innerHTML = `
          ${badgeText ? `<span class="hand-tile-badge">${badgeText}</span>` : ''}
          <img src="${tile.img}" alt="${G.getPieceName(tile, this.settings.lang)}" draggable="false" />
        `;

        // Smooth unified pointer handling: supports BOTH tap AND drag-up-to-play on iPhone/iPad/Desktop!
        this._attachTileInteraction(btn, tile, isMyTurn, isLegal, view);
        container.appendChild(btn);
      });
    }

    _attachTileInteraction(btn, tile, isMyTurn, isLegal, view) {
      let startX = 0;
      let startY = 0;
      let isDragging = false;
      let draggedFarEnough = false;

      btn.addEventListener('pointerdown', (e) => {
        if (!isMyTurn) return;
        if (!isLegal) {
          // Helpful explanation when tapping an illegal tile (especially Mewtwo/Mew attack rule!)
          if (view.phase === 'attack' && tile.type === 'king') {
            this.showToast(this.t('kingHintAttackBlocked'), 3000);
          } else if (view.phase === 'defend' && tile.type === 'king') {
            this.showToast(this.t('kingHintDefend'), 2600);
          }
          return;
        }

        startX = e.clientX;
        startY = e.clientY;
        isDragging = true;
        draggedFarEnough = false;
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      });

      btn.addEventListener('pointermove', (e) => {
        if (!isDragging || !isLegal) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.hypot(dx, dy) > 10) {
          btn.classList.add('dragging');
          btn.style.transform = `translate(${dx * 0.6}px, ${Math.min(10, dy)}px) scale(1.08)`;
          draggedFarEnough = dy < -48;
        }
      });

      const finishGesture = (e, cancelled = false) => {
        if (!isDragging) return;
        isDragging = false;
        const dx = e ? e.clientX - startX : 0;
        const dy = e ? e.clientY - startY : 0;
        btn.classList.remove('dragging');
        btn.style.transform = '';

        if (cancelled) return;

        // Dragged upward onto table -> immediate play!
        if (draggedFarEnough) {
          this.submitHumanAction({ type: 'play', tileUid: tile.uid });
          return;
        }

        // Regular Tap
        if (Math.hypot(dx, dy) < 16) {
          if (this.settings.quickTap) {
            this.submitHumanAction({ type: 'play', tileUid: tile.uid });
          } else if (this.selectedTileUid === tile.uid) {
            // Second tap confirms play!
            this.submitHumanAction({ type: 'play', tileUid: tile.uid });
          } else {
            // First tap selects and lifts tile cleanly
            G.sound.playSelect();
            this.selectedTileUid = tile.uid;
            this.renderTable(this.currentView);
          }
        }
      };

      btn.addEventListener('pointerup', (e) => finishGesture(e, false));
      btn.addEventListener('pointercancel', (e) => finishGesture(e, true));
    }

    _renderTracker(view) {
      const counts = view.unseenCounts || {};
      this.el.trackerGrid.innerHTML = G.TYPE_ORDER.map((type) => {
        const def = G.PIECE_TYPES[type];
        const rem = counts[type] !== undefined ? counts[type] : def.count;
        const label = this.settings.lang === 'ja' ? def.ja : def.zh;
        return `
          <div class="tracker-item ${rem === 0 ? 'zero' : ''}">
            <img src="${def.img}" alt="" />
            <div class="tracker-item-meta">
              <strong>${label}</strong>
              <span>${this.t('trackerUnseen')} ${rem} / ${def.count}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    _renderPhaseOverlays(view) {
      // 1. 5-Pidgey Partner Decision Overlay
      if (view.phase === 'five_pidgey' && view.activeFivePidgey) {
        const { ownerSeat, partnerSeat } = view.activeFivePidgey;
        const canDecide = partnerSeat === this.viewerSeat && !view.players[partnerSeat].isAI;
        if (canDecide) {
          this.el.fiveText.textContent = this.t(
            'fivePidgeyAsk',
            view.players[ownerSeat].name,
            view.players[partnerSeat].name
          );
          this.el.fiveOverlay.classList.remove('hidden');
        } else {
          this.el.fiveOverlay.classList.add('hidden');
        }
      } else {
        this.el.fiveOverlay.classList.add('hidden');
      }

      // 2. Round / Match End Overlay
      if ((view.phase === 'round_end' || view.phase === 'match_end') && view.roundResult) {
        this._renderResultOverlay(view);
      } else {
        this.el.resultOverlay.classList.add('hidden');
      }
    }

    _renderResultOverlay(view) {
      const res = view.roundResult;
      const isMatchEnd = view.phase === 'match_end';
      const winner = view.players[res.winnerSeat];
      const teamName = res.winningTeam === 0 ? this.t('teamA') : this.t('teamB');

      if (res.reason === 'special_pidgey') {
        this.el.resultBadge.textContent = this.t('specialHandBadge', res.pawnCount);
      } else if (res.isDouble) {
        this.el.resultBadge.textContent = this.t('doubleBadge');
      } else {
        this.el.resultBadge.textContent = this.t('roundLabel', view.roundNumber);
      }

      this.el.resultTitle.textContent = isMatchEnd
        ? `${teamName} ${this.t('matchWinTitle')}`
        : this.t('roundWinTitle');

      this.el.resultWinnerRow.innerHTML = `
        <img src="${G.SEAT_BALLS[res.winnerSeat]}" alt="" />
        <span>${this._escapeHTML(winner.name)}（${teamName}）</span>
      `;

      // Show winning tile (+ revealed 7th face-down tile if double-score!)
      let tilesHTML = '';
      if (res.revealedFusedTile) {
        tilesHTML += `<img src="${res.revealedFusedTile.img}" alt="" />`;
      }
      if (res.winningTile) {
        tilesHTML += `<img src="${res.winningTile.img}" alt="" />`;
      }
      this.el.resultTiles.innerHTML = tilesHTML;

      this.el.resultPoints.innerHTML = `
        +${res.points} pt
        ${res.isDouble ? `<span class="result-double-tag">×2</span>` : ''}
      `;

      this.el.resultScoreboard.innerHTML = `
        <div class="res-team-box">
          <span>${this.t('teamA')}（${this._escapeHTML(view.players[0].name)} & ${this._escapeHTML(view.players[2].name)}）</span>
          <strong>${view.teamScores[0]} <small style="font-size:12px;opacity:0.6">/ ${view.targetScore}</small></strong>
        </div>
        <div class="res-team-box">
          <span>${this.t('teamB')}（${this._escapeHTML(view.players[1].name)} & ${this._escapeHTML(view.players[3].name)}）</span>
          <strong>${view.teamScores[1]} <small style="font-size:12px;opacity:0.6">/ ${view.targetScore}</small></strong>
        </div>
      `;

      if (this.isOnlineClient) {
        this.el.resultBtnRow.innerHTML = `
          <button class="secondary-goita-btn" type="button" disabled>${this.settings.lang === 'ja' ? 'ホストの操作を待っています…' : '等待房主開始下一局…'}</button>
        `;
      } else if (isMatchEnd) {
        this.el.resultBtnRow.innerHTML = `
          <button id="btn-res-replay" class="primary-goita-btn" type="button">${this.t('playAgain')}</button>
          <button id="btn-res-title" class="secondary-goita-btn" type="button">${this.t('backToTitle')}</button>
        `;
        document.getElementById('btn-res-replay').addEventListener('click', () => this.startConfiguredMatch());
        document.getElementById('btn-res-title').addEventListener('click', () => this.quitToTitle());
      } else {
        this.el.resultBtnRow.innerHTML = `
          <button id="btn-res-next" class="primary-goita-btn" type="button">${this.t('nextRound')}</button>
        `;
        document.getElementById('btn-res-next').addEventListener('click', () => {
          this.el.resultOverlay.classList.add('hidden');
          this.startRoundFlow(false);
        });
      }

      this.el.resultOverlay.classList.remove('hidden');
    }

    /* ========================================================================
       OFFICIAL RULES & PIECE GALLERY MODAL
       ======================================================================== */
    _renderRulesModal() {
      const isJa = this.settings.lang === 'ja';
      const pieceCards = [];
      for (const type of G.TYPE_ORDER) {
        const def = G.PIECE_TYPES[type];
        for (const v of def.variants) {
          pieceCards.push(`
            <div class="rules-piece-card">
              <img src="${v.img}" alt="${v.ja}" />
              <strong>${isJa ? `${v.ja}（${v.rank}）` : `${v.zh}（${v.rank}）`}</strong>
              <span>${def.points} pt · ${type === 'king' ? (isJa ? '王玉 計2枚' : '王玉 共2張') : (isJa ? `${def.count}枚` : `共 ${def.count} 張`)}</span>
            </div>
          `);
        }
      }

      this.el.rulesContent.innerHTML = `
        <div class="rules-box">
          <h3>${isJa ? '基本ルール（日本ごいた協会認定）' : '基本玩法（官方認證規則）'}</h3>
          <ul>
            <li>${isJa ? '4人（向かい合う2人が味方ペア）で32枚のコマを8枚ずつ配ります。' : '4 人分兩隊（對家為同隊隊友），共 32 張牌，每人發 8 張。'}</li>
            <li>${isJa ? '反時計回りに進行し、誰よりも早く8枚すべて出し切った人が「あがり」！' : '採逆時針輪流進行，最快把手牌 8 張全部出完者即「胡牌（あがり）」！'}</li>
            <li>${isJa ? '親は「伏せ（裏向き1枚）」→「攻め（表向き1枚）」の順に出します。' : '親家（先手）先蓋 1 張「伏せ（蓋牌）」，再出 1 張「攻め（攻牌）」。'}</li>
            <li>${isJa ? '他の人は同じ種類のコマで「受け」→好きなコマで「攻め」、出せない・出したくない時は「なし（パス）」。' : '下家可用相同牌「受け（接牌）」並立刻再出 1 張「攻め（攻牌）」，或喊「なし（PASS）」。'}</li>
            <li>${isJa ? '全員パスしたら最後に攻めた人が再び親になり、「伏せ」→「攻め」で続行します。' : '若其餘 3 人全數 PASS，最後攻牌者獲得自由先手，可重新「伏せ → 攻め」。'}</li>
            <li>${isJa ? 'あがりコマの点数がチームに入り、先に150点到達したチームの勝利！' : '胡牌最後一張攻牌的分數計入隊伍總分，率先達到 150 分的隊伍獲勝！'}</li>
          </ul>
        </div>

        <div class="rules-box">
          <h3>${isJa ? '特殊ルール①：ミュウツー（王）／ミュウ（玉）' : '特殊規則①：超夢（王）／夢幻（玉）'}</h3>
          <ul>
            <li>${isJa ? 'ミュウツーとミュウは同じコマ（計2枚・50点）として扱います。' : '超夢與夢幻視為同一種牌（共 2 張，各 50 分）。'}</li>
            <li>${isJa ? '【受け】「コラッタ（香）」と「ポッポ（し）」以外のすべてのコマを受けられます！' : '【接牌】可抵擋除了「小拉達（香）」與「波波（し）」以外的所有牌！'}</li>
            <li>${isJa ? '【攻め】①既に場に王/玉が出ている ②自分が2枚とも持っている ③最後のあがりコマ、のいずれかのみ攻められます。' : '【攻牌】僅於 ①場上已有王/玉亮出 ②自己同時持有2張 ③作為最後第8張胡牌 時才可攻出。'}</li>
          </ul>
        </div>

        <div class="rules-box">
          <h3>${isJa ? '特殊ルール②：倍付け＆ポッポ手役（5〜8し）' : '特殊規則②：倍付け（加倍得分）與波波手役'}</h3>
          <ul>
            <li>${isJa ? '【倍付け】7枚目を「伏せ」て出し、8枚目（あがり）が同じ種類のコマなら得点2倍！' : '【倍付け ×2】最後第 7 張以「伏せ（蓋牌）」蓋出，且第 8 張胡牌與第 7 張同種時，得分加倍！'}</li>
            <li>${isJa ? '【五し】初期手札にポッポ5枚：相棒が「勝負続行」か「配り直し」を決定。' : '【五波波】起手 5 張波波：由隊友決定「繼續對局」或「重新發牌」。'}</li>
            <li>${isJa ? '【六し】ポッポ6枚：即あがり（残り2枚の高い方の点数。同じ種類なら2倍！）。' : '【六波波】起手 6 張波波：直接胡牌，得剩餘 2 張中較高分者（若兩張相同則 ×2 倍！）。'}</li>
            <li>${isJa ? '【七し】ポッポ7枚：即あがり（残り1枚の点数が2倍！）。' : '【七波波】起手 7 張波波：直接胡牌，得剩餘 1 張分數 ×2 倍！'}</li>
            <li>${isJa ? '【八し】ポッポ8枚：即あがり（100点獲得！）。' : '【八波波】起手 8 張波波：役滿直接胡牌，獲得 100 分！'}</li>
          </ul>
        </div>

        <div class="rules-piece-grid">${pieceCards.join('')}</div>
      `;
    }

    _escapeHTML(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }

    _escapeAttr(str) {
      return this._escapeHTML(str).replace(/"/g, '&quot;');
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    G.app = new GoitaApp();
  });
})(window.Goita = window.Goita || {});
