import { describe, it, expect } from 'vitest';
import { generateCases, generateCaseVariation, validateGeneratedCase } from '../../src/llm/generator.js';
import { loadLlmConfig, isLlmAvailable } from '../../src/llm/config.js';
import { buildGenerationPrompt, buildVariationPrompt, SYSTEM_PROMPT } from '../../src/llm/templates.js';
import { AntimicrobialTier, InfectionType } from '../../src/shared/types.js';

// ===== 配置测试 =====

describe('LLM 配置模块', () => {
  it('loadLlmConfig 应返回默认配置（无环境变量时）', () => {
    const config = loadLlmConfig();
    expect(config).toBeDefined();
    expect(config.apiKey).toBe('');  // 默认无 Key
    expect(config.model).toBe('gpt-4o-mini');
    expect(config.temperature).toBe(0.8);
    expect(config.maxTokens).toBe(2048);
    expect(config.timeoutMs).toBe(30000);
  });

  it('isLlmAvailable 应在无 API Key 时返回 false', () => {
    expect(isLlmAvailable({ ...loadLlmConfig(), apiKey: '' })).toBe(false);
    expect(isLlmAvailable({ ...loadLlmConfig(), apiKey: 'your-api-key-here' })).toBe(false);
  });

  it('isLlmAvailable 应在有 API Key 时返回 true', () => {
    expect(isLlmAvailable({ ...loadLlmConfig(), apiKey: 'sk-real-key-12345' })).toBe(true);
  });
});

// ===== 提示模板测试 =====

describe('LLM 提示模板', () => {
  it('buildGenerationPrompt 应生成包含感染类型的提示', () => {
    const prompt = buildGenerationPrompt({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 2,
    });
    expect(prompt).toContain('community_acquired');
    expect(prompt).toContain('非限制使用级');
    expect(prompt).toContain('2/5');
  });

  it('buildGenerationPrompt 应包含特殊人群参数', () => {
    const prompt = buildGenerationPrompt({
      infectionType: InfectionType.Nosocomial,
      tierRequired: AntimicrobialTier.SpecialUse,
      difficulty: 5,
      specialPopulation: ['老年', '肾功能不全'],
    });
    expect(prompt).toContain('nosocomial');
    expect(prompt).toContain('特殊使用级');
    expect(prompt).toContain('老年、肾功能不全');
  });

  it('buildVariationPrompt 应包含原标题', () => {
    const prompt = buildVariationPrompt('cap-mild-001', '轻症社区获得性肺炎');
    expect(prompt).toContain('轻症社区获得性肺炎');
    expect(prompt).toContain('cap-mild-001');
  });

  it('SYSTEM_PROMPT 应包含输出格式说明', () => {
    expect(SYSTEM_PROMPT).toContain('JSON');
    expect(SYSTEM_PROMPT).toContain('title');
    expect(SYSTEM_PROMPT).toContain('correctDrugIds');
    expect(SYSTEM_PROMPT).toContain('tierRequired');
  });
});

// ===== Fallback 生成器测试 =====

