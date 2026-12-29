import { describe, expect, test } from 'vitest';
import { emptyFolder, run, write } from '../../src/git/index';
import { isAct, siteAt, urlOf } from '../../src/github/site';
import { PATIENCE, click, edit, flip, hint, keep, known, learned, load, newGame, nextStep, nextTask, offered, openDay, restartDay, save, skipTo, startDay, taskOf, type } from '../../src/game';
import type { Game } from '../../src/game';
import { DAYS, LEVELS, PRACTICE, SKILLS, isList, isTyped, namesFor, taskFor } from '../../src/tasks';
import { keyOf } from '../../src/plan';
import { begin } from '../../src/setup';
import type { Step, TaskId } from '../../src/tasks';

const NEW: readonly TaskId[] = DAYS.flatMap(({ steps }) => steps.filter((step) => step !== 'practice'));
const ALL: readonly TaskId[] = [...NEW, ...PRACTICE];
const each = ALL.flatMap((id) => [0, 1, 2, 3, 4, 5].map((turn) => [id, turn] as const));

const play = (game: Game, step: Step): Game => (typeof step === 'string' ? type(game, step) : isAct(step) ? click(game, step) : isList(step) ? edit(game, step) : keep(game, step));
const next = (game: Game): Game => play(game, nextStep(game));
const dayWith = (id: TaskId): number => (['practice-branch', 'practice-merge'].includes(id) ? 1 : ['practice-stash', 'practice-amend'].includes(id) ? 3 : ['practice-force'].includes(id) ? 5 : ['practice-connect', 'practice-push', 'practice-pull', 'practice-clone', 'practice-ask', 'practice-issue'].includes(id) ? 2 : Math.max(0, DAYS.findIndex(({ steps }) => (steps as readonly string[]).includes(id))));

/** Each day the way a player reaches it: with the days before it behind them. */
const STARTS = ((): readonly Game[] => {
  const starts = [startDay(newGame())];
  for (let day = 1; day < DAYS.length; day += 1) {
    let game = starts[day - 1] as Game;
    while (game.screen !== 'day-done') game = game.screen === 'solved' ? nextTask(game) : next(game);
    starts.push(startDay(game, day));
  }
  return starts;
})();

/** Solves tasks the shortest way until this one starts. */
function reach(id: TaskId, from?: Game): Game {
  let now = from ?? (STARTS[dayWith(id)] as Game);
  while (now.task !== id || now.screen !== 'task') {
    if (now.screen === 'day-done') throw new Error(`${id} never came`);
    now = now.screen === 'solved' ? nextTask(now) : next(now);
  }
  return now;
}

describe('every task', () => {
  test.each(each)('%s, turn %i: short texts, nothing left blank', (id, turn) => {
    const { message, goal, reply, lesson } = taskFor(id, namesFor(turn, 2));
    for (const text of [message, goal, reply, lesson]) {
      expect(text).not.toMatch(/undefined|\{|\}/);
      expect(text.match(/[.!?](\s|$)/g)?.length ?? 0, text).toBeLessThanOrEqual(2);
    }
    expect(lesson.match(/[.!?](\s|$)/g), lesson).toHaveLength(1);
  });
});

describe('patience', () => {
  test.each(DAYS.map(({ name }, i) => [name, i] as const))('no step of a written solution costs any: %s', (_name, day) => {
    for (let turn = 0; turn < 6; turn += 1) {
      let game = startDay({ ...newGame(), turn }, day);
      while (game.screen !== 'day-done') {
        for (const step of taskOf(game).solution) game = play(game, step);
        expect(game, taskOf(game).id).toMatchObject({ screen: 'solved', patience: PATIENCE });
        game = nextTask(game);
      }
    }
  });
  test('nor does staging everything and taking the extra file back out', () => {
    let game = reach('choose');
    for (const line of ['git add .', 'git restore --staged lunch-order.txt', 'git commit -m "Homepage"']) game = type(game, line);
    expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('typos, refused commands, looking and hints are free', () => {
    let game = reach('choose');
    for (const line of ['git comit', 'hello', 'git push', 'git pull', 'git commit -m "x"', 'git add nope', 'git status', 'git log', 'git diff']) game = type(game, line);
    expect(hint(hint(game)).patience).toBe(PATIENCE);
  });
  test('a command that does not help costs one, and says why', () => {
    const game = type(reach('choose'), 'git add lunch-order.txt');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, said: { text: "Now `lunch-order.txt` is staged, and we don't want that in this save. It cost Maya one coffee." } });
    expect(hint(hint(game)).said?.fix).toBe('git add homepage.html');
  });
  test('saving the wrong file puts the task back to its start', () => {
    let game = reach('choose');
    const { repo } = game;
    game = type(type(game, 'git add .'), 'git commit -m "All of it"');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, repo });
  });
  test('nothing costs any while a command is being shown', () => {
    const game = type(type(reach('commit'), 'git add lunch-order.txt'), 'git init');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE });
  });
  test('when it runs out the day starts again, with other files', () => {
    let game = reach('choose');
    for (let i = 0; i < PATIENCE; i += 1) game = type(game, 'git init');
    expect(game).toMatchObject({ screen: 'sent-home', patience: 0 });
    const again = restartDay(game);
    expect(again).toMatchObject({ screen: 'task', task: 'init', patience: PATIENCE });
    expect(Object.keys(again.repo.folder)).not.toEqual(Object.keys(startDay(newGame()).repo.folder));
  });
});

