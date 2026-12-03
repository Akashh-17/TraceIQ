// One-off: files alerts raised before incidents existed under incidents.
//
//   npm run backfill:incidents                 every workspace
//   npm run backfill:incidents -- <tenantId>   one workspace
//
// New alerts are filed as they are raised, so after this has run once there is nothing left
// to do. It is safe to run again: it only touches alerts that have no incident yet.
import { incidentService } from '../src/services/incident.service';
import { prisma } from '../src/config/prisma';

async function main() {
  const tenantId = process.argv[2];
  const result = await incidentService.backfill(tenantId);
  console.log(`Filed ${result.alertsFiled} alert(s) across ${result.tenants} workspace(s).`);
}

main()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
