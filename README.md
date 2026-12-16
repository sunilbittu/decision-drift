# Decision Drift Detector

Atlassian Forge app for Codegeist 2026, category **Apps for Software Teams**. It compares a Jira issue with architecture decision records (ADRs) indexed from Confluence and shows whether the work is aligned, at risk, or in conflict.

The Jira panel uses a deterministic constraint and keyword engine, so it runs with no API keys and no Forge LLM calls. Codegeist does not provide Forge LLM credits. Conversational reasoning is left to the **Decision Drift Guard** Rovo agent. The same decisions are exposed to other agents through a Forge MCP server (`rovo:mcp`).

## What you can do

- Index Confluence pages labeled `adr` or `decision` when they are created or edited.
- Re-sync a space, or load five demo ADRs, from the issue panel.
- See an **Aligned**, **Warning**, or **Conflict** result for the current issue, with a link to the ADR when it is a real Confluence page.
- Acknowledge an override. The app stores your Atlassian account id and the time in Forge storage.
- Create a linked Jira Task that names the conflicting ADR and the source issue.
- Ask the Rovo agent to list decisions, check an issue, or draft an amendment.
- Call the MCP tools `list_decisions`, `check_decision_drift`, and `validate_implementation_plan`.
- Ask an IDE coding agent to validate an implementation plan before it writes code.

Superseded and deprecated ADRs stay in the library and are not used to flag conflicts. A page whose status line says Proposed or Draft is stored as deprecated for the same reason.

## How a check works

The engine reads the issue summary, the description (Atlassian Document Format or storage HTML), and the latest comments. For each **active** decision it looks for:

- **Conflict** — the text contains a prohibited term, and that mention is not negated (`do not use MySQL`, `MySQL is not allowed`).
- **Aligned** — the issue is about the decision's subject and it satisfies a required term (`Postgres` counts as `PostgreSQL`).
- **Warning** — the issue is about the decision and describes a change, but it never satisfies the required terms.

A term that is being removed or left behind (`migrate off MongoDB`, `replace MongoDB with PostgreSQL`) is not a conflict. With no active decision indexed, the result is **Not checked**.

A passing mention such as "add a billing tooltip" is not a warning. Two subject terms have to overlap, and the text has to describe a change.

## Layout

```
manifest.yml
src/index.ts                 resolver and Confluence trigger
src/frontend/                UI Kit issue panel
src/sync/                    ADR parser, demo seed, Confluence indexer
src/storage/                 Forge KVS store
src/drift/                   ADF parser, matcher, drift report, amendment draft
src/jira/                    issue read and linked-task create
src/rovo/actions.ts          get-active-decisions, check-issue-drift, draft-adr-amendment
src/mcp/tools.ts             list_decisions, check_decision_drift
test/                        unit tests
```

UI Kit (`render: native`) is the panel implementation. Forge compiles it on deploy, so there is no separate webpack build.

`@forge/api` 8 is used for Jira and Confluence REST. App storage moved out of that package. Records and acknowledgements are stored with `@forge/kvs`, which is the current key-value store (`kvs.get`, `kvs.set`, `kvs.query`).

Rovo "actions" are declared as `action` modules. `rovo:agent` and `rovo:mcp` reference those keys. That is the manifest shape `forge lint` accepts. There is no separate `rovo:action` module.

## Prerequisites

- Node.js 22
- A free Atlassian developer site with **Jira and Confluence**: https://go.atlassian.com/cloud-dev
- Forge CLI:

```bash
npm install -g @forge/cli
forge login
```

## Register, deploy, and install

From this directory:

```bash
npm install
```

1. `manifest.yml` holds the `app.id` of this project's registered app. If you own that app, skip to step 2 and run only `forge deploy`. To run your own copy, delete the `id:` line under `app:`; `forge register` writes your new app id back into the file.

2. Register (your own copy only) and deploy the development build:

   ```bash
   forge register
   forge deploy
   ```

