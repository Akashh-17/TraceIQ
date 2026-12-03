import { webhookRepository } from '../models/webhook.repository';
import { logger } from '../config/logger';
import { env } from '../config/env';
import { assertPublicHttpUrl } from '../utils/url-safety';
import { AppError } from '../middlewares/errorHandler';

interface DetectionPayload {
  id: string;
  ruleName: string;
  ruleDescription: string;
  severity: string;
  actor: string;
  triggeredAt: Date;
}

// Rejects URLs that point at private/local networks (SSRF protection), unless a
// developer has explicitly allowed them to test against a local receiver.
async function checkUrl(url: string): Promise<void> {
  if (env.allowPrivateWebhookUrls) return;
  await assertPublicHttpUrl(url);
}

// POSTs a JSON payload to a webhook URL.
// The URL is checked again here, not only when it was saved: a DNS name can be
// changed later to point at a private address.
// Redirects are refused, otherwise a public URL could redirect us to a private one.
async function deliver(url: string, eventName: string, payload: object): Promise<Response> {
  await checkUrl(url);

  const response = await fetch(url, {
    method:  'POST',
    headers: {
      'Content-Type':    'application/json',
      'X-TraceIQ-Event': eventName,
    },
    body:     JSON.stringify(payload),
    redirect: 'manual',
    signal:   AbortSignal.timeout(5000), // 5s timeout — don't block the worker
  });

  if (response.status >= 300 && response.status < 400) {
    throw new Error(`Endpoint tried to redirect (${response.status}); redirects are not followed`);
  }
  return response;
}

export class WebhookService {
  // Called automatically by the detection engine after every new detection.
  // Fire-and-forget: we log failures but never let them crash the detection flow.
  // EVERYTHING is inside the try — including the database lookup — because nobody
  // awaits this promise: an error escaping it would be an unhandled rejection, which
  // stops a Node process.
  async fire(tenantId: string, detection: DetectionPayload): Promise<void> {
    let url: string | undefined;
    try {
      const config = await webhookRepository.findByTenantId(tenantId);
      if (!config || !config.isActive) return;
      url = config.url;

      const payload = {
        event: 'detection.created',
        detection: {
          id:              detection.id,
          ruleName:        detection.ruleName,
          ruleDescription: detection.ruleDescription,
          severity:        detection.severity,
          actor:           detection.actor,
          triggeredAt:     detection.triggeredAt,
        },
        timestamp: new Date().toISOString(),
      };

      const response = await deliver(config.url, 'detection.created', payload);

      if (!response.ok) {
        logger.warn({ tenantId, url: config.url, status: response.status }, 'Webhook returned non-2xx');
      } else {
        logger.info({ tenantId, ruleName: detection.ruleName }, 'Webhook delivered');
      }
    } catch (err) {
      logger.error({ tenantId, url, err }, 'Webhook delivery failed');
    }
  }

  getConfig(tenantId: string) {
    return webhookRepository.findByTenantId(tenantId);
  }

  async upsert(tenantId: string, url: string) {
    try {
      await checkUrl(url);
    } catch (err) {
      throw new AppError((err as Error).message, 400);
    }
    return webhookRepository.upsert(tenantId, url);
  }

  delete(tenantId: string) {
    return webhookRepository.delete(tenantId);
  }

  // Sends a fake detection so the user can verify their endpoint is reachable.
  async sendTest(tenantId: string) {
    const config = await webhookRepository.findByTenantId(tenantId);
    if (!config) throw new Error('No webhook URL configured');

    const payload = {
      event: 'detection.test',
      detection: {
        id:              'test-00000000-0000-0000-0000-000000000000',
        ruleName:        'WEBHOOK_TEST',
        ruleDescription: 'This is a test payload sent from TraceIQ.',
        severity:        'LOW',
        actor:           'system@traceiq.io',
        triggeredAt:     new Date(),
      },
      timestamp: new Date().toISOString(),
    };

    const response = await deliver(config.url, 'detection.test', payload);

    if (!response.ok) {
      throw new Error(`Endpoint returned ${response.status} ${response.statusText}`);
    }

    return { delivered: true, status: response.status };
  }
}

export const webhookService = new WebhookService();
