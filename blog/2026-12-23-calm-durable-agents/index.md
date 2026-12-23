---
slug: calm-durable-agents
title: "Running a Company on Durable Agents Without Handing Out Root Keys"
tags: [ai, agents, infrastructure, security]
authors: dom
---

Most AI agents today live on someone's laptop. They run under a human's credentials, lose their state the moment a process dies, and wait around for someone to click through a settings screen or paste another API key into `.env`. Nobody can tell what they cost per real outcome, and if one goes sideways at 3 a.m., the kill switch is usually `Ctrl-C` on whoever happened to start the terminal.

Security in these setups tends to land in one of two useless places. Either the agent gets broad credentials and one bad prompt injection turns into a full breach, or it gets locked behind so many approval dialogs that founders spend their entire day acting as a human rubber stamp. Neither works if you actually want autonomous agents to ship code, triage incidents, handle recurring ops, and run while you sleep.

So we built **calm**, a small platform for running durable AI agents across a real company. The idea is simple: treat agents as members of the organization with their own identity, access boundary, cost telemetry, and stop switch. People write policy. Agents do the work, and only real exceptions reach a human.

<!-- truncate -->

![Ask for an agent, policy checks it, the provisioner builds it, and the durable agent works through iron-proxy while exceptions, a shared board, Grafana, and a stop fence surround it](./how-it-works.svg)

We tried to build as little custom machinery as possible. Calm glues together boring, proven pieces: Rivet Actors, Pi Durable, `iron-proxy`, single-node k3s, Flux, 1Password, Postgres, Grafana, and a self-hosted task board. Everything lives in Git, and merging to `main` deploys. Judgment stays in prompts inside a `registry/` folder, while deterministic code enforces only what cannot rely on a model's good mood: durability, secret isolation, hard walls, and the stop path.

## Durability First, Because Servers Reboot

If an agent is supposed to operate unattended across hours or days, crashes cannot be an edge case. Machines reboot, pods get rescheduled, and upstream APIs stall mid-flight. An agent that silently drops a task is annoying; an agent that blindly retries a payment, email, or deployment is worse.

Every company agent in calm runs as a durable actor using Rivet Actors with Pi Durable (`@rivet-dev/pi`) inside, one actor per agent, backed by its own execution journal. When a server reboots in the middle of a tool call, the actor wakes back up, reads its journal, and resumes from the exact step it was on without throwing away prior context or re-running completed unsafe tools.

![Timeline showing an agent calling Stripe with an idempotency key, the server rebooting mid-call, and the agent resuming the same step with the same key so Stripe charges once](./durable.svg)

A journal alone does not solve everything. No runtime can guarantee exactly-once delivery across the network when a node freezes right after sending an HTTP request and before recording the response. For that reason, the runtime pairs Pi Durable's journal with wire-level idempotency keys on outside effects. When the node recovers and replays the in-flight step, it sends the same idempotency key, so the downstream API executes the side effect once.

Before committing to this stack, we benchmarked it in trials. The numbers were fast enough to treat agents as cheap, disposable units rather than heavy pets:

| Operation | Measured latency |
|---|---|
| Create agent via API | 21 ms |
| New agent to first model call | 42 ms |
| Stop an agent | 43 ms |
| Idle memory footprint | ~2 MB per actor |

More importantly, killing the process mid-run resumed cleanly without re-executing unsafe tools. That lets us run agents continuously without wrapping every task in brittle hand-coded state machines.

## Agents Use Secrets They Never See

The fastest way to ruin an autonomous agent setup is to inject real tokens into the execution container. Once `GITHUB_TOKEN` or a cloud key sits in the sandbox environment, any prompt injection inside a scraped web page, support ticket, or GitHub comment can instruct the agent to `curl` that secret to an attacker's host. Asking the model nicely in its system prompt to ignore untrusted text is not a security boundary.

In calm, every task runs in a per-task sandbox pod behind a default-deny Kubernetes `NetworkPolicy` with a dedicated `iron-proxy` sidecar. The sandbox never holds real credentials. It receives placeholder tokens, such as the literal string `GITHUB_TOKEN`, and routes outbound traffic through `iron-proxy`.

![The sandbox holds only a placeholder token while iron-proxy injects the real credential only for api.github.com and blocks requests to other hosts](./secrets.svg)

