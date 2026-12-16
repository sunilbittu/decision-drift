import type {
  Acknowledgement,
  DecisionRecord,
  DriftFinding,
  DriftReport,
  DriftStatus,
  IssueContent,
} from '../types';
import { CHANGE_INTENT, domainTokens, matchTerm, normalizeText, type TermMatch } from './terms';

const SEVERITY_RANK: Record<DriftStatus, number> = {
  conflict: 0,
  warning: 1,
  aligned: 2,
};

export interface AnalyzeInput {
  issue: IssueContent;
  decisions: DecisionRecord[];
  acknowledgements?: Acknowledgement[];
  now?: string;
}

export function analyzeDrift(input: AnalyzeInput): DriftReport {
  const now = input.now ?? new Date().toISOString();
  const active = input.decisions.filter((decision) => decision.status === 'active');
  const haystack = normalizeText(issuePlainText(input.issue));
  const findings = active
    .map((decision) => evaluateDecision(decision, haystack))
    .filter((finding): finding is DriftFinding => finding !== null)
    .sort((left, right) => {
      const bySeverity = SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity];
      return bySeverity || left.decisionKey.localeCompare(right.decisionKey);
    });

  const report: DriftReport = {
    issueKey: input.issue.issueKey,
    overallStatus: active.length === 0 ? 'unchecked' : statusOf(findings),
    findings,
    acknowledgedBy: null,
    checkedAt: now,
    activeDecisionCount: active.length,
    summary: '',
  };
  report.summary = summarize(report);
  return applyAcknowledgements(report, input.acknowledgements ?? []);
}

export function applyAcknowledgements(report: DriftReport, acknowledgements: Acknowledgement[]): DriftReport {
  const latestByDecision = new Map<string, Acknowledgement>();
  for (const acknowledgement of acknowledgements) {
    if (acknowledgement.issueKey !== report.issueKey) continue;
    const current = latestByDecision.get(acknowledgement.decisionKey);
    if (!current || acknowledgement.acknowledgedAt > current.acknowledgedAt) {
      latestByDecision.set(acknowledgement.decisionKey, acknowledgement);
    }
  }

  const findings = report.findings.map((finding) => {
    const acknowledgement = latestByDecision.get(finding.decisionKey);
    if (!acknowledgement || finding.severity !== 'conflict') return finding;
    return {
      ...finding,
      acknowledgedBy: acknowledgement.accountId,
      acknowledgedAt: acknowledgement.acknowledgedAt,
      suggestedAction: 'Override recorded. Create an ADR update task if this exception should change the decision.',
    };
  });

  const acknowledged = findings
    .filter((finding) => finding.acknowledgedBy && finding.acknowledgedAt)
    .sort((left, right) => (right.acknowledgedAt ?? '').localeCompare(left.acknowledgedAt ?? ''));

  const next: DriftReport = {
    ...report,
    findings,
    acknowledgedBy: acknowledged[0]?.acknowledgedBy ?? null,
    overallStatus: report.activeDecisionCount === 0 ? 'unchecked' : statusOf(findings),
  };
  next.summary = summarize(next);
  return next;
}

export function issuePlainText(issue: IssueContent): string {
  return [issue.summary, issue.description, ...issue.comments].filter((part) => part.trim().length > 0).join('\n');
}

function evaluateDecision(decision: DecisionRecord, haystack: string): DriftFinding | null {
  const prohibited = decision.prohibitedTerms
    .map((term) => matchTerm(haystack, term))
    .filter((match): match is TermMatch => match !== null);
  const openProhibited = prohibited.filter((match) => !match.negated);
  const required = decision.requiredTerms
    .map((term) => matchTerm(haystack, term))
    .filter((match): match is TermMatch => match !== null);
  const openRequired = required.filter((match) => !match.negated);
  const relevant = isRelevant(decision, haystack);

  if (openProhibited.length > 0) {
    const surfaces = uniqueSurfaces(openProhibited);
    return makeFinding(
      decision,
      'conflict',
      `Conflicts with ${decision.key} (${decision.title}): the issue mentions ${quoteList(surfaces)}, which this decision prohibits.`,
      `Create an ADR update task for ${decision.key}, or acknowledge an override if this exception is intentional.`,
      surfaces,
    );
  }

  if (relevant && openRequired.length > 0) {
    const surfaces = uniqueSurfaces(openRequired);
    return makeFinding(
      decision,
      'aligned',
      `Aligned with ${decision.key} (${decision.title}): matched ${quoteList(surfaces)}.`,
      `No change needed. ${decision.key} is satisfied.`,
      surfaces,
    );
  }

  if (relevant && CHANGE_INTENT.test(haystack) && decision.requiredTerms.length > 0 && openRequired.length === 0) {
    return makeFinding(
      decision,
      'warning',
      `May drift from ${decision.key} (${decision.title}): the issue discusses this decision but does not satisfy its required terms (${decision.requiredTerms.join(', ')}).`,
      `Confirm this work meets ${decision.key} before implementation. Required: ${decision.requiredTerms.join(', ')}.`,
      [],
    );
  }

  return null;
}

function isRelevant(decision: DecisionRecord, haystack: string): boolean {
  const domain = domainTokens(`${decision.title}\n${decision.summary}\n${decision.constraints.join('\n')}`);
  let overlap = 0;
  for (const token of domainTokens(haystack)) {
    if (!domain.has(token)) continue;
    overlap += 1;
    if (overlap >= 2) return true;
  }
  return false;
}

function makeFinding(
  decision: DecisionRecord,
  severity: DriftStatus,
  explanation: string,
  suggestedAction: string,
  matchedTerms: string[],
): DriftFinding {
  return {
    decisionKey: decision.key,
    decisionTitle: decision.title,
    decisionUrl: decision.pageUrl,
    severity,
    explanation,
    suggestedAction,
    matchedTerms,
    acknowledgedBy: null,
    acknowledgedAt: null,
  };
}

function statusOf(findings: DriftFinding[]): DriftStatus {
  const open = findings.filter((finding) => !finding.acknowledgedBy);
  if (open.some((finding) => finding.severity === 'conflict')) return 'conflict';
  if (open.some((finding) => finding.severity === 'warning')) return 'warning';
  return 'aligned';
}

function summarize(report: DriftReport): string {
  if (report.activeDecisionCount === 0) {
    return `No active decisions are indexed. ${report.issueKey} was not compared.`;
  }
  const open = report.findings.filter((finding) => !finding.acknowledgedBy);
  const conflicts = open.filter((finding) => finding.severity === 'conflict').map((finding) => finding.decisionKey);
  const warnings = open.filter((finding) => finding.severity === 'warning').map((finding) => finding.decisionKey);
  if (conflicts.length > 0) return `${report.issueKey} conflicts with ${conflicts.join(', ')}.`;
  if (warnings.length > 0) return `${report.issueKey} may drift from ${warnings.join(', ')}.`;
  if (report.findings.some((finding) => finding.acknowledgedBy)) {
    return `${report.issueKey} has an acknowledged override and no open drift.`;
  }
  return `${report.issueKey} is aligned with ${report.activeDecisionCount} active decisions.`;
}

function uniqueSurfaces(matches: TermMatch[]): string[] {
  return Array.from(new Set(matches.map((match) => match.surface.toLowerCase())));
}

function quoteList(values: string[]): string {
  return values.map((value) => `"${value}"`).join(', ');
}
