import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, RefreshCw } from 'lucide-react';
import { apiKeysApi } from '../../api/users.api';
import { CopyButton } from '../../components/shared/CopyButton';
import { Section, Notice } from '../../components/ui/Section';
import { button, buttonSmall } from '../../components/ui/styles';
import { useAuthStore } from '../../store/auth.store';
import { isAdmin as isAdminRole } from '@/lib/permissions';
import { cn } from '@/lib/utils';

// Where this TraceIQ's API lives (set per deployment), so the examples are copy-paste ready.
// In production with no VITE_API_URL the API is proxied on this same domain.
const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)
  ?? (import.meta.env.PROD ? window.location.origin : 'http://localhost:3000');

type Tab = 'curl' | 'node' | 'python';

const TABS: { id: Tab; label: string }[] = [
  { id: 'curl',   label: 'cURL'    },
  { id: 'node',   label: 'Node.js' },
  { id: 'python', label: 'Python'  },
];

function buildSnippets(apiKey: string, base: string) {
  return {
    curl: `curl -X POST ${base}/api/v1/events \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${apiKey}" \\
  -d '{
    "actor": "alice@example.com",
    "action": "DATA_EXPORTED",
    "source_service": "PAYMENTS",
    "resource_type": "transaction",
    "resource_id": "txn_12345",
    "metadata": { "recordsCount": 500 }
  }'`,

    node: `const res = await fetch('${base}/api/v1/events', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ${apiKey}',
  },
  body: JSON.stringify({
    actor: 'alice@example.com',
    action: 'DATA_EXPORTED',
    source_service: 'PAYMENTS',
    resource_type: 'transaction',
    resource_id: 'txn_12345',
    metadata: { recordsCount: 500 },
  }),
});
const { data } = await res.json();
// data → { queued: true, eventId: '…' }`,

    python: `import httpx

r = httpx.post(
    '${base}/api/v1/events',
    headers={
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${apiKey}',
    },
    json={
        'actor': 'alice@example.com',
        'action': 'DATA_EXPORTED',
        'source_service': 'PAYMENTS',
        'resource_type': 'transaction',
        'resource_id': 'txn_12345',
        'metadata': {'recordsCount': 500},
    },
)
print(r.json())  # {'data': {'queued': True, 'eventId': '…'}}`,
  };
}

// Only what the workspace API key can call. (Alerts, people and the AI are dashboard
// features: they need a person's sign-in, so they aren't listed here.)
const ENDPOINTS = [
  { method: 'POST', path: '/api/v1/events',          desc: 'Send one audit event (stored in the background, returns 202)' },
  { method: 'POST', path: '/api/v1/events/batch',    desc: 'Send up to 500 events at once — { "events": [ … ] }'       },
  { method: 'GET',  path: '/api/v1/events',          desc: 'Read events — ?actor= &action= &from= &to= &limit= &cursor=' },
  { method: 'GET',  path: '/api/v1/events/:id',      desc: 'Read one event'                                            },
  { method: 'GET',  path: '/api/v1/events/export',   desc: 'Download filtered events as CSV'                           },
];

const METHOD_COLOR: Record<string, string> = {
  POST: 'bg-sev-low/12 text-sev-low',
  GET:  'bg-status-resolved/12 text-status-resolved',
};

// A value on one line with a copy button: the base URL, the key.
function CopyLine({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-input py-1.5 pl-3.5 pr-1.5">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-primary" aria-label={label}>{value}</code>
      <CopyButton text={value} />
    </div>
  );
}

