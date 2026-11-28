'use server';

import db from '@/lib/db';
import { requireAuth } from '@/lib/auth';

interface GameScore {
  id: number;
  player_name: string;
  score: number;
  max_combo: number;
  created_at: string;
}

// 30 秒小游戏可产生的分数范围
const MAX_SCORE = 1_000_000;
const MAX_LEADERBOARD_ROWS = 100;

function isSmallNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_SCORE;
}

export async function submitGameScore(score: number, maxCombo: number): Promise<{ rank: number }> {
  const account = await requireAuth();
  if (!isSmallNonNegativeInteger(score) || !isSmallNonNegativeInteger(maxCombo)) {
    throw new Error('分数格式无效');
  }
  const playerName = account.display_name ?? account.username ?? '匿名玩家';

  db.prepare(`
    INSERT INTO game_scores (player_name, score, max_combo)
    VALUES (?, ?, ?)
  `).run(playerName, score, maxCombo);

  const rank = db.prepare(
    'SELECT COUNT(*) + 1 as rank FROM game_scores WHERE score > ?'
  ).get(score) as { rank: number };

  return { rank: rank.rank };
}

export async function getGameLeaderboard(limit = 10): Promise<GameScore[]> {
  await requireAuth();
  const requested = Number(limit);
  const safeLimit = Number.isInteger(requested) && requested > 0
    ? Math.min(requested, MAX_LEADERBOARD_ROWS)
    : 10;
  return db.prepare(`
    SELECT id, player_name, score, max_combo, created_at
    FROM game_scores
    ORDER BY score DESC, created_at ASC
    LIMIT ?
  `).all(safeLimit) as GameScore[];
}
