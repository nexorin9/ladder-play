/**
 * LLM 辅助病例场景生成器
 *
 * 主计算路径：
 * 1. 若 LLM 可用（API Key 已配置）→ 调用 LLM 生成多样化病例
 * 2. 若 LLM 不可用 → 使用确定性回退（预设模板 + 随机参数填充）
 *
 * 核心路径不依赖大语言模型（fallback 路径为完全确定性/随机生成，
 * LLM 仅在用户主动启用、且有 API Key 时作为增强）。
 *
 * 使用时注意：
 * - LLM 生成结果须通过 validateGeneratedCase 校验
 * - LLM 调用有超时和错误处理，失败时自动降级到 fallback
 */

import { v4 as uuidv4 } from 'uuid';
import { CaseSeverity, InfectionType, AntimicrobialTier } from '../shared/types.js';
import type { CaseScenario } from '../shared/types.js';
import { loadLlmConfig, isLlmAvailable, type LlmConfig } from './config.js';
import { buildGenerationPrompt, buildVariationPrompt, SYSTEM_PROMPT, FALLBACK_TEMPLATES, type GenerationParams, type FallbackTemplate } from './templates.js';
import { getDrugById } from '../engine/classification.js';
import { DRUG_DATABASE } from '../shared/constants.js';

// ===== 参数类型 =====

export interface CaseGenParams {
  infectionType: InfectionType;
  tierRequired: AntimicrobialTier;
  difficulty: 1 | 2 | 3 | 4 | 5;
  severity?: CaseSeverity;
  specialPopulation?: string[];
  count?: number;
  useLlm?: boolean;          // 是否尝试 LLM（默认为 true）
}

export interface GenerationResult {
  cases: CaseScenario[];
  source: 'llm' | 'fallback' | 'mixed';
  errors?: string[];
}

// ===== LLM API 调用 =====

interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface LlmRequest {
  model: string;
  messages: LlmMessage[];
  temperature: number;
  max_tokens: number;
}

interface LlmResponse {
  id: string;
  choices: Array<{
    message: { content: string };
    finish_reason: string;
  }>;
  error?: { message: string };
}

