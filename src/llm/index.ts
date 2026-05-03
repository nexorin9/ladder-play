export { loadLlmConfig, isLlmAvailable } from './config.js';
export type { LlmConfig } from './config.js';
export { generateCases, generateCaseVariation, validateGeneratedCase, callLlm } from './generator.js';
export type { CaseGenParams, GenerationResult, ValidationError } from './generator.js';
export { buildGenerationPrompt, buildVariationPrompt } from './templates.js';
export {
  FeedbackGenerator,
  generateExplanation,
  generateImprovementTips,
  generatePatientEducation,
} from './feedback.js';
export type { FeedbackGenResult, FeedbackGenMultiResult } from './feedback.js';
export {
  EXPLANATION_SYSTEM_PROMPT,
  IMPROVEMENT_SYSTEM_PROMPT,
  PATIENT_EDUCATION_SYSTEM_PROMPT,
  buildExplanationPrompt,
  buildImprovementTipPrompt,
  buildPatientEducationPrompt,
  fallbackExplanation,
  fallbackImprovementTips,
  fallbackPatientEducation,
} from './feedback-templates.js';
export type {
  ExplanationPromptParams,
  ImprovementTipParams,
  PatientEducationParams,
  FallbackExplanationInput,
} from './feedback-templates.js';
