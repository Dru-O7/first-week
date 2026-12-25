import { CONTENT, MODE_TEXT, suggestMessage } from '../content/index';
import { MAX_LINE, dispatch, preview, quoteWords, startRun, tokenize } from '../game/index';
import type { Action, EnemyId, GameEvent, Mode, RunStart, RunState } from '../game/index';
import { NEW_PROFILE, SAVE_VERSION, decodeProfile, decodeRun, encodeRun } from './codec';
import type { Profile, SavedRun } from './codec';
import { cuesFor } from './cues';
import { dailySeed, dateOf, startFor } from './daily';
import { hintFor } from './duck';
import type { Hint } from './duck';
import { describeEvents } from './log';
import type { LogEntry, NewEntry } from './log';
import { completions, repoOf, stagedIn } from './lookups';
import type { Completion } from './lookups';
import type { Ports } from './ports';
import { fightScene, runView } from './view';
import type { RunView, Scene } from './view';

const RUN_KEY = 'detached-head/run';
const BACKUP_KEY = 'detached-head/run-backup';
const PROFILE_KEY = 'detached-head/profile';
const PROFILE_BACKUP_KEY = 'detached-head/profile-backup';
const SEED = /^[A-Z0-9-]{1,16}$/;
const MAX_LOG = 200;
const LOSSES_BEFORE_PRACTICE = 2;

export interface DuckView {
  readonly text: string;
  readonly command: string | null; // shown as a button on the last step
  readonly canAsk: boolean;
}

export interface AppView {
  readonly screen: 'starting' | 'title' | 'run' | 'elsewhere';
  readonly mode: Mode;
  readonly textView: boolean;
  readonly notice: string | null;
  readonly run: RunView | null;
  readonly saved: { readonly act: number; readonly room: number; readonly hp: number } | null; // a run to go back to
  readonly stars: number; // banked over every run
  readonly sound: boolean;
  readonly today: string; // the date of the daily run, in UTC
  readonly update: boolean; // a newer version is ready
  readonly practice: { readonly enemy: EnemyId; readonly name: string } | null; // an enemy that keeps winning
  readonly log: readonly LogEntry[];
  readonly duck: DuckView;
  readonly ghost: string | null;
  readonly askMessage: { readonly suggestion: string } | null;
  /** Goes up with every action. `events` and `finale` belong to that action. */
  readonly beat: number;
  readonly events: readonly GameEvent[];
  readonly finale: Scene | null; // the fight that was just won
}

export interface Price {
  readonly label: string;
  readonly affordable: boolean;
}

/** Commands are counted by kind, so `git add fire/` and `git add guard/` teach the same thing. */
function kindOf(line: string): string {
  const tokens = tokenize(line);
  const [git = '', name = '', option = ''] = (tokens.ok ? tokens.commands[0] : undefined) ?? [];
  if (git !== 'git') return git;
  if (name === 'add') return option === '.' ? 'add .' : 'add path';
  return ['--staged', '-am', '--amend', '--abort', 'pop'].includes(option) ? `${name} ${option}` : name;
}

export class App {
  #view: AppView;
  #run: RunState | null = null;
  #commands: readonly string[] = [];
  #log: readonly LogEntry[] = [];
  #nextLog = 1;
  #profile: Profile = NEW_PROFILE;
  #duckLevel = 0;
  #idle = false;
  #hint: Hint | null = null;
  #screen: AppView['screen'] = 'starting';
  #notice: string | null = null;
  #askWords: readonly string[] | null = null;
  #beat = 0;
  #events: readonly GameEvent[] = [];
  #finale: Scene | null = null;
  #update = false;
  readonly #listeners = new Set<(view: AppView) => void>();

  constructor(readonly ports: Ports) {
    this.#view = this.#build();
  }

  get view(): AppView {
    return this.#view;
  }

