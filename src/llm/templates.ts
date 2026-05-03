import type { InfectionType, AntimicrobialTier, CaseSeverity } from '../shared/types.js';

/**
 * LLM 提示模板
 *
 * 用于生成抗菌药物治疗病例场景。
 * 输出格式为 JSON，确保可被 parse 后注入 CaseScenario 结构。
 */

// ===== 指令前缀 =====

export const SYSTEM_PROMPT = `你是一位抗菌药物临床应用专家，负责生成用于培训医师的规范化病例场景。

输出必须为**严格合法的 JSON 对象**（不含 Markdown 代码块包裹），字段说明：
- title: 中文标题（15字以内），反映病例核心特征
- description: 中文描述（50-150字），含主诉、发病经过、关键病史
- severity: "mild" | "moderate" | "severe" | "critical"
- infectionType: 见下方 infection_type 字段说明
- patientInfo: { age, weight, gender, allergies[], underlyingConditions[], organFunction: { liver, renal }, specialPopulation[] }
- vitalSigns: { temperature, heartRate, bloodPressure, respiratoryRate, oxygenSaturation }
- labFindings: string[]（4-6项，含感染指标、影像学、微生物学）
- correctDrugIds: string[]（1-2个正确答案的药品ID，必须与药品数据库匹配）
- acceptableAlternatives: string[]（1-2个可替代方案药品ID）
- tierRequired: "non_restricted" | "restricted" | "special_use"
- commonMistakes: string[]（2-3个常见错误选择及说明）
- tags: string[]（3-5个中文标签）
- difficulty: 1 | 2 | 3 | 4 | 5

注意：
1. 患者年龄、体重、基础病须合理且符合病例设定
2. 生命体征数值须与病情严重程度一致
3. 药品 ID 请使用标准 ID（如 amoxicillin, ceftriaxone, meropenem 等常用抗菌药物）
4. 禁忌、过敏史与药品选择之间须存在合理的临床逻辑
5. 只输出 JSON，不要输出任何附加文字`;

// ===== 生成参数类型 =====

export interface GenerationParams {
  infectionType: InfectionType;
  tierRequired: AntimicrobialTier;
  difficulty: 1 | 2 | 3 | 4 | 5;
  severity?: CaseSeverity;
  specialPopulation?: string[];
  existingDrugIds?: string[];  // 提示中可出现的药品 ID 列表
}

// ===== 用户提示构建 =====

export function buildGenerationPrompt(params: GenerationParams): string {
  const parts: string[] = ['请生成一个抗菌药物治疗病例，要求如下：'];

  parts.push(`- 感染类型: ${params.infectionType}`);
  parts.push(`- 药品级别: ${TIER_LABELS[params.tierRequired]}`);
  parts.push(`- 难度: ${params.difficulty}/5`);

  if (params.severity) {
    parts.push(`- 严重程度: ${SEVERITY_LABELS[params.severity]}`);
  }

  if (params.specialPopulation && params.specialPopulation.length > 0) {
    parts.push(`- 特殊人群: ${params.specialPopulation.join('、')}`);
  }

  if (params.existingDrugIds && params.existingDrugIds.length > 0) {
    parts.push(`- 可参考药品 ID: ${params.existingDrugIds.join(', ')}`);
  }

  return parts.join('\n');
}

export function buildVariationPrompt(baseCaseId: string, baseTitle: string): string {
  return `基于以下病例生成一个临床变体（不同的病原体、耐药情况或合并症）：

原标题: ${baseTitle}
原病例 ID: ${baseCaseId}

要求：
1. 保持相同的感染类型和大致严重程度
2. 改变具体的病原体、耐药谱或患者基础病
3. 正确答案药品可以不同（体现治疗方案的调整）
4. 输出格式与上一轮完全相同（仅 JSON）`;
}

// ===== 标签映射 =====

const TIER_LABELS: Record<AntimicrobialTier, string> = {
  non_restricted: '非限制使用级',
  restricted: '限制使用级',
  special_use: '特殊使用级',
};

const SEVERITY_LABELS: Record<CaseSeverity, string> = {
  mild: '轻症',
  moderate: '中症',
  severe: '重症',
  critical: '危重',
};

/**
 * 预设病例参数模板（用于回退生成器的参数范围配置）
 */
export interface FallbackTemplate {
  infectionType: InfectionType;
  severityRange: [CaseSeverity, CaseSeverity];
  difficultyRange: [number, number];
  possibleTiers: AntimicrobialTier[];
  commonPathogens: string[];
  descriptionTemplates: string[];
  tagHints: string[];
}

