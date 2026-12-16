import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  EmptyState,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
  useProductContext,
  User,
} from '@forge/react';
import type { DecisionRecord, DecisionStatus, DriftFinding, DriftReport } from '../types';
import { callResolver } from './api';

interface PanelData {
  issueKey: string;
  report: DriftReport;
  decisions: DecisionRecord[];
}

interface CreatedTask {
  key: string;
  url: string | null;
  linkError: string | null;
  decisionKey: string;
}

interface SyncResult {
  indexed: number;
  removed: number;
  truncated: boolean;
  errors: string[];
}

type PanelResult = { ok: true } & PanelData | { ok: false; error: string };
type TaskResult = { ok: true; created: CreatedTask } | { ok: false; error: string };
type SeedResult = { ok: true; count: number } | { ok: false; error: string };
type SyncResponse = { ok: true; sync: SyncResult } | { ok: false; error: string };

type Busy = 'check' | 'ack' | 'task' | 'seed' | 'sync' | null;

const STATUS_LABEL: Record<DriftReport['overallStatus'], string> = {
  unchecked: 'Not checked',
  aligned: 'Aligned',
  warning: 'Warning',
  conflict: 'Conflict',
};

export function App() {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key as string | undefined;
  const [panel, setPanel] = useState<PanelData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [task, setTask] = useState<CreatedTask | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [spaceKey, setSpaceKey] = useState('');

  const refresh = useCallback(async (mode: Busy) => {
    setBusy(mode);
    setActionError(null);
    try {
      const result = await callResolver<PanelResult>('getPanel', {});
      if (!result.ok) {
        setLoadError(result.error);
        return;
      }
      setPanel({ issueKey: result.issueKey, report: result.report, decisions: result.decisions });
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not check this issue.');
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    if (!issueKey) return;
    void refresh('check');
  }, [issueKey, refresh]);

  if (!context) {
    return <Spinner size="medium" label="Loading issue context" />;
  }
  if (!issueKey) {
    return <SectionMessage appearance="error" title="Issue unavailable">Open Decision Drift from a Jira issue.</SectionMessage>;
  }
  if (!panel && busy) {
    return (
      <Stack space="space.100" alignInline="center">
        <Spinner size="large" label="Checking decisions" />
        <Text>Checking this issue against indexed decisions.</Text>
      </Stack>
    );
  }
  if (!panel) {
    return <SectionMessage appearance="error" title="Check failed">{loadError ?? 'Could not load the drift check.'}</SectionMessage>;
  }

  const openConflicts = panel.report.findings.filter((finding) => finding.severity === 'conflict' && !finding.acknowledgedBy);
  const primaryFinding = openConflicts[0]
    ?? panel.report.findings.find((finding) => finding.severity === 'warning')
    ?? panel.report.findings[0];

  async function acknowledge() {
    setBusy('ack');
    setActionError(null);
    try {
      const result = await callResolver<PanelResult>('acknowledgeOverride', {
        decisionKeys: openConflicts.map((finding) => finding.decisionKey),
      });
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      setPanel({ issueKey: result.issueKey, report: result.report, decisions: result.decisions });
      setNotice('Override stored with your account and the current time.');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not store the override.');
    } finally {
      setBusy(null);
    }
  }

  async function createTask() {
    setBusy('task');
    setActionError(null);
    setTask(null);
    try {
      const result = await callResolver<TaskResult>('createAdrTask', {
        decisionKey: primaryFinding?.decisionKey,
      });
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      setTask(result.created);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not create the task.');
    } finally {
      setBusy(null);
    }
  }

  async function seed() {
    setBusy('seed');
    setActionError(null);
    try {
      const seeded = await callResolver<SeedResult>('seedDemo', {});
      if (!seeded.ok) {
        setActionError(seeded.error);
        return;
      }
      setNotice(`Loaded ${seeded.count} demo ADRs.`);
      setLibraryOpen(true);
      await refresh('seed');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not load demo ADRs.');
      setBusy(null);
    }
  }

  async function sync() {
    setBusy('sync');
    setActionError(null);
    try {
      const result = await callResolver<SyncResponse>('syncSpace', { spaceKey });
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      const extra = result.sync.truncated ? ' Sync again to index more pages.' : '';
      const failures = result.sync.errors.length > 0 ? ` ${result.sync.errors.length} page reads failed.` : '';
      setNotice(`Indexed ${result.sync.indexed} ${result.sync.indexed === 1 ? 'page' : 'pages'} in ${spaceKey.trim().toUpperCase()}. Removed ${result.sync.removed} stale ${result.sync.removed === 1 ? 'record' : 'records'}.${extra}${failures}`);
      await refresh('sync');
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not sync that space.');
      setBusy(null);
    }
  }

  return (
    <Stack space="space.200">
      <Inline alignBlock="center" spread="space-between">
        <Stack space="space.050">
          <Heading as="h3" size="xsmall">{panel.issueKey}</Heading>
          <Text size="small" color="color.text.subtle">
            {formatWhen(panel.report.checkedAt)} · {panel.report.activeDecisionCount} active ADRs
          </Text>
        </Stack>
        <Lozenge appearance={driftAppearance(panel.report.overallStatus)} isBold>
          {STATUS_LABEL[panel.report.overallStatus]}
        </Lozenge>
      </Inline>

      {loadError ? <SectionMessage appearance="error" title="Check failed">{loadError}</SectionMessage> : null}
      {actionError ? <SectionMessage appearance="error">{actionError}</SectionMessage> : null}
      {notice ? <SectionMessage appearance="information">{notice}</SectionMessage> : null}
      <StatusBanner report={panel.report} />

      {panel.report.activeDecisionCount === 0 && panel.decisions.length === 0 ? (
        <EmptyState
          header="No decisions indexed"
          description="Load five demo ADRs, or sync a Confluence space whose pages are labeled adr or decision."
          width="narrow"
          primaryAction={<Button appearance="primary" iconBefore="upload" isDisabled={busy !== null} onClick={() => void seed()}>Load demo ADRs</Button>}
        />
      ) : null}

      {panel.report.activeDecisionCount === 0 && panel.decisions.length > 0 ? (
        <SectionMessage appearance="information" title="No active decisions">
          Superseded and deprecated ADRs stay in the library and do not raise conflicts.
        </SectionMessage>
      ) : null}

      <Stack space="space.100">
        {panel.report.findings.map((finding) => (
          <FindingCard key={finding.decisionKey} finding={finding} />
        ))}
      </Stack>

      {panel.report.findings.length === 0 && panel.report.activeDecisionCount > 0 ? (
        <SectionMessage appearance="success" title="No drift detected">
          This issue does not conflict with the active decisions.
        </SectionMessage>
      ) : null}

      <Inline space="space.100" shouldWrap alignBlock="center">
        <Button appearance="primary" iconBefore="refresh" isDisabled={busy !== null} onClick={() => void refresh('check')}>
          Re-run drift check
        </Button>
        {openConflicts.length > 0 ? (
          <Button appearance="warning" iconBefore="check" isDisabled={busy !== null} onClick={() => void acknowledge()}>
            Acknowledge override
          </Button>
        ) : null}
        {primaryFinding ? (
          <Button iconBefore="task" isDisabled={busy !== null} onClick={() => void createTask()}>
            Create ADR update task
          </Button>
        ) : null}
      </Inline>

      {busy ? <Text size="small" color="color.text.subtle">Working…</Text> : null}

      {task ? (
        <SectionMessage appearance={task.linkError ? 'warning' : 'success'} title={`Created ${task.key}`}>
          <Text>
            Update task for {task.decisionKey}.{' '}
            {task.url ? <Link href={task.url} openNewTab>Open {task.key}</Link> : task.key}
          </Text>
          {task.linkError ? <Text>{task.linkError}</Text> : <Text>Linked to {panel.issueKey}.</Text>}
        </SectionMessage>
      ) : null}

      <Button
        appearance="subtle"
        iconBefore={libraryOpen ? 'chevron-up' : 'chevron-down'}
        onClick={() => setLibraryOpen((open) => !open)}
      >
        ADR library ({panel.decisions.length})
      </Button>

      {libraryOpen ? (
        <Library
          decisions={panel.decisions}
          spaceKey={spaceKey}
          busy={busy}
          onSpaceKey={setSpaceKey}
          onSeed={() => void seed()}
          onSync={() => void sync()}
        />
      ) : null}
    </Stack>
  );
}

function StatusBanner({ report }: { report: DriftReport }) {
  if (report.overallStatus === 'conflict') {
    return (
      <SectionMessage appearance="error" title="Decision conflict">
        {report.summary} Acknowledge an intentional exception, or create a task to amend the ADR.
      </SectionMessage>
    );
  }
  if (report.overallStatus === 'warning') {
    return <SectionMessage appearance="warning" title="Possible drift">{report.summary}</SectionMessage>;
  }
  if (report.acknowledgedBy) {
    return (
      <SectionMessage appearance="information" title="Override recorded">
        {report.summary}
      </SectionMessage>
    );
  }
  return null;
}

function FindingCard({ finding }: { finding: DriftFinding }) {
  const acknowledged = Boolean(finding.acknowledgedBy);
  const background = acknowledged
    ? 'color.background.neutral.subtle'
    : finding.severity === 'conflict'
      ? 'color.background.danger.subtler'
      : finding.severity === 'warning'
        ? 'color.background.warning.subtler'
        : 'color.background.success.subtler';
  return (
    <Box backgroundColor={background} padding="space.150" xcss={{ borderRadius: 'radius.medium' }}>
      <Stack space="space.075">
        <Inline alignBlock="center" spread="space-between">
          <Inline space="space.100" alignBlock="center">
            <Text weight="bold">{finding.decisionKey}</Text>
            <Lozenge appearance={acknowledged ? 'default' : driftAppearance(finding.severity)} isBold>
              {acknowledged ? 'Acknowledged' : STATUS_LABEL[finding.severity]}
            </Lozenge>
          </Inline>
          {finding.decisionUrl.startsWith('http') ? (
            <Link href={finding.decisionUrl} openNewTab>Open ADR</Link>
          ) : (
            <Text size="small" color="color.text.subtle">Demo ADR</Text>
          )}
        </Inline>
        <Text weight="medium">{finding.decisionTitle}</Text>
        <Text>{finding.explanation}</Text>
        {finding.matchedTerms.length > 0 ? (
          <Text size="small" color="color.text.subtle">Matched: {finding.matchedTerms.join(', ')}</Text>
        ) : null}
        <Text size="small" color="color.text.subtle">{finding.suggestedAction}</Text>
        {finding.acknowledgedBy ? (
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text size="small" color="color.text.subtle">Override by</Text>
            <User accountId={finding.acknowledgedBy} />
            <Text size="small" color="color.text.subtle">at {formatWhen(finding.acknowledgedAt ?? '')}</Text>
          </Inline>
        ) : null}
      </Stack>
    </Box>
  );
}

function Library({
  decisions,
  spaceKey,
  busy,
  onSpaceKey,
  onSeed,
  onSync,
}: {
  decisions: DecisionRecord[];
  spaceKey: string;
  busy: Busy;
  onSpaceKey: (value: string) => void;
  onSeed: () => void;
  onSync: () => void;
}) {
  const ordered = [...decisions].sort((left, right) => {
    const rank: Record<DecisionStatus, number> = { active: 0, superseded: 1, deprecated: 2 };
    return rank[left.status] - rank[right.status] || left.key.localeCompare(right.key);
  });
  return (
    <Stack space="space.150">
      <HelperMessage>Pages labeled adr or decision are indexed when they are created, edited, or synced.</HelperMessage>
      <Label labelFor="decision-space-key">Space key</Label>
      <Textfield
        id="decision-space-key"
        appearance="standard"
        placeholder="ENG"
        /* Uncontrolled: writing value back through the UI Kit bridge drops fast keystrokes. */
        defaultValue={spaceKey}
        onChange={(event) => onSpaceKey(String(event.target.value ?? ''))}
      />
      <Inline space="space.100" shouldWrap>
        <Button iconBefore="retry" isDisabled={busy !== null || spaceKey.trim().length === 0} onClick={onSync}>
          Sync space
        </Button>
        <Button iconBefore="upload" isDisabled={busy !== null} onClick={onSeed}>
          Load demo ADRs
        </Button>
      </Inline>
      {ordered.length === 0 ? <Text color="color.text.subtle">The library is empty.</Text> : null}
      {ordered.map((decision) => (
        <Box key={decision.id} backgroundColor="color.background.neutral.subtle" padding="space.100" xcss={{ borderRadius: 'radius.small' }}>
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Text weight="bold">{decision.key}</Text>
              <Lozenge appearance={decision.status === 'active' ? 'success' : 'default'}>{statusLabel(decision.status)}</Lozenge>
              <Text size="small" color="color.text.subtle">{decision.spaceKey}</Text>
            </Inline>
            <Text>{decision.title}</Text>
            {decision.pageUrl.startsWith('http') ? (
              <Link href={decision.pageUrl} openNewTab>Open in Confluence</Link>
            ) : (
              <Text size="small" color="color.text.subtle">Demo seed, stored in this app</Text>
            )}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function driftAppearance(status: DriftReport['overallStatus']): 'default' | 'success' | 'warning' | 'danger' {
  if (status === 'unchecked') return 'default';
  if (status === 'aligned') return 'success';
  if (status === 'warning') return 'warning';
  return 'danger';
}

function statusLabel(status: DecisionStatus): string {
  if (status === 'active') return 'Active';
  if (status === 'superseded') return 'Superseded';
  return 'Deprecated';
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