describe('practice', () => {
  test('brings back every command that was only shown once', () => {
    const order: string[] = [];
    let game = startDay(newGame());
    for (let day = 0; day < DAYS.length; day += 1) {
      while (game.screen !== 'day-done') {
        if (PRACTICE.includes(game.task)) order.push(game.task);
        game = game.screen === 'solved' ? nextTask(game) : next(game);
      }
      game = startDay(game, Math.min(day + 1, DAYS.length - 1));
    }
    for (const skill of SKILLS) expect(game.skills[skill]?.alone ?? 0, skill).toBeGreaterThan(skill === 'conflict' ? -1 : 0);
    expect([...new Set(order)]).toEqual(['practice-init', 'practice-save', 'practice-status', 'practice-diff', 'practice-branch', 'practice-merge', 'practice-log', 'practice-connect', 'practice-pull', 'practice-clone', 'practice-ask', 'practice-issue', 'practice-amend', 'practice-stash', 'practice-stash-pop', 'practice-revert', 'practice-diff-staged', 'practice-graph', 'practice-show', 'practice-fetch', 'practice-rebase', 'practice-force', 'practice-cherry-pick', 'practice-reset-hard', 'practice-blame', 'practice-reflog']);
  });
  const second = (game: Game): TaskId => nextTask(next(game)).task;
  test('starts with the oldest command, then the ones never used alone', () => {
    expect(reach('practice-init').step).toBe(2);
    expect(reach('practice-save').step).toBe(5);
  });
  test('a command that needed the answer comes back sooner, after two other tasks', () => {
    let game = reach('practice-init');
    game = type(hint(hint(game)), 'git init');
    expect(game.skills.init?.shaky).toBe(1);
    game = reach('commit', nextTask(game));
    expect(second(game)).toBe('practice-save');
    expect(second(reach('diff', game))).toBe('practice-status');
    expect(second(reach('restore', game))).toBe('practice-init');
  });
});

describe('hints', () => {
  test('first name the command, then give the whole line', () => {
    const game = reach('choose');
    expect(hint(game).said?.text).toContain('`git add`');
    expect(hint(game).said?.fix).toBeUndefined();
    expect(hint(hint(game)).said?.fix).toBe('git add homepage.html');
  });
  test('say which line to keep', () => {
    const game = type(reach('conflict'), 'git merge new-slogan');
    expect(hint(hint(game)).said?.text).toBe('Tap "Drink more, leaf more".');
  });
  test('the words to tap always hold the one that is needed', () => {
    for (const { name } of DAYS) {
      let game = startDay(newGame(), DAYS.findIndex((day) => day.name === name));
      while (game.screen !== 'day-done') {
        const words = offered(game);
        for (const skill of taskOf(game).uses) if (isTyped(skill)) expect(words, taskOf(game).id).toContain(skill);
        expect(words.length).toBeLessThanOrEqual(Math.max(5, taskOf(game).uses.filter(isTyped).length));
        for (const word of words) expect(known(game)).toContain(word);
        game = game.screen === 'solved' ? nextTask(game) : next(game);
      }
    }
  });
  test('lead to the goal from wherever the player has wandered', () => {
    const early = ['git init', 'git add .', 'git add lunch-order.txt', 'git add homepage.html', 'git restore --staged .', 'git restore --staged lunch-order.txt', 'git restore .', 'git commit -m "x"', 'git status'];
    const late = [...early.slice(1), 'git add slogan.txt', 'git switch main', 'git switch new-slogan', 'git switch pricing', 'git switch -c pricing', 'git switch -c extra', 'git merge new-slogan', 'git merge pricing', 'git merge main', 'git merge --abort'];
    const third = [...early.slice(1), 'git switch main', 'git switch -c fix-1', 'git switch fix-1', 'git push', 'git push -u origin main', 'git push -u origin fix-1', 'git push -u origin fix-signup', 'git push origin main', 'git pull', 'git add .', 'git merge fix-1', 'git merge fix-signup', 'git merge main', 'git merge night-alarm', `git remote add origin ${urlOf('plant-app')}`];
    const later = ['git stash', 'git stash pop', 'git commit --amend -m "x"', 'git revert HEAD', 'git reset --soft HEAD~1', 'git reset', 'git switch main', 'git switch -c extra', 'git add .', 'git commit -m "x"', 'git push', 'git pull', 'git fetch', 'git tag v9', 'git branch -d main', 'git merge main', 'git rebase main', 'git push --force-with-lease', 'git reset --hard HEAD~1', 'git reset --hard HEAD@{1}', 'git bisect start', 'git bisect good', 'git bisect bad', 'git bisect start HEAD v1.0', 'git restore --staged .', 'git rebase -i HEAD~2'];
    const places: readonly (readonly [TaskId, readonly string[]])[] = [...(['push', 'pull', 'push-branch', 'review', 'merge-pull', 'launch', 'practice-connect', 'practice-ask'] as const).map((id) => [id, third] as const), ...(['stash-pop', 'revert', 'day-four-end', 'practice-stash', 'day-five-end', 'rebase', 'squash', 'day-six-end', 'rescue', 'bisect', 'day-seven-end'] as const).map((id) => [id, later] as const), ['choose', early], ['practice-save', early], ['unstage', early], ['day-one-end', early], ['merge', late], ['conflict', late], ['day-two-end', late], ['practice-merge', late]];
    let random = 7;
    const roll = (sides: number): number => (random = (random * 48271) % 2147483647) % sides;
    const slow: string[] = [];
    // The time this test uses itself. What else the computer is doing doesn't count.
    const spent = (): number => process.cpuUsage().user / 1000;
    for (const [id, lines] of places) {
      const start = reach(id);
      for (let round = 0; round < 15; round += 1) {
        let game = start;
        for (let i = 0; i < 4 && game.screen === 'task'; i += 1) {
          const file = Object.keys(game.repo.merging?.files ?? {})[0];
          const [from, line] = [spent(), lines[roll(lines.length)] ?? ''];
          game = file !== undefined && roll(3) === 0 ? keep(game, { file, keep: roll(2) === 0 ? 'ours' : 'theirs' }) : type(game, line);
          if (spent() - from > 400) slow.push(`${id}: ${line} took ${Math.round(spent() - from)} ms`);
        }
        const left = game.patience;
        for (let i = 0; i < 8 && game.screen === 'task'; i += 1) game = next(game);
        expect(game, id).toMatchObject({ screen: 'solved', patience: left });
      }
    }
    expect(slow).toEqual([]);
  });
});

