/**
 * The commit a run records when it was started without one: git's all-zero object id, which names no commit.
 * Runs started from the "New run" page use it when the form's commit is left empty; every run has a commit in the
 * database and the API, so this keeps both unchanged.
 */
export const NO_COMMIT = "0".repeat(40);

/** A run's commit as the pages show it: its first seven characters, or "none" for a run started without one. */
export function shortCommit(commit: string): string {
  return commit === NO_COMMIT ? "none" : commit.slice(0, 7);
}
