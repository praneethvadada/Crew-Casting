import { Queue, Worker, type Job } from 'bullmq';
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import type { Logger } from './logger.js';

/**
 * Domain events. Payload shapes are the contract between services.
 * Initially delivered through Redis-backed BullMQ queues (one inbox per
 * consuming service); the publish/subscribe API is transport-agnostic so it can
 * move to SQS/SNS, EventBridge or Kafka later without touching business logic.
 */
export interface EventPayloads {
  UserRegistered: { userId: string; email: string; firstName: string; lastName: string; consents: ConsentInput[]; ip?: string };
  EmailVerified: { userId: string; email: string };
  UserStatusChanged: { userId: string; status: string };
  ProfileCompleted: { userId: string };
  RoleCreated: { roleId: string; name: string };
  RolePublished: { roleId: string; name: string; slug: string };
  RoleRegistrationStarted: { registrationId: string; userId: string; roleId: string };
  PaymentCreated: { paymentId: string; registrationId: string | null; userId: string };
  PaymentSucceeded: {
    paymentId: string; registrationId: string | null; userId: string;
    amountCents: number; currency: string; purpose: string; receiptNumber: string;
  };
  PaymentFailed: { paymentId: string; registrationId: string | null; userId: string; reason?: string };
  PaymentRefunded: { paymentId: string; registrationId: string | null; userId: string; amountCents: number; full: boolean };
  RoleActivated: { registrationId: string; userId: string; roleId: string; roleName: string; expiresAt: string };
  RegistrationVerificationRequired: { registrationId: string; userId: string; roleName: string };
  RegistrationExpiring: { registrationId: string; userId: string; roleName: string; expiresAt: string };
  RegistrationExpired: { registrationId: string; userId: string; roleName: string };
  MediaUploaded: { assetId: string; userId: string; category: string };
  MediaProcessingCompleted: { assetId: string; userId: string; status: 'ready' | 'failed' | 'rejected'; error?: string };
  CastingRequirementCreated: { requirementId: string; title: string; roleId: string | null; roleName?: string };
  MessageSent: { threadId: string; messageId: string; recipientUserId: string; subject: string; fromName: string };
  NotificationRequested: { userId: string; type: string; title: string; body: string; link?: string; email?: boolean };
  EmailRequested: { to: string; template: string; data: Record<string, unknown> };
}

export interface ConsentInput {
  documentType: string;
  documentVersion: string;
  consentType?: string;
}

export type EventName = keyof EventPayloads;

export interface EventEnvelope<E extends EventName = EventName> {
  id: string;
  name: E;
  occurredAt: string;
  source: string;
  payload: EventPayloads[E];
}

/** Which service inboxes receive each event. */
export const SUBSCRIPTIONS: Record<EventName, string[]> = {
  UserRegistered: ['account'],
  EmailVerified: ['account'],
  UserStatusChanged: [],
  ProfileCompleted: [],
  RoleCreated: [],
  RolePublished: ['account'],
  RoleRegistrationStarted: [],
  PaymentCreated: [],
  PaymentSucceeded: ['hiring', 'account'],
  PaymentFailed: ['hiring', 'account'],
  PaymentRefunded: ['hiring', 'account'],
  RoleActivated: ['account'],
  RegistrationVerificationRequired: ['account'],
  RegistrationExpiring: ['account'],
  RegistrationExpired: ['account'],
  MediaUploaded: [],
  MediaProcessingCompleted: ['account'],
  CastingRequirementCreated: ['account'],
  MessageSent: ['account'],
  NotificationRequested: ['account'],
  EmailRequested: ['account'],
};

const inboxName = (service: string) => `events-${service}`;

export class EventBus {
  private queues = new Map<string, Queue>();
  private workers: Worker[] = [];

  constructor(
    private readonly redis: Redis,
    private readonly source: string,
    private readonly log: Logger,
  ) {}

  private queue(name: string): Queue {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: this.redis });
      this.queues.set(name, q);
    }
    return q;
  }

  async publish<E extends EventName>(name: E, payload: EventPayloads[E]): Promise<void> {
    const envelope: EventEnvelope<E> = {
      id: randomUUID(),
      name,
      occurredAt: new Date().toISOString(),
      source: this.source,
      payload,
    };
    const targets = SUBSCRIPTIONS[name] ?? [];
    await Promise.all(
      targets.map((svc) =>
        this.queue(inboxName(svc)).add(name, envelope, {
          jobId: `${envelope.id}-${svc}`,
          attempts: 8,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 1000,
          removeOnFail: 5000,
        }),
      ),
    );
    this.log.debug({ event: name, targets }, 'event published');
  }

  /**
   * Consume this service's inbox. Handlers must be idempotent: delivery is
   * at-least-once and retried with exponential backoff on failure.
   */
  subscribe(
    service: string,
    handlers: { [E in EventName]?: (payload: EventPayloads[E], envelope: EventEnvelope<E>) => Promise<void> },
    concurrency = 5,
  ): Worker {
    const worker = new Worker(
      inboxName(service),
      async (job: Job<EventEnvelope>) => {
        const handler = handlers[job.data.name] as ((p: unknown, e: EventEnvelope) => Promise<void>) | undefined;
        if (!handler) return;
        await handler(job.data.payload, job.data);
      },
      { connection: this.redis.duplicate(), concurrency },
    );
    worker.on('failed', (job, err) =>
      this.log.error({ err, event: job?.data?.name, attempts: job?.attemptsMade }, 'event handler failed'),
    );
    this.workers.push(worker);
    return worker;
  }

  async close(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.close()));
    await Promise.all([...this.queues.values()].map((q) => q.close()));
  }
}
