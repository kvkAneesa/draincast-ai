import { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env';

let io: SocketIOServer | null = null;

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.corsOrigin.split(',').map((o) => o.trim()),
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    socket.on('subscribe:drain', (drainCode: string) => {
      if (typeof drainCode === 'string' && drainCode.length <= 40) {
        socket.join(`drain:${drainCode.toUpperCase()}`);
      }
    });

    socket.on('unsubscribe:drain', (drainCode: string) => {
      if (typeof drainCode === 'string') {
        socket.leave(`drain:${drainCode.toUpperCase()}`);
      }
    });
  });

  return io;
}

export function getSocketServer(): SocketIOServer | null {
  return io;
}

export function emitRealtimeEvent(event: string, payload: unknown, drainCode?: string) {
  if (!io) return;
  io.emit(event, payload);
  if (drainCode) {
    io.to(`drain:${drainCode.toUpperCase()}`).emit(event, payload);
  }
}
