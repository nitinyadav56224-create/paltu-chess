export class OnlineRoomClient {
  constructor(onRemoteEvent, onStatusChange) {
    this.onRemoteEvent = onRemoteEvent;
    this.onStatusChange = onStatusChange;
    this.client = null;
    this.roomCode = null;
    this.role = null; // "w" (host) or "b" (guest)
    this.peerId = "u_" + Math.random().toString(36).slice(2, 9);
    this.connected = false;
  }

  getTopic(code) { return `paltu/chess/v1/rooms/${code}`; }

  async connect(roomCode, role) {
    this.disconnect();
    this.roomCode = roomCode.trim().toUpperCase();
    this.role = role;
    this.onStatusChange(`Connecting to room ${this.roomCode}...`);
    try {
      const mqttMod = await import("https://esm.sh/mqtt@5.10.1/dist/mqtt.esm.js");
      const mqttConnect = mqttMod.connect || mqttMod.default?.connect;
      this.client = mqttConnect("wss://broker.emqx.io:8084/mqtt", {
        clientId: "paltu_" + this.peerId,
        clean: true,
        connectTimeout: 8000,
        reconnectPeriod: 4000
      });
      this.client.on("connect", () => {
        this.connected = true;
        this.client.subscribe(this.getTopic(this.roomCode));
        this.send({ kind: "HELLO", role: this.role });
        this.onStatusChange(`Connected! Room ${this.roomCode} (${this.role === "w" ? "White" : "Black"}) 🟢`);
      });
      this.client.on("message", (_topic, payload) => {
        try {
          const msg = JSON.parse(payload.toString());
          if (!msg || msg.sender === this.peerId) return;
          if (msg.kind === "HELLO") {
            this.onStatusChange(`Opponent joined Room ${this.roomCode}! Playing Live 🟢`);
            return;
          }
          this.onRemoteEvent(msg);
        } catch {}
      });
      this.client.on("error", () => {
        this.onStatusChange(`Connection issue on Room ${this.roomCode} — retrying...`);
      });
    } catch (err) {
      this.onStatusChange("Offline / relay unavailable — Local & vs Bot play active.");
    }
  }

  send(data) {
    if (!this.client || !this.connected || !this.roomCode) return;
    try {
      this.client.publish(this.getTopic(this.roomCode), JSON.stringify({ ...data, sender: this.peerId }));
    } catch {}
  }

  disconnect() {
    if (this.client) {
      try { this.client.end(true); } catch {}
    }
    this.client = null;
    this.connected = false;
    this.roomCode = null;
    this.role = null;
  }
}