3. Install it on the developer site. Use the site hostname, without `https://`:

   ```bash
   forge install --upgrade --site <your-site>.atlassian.net --product jira --environment development
   forge install --upgrade --site <your-site>.atlassian.net --product confluence --environment development
   ```

   Accept the scopes. Jira is the required product. Confluence has to be installed as well, or page indexing and space sync cannot read ADRs. If the CLI offers a product list instead of these flags, install both Jira and Confluence.

4. Confirm the development app:

   ```bash
   forge install list
   ```

## Seed the demo ADRs

1. Open any Jira issue.
2. Select **Decision Drift** from the issue apps menu (the panel button above Activity).
3. Open **ADR library** and choose **Load demo ADRs**.

That writes five active decisions into Forge storage. They are not Confluence pages, so the cards say "Demo ADR".

| Key | Decision | Prohibited examples | Required |
| --- | --- | --- | --- |
| ADR-001 | PostgreSQL for the billing ledger | mysql, mongodb | postgresql, transaction |
| ADR-002 | OAuth 2.0 for public APIs | basic auth | oauth 2.0, authorization code |
| ADR-003 | Event-driven async webhooks | synchronous webhook | queue, retry, idempotent |
| ADR-004 | Strict TypeScript in services | `@ts-ignore` | strict, typescript |
| ADR-005 | Zero PII in logs | email address | redact, structured log |

To index real pages, label them `adr` or `decision`. A heading layout like the one below is parsed without any model:

```markdown
## Status
Accepted

## Decision
Use PostgreSQL 15 for the billing ledger so invoice writes are transactional.

## Constraints
- Ledger writes must be transactional

## Rejected alternatives
- MySQL

## Required
- PostgreSQL
- transaction
```

`Status: Superseded` and `Status: Deprecated` are stored and shown, and they do not raise conflicts. Creating or editing a labeled page reindexes it. **Sync space** with a space key such as `ENG` rebuilds that space and leaves the demo records in place.

## Demo the Jira panel

Create three issues, open **Decision Drift** on each, and run **Re-run drift check** if the first paint happened before the demo data loaded.

**Conflict.** Summary: `Migrate the billing ledger to MySQL`  
Description: `We will store invoices and payouts in MySQL to cut cost.`  
Expect a Conflict badge for ADR-001.

**Warning.** Summary: `Store billing invoices in a document database`  
Description: `Implement a new invoice store for the billing ledger. A document database is more flexible than a relational schema.`  
Expect a Warning badge. The issue is about the billing ledger and does not mention PostgreSQL or a transaction.

**Aligned.** Summary: `Keep billing ledger writes on PostgreSQL`  
Description: `Invoice and payout writes stay in PostgreSQL and run inside a single transaction.`  
Expect Aligned. `Postgres` is also accepted in place of `PostgreSQL`.

On the conflict issue:

- **Acknowledge override** stores your account id and the current time. The finding stays visible and the badge settles to Aligned.
- **Create ADR update task** creates a Task in the same project, describes ADR-001 and this issue, and links it with Relates (or Relates to).

## Demo the Rovo agent

In Rovo chat, select **Decision Drift Guard** and try:

- `Which architecture decisions are active?`
- `Check BILL-101 for decision drift`
- `Draft an amendment for ADR-001 and BILL-101`

The agent is instructed to call `get-active-decisions`, `check-issue-drift`, and `draft-adr-amendment` rather than invent decisions. The amendment is a filled template from the indexed ADR and the drift finding. It does not call a Forge LLM API.

Use the real issue keys from the developer site in place of `BILL-101`.

## IDE Pre-Code Guardrail (Cursor / Claude Code)

`validate_implementation_plan` is an MCP tool for coding agents. Call it before writing code or adding a dependency. It checks the plan, and any explicit technology list, against active and superseded ADRs in Forge storage.

| Input | Required | Meaning |
| --- | --- | --- |
| `planText` | yes | The implementation plan, approach, or feature spec. |
| `proposedTechnologies` | no | Comma-separated libraries or services, such as `MongoDB, Redis, Express`. |
| `jiraIssueKey` | no | Issue key for traceability, such as `BILL-101`. |

