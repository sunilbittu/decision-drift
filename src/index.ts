import Resolver from '@forge/resolver';
import { accountIdFrom, issueKeyFromContext, readString } from './services/context';
import {
  acknowledgeOverride,
  createAdrUpdateTask,
  indexPageFromEvent,
  loadPanel,
  seedDemoAdrs,
  syncDecisionSpace,
} from './services/panelService';
import { pageIdFromEvent, spaceKeyFromEvent } from './sync/events';
import { errorMessage } from './util/errors';
import { validateImplementationPlan as runPlanGuardrail } from './mcp/tools';

const resolver = new Resolver();

resolver.define('getPanel', async ({ payload, context }) => {
  return guard(async () => {
    const issueKey = issueKeyFromContext(context) ?? readString(payload, 'issueKey');
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    return loadPanel(issueKey, true);
  });
});

resolver.define('checkDrift', async ({ payload, context }) => {
  return guard(async () => {
    const issueKey = issueKeyFromContext(context) ?? readString(payload, 'issueKey');
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    return loadPanel(issueKey, true);
  });
});

resolver.define('acknowledgeOverride', async ({ payload, context }) => {
  return guard(async () => {
    const issueKey = issueKeyFromContext(context) ?? readString(payload, 'issueKey');
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const rawKeys = payload && typeof payload === 'object' ? (payload as { decisionKeys?: unknown }).decisionKeys : undefined;
    const decisionKeys = Array.isArray(rawKeys) ? rawKeys.filter((key): key is string => typeof key === 'string') : undefined;
    return acknowledgeOverride({
      issueKey,
      accountId: accountIdFrom(context),
      decisionKeys,
      preferUser: true,
    });
  });
});

resolver.define('createAdrTask', async ({ payload, context }) => {
  return guard(async () => {
    const issueKey = issueKeyFromContext(context) ?? readString(payload, 'issueKey');
    if (!issueKey) throw new Error('Open this panel on a Jira issue.');
    const created = await createAdrUpdateTask({
      issueKey,
      decisionKey: readString(payload, 'decisionKey'),
      preferUser: true,
    });
    return { created };
  });
});

resolver.define('seedDemo', async () => {
  return guard(async () => seedDemoAdrs());
});

resolver.define('syncSpace', async ({ payload }) => {
  return guard(async () => {
    const spaceKey = readString(payload, 'spaceKey');
    if (!spaceKey) throw new Error('Enter a Confluence space key.');
    const sync = await syncDecisionSpace(spaceKey);
    return { sync };
  });
});

export const handler = resolver.getDefinitions();

export async function validateImplementationPlan(payload: unknown): Promise<unknown> {
  return runPlanGuardrail(payload);
}

export async function indexPage(event: unknown): Promise<void> {
  const pageId = pageIdFromEvent(event);
  if (!pageId) {
    console.info('Decision Drift indexer ignored an event without a page id.');
    return;
  }
  try {
    const result = await indexPageFromEvent(pageId, spaceKeyFromEvent(event));
    console.info(`Decision Drift indexer ${result.action} page ${pageId}${result.key ? ` (${result.key})` : ''}.`);
  } catch (error) {
    console.error(`Decision Drift indexer failed for page ${pageId}: ${errorMessage(error)}`);
  }
}

async function guard<T extends object>(work: () => Promise<T>): Promise<({ ok: true } & T) | { ok: false; error: string }> {
  try {
    const value = await work();
    return { ok: true, ...value };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
