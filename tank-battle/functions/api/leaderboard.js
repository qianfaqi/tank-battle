export async function onRequestGet({ env, request }) {
  const url = new URL(request.url);
  const sortBy = url.searchParams.get('sort') || 'wins'; // wins | damage | games
  let limit = parseInt(url.searchParams.get('limit') || '20', 10);
  if (!isFinite(limit) || limit < 1) limit = 20;
  limit = Math.min(limit, 100);

  let orderClause = 's.total_wins DESC';
  if (sortBy === 'damage') orderClause = 's.total_damage DESC';
  else if (sortBy === 'games') orderClause = 's.total_games DESC';
  else if (sortBy === 'winrate') {
    orderClause = 'CASE WHEN s.total_games > 0 THEN CAST(s.total_wins AS REAL) / s.total_games ELSE 0 END DESC, s.total_wins DESC';
  }

  const { results } = await env.DB.prepare(
    `SELECT u.username, s.total_wins, s.total_losses, s.total_games,
            s.total_damage, s.best_turn_count
     FROM user_saves s
     JOIN users u ON s.user_id = u.id
     WHERE s.total_games > 0
     ORDER BY ${orderClause}
     LIMIT ?`
  ).bind(limit).all();

  return Response.json({
    leaderboard: results.map((row, i) => ({
      rank: i + 1,
      username: row.username,
      wins: row.total_wins,
      losses: row.total_losses,
      games: row.total_games,
      damage: Math.round(row.total_damage * 10) / 10,
      winrate: row.total_games > 0 ? Math.round(row.total_wins / row.total_games * 1000) / 10 : 0,
      bestTurns: row.best_turn_count === 999 ? '-' : row.best_turn_count,
    })),
  });
}
