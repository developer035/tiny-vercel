import { io } from 'socket.io-client';
import { CONFIG } from './config';

const MAX_REFUSALS = 5;
const RETRY_DELAY_MS = 2000;

let socket = null;
let getSessionToken = null;

/**
 * Tells the socket how to get the signed-in user's session token.
 */
export function configureSocketAuth(getToken) {
  getSessionToken = getToken;
}

/**
 * Drops the connection, for example when the user signs out. The next subscriber opens a new one.
 */
export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

export function getSocket() {
  if (!socket) {
    const created = io(CONFIG.WS_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      // Called on every connect and reconnect, because session tokens are short-lived
      auth: (send) => {
        Promise.resolve(getSessionToken?.())
          .then((token) => send({ token }))
          .catch(() => send({}));
      },
    });

    let refusals = 0;
    created.on('connect', () => {
      refusals = 0;
      console.log('Socket.io connected to:', CONFIG.WS_URL);
    });

    created.on('connect_error', (err) => {
      console.warn('Socket.io connection warning:', err.message);
      // Socket.io does not retry by itself when the server refuses a connection
      if (!created.active && refusals < MAX_REFUSALS) {
        refusals += 1;
        setTimeout(() => {
          if (socket === created) created.connect();
        }, RETRY_DELAY_MS);
      }
    });
    socket = created;
  }
  return socket;
}

export function subscribeToLogs(projectSlug, onMessage) {
  const s = getSocket();
  const channel = `logs:${projectSlug}`;

  // The server forgets rooms on disconnect, so join again after every connect
  const join = () => s.emit('subscribe', channel);
  s.on('connect', join);
  if (s.connected) join();

  const handleMessage = (rawMessage) => {
    try {
      const payload = typeof rawMessage === 'string' ? JSON.parse(rawMessage) : rawMessage;
      // Discard messages meant for another project if on a shared socket
      if (payload.project && payload.project !== projectSlug) return;
      onMessage(payload);
    } catch {
      onMessage({ log: String(rawMessage), level: 'info', stage: 'build' });
    }
  };

  s.on('message', handleMessage);

  return () => {
    s.off('message', handleMessage);
    s.off('connect', join);
    if (s.connected) s.emit('unsubscribe', channel);
  };
}

export function subscribeToDeploymentStatus(onStatusChange) {
  const s = getSocket();

  const handleStatus = (rawPayload) => {
    try {
      const payload = typeof rawPayload === 'string' ? JSON.parse(rawPayload) : rawPayload;
      if (payload && payload.status) {
        onStatusChange(payload);
      }
    } catch {
      // ignore malformed payloads
    }
  };

  s.on('deployment:status', handleStatus);

  return () => {
    s.off('deployment:status', handleStatus);
  };
}