export async function callLlm(
  prompt: string,
  systemPrompt: string,
  config: LlmConfig,
): Promise<string> {
  const body: LlmRequest = {
    model: config.model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: prompt },
    ],
    temperature: config.temperature,
    max_tokens: config.maxTokens,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await fetch(config.apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(`LLM API 返回错误 (${response.status}): ${errorBody.slice(0, 200)}`);
    }

    const data = (await response.json()) as LlmResponse;

    if (data.error) {
      throw new Error(`LLM API 错误: ${data.error.message}`);
    }

    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('LLM 返回内容为空');
    }

    return content;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`LLM 请求超时 (${config.timeoutMs}ms)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ===== LLM 结果解析 =====

function parseLlmCaseResponse(content: string): Partial<CaseScenario>[] {
  // 尝试直接 JSON.parse
  const trimmed = content.trim();
  // 移除可能的 Markdown 代码块包裹
  const jsonStr = trimmed.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');

  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    throw new Error('LLM 返回内容不是合法 JSON，无法解析为病例');
  }
}

// ===== 验证 =====

export interface ValidationError {
  field: string;
  message: string;
}

const VALID_SEVERITIES: CaseSeverity[] = [
  CaseSeverity.Mild,
  CaseSeverity.Moderate,
  CaseSeverity.Severe,
  CaseSeverity.Critical,
];
const VALID_TIERS: AntimicrobialTier[] = [
  AntimicrobialTier.NonRestricted,
  AntimicrobialTier.Restricted,
  AntimicrobialTier.SpecialUse,
];
const VALID_DIFFICULTIES = [1, 2, 3, 4, 5] as const;

export function validateGeneratedCase(c: Partial<CaseScenario>): ValidationError[] {
  const errors: ValidationError[] = [];

  if (!c.title || typeof c.title !== 'string') {
    errors.push({ field: 'title', message: '缺少标题或标题不是字符串' });
  }
  if (!c.description || typeof c.description !== 'string') {
    errors.push({ field: 'description', message: '缺少描述或描述不是字符串' });
  }
  if (!c.severity || !VALID_SEVERITIES.includes(c.severity)) {
    errors.push({ field: 'severity', message: `严重度无效，合法值: ${VALID_SEVERITIES.join(', ')}` });
  }
  if (!c.infectionType) {
    errors.push({ field: 'infectionType', message: '缺少感染类型' });
  }
  if (!c.patientInfo || typeof c.patientInfo !== 'object') {
    errors.push({ field: 'patientInfo', message: '缺少患者信息' });
  } else {
    if (typeof c.patientInfo.age !== 'number' || c.patientInfo.age < 0 || c.patientInfo.age > 120) {
      errors.push({ field: 'patientInfo.age', message: '年龄不合法' });
    }
    if (!c.patientInfo.gender || !['male', 'female'].includes(c.patientInfo.gender)) {
      errors.push({ field: 'patientInfo.gender', message: '性别不合法' });
    }
  }
  if (!c.vitalSigns || typeof c.vitalSigns !== 'object') {
    errors.push({ field: 'vitalSigns', message: '缺少生命体征' });
  }
  if (!c.labFindings || !Array.isArray(c.labFindings) || c.labFindings.length < 2) {
    errors.push({ field: 'labFindings', message: '实验室检查至少需要2项' });
  }
  if (!c.correctDrugIds || !Array.isArray(c.correctDrugIds) || c.correctDrugIds.length === 0) {
    errors.push({ field: 'correctDrugIds', message: '缺少正确答案' });
  } else {
    // 验证药品 ID 是否存在于数据库
    for (const drugId of c.correctDrugIds) {
      if (!getDrugById(drugId)) {
        errors.push({ field: 'correctDrugIds', message: `药品 ID "${drugId}" 不在数据库内` });
      }
    }
  }
  if (!c.tierRequired || !VALID_TIERS.includes(c.tierRequired)) {
    errors.push({ field: 'tierRequired', message: `药品级别无效，合法值: ${VALID_TIERS.join(', ')}` });
  }
  if (c.difficulty === undefined || !VALID_DIFFICULTIES.includes(c.difficulty as typeof VALID_DIFFICULTIES[number])) {
    errors.push({ field: 'difficulty', message: `难度无效，合法值: 1-5` });
  }

  return errors;
}

// ===== Fallback 生成器 =====

const GENDERS = ['male', 'female'] as const;

// 基础病池
const DISEASE_POOL: Record<string, string[]> = {
  common: ['高血压', '2型糖尿病', '冠心病', '高脂血症', '慢性胃炎'],
  elderly: ['高血压', '2型糖尿病', '冠心病', 'COPD', '脑梗死后遗症', '心房颤动', '慢性肾病', '前列腺增生'],
  child: ['', '轻度贫血', '哮喘'] as any,
  pregnant: ['妊娠{G}P{P}'],
};

// 常见手术名称
const SURGERY_NAMES = [
  '胃大部切除术', '结肠癌根治术', '胆囊切除术', '阑尾切除术', '疝修补术',
  '髋关节置换术', '剖宫产术', '子宫切除术', '肝叶切除术', '胰十二指肠切除术',
];

// 侵入性操作
const INVASIVE_PROCEDURES = [
  '中心静脉置管', '气管插管', '导尿', '胸腔闭式引流', '腹腔引流管', 'T管引流',
];

// 免疫抑制状态
const IMMUNOCOMPROMISED = [
  '长期糖皮质激素治疗', '化疗后粒细胞缺乏', '器官移植后免疫抑制剂',
  'HIV感染', '先天性免疫缺陷', '脾切除术后',
];

// 外伤类型
const INJURY_TYPES = [
  '车祸', '坠落', '刀刺', '挤压', '爆炸',
];

// 误吸风险因素
const ASPIRATION_RISKS = [
  '脑梗死吞咽困难', '意识障碍/GCS<8', '全麻术后',
  '鼻饲管留置', '重症肌无力吞咽困难',
];

// 植入器械
const IMPLANT_DEVICES = [
  '人工关节', '心脏起搏器', '植入式心律转复除颤器', '骨科内固定物',
  '人工血管', '脑室-腹腔分流管',
];

type FallbackVitalSigns = Record<string, { mild: [string, string]; moderate: [string, string]; severe: [string, string]; critical: [string, string] }>;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickN<T>(arr: readonly T[], min: number, max: number): T[] {
  const count = min + Math.floor(Math.random() * (max - min + 1));
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, Math.min(count, arr.length));
}

function generateFallbackCase(params: GenerationParams, index: number): CaseScenario {
  const severity = params.severity ?? (params.difficulty <= 2 ? 'mild' : params.difficulty >= 4 ? 'severe' : 'moderate') as CaseSeverity;
  const gender = pick(GENDERS);
  const age = params.specialPopulation?.includes('儿童') ? pick([3, 5, 7, 10, 14])
    : params.specialPopulation?.includes('老年') ? pick([62, 68, 72, 78, 82, 85])
    : pick([22, 28, 35, 42, 48, 52, 58, 65, 70]);
  const weight = gender === 'male' ? pick([60, 65, 70, 75, 80, 85]) : pick([50, 55, 58, 62, 65, 72]);

  // 基础病选择
  const diseasePool = age >= 60 ? DISEASE_POOL.elderly
    : params.specialPopulation?.includes('孕妇') ? DISEASE_POOL.pregnant
    : DISEASE_POOL.common;
  const underlyingCount = age >= 60 ? pick([1, 1, 2, 2, 3]) : pick([0, 0, 1]);
  const underlyingConditions = pickN(diseasePool, 0, underlyingCount).map((d) => {
    if (d.includes('{G}')) {
      return d.replace('{G}', gender === 'female' ? '2' : '0').replace('{P}', pick(['0', '1', '2']));
    }
    return d;
  });

  const specialPopulation = params.specialPopulation ?? [];

  // 感染源相关描述
  const infectionType = params.infectionType;
  const template = FALLBACK_TEMPLATES[infectionType];
  const templateStr = template
    ? pick((template as FallbackTemplate).descriptionTemplates)
    : '{age}岁{gender}，出现{主诉特征}{天数}，既往{基础病}。';

  const symptomList = getSymptomsByType(infectionType);
  const mainSymptom = pick(symptomList.main);
  const companionSymptom = pick(symptomList.companion);
  const days = pick([1, 2, 3, 3, 5, 5, 7, 7, 10, 14]);

  const description = templateStr
    .replace('{age}', String(age))
    .replace('{gender}', gender === 'male' ? '男' : '女')
    .replace('{主诉特征}', mainSymptom)
    .replace('{伴随症状}', companionSymptom)
    .replace('{天数}', String(days))
    .replace('{基础病}', underlyingConditions.length > 0 ? underlyingConditions.join('、') : '既往体健')
    .replace('{住院科室}', pick(['呼吸科', '普外科', 'ICU', '神经内科', '肾内科']))
    .replace('{手术名称}', pick(SURGERY_NAMES))
    .replace('{导管类型}', pick(INVASIVE_PROCEDURES))
    .replace('{侵入性操作史}', '有' + pick(INVASIVE_PROCEDURES) + '史')
    .replace('{外伤类型}', pick(INJURY_TYPES))
    .replace('{误吸风险因素}', pick(ASPIRATION_RISKS))
    .replace('{免疫抑制状态}', pick(IMMUNOCOMPROMISED))
    .replace('{植入器械}', pick(IMPLANT_DEVICES));

  // 生命体征
  const vitals = generateVitalsBySeverity(severity);

  // 实验室检查
  const labFindings = generateLabFindings(severity, infectionType);

  // 药品选择
  const drugsByTier = DRUG_DATABASE.filter((d) => d.tier === params.tierRequired);
  const selectedCorrect = pickN(drugsByTier.length > 0 ? drugsByTier : DRUG_DATABASE, 1, 2);
  const correctDrugIds = selectedCorrect.map((d) => d.id);

  // 可替代方案（另一梯级的同类药品或其他同级别药品）
  const alternativeDrugs = DRUG_DATABASE.filter(
    (d) => d.tier === params.tierRequired && !correctDrugIds.includes(d.id),
  );
  const acceptableAlternatives = pickN(alternativeDrugs.length > 0 ? alternativeDrugs : DRUG_DATABASE, 1, 2).map((d) => d.id);

  // 常见错误（从非正确答案中随机选）
  const wrongDrugs = DRUG_DATABASE.filter((d) => !correctDrugIds.includes(d.id));
  const commonMistakesArray = pickN(wrongDrugs, 2, 3);
  const commonMistakes = commonMistakesArray.map((d) => `使用${d.name}（${getCommonMistakeReason(d, correctDrugIds)}）`);

  // 标签
  const tags = generateTags(infectionType, severity, specialPopulation);

  // ID
  const caseId = `gen-${Date.now().toString(36)}-${index}-${uuidv4().slice(0, 4)}`;

  return {
    id: caseId,
    title: generateTitle(infectionType, severity),
    description,
    severity,
    infectionType: infectionType as InfectionType,
    patientInfo: {
      age,
      weight,
      gender,
      allergies: pickN(['青霉素', '磺胺', '头孢', '喹诺酮'], 0, 1) as string[],
      underlyingConditions,
      organFunction: {
        liver: age >= 70 || specialPopulation.includes('老年') ? (pick(['normal', 'mild_impairment']) as CaseScenario['patientInfo']['organFunction']['liver']) : 'normal',
        renal: age >= 70 || specialPopulation.includes('老年') ? (pick(['normal', 'mild_impairment']) as CaseScenario['patientInfo']['organFunction']['renal']) : 'normal',
      },
      specialPopulation,
    },
    vitalSigns: vitals,
    labFindings,
    correctDrugIds,
    acceptableAlternatives,
    tierRequired: params.tierRequired,
    commonMistakes,
    tags,
    difficulty: params.difficulty,
  };
}

// ===== 症状描述池 =====

interface SymptomMap {
  main: string[];
  companion: string[];
}

const SYMPTOM_POOL: Record<string, SymptomMap> = {
  common: {
    main: ['发热、咳嗽', '反复发热', '寒战高热', '低热伴乏力', '发热伴寒战'],
    companion: ['咳黄痰', '胸痛', '呼吸困难', '头痛', '肌肉酸痛'],
  },
  uti: {
    main: ['尿频、尿急、尿痛', '发热伴腰痛', '排尿困难'],
    companion: ['肉眼血尿', '下腹坠胀', '恶心', '乏力'],
  },
  abdominal: {
    main: ['腹痛、腹胀', '右上腹痛', '全腹痛', '转移性右下腹痛'],
    companion: ['发热', '恶心呕吐', '食欲减退', '黄疸'],
  },
  skin: {
    main: ['局部红肿热痛', '伤口渗液', '皮肤溃烂', '红肿范围扩大'],
    companion: ['发热', '局部皮温升高', '疼痛加剧', '恶臭分泌物'],
  },
  sepsis: {
    main: ['突发寒战高热', '意识模糊', '呼吸急促', '低血压'],
    companion: ['四肢湿冷', '少尿', '皮肤花斑', '烦躁不安'],
  },
  wound: {
    main: ['切口红肿渗液', '切口疼痛加剧', '切口裂开', '脓性分泌物'],
    companion: ['发热', '局部压痛', '皮温升高', '脓性渗出'],
  },
};

function getSymptomsByType(type: string): SymptomMap {
  if (type.includes('catheter') || type.includes('uti')) return SYMPTOM_POOL.uti;
  if (type.includes('surgical') || type.includes('wound')) return SYMPTOM_POOL.wound;
  if (type.includes('abd') || type.includes('aspiration')) return SYMPTOM_POOL.abdominal;
  if (type.includes('sst') || type.includes('traumatic')) return SYMPTOM_POOL.skin;
  if (type.includes('sepsis') || type.includes('bacteremia')) return SYMPTOM_POOL.sepsis;
  return SYMPTOM_POOL.common;
}

// ===== 生命体征生成 =====

const VITAL_RANGES: FallbackVitalSigns = {
  temperature: { mild: ['37.2°C', '38.0°C'], moderate: ['38.0°C', '38.8°C'], severe: ['38.8°C', '39.5°C'], critical: ['39.0°C', '40.0°C'] },
  heartRate: { mild: ['80 bpm', '92 bpm'], moderate: ['92 bpm', '105 bpm'], severe: ['105 bpm', '118 bpm'], critical: ['118 bpm', '130 bpm'] },
  bloodPressure: { mild: ['120/80 mmHg', '110/70 mmHg'], moderate: ['110/70 mmHg', '100/65 mmHg'], severe: ['100/65 mmHg', '90/60 mmHg'], critical: ['85/50 mmHg', '75/40 mmHg'] },
  respiratoryRate: { mild: ['16/min', '18/min'], moderate: ['18/min', '22/min'], severe: ['22/min', '26/min'], critical: ['26/min', '32/min'] },
  oxygenSaturation: { mild: ['97%', '95%'], moderate: ['95%', '93%'], severe: ['92%', '88%'], critical: ['88%', '82%'] },
};

function randBetween(range: [string, string]): string {
  return range[Math.floor(Math.random() * range.length)];
}

function generateVitalsBySeverity(severity: CaseSeverity): CaseScenario['vitalSigns'] {
  const s = severity;
  return {
    temperature: randBetween(VITAL_RANGES.temperature[s]),
    heartRate: randBetween(VITAL_RANGES.heartRate[s]),
    bloodPressure: randBetween(VITAL_RANGES.bloodPressure[s]),
    respiratoryRate: randBetween(VITAL_RANGES.respiratoryRate[s]),
    oxygenSaturation: randBetween(VITAL_RANGES.oxygenSaturation[s]),
  };
}

// ===== 实验室检查生成 =====

const WBC_RANGES: Record<CaseSeverity, string> = {
  mild: '8.5-10.5',
  moderate: '10.5-14.0',
  severe: '14.0-18.0',
  critical: '16.0-22.0',
};

const CRP_RANGES: Record<CaseSeverity, string> = {
  mild: '10-30',
  moderate: '30-70',
  severe: '70-150',
  critical: '120-250',
};

const PCT_RANGES: Record<CaseSeverity, string> = {
  mild: '<0.5',
  moderate: '0.5-2.0',
  severe: '2.0-5.0',
  critical: '5.0-15.0',
};

function pickWbc(severity: CaseSeverity): string {
  const range = WBC_RANGES[severity];
  const [lo, hi] = range.split('-').map(Number);
  if (range.startsWith('<')) return range;
  const val = lo + Math.random() * (hi - lo);
  return `WBC ${val.toFixed(1)}×10^9/L，中性粒细胞 ${Math.round(70 + Math.random() * 22)}%`;
}

function pickCrp(severity: CaseSeverity): string {
  const range = CRP_RANGES[severity];
  const [lo, hi] = range.split('-').map(Number);
  if (range.startsWith('<')) return range;
  const val = lo + Math.random() * (hi - lo);
  return `CRP ${Math.round(val)} mg/L`;
}

function pickPct(severity: CaseSeverity): string {
  const range = PCT_RANGES[severity];
  if (range.startsWith('<')) return range;
  const [lo, hi] = range.split('-').map(Number);
  const val = lo + Math.random() * (hi - lo);
  return `PCT ${val.toFixed(1)} ng/mL`;
}

function generateLabFindings(severity: CaseSeverity, infectionType: string): string[] {
  const findings: string[] = [];
  findings.push(pickWbc(severity));
  findings.push(pickCrp(severity));
  if (severity !== 'mild') findings.push(pickPct(severity));

  if (infectionType.includes('community') || infectionType.includes('aspiration')) {
    findings.push(pick(['胸片示右下肺斑片状阴影', '胸片示左下肺大片实变影', '胸片示双肺多发斑片影', '胸部CT示右肺上叶实变伴支气管气像']));
  }
  if (infectionType.includes('uti') || infectionType.includes('catheter')) {
    findings.push(pick(['尿常规：WBC +++，亚硝酸盐 +', '尿常规：WBC ++++，蛋白 +', '尿常规：WBC +++，亚硝酸盐 -']));
  }
  if (infectionType.includes('abd') || infectionType.includes('surgical')) {
    findings.push(pick(['腹部超声示腹腔积液', '腹部CT示腹腔脓肿形成', '腹部B超示靶器官炎症改变']));
  }
  if (infectionType.includes('sst') || infectionType.includes('traumatic')) {
    findings.push(pick(['创面分泌物培养待报', '局部超声示软组织水肿']));
  }
  if (severe(severity)) {
    findings.push(pick(['血气分析示低氧血症', '血乳酸升高', '血培养标本已采集']));
  }

  return findings.length >= 2 ? findings : [...findings, '血常规示感染征象', '炎症指标升高'];
}

function severe(s: CaseSeverity): boolean {
  return s === 'severe' || s === 'critical';
}

function generateTitle(infectionType: string, severity: CaseSeverity): string {
  const typeMap: Record<string, string> = {
    community_acquired: '社区获得性肺炎',
    nosocomial: '院内感染',
    surgical_site: '切口感染',
    catheter_related: '导管相关性感染',
    aspiration: '吸入性肺炎',
    opportunistic: '机会性感染',
    post_traumatic: '创伤后感染',
    device_related: '器械相关性感染',
  };

  const sevMap: Record<CaseSeverity, string> = {
    mild: '轻症', moderate: '中症', severe: '重症', critical: '危重',
  };

  const baseType = typeMap[infectionType] ?? '感染';
  const sevLabel = sevMap[severity];
  const extras = ['', '（经验治疗）', '（治疗调整）', '（合并基础病）'];
  return `${sevLabel}${baseType}${pick(extras)}`;
}

function generateTags(infectionType: string, severity: CaseSeverity, specialPop: string[]): string[] {
  const tags: string[] = [];
  if (FALLBACK_TEMPLATES[infectionType]) {
    tags.push(...pickN((FALLBACK_TEMPLATES[infectionType] as FallbackTemplate).tagHints, 1, 2));
  }
  if (severity === 'severe' || severity === 'critical') tags.push('重症');
  if (specialPop.includes('老年')) tags.push('老年');
  if (specialPop.includes('儿童')) tags.push('儿童');
  if (specialPop.includes('孕妇')) tags.push('妊娠期');
  if (tags.length === 0) tags.push('感染', '经验治疗');
  return tags;
}

function getCommonMistakeReason(drug: { name: string; note: string }, correctIds: string[]): string {
  const reasons = [
    '抗菌谱不合适',
    '过度治疗',
    '覆盖不足',
    '不适用该适应症',
  ];
  return pick(reasons);
}

// ===== 主生成方法 =====

export async function generateCases(params: CaseGenParams): Promise<GenerationResult> {
  const count = params.count ?? 1;
  const config = loadLlmConfig();
  const llmAvailable = isLlmAvailable(config);
  const useLlm = llmAvailable && params.useLlm !== false;

  const genParams: GenerationParams = {
    infectionType: params.infectionType,
    tierRequired: params.tierRequired,
    difficulty: params.difficulty,
    severity: params.severity,
    specialPopulation: params.specialPopulation,
  };

  if (!useLlm) {
    // 纯 fallback 路径
    const cases: CaseScenario[] = [];
    for (let i = 0; i < count; i++) {
      cases.push(generateFallbackCase(genParams, i));
    }
    return { cases, source: 'fallback' };
  }

  // 尝试 LLM 路径
  const prompt = buildGenerationPrompt(genParams);
  const errors: string[] = [];

  try {
    const llmContent = await callLlm(prompt, SYSTEM_PROMPT, config);
    const parsed = parseLlmCaseResponse(llmContent);

    const validCases: CaseScenario[] = [];
    for (const partial of parsed) {
      const validationErrors = validateGeneratedCase(partial);
      if (validationErrors.length === 0) {
        validCases.push({
          ...partial as CaseScenario,
          id: partial.id ?? `llm-${Date.now().toString(36)}-${validCases.length}-${uuidv4().slice(0, 4)}`,
        });
      } else {
        errors.push(`验证失败: ${validationErrors.map((e) => `${e.field}: ${e.message}`).join('; ')}`);
      }
    }

    // LLM 结果不足时回退补齐
    if (validCases.length >= count) {
      return { cases: validCases.slice(0, count), source: 'llm' };
    }

    // 补齐剩余的
    const remaining = count - validCases.length;
    const fallbackCases: CaseScenario[] = [];
    for (let i = 0; i < remaining; i++) {
      fallbackCases.push(generateFallbackCase(genParams, validCases.length + i));
    }

    return {
      cases: [...validCases, ...fallbackCases],
      source: validCases.length > 0 ? 'mixed' : 'fallback',
      errors: errors.length > 0 ? errors : undefined,
    };
  } catch (err) {
    // LLM 失败，完全回退
    const message = err instanceof Error ? err.message : String(err);
    errors.push(message);

    const cases: CaseScenario[] = [];
    for (let i = 0; i < count; i++) {
      cases.push(generateFallbackCase(genParams, i));
    }

    return { cases, source: 'fallback', errors };
  }
}

// ===== 病例变体生成 =====

export async function generateCaseVariation(
  baseCaseId: string,
  baseCases: CaseScenario[],
): Promise<GenerationResult> {
  const baseCase = baseCases.find((c) => c.id === baseCaseId);
  if (!baseCase) {
    throw new Error(`未找到基础病例: ${baseCaseId}`);
  }

  const config = loadLlmConfig();
  const llmAvailable = isLlmAvailable(config);

  if (llmAvailable) {
    try {
      const prompt = buildVariationPrompt(baseCaseId, baseCase.title);
      const content = await callLlm(prompt, SYSTEM_PROMPT, config);
      const parsed = parseLlmCaseResponse(content);

      if (parsed.length > 0) {
        const validationErrors = validateGeneratedCase(parsed[0]);
        if (validationErrors.length === 0) {
          const varied: CaseScenario = {
            ...(parsed[0] as CaseScenario),
            id: `var-${Date.now().toString(36)}-${uuidv4().slice(0, 4)}`,
          };
          return { cases: [varied], source: 'llm' };
        }
      }
    } catch {
      // LLM 失败，回退到参数变异
    }
  }

  // 回退：修改基础病例的某些参数
  const varied = generateVariationFromBase(baseCase);
  return { cases: [varied], source: 'fallback' };
}

function generateVariationFromBase(base: CaseScenario): CaseScenario {
  const severityShift: CaseSeverity[] = [
    CaseSeverity.Mild,
    CaseSeverity.Moderate,
    CaseSeverity.Severe,
    CaseSeverity.Critical,
  ];
  const currentIdx = severityShift.indexOf(base.severity);
  const newSeverity = currentIdx > 0 && currentIdx < severityShift.length - 1
    ? severityShift[currentIdx + (Math.random() > 0.5 ? 1 : -1)]
    : base.severity;

  const ageShift = Math.floor(Math.random() * 15) - 5;
  const newAge = Math.max(1, Math.min(90, base.patientInfo.age + ageShift));

  return {
    ...base,
    id: `var-${Date.now().toString(36)}-${uuidv4().slice(0, 4)}`,
    title: `${base.title}（变体）`,
    severity: newSeverity,
    difficulty: Math.max(1, Math.min(5, base.difficulty + (Math.random() > 0.5 ? 1 : -1))) as 1 | 2 | 3 | 4 | 5,
    patientInfo: {
      ...base.patientInfo,
      age: newAge,
    },
    vitalSigns: generateVitalsBySeverity(newSeverity),
    labFindings: generateLabFindings(newSeverity, base.infectionType),
    tags: [...base.tags, '变体'],
  };
}
