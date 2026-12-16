import type { DecisionRecord, DecisionStatus } from '../types';
import { CHANGE_INTENT, domainTokens, matchTerm, normalizeText } from './terms';

export type GuardrailVerdict = 'PASS' | 'WARN' | 'BLOCK';
export type GuardrailSeverity = 'high' | 'medium' | 'low';

export interface GuardrailViolation {
  adrId: string;
  adrTitle: string;
  adrUrl: string;
  severity: GuardrailSeverity;
  matchedTerm: string;
  reason: string;
  recommendedFix: string;
}

export interface ApplicableAdr {
  adrId: string;
  adrTitle: string;
  adrUrl: string;
  status: DecisionStatus;
  summary: string;
  constraints: string[];
  prohibitedTerms: string[];
  requiredTerms: string[];
}

export interface GuardrailResult {
  verdict: GuardrailVerdict;
  summary: string;
  violations: GuardrailViolation[];
  applicableAdrs: ApplicableAdr[];
  revisedPlanGuidance: string;
  jiraIssueKey: string | null;
}

export interface GuardrailInput {
  planText: string;
  proposedTechnologies?: string;
  jiraIssueKey?: string | null;
  decisions: DecisionRecord[];
}

const SEVERITY_RANK: Record<GuardrailSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function evaluateImplementationPlan(input: GuardrailInput): GuardrailResult {
  const planHaystack = normalizeText(input.planText);
  const technologyHaystack = normalizeText(splitTechnologies(input.proposedTechnologies ?? ''));
  const combined = normalizeText(`${input.planText}\n${splitTechnologies(input.proposedTechnologies ?? '')}`);
  const considered = input.decisions.filter((decision) => decision.status === 'active' || decision.status === 'superseded');
  const violations: GuardrailViolation[] = [];
  const applicable: ApplicableAdr[] = [];

  if (considered.length === 0) {
    return {
      verdict: 'PASS',
      summary: 'No active or superseded ADRs are indexed, so this PASS does not approve the plan.',
      violations: [],
      applicableAdrs: [],
      revisedPlanGuidance: 'Index ADRs with Load demo ADRs or Sync space, then call validate_implementation_plan again before writing code.',
      jiraIssueKey: input.jiraIssueKey ?? null,
    };
  }

  for (const decision of considered) {
    const relevant = isRelevant(decision, combined);
    const prohibited = openProhibitedTerms(decision, planHaystack, technologyHaystack);
    if (decision.status === 'active' && (relevant || prohibited.length > 0)) {
      applicable.push(toApplicable(decision));
    }
    if (prohibited.length > 0) {
      for (const surface of prohibited) {
        violations.push(decision.status === 'active'
          ? highViolation(decision, surface)
          : supersededViolation(decision, surface));
      }
      continue;
    }
    if (decision.status === 'superseded' && mentionsKey(combined, decision.key)) {
      violations.push(supersededCitation(decision));
      continue;
    }
    if (decision.status === 'active' && relevant && CHANGE_INTENT.test(combined) && missingRequired(decision, combined)) {
      violations.push(mediumViolation(decision));
    }
  }

  violations.sort((left, right) => SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity] || left.adrId.localeCompare(right.adrId));
  applicable.sort((left, right) => left.adrId.localeCompare(right.adrId));
  const verdict = verdictFor(violations);
  return {
    verdict,
    summary: summarize(verdict, violations, applicable),
    violations,
    applicableAdrs: applicable,
    revisedPlanGuidance: guidance(verdict, violations, applicable),
    jiraIssueKey: input.jiraIssueKey ?? null,
  };
}

function splitTechnologies(value: string): string {
  return value
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n');
}

function openProhibitedTerms(decision: DecisionRecord, planHaystack: string, technologyHaystack: string): string[] {
  const surfaces: string[] = [];
  for (const term of decision.prohibitedTerms) {
    const fromTechnology = technologyHaystack ? matchTerm(technologyHaystack, term) : null;
    if (fromTechnology && !fromTechnology.negated) {
      surfaces.push(fromTechnology.surface.toLowerCase());
      continue;
    }
    const fromPlan = matchTerm(planHaystack, term);
    if (fromPlan && !fromPlan.negated) surfaces.push(fromPlan.surface.toLowerCase());
  }
  return Array.from(new Set(surfaces));
}

