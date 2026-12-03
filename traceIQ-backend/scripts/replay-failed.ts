// npm run replay:failed
//
// Retries every event job that failed all of its attempts (3 tries with backoff).
// Failed jobs are kept in Redis on purpose (removeOnFail: false in src/config/queue.ts),
// so once the cause is fixed — the database was down, a bug was deployed — nothing
// has to be lost: run this and the worker processes them again.
//
// Safe to run more than once: each job keeps the event ID it was given when it was
// accepted, and the worker saves with an upsert, so an event can't be stored twice.
//
// Run it while the worker is running (`npm run worker`), so the retried jobs get processed.

import { auditEventsQueue } from '../src/config/queue';

async function main() {
  const failedCount = await auditEventsQueue.getFailedCount();
  if (failedCount === 0) {
    console.log('No failed jobs. Nothing to replay.');
    return;
  }

  console.log(`Replaying ${failedCount} failed job(s)…`);
  let replayed = 0;

  // A job moves out of the failed list when retried, so keep reading the first page
  // until the list is empty (or nothing more could be retried).
  for (;;) {
    const jobs = await auditEventsQueue.getFailed(0, 99);
    if (jobs.length === 0) break;

    let retriedThisPage = 0;
    for (const job of jobs) {
      try {
        await job.retry('failed');
        replayed++;
        retriedThisPage++;
      } catch (err) {
        console.error(`  Could not retry job ${job.id}: ${(err as Error).message}`);
      }
    }
    if (retriedThisPage === 0) break; // every remaining job refused: stop instead of looping
  }

  console.log(`Done: ${replayed} job(s) sent back to the queue. Watch them with: npm run monitor`);
}

main()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(() => auditEventsQueue.close());
