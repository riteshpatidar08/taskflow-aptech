import { Response, NextFunction } from 'express';
import { prisma } from '../config/database';
import { createError } from '../utils/apiResponse';
import { type AuthRequest } from './auth.middleware';
import { type ProjectMember } from '@prisma/client';

// Extend AuthRequest so downstream controllers get pre-verified membership
export interface RBACRequest extends AuthRequest {
  membership: ProjectMember;
}

/**
 * Factory — returns a middleware that:
 * 1. Reads projectId from params.id, params.projectId, or body.projectId
 * 2. Looks up membership in project_members table
 * 3. Returns 403 (NOT 404) for non-members — prevents project ID enumeration
 * 4. If ownerOnly=true, additionally enforces role === 'owner'
 * 5. Attaches req.membership for downstream use
 */
export const requireProjectAccess = (ownerOnly = false) =>
  async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const { userId } = req.user;
    const projectId =
      (req.params['id'] as string | undefined) ??
      (req.params['projectId'] as string | undefined) ??
      (req.body as { projectId?: string }).projectId;

    if (!projectId) {
      res.status(400).json(createError('BAD_REQUEST', 'Project ID is required'));
      return;
    }

    try {
      const membership = await prisma.projectMember.findUnique({
        where: { projectId_userId: { projectId, userId } },
      });

      if (!membership) {
        // 403 — not 404 — so we don't reveal whether project exists
        res.status(403).json(createError('FORBIDDEN', 'Access denied to this project'));
        return;
      }

      if (ownerOnly && membership.role !== 'owner') {
        res.status(403).json(createError('FORBIDDEN', 'Only project owners can perform this action'));
        return;
      }

      (req as unknown as RBACRequest).membership = membership;
      next();
    } catch (err) {
      next(err);
    }
  };