function missingRequired(decision: DecisionRecord, haystack: string): boolean {
  if (decision.requiredTerms.length === 0) return false;
  return !decision.requiredTerms.some((term) => {
    const match = matchTerm(haystack, term);
    return match !== null && !match.negated;
  });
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

function mentionsKey(haystack: string, key: string): boolean {
  const pattern = new RegExp(`\\b${key.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  return pattern.test(haystack);
}

function highViolation(decision: DecisionRecord, surface: string): GuardrailViolation {
  const replacement = decision.requiredTerms.length > 0
    ? `Use ${joinList(decision.requiredTerms)} instead of ${surface}.`
    : `Remove ${surface} and follow the accepted approach in ${decision.key}.`;
  return {
    adrId: decision.key,
    adrTitle: decision.title,
    adrUrl: decision.pageUrl,
    severity: 'high',
    matchedTerm: surface,
    reason: `${decision.key} is active and prohibits ${surface}. That technology or approach is a rejected alternative.`,
    recommendedFix: `${decision.key} prohibits ${surface}. ${replacement} Rewrite the plan before writing code.`,
  };
}

function mediumViolation(decision: DecisionRecord): GuardrailViolation {
  const required = decision.requiredTerms.join(', ');
  return {
    adrId: decision.key,
    adrTitle: decision.title,
    adrUrl: decision.pageUrl,
    severity: 'medium',
    matchedTerm: required,
    reason: `The plan is about ${decision.key} (${decision.title}) but does not satisfy its required terms (${required}).`,
    recommendedFix: `Update the plan so it explicitly satisfies ${decision.key}: ${required}.`,
  };
}

function supersededViolation(decision: DecisionRecord, surface: string): GuardrailViolation {
  return {
    adrId: decision.key,
    adrTitle: decision.title,
    adrUrl: decision.pageUrl,
    severity: 'low',
    matchedTerm: surface,
    reason: `${decision.key} is superseded. The plan revives ${surface}, which that old ADR prohibited.`,
    recommendedFix: `${decision.key} is superseded, so it is not a current block, but do not introduce ${surface} until you confirm the active ADR that replaced it.`,
  };
}

function supersededCitation(decision: DecisionRecord): GuardrailViolation {
  return {
    adrId: decision.key,
    adrTitle: decision.title,
    adrUrl: decision.pageUrl,
    severity: 'low',
    matchedTerm: decision.key,
    reason: `The plan cites ${decision.key}, which is superseded and is not a current architecture rule.`,
    recommendedFix: `Stop treating ${decision.key} as current. Base the implementation on the active ADR that replaced it.`,
  };
}

function toApplicable(decision: DecisionRecord): ApplicableAdr {
  return {
    adrId: decision.key,
    adrTitle: decision.title,
    adrUrl: decision.pageUrl,
    status: decision.status,
    summary: decision.summary,
    constraints: [...decision.constraints],
    prohibitedTerms: [...decision.prohibitedTerms],
    requiredTerms: [...decision.requiredTerms],
  };
}

function verdictFor(violations: GuardrailViolation[]): GuardrailVerdict {
  if (violations.some((violation) => violation.severity === 'high')) return 'BLOCK';
  if (violations.length > 0) return 'WARN';
  return 'PASS';
}

function summarize(verdict: GuardrailVerdict, violations: GuardrailViolation[], applicable: ApplicableAdr[]): string {
  if (verdict === 'BLOCK') {
    const ids = uniqueIds(violations.filter((violation) => violation.severity === 'high'));
    return `BLOCK: the plan conflicts with ${ids.join(', ')} and must change before any code is written.`;
  }
  if (verdict === 'WARN') {
    return `WARN: revise the plan before coding. ${uniqueIds(violations).join(', ')} need attention.`;
  }
  if (applicable.length === 0) return 'PASS: no indexed ADR applies to this plan.';
  return `PASS: the plan complies with ${applicable.length} applicable decision${applicable.length === 1 ? '' : 's'}.`;
}

function guidance(verdict: GuardrailVerdict, violations: GuardrailViolation[], applicable: ApplicableAdr[]): string {
  if (verdict === 'BLOCK' || verdict === 'WARN') {
    const lead = verdict === 'BLOCK' ? 'Stop before writing code.' : 'Revise the plan before writing code.';
    return `${lead} ${violations.map((violation) => violation.recommendedFix).join(' ')}`;
  }
  if (applicable.length === 0) {
    return 'No indexed ADR applies to this plan. Call validate_implementation_plan again if you add a database, library, or service.';
  }
  const names = applicable.map((adr) => `${adr.adrId} (${adr.adrTitle})`).join('; ');
  return `The plan complies. While coding, respect these decisions: ${names}.`;
}

function uniqueIds(violations: GuardrailViolation[]): string[] {
  return Array.from(new Set(violations.map((violation) => violation.adrId)));
}

function joinList(values: string[]): string {
  if (values.length <= 1) return values[0] ?? '';
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(', ')}, and ${values[values.length - 1]}`;
}
