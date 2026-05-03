import { GameEngine } from '../engine/game-state.js';

let engine: GameEngine | null = null;

export function getEngine(): GameEngine {
  if (!engine) {
    engine = new GameEngine();
  }
  return engine;
}

export function resetEngine(): void {
  engine = null;
}