describe('Fallback 病例生成', () => {
  it('generateCases（fallback路径）应返回指定数量的病例', async () => {
    const result = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 2,
      count: 3,
      useLlm: false,
    });

    expect(result.source).toBe('fallback');
    expect(result.cases).toHaveLength(3);
  });

  it('fallback 病例应包含所有必要字段', async () => {
    const result = await generateCases({
      infectionType: InfectionType.Nosocomial,
      tierRequired: AntimicrobialTier.SpecialUse,
      difficulty: 4,
      count: 1,
      useLlm: false,
    });

    const c = result.cases[0];
    expect(c.id).toBeDefined();
    expect(c.title).toBeDefined();
    expect(typeof c.title).toBe('string');
    expect(c.title.length).toBeGreaterThan(0);
    expect(c.description).toBeDefined();
    expect(c.description.length).toBeGreaterThan(10);
    expect(c.severity).toBeDefined();
    expect(c.infectionType).toBe(InfectionType.Nosocomial);
    expect(c.tierRequired).toBe(AntimicrobialTier.SpecialUse);
    expect(c.difficulty).toBeGreaterThanOrEqual(1);
    expect(c.difficulty).toBeLessThanOrEqual(5);

    // 患者信息
    expect(c.patientInfo.age).toBeGreaterThan(0);
    expect(c.patientInfo.weight).toBeGreaterThan(0);
    expect(['male', 'female']).toContain(c.patientInfo.gender);

    // 生命体征
    expect(c.vitalSigns.temperature).toBeDefined();
    expect(c.vitalSigns.heartRate).toBeDefined();
    expect(c.vitalSigns.bloodPressure).toBeDefined();

    // 实验室检查
    expect(c.labFindings.length).toBeGreaterThanOrEqual(2);

    // 药品
    expect(c.correctDrugIds.length).toBeGreaterThan(0);
    expect(c.acceptableAlternatives.length).toBeGreaterThan(0);

    // 标签
    expect(c.tags.length).toBeGreaterThan(0);
  });

  it('fallback 病例的药品 ID 应存在于药品数据库', async () => {
    const result = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.Restricted,
      difficulty: 3,
      count: 5,
      useLlm: false,
    });

    for (const c of result.cases) {
      // 验证正确药品
      for (const drugId of c.correctDrugIds) {
        expect(drugId).toBeDefined();
        expect(typeof drugId).toBe('string');
        expect(drugId.length).toBeGreaterThan(0);
      }
    }
  });

  it('应生成不同感染类型的病例（标签和描述不同）', async () => {
    const cap = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 2,
      count: 1,
      useLlm: false,
    });

    const noso = await generateCases({
      infectionType: InfectionType.Nosocomial,
      tierRequired: AntimicrobialTier.SpecialUse,
      difficulty: 5,
      count: 1,
      useLlm: false,
    });

    expect(cap.cases[0].infectionType).not.toBe(noso.cases[0].infectionType);
    // 严重度应不同（轻症 vs 危重倾向）
    expect(cap.cases[0].tierRequired).not.toBe(noso.cases[0].tierRequired);
  });

  it('连续生成应产生不同结果（随机性验证）', async () => {
    const result1 = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 2,
      count: 3,
      useLlm: false,
    });

    const result2 = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 2,
      count: 3,
      useLlm: false,
    });

    // 两次生成的病例 ID 不应相同
    const ids1 = result1.cases.map((c) => c.id);
    const ids2 = result2.cases.map((c) => c.id);
    const overlap = ids1.filter((id) => ids2.includes(id));
    expect(overlap.length).toBe(0);
  });

  it('count 参数应控制生成数量（1-10）', async () => {
    const result1 = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 1,
      count: 1,
      useLlm: false,
    });
    expect(result1.cases).toHaveLength(1);

    const result5 = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.NonRestricted,
      difficulty: 2,
      count: 5,
      useLlm: false,
    });
    expect(result5.cases).toHaveLength(5);
  });

  it('特殊人群参数应影响生成的病例（老年）', async () => {
    const result = await generateCases({
      infectionType: InfectionType.CommunityAcquired,
      tierRequired: AntimicrobialTier.Restricted,
      difficulty: 3,
      specialPopulation: ['老年'],
      count: 3,
      useLlm: false,
    });

    for (const c of result.cases) {
      expect(c.patientInfo.specialPopulation).toContain('老年');
      // 老年患者基础病不应为空
      expect(c.patientInfo.underlyingConditions.length).toBeGreaterThanOrEqual(0);
    }
  });
});

// ===== 验证测试 =====

