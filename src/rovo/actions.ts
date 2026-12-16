import { accountIdFrom, readString } from '../services/context';
import {
  checkStoredIssue,
  draftStoredAmendment,
  listStoredDecisions,
} from '../services/panelService';
import { errorMessage } from '../util/errors';

export async function getActiveDecisions(payload: unknown): Promise<unknown> {
  try {
    const decisions = await listStoredDecisions({
      status: 'active',
      spaceKey: readString(payload, 'spaceKey'),
    });
    return {
      summary: decisions.length === 0
        ? 'No active decisions are indexed. Load the demo ADRs from the Jira issue panel.'
        : `${decisions.length} active decision${decisions.length === 1 ? '' : 's'}.`,
      decisions: decisions.map(presentDecision),
    };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function checkIssueDrift(payload: unknown, context?: unknown): Promise<unknown> {
  try {
    const issueKey = readString(payload, 'issueKey');
    if (!issueKey) return { error: 'Provide an issue key such as PROJ-123.' };
    const report = await checkStoredIssue({
      issueKey,
      preferUser: accountIdFrom(context) !== 'unknown',
    });
    return {
      summary: report.summary,
      issueKey: report.issueKey,
      overallStatus: report.overallStatus,
      activeDecisionCount: report.activeDecisionCount,
      acknowledgedBy: report.acknowledgedBy,
      checkedAt: report.checkedAt,
      findings: report.findings,
    };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function draftAdrAmendment(payload: unknown, context?: unknown): Promise<unknown> {
  try {
    const decisionKey = readString(payload, 'decisionKey');
    if (!decisionKey) return { error: 'Provide a decision key such as ADR-001.' };
    const draft = await draftStoredAmendment({
      decisionKey,
      issueKey: readString(payload, 'issueKey'),
      rationale: readString(payload, 'rationale'),
      preferUser: accountIdFrom(context) !== 'unknown',
    });
    return {
      summary: `Drafted an amendment for ${draft.decisionKey}.`,
      title: draft.title,
      decisionKey: draft.decisionKey,
      issueKey: draft.issueKey,
      markdown: draft.markdown,
    };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

function presentDecision(decision: {
  key: string;
  title: string;
  status: string;
  spaceKey: string;
  summary: string;
  pageUrl: string;
  constraints: string[];
  prohibitedTerms: string[];
  requiredTerms: string[];
  updatedAt: string;
}) {
  return {
    key: decision.key,
    title: decision.title,
    status: decision.status,
    spaceKey: decision.spaceKey,
    summary: decision.summary,
    url: decision.pageUrl || null,
    constraints: decision.constraints,
    prohibitedTerms: decision.prohibitedTerms,
    requiredTerms: decision.requiredTerms,
    updatedAt: decision.updatedAt,
  };
}