export function IntegrationGuidePage() {
  const qc      = useQueryClient();
  const isAdmin = isAdminRole(useAuthStore(state => state.user?.role));

  const [activeTab, setActiveTab] = useState<Tab>('curl');
  // A freshly made key is shown once, right after replacing; after that only its start is known.
  const [newKey, setNewKey]         = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const { data: keyData } = useQuery({
    queryKey: ['api-keys'],
    queryFn:  apiKeysApi.listApiKeys,
    enabled:  isAdmin,
  });

  const rollMutation = useMutation({
    mutationFn: apiKeysApi.rollApiKey,
    onSuccess: (result: { plainKey?: string }) => {
      setNewKey(result.plainKey ?? null);
      setConfirming(false);
      qc.invalidateQueries({ queryKey: ['api-keys'] });
    },
  });

  // Keys are stored hashed, so only the prefix is known; the rest is masked.
  const maskedKey  = keyData?.[0]?.keyPrefix ? `${keyData[0].keyPrefix}${'•'.repeat(24)}` : '—';
  const snippets   = buildSnippets(newKey ?? 'YOUR_API_KEY', BASE_URL);

  return (
    <div className="flex max-w-[860px] flex-col gap-5 animate-blur-fade-in">
      <Section
        title="Your API key"
        description={isAdmin
          ? 'Your services send it with every event, as Authorization: Bearer <key>. Anyone who has it can write to your audit log, so keep it in a secret store, not in code.'
          : 'Your workspace admin manages the API key. Ask them for it to fill in the examples below.'}
      >
        {isAdmin && (
          <div className="flex flex-col gap-3">
            {newKey ? (
              <>
                <CopyLine value={newKey} label="New API key" />
                <Notice type="success">New key created. Copy it now: it won’t be shown again. Every example below already uses it.</Notice>
              </>
            ) : (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-input px-3.5 py-2.5">
                <KeyRound className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-secondary">{maskedKey}</code>
              </div>
            )}

            {/* Replacing the key stops the old one at once, so ask first. */}
            {confirming ? (
              <div className="flex flex-col gap-3 rounded-xl border border-sev-high/30 bg-sev-high/5 p-4">
                <p className="text-[13.5px] leading-relaxed text-primary">
                  Replace the key? The current one stops working immediately, and any service still using it
                  will be refused until you give it the new key.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => rollMutation.mutate()} disabled={rollMutation.isPending} className={cn(button.danger, buttonSmall)}>
                    {rollMutation.isPending ? 'Replacing…' : 'Replace key'}
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} className={cn(button.ghost, buttonSmall)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className={cn(button.secondary, buttonSmall, 'self-start')}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Replace key
              </button>
            )}
            {rollMutation.isError && <Notice type="error">Couldn’t replace the key. Nothing changed; try again.</Notice>}
          </div>
        )}
      </Section>

      <Section
        title="Send your first event"
        description="Post one JSON object per action: who did it, what they did and to what. TraceIQ answers straight away and stores it in the background."
      >
        <div className="flex flex-col gap-4">
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-secondary">API address</p>
            <CopyLine value={BASE_URL} label="API address" />
          </div>

          <div className="overflow-hidden rounded-xl border border-border">
            <div className="flex items-center justify-between border-b border-border bg-base/40 pr-2" role="tablist" aria-label="Language">
              <div className="flex">
                {TABS.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === t.id}
                    onClick={() => setActiveTab(t.id)}
                    className={cn(
                      '-mb-px border-b-2 px-4 py-2.5 text-[13px] transition-colors',
                      activeTab === t.id ? 'border-accent font-medium text-primary' : 'border-transparent text-muted hover:text-primary',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <CopyButton text={snippets[activeTab]} />
            </div>
            <pre className="overflow-x-auto bg-input p-4 font-mono text-[12.5px] leading-relaxed text-primary">{snippets[activeTab]}</pre>
          </div>

          {!newKey && (
            <p className="text-[13px] text-muted">
              Replace <code className="font-mono text-secondary">YOUR_API_KEY</code> with your key
              {isAdmin ? '. Replacing the key above fills it in for you.' : ' (ask your workspace admin for it).'}
            </p>
          )}
        </div>
      </Section>

      <Section title="Good to know">
        <ul className="flex flex-col gap-3 text-[13.5px] leading-relaxed text-secondary">
          <li>
            <span className="font-medium text-primary">When it happened.</span> Add{' '}
            <code className="font-mono text-[12.5px] text-primary">"occurred_at": "2026-11-20T09:15:00Z"</code> to record the
            real time of the action (up to 90 days back). Without it, the event is timed when it arrives.
          </li>
          <li>
            <span className="font-medium text-primary">Lots of events.</span> Send up to 500 at once to{' '}
            <code className="font-mono text-[12.5px] text-primary">/api/v1/events/batch</code> as{' '}
            <code className="font-mono text-[12.5px] text-primary">{'{ "events": [ … ] }'}</code>.
          </li>
          <li>
            <span className="font-medium text-primary">Retrying safely.</span> Add{' '}
            <code className="font-mono text-[12.5px] text-primary">"idempotency_key": "your-own-unique-id"</code> to each event
            (for example the ID of the row in your own database). If a request times out and you send it again, events with
            the same key are recognised and not stored twice.
          </li>
          <li>
            <span className="font-medium text-primary">If it says 503.</span> TraceIQ is busy and stored nothing. Wait the
            number of seconds in the <code className="font-mono text-[12.5px] text-primary">Retry-After</code> header, then send the same request again.
          </li>
        </ul>
      </Section>

      <Section title="All endpoints">
        <ul className="-mx-1 flex flex-col">
          {ENDPOINTS.map(ep => (
            <li key={`${ep.method} ${ep.path}`} className="flex flex-col gap-1 border-b border-border-muted px-1 py-3 last:border-b-0 sm:flex-row sm:items-center sm:gap-4">
              <span className="flex shrink-0 items-center gap-2 sm:w-[300px]">
                <span className={cn('w-12 rounded-md py-0.5 text-center font-mono text-[11.5px] font-medium', METHOD_COLOR[ep.method])}>{ep.method}</span>
                <code className="font-mono text-[13px] text-primary">{ep.path}</code>
              </span>
              <span className="text-[13px] text-secondary">{ep.desc}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
