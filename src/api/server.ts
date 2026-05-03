import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import healthRoutes from './routes/health.js';
import gamesRoutes from './routes/games.js';
import casesRoutes from './routes/cases.js';
import playersRoutes from './routes/players.js';
import reportsRoutes from './routes/reports.js';
import drugsRoutes from './routes/drugs.js';
import llmRoutes from './routes/llm.js';

export function createApp() {
  const app = express();

  // CORS
  app.use(cors({
    origin: ['http://localhost:5173', 'http://localhost:4173', 'http://127.0.0.1:5173'],
    credentials: true,
  }));

  // JSON body parser
  app.use(express.json({ limit: '1mb' }));

  // Request logging middleware
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] ${req.method} ${req.originalUrl || req.url} ${res.statusCode} ${duration}ms`);
    });
    next();
  });

  // Routes
  app.use('/api', healthRoutes);
  app.use('/api/games', gamesRoutes);
  app.use('/api/cases', casesRoutes);
  app.use('/api/players', playersRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/drugs', drugsRoutes);
  app.use('/api/llm', llmRoutes);

  // 404 handler
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: '接口未找到' });
  });

  // Global error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error(`[ERROR] ${err.message}`, err.stack);
    res.status(500).json({
      error: '服务器内部错误',
      message: process.env.NODE_ENV === 'development' ? err.message : undefined,
    });
  });

  return app;
}
