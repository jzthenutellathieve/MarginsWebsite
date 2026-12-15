// Counter keys live in Redis, not in a deployment or a generated HTML file.
// Only the short-lived visit receipts expire. Never expire the article totals.
const keyFor = id => `margins:article-views:{${id}}`;

const VISIT_SECONDS = 30 * 60;
const READ_MS = 5000;
const readCommand = id => ['HMGET', keyFor(id), 'recorded', 'historical', 'startedAt', 'historicalThrough'];

// Both keys use the article's Redis hash slot. Check elapsed server time and
// consume the receipt in one operation, including for concurrent tabs/retries.
const VISIT = `
local state = redis.call('GET', KEYS[2])
local seconds = tonumber(ARGV[3])
if ARGV[1] == 'start' and not state then
  redis.call('SET', KEYS[2], 'pending', 'EX', seconds)
  state = 'pending'
elseif ARGV[1] == 'count' and state == 'pending' then
  local ttl = redis.call('PTTL', KEYS[2])
  if ttl >= 0 and ttl <= seconds * 1000 - tonumber(ARGV[4]) then
    redis.call('HSETNX', KEYS[1], 'startedAt', ARGV[2])
    redis.call('HINCRBY', KEYS[1], 'recorded', 1)
    redis.call('SET', KEYS[2], 'counted', 'EX', seconds)
    state = 'accepted'
  end
end
local counts = redis.call('HMGET', KEYS[1], 'recorded', 'historical', 'startedAt', 'historicalThrough')
return {counts, state or 'expired'}
`;

const IMPORT = `
if redis.call('HEXISTS', KEYS[1], 'historical') == 1 then
  return redis.error_reply('Historical views have already been imported')
end
local started = redis.call('HGET', KEYS[1], 'startedAt')
if started and ARGV[2] > started then
  return redis.error_reply('Historical range overlaps recorded views')
end
redis.call('HSET', KEYS[1], 'historical', ARGV[1], 'historicalThrough', ARGV[2], 'historicalSource', ARGV[3])
return redis.call('HMGET', KEYS[1], 'recorded', 'historical', 'startedAt', 'historicalThrough')
`;

function configFrom(env) {
  const url = (env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '').trim();
  const token = (env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || '').trim();
  let valid = false;
  try {
    const parsed = new URL(url);
    valid = parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
      !parsed.search && !parsed.hash;
  } catch {}
  return {url: url.replace(/\/$/, ''), token, ready: valid && !!token};
}

function snapshot(values) {
  if (!Array.isArray(values) || values.length !== 4) throw new Error('Invalid counter response');
  const [recorded, historical] = values.slice(0, 2).map(v => v === null || v === false ? 0 : Number(v));
  const total = recorded + historical;
  if (![recorded, historical, total].every(v => Number.isSafeInteger(v) && v >= 0)) {
    throw new Error('Invalid view count');
  }
  return {views:total, recordedViews:recorded, historicalViews:historical,
    trackedSince:values[2] || null, historicalThrough:values[3] || null};
}

function createStore({env = process.env, fetchImpl = fetch} = {}) {
  const config = configFrom(env);
  async function command(parts, path = '') {
    if (!config.ready) throw new Error('View storage is not configured');
    const response = await fetchImpl(config.url + path, {
      method:'POST', redirect:'error',
      headers:{Authorization:`Bearer ${config.token}`, 'Content-Type':'application/json'},
      body:JSON.stringify(parts), signal:AbortSignal.timeout(5000)
    });
    if (!response.ok) throw new Error('View storage is unavailable');
    const data = await response.json();
    if (data.error) throw new Error('View storage rejected the operation');
    return path ? data : data.result;
  }
  return {
    ready:config.ready,
    read:id => command(readCommand(id)).then(snapshot),
    async totals(ids) {
      const rows = await command(ids.map(readCommand), '/pipeline');
      if (!Array.isArray(rows) || rows.length !== ids.length) throw new Error('Invalid totals');
      return Object.fromEntries(ids.map((id, i) => [id, snapshot(rows[i].result).views]));
    },
    async visit(id, token, action, timestamp) {
      const [values, state] = await command(['EVAL', VISIT, 2, keyFor(id),
        `${keyFor(id)}:visit:${token}`, action, timestamp, VISIT_SECONDS, READ_MS]);
      return {...snapshot(values), state};
    },
    importHistory:(id, count, through, source) => command(['EVAL', IMPORT, 1,
      keyFor(id), count, through, source]).then(snapshot)
  };
}

module.exports = {createStore, configFrom, keyFor, VISIT, VISIT_SECONDS, READ_MS, IMPORT, snapshot};
