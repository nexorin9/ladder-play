import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { DoctorLevel, AntimicrobialTier } from '../../shared/types.js';

// === Schema Definitions ===

const nativeEnumOptions = { message: '无效的枚举值' } as const;

export const createGameSchema = z.object({
  doctorLevel: z.nativeEnum(DoctorLevel, nativeEnumOptions),
  caseCount: z.number().int().min(1).max(22).optional().default(5),
  playerName: z.string().min(1).max(50).optional().default('匿名玩家'),
  filters: z.object({
    difficulty: z.union([z.number(), z.array(z.number())]).optional(),
    severity: z.union([z.string(), z.array(z.string())]).optional(),
    infectionType: z.union([z.string(), z.array(z.string())]).optional(),
    tierRequired: z.union([z.string(), z.array(z.string())]).optional(),
    tags: z.array(z.string()).optional(),
    minDifficulty: z.number().optional(),
    maxDifficulty: z.number().optional(),
  }).optional().default({}),
});

export const submitActionSchema = z.object({
  selectedDrugIds: z.array(z.string().min(1)).min(1, '至少选择 1 种药品'),
  tier: z.nativeEnum(AntimicrobialTier, nativeEnumOptions),
  bypassRequested: z.boolean().optional().default(false),
  bypassReason: z.string().optional(),
  reasoning: z.string().optional(),
});

// === Validation Middleware ===

export function validateCreateGame(req: Request, res: Response, next: NextFunction): void {
  const result = createGameSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: '请求参数验证失败',
      details: result.error.issues.map(i => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    });
    return;
  }
  req.body = result.data;
  next();
}

export function validateSubmitAction(req: Request, res: Response, next: NextFunction): void {
  const result = submitActionSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({
      error: '请求参数验证失败',
      details: result.error.issues.map(i => ({
        field: i.path.join('.'),
        message: i.message,
      })),
    });
    return;
  }
  req.body = result.data;
  next();
}
