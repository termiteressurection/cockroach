// Zero-dependency RFC 6455 WebSocket upgrade + framing engine for CARAPACE multiplayer rooms.

import crypto from 'node:crypto';

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 64 * 1024;

export function upgradeToWebSocket(req, socket) {
  const key = req.headers['sec-websocket-key'];
  const upgrade = String(req.headers.upgrade || '').toLowerCase();
  if (!key || upgrade !== 'websocket') {
    socket.destroy();
    return null;
  }

  const accept = crypto.createHash('sha1').update(key + WS_MAGIC).digest('base64');
  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );

  let buffer = Buffer.alloc(0);
  let closed = false;
  let onMessage = () => {};
  let onClose = () => {};

  const conn = {
    sendJSON(obj) {
      if (closed || socket.destroyed) return;
      const payload = Buffer.from(JSON.stringify(obj), 'utf8');
      socket.write(encodeFrame(0x1, payload));
    },
    close(code = 1000) {
      if (closed) return;
      closed = true;
      if (!socket.destroyed) {
        const body = Buffer.alloc(2);
        body.writeUInt16BE(code, 0);
        try {
          socket.write(encodeFrame(0x8, body));
          socket.end();
        } catch {
          socket.destroy();
        }
      }
      onClose();
    },
    setHandlers(handlers) {
      if (handlers.onMessage) onMessage = handlers.onMessage;
      if (handlers.onClose) onClose = handlers.onClose;
    },
    get isClosed() {
      return closed;
    },
  };

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let length = b1 & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        const hi = buffer.readUInt32BE(2);
        const lo = buffer.readUInt32BE(6);
        if (hi !== 0 || lo > MAX_PAYLOAD_BYTES) {
          conn.close(1009);
          return;
        }
        length = lo;
        offset = 10;
      }

      if (length > MAX_PAYLOAD_BYTES) {
        conn.close(1009);
        return;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + length) return;

      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;
      const payload = Buffer.from(buffer.subarray(offset, offset + length));
      buffer = buffer.subarray(offset + length);

      if (maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x8) {
        conn.close(1000);
        return;
      }
      if (opcode === 0x9) {
        if (!socket.destroyed) socket.write(encodeFrame(0xA, payload));
        continue;
      }
      if (opcode === 0x1) {
        try {
          const parsed = JSON.parse(payload.toString('utf8'));
          onMessage(parsed);
        } catch {
          // Ignore malformed client frames cleanly
        }
      }
    }
  });

  socket.on('close', () => {
    if (!closed) {
      closed = true;
      onClose();
    }
  });
  socket.on('error', () => {
    if (!closed) {
      closed = true;
      onClose();
    }
  });

  return conn;
}

function encodeFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, payload]);
}
