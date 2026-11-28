import { parentPort } from 'node:worker_threads';

/** Deterministic, local recommendation scorer. It never receives message text or raw JIDs. */
export function rankMenuRecommendations({
  candidates = [],
  userEvents = [],
  globalEvents = [],
  limit = 3,
  now = Date.now(),
} = {}) {
  const userCounts = new Map();
  const categoryCounts = new Map();
  const globalCounts = new Map();
  const recentSet = new Set();
  for (const event of userEvents) {
    const command = String(event.command || '').toLowerCase();
    if (!command) continue;
    userCounts.set(command, (userCounts.get(command) || 0) + 1);
    if (event.category) categoryCounts.set(event.category, (categoryCounts.get(event.category) || 0) + 1);
    if (now - Number(event.at || 0) < 6 * 60 * 60_000) recentSet.add(command);
  }
  for (const event of globalEvents) {
    const command = String(event.command || '').toLowerCase();
    if (!command || command.startsWith('menu:')) continue;
    const ageHours = Math.max(0, (now - Number(event.at || now)) / 3_600_000);
    const recencyWeight = Math.exp(-ageHours / 72);
    globalCounts.set(command, (globalCounts.get(command) || 0) + recencyWeight);
  }
  const maxGlobal = Math.max(1, ...globalCounts.values());
  return candidates
    .filter(item => item && item.name && item.name !== 'menu' && item.name !== 'help')
    .map(item => {
      const own = userCounts.get(item.name) || 0;
      const categoryAffinity = categoryCounts.get(item.category) || 0;
      const trend = (globalCounts.get(item.name) || 0) / maxGlobal;
      const unusedBoost = own === 0 ? 1.25 : 0;
      const recentPenalty = recentSet.has(item.name) ? 0.65 : 0;
      const score =
        Math.round(
          (Math.log1p(own) * 1.8 + Math.log1p(categoryAffinity) * 1.25 + trend * 2.2 + unusedBoost - recentPenalty) *
            1000,
        ) / 1000;
      return { name: item.name, category: item.category, description: item.description || '', score };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, Math.max(1, Math.min(5, Number(limit) || 3)));
}

if (parentPort) {
  parentPort.on('message', message => {
    if (!message || message.type !== 'rank') return;
    try {
      const recommendations = rankMenuRecommendations(message.payload || {});
      parentPort.postMessage({ id: message.id, recommendations });
    } catch (error) {
      parentPort.postMessage({ id: message.id, error: String(error?.message || error) });
    }
  });
}
