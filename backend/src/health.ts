import { Request, Response } from 'express';

export function healthCheck(_req: Request, res: Response) {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'cypherpunk-vault-backend'
  });
}
