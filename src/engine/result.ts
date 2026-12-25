import type { ExecResult, GitProblem, Repo, VersionId } from './types';

export function done(repo: Repo, output: readonly string[] = [], shown: readonly VersionId[] = []): ExecResult {
  return { repo, ok: true, output, problem: null, shown };
}

export function fail(repo: Repo, problem: GitProblem, ...output: string[]): ExecResult {
  return { repo, ok: false, output, problem, shown: [] };
}
