import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type AccessTokenPayload } from '../utils/jwt';
import { createError } from '../utils/apiResponse';

// Extend Express Request so downstream handlers get typed req.user
export interface AuthRequest extends Request {
  user: AccessTokenPayload;
}

export const authenticate = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const header = req.headers.authorization;

  if (!header?.startsWith('Bearer ')) {
    res.status(401).json(createError('UNAUTHORIZED', 'Access token required'));
    return;
  }

  try {
    const token = header.slice(7); // strip "Bearer "
    const payload = verifyAccessToken(token);
    (req as AuthRequest).user = payload;
    next();
  } catch {
    res.status(401).json(createError('INVALID_TOKEN', 'Token is invalid or expired'));
  }
};
