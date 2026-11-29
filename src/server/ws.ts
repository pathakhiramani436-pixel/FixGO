import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { parseCookies, resolveUserFromToken, SESSION_COOKIE_NAME } from './auth.ts';

const clientsByUserId = new Map<number, Set<WebSocket>>();

export function attachWebSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    try {
      const url = new URL(req.url || '/ws', 'http://localhost');
      const queryToken = url.searchParams.get('token');
      const cookies = parseCookies(req.headers.cookie);
      const token = queryToken || cookies[SESSION_COOKIE_NAME];

      if (!token) {
        ws.close(4001, 'Authentication required');
        return;
      }

      const user = await resolveUserFromToken(token);
      if (!user || user.status === 'suspended') {
        ws.close(4003, 'Unauthorized');
        return;
      }

      let userSockets = clientsByUserId.get(user.id);
      if (!userSockets) {
        userSockets = new Set();
        clientsByUserId.set(user.id, userSockets);
      }
      userSockets.add(ws);

      ws.send(JSON.stringify({ type: 'ws:connected', payload: { userId: user.id } }));

      ws.on('close', () => {
        const set = clientsByUserId.get(user.id);
        if (set) {
          set.delete(ws);
          if (set.size === 0) clientsByUserId.delete(user.id);
        }
      });
    } catch (err) {
      console.error('WebSocket auth error:', err);
      ws.close(4000, 'Connection error');
    }
  });

  return wss;
}

export function pushToUsers(userIds: number[], event: { type: string; payload: unknown }) {
  const serialized = JSON.stringify(event);
  for (const uid of new Set(userIds)) {
    const sockets = clientsByUserId.get(uid);
    if (!sockets) continue;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }
}
