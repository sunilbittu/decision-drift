# Privacy policy: Decision Drift Detector

Last updated: December 16, 2026

Decision Drift Detector is an Atlassian Forge app. It compares Jira issues with architecture decisions recorded in Confluence.

## What the app reads

- Jira: an issue's summary, description and recent comments, when you run a check.
- Confluence: pages labeled `adr` or `decision`.

## What the app stores

The app keeps these in Atlassian's Forge storage:

- Decision records taken from labeled Confluence pages, including their text and the Atlassian account ID of the page author.
- Override records: the issue key, the decision, the time, and the Atlassian account ID of the person who acknowledged the override.

The app does not copy names or email addresses from user profiles. Text that people write in a decision page is stored as part of that record, so it can include anything they put there.

## Where data goes

The app sends no data to servers outside Atlassian and uses no external AI service. If you use its Rovo agent or MCP tools, their results are returned to Rovo or to the MCP client you connect, which handles them under its own terms.

## Keeping and removing data

Syncing a Confluence space from the app removes stored records for pages that are no longer there. Data left in Forge storage after you uninstall the app is handled under Atlassian's Forge retention rules.

## Questions and removal requests

Open an issue at https://github.com/sunilbittu/decision-drift/issues. Issues are public, so do not include personal information.