The tool returns `verdict` `PASS`, `WARN`, or `BLOCK`. `BLOCK` means an active ADR rejects a term in the plan or the technology list. `WARN` means a related plan is missing a required term, or the plan revives a superseded ADR. `PASS` means the plan complies with the applicable ADRs. An empty ADR store also returns `PASS`, and the summary says that result does not approve the plan.

Add this rule to Cursor (`.cursor/rules/decision-drift.mdc`), Claude Code, or Windsurf so the agent calls the tool before it edits files:

```md
## Decision Drift pre-code guardrail

Before writing code, editing package manifests, or choosing a database, library, or service, call the Forge MCP tool `validate_implementation_plan` on the Decision Drift MCP server.

Pass:
- planText: the implementation plan in plain language
- proposedTechnologies: comma-separated libraries and services you intend to add
- jiraIssueKey: the Jira issue key when you have one

If verdict is BLOCK, do not write code. Apply revisedPlanGuidance, then call the tool again.
If verdict is WARN, revise the plan, then call the tool again.
If verdict is PASS, proceed and follow applicableAdrs.
A PASS with no indexed ADRs is not approval. Load the demo ADRs or sync Confluence first.
```

### 30-second Codegeist demo

1. Load the demo ADRs from the Jira panel.
2. In Cursor, ask the agent to plan the billing ledger with `proposedTechnologies` set to `MongoDB, Redis, Express` and this plan: `Build the billing ledger API in Express and store invoices in MongoDB.`
3. The tool returns **BLOCK**. `violations[0]` names ADR-001, severity `high`, matched term `mongodb`, and `recommendedFix` tells the agent to use PostgreSQL and a transaction instead.
4. Revise the plan to: `Build the billing ledger API in Express. Invoice writes stay in PostgreSQL and run inside a transaction.` Set `proposedTechnologies` to `PostgreSQL, Express`.
5. Call the tool again. The verdict is **PASS**, `violations` is empty, and `applicableAdrs` still lists ADR-001 for the agent to respect while it codes.

Connect the server the same way as the other MCP tools: production deploy, then Rovo Studio or any MCP client that can reach the app's Rovo MCP endpoint. Cursor, Claude Code, and Windsurf all call it as `validate_implementation_plan`.

## Demo the MCP server

The app declares one `rovo:mcp` module, **Decision Drift MCP**, with three tools:

- `list_decisions` — optional `status` (`active`, `superseded`, `deprecated`, or `all`) and optional `spaceKey`
- `check_decision_drift` — required `issueKey`, optional `decisionKey`
- `validate_implementation_plan` — required `planText`, optional `proposedTechnologies` and `jiraIssueKey`

After a production deploy, add the server from Rovo Studio, or connect a compatible MCP client to the app's Rovo MCP endpoint. The tools read the same storage and drift engine as the panel and the agent.

## Shareable install link for judges

Installation links are generated from a **production** deploy, and the app must not have licensing enabled. This manifest does not enable licensing.

```bash
forge deploy --environment production
```

Then:

1. Open https://developer.atlassian.com/console/myapps/
2. Select **Decision Drift Detector**.
3. Open **Distribution**, then **Distribution controls**, then **Edit**.
4. Choose **Sharing** so judges outside your organization can install it. Use **Sharing within organization** only for people in your own org.
5. Include **Jira** and **Confluence**. Jira is required. Confluence must be installed on the same site or ADR sync will not run.
6. Save, then copy the installation link and send it to the judges.

An admin of the destination site opens the link, picks the site, and consents to the scopes. They can then load the demo ADRs from any Jira issue.

## Local checks

```bash
npm test
npm run typecheck
npm run build
npm run lint:manifest
```

`build` is `tsc --noEmit`. Forge bundles the TypeScript and the UI Kit panel during `forge deploy`. `lint:manifest` runs the same manifest schema the Forge CLI uses, including the Rovo agent, action, and `rovo:mcp` rules.

`forge lint` is the CLI equivalent after you have registered the app.

## Scopes

The app requests read and write access to Jira work, Confluence page read, Confluence search, and the read scope required to receive page-created and page-updated events. It does not call external services and does not request Forge LLM.
