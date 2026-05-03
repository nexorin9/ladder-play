/**
 * LLM 配置管理
 *
 * 从环境变量读取 LLM 相关配置，提供默认值。
 * LLM 不可用时，generator 会使用确定性回退路径（模板+随机参数填充）。
 */

export interface LlmConfig {
  /** API 端点 URL（默认兼容 OpenAI 格式） */
  apiUrl: string;
  /** API Key（从环境变量读取，为空时启用回退模式） */
  apiKey: string;
  /** 模型名称 */
  model: string;
  /** 生成温度（0-2，建议 0.7-0.9） */
  temperature: number;
  /** 最大生成 Token 数 */
  maxTokens: number;
  /** 请求超时（毫秒） */
  timeoutMs: number;
}

const DEFAULTS: LlmConfig = {
  apiUrl: 'https://api.openai.com/v1/chat/completions',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.8,
  maxTokens: 2048,
  timeoutMs: 30000,
};

export function loadLlmConfig(): LlmConfig {
  return {
    apiUrl: process.env.LLM_API_URL || DEFAULTS.apiUrl,
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || DEFAULTS.model,
    temperature: parseFloat(process.env.LLM_TEMPERATURE || String(DEFAULTS.temperature)),
    maxTokens: parseInt(process.env.LLM_MAX_TOKENS || String(DEFAULTS.maxTokens), 10),
    timeoutMs: parseInt(process.env.LLM_TIMEOUT_MS || String(DEFAULTS.timeoutMs), 10),
  };
}

export function isLlmAvailable(config?: LlmConfig): boolean {
  const cfg = config ?? loadLlmConfig();
  return cfg.apiKey.length > 0 && cfg.apiKey !== 'your-api-key-here';
}
