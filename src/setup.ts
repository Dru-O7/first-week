import { emptyFolder, run, write } from './git/index';
import type { Repo } from './git/index';
import { isAct, perform, siteAt, urlOf } from './github/site';
import type { Site } from './github/site';
import type { Setup, Task } from './tasks';

// What tasks start from, shared by all days.

export const at = <T>(list: readonly T[], i: number): T => list[i % list.length] as T;

export function begin(setup: Setup): Repo {
  return setup.reduce<Repo>((repo, step) => (typeof step === 'string' ? run(repo, step).repo : isAct(step) ? perform(repo, step) : write(repo, step)), emptyFolder);
}

export const html = (thing: string): string => `<h1>${thing}</h1>\n<p>Water your plants.</p>\n`;
export const NOTE = 'extra pickles\nno onions\n';
/** Where Day 2 starts: a small app with one save. */
export const OFFICE: Setup = [{ 'homepage.html': html('homepage') }, 'git init', 'git add .', 'git commit -m "Add homepage"'];
export const APP = 'plant-app';
export const URL = urlOf(APP);
/** The app, saved here, with an empty repository waiting on GitHub. */
export const WAITING: Setup = [...OFFICE, { act: 'new-repo', name: APP }];
export const LINKED: Setup = [...WAITING, `git remote add origin ${URL}`];
/** The same app here and on GitHub. */
export const SHARED: Setup = [...LINKED, 'git push -u origin main'];
export const siteOf = (repo: Repo): Site | undefined => siteAt(repo.online, repo.origin)?.[1];
/** True when the newest commit of a branch is the same here and on GitHub. */
export const sameOnline = (repo: Repo, branch: string): boolean => repo.branches[branch] !== undefined && repo.branches[branch] === siteOf(repo)?.branches[branch];
/** For a task that only looks: the right command, and it showed the right thing. */
export const showed = (want: string, text: string): Task['done'] => (_repo, command, output = []) => command === want && output.some((line) => line.includes(text));
