import Redis from 'ioredis';

// =============================================================================
// Where a rule keeps its memory between events
// =============================================================================
// Rules that count things over time ("5 failed logins in 10 minutes") need somewhere to
// remember earlier events. That place is a RuleStore, so the SAME engine can run:
//   live      → RedisRuleStore  (shared by all workers, atomic)
//   backtest  → MemoryRuleStore (a private scratchpad, nothing is written anywhere)

export interface WindowEntry { id: string; time: number }

export interface RuleStore {
  /**
   * Remembers an event (by id and time) under `key`, forgets entries older than `keepMs`
   * before it, and returns the entries whose time is within [from, to] (including this one).
   * Recording the same id twice is harmless, so a retried job is never counted twice.
   */
  record(key: string, id: string, time: number, opts: { keepMs: number; from: number; to: number }): Promise<WindowEntry[]>;
  /** Entries under `key` with a time within [from, to], without recording anything. */
  peek(key: string, from: number, to: number): Promise<WindowEntry[]>;
  /**
   * Claims a rule's cooldown, measured in EVENT time (see the long comment in detection.engine.ts).
   * Returns -1 if still cooling down; otherwise claims it and returns the previous alert's
   * time (0 if there was none), so a failed save can restore it.
   */
  claimCooldown(key: string, eventTime: number, cooldownMs: number): Promise<number>;
  /** Undoes a claim after the alert could not be saved. */
  restoreCooldown(key: string, previous: number, cooldownMs: number): Promise<void>;
}

// Redis returns sorted-set members WITH SCORES as a flat list: [id1, time1, id2, time2, ...].
export function toEntries(flat: string[] | undefined): WindowEntry[] {
  const out: WindowEntry[] = [];
  for (let i = 0; flat && i + 1 < flat.length; i += 2) out.push({ id: flat[i]!, time: Number(flat[i + 1]) });
  return out;
}

// A Lua script runs in Redis as one atomic step, so two workers handling the same actor
// at the same moment can't both claim the alert.
//   KEYS[1] = cooldown key, ARGV[1] = this event's time (ms), ARGV[2] = cooldown (ms)
const CLAIM_COOLDOWN_SCRIPT = `
local last = redis.call('GET', KEYS[1])
if last and math.abs(tonumber(ARGV[1]) - tonumber(last)) < tonumber(ARGV[2]) then
  return -1
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2])
if last then return tonumber(last) end
return 0
`;

export class RedisRuleStore implements RuleStore {
  constructor(private redis: Redis) {}

  async record(key: string, id: string, time: number, { keepMs, from, to }: { keepMs: number; from: number; to: number }) {
    // MULTI runs all four commands as one atomic step, so two workers can't interleave and miscount.
    const results = await this.redis
      .multi()
      .zadd(key, time, id)                          // add this event (score = its time)
      .zremrangebyscore(key, 0, time - keepMs)      // forget events far in the past
      .expire(key, Math.ceil(keepMs / 1000))        // and the whole key after it has been idle that long
      .zrangebyscore(key, from, to, 'WITHSCORES')
      .exec();
    return toEntries(results?.[3]?.[1] as string[] | undefined);
  }

  async peek(key: string, from: number, to: number) {
    const results = await this.redis.multi().zrangebyscore(key, from, to, 'WITHSCORES').exec();
    return toEntries(results?.[0]?.[1] as string[] | undefined);
  }

  async claimCooldown(key: string, eventTime: number, cooldownMs: number) {
    return Number(await this.redis.eval(CLAIM_COOLDOWN_SCRIPT, 1, key, eventTime, cooldownMs));
  }

  async restoreCooldown(key: string, previous: number, cooldownMs: number) {
    if (previous === 0) await this.redis.del(key);
    else await this.redis.set(key, String(previous), 'PX', cooldownMs);
  }
}

export class MemoryRuleStore implements RuleStore {
  private sets = new Map<string, Map<string, number>>();
  private cooldowns = new Map<string, number>();

  private range(key: string, from: number, to: number): WindowEntry[] {
    return [...(this.sets.get(key) ?? [])]
      .filter(([, time]) => time >= from && time <= to)
      .map(([id, time]) => ({ id, time }))
      .sort((a, b) => a.time - b.time);
  }

  async record(key: string, id: string, time: number, { keepMs, from, to }: { keepMs: number; from: number; to: number }) {
    const set = this.sets.get(key) ?? new Map<string, number>();
    set.set(id, time);
    for (const [member, t] of set) if (t <= time - keepMs) set.delete(member);
    this.sets.set(key, set);
    return this.range(key, from, to);
  }

  async peek(key: string, from: number, to: number) { return this.range(key, from, to); }

  async claimCooldown(key: string, eventTime: number, cooldownMs: number) {
    const last = this.cooldowns.get(key);
    if (last !== undefined && Math.abs(eventTime - last) < cooldownMs) return -1;
    this.cooldowns.set(key, eventTime);
    return last ?? 0;
  }

  async restoreCooldown(key: string, previous: number) {
    if (previous === 0) this.cooldowns.delete(key);
    else this.cooldowns.set(key, previous);
  }
}
