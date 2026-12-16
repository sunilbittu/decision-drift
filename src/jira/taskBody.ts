import type { DecisionRecord } from '../types';
import { projectKeyFromIssue } from '../util/ids';

export interface AdrTaskRequest {
  summary: string;
  fields: {
    project: { key: string };
    summary: string;
    issuetype: { name: string };
    labels: string[];
    description: {
      type: 'doc';
      version: 1;
      content: Array<{ type: 'paragraph'; content: Array<{ type: 'text'; text: string }> }>;
    };
  };
}

export function buildAdrTaskRequest(input: {
  issueKey: string;
  decision: DecisionRecord;
  explanation: string;
}): AdrTaskRequest {
  const summary = `ADR update: ${input.decision.key} drift on ${input.issueKey}`.slice(0, 255);
  const lines = [
    `${input.issueKey} drifts from ${input.decision.key} (${input.decision.title}).`,
    input.explanation,
    input.decision.pageUrl
      ? `Decision: ${input.decision.pageUrl}`
      : `${input.decision.key} is a demo decision seeded in the Decision Drift Detector.`,
    'Resolve this task by changing the issue, or by amending the decision and marking the old one superseded.',
  ];
  return {
    summary,
    fields: {
      project: { key: projectKeyFromIssue(input.issueKey) },
      summary,
      issuetype: { name: 'Task' },
      labels: ['decision-drift'],
      description: {
        type: 'doc',
        version: 1,
        content: lines.map((line) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: line }],
        })),
      },
    },
  };
}