export const FALLBACK_TEMPLATES: Record<string, FallbackTemplate> = {
  community_acquired: {
    infectionType: 'community_acquired' as InfectionType,
    severityRange: ['mild' as CaseSeverity, 'severe' as CaseSeverity],
    difficultyRange: [1, 4],
    possibleTiers: ['non_restricted' as AntimicrobialTier, 'restricted' as AntimicrobialTier],
    commonPathogens: ['肺炎链球菌', '肺炎支原体', '流感嗜血杆菌', '卡他莫拉菌', '肺炎衣原体'],
    descriptionTemplates: [
      '{age}岁{gender}，{主诉特征}，既往{基础病}。门诊/住院治疗。',
      '{age}岁{gender}，{主诉特征}{天数}，伴{伴随症状}。{基础病}病史。',
    ],
    tagHints: ['肺炎', '社区获得', '经验治疗', '呼吸道'],
  },
  nosocomial: {
    infectionType: 'nosocomial' as InfectionType,
    severityRange: ['moderate' as CaseSeverity, 'critical' as CaseSeverity],
    difficultyRange: [3, 5],
    possibleTiers: ['restricted' as AntimicrobialTier, 'special_use' as AntimicrobialTier],
    commonPathogens: ['大肠埃希菌（ESBL+）', '肺炎克雷伯菌（碳青霉烯耐药）', '铜绿假单胞菌', '鲍曼不动杆菌', 'MRSA'],
    descriptionTemplates: [
      '{age}岁{gender}，{住院科室}住院{天数}天后出现{主诉特征}，{基础病}。',
      '{age}岁{gender}，{主诉特征}，{侵入性操作史}。{基础病}。',
    ],
    tagHints: ['院内感染', '耐药菌', '重症', '院感防控'],
  },
  surgical_site: {
    infectionType: 'surgical_site' as InfectionType,
    severityRange: ['mild' as CaseSeverity, 'severe' as CaseSeverity],
    difficultyRange: [1, 4],
    possibleTiers: ['non_restricted' as AntimicrobialTier, 'restricted' as AntimicrobialTier],
    commonPathogens: ['金黄色葡萄球菌', '大肠埃希菌', '铜绿假单胞菌', '肠球菌', '厌氧菌'],
    descriptionTemplates: [
      '{age}岁{gender}，{手术名称}术后{天数}天，切口{主诉特征}，{基础病}。',
    ],
    tagHints: ['手术预防', '切口感染', '术后', '外科'],
  },
  catheter_related: {
    infectionType: 'catheter_related' as InfectionType,
    severityRange: ['moderate' as CaseSeverity, 'severe' as CaseSeverity],
    difficultyRange: [2, 4],
    possibleTiers: ['non_restricted' as AntimicrobialTier, 'restricted' as AntimicrobialTier],
    commonPathogens: ['表皮葡萄球菌', '金黄色葡萄球菌', '大肠埃希菌', '铜绿假单胞菌', '白色念珠菌'],
    descriptionTemplates: [
      '{age}岁{gender}，{导管类型}留置{天数}天后出现{主诉特征}，{基础病}。',
    ],
    tagHints: ['导管相关', '院内感染', '侵入操作', '医疗器械'],
  },
  aspiration: {
    infectionType: 'aspiration' as InfectionType,
    severityRange: ['moderate' as CaseSeverity, 'critical' as CaseSeverity],
    difficultyRange: [3, 5],
    possibleTiers: ['restricted' as AntimicrobialTier, 'special_use' as AntimicrobialTier],
    commonPathogens: ['厌氧菌', 'G-需氧杆菌', '肺炎链球菌', '口腔菌群混合'],
    descriptionTemplates: [
      '{age}岁{gender}，{误吸风险因素}后出现{主诉特征}，{基础病}。',
    ],
    tagHints: ['吸入性', '厌氧菌', '混合感染', '误吸'],
  },
  opportunistic: {
    infectionType: 'opportunistic' as InfectionType,
    severityRange: ['moderate' as CaseSeverity, 'critical' as CaseSeverity],
    difficultyRange: [3, 5],
    possibleTiers: ['restricted' as AntimicrobialTier, 'special_use' as AntimicrobialTier],
    commonPathogens: ['白色念珠菌', '曲霉菌', '肺孢子菌', '巨细胞病毒', '非典型分枝杆菌'],
    descriptionTemplates: [
      '{age}岁{gender}，{免疫抑制状态}，出现{主诉特征}，{基础病}。',
    ],
    tagHints: ['机会性感染', '免疫抑制', '真菌', '特殊宿主'],
  },
  post_traumatic: {
    infectionType: 'post_traumatic' as InfectionType,
    severityRange: ['moderate' as CaseSeverity, 'critical' as CaseSeverity],
    difficultyRange: [2, 5],
    possibleTiers: ['non_restricted' as AntimicrobialTier, 'restricted' as AntimicrobialTier, 'special_use' as AntimicrobialTier],
    commonPathogens: ['金黄色葡萄球菌', 'A组溶血性链球菌', '产气荚膜梭菌', '铜绿假单胞菌', '混合菌群'],
    descriptionTemplates: [
      '{age}岁{gender}，{外伤类型}伤后{天数}天，伤口{主诉特征}，{基础病}。',
    ],
    tagHints: ['创伤', '外伤感染', '软组织', '混合感染'],
  },
  device_related: {
    infectionType: 'device_related' as InfectionType,
    severityRange: ['moderate' as CaseSeverity, 'severe' as CaseSeverity],
    difficultyRange: [3, 5],
    possibleTiers: ['restricted' as AntimicrobialTier, 'special_use' as AntimicrobialTier],
    commonPathogens: ['表皮葡萄球菌', 'MRSA', '铜绿假单胞菌', '肠球菌', '革兰阴性杆菌'],
    descriptionTemplates: [
      '{age}岁{gender}，{植入器械}后{天数}天出现{主诉特征}，{基础病}。',
    ],
    tagHints: ['器械相关', '植入物', '院内感染', '生物膜'],
  },
};