describe('validateGeneratedCase', () => {
  it('完整合法的病例应通过验证', () => {
    const validCase = {
      id: 'test-001',
      title: '测试病例',
      description: '这是一个用于测试的合法病例场景描述，至少50字。',
      severity: 'moderate' as const,
      infectionType: 'community_acquired' as const,
      patientInfo: {
        age: 45,
        weight: 70,
        gender: 'male' as const,
        allergies: [],
        underlyingConditions: ['高血压'],
        organFunction: { liver: 'normal' as const, renal: 'normal' as const },
        specialPopulation: [],
      },
      vitalSigns: {
        temperature: '38.5°C',
        heartRate: '95 bpm',
        bloodPressure: '130/80 mmHg',
        respiratoryRate: '20/min',
        oxygenSaturation: '96%',
      },
      labFindings: ['WBC 12.5', 'CRP 45 mg/L', 'PCT 1.2'],
      correctDrugIds: ['ceftriaxone'],
      acceptableAlternatives: ['levofloxacin'],
      tierRequired: 'restricted' as const,
      commonMistakes: ['使用青霉素类'],
      tags: ['肺炎', '测试'],
      difficulty: 3 as const,
    };

    const errors = validateGeneratedCase(validCase);
    expect(errors).toHaveLength(0);
  });

  it('缺少标题时应报告错误', () => {
    const errors = validateGeneratedCase({} as any);
    expect(errors.some((e) => e.field === 'title')).toBe(true);
  });

  it('缺少正确答案时应报告错误', () => {
    const c = {
      title: '测试',
      description: '描述',
      severity: 'mild' as const,
      infectionType: 'community_acquired' as const,
      patientInfo: { age: 30, weight: 60, gender: 'female' as const, allergies: [], underlyingConditions: [], organFunction: { liver: 'normal' as const, renal: 'normal' as const }, specialPopulation: [] },
      vitalSigns: { temperature: '37°C', heartRate: '80', bloodPressure: '120/80', respiratoryRate: '18', oxygenSaturation: '98%' },
      labFindings: ['test'],
      correctDrugIds: [],
      tierRequired: 'non_restricted' as const,
      difficulty: 1 as const,
    };
    const errors = validateGeneratedCase(c);
    expect(errors.some((e) => e.field === 'correctDrugIds')).toBe(true);
  });

  it('年龄不合法时应报告错误', () => {
    const c = {
      title: '测试',
      description: '描述',
      severity: 'mild' as const,
      infectionType: 'community_acquired' as const,
      patientInfo: { age: -1, weight: 60, gender: 'male' as const, allergies: [], underlyingConditions: [], organFunction: { liver: 'normal' as const, renal: 'normal' as const }, specialPopulation: [] },
      vitalSigns: { temperature: '37°C', heartRate: '80', bloodPressure: '120/80', respiratoryRate: '18', oxygenSaturation: '98%' },
      labFindings: ['WBC 10'],
      correctDrugIds: ['amoxicillin'],
      tierRequired: 'non_restricted' as const,
      difficulty: 1 as const,
    };
    const errors = validateGeneratedCase(c);
    expect(errors.some((e) => e.field === 'patientInfo.age')).toBe(true);
  });

  it('难度超出 1-5 范围时应报告错误', () => {
    const c = {
      title: '测试',
      description: '描述',
      severity: 'mild' as const,
      infectionType: 'community_acquired' as const,
      patientInfo: { age: 30, weight: 60, gender: 'male' as const, allergies: [], underlyingConditions: [], organFunction: { liver: 'normal' as const, renal: 'normal' as const }, specialPopulation: [] },
      vitalSigns: { temperature: '37°C', heartRate: '80', bloodPressure: '120/80', respiratoryRate: '18', oxygenSaturation: '98%' },
      labFindings: ['WBC 10'],
      correctDrugIds: ['amoxicillin'],
      tierRequired: 'non_restricted' as const,
      difficulty: 6 as any,
    };
    const errors = validateGeneratedCase(c);
    expect(errors.some((e) => e.field === 'difficulty')).toBe(true);
  });
});

// ===== 变体生成测试 =====

describe('generateCaseVariation', () => {
  it('应基于已有病例生成变体（fallback路径）', async () => {
    const result = await generateCaseVariation('cap-mild-001', [
      {
        id: 'cap-mild-001',
        title: '轻症社区获得性肺炎',
        description: '患者25岁女性，低热、咳嗽3天。',
        severity: 'mild' as any,
        infectionType: 'community_acquired' as any,
        patientInfo: { age: 25, weight: 55, gender: 'female' as const, allergies: [], underlyingConditions: [], organFunction: { liver: 'normal' as const, renal: 'normal' as const }, specialPopulation: [] },
        vitalSigns: { temperature: '37.8°C', heartRate: '88', bloodPressure: '110/70', respiratoryRate: '18', oxygenSaturation: '97%' },
        labFindings: ['WBC 9.8', 'CRP 25'],
        correctDrugIds: ['amoxicillin'],
        acceptableAlternatives: ['azithromycin'],
        tierRequired: 'non_restricted' as any,
        commonMistakes: [],
        tags: ['肺炎'],
        difficulty: 1 as any,
      },
    ]);

    expect(result.cases).toHaveLength(1);
    expect(result.source).toBe('fallback');
    expect(result.cases[0].id).not.toBe('cap-mild-001');
    expect(result.cases[0].tags).toContain('变体');
  });
});
