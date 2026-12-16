import type { DecisionRecord } from '../types';

const DEMO_OWNER = 'demo-architecture-guild';

export function demoDecisions(updatedAt: string): DecisionRecord[] {
  return [
    decision({
      id: 'demo-adr-001',
      key: 'ADR-001',
      title: 'PostgreSQL for the billing ledger',
      updatedAt,
      summary: 'The billing ledger stores money movement in PostgreSQL. Relational transactions are required for invoices, credits, and payouts.',
      constraints: [
        'Ledger writes must be transactional',
        'Use PostgreSQL 15 or newer',
        'Money values use numeric, never floating point',
      ],
      prohibitedTerms: ['mysql', 'mongodb', 'dynamodb', 'firestore', 'sqlite'],
      requiredTerms: ['postgresql', 'transaction'],
    }),
    decision({
      id: 'demo-adr-002',
      key: 'ADR-002',
      title: 'OAuth 2.0 for public APIs',
      updatedAt,
      summary: 'Public APIs authenticate with OAuth 2.0 authorization code and PKCE. Browser and mobile clients do not share long-lived secrets.',
      constraints: [
        'Public clients use authorization code with PKCE',
        'Access tokens are short lived and audience-restricted',
      ],
      prohibitedTerms: ['basic auth', 'basic authentication', 'api key only', 'long-lived token'],
      requiredTerms: ['oauth 2.0', 'authorization code'],
    }),
    decision({
      id: 'demo-adr-003',
      key: 'ADR-003',
      title: 'Event-driven async webhooks',
      updatedAt,
      summary: 'Outbound webhooks are published to a queue and delivered asynchronously. Receivers must tolerate retries and duplicate delivery.',
      constraints: [
        'Webhook delivery is asynchronous',
        'Handlers are idempotent',
        'Failed deliveries retry with backoff',
      ],
      prohibitedTerms: ['synchronous webhook', 'inline http fanout', 'blocking callback'],
      requiredTerms: ['queue', 'retry', 'idempotent'],
    }),
    decision({
      id: 'demo-adr-004',
      key: 'ADR-004',
      title: 'Strict TypeScript in services',
      updatedAt,
      summary: 'Backend services are TypeScript with strict mode enabled. Untyped JavaScript services and suppressed compiler errors are not accepted.',
      constraints: [
        'Service code compiles with strict TypeScript',
        'Public function boundaries are typed',
      ],
      prohibitedTerms: ['@ts-ignore', 'ts-nocheck', 'javascript service'],
      requiredTerms: ['strict', 'typescript'],
    }),
    decision({
      id: 'demo-adr-005',
      key: 'ADR-005',
      title: 'Zero PII in logs',
      updatedAt,
      summary: 'Production logs stay free of personal data. Emails, payment numbers, and government identifiers are redacted in structured logs.',
      constraints: [
        'Logs do not contain emails, payment data, or government identifiers',
        'Use redacted structured logs',
      ],
      prohibitedTerms: ['email address', 'credit card', 'social security number', 'phone number'],
      requiredTerms: ['redact', 'structured log'],
    }),
  ];
}

function decision(input: Omit<DecisionRecord, 'spaceKey' | 'status' | 'ownerAccountId' | 'pageUrl' | 'source'>): DecisionRecord {
  return {
    ...input,
    spaceKey: 'DEMO',
    status: 'active',
    ownerAccountId: DEMO_OWNER,
    pageUrl: '',
    source: 'demo',
  };
}
