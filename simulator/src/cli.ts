// Imported first by every command: a problem (missing API key, wrong option, TraceIQ
// rejecting the key...) is shown as one clear line instead of a stack trace.
//
// It sets the exit code rather than calling process.exit(): exiting while a network
// connection is still closing can crash Node on Windows. Node exits by itself (with
// this code) as soon as nothing else is running.

function fail(err: unknown): void {
  console.error(`\nError: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}

process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);
