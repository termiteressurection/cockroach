// REST + real-time WebSocket client for CARAPACE's own backend server.

export class CarapaceNet {
  constructor(handlers) {
    this.handlers = handlers;
    this.clientId = loadOrCreateClientId();
    this.ws = null;
    this.roomId = 'kitchen';
    this.connected = false;
    this.stateTimer = 0;
  }

  async fetchRooms() {
    const res = await fetch('/api/rooms');
    const data = await res.json();
    return data.rooms;
  }

  async fetchProfile() {
    const res = await fetch(`/api/profile?clientId=${encodeURIComponent(this.clientId)}`);
    const data = await res.json();
    return data.profile;
  }

  async saveProfile(profile) {
    const res = await fetch('/api/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...profile, clientId: this.clientId }),
    });
    const data = await res.json();
    return data.profile;
  }

  async fetchRoomState(roomId) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/state`);
    return res.json();
  }

  async collectNode(roomId, nodeId, author) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/collect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nodeId, author }),
    });
    return res.json();
  }

  async addGlyph(roomId, glyph) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/glyphs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(glyph),
    });
    return res.json();
  }

  async addMemory(roomId, text, author) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/memories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'note', text, author }),
    });
    return res.json();
  }

  async setWeather(roomId, weather, worldTime) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/weather`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weather, worldTime }),
    });
    return res.json();
  }

  connectWS(roomId) {
    this.roomId = roomId;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room_switch', roomId }));
      return;
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws?room=${encodeURIComponent(roomId)}&clientId=${encodeURIComponent(this.clientId)}`;
    try {
      this.ws = new WebSocket(url);
    } catch {
      this.handlers.onConnection?.(false);
      return;
    }

    this.ws.addEventListener('open', () => {
      this.connected = true;
      this.handlers.onConnection?.(true);
      if (this.roomId) {
        this.ws.send(JSON.stringify({ type: 'room_switch', roomId: this.roomId }));
      }
    });
    this.ws.addEventListener('close', () => {
      this.connected = false;
      this.handlers.onConnection?.(false);
      setTimeout(() => {
        if (!this.connected) this.connectWS(this.roomId);
      }, 2500);
    });
    this.ws.addEventListener('error', () => {
      this.connected = false;
      this.handlers.onConnection?.(false);
    });
    this.ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        this.handlers.onMessage?.(msg);
      } catch {
        // Ignore malformed messages
      }
    });
  }

  sendState(state, dt) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.stateTimer += dt;
    if (this.stateTimer < 0.085) return; // ~12 Hz silky broadcast
    this.stateTimer = 0;
    this.ws.send(JSON.stringify({ type: 'state', ...state }));
  }

  sendChirp(payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'chirp', ...payload }));
  }
}

function loadOrCreateClientId() {
  try {
    const existing = localStorage.getItem('carapace_client_id');
    if (existing && existing.length >= 6) return existing;
    const id = `c-${crypto.randomUUID ? crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14)}`;
    localStorage.setItem('carapace_client_id', id);
    return id;
  } catch {
    return `c-${Math.random().toString(36).slice(2, 12)}`;
  }
}
