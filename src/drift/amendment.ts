import type { DecisionRecord, DriftFinding } from '../types';

export interface AmendmentDraft {
  title: string;
  markdown: string;
  decisionKey: string;
  issueKey: string | null;
}

export function draftAdrAmendment(input: {
  decision: DecisionRecord;
  issueKey?: string;
  rationale?: string;
  finding?: DriftFinding | null;
}): AmendmentDraft {
  const title = `Amendment to ${input.decision.key}: ${input.decision.title}`;
  const why = input.finding?.explanation
    ?? input.rationale?.trim()
    ?? `Review whether ${input.decision.key} still matches the work in flight.`;
  const constraints = input.decision.constraints.length > 0
    ? input.decision.constraints.map((constraint) => `- ${constraint}`)
    : ['- None recorded.'];
  const markdown = [
    `# ${title}`,
    '',
    'Status: Proposed',
    `Amends: ${input.decision.key}`,
    input.issueKey ? `Related issue: ${input.issueKey}` : 'Related issue: not specified',
    '',
    '## Why this amendment',
    why,
    '',
    '## Proposed change',
    `- Revisit prohibited terms: ${listOrNone(input.decision.prohibitedTerms)}.`,
    `- Keep or update required terms: ${listOrNone(input.decision.requiredTerms)}.`,
    '- Either change the Jira issue so it satisfies the decision, or accept this amendment and mark the previous decision superseded.',
    '',
    '## Constraints that still hold',
    ...constraints,
    '',
    '## Decision',
    'Pending review by the decision owner. This draft is filled from the indexed ADR and the drift check. It was not written by a Forge LLM API.',
    '',
  ].join('\n');

  return {
    title,
    markdown,
    decisionKey: input.decision.key,
    issueKey: input.issueKey ?? null,
  };
}

function listOrNone(values: string[]): string {
  return values.length > 0 ? values.join(', ') : 'none listed';
}
