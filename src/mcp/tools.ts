import { evaluateImplementationPlan } from '../drift/guardrail';
import { accountIdFrom, readString } from '../services/context';
import { checkStoredIssue, listStoredDecisions } from '../services/panelService';
import { errorMessage } from '../util/errors';
import { normalizeIssueKey } from '../util/ids';

/**
 * Forge MCP tools are `action` modules listed by `rovo:mcp`.
 * These handlers share the decision store and drift engine with the Rovo agent.
 */
export async function listDecisions(payload: unknown): Promise<unknown> {
  try {
    const decisions = await listStoredDecisions({
      status: readString(payload, 'status') ?? 'all',
      spaceKey: readString(payload, 'spaceKey'),
    });
    return {
      summary: `${decisions.length} decision${decisions.length === 1 ? '' : 's'} indexed.`,
      decisions: decisions.map((decision) => ({
        key: decision.key,
        title: decision.title,
        status: decision.status,
        spaceKey: decision.spaceKey,
        summary: decision.summary,
        url: decision.pageUrl || null,
        constraints: decision.constraints,
        prohibitedTerms: decision.prohibitedTerms,
        requiredTerms: decision.requiredTerms,
        source: decision.source,
        updatedAt: decision.updatedAt,
      })),
    };
  } catch (error) {
    return { error: errorMessage(error) };
  }
}

export async function checkDecisionDrift(payload: unknown, context?: unknown): Promise<unknown> {
  try {
    const issueKey = readString(payload, 'issueKey');
    if (!issueKey) return { error: 'Provide an issue key such as PROJ-123.' };
    const report = await checkStoredIssue({
      issueKey,
      decisionKey: readString(payload, 'decisionKey'),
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

/**
 * IDE pre-code guardrail. Coding agents call this before writing code or
 * adding a dependency. The verdict is deterministic and uses the same ADR
 * term matching as the Jira drift check.
 */
export async function validateImplementationPlan(payload: unknown): Promise<unknown> {
  try {
    const planText = readString(payload, 'planText');
    if (!planText) {
      return { error: 'planText is required. Pass the implementation plan before writing code.' };
    }
    const rawIssue = readString(payload, 'jiraIssueKey');
    let jiraIssueKey: string | null = null;
    if (rawIssue) {
      jiraIssueKey = normalizeIssueKey(rawIssue);
      if (!jiraIssueKey) return { error: 'jiraIssueKey must look like PROJ-123.' };
    }
    const decisions = await listStoredDecisions();
    return evaluateImplementationPlan({
      planText,
      proposedTechnologies: readString(payload, 'proposedTechnologies'),
      jiraIssueKey,
      decisions,
    });
  } catch (error) {
    return { error: errorMessage(error) };
  }
}
