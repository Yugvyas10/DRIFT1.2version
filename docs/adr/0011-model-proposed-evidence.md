# ADR-0011: Model-proposed samples for the Corpus stage

Status: Proposed (2026-12-11), not implemented
Date: 2026-12-11
Owner: P3 (Corpus, Verify) with P4 (Classify, bench)

## Context

A change can only be BREAKING with a failing sample (ADR-0002). Samples come from recorded traffic or from the Corpus stage's synthetic generator, which builds payloads from the old contract with a seed. Many dangerous changes stay RISKY because no sample reaches the changed location, or reaches it with a value that does not trigger the failure (a removed enum value that the generator did not pick, a tightened `maximum` it stayed under). The bench's mutation set (`packages/bench`, `docs/evaluation/mutations.json`) measures this as RISKY outcomes on mutations that are in fact breaking.

A language model is good at reading a schema and a description of a change and writing a payload that exercises it. A wrong or invented payload is harmless here, because Verify checks every sample against both contracts before it can count as evidence.

## Decision (proposed)

- **The model proposes, the engine decides.** For each change still without a failing sample after the normal corpus, an optional proposer is asked for up to _k_ payloads aimed at that change. Each proposal must validate against the **old** contract (otherwise it is discarded: it is not a request old clients could send), then goes through Verify like any synthetic sample. Only Verify can turn it into evidence. The model never sees or sets a label.
- **Origin is recorded.** Proposed samples get a new origin, `proposed`, next to `recorded` and `synthetic`, so the report, the evidence summary and the web UI say where the evidence came from. This needs a `drift-report/v1` schema addition (minor version) and golden-file updates.
- **Deterministic and cacheable.** Proposals are stored as a content-addressed corpus input (ADR-0006): the cache key includes the proposer id, model id, prompt version and the change ids. A re-run reuses the stored proposals and never calls the model again, so the same inputs still give a byte-identical report.
- **Off by default.** A `--propose-samples` flag on `drift compare` / `drift run`, and a project setting on the platform. Without it the engine is unchanged.
- **Privacy.** Only the contracts and the change records are sent, never recorded traffic. Contracts can be private, so the flag's help text says they leave the machine.

## How it would be measured

`packages/bench` runs the mutation set twice, with and without proposals, and reports per mutation class: BREAKING found with evidence, RISKY left, false BREAKING (must stay 0, since Verify is unchanged), model calls and cost. The numbers go into `docs/EVALUATION.md` through `evaluation:check`, like every other number in this project. The ADR moves to Accepted only if the bench shows more BREAKING-with-evidence and no new false BREAKING.

## Alternatives considered

- **Let the model classify changes directly.** Violates ADR-0002: a model's opinion is not failing evidence.
- **Smarter rule-based generation (boundary values, every enum value).** Cheaper and deterministic, and should be done first for the simple cases (enum removals, numeric bounds). The model is for what rules cannot reach: combinations, formats, `oneOf` branches, descriptions that imply constraints.
- **Fine-tuning a small local model on the mutation set.** The mutation set is the evaluation set; training on it would make the bench meaningless.

## Consequences

- Touches Corpus and Verify (P3) and the report schema (P4); larger than ADR-0010.
- Adds cost and latency per run when enabled; the bench reports both.
- Reports gain a third evidence origin that readers must understand.

## Questions an examiner might ask

- _Doesn't this let an AI decide what is BREAKING?_ No. The AI only proposes inputs. A proposal counts only if it is valid under the old contract and Verify sees it fail under the new one, the same test as for any sample.
- _Is the result reproducible?_ Yes: proposals are stored under a content-addressed key and reused on re-runs.
- _How do you know it helps?_ Only the bench can say, on the mutation set, with false BREAKING required to stay at zero.
