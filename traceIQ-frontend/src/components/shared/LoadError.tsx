import { CloudOff, Lock } from 'lucide-react';
import { isAxiosError } from 'axios';
import { EmptyState } from './EmptyState';

// What a page shows when its data failed to load — instead of pretending there's simply
// no data ("No events yet"), which would send someone looking for a problem that isn't
// there. A 403 gets its own message, because retrying won't help with that.
export function LoadError({ error, what, onRetry }: {
  error: unknown;
  what: string;          // e.g. "the audit log"
  onRetry: () => void;
}) {
  const status = isAxiosError(error) ? error.response?.status : undefined;

  if (status === 403) {
    return (
      <EmptyState
        icon={<Lock className="h-5 w-5" />}
        title="You don't have access to this"
        description={`Your role can't see ${what}. Ask a workspace admin if you need it.`}
        action={{ label: 'Go to overview', to: '/dashboard' }}
      />
    );
  }

  return (
    <EmptyState
      icon={<CloudOff className="h-5 w-5" />}
      title={`Couldn't load ${what}`}
      description="TraceIQ didn't answer properly. Check that the API is running, then try again."
      action={{ label: 'Try again', onClick: onRetry }}
    />
  );
}