  subscribe(listener: (view: AppView) => void): () => void {
    this.#listeners.add(listener);
    listener(this.#view);
    return () => this.#listeners.delete(listener);
  }

  async start(): Promise<void> {
    if (!(await this.ports.lock.acquire())) {
      this.#screen = 'elsewhere';
      this.#publish();
      return;
    }
    this.ports.updates.watch(() => {
      this.#update = true;
      this.#publish();
    });
    this.#loadProfile();
    this.#loadRun();
    this.#screen = 'title';
    this.#publish();
  }

  #loadProfile(): void {
    const text = this.ports.storage.read(PROFILE_KEY);
    if (text === null) return;
    const profile = decodeProfile(text);
    if (profile) {
      this.#profile = profile;
      return;
    }
    this.ports.storage.write(PROFILE_BACKUP_KEY, text);
    this.#notice = "Your profile couldn't be read, so it was set aside. The game starts fresh.";
  }

  #loadRun(): void {
    const text = this.ports.storage.read(RUN_KEY);
    if (text === null) return;
    const saved = decodeRun(text);
    if (saved) {
      this.#run = saved.state;
      this.#commands = saved.commands;
      return;
    }
    this.ports.storage.write(BACKUP_KEY, text);
    this.ports.storage.write(RUN_KEY, null);
    this.#notice = "Your saved run couldn't be read, so it was set aside. You can start a new one.";
  }

  // ---- What the player can do ----

  /** Enter, or the Run button. Empty input runs the ghost text. */
  submit(text: string): void {
    const line = text.trim() === '' ? (this.#view.ghost ?? '') : text.trim();
    if (line === '' || this.#screen === 'elsewhere' || this.#screen === 'starting') return;
    if (this.#screen === 'title') this.#submitTitle(line);
    else if (this.#isOver() && /^(git )?init$/.test(line)) this.newRun();
    else if (/^(git )?(help|--help)$/.test(line)) this.askDuck();
    else if (!this.#asksForMessage(line)) this.#act({ type: 'line', text: line }, line);
  }

  #submitTitle(line: string): void {
    const words = tokenize(line);
    const plain = words.ok ? (words.commands[0] ?? []).join(' ').replace(/^git /, '') : '';
    if (plain === 'init') this.newRun();
    else if (this.#canResume() && /^(switch|checkout) -$/.test(plain)) this.resume();
    else {
      this.#notice = 'There is no repository here yet. `git init` makes one.';
      this.#publish();
    }
  }

  newRun(): void {
    const { metSlime, learned, stars } = this.#profile;
    this.#begin({ firstRun: !metSlime, learned, stars, practice: null });
  }

  /** Today's dungeon. It's the same for everyone, whatever they have unlocked. */
  dailyRun(): void {
    const { metSlime, learned, stars } = this.#profile;
    this.#begin({ firstRun: !metSlime, learned, stars, practice: null }, dailySeed(this.ports.clock.now()));
  }

  /** The lessons for an enemy that keeps winning, without the fight. */
  practise(): void {
    const { practice } = this.#view;
    const { learned, stars } = this.#profile;
    if (practice) this.#begin({ firstRun: false, learned, stars, practice: practice.enemy });
  }

  #begin(start: RunStart, wanted: string | null = this.ports.seeds.requested()): void {
    const seed = wanted !== null && SEED.test(wanted) ? wanted : this.ports.seeds.random();
    const { state, events } = startRun(CONTENT, seed, this.#profile.mode, startFor(seed, start));
    this.#commands = [];
    this.#log = [];
    this.#notice = null;
    this.#screen = 'run';
    this.#add([{ prompt: '$', line: 'git init', output: ['Initialized empty Git repository in /dungeon/.git/'], tone: 'ok', help: null }]);
    if (start.practice !== null) this.#add(describeEvents(state, events));
    this.#apply(state, events);
  }

  resume(): void {
    if (!this.#canResume()) return;
    this.#screen = 'run';
    this.#notice = null;
    if (this.#log.length === 0) this.#add([{ prompt: '', line: '', output: ['Welcome back. Everything is where you left it.'], tone: 'game', help: null }]);
    this.#beat += 1; // so the next action doesn't share these lines
    this.#events = [];
    this.#finale = null;
    this.#publish();
  }

  /** Back to the title screen. The run stays saved. */
  leave(): void {
    this.#screen = 'title';
    this.#askWords = null;
    this.#publish();
  }

  endTurn(): void {
    if (this.#screen === 'run') this.#act({ type: 'end-turn' }, 'end');
  }

  undo(): void {
    if (this.#screen === 'run') this.#act({ type: 'undo' }, null);
  }

  /** Each press goes one step further: what's coming, which command helps, then the command itself. */
  askDuck(): void {
    this.#duckLevel = Math.min(3, Math.max(this.#duckLevel, this.#duckStart()) + 1);
    this.#publish();
  }

  /** The player hasn't typed for ten seconds. */
  idle(): void {
    if (this.#idle || this.#screen !== 'run') return;
    this.#idle = true;
    this.#publish();
  }

  answerMessage(message: string | null): void {
    const words = this.#askWords;
    this.#askWords = null;
    if (words === null || message === null) this.#publish();
    else {
      const line = quoteWords([...words, '-m', message.trim()]);
      this.#act({ type: 'line', text: line }, line);
    }
  }

  setMode(mode: Mode): void {
    this.#profile = { ...this.#profile, mode };
    this.#saveProfile();
    this.#publish();
  }

  setTextView(textView: boolean): void {
    this.#profile = { ...this.#profile, textView };
    this.#saveProfile();
    this.#publish();
  }

  setSound(sound: boolean): void {
    this.#profile = { ...this.#profile, sound };
    this.#saveProfile();
    this.ports.sound.play(sound ? [{ name: 'stage', at: 0, step: 0 }] : []);
    this.#publish();
  }

  /** Switches to the new version. The title screen offers it, so it never interrupts a fight. */
  applyUpdate(): void {
    this.ports.updates.apply();
  }

  /** Everything that outlives a run, as text to paste on another device. */
  profileText(): string {
    return JSON.stringify(this.#profile);
  }

  /** Takes over a pasted profile. Returns false, and changes nothing, when it isn't one. */
  importProfile(pasted: string): boolean {
    const profile = decodeProfile(pasted.trim());
    if (!profile) return false;
    this.ports.storage.write(PROFILE_BACKUP_KEY, JSON.stringify(this.#profile));
    this.#profile = profile;
    this.#saveProfile();
    this.#publish();
    return true;
  }

  copy(text: string): Promise<boolean> {
    return this.ports.clipboard.copy(text);
  }

  complete(input: string): readonly Completion[] {
    if (this.#screen === 'title') return 'git init'.startsWith(input) ? [{ label: 'git init', text: 'git init' }] : [];
    return this.#run ? completions(this.#run, input) : [];
  }

  /** What a line would cost, without running it for real. */
  price(input: string): Price | null {
    const line = input.trim() === '' ? this.#view.ghost : input;
    if (!this.#run || this.#run.phase.kind !== 'fight' || this.#screen !== 'run' || !line || line.length > MAX_LINE) return null;
    const priced = this.#wouldAsk(line) ? `${line} -m "x"` : line;
    const { cost, blockedBy } = preview(CONTENT, this.#run, priced);
    if (blockedBy !== null) return { label: 'no focus left', affordable: false };
    return { label: cost === 0 ? 'free' : `${cost} focus`, affordable: true };
  }

  /** Everything needed to replay the run. Contains no personal data. */
  copyReport(): Promise<boolean> {
    if (!this.#run) return Promise.resolve(false);
    const { seed, mode, start } = this.#run;
    return this.ports.clipboard.copy(JSON.stringify({ game: 'Detached HEAD', version: SAVE_VERSION, seed, mode, start, commands: this.#commands }));
  }

  // ---- Inside ----

  #isOver(): boolean {
    return this.#screen === 'run' && !this.#canResume();
  }

  #canResume(): boolean {
    return this.#run !== null && !['dead', 'cleared', 'practised'].includes(this.#run.phase.kind);
  }

  /** True for a plain `git commit` that would work if it had a message. */
  #wouldAsk(line: string): boolean {
    const tokens = tokenize(line);
    const words = tokens.ok && tokens.commands.length === 1 ? (tokens.commands[0] ?? []) : [];
    const rest = words[0] === 'git' ? words.slice(1) : words;
    if (rest[0] !== 'commit' || !this.#run || (repoOf(this.#run).inProgress?.kind ?? 'stash') !== 'stash') return false;
    const plain = rest.slice(1).every((word) => word === '-a' || word === '--all' || !word.startsWith('-'));
    return plain && preview(CONTENT, this.#run, `${line} -m "x"`).ok;
  }

  #asksForMessage(line: string): boolean {
    if (!this.#wouldAsk(line)) return false;
    const tokens = tokenize(line);
    this.#askWords = tokens.ok ? (tokens.commands[0] ?? []) : [];
    this.#publish();
    return true;
  }

  #act(action: Action, line: string | null): void {
    if (!this.#run) return;
    this.#commands = [...this.#commands, line ?? 'undo'];
    this.#askWords = null;
    const { state, events } = dispatch(CONTENT, this.#run, action);
    if (line !== null) this.#countUse(events);
    this.#add(describeEvents(state, events));
    this.#learnFrom(events);
    this.#apply(state, events);
  }

  #countUse(events: readonly GameEvent[]): void {
    const usage = new Map(this.#profile.usage);
    for (const event of events) {
      const kind = event.type === 'command' && event.ok ? kindOf(event.line) : event.type === 'turn-ended' ? 'end' : null;
      if (kind !== null) usage.set(kind.slice(0, 40), (usage.get(kind) ?? 0) + 1);
    }
    this.#profile = { ...this.#profile, usage: [...usage] };
    this.#saveProfile();
  }

  /** What outlives the run: banked stars, finished lessons, and who keeps winning. */
  #learnFrom(events: readonly GameEvent[]): void {
    let profile = this.#profile;
    const losses = new Map(profile.losses);
    for (const event of events) {
      if (event.type === 'banked' && event.stars > 0) {
        const stars = profile.stars + event.stars;
        const names = unlocked(profile.stars, stars);
        if (names.length > 0) this.#add([{ prompt: '', line: '', output: [`New finds for later runs: ${names.join(', ')}.`], tone: 'game', help: null }]);
        profile = { ...profile, stars };
      }
      if (event.type === 'solved' && event.learned) profile = { ...profile, learned: [...new Set([...profile.learned, event.id])] };
      if (event.type === 'won') {
        losses.delete(event.enemy);
        profile = { ...profile, metSlime: true };
      }
      if (event.type === 'died') losses.set(event.cause.enemy, (losses.get(event.cause.enemy) ?? 0) + 1);
      if (event.type === 'practised') losses.delete(this.#run?.start.practice ?? '');
    }
    this.#profile = { ...profile, losses: [...losses] };
    this.#saveProfile();
  }

  #practice(): AppView['practice'] {
    if (this.#canResume()) return null;
    const worst = [...this.#profile.losses].sort((a, b) => b[1] - a[1]).find(([id]) => (CONTENT.enemies[id]?.needs.length ?? 0) > 0);
    if (!worst || worst[1] < LOSSES_BEFORE_PRACTICE) return null;
    return { enemy: worst[0], name: CONTENT.enemies[worst[0]]?.name ?? worst[0] };
  }

  #apply(state: RunState, events: readonly GameEvent[]): void {
    const won = events.find((event) => event.type === 'won');
    const before = this.#run ? stagedIn(this.#run) : 0;
    this.ports.sound.play(this.#profile.sound ? cuesFor(events, stagedIn(state) > before) : []);
    this.#run = state;
    this.#finale = won ? fightScene(state, won.fight) : null;
    this.#events = events;
    this.#beat += 1;
    this.#duckLevel = 0;
    this.#idle = false;
    const saved: SavedRun = { state, commands: this.#commands };
    if (!this.ports.storage.write(RUN_KEY, encodeRun(saved))) this.#notice = STORAGE_BLOCKED;
    this.#publish();
  }

  #saveProfile(): void {
    if (!this.ports.storage.write(PROFILE_KEY, JSON.stringify(this.#profile))) this.#notice = STORAGE_BLOCKED;
  }

  #add(entries: readonly NewEntry[]): void {
    const numbered = entries.map((entry, i) => ({ ...entry, id: this.#nextLog + i, beat: this.#beat + 1 }));
    this.#nextLog += entries.length;
    this.#log = [...this.#log, ...numbered].slice(-MAX_LOG);
  }

  #isNew(hint: Hint): boolean {
    const used = this.#profile.usage.find(([kind]) => kind === kindOf(hint.command))?.[1] ?? 0;
    return used < 2;
  }

  /** In Guided the Duck speaks first: the reason for a command that's still new, or what's coming next. */
  #duckStart(): number {
    if (this.#run?.mode !== 'guided') return 0;
    return this.#hint && (this.#hint.urgent || this.#isNew(this.#hint) || this.#idle) ? 2 : 1;
  }

  #duck(): DuckView {
    const hint = this.#hint;
    if (!hint) return { text: '', command: null, canAsk: false };
    const level = Math.max(this.#duckLevel, this.#duckStart());
    if (level === 0) return { text: 'Stuck? Ask me.', command: null, canAsk: true };
    return { text: level === 1 ? hint.coming : hint.say, command: level === 3 ? hint.command : null, canAsk: level < 3 };
  }

  #ghost(): string | null {
    if (this.#screen === 'title') return this.#canResume() ? 'git switch -' : 'git init';
    if (this.#isOver()) return 'git init';
    if (this.#screen !== 'run' || this.#run?.mode !== 'guided' || !this.#hint) return null;
    return this.#isNew(this.#hint) || this.#idle ? this.#hint.command : null;
  }

  #build(): AppView {
    const run = this.#run;
    this.#hint = run && this.#screen === 'run' ? hintFor(run) : null;
    const shown = run && this.#screen === 'run' ? runView(run) : null;
    return {
      screen: this.#screen,
      mode: this.#profile.mode,
      textView: this.#profile.textView,
      notice: this.#notice,
      run: shown,
      saved: run && this.#canResume() ? { act: run.act + 1, room: run.cleared + 1, hp: run.hp } : null,
      stars: this.#profile.stars,
      sound: this.#profile.sound,
      today: dateOf(dailySeed(this.ports.clock.now())) ?? '',
      update: this.#update,
      practice: this.#practice(),
      log: this.#log,
      duck: this.#duck(),
      ghost: this.#ghost(),
      askMessage: this.#askWords ? { suggestion: suggestMessage(run?.commits.length ?? 0) } : null,
      beat: this.#beat,
      events: this.#events,
      finale: this.#finale,
    };
  }

  #publish(): void {
    this.#view = this.#build();
    for (const listener of this.#listeners) listener(this.#view);
  }
}

/** Files and relics that this many banked stars open up for the first time. */
function unlocked(before: number, after: number): readonly string[] {
  const all = [...CONTENT.drafts.map(({ path, stars }) => ({ name: path, stars })), ...Object.values(CONTENT.relics)];
  return all.filter(({ stars }) => stars > before && stars <= after).map(({ name }) => name);
}

const STORAGE_BLOCKED = "This browser isn't letting the game save, so progress won't be kept.";

export const MODE_LIST = (['guided', 'standard', 'hard'] as const).map((id) => ({ id, ...MODE_TEXT[id] }));
