import { analyzeDrift } from '../drift/analyze';
import { draftAdrAmendment, type AmendmentDraft } from '../drift/amendment';
import { createJiraClient, type CreatedTask } from '../jira/jiraClient';
import type { DecisionStore } from '../storage/decisionStore';
import { decisionStore } from '../storage/forgeKvs';
import type { DecisionRecord, DecisionStatus, DriftReport } from '../types';
import { demoDecisions } from '../sync/demoAdrs';
import { confluenceClient } from '../sync/confluenceClient';
import { indexConfluencePage, syncSpace, type IndexResult, type SyncResult } from '../sync/indexer';
import { normalizeDecisionKey, normalizeIssueKey, normalizeSpaceKey } from '../util/ids';

export interface PanelState {
  issueKey: string;
  report: DriftReport;
  decisions: DecisionRecord[];
}

const store: DecisionStore = decisionStore;

export async function loadPanel(issueKey: string, preferUser: boolean): Promise<PanelState> {
  const key = requiredIssueKey(issueKey);
  const [decisions, acknowledgements, issue] = await Promise.all([
    store.list(),
    store.listAcknowledgements(key),
    createJiraClient(preferUser).getIssue(key),
  ]);
  return {
    issueKey: key,
    decisions,
    report: analyzeDrift({ issue, decisions, acknowledgements }),
  };
}

export async function acknowledgeOverride(input: {
  issueKey: string;
  accountId: string;
  decisionKeys?: string[];
  preferUser: boolean;
}): Promise<PanelState> {
  const key = requiredIssueKey(input.issueKey);
  const current = await loadPanel(key, input.preferUser);
  const requested = new Set((input.decisionKeys ?? []).map((value) => value.trim().toUpperCase()).filter(Boolean));
  const targets = current.report.findings.filter((finding) => {
    if (finding.severity !== 'conflict' || finding.acknowledgedBy) return false;
    return requested.size === 0 || requested.has(finding.decisionKey.toUpperCase());
  });
  if (targets.length === 0) {
    throw new Error('There is no open conflict to acknowledge.');
  }
  const acknowledgedAt = new Date().toISOString();
  await Promise.all(targets.map((finding) => store.saveAcknowledgement({
    issueKey: key,
    decisionKey: finding.decisionKey,
    accountId: input.accountId || 'unknown',
    acknowledgedAt,
  })));
  return loadPanel(key, input.preferUser);
}

export async function createAdrUpdateTask(input: {
  issueKey: string;
  decisionKey?: string;
  preferUser: boolean;
}): Promise<CreatedTask & { decisionKey: string }> {
  const state = await loadPanel(input.issueKey, input.preferUser);
  const finding = pickFinding(state.report, input.decisionKey);
  const decision = await store.findByKey(finding?.decisionKey ?? input.decisionKey ?? '');
  if (!decision) throw new Error('Choose a decision before creating an update task.');
  const explanation = finding?.explanation
    ?? `${state.issueKey} was checked against ${decision.key} (${decision.title}).`;
  const created = await createJiraClient(input.preferUser).createAdrTask({
    issueKey: state.issueKey,
    decision,
    explanation,
  });
  return { ...created, decisionKey: decision.key };
}

export async function seedDemoAdrs(): Promise<{ count: number; decisions: DecisionRecord[] }> {
  const decisions = demoDecisions(new Date().toISOString());
  await Promise.all(decisions.map((decision) => store.upsert(decision)));
  return { count: decisions.length, decisions };
}

export async function syncDecisionSpace(spaceKey: string): Promise<SyncResult> {
  const key = normalizeSpaceKey(spaceKey);
  if (!key) throw new Error('Enter a Confluence space key such as ENG.');
  return syncSpace(store, confluenceClient, key);
}

export async function indexPageFromEvent(pageId: string, spaceKey?: string): Promise<IndexResult> {
  return indexConfluencePage(store, confluenceClient, pageId, { spaceKey });
}

export async function listStoredDecisions(filter?: { status?: string; spaceKey?: string }): Promise<DecisionRecord[]> {
  const decisions = await store.list();
  const status = normalizeStatusFilter(filter?.status);
  const spaceKey = filter?.spaceKey ? normalizeSpaceKey(filter.spaceKey) : null;
  return decisions.filter((decision) => {
    if (status && status !== 'all' && decision.status !== status) return false;
    if (spaceKey && decision.spaceKey !== spaceKey) return false;
    return true;
  });
}

export async function checkStoredIssue(input: {
  issueKey: string;
  decisionKey?: string;
  preferUser: boolean;
}): Promise<DriftReport> {
  const state = await loadPanel(input.issueKey, input.preferUser);
  if (!input.decisionKey) return state.report;
  const key = normalizeDecisionKey(input.decisionKey);
  if (!key) throw new Error('Decision key must look like ADR-001.');
  const findings = state.report.findings.filter((finding) => finding.decisionKey.toUpperCase() === key);
  return {
    ...state.report,
    findings,
    summary: findings.length > 0
      ? `${state.report.issueKey} checked against ${key}: ${findings[0]?.severity}.`
      : `${state.report.issueKey} has no drift finding for ${key}.`,
  };
}

export async function draftStoredAmendment(input: {
  decisionKey: string;
  issueKey?: string;
  rationale?: string;
  preferUser: boolean;
}): Promise<AmendmentDraft> {
  const key = normalizeDecisionKey(input.decisionKey);
  if (!key) throw new Error('Decision key must look like ADR-001.');
  const decision = await store.findByKey(key);
  if (!decision) throw new Error(`No indexed decision matches ${key}.`);
  let finding = null;
  let issueKey: string | undefined;
  if (input.issueKey) {
    issueKey = requiredIssueKey(input.issueKey);
    const report = await checkStoredIssue({ issueKey, decisionKey: key, preferUser: input.preferUser });
    finding = report.findings[0] ?? null;
  }
  return draftAdrAmendment({ decision, issueKey, rationale: input.rationale, finding });
}

function requiredIssueKey(value: string): string {
  const key = normalizeIssueKey(value);
  if (!key) throw new Error('Issue key must look like PROJ-123.');
  return key;
}

function pickFinding(report: DriftReport, decisionKey?: string) {
  const wanted = decisionKey ? normalizeDecisionKey(decisionKey) : null;
  if (wanted) return report.findings.find((finding) => finding.decisionKey.toUpperCase() === wanted) ?? null;
  return report.findings.find((finding) => finding.severity === 'conflict' && !finding.acknowledgedBy)
    ?? report.findings.find((finding) => finding.severity === 'warning')
    ?? report.findings[0]
    ?? null;
}

function normalizeStatusFilter(value: string | undefined): DecisionStatus | 'all' | null {
  if (!value || !value.trim()) return null;
  const status = value.trim().toLowerCase();
  if (status === 'all' || status === 'active' || status === 'superseded' || status === 'deprecated') return status;
  throw new Error('Status must be active, superseded, deprecated, or all.');
}
