const STORAGE_KEYS = {
  PLAYER_NAME: 'ladder_play_player_name',
  GAME_HISTORY_INDEX: 'ladder_play_history_index',
  PREFERENCES: 'ladder_play_preferences',
} as const;

export interface StoredPreferences {
  darkMode: boolean;
  defaultCaseCount: number;
  defaultDifficulty: number;
  soundEnabled: boolean;
}

export function savePlayerName(name: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.PLAYER_NAME, name);
  } catch {
    // localStorage not available
  }
}

export function getPlayerName(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.PLAYER_NAME);
  } catch {
    return null;
  }
}

export function saveGameHistoryIndex(index: Record<string, unknown>[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.GAME_HISTORY_INDEX, JSON.stringify(index));
  } catch {
    // ignore
  }
}

export function getGameHistoryIndex(): Record<string, unknown>[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.GAME_HISTORY_INDEX);
    return data ? JSON.parse(data) : [];
  } catch {
    return [];
  }
}

export function savePreferences(prefs: Partial<StoredPreferences>): void {
  try {
    const current = getPreferences();
    const merged = { ...current, ...prefs };
    localStorage.setItem(STORAGE_KEYS.PREFERENCES, JSON.stringify(merged));
  } catch {
    // ignore
  }
}

export function getPreferences(): StoredPreferences {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.PREFERENCES);
    if (data) return JSON.parse(data);
  } catch {
    // ignore
  }
  return {
    darkMode: false,
    defaultCaseCount: 10,
    defaultDifficulty: 3,
    soundEnabled: true,
  };
}

export function clearLocalData(): void {
  try {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignore
  }
}
