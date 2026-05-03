import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import { CaseSeverity, InfectionType, AntimicrobialTier } from '../../shared/types.js';

const nativeEnumOptions = { message: '无效的枚举值' } as const;

// 器官功能状态
const organFunctionSchema = z.object({
  liver: z.enum(['normal', 'mild_impairment', 'moderate_impairment', 'severe_impairment']).optional().default('normal'),
  renal: z.enum(['normal', 'mild_impairment', 'moderate_impairment', 'severe_impairment']).optional().default('normal'),
});

// 生命体征
const vitalSignsSchema = z.object({
  temperature: z.string().optional().default(''),
  heartRate: z.string().optional().default(''),
  bloodPressure: z.string().optional().default(''),
  respiratoryRate: z.string().optional().default(''),
  oxygenSaturation: z.string().optional().default(''),
});

// 患者信息
const patientInfoSchema = z.object({
  age: z.number().int().min(0).max(150),
  weight: z.number().min(0).max(500),
  gender: z.enum(['male', 'female']),
  allergies: z.array(z.string()).optional().default([]),
  underlyingConditions: z.array(z.string()).optional().default([]),
  organFunction: organFunctionSchema.optional().default({ liver: 'normal', renal: 'normal' }),
  specialPopulation: z.array(z.string()).optional().default([]),
});

// === Schema Definitions ===

export const createCaseSchema = z.object({
  title: z.string().min(1, '标题不能为空').max(200),
  description: z.string().min(1, '描述不能为空'),
  severity: z.nativeEnum(CaseSeverity, nativeEnumOptions),
  infectionType: z.nativeEnum(InfectionType, nativeEnumOptions),
  patientInfo: patientInfoSchema,
  vitalSigns: vitalSignsSchema.optional().default({ temperature: '', heartRate: '', bloodPressure: '', respiratoryRate: '', oxygenSaturation: '' }),
  labFindings: z.array(z.string()).optional().default([]),
  correctDrugIds: z.array(z.string()).min(1, '至少需要一个正确答案'),
  acceptableAlternatives: z.array(z.string()).optional().default([]),
  tierRequired: z.nativeEnum(AntimicrobialTier, nativeEnumOptions),
  commonMistakes: z.array(z.string()).optional().default([]),
  tags: z.array(z.string()).optional().default([]),
  difficulty: z.number().int().min(1).max(5),
});

export const updateCaseSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().min(1).optional(),
  severity: z.nativeEnum(CaseSeverity, nativeEnumOptions).optional(),
  infectionType: z.nativeEnum(InfectionType, nativeEnumOptions).optional(),
  patientInfo: patientInfoSchema.optional(),
  vitalSigns: vitalSignsSchema.optional(),
  labFindings: z.array(z.string()).optional(),
  correctDrugIds: z.array(z.string()).min(1).optional(),
  acceptableAlternatives: z.array(z.string()).optional(),
  tierRequired: z.nativeEnum(AntimicrobialTier, nativeEnumOptions).optional(),
  commonMistakes: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
});

// === Validation Middleware ===

export function validateCreateCase(req: Request, res: Response, next: NextFunction): void {
  const result = createCaseSchema.safeParse(req.body);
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

export function validateUpdateCase(req: Request, res: Response, next: NextFunction): void {
  const result = updateCaseSchema.safeParse(req.body);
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
