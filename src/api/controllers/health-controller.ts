import { Request, Response } from 'express';

export function getHealth(req: Request, res: Response): void {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    uptime: process.uptime(),
  });
}

export function getPing(req: Request, res: Response): void {
  res.json({ pong: true, timestamp: new Date().toISOString() });
}