describe('a conflict', () => {
  test('is explained step by step the first time, and costs nothing', () => {
    let game = type(reach('conflict'), 'git merge new-slogan');
    expect(game.said?.text).toContain('Tap the line Maya picked.');
    game = keep(game, { file: 'slogan.txt', keep: 'ours' });
    expect(game.said?.text).toContain('Tap the line Maya picked.');
    game = keep(game, { file: 'slogan.txt', keep: 'theirs' });
    expect(game.said?.fix).toBeUndefined();
    expect(hint(hint(game)).said).toMatchObject({ fix: 'git add slogan.txt' });
    game = type(game, 'git add slogan.txt');
    expect(hint(hint(game)).said).toMatchObject({ fix: 'git commit -m "Merge slogan"' });
    expect(type(game, 'git commit -m "Merged"')).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('saved with the wrong line starts over', () => {
    let game = type(reach('conflict'), 'git merge new-slogan');
    game = type(keep(game, { file: 'slogan.txt', keep: 'ours' }), 'git add slogan.txt');
    game = type(game, 'git commit -m "Oops"');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE, repo: { merging: null }, said: { text: 'That saved the wrong line. I put the files back, so try again.' } });
  });
});

describe('Day 2', () => {
  test('saving straight on main instead of the new branch does not count', () => {
    const game = type(type(reach('day-two-end'), 'git add pricing.html'), 'git commit -m "Add pricing page"');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE - 1, said: { text: 'That saved it on `main`, the wrong branch. I put the files back, and it cost one coffee.' } });
  });
  test('losing patience starts Day 2 again, not Day 1', () => {
    let game = reach('day-two-end');
    for (let i = 0; i < PATIENCE; i += 1) game = type(game, 'git init');
    expect(restartDay(game)).toMatchObject({ day: 1, task: 'branch', screen: 'task', patience: PATIENCE });
  });
});

