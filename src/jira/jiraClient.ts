import api, { route } from '@forge/api';
import type { DecisionRecord } from '../types';
import { issueContentFromRest } from './parseIssue';
import { buildAdrTaskRequest } from './taskBody';
import { formatApiError } from '../util/errors';
import { readJson, asRecord } from '../util/response';
import type { IssueContent } from '../types';

export interface CreatedTask {
  key: string;
  url: string | null;
  linkError: string | null;
}

export interface JiraClient {
  getIssue(issueKey: string): Promise<IssueContent>;
  createAdrTask(input: { issueKey: string; decision: DecisionRecord; explanation: string }): Promise<CreatedTask>;
}

export function createJiraClient(preferUser: boolean): JiraClient {
  return {
    async getIssue(issueKey) {
      const response = await requestJira(
        route`/rest/api/3/issue/${issueKey}?fields=summary,description,comment`,
        { headers: { Accept: 'application/json' } },
        preferUser,
      );
      const body = await readJson(response);
      return issueContentFromRest(issueKey, body);
    },
    async createAdrTask(input) {
      const request = buildAdrTaskRequest(input);
      let response = await requestJira(
        route`/rest/api/3/issue`,
        {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields: request.fields }),
        },
        preferUser,
      );
      if (response.status === 400) {
        const failed = await response.text();
        if (failed.toLowerCase().includes('label')) {
          const fields = {
            project: request.fields.project,
            summary: request.fields.summary,
            issuetype: request.fields.issuetype,
            description: request.fields.description,
          };
          response = await requestJira(
            route`/rest/api/3/issue`,
            {
              method: 'POST',
              headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
              body: JSON.stringify({ fields }),
            },
            preferUser,
          );
        } else {
          throw new Error(formatApiError(400, failed));
        }
      }
      const created = asRecord(await readJson(response));
      const key = typeof created?.key === 'string' ? created.key : '';
      if (!key) throw new Error('Jira did not return the new issue key.');
      const self = typeof created?.self === 'string' ? created.self : '';
      const linkError = await linkIssues(input.issueKey, key, preferUser);
      return { key, url: browseUrl(self, key), linkError };
    },
  };
}

async function linkIssues(sourceKey: string, newKey: string, preferUser: boolean): Promise<string | null> {
  for (const name of ['Relates', 'Relates to']) {
    const response = await requestJira(
      route`/rest/api/3/issueLink`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: { name },
          inwardIssue: { key: newKey },
          outwardIssue: { key: sourceKey },
        }),
      },
      preferUser,
    );
    if (response.ok || response.status === 201) {
      await response.text();
      return null;
    }
    const message = (await response.text()).slice(0, 200);
    if (response.status !== 404 && !message.toLowerCase().includes('link type')) {
      return message || `Could not link ${newKey} to ${sourceKey}.`;
    }
  }
  return `Created ${newKey}, but this site has no Relates link type.`;
}

async function requestJira(
  path: ReturnType<typeof route>,
  init: { method?: string; headers?: Record<string, string>; body?: string },
  preferUser: boolean,
) {
  if (!preferUser) return api.asApp().requestJira(path, init);
  try {
    const first = await api.asUser().requestJira(path, init);
    if (first.status !== 401 && first.status !== 403) return first;
    await first.text();
  } catch (error) {
    console.info(`Decision Drift retried the Jira call as the app: ${error instanceof Error ? error.message : 'request failed'}`);
  }
  return api.asApp().requestJira(path, init);
}

function browseUrl(self: string, key: string): string | null {
  if (!self) return null;
  try {
    return `${new URL(self).origin}/browse/${key}`;
  } catch {
    return null;
  }
}
