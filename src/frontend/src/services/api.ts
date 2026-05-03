import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface HealthStatus {
  status: string;
  version: string;
  uptime: number;
  timestamp: string;
}

export interface GameConfig {
  playerName: string;
  doctorLevel: 'junior' | 'intermediate' | 'senior';
  caseCount: number;
  mode?: 'quick' | 'full';
}

export interface GameSession {
  id?: string;
  sessionId?: string;
  cases: CaseScenario[];
  currentCaseIndex: number;
  currentCase?: CaseScenario | null;
  totalCases?: number;
  phase: string;
  state?: string;
  score: number;
  actions: GameAction[];
  playerInfo: {
    name: string;
    doctorLevel: string;
  };
}

export interface PatientInfo {
  age: number;
  weight: number;
  gender: string;
  allergies: string[];
  underlyingConditions: string[];
  organFunction: {
    liver: string;
    renal: string;
  };
  specialPopulation: string[];
}

export interface CaseScenario {
  id: string;
  title: string;
  description: string;
  severity: string;
  infectionType: string;
  patientInfo: PatientInfo;
  vitalSigns: {
    temperature: string;
    heartRate: string;
    bloodPressure: string;
    respiratoryRate: string;
    oxygenSaturation: string;
  };
  labFindings: string[];
  correctDrugIds: string[];
  acceptableAlternatives: string[];
  tierRequired: string;
  commonMistakes: string[];
  tags: string[];
  difficulty: number;
}

export interface Drug {
  id: string;
  name: string;
  nameEn?: string;
  tier: string;
  category: string;
  spectrum: string[];
  sideEffects: string[];
  note?: string;
  commonDosage?: string;
  outpatientAllowed: boolean;
}

export interface GameAction {
  selectedDrugIds: string[];
  tier: string;
  reasoning?: string;
  bypassRequested?: boolean;
  bypassReason?: string;
  emergency?: boolean;
  consultation?: boolean;
}

export interface DetailItem {
  label: string;
  score: number;
  reason: string;
}

export interface FeedbackItem {
  verdict: 'perfect' | 'good' | 'fair' | 'poor';
  totalScore: number;
  tierMatch: boolean;
  bypassUsed: boolean;
  ruleResults: Array<{
    ruleId: string;
    ruleName: string;
    verdict: string;
    score: number;
    message: string;
    details?: string;
  }>;
  correctDrugs: Drug[];
  explanation: string;
  improvementTips: string[];
}

export interface GameResultData {
  totalScore: number;
  maxPossibleScore: number;
  accuracy: number;
  tierMatchRate: number;
  bypassUsed: boolean;
  bypassCount: number;
  feedback: FeedbackItem[];
  scoreBreakdown: {
    detailItems: DetailItem[];
  };
}

export interface GameResultSummary {
  score: number;
  accuracy: number;
  tierDistribution: Record<string, number>;
  commonErrors: Array<{
    pattern: string;
    frequency: number;
    examples: string[];
    suggestion: string;
  }>;
}

export interface ScoreBreakdown {
  tierMatchScore: number;
  tierAccessScore: number;
  bypassScore: number;
  combinationScore: number;
  spectrumScore: number;
  contraindicationScore: number;
  totalScore: number;
  maxPossible: number;
  accuracy: number;
}

export interface CommonErrorItem {
  pattern: string;
  frequency: number;
  examples: string[];
  suggestion: string;
}

export interface PlayerProfile {
  playerName: string;
  style: string;
  accuracy: number;
  tierDistribution: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  commonErrors: CommonErrorItem[];
  totalGames: number;
  totalScore: number;
  averageScore: number;
}

export interface GameSummary {
  id: string;
  playerName: string;
  doctorLevel: string;
  totalScore: number;
  maxScore: number;
  accuracy: number;
  caseCount: number;
  date: string;
}

export interface ErrorPattern {
  ruleId: string;
  count: number;
  description: string;
}

// Health
export async function checkHealth(): Promise<HealthStatus> {
  const { data } = await api.get('/health');
  return data;
}

// Games
export async function createGame(config: GameConfig): Promise<GameSession> {
  const { data } = await api.post('/games', config);
  return data;
}

export async function getGame(gameId: string): Promise<GameSession> {
  const { data } = await api.get(`/games/${gameId}`);
  return data;
}

export async function submitAction(
  gameId: string,
  action: GameAction
): Promise<{
  feedback: {
    verdict: string;
    totalScore: number;
    tierMatch: boolean;
    bypassUsed: boolean;
    ruleResults: Array<{ ruleId: string; ruleName: string; verdict: string; score: number; message: string; details?: string }>;
    correctDrugs: Drug[];
    explanation: string;
    improvementTips: string[];
  };
  currentScore: number;
  tierDistribution: Record<string, number>;
  phase: string;
}> {
  const { data } = await api.post(`/games/${gameId}/actions`, action);
  return data;
}

