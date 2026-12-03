import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { RuleLookup } from './detection.types';

// The live lookup: reads roles and time zones from the database, remembering each answer
// for a minute. Without that, a rule that checks roles would query the database for every
// single event. The cost: a role change takes up to a minute to apply to rules.
const TTL_MS = 60_000;
const MAX_ENTRIES = 5000; // keeps memory bounded if there are very many actors

class CachedLookup implements RuleLookup {
  private roles = new Map<string, { value: Role | undefined; expires: number }>();
  private zones = new Map<string, { value: string; expires: number }>();

  async actorRole(tenantId: string, actor: string): Promise<Role | undefined> {
    const key = `${tenantId}:${actor}`;
    const hit = this.roles.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const user = await prisma.user.findFirst({ where: { email: actor, tenantId }, select: { role: true } });
    if (this.roles.size >= MAX_ENTRIES) this.roles.clear();
    this.roles.set(key, { value: user?.role, expires: Date.now() + TTL_MS });
    return user?.role;
  }

  async timeZone(tenantId: string): Promise<string> {
    const hit = this.zones.get(tenantId);
    if (hit && hit.expires > Date.now()) return hit.value;
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { timeZone: true } });
    const value = tenant?.timeZone ?? 'UTC';
    this.zones.set(tenantId, { value, expires: Date.now() + TTL_MS });
    return value;
  }
}

export const databaseLookup: RuleLookup = new CachedLookup();

// For a backtest: everything is loaded up front, so replaying thousands of events asks the database nothing.
export class MemoryLookup implements RuleLookup {
  constructor(private roles: Map<string, Role>, private zone: string) {}
  async actorRole(_tenantId: string, actor: string) { return this.roles.get(actor); }
  async timeZone() { return this.zone; }
}
