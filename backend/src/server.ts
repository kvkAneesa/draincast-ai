import http from 'http';
import { createApp } from './app';
import { connectDatabase } from './config/database';
import { env } from './config/env';
import { initSocketServer } from './sockets/socketServer';
import { seedDemoData } from './services/demoSeedService';

async function bootstrap() {
  try {
    await connectDatabase();
    await seedDemoData(false);

    const app = createApp();
    const httpServer = http.createServer(app);
    initSocketServer(httpServer);

    httpServer.listen(env.port, () => {
      console.log(`[DRAINCAST AI] Backend API & Socket.IO listening on port ${env.port} (${env.nodeEnv})`);
    });
  } catch (err) {
    console.error('[DRAINCAST AI] Failed to start backend server:', err);
    process.exit(1);
  }
}

bootstrap();