export async function nextCase(gameId: string): Promise<{ hasNext: boolean; phase: string; case: CaseScenario | null }> {
  const { data } = await api.post(`/games/${gameId}/next`);
  return data;
}

export async function getGameResult(gameId: string): Promise<{ result: GameResultData; summary: GameResultSummary }> {
  const { data } = await api.get(`/games/${gameId}/result`);
  return data;
}

export async function listGames(playerName?: string): Promise<GameSession[]> {
  const params = playerName ? { player: playerName } : {};
  const { data } = await api.get('/games', { params });
  return data;
}

export async function deleteGame(gameId: string): Promise<void> {
  await api.delete(`/games/${gameId}`);
}

// Cases
export async function listCases(filters?: Record<string, string>): Promise<{ total: number; cases: CaseScenario[] }> {
  const { data } = await api.get('/cases', { params: filters });
  return data;
}

export async function getCase(caseId: string): Promise<CaseScenario> {
  const { data } = await api.get(`/cases/${caseId}`);
  return data;
}

export async function createCase(caseData: Partial<CaseScenario>): Promise<CaseScenario> {
  const { data } = await api.post('/cases', caseData);
  return data;
}

export async function updateCase(caseId: string, caseData: Partial<CaseScenario>): Promise<CaseScenario> {
  const { data } = await api.put(`/cases/${caseId}`, caseData);
  return data;
}

export async function deleteCaseApi(caseId: string): Promise<void> {
  await api.delete(`/cases/${caseId}`);
}

export async function getCaseStats(): Promise<Record<string, unknown>> {
  const { data } = await api.get('/cases/stats');
  return data;
}

export async function getRandomCases(count?: number): Promise<CaseScenario[]> {
  const { data } = await api.get('/cases/random', { params: { count } });
  return data;
}

// Drugs
export async function listDrugs(tier?: string): Promise<Drug[]> {
  const params = tier ? { tier } : {};
  const { data } = await api.get('/drugs', { params });
  return data;
}

// Players
export async function getPlayerProfile(name: string): Promise<PlayerProfile> {
  const { data } = await api.get(`/players/${name}/profile`);
  return data;
}

export async function getPlayerHistory(name: string): Promise<GameSummary[]> {
  const { data } = await api.get(`/players/${name}/history`);
  return data;
}

export interface LeaderboardEntry {
  rank: number;
  playerName: string;
  totalScore: number;
  totalGames: number;
  averageAccuracy: number;
  averageScore: number;
}

export interface DashboardData {
  totalGames: number;
  uniquePlayers: number;
  totalScore: number;
  averageAccuracy: number;
  averageScore: number;
}

export interface AccuracyDistribution {
  excellent: number;
  good: number;
  fair: number;
  poor: number;
}

export interface AccuracyReport {
  totalGames: number;
  passedGames: number;
  passRate: number;
  accuracyDistribution: AccuracyDistribution;
  byDoctorLevel: Record<string, { total: number; passed: number }>;
}

export interface TierDistItem {
  count: number;
  percentage: number;
}

export interface TierDistributionReport {
  totalGames: number;
  totalSelections: number;
  distribution: {
    nonRestricted: TierDistItem;
    restricted: TierDistItem;
    specialUse: TierDistItem;
  };
}

export interface CommonErrorEntry {
  pattern: string;
  ruleId: string;
  ruleName: string;
  frequency: number;
  examples: string[];
  suggestion: string;
}

export interface CommonErrorsReport {
  totalSessions: number;
  totalErrorTypes: number;
  errors: CommonErrorEntry[];
}

export async function getLeaderboard(): Promise<LeaderboardEntry[]> {
  const { data } = await api.get('/players/leaderboard');
  return data;
}

export async function getAccuracyReport(): Promise<AccuracyReport> {
  const { data } = await api.get('/reports/accuracy');
  return data;
}

export async function getTierDistributionReport(): Promise<TierDistributionReport> {
  const { data } = await api.get('/reports/tier-distribution');
  return data;
}

export async function getCommonErrorsReport(): Promise<CommonErrorsReport> {
  const { data } = await api.get('/reports/common-errors');
  return data;
}

export async function getDashboardReport(): Promise<DashboardData> {
  const { data } = await api.get('/reports/dashboard');
  return data;
}

export async function exportReport(gameId: string, format: 'json' | 'csv' = 'json'): Promise<Blob | Record<string, unknown>> {
  if (format === 'csv') {
    const { data } = await api.get(`/reports/export/${gameId}?format=csv`, {
      responseType: 'blob',
    });
    return data;
  }
  const { data } = await api.get(`/reports/export/${gameId}?format=json`);
  return data;
}

export default api;