describe('Day 3', () => {
  const APP = urlOf('plant-app');
  const site = (game: Game) => siteAt(game.repo.online, APP)?.[1];
  test('opens with a word about GitHub, but only the first time', () => {
    const game = openDay(STARTS[1] as Game, 2);
    expect(game).toMatchObject({ screen: 'day-intro', day: 2, task: 'new-repo' });
    expect(load(save(game)).screen).toBe('day-intro');
    expect(startDay(game).screen).toBe('task');
    expect(openDay(game, 4).screen).toBe('task');
  });
  test('any name will do for a repository, and spaces turn into dashes', () => {
    const game = click(reach('new-repo'), { act: 'new-repo', name: ' My plant app! ' });
    expect(game.screen).toBe('solved');
    expect(Object.keys(game.repo.online)).toEqual([urlOf('My-plant-app')]);
  });
  test('a wrong address is not a connection', () => {
    expect(type(reach('remote'), 'git remote add origin https://github.example/team/nope.git')).toMatchObject({ screen: 'task', patience: PATIENCE, repo: { origin: null }, said: { text: 'GitHub has no repository at that address. I put the files back, so try again.' } });
  });
  test('the address also works without its ending, and other ways to push count too', () => {
    expect(type(reach('remote'), 'git remote add origin https://github.example/team/plant-app').screen).toBe('solved');
    for (const line of ['git push origin main', 'git push --set-upstream origin main', 'git push origin main -u']) expect(type(reach('push'), line).screen, line).toBe('solved');
  });
  test('git push on a new branch says what to type, and is free', () => {
    expect(type(reach('push-branch'), 'git push')).toMatchObject({ patience: PATIENCE, said: { fix: 'git push -u origin fix-signup' } });
  });
  test('a push of the wrong branch costs a coffee', () => {
    expect(type(reach('push-branch'), 'git push origin main')).toMatchObject({ patience: PATIENCE - 1, said: { text: 'GitHub already has all of that. It cost Maya one coffee.' } });
  });
  test('the open pull request gets the new commit by itself, and cannot be merged before', () => {
    let game = reach('review');
    expect(click(game, { act: 'merge-pull', url: APP, number: 1 })).toMatchObject({ screen: 'task', repo: game.repo, patience: PATIENCE });
    for (const line of ['git add .', 'git commit -m "x"', 'git push']) game = type(game, line);
    expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
    expect(site(game)?.pulls).toHaveLength(1);
  });
  test('after merging on GitHub, Priya says what the computer still needs', () => {
    let game = click(reach('merge-pull'), { act: 'merge-pull', url: APP, number: 1 });
    expect(game).toMatchObject({ screen: 'task', said: { text: expect.stringContaining('Go to `main` first.') as string } });
    expect(game.said?.fix).toBeUndefined();
    game = type(game, 'git switch main');
    expect(hint(hint(game))).toMatchObject({ screen: 'task', said: { fix: 'git pull' } });
    expect(type(game, 'git pull').screen).toBe('solved');
  });
  test('launch: a pull request without "Fixes #1" is taken back, and merging the right one closes the issue', () => {
    let game = reach('launch');
    for (const line of ['git switch -c alarm', 'git add .', 'git commit -m "Fix it"', 'git push -u origin alarm']) game = type(game, line);
    const before = game.repo;
    const ask = { act: 'open-pull', url: APP, branch: 'alarm', title: 'Fix it' } as const;
    game = click(game, ask);
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE, repo: before, said: { text: 'Write `Fixes #1` in the description, so the issue closes by itself.' } });
    game = click(game, { ...ask, body: 'This fixes #1, finally' });
    expect(site(game)?.issues[0]?.open).toBe(true);
    game = click(game, { act: 'merge-pull', url: APP, number: 2 });
    expect(site(game)?.issues[0]?.open).toBe(false);
    expect(type(type(game, 'git switch main'), 'git pull')).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('launch: an extra issue on the way does no harm', () => {
    let game = click(reach('launch'), { act: 'open-issue', url: APP, title: 'Something else' });
    while (game.screen === 'task') game = next(game);
    expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('hints spell out the clicks', () => {
    expect(hint(reach('new-repo')).said?.text).toContain('**New repository**');
    expect(hint(hint(reach('launch', { ...(STARTS[2] as Game) }))).said?.fix).toBe('git switch -c fix-1');
    expect(hint(hint(reach('open-pull'))).said?.text).toContain('**Create pull request**');
  });
  test('a reload brings GitHub back too', () => {
    const game = reach('merge-pull');
    expect(load(save(game)).repo).toEqual(game.repo);
  });
  test('a game saved before Day 3 existed goes on where it was', () => {
    const old = JSON.parse(save(reach('merge'))) as { repo: Record<string, unknown> };
    for (const key of ['origin', 'tracking', 'upstream', 'online']) delete old.repo[key];
    expect(load(JSON.stringify(old))).toMatchObject({ screen: 'task', day: 1, task: 'merge', repo: { origin: null, online: {} } });
  });
});

describe('saving', () => {
  test('a reload in the middle of a merge brings everything back', () => {
    const merging = type(reach('conflict'), 'git merge new-slogan');
    expect(load(save(merging)).repo).toEqual(merging.repo);
  });
  test('a reload brings everything back', () => {
    const game = type(type(reach('choose'), 'git add .'), 'git init');
    expect(load(save(game))).toEqual({ ...game, shown: null, beat: 0 });
  });
  test.each([null, '', '{', '[]', '{"version":1}', '{"version":2}'])('a broken save starts fresh: %s', (text) => expect(load(text)).toEqual(newGame()));
  test('someone who finished the first five tasks goes on with the sixth', () => {
    const old = { version: 1, screen: 'finished', turn: 3, step: 6, skills: { add: { shaky: 1, alone: 2 } } };
    expect(load(JSON.stringify(old))).toMatchObject({ screen: 'task', day: 0, turn: 3, task: 'diff', patience: PATIENCE, skills: old.skills });
  });
  test('so does one with a broken part', () => {
    const good = JSON.parse(save(startDay(newGame()))) as Record<string, unknown>;
    for (const key of ['screen', 'day', 'turn', 'step', 'task', 'repo', 'patience', 'hints', 'stumbled', 'skills']) expect(load(JSON.stringify({ ...good, [key]: 'no' })), key).toEqual(newGame());
  });
});

test('files are never changed in place', () => {
  const repo = write(emptyFolder, { a: '1' });
  run(run(repo, 'git init').repo, 'git add a');
  expect(repo).toEqual({ ...emptyFolder, folder: { a: '1' } });
});

describe('Days 4 to 7', () => {
  test('their commands stay out of the way before their day', () => {
    for (const line of ['git stash', 'git reset --hard HEAD', 'git commit --amend -m "x"', 'git log --graph --oneline', 'git rebase main', 'git bisect start']) {
      const game = reach('choose');
      expect(type(game, line), line).toMatchObject({ repo: game.repo, patience: PATIENCE, said: { text: "That's a real Git command, but you don't need it here." } });
    }
    // The words may still be part of a message.
    expect(type(type(reach('choose'), 'git add homepage.html'), 'git commit -m "try --amend later"').screen).toBe('solved');
  });
  test('a player who knows the basics starts at Day 4, without practice for beginners', () => {
    for (const { day } of LEVELS.slice(1)) {
      let game = skipTo(newGame(), day);
      expect(game).toMatchObject({ day, screen: 'day-intro', patience: PATIENCE });
      expect(learned(game)).toContain('push');
      game = startDay(game);
      while (game.screen !== 'day-done') {
        if (PRACTICE.includes(game.task)) expect(PRACTICE.indexOf(game.task), game.task).toBeGreaterThan(PRACTICE.indexOf('practice-issue'));
        game = game.screen === 'solved' ? nextTask(game) : next(game);
      }
    }
  });
  test('a message that is still wrong costs nothing while amending is new', () => {
    expect(type(reach('amend'), 'git commit --amend -m "Oops"')).toMatchObject({ screen: 'task', patience: PATIENCE, said: { text: expect.stringContaining('not the way we need it') as string } });
    expect(type(reach('amend'), 'git commit --amend -m "add LOGIN page"').screen).toBe('solved');
  });
  test('an undo without a new commit does not count after a push', () => {
    const game = type(reach('revert'), 'git reset --soft HEAD~1');
    expect(game).toMatchObject({ screen: 'task', patience: PATIENCE, said: { text: 'That took away a commit, but not the way we need it.' } });
  });
  test('a pull is too much when only the news is wanted', () => {
    expect(type(reach('fetch'), 'git pull')).toMatchObject({ screen: 'task', said: { text: expect.stringContaining('I put the files back') as string } });
  });
  test('the list of commits: what stays the same, what joins, and a reload while it is open', () => {
    let game = type(reach('squash'), 'git rebase -i HEAD~3');
    expect(game.said?.text).toContain('Tap `pick`');
    expect(load(save(game)).repo).toEqual(game.repo);
    expect(type(game, 'git status').said?.text).toContain('Save and close');
    expect(edit(game, { list: ['pick', 'pick', 'pick'] })).toMatchObject({ screen: 'task', repo: { list: null }, said: { text: expect.stringContaining('Nothing changed') as string } });
    game = edit(game, { list: ['pick', 'squash', 'squash'] });
    expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('joining them another way counts too', () => {
    expect(type(type(reach('squash'), 'git reset --soft HEAD~3'), 'git commit -m "Add it"')).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('a rewritten branch needs more than a normal push, and Git says why', () => {
    const game = reach('force');
    expect(type(game, 'git push')).toMatchObject({ patience: PATIENCE, repo: game.repo, said: { text: expect.stringContaining('You changed commits that GitHub already has') as string } });
    expect(type(game, 'git push --force').said?.fix).toBe('git push --force-with-lease');
    expect(type(game, 'git push --force-with-lease').screen).toBe('solved');
  });
  test('a lost commit can come back in more than one way', () => {
    const id = String(nextStep(reach('rescue'))).split(' ').at(-1) ?? '';
    for (const line of ['git reset --hard HEAD@{1}', `git reset --hard ${id}`, `git switch -c rescue ${id}`]) expect(type(reach('rescue'), line).screen, line).toBe('solved');
  });
  test('the search: started in small steps, a wrong answer, and what the app does', () => {
    let game = reach('bisect');
    for (const line of ['git bisect start', 'git bisect bad', 'git bisect good v1.0']) {
      game = type(game, line);
      expect(game.said?.text, line).not.toContain('wrong');
    }
    const answer = String(nextStep(game));
    const lie = type(game, answer.endsWith('bad') ? 'git bisect good' : 'git bisect bad');
    expect(lie.said?.text).toMatch(/(works|is broken) here, so that sent the search the wrong way/);
    while (game.screen === 'task') game = next(game);
    expect(game).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('a game saved before Day 4 existed goes on where it was', () => {
    const old = JSON.parse(save(reach('pull'))) as { repo: Record<string, unknown> };
    for (const key of ['tags', 'stash', 'reflog', 'list', 'bisect', 'loose', 'found']) delete old.repo[key];
    expect(load(JSON.stringify(old))).toMatchObject({ screen: 'task', day: 2, task: 'pull', repo: { stash: [], bisect: null } });
  });
});

describe('what a review found', () => {
  const lines = (game: Game, ...typed: readonly string[]): Game => typed.reduce(type, game);
  test('picking the wrong file before the first commit puts the files back, and hints never say to save it', () => {
    const game = reach('add');
    for (const line of ['git add lunch-order.txt', 'git add .']) {
      const wrong = type(game, line);
      expect(wrong, line).toMatchObject({ screen: 'task', patience: PATIENCE, repo: game.repo, said: { text: expect.stringContaining('I put the files back') as string } });
      expect(hint(hint(wrong)).said?.fix).toBe(`git add ${taskOf(game).wanted[0] ?? ''}`);
    }
  });
  test('someone who needs every answer on Days 1 to 3 still practises what is new later', () => {
    let game = startDay(newGame());
    const later: (readonly [number, TaskId])[] = [];
    for (let day = 0; day < DAYS.length; day += 1) {
      if (day > 0) game = startDay(game, day);
      let last = -1;
      while (game.screen !== 'day-done') {
        if (game.screen === 'solved') { game = nextTask(game); continue; }
        if (PRACTICE.includes(game.task) && game.step !== last) later.push([day, game.task]);
        last = game.step;
        game = next(day < 3 ? hint(hint(game)) : game);
      }
    }
    later.forEach(([, id], i) => expect(later.slice(i + 1, i + 3).map(([, other]) => other), id).not.toContain(id));
    for (const day of [3, 4, 5, 6]) {
      const today = DAYS[day]?.steps ?? [];
      const own = later.filter(([when, id]) => when === day && taskFor(id, namesFor(0)).uses.some((skill) => today.some((step) => step !== 'practice' && taskFor(step, namesFor(0)).teaches === skill)));
      expect(own.length, `Day ${day + 1}`).toBeGreaterThanOrEqual(2);
    }
  });
  test('after a typo, only commands the player has met are suggested', () => {
    const game = reach('choose');
    expect(type(game, 'git watch').said?.fix).toBeUndefined();
    expect(type(game, 'GIT ADD homepage.html').said?.fix).toBe('git add homepage.html');
    expect(type(reach('switch'), 'git swich main').said?.fix).toBe('git switch main');
  });
  test('a reload keeps what was said and the choices in the list', () => {
    let game = type(reach('conflict'), 'git merge new-slogan');
    expect(load(save(game)).said).toEqual(game.said);
    game = hint(reach('squash'));
    expect(load(save(game)).said).toEqual(game.said);
    game = type(game, 'git rebase -i HEAD~3');
    const [first = '', second = ''] = game.repo.list?.commits ?? [];
    expect(flip(game, first)).toBe(game);
    game = flip(game, second);
    expect(load(save(game)).joins).toEqual([second]);
    expect(flip(game, second).joins).toEqual([]);
  });
  test('a save with a broken message, or with commits in a circle, starts fresh', () => {
    const good = JSON.parse(save(type(reach('conflict'), 'git merge new-slogan'))) as Record<string, unknown> & { repo: { commits: { id: string; parents: string[] }[] } };
    for (const said of [{ who: 'bob', mood: 'calm', text: 'x' }, { who: 'priya', mood: 'calm', text: 4 }, 'no']) expect(load(JSON.stringify({ ...good, said }))).toEqual(newGame());
    expect(load(JSON.stringify({ ...good, joins: [3] }))).toEqual(newGame());
    expect(load(JSON.stringify({ ...good, recent: ['nope'] }))).toEqual(newGame());
    const commits = good.repo.commits.map((commit, i, all) => (i === 0 ? { ...commit, parents: [all.at(-1)?.id ?? ''] } : commit));
    expect(load(JSON.stringify({ ...good, repo: { ...good.repo, commits } }))).toEqual(newGame());
  });
  test('a game saved while Day 1 had one more practice task goes on with its last task', () => {
    const { recent: _recent, joins: _joins, ...end } = JSON.parse(save(reach('day-one-end'))) as Record<string, unknown>;
    expect(load(JSON.stringify({ ...end, step: 14 }))).toMatchObject({ day: 0, step: 13, task: 'day-one-end', screen: 'task' });
    expect(load(JSON.stringify({ ...end, step: 13, task: 'practice-log', repo: reach('practice-status').repo }))).toMatchObject({ day: 0, step: 13, task: 'day-one-end', screen: 'task', repo: reach('day-one-end').repo });
  });
  test('looking at the wrong thing does not count, and costs nothing', () => {
    for (const [id, wrong, right] of [['blame', 'git blame homepage.html', 'git blame fern.html'], ['show', 'git show HEAD~1', 'git show HEAD'], ['diff-staged', 'git diff --staged homepage.html', 'git diff --cached shop.html']] as const) {
      const game = type(reach(id), wrong);
      expect(game, wrong).toMatchObject({ screen: 'task', patience: PATIENCE, said: { text: "That's the right command, but it showed something else. Look at the goal again." } });
      expect(type(game, right).screen, right).toBe('solved');
    }
  });
  test('changing the file on a task that only looks puts it back, so the task can still be solved', () => {
    for (const [id, coffee] of [['diff', 0], ['practice-diff', 1]] as const) {
      const game = reach(id);
      const page = Object.keys(game.repo.folder)[0] ?? '';
      for (const wrong of [`git restore ${page}`, `git add ${page}`, 'git add .']) {
        const after = type(game, wrong);
        expect(after, `${id}: ${wrong}`).toMatchObject({ screen: 'task', patience: PATIENCE - coffee, repo: game.repo, said: { text: expect.stringContaining('I put the files back') as string } });
        expect(type(after, 'git diff').screen, `${id}: ${wrong}, then git diff`).toBe('solved');
      }
    }
  });
  test('on every task of a day that only looks, its answer still works after a command that changed something', () => {
    const looks = NEW.filter((id) => taskFor(id, namesFor(0)).look !== undefined);
    expect(looks.length).toBeGreaterThan(0);
    for (const id of looks) {
      const game = reach(id);
      let tried = 0;
      for (const wrong of ['git add .', 'git commit -m "Oops"', 'git switch -c oops']) {
        const after = type(game, wrong);
        if (after.shown?.kind !== 'done') continue;
        tried += 1;
        expect(after.repo, `${id}: ${wrong}`).toEqual(game.repo);
        expect(taskOf(after).solution.reduce(play, after).screen, `${id}: ${wrong}, then the answer`).toBe('solved');
      }
      expect(tried, `${id}: no command got as far as running`).toBeGreaterThan(0);
    }
  });
  test('on a task that only looks, other looks, refused commands and commands that change nothing never put the files back', () => {
    for (const [id, coffee] of [['diff', 0], ['practice-diff', 1]] as const) {
      const game = reach(id);
      for (const look of ['git status', 'git log']) {
        const after = type(game, look);
        expect(after, `${id}: ${look}`).toMatchObject({ screen: 'task', patience: PATIENCE, repo: game.repo, said: null });
        expect(type(after, 'git diff').screen, `${id}: ${look}, then git diff`).toBe('solved');
      }
      for (const refused of ['git commit -m "x"', 'git push', 'git rm nope.html']) {
        const after = type(game, refused);
        expect(after.shown?.kind, `${id}: ${refused}`).toBe('refused');
        expect(after, `${id}: ${refused}`).toMatchObject({ screen: 'task', patience: PATIENCE, repo: game.repo });
        expect(after.said?.text ?? '', `${id}: ${refused}`).not.toContain('I put the files back');
      }
      // `git init` again, or a switch to the branch we are on, is a real command that changes nothing.
      for (const idle of ['git init', 'git switch main']) {
        const after = type(game, idle);
        expect(after, `${id}: ${idle}`).toMatchObject({ screen: 'task', patience: PATIENCE - coffee, repo: { folder: game.repo.folder, staged: game.repo.staged } });
        expect(after.said?.text, `${id}: ${idle}`).toBe(`That's a real command, but this time we only need a look.${coffee ? ' It cost Maya one coffee.' : ''}`);
        expect(type(after, 'git diff').screen, `${id}: ${idle}, then git diff`).toBe('solved');
      }
    }
    // Nothing to stage on a clean folder, so nothing to put back.
    const log = type(reach('log'), 'git add .');
    expect(log).toMatchObject({ screen: 'task', said: { text: "That's a real command, but this time we only need a look." } });
    expect(type(log, 'git log').screen).toBe('solved');
  });
  test('each wrong change on a task that only looks costs one more coffee and puts the files back again', () => {
    const game = reach('practice-diff');
    const page = Object.keys(game.repo.folder)[0] ?? '';
    let now = game;
    for (const [i, wrong] of ['git add .', 'git branch oops', 'git switch -c other', `git restore ${page}`].entries()) {
      now = type(now, wrong);
      expect(now, wrong).toMatchObject({ screen: 'task', patience: PATIENCE - i - 1, hints: 0, repo: game.repo, said: { text: "That's a real command, but this time we only need a look. I put the files back, and it cost one coffee." } });
    }
    expect(hint(hint(now)).said?.fix).toBe('git diff');
    expect(type(now, 'git diff')).toMatchObject({ screen: 'solved', patience: PATIENCE - 4 });
  });
  test('the last coffee spent on a change during a task that only looks still sends the player home', () => {
    for (const wrong of ['git add .', 'git init']) {
      const after = type({ ...reach('practice-diff'), patience: 1 }, wrong);
      expect(after, wrong).toMatchObject({ screen: 'sent-home', patience: 0 });
    }
  });
  test('every practice task that only looks, on every turn, can still be solved after a command that changed something', () => {
    const dayOfLook: Partial<Record<TaskId, number>> = { 'practice-status': 0, 'practice-diff': 0, 'practice-log': 0, 'practice-diff-staged': 4, 'practice-graph': 4, 'practice-show': 4, 'practice-blame': 6, 'practice-reflog': 6 };
    const looks = PRACTICE.filter((id) => taskFor(id, namesFor(0)).look !== undefined);
    expect([...looks].sort()).toEqual(Object.keys(dayOfLook).sort());
    for (const id of looks) {
      for (let turn = 0; turn < 6; turn += 1) {
        const day = STARTS[dayOfLook[id] ?? 0] as Game;
        const placed: Game = { ...day, turn, task: id, screen: 'task' };
        const game: Game = { ...placed, repo: begin(taskOf(placed).start) };
        let reset = 0;
        for (const wrong of ['git add .', 'git commit -m "Oops"', 'git switch -c oops', 'git stash', 'git restore --staged .', 'git reset --hard HEAD~1']) {
          const after = type(game, wrong);
          if (after.shown?.kind !== 'done') continue;
          const back = after.said?.text.includes('I put the files back') ?? false;
          if (back) reset += 1;
          expect(after.patience, `${id}, turn ${turn}: ${wrong}`).toBe(PATIENCE - 1);
          if (back) expect(after.repo, `${id}, turn ${turn}: ${wrong}`).toEqual(game.repo);
          else expect(keyOf(after.repo), `${id}, turn ${turn}: ${wrong}`).toBe(keyOf(game.repo));
          expect(taskOf(after).solution.reduce(play, after).screen, `${id}, turn ${turn}: ${wrong}, then the answer`).toBe('solved');
        }
        expect(reset, `${id}, turn ${turn}`).toBeGreaterThan(0);
      }
    }
  });
  test('longer ways that are right cost no coffee', () => {
    const soft = reach('practice-reset-soft', startDay({ ...newGame(), skills: { 'reset-soft': { shaky: 3, alone: 0 } } }, 3));
    expect(lines(soft, 'git reset --soft HEAD~1', 'git reset --soft HEAD~1')).toMatchObject({ screen: 'solved', patience: PATIENCE });
    expect(lines(soft, 'git reset HEAD~2', 'git add .')).toMatchObject({ screen: 'solved', patience: PATIENCE });
    const squash = reach('practice-squash', startDay({ ...newGame(), skills: { ...reach('rebase').skills, squash: { shaky: 3, alone: 0 } } }, 5));
    expect(lines(squash, 'git reset --soft HEAD~1', 'git commit --amend -m "Add page"')).toMatchObject({ screen: 'solved', patience: PATIENCE });
    expect(lines(squash, 'git reset --soft HEAD~2', 'git commit -m "Add page"')).toMatchObject({ screen: 'solved', patience: PATIENCE });
  });
  test('a branch on top of main has to keep what is on main', () => {
    const game = lines(reach('rebase'), 'git reset --soft main', 'git commit -m "Mine"');
    expect(game.screen).toBe('task');
    expect(lines(reach('rebase'), 'git rebase main').screen).toBe('solved');
  });
  test('throwing away a pushed commit instead of undoing it puts the files back', () => {
    const start = reach('practice-revert', startDay({ ...newGame(), skills: { revert: { shaky: 3, alone: 0 } } }, 3));
    // On Day 7 the player knows how.
    const game = lines({ ...start, day: 6 }, 'git reset --hard HEAD~1', 'git push --force-with-lease');
    expect(game).toMatchObject({ screen: 'task', repo: start.repo, said: { text: expect.stringContaining('I put the files back') as string } });
    expect(hint(hint(game)).said?.fix).toBe('git revert --no-edit HEAD');
  });
  test('where Priya names the next step, its button comes first', () => {
    const game = keep(type(reach('conflict'), 'git merge new-slogan'), { file: 'slogan.txt', keep: 'theirs' });
    expect(game.said?.text).toContain('`git add`');
    expect(offered(game)[0]).toBe('add');
  });
});
