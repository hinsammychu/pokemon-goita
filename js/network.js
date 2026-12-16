(function (G) {
  'use strict';

  const PEER_PREFIX = 'pkmn-goita-v1-';
  const PEERJS_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';

  /**
   * Lightweight PeerJS WebRTC Host/Client manager for 2-4 player online rooms.
   * Loaded lazily so local/offline play never depends on external scripts.
   */
  class OnlineManager {
    constructor() {
      this.peer = null;
      this.role = null; // 'host' | 'client'
      this.roomCode = '';
      this.mySeat = 0;
      this.connections = new Map(); // seat -> DataConnection (host only)
      this.hostConn = null;         // DataConnection (client only)
      this.lobbySeats = [];         // [{ seat, name, isHuman, peerId }]
      this.onLobbyUpdate = null;
      this.onStateReceived = null;
      this.onClientAction = null;
      this.onStatusChange = null;
      this.onError = null;
      this._sdkPromise = null;
    }

    loadSDK() {
      if (window.Peer) return Promise.resolve();
      if (this._sdkPromise) return this._sdkPromise;
      this._sdkPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = PEERJS_CDN;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
          this._sdkPromise = null;
          reject(new Error('無法載入連線模組（請確認網路連線）'));
        };
        document.head.appendChild(script);
      });
      return this._sdkPromise;
    }

    static generateCode() {
      const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      return code;
    }

    destroy() {
      try {
        for (const conn of this.connections.values()) {
          try { conn.close(); } catch (_) {}
        }
        this.connections.clear();
        if (this.hostConn) {
          try { this.hostConn.close(); } catch (_) {}
          this.hostConn = null;
        }
        if (this.peer) {
          try { this.peer.destroy(); } catch (_) {}
          this.peer = null;
        }
      } catch (_) {}
      this.role = null;
      this.roomCode = '';
    }

    async createRoom(hostName, aiNames = ['小霞', '小剛', '小茂']) {
      this.destroy();
      await this.loadSDK();
      this.role = 'host';
      this.mySeat = 0;
      this.roomCode = OnlineManager.generateCode();

      this.lobbySeats = [
        { seat: 0, name: hostName || '房主', isHuman: true, isHost: true, peerId: 'HOST' },
        { seat: 1, name: `${aiNames[0]} (AI)`, isHuman: false, isHost: false, peerId: null },
        { seat: 2, name: `${aiNames[1]} (AI)`, isHuman: false, isHost: false, peerId: null },
        { seat: 3, name: `${aiNames[2]} (AI)`, isHuman: false, isHost: false, peerId: null }
      ];

      return new Promise((resolve, reject) => {
        const peer = new window.Peer(PEER_PREFIX + this.roomCode, { debug: 1 });
        this.peer = peer;

        peer.on('open', () => {
          if (this.onLobbyUpdate) this.onLobbyUpdate(this.lobbySeats, this.roomCode, 0);
          resolve(this.roomCode);
        });

        peer.on('connection', (conn) => {
          conn.on('data', (msg) => this._handleHostReceive(conn, msg));
          conn.on('close', () => this._handleClientDisconnect(conn));
          conn.on('error', () => this._handleClientDisconnect(conn));
        });

        peer.on('error', (err) => {
          if (this.onError) this.onError(err.message || String(err));
          reject(err);
        });
      });
    }

    async joinRoom(code, playerName) {
      this.destroy();
      await this.loadSDK();
      this.role = 'client';
      this.roomCode = String(code || '').trim().toUpperCase();
      if (!this.roomCode) throw new Error('請輸入房間代碼');

      return new Promise((resolve, reject) => {
        const peer = new window.Peer(undefined, { debug: 1 });
        this.peer = peer;
        let settled = false;

        peer.on('open', () => {
          const conn = peer.connect(PEER_PREFIX + this.roomCode, { reliable: true });
          this.hostConn = conn;

          const timeout = setTimeout(() => {
            if (!settled) {
              settled = true;
              reject(new Error('連線逾時，請確認房間代碼是否正確'));
            }
          }, 12000);

          conn.on('open', () => {
            conn.send({ type: 'join', name: playerName || '玩家' });
          });

          conn.on('data', (msg) => {
            if (msg.type === 'welcome') {
              clearTimeout(timeout);
              this.mySeat = msg.seat;
              this.lobbySeats = msg.lobbySeats;
              if (!settled) {
                settled = true;
                resolve({ seat: msg.seat, lobbySeats: msg.lobbySeats });
              }
              if (this.onLobbyUpdate) this.onLobbyUpdate(this.lobbySeats, this.roomCode, this.mySeat);
            } else if (msg.type === 'lobby') {
              this.lobbySeats = msg.lobbySeats;
              const mine = this.lobbySeats.find((s) => s.peerId === this.peer.id);
              if (mine) this.mySeat = mine.seat;
              if (this.onLobbyUpdate) this.onLobbyUpdate(this.lobbySeats, this.roomCode, this.mySeat);
            } else if (msg.type === 'state') {
              if (this.onStateReceived) this.onStateReceived(msg.view, msg.meta || {});
            } else if (msg.type === 'error') {
              clearTimeout(timeout);
              if (!settled) {
                settled = true;
                reject(new Error(msg.message));
              } else if (this.onError) {
                this.onError(msg.message);
              }
            }
          });

          conn.on('close', () => {
            if (this.onStatusChange) this.onStatusChange('disconnected');
          });
        });

        peer.on('error', (err) => {
          if (!settled) {
            settled = true;
            reject(new Error(err.type === 'peer-unavailable' ? '找不到此房間代碼' : (err.message || '連線失敗')));
          } else if (this.onError) {
            this.onError(err.message || '連線中斷');
          }
        });
      });
    }

    _handleHostReceive(conn, msg) {
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'join') {
        // Assign first empty AI seat (prefer seat 2 partner first if 2nd player, or sequential 1,2,3)
        const emptySeat = this.lobbySeats.find((s) => !s.isHuman);
        if (!emptySeat) {
          conn.send({ type: 'error', message: '房間已滿（最多 4 人）' });
          setTimeout(() => conn.close(), 300);
          return;
        }
        emptySeat.isHuman = true;
        emptySeat.name = (msg.name || `玩家${emptySeat.seat + 1}`).slice(0, 12);
        emptySeat.peerId = conn.peer;
        this.connections.set(conn.peer, conn);

        conn.send({
          type: 'welcome',
          seat: emptySeat.seat,
          lobbySeats: this.lobbySeats
        });
        this.broadcastLobby();
        return;
      }

      if (msg.type === 'action') {
        const seatObj = this.lobbySeats.find((s) => s.peerId === conn.peer);
        if (seatObj && this.onClientAction) {
          this.onClientAction(seatObj.seat, msg.action);
        }
      }
    }

    _handleClientDisconnect(conn) {
      this.connections.delete(conn.peer);
      const seatObj = this.lobbySeats.find((s) => s.peerId === conn.peer);
      if (seatObj) {
        seatObj.isHuman = false;
        seatObj.peerId = null;
        seatObj.name = `AI ${seatObj.seat + 1}`;
        this.broadcastLobby();
        if (this.onStatusChange) this.onStatusChange('peer_left', seatObj.seat);
      }
    }

    swapSeats(seatA, seatB) {
      if (this.role !== 'host' || seatA === seatB) return;
      const a = this.lobbySeats[seatA];
      const b = this.lobbySeats[seatB];
      const tmp = { name: a.name, isHuman: a.isHuman, isHost: a.isHost, peerId: a.peerId };
      a.name = b.name; a.isHuman = b.isHuman; a.isHost = b.isHost; a.peerId = b.peerId;
      b.name = tmp.name; b.isHuman = tmp.isHuman; b.isHost = tmp.isHost; b.peerId = tmp.peerId;
      const hostObj = this.lobbySeats.find((s) => s.isHost);
      if (hostObj) this.mySeat = hostObj.seat;
      this.broadcastLobby();
    }

    broadcastLobby() {
      if (this.role !== 'host') return;
      for (const conn of this.connections.values()) {
        try {
          conn.send({ type: 'lobby', lobbySeats: this.lobbySeats });
        } catch (_) {}
      }
      if (this.onLobbyUpdate) this.onLobbyUpdate(this.lobbySeats, this.roomCode, this.mySeat);
    }

    broadcastState(engine, meta = {}) {
      if (this.role !== 'host') return;
      for (const seatObj of this.lobbySeats) {
        if (seatObj.peerId && seatObj.peerId !== 'HOST') {
          const conn = this.connections.get(seatObj.peerId);
          if (conn && conn.open) {
            try {
              conn.send({
                type: 'state',
                view: engine.getViewForSeat(seatObj.seat),
                meta
              });
            } catch (_) {}
          }
        }
      }
    }

    sendAction(action) {
      if (this.role === 'client' && this.hostConn && this.hostConn.open) {
        this.hostConn.send({ type: 'action', action });
      }
    }
  }

  G.OnlineManager = OnlineManager;
})(window.Goita = window.Goita || {});
