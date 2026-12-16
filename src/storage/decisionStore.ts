import type { Acknowledgement, DecisionRecord, DecisionStatus } from '../types';
import { sanitizeStoragePart } from '../util/ids';
import type { KeyValueStore } from './keyValue';

const DECISION_PREFIX = 'decision:';
const ACK_PREFIX = 'ack:';
const STATUSES = new Set<DecisionStatus>(['active', 'superseded', 'deprecated']);

export interface DecisionStore {
  upsert(record: DecisionRecord): Promise<void>;
  delete(id: string): Promise<void>;
  list(): Promise<DecisionRecord[]>;
  listActive(): Promise<DecisionRecord[]>;
  findByKey(key: string): Promise<DecisionRecord | null>;
  saveAcknowledgement(acknowledgement: Acknowledgement): Promise<void>;
  listAcknowledgements(issueKey: string): Promise<Acknowledgement[]>;
}

export function createDecisionStore(kv: KeyValueStore): DecisionStore {
  return {
    async upsert(record) {
      await kv.set(decisionKey(record.id), cloneRecord(record));
    },
    async delete(id) {
      await kv.delete(decisionKey(id));
    },
    async list() {
      const rows = await kv.queryByPrefix(DECISION_PREFIX);
      return rows
        .map((row) => asDecision(row.value))
        .filter((record): record is DecisionRecord => record !== null)
        .sort((left, right) => left.key.localeCompare(right.key));
    },
    async listActive() {
      const records = await this.list();
      return records.filter((record) => record.status === 'active');
    },
    async findByKey(key) {
      const wanted = key.trim().toLowerCase();
      const records = await this.list();
      return records.find((record) => record.key.toLowerCase() === wanted) ?? null;
    },
    async saveAcknowledgement(acknowledgement) {
      await kv.set(ackKey(acknowledgement.issueKey, acknowledgement.decisionKey), {
        issueKey: acknowledgement.issueKey,
        decisionKey: acknowledgement.decisionKey,
        accountId: acknowledgement.accountId,
        acknowledgedAt: acknowledgement.acknowledgedAt,
      });
    },
    async listAcknowledgements(issueKey) {
      const rows = await kv.queryByPrefix(`${ACK_PREFIX}${sanitizeStoragePart(issueKey)}:`);
      return rows
        .map((row) => asAcknowledgement(row.value))
        .filter((ack): ack is Acknowledgement => ack !== null);
    },
  };
}

function decisionKey(id: string): string {
  return `${DECISION_PREFIX}${sanitizeStoragePart(id)}`;
}

function ackKey(issueKey: string, decisionKeyValue: string): string {
  return `${ACK_PREFIX}${sanitizeStoragePart(issueKey)}:${sanitizeStoragePart(decisionKeyValue)}`;
}

function cloneRecord(record: DecisionRecord): DecisionRecord {
  return {
    id: record.id,
    key: record.key,
    title: record.title,
    spaceKey: record.spaceKey,
    status: record.status,
    summary: record.summary,
    constraints: [...record.constraints],
    prohibitedTerms: [...record.prohibitedTerms],
    requiredTerms: [...record.requiredTerms],
    ownerAccountId: record.ownerAccountId,
    pageUrl: record.pageUrl,
    updatedAt: record.updatedAt,
    source: record.source,
  };
}

function asDecision(value: unknown): DecisionRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<DecisionRecord>;
  if (typeof record.id !== 'string' || typeof record.key !== 'string' || typeof record.title !== 'string') return null;
  if (typeof record.status !== 'string' || !STATUSES.has(record.status)) return null;
  return {
    id: record.id,
    key: record.key,
    title: record.title,
    spaceKey: typeof record.spaceKey === 'string' ? record.spaceKey : 'UNKNOWN',
    status: record.status,
    summary: typeof record.summary === 'string' ? record.summary : '',
    constraints: stringList(record.constraints),
    prohibitedTerms: stringList(record.prohibitedTerms),
    requiredTerms: stringList(record.requiredTerms),
    ownerAccountId: typeof record.ownerAccountId === 'string' ? record.ownerAccountId : '',
    pageUrl: typeof record.pageUrl === 'string' ? record.pageUrl : '',
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    source: record.source === 'demo' ? 'demo' : 'confluence',
  };
}

function asAcknowledgement(value: unknown): Acknowledgement | null {
  if (!value || typeof value !== 'object') return null;
  const ack = value as Partial<Acknowledgement>;
  if (typeof ack.issueKey !== 'string' || typeof ack.decisionKey !== 'string') return null;
  if (typeof ack.accountId !== 'string' || typeof ack.acknowledgedAt !== 'string') return null;
  return {
    issueKey: ack.issueKey,
    decisionKey: ack.decisionKey,
    accountId: ack.accountId,
    acknowledgedAt: ack.acknowledgedAt,
  };
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}
