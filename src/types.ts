export type DecisionStatus = 'active' | 'superseded' | 'deprecated';

export type DriftStatus = 'aligned' | 'warning' | 'conflict';

export type DecisionSource = 'confluence' | 'demo';

export interface DecisionRecord {
  id: string;
  key: string;
  title: string;
  spaceKey: string;
  status: DecisionStatus;
  summary: string;
  constraints: string[];
  prohibitedTerms: string[];
  requiredTerms: string[];
  ownerAccountId: string;
  pageUrl: string;
  updatedAt: string;
  source: DecisionSource;
}

export interface DriftFinding {
  decisionKey: string;
  decisionTitle: string;
  decisionUrl: string;
  severity: DriftStatus;
  explanation: string;
  suggestedAction: string;
  matchedTerms: string[];
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
}

export interface DriftReport {
  issueKey: string;
  /** `unchecked` when no active decision is indexed, so nothing was compared. */
  overallStatus: DriftStatus | 'unchecked';
  findings: DriftFinding[];
  acknowledgedBy: string | null;
  checkedAt: string;
  activeDecisionCount: number;
  summary: string;
}

export interface Acknowledgement {
  issueKey: string;
  decisionKey: string;
  accountId: string;
  acknowledgedAt: string;
}

export interface IssueContent {
  issueKey: string;
  summary: string;
  description: string;
  comments: string[];
}