When the sandbox calls `api.github.com`, `iron-proxy` swaps the placeholder on the wire for a real, short-lived credential minted by the runtime (for example, a 1-hour GitHub App installation token narrowed to that agent's repositories). If a prompt injection tricks the agent into posting its token to `evil.example`, the proxy blocks the host and never performs the swap. Even if the model prints its environment variables into a public thread, all it ever possessed was the placeholder word.

Identity follows the same rule of separation. No unattended company agent acts under a human's account. Agents get their own GitHub bot identity (with `Agent:` and `Task:` commit trailers so every change traces back to the exact principal and task), their own board profile, and managed model access attributed by the runtime. Personal coding sessions run in their own pods labelled as acting via the signed-in person and automatically pause after 24 hours of inactivity, so personal authority never runs unattended indefinitely.

## Three Zones, Not Permission Spreadsheets

Most teams start agent security by inventing a sprawling RBAC matrix: agent A can read repo X and write label Y, agent B can call endpoint Z on Tuesdays. Within two weeks, every new task stalls on a missing permission, people grow tired of maintaining the spreadsheet, and someone grants wildcard access just to unblock the workflow.

We went the opposite direction. Calm splits the world into three trust zones, each backed by its own Kubernetes namespace, `NetworkPolicy`, and `iron-proxy` profile.

![Three trust zones: Public talks to the world with public data only, Internal talks to the team and agents through a leak-catching proxy, and Restricted holds payroll and PII with no internet](./zones.svg)

| Zone | Talks to | Data | Network |
|---|---|---|---|
| **Public** | Outsiders and the open web | Public information only | Open internet |
| **Internal** | People and other agents | Everything outside the restricted zone | Through `iron-proxy`, broadly allowed, with injection and exfiltration detection |
| **Restricted** | Internal agents and named people | Payroll, PII, HR, finance | No internet; only the specific systems it serves |

Inside its zone, an agent gets broad access because useful agents need room to operate. A role describes what an agent is responsible for, not a hundred-line allowlist of files it may read.

Zones are enforced by what physically exists, not by prompt instructions. A Public agent's vault contains zero internal credentials, so it cannot leak internal data it cannot fetch. A Restricted agent has no route to the internet at all. Zones communicate only through structured tasks on the shared board, with outsider content explicitly marked, and data moves to a less trusted zone only when policy allows it.

## Hard Walls and a Kill Switch That Actually Stops

Broad autonomy inside a zone only feels safe when the things you cannot undo sit behind structural walls that no agent can cross, regardless of how creative its prompt or pull request gets.

We keep a short, explicit list of hard walls. No agent holds credentials for, or can merge changes to:

- Treasury funds, signing keys, and custody infrastructure
- Enclaves, KMS configuration, and guest images
- Privacy policy text
- `policy/` itself and the stop path (the fence and the code enforcing it)
- Cluster-level foundations (`deploy/cluster/`: namespaces, Pod Security levels, cluster RBAC, operators, node log collectors, and Flux layers)

Everything below those walls, including the calm runtime itself, agents can edit, test, and self-merge. Above the wall, GitHub `CODEOWNERS` and branch protection require signed commits on `main` and explicit review from a named human signing in with a hardware security key. Pushing a new commit to a protected PR automatically dismisses any earlier approval. Meanwhile, Flux applies non-cluster manifests under a namespace-scoped tenant role with Pod Security `baseline`, so an agent merging to `deploy/` still cannot create `hostPath` mounts, privileged containers, or host-network pods.

Walls prevent bad merges; they do not stop a live agent that is stuck in a bad loop or misbehaving against an external API. For that, calm has one durable stop fence stored in Postgres with three scopes:

- **Agent**: stop a single misbehaving actor
- **Role**: stop every agent in a given role
- **Fleet**: stop the entire swarm at once

The runtime checks the fence at three chokepoints: whenever an actor wakes, before every outside effect, and at every credential mint. Triggering `calm stop` from the CLI or hitting the web stop page executes the same fence write. Because the fence lives in Postgres rather than in process memory, it survives restarts and crashes.

Our operational target for stop drills at every scope is strict: block all new work in **under 10 seconds**, and confirm active runs stopped in **under 60 seconds**. Every stop returns a structured receipt stating that the fence committed, new effects are denied, `N` of `M` agents are confirmed stopped, and the exact reason for any actor still unconfirmed. Only admins named in the live resume policy can lift a stop.

## Measuring Asks and Wins, Not Token Budgets

When twenty agents are running in the background, raw tool logs turn into unreadable noise fast. To keep humans informed without building a second inbox to babysit, every action across the runtime, board, model proxy, GitHub, and Flux emits one uniform event shape:

```json
{
  "when": "2026-12-23T08:14:22.104Z",
  "principal": "builder",
  "kind": "action",
  "task": "board-412",
  "trace": "tr_01j...",
  "action": "github.merge",
  "target": "org/repo#184",
  "outcome": "done",
  "cost": 0.42
}
```

The `kind` field separates internal churn from things a person actually needs to see:

| Kind | Meaning | Shown to people |
|---|---|---|
| `work` | Tool calls inside the sandbox | Rolled up per task as counts |
| `action` | Outside effects: merge, deploy, email, post, payment | Shown with a preview of what changed |
| `headline` | One plain sentence on what the agent achieved | Always |
| `win` | A business outcome: revenue, a user, a partner reply, a shipped fix | Always, linked to its source |
| `needs-human` | An exception card | Always, tracked as asks per 100 actions |

Two metrics drive how we operate the fleet:

1. **Asks per 100 actions.** This is the founder-queue metric. When an agent escalates a `needs-human` card, answering the card is only half the job; the real fix is a policy change, prompt edit, or bootstrap update so the same question does not come back next week.
2. **Cost per win.** API usage, apportioned seat cost, and external vendor spend join onto `(principal, task)` and sit right next to evidenced wins.

Notice what is missing: hard per-agent token caps. Spend in calm is a signal, never a stop button. Killing a useful incident response or customer fix halfway through because a daily budget tick hit zero is a terrible tradeoff. A run stops when it stops making progress; spend spikes notify the agent's sponsor, and only a fleet-wide ceiling pages a human. Activity without wins is a prompt to retire or rewrite the agent, not a reason to throttle productive work.

## Testing Crashes With Deterministic Simulation

Traditional unit tests with mocked HTTP clients are almost useless for catching distributed agent bugs. The failures that hurt in production happen when Postgres restarts while an actor holds a board lease, a node freezes mid-request, or a stop fence lands one millisecond before an outside effect fires.

Instead of relying on mocks, calm includes a deterministic simulation suite (`sim`) that runs against the real runtime, Postgres, and Rivet engine. It injects crashes, process freezes, and full cold-copy recovery drills.

For example, the recovery simulation leaves a board task actively claimed, stops one agent and records its stop receipt, interrupts a second agent right after a scheduled external receipt lands but before acknowledgement, and deletes its sandbox workspace. It then shuts down the stores, archives them into a separate staging directory, wipes the source state, and boots fresh Postgres, Rivet, and runtime instances against the restored copy. The drill verifies that the original lease still reads and renews cleanly, the active stop fence and receipt survive intact, and the interrupted actor settles without duplicating the external call. It also confirms that attempting to archive a live running Postgres instance or restore a corrupted bundle is rejected outright.

## Current Limits

Running a real company on durable agents works surprisingly well once the boundaries are structural, but version 1 makes deliberate tradeoffs that are worth being honest about.

- **Single-node failure domain.** Version 1 runs on one dedicated Linux server with single-node k3s, Postgres, and a single Rivet engine. Keeping everything on one box removes a huge amount of operational complexity on day one, at the obvious cost that local persistent volumes share the node's fate. Multi-node Rivet and HA storage are deliberately left for later.
- **Cold-copy backup discipline.** Flux can rebuild manifests in minutes, not durable state. Clean backups require stopping board and runtime writers and waiting for both Postgres and Rivet to shut down cleanly before archiving (copying a running Rivet engine or grabbing lone SQLite files breaks consistency between logs and object storage). Shipping encrypted bundles off-node and continuously testing restores is operational work you cannot skip.
- **Reconciling external side effects after restore.** A restored journal preserves actor state as of the backup, not the state of the outside world after the crash. Before enabling live traffic on a restored cluster, uncertain external writes and leases still have to be reconciled against receiver receipts, and you must never let two writable copies run at the same time.
- **Prompt and policy drift.** Keeping judgment in prompts makes adding or modifying an agent a one-file change, which is great for speed. The flip side is that prompts and policies drift over time. Hard walls stop catastrophic failures, not mediocre output. An agent can stay cleanly inside policy, burn money every day, and still produce zero wins unless someone watches cost per win and retires agents that stop pulling their weight.

We are still early in running operations this way, and the sharp edges are mostly around recovery ergonomics, cleaner external-effect reconciliation, and shrinking the founder approval queue even further.

If you are running unattended agents in production today, I would like to know where you draw the line between prompt guidance and hard infrastructure walls. How are you handling secret isolation, crash recovery, and kill switches when an agent runs at 3 a.m. without a human watching the terminal?
