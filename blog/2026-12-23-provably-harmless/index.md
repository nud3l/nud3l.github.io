---
slug: provably-harmless
title: "Write the Rules in Markdown, Prove What They Allow"
tags: [ai, formal-verification, lean, agents, security]
authors: dom
---

Near the end of my [Pakt post](/blog/pakt), I wrote a caveat that has been sitting in the back of my head since: Pakt proves compliance with the approved rules. If the rules are wrong, they are enforced wrongly. A ZK prover does not care whether your policy actually makes sense. If you approve a permission table with a subtle loophole, the prover will happily generate a valid STARK enforcing your bug.

Writing down rules that humans can review and machines can prove is an old problem. Prose specs are easy to read, but they drift from the implementation almost immediately. Formal specs in Lean or TLA+ can be proved, yet almost nobody outside formal methods reads them. When I [tested Rust verification tools on Substrate](/blog/rust-verification) a few years ago, the hardest part was not finding bugs. It was keeping verification close enough to everyday engineering that people would actually run it.

We built a small research prototype called [provably-harmless](https://github.com/bob-collective/provably-harmless) to test a different approach: write the rules in a constrained Markdown file, compile and prove the Markdown directly in Lean 4 at build time, and check at runtime that the production database still holds the exact table you proved.

<!-- truncate -->

## One Pass, Two Visitors

The smallest example in the repo is a single-use door pass in `Door.md`. The entire file is 25 lines of Markdown:

```markdown
# Single-use passes

## Entry

Allow when all of the following hold:

- The pass is signed.
- Either the holder is on staff or the holder has an escort.

## State transitions

| Current state | Event | Next state | Action |
| --- | --- | --- | --- |
| Valid | Entry authorized | Spent | Open the door |
| Valid | Pass revoked | Revoked | None |

All other events leave the state unchanged and perform no action.

## Guarantees

- A pass opens the door at most once.
- Revoking a valid pass marks it revoked and keeps the door closed from then on.
- An unsigned pass never opens the door.
- A valid signed pass opens the door for staff and escorted visitors.
- If the entry check rejects a visitor, the door stays closed and the pass stays unchanged.
```

That file is the human review surface. You do not need to know Lean to read it. **Entry** lists the authorization conditions. **State transitions** defines what happens to the pass and the door, with an explicit fallback for every unlisted state and event. **Guarantees** states both safety and liveness properties. The fourth bullet matters more than it looks: without a promise that eligible visitors can actually get in, deleting every row in the table would satisfy every safety guarantee by locking the door forever.

Now introduce a one-word bug on line 14 of `Door.md`. Forget to mark the pass as `Spent` after opening the door:

```diff
-| Valid | Entry authorized | Spent | Open the door |
+| Valid | Entry authorized | Valid | Open the door |
```

Run `lake build`. Instead of dumping an internal tactic state from deep inside a `.lean` file, Lean fails the build with a line-referenced counterexample pointing straight back to the Markdown:

```text
Door.md:21: broken guarantee: A pass opens the door at most once.
1. An eligible visitor presents the pass. The door opens. Pass: Valid → Valid. (Door.md:14)
2. Another eligible visitor uses the same pass. The door opens. Pass: Valid → Valid. (Door.md:14)
```

Both steps point to the same row. The bug is not who was allowed in; it is that the door forgot the pass had already been used.

Try a subtler mistake. Put `Spent` back, then add a row that burns a pass when entry is denied:

```text
| Valid | Entry denied | Spent | None |
```

With that row in place, the door still opens at most once. Revoked passes stay closed. Unsigned passes never open the door. Eligible staff still get in when their pass is valid. Four out of five guarantees pass, yet a stranger without an escort can walk up, get rejected, and consume someone else's pass without ever entering. Lean catches that against line 25 (`If the entry check rejects a visitor, the door stays closed and the pass stays unchanged`) before the CLI player (`Play.lean`) even builds.

## How Lean Compiles the Markdown

There is no separate script translating Markdown into Lean files that might get out of sync. `ProvablyHarmless.lean` is about 210 lines of Lean 4 metaprogramming that reads `Door.md` inside Lean's command elaborator during `lake build`.

In `Door.lean`, a single `run_cmd markdown "Door.md" "Single-use passes" do ...` block parses the file from top to bottom:

- `authorization` reads the `Entry` bullets and emits a real Lean function `Door.mayEnter : Bool → Bool → Bool → Bool`. It accepts plain facts, `Either A or B.`, and `If A, B.`.
- `transitions` reads the four-column table and emits `Door.step : Machine Pass Event Unit`, where `Machine State Event Output` is just `State → Event → State × Option Output`. The fallback branch `| _, _ => (state, none)` matches the prose sentence below the table.
- Unknown phrases, malformed tables, duplicate `(Current state, Event)` keys, extra trailing text, or missing guarantees stop the build with an exact `file:line` error.

Because Lean elaborates the Markdown into real definitions, the CLI runner in `Play.lean` imports `Door` and runs the exact `Door.mayEnter` and `Door.step` functions that were proved:

```sh
lake exe play escorted staff
```

```text
Escorted visitor: door opens (Valid → Spent)
Staff member: door stays closed (Spent → Spent)
```

The proofs themselves cover more than a few test cases. `ProvablyHarmless.lean` defines a small reusable theorem, `atMostOnce`, over any `Machine S E O` and a predicate `spent : S → Bool`. If every single transition satisfies `(spent s).toNat + (step s e).2.isSome.toNat ≤ (spent (step s e).1).toNat`, then `atMostOnce` proves that for **every finite sequence of events**, the output fires at most once. `Door.oneEntry` uses that theorem to prove `∀ events, (run step .valid events).2 ≤ 1`.

The human-readable counterexamples use a neat trick so the checker never fabricates a trace. `shortest` runs a breadth-first search over the parsed transition rows to find the shortest path that exceeds the action budget (for single use or post-revocation entry). Before attempting the proof tactic, `guarantees` passes that candidate witness to `refutes`, which instantiates the universal statement in Lean's own elaborator (`Meta.mkDecide` and `Meta.reduceEval`). Only if Lean evaluates the guarantee to `false` on that exact witness does the build report `broken guarantee` with the trace. If a proof fails without a verified counterexample, it prints `could not prove` instead. That distinction matters: a broken rule and a stuck tactic are two different failures.

## Closing the Database Drift Gap

Proving a Markdown file in CI on Monday does not help much if someone edits a production table on Tuesday.

During elaboration, `Door.lean` also emits `Door.transitionsTable`, a list of the explicit rows Lean parsed from `Door.md` paired with their source line numbers. `CheckDoor.lean` and `ProvablyHarmless/Postgres.lean` use that table to check a live PostgreSQL database without making `lake build` depend on a database connection:

```sh
PGSERVICE=door_reader lake exe check-door
```

A few small details in `Postgres.lean` make the check actually trustworthy:

- It runs inside a single `BEGIN READ ONLY` transaction with `SET LOCAL search_path = pg_catalog` and `SET LOCAL row_security = off`. Disabling row-level security is deliberate: if an RLS policy silently hid rows from `door_reader`, a broken table could look clean. If the role lacks permission to bypass RLS, the query fails with exit code `2` instead of returning a false pass.
- It caps cell width with `left(col, width + 1)` and row count with `LIMIT count + 1`, so oversized values or extra rows still trigger a mismatch without pulling unbounded table data into memory.
- It checks exact row-set equality with `isPerm` against `Door.transitionsTable`. Row order does not matter, while extra, missing, duplicate, or edited rows all return exit code `1`.
- On a mismatch, it points to the affected lines in `Door.md` (for example `Door.md:14: row changed or missing.`) without dumping live database values to stdout or stderr.
- When pointed at a standby replica, it also prints `pg_last_xact_replay_timestamp()` alongside `statement_timestamp()` so you can see what point in time the snapshot reflects.

Exit code `0` means the snapshot matched. `1` means the database drifted from the Markdown. `2` means the checker could not read a complete snapshot.

## Why This Matters for AI Agents

Back to Pakt and AI agents. Once you let agents draft tool permissions, approval workflows, or trading constraints, you have two separate problems:

1. **Do the rules themselves allow something you never intended?**
2. **Did the agent obey the approved rules at execution time?**

[Pakt](/blog/pakt) tackles the second problem with STARK proofs and a restricted signer inside a TEE. `provably-harmless` explores the first.

Agents are already good at editing Markdown tables and iterating on compiler feedback. If an agent proposes a policy change in Markdown and runs `lake build`, Lean either proves the invariants still hold or hands back a two-line counterexample showing how to break them. The agent can fix the loophole before a human ever reviews the pull request. And when the human does review it, they read the Markdown table and plain-English guarantees, not a wall of tactic code.

Combine that with a deployment check like `CheckDoor` (or Pakt's SSZ root committing to the compiled rules), and the gap between what you reviewed, what Lean proved, and what actually runs gets much smaller.

The repo also includes a browser puzzle called the Galactic Bureau of Technical Correctness (`Bureau.md`) with four small cases: a pizza restaurant, a bank, a demolition permit office, and a towel shop. Each case has rules that satisfy local proofs and still contain a loophole. In the first one, the restaurant can prove it never delivers two pizzas and prove it never pays two refunds, yet you can still walk away with both a pizza and your money back. It is a good reminder that a proof only covers the guarantees you actually write down.

## Current Limits

This is a research prototype, and the boundaries are clear:

- **Finite-state, decidable models only.** Small authorization tables and discrete state machines fit cleanly today. Richer policies like Pakt's projected portfolio leverage across open orders, rolling spending windows, or multi-step DeFi accounting require much more expressive models and harder proofs.
- **Fixed vocabulary, not arbitrary English.** Every phrase in `Door.md` has to be bound explicitly in `Door.lean`. That keeps the semantics exact, but it means an engineer (or an agent you carefully audit) still has to write and review the Lean binding once per domain.
- **Models are not implementations.** Proving `Door.md` says nothing about whether a real badge reader, HTTP handler, or signature verifier obeys the model. Likewise, `CheckDoor` verifies the policy rows in PostgreSQL, not arbitrary application code outside that table.
- **Snapshot checks are point-in-time.** A passing `check-door` run means the table matched when you queried it. It does not stop an administrator from editing a row five seconds later, and it still assumes the database server is not lying about its own rows.
- **You still have to name the right guarantees.** As the pizza puzzle shows, proving narrow safety properties can still leave an obvious exploit open if you forgot to state the invariant that links them.

## Try It

The code is on GitHub at [bob-collective/provably-harmless](https://github.com/bob-collective/provably-harmless). With Lean 4 installed via `elan`, `lake build` checks `Door.md` and `Bureau.md`, and `lake exe play escorted staff` runs the door simulator directly from the proved transitions. Try breaking a row in `Door.md` and rebuilding to see the counterexample output for yourself.

If you are putting AI agents in front of real permissions or funds, where would you draw the line between rules that belong in a proved policy table and logic that stays in regular application code? And for people already using Lean in production, how far can a constrained Markdown surface go before auditing the Lean domain binding becomes harder than auditing the policy itself?
