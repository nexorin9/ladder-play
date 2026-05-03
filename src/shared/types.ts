// ===== Enums =====

export enum AntimicrobialTier {
  NonRestricted = 'non_restricted',
  Restricted = 'restricted',
  SpecialUse = 'special_use',
}

export enum CaseSeverity {
  Mild = 'mild',
  Moderate = 'moderate',
  Severe = 'severe',
  Critical = 'critical',
}

export enum InfectionType {
  CommunityAcquired = 'community_acquired',
  Nosocomial = 'nosocomial',
  SurgicalSite = 'surgical_site',
  CatheterRelated = 'catheter_related',
  Aspiration = 'aspiration',
  Opportunistic = 'opportunistic',
  PostTraumatic = 'post_traumatic',
  DeviceRelated = 'device_related',
}

export enum DoctorLevel {
  Junior = 'junior',
  Intermediate = 'intermediate',
  Senior = 'senior',
}

export enum ProfileStyle {
  Conservative = 'conservative',
  Aggressive = 'aggressive',
  Precise = 'precise',
  Experienced = 'experienced',
  Erratic = 'erratic',
}

export enum DrugCategory {
  Penicillin = 'penicillin',
  FirstGenCephalosporin = 'first_gen_cephalosporin',
  SecondGenCephalosporin = 'second_gen_cephalosporin',
  ThirdGenCephalosporin = 'third_gen_cephalosporin',
  FourthGenCephalosporin = 'fourth_gen_cephalosporin',
  Carbapenem = 'carbapenem',
  Macrolide = 'macrolide',
  Fluoroquinolone = 'fluoroquinolone',
  Aminoglycoside = 'aminoglycoside',
  Glycopeptide = 'glycopeptide',
  Oxazolidinone = 'oxazolidinone',
  Tetracycline = 'tetracycline',
  Nitroimidazole = 'nitroimidazole',
  Lincosamide = 'lincosamide',
  Sulfonamide = 'sulfonamide',
  Nitrofuran = 'nitrofuran',
  Antifungal = 'antifungal',
  Polymyxin = 'polymyxin',
  BLBLI = 'blbli', // beta-lactam/beta-lactamase inhibitor
  Other = 'other',
}

export enum GamePhase {
  Init = 'init',
  CaseIntro = 'case_intro',
  Selecting = 'selecting',
  Feedback = 'feedback',
  Result = 'result',
}

export enum RuleResultVerdict {
  Pass = 'pass',
  Fail = 'fail',
  Warning = 'warning',
  NotApplicable = 'not_applicable',
}

// ===== Interfaces =====

export interface Drug {
  id: string;
  name: string;
  nameEn: string;
  tier: AntimicrobialTier;
  category: DrugCategory;
  spectrum: string[];       // e.g. ['G+', 'G-', 'anaerobe', 'atypical']
  sideEffects: string[];    // e.g. ['过敏反应', '肾毒性']
  note: string;             // 注意事项
  commonDosage: string;     // e.g. '0.5g q8h iv'
  outpatientAllowed: boolean;
}

export interface PatientInfo {
  age: number;
  weight: number;
  gender: 'male' | 'female';
  allergies: string[];          // 过敏史
  underlyingConditions: string[]; // 基础病
  organFunction: {
    liver: 'normal' | 'mild_impairment' | 'moderate_impairment' | 'severe_impairment';
    renal: 'normal' | 'mild_impairment' | 'moderate_impairment' | 'severe_impairment';
  };
  specialPopulation: string[];  // e.g. ['老年', '儿童', '孕妇', '哺乳期']
}

export interface CaseScenario {
  id: string;
  title: string;
  description: string;
  severity: CaseSeverity;
  infectionType: InfectionType;
  patientInfo: PatientInfo;
  vitalSigns: {
    temperature: string;    // e.g. '38.5°C'
    heartRate: string;      // e.g. '90 bpm'
    bloodPressure: string;  // e.g. '120/80 mmHg'
    respiratoryRate: string; // e.g. '20/min'
    oxygenSaturation: string; // e.g. '95%'
  };
  labFindings: string[];
  correctDrugIds: string[];     // 正确答案（一个或多个）
  acceptableAlternatives: string[]; // 可接受的替代方案
  tierRequired: AntimicrobialTier;
  commonMistakes: string[];     // 常见错误选择
  tags: string[];               // 标签：e.g. ['肺炎', '社区获得', '经验治疗']
  difficulty: 1 | 2 | 3 | 4 | 5; // 难度
}

export interface GameAction {
  selectedDrugIds: string[];
  tier: AntimicrobialTier;
  reasoning?: string;
  bypassRequested: boolean;
  bypassReason?: string;
}

export interface RuleResult {
  ruleId: string;
  ruleName: string;
  verdict: RuleResultVerdict;
  score: number;
  message: string;
  details?: string;
}

export interface Feedback {
  verdict: 'perfect' | 'good' | 'fair' | 'poor';
  totalScore: number;
  tierMatch: boolean;
  bypassUsed: boolean;
  ruleResults: RuleResult[];
  correctDrugs: Drug[];
  explanation: string;
  improvementTips: string[];
  /** LLM 增强的自然语言解释（可选，作为 explanation 的补充） */
  llmExplanation?: string;
  /** LLM 增强的改进建议（可选，作为 improvementTips 的补充） */
  llmImprovementTips?: string[];
  /** 患者用药教育文案（LLM 增强或回退模板生成） */
  patientEducation?: string;
}

export interface ScoreBreakdown {
  baseScore: number;
  tierMatchScore: number;
  bypassScore: number;
  deescalationScore: number;
  combinationScore: number;
  timeBonus: number;
  totalScore: number;
  detailItems: Array<{
    label: string;
    score: number;
    reason: string;
  }>;
}

export interface GameResult {
  totalScore: number;
  maxPossibleScore: number;
  accuracy: number;
  tierMatchRate: number;
  bypassUsed: boolean;
  bypassCount: number;
  feedback: Feedback[];
  scoreBreakdown: ScoreBreakdown;
}

export interface ErrorPattern {
  pattern: string;
  frequency: number;
  examples: string[];
  suggestion: string;
}

export interface TierDistribution {
  nonRestricted: number;
  restricted: number;
  specialUse: number;
}

export interface PlayerProfile {
  playerName: string;
  style: ProfileStyle;
  accuracy: number;
  tierDistribution: TierDistribution;
  commonErrors: ErrorPattern[];
  strengths: string[];
  weaknesses: string[];
  totalGames: number;
  totalScore: number;
  averageScore: number;
}

export interface GameSession {
  id: string;
  playerName: string;
  doctorLevel: DoctorLevel;
  cases: CaseScenario[];
  currentCaseIndex: number;
  phase: GamePhase;
  actions: Array<{
    caseId: string;
    action: GameAction;
    result: RuleResult[];
    score: number;
  }>;
  score: number;
  tierDistribution: TierDistribution;
  startTime: Date;
  endTime?: Date;
}

export interface GameSummary {
  id: string;
  playerName: string;
  date: Date;
  totalCases: number;
  totalScore: number;
  maxPossibleScore: number;
  accuracy: number;
  doctorLevel: DoctorLevel;
}

export interface Preferences {
  darkMode: boolean;
  defaultCaseCount: number;
  defaultDifficulty: number;
  soundEnabled: boolean;
}
