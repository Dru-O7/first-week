<script lang="ts">
  import { flip } from 'svelte/animate';
  import { cubicOut } from 'svelte/easing';
  import { crossfade, fade } from 'svelte/transition';
  import { changes, folderChanges, get, historyOf, inUse, lastCommit, reachable, savedFiles, stagedChanges } from '../git/index';
  import type { Change, Repo } from '../git/index';
  import { siteAt } from '../github/site';
  import type { Keep, Task } from '../tasks';
  import Clash from './Clash.svelte';
  import Commits from './Commits.svelte';

  let { repo, app, looked, beat, day, beckon, onkeep, onopen, onpaste }: { repo: Repo; /** What you see when you try the app, in tasks that search for a mistake. */ app: Task['app']; looked: boolean; beat: number; day: number; beckon: boolean; onkeep: (choice: Keep) => void; onopen: () => void; onpaste: (text: string) => void } = $props();

  /** It opens on Day 3. */
  const github = $derived(day >= 2);
  /** From Day 5 on, `origin/main` is something to know. */
  const far = $derived(day >= 4);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 700px)');
  /** A small laptop, with the browser's own bars taking their share. */
  const flat = matchMedia('(max-height: 740px)');
  let narrow = $state(phone.matches);
  let low = $state(flat.matches);
  $effect(() => {
    const follow = (): void => {
      narrow = phone.matches;
      low = flat.matches;
    };
    for (const query of [phone, flat]) query.addEventListener('change', follow);
    return () => [phone, flat].forEach((query) => query.removeEventListener('change', follow));
  });
  const time = (ms: number): number => (still.matches ? 1 : ms);

  // A card slides from one box to the next. A staged card with nowhere to go was just saved, so it flies into Commits.
  const [send, receive] = crossfade({
    duration: () => time(420),
    easing: cubicOut,
    fallback: (_node, _params, arriving) => ({
      duration: time(arriving ? 260 : 420),
      css: (t) => {
        const away = 1 - t;
        return arriving ? `opacity:${t};transform:scale(${0.8 + 0.2 * t})` : `opacity:${t};transform:translate(${narrow ? 0 : away * 260}px,${narrow ? away * 60 : 0}px) scale(${0.3 + 0.7 * t})`;
      },
    }),
  });

  const loose = $derived(repo.started ? folderChanges(repo) : Object.keys(repo.folder).map((name): Change => ({ name, kind: 'new' })));
  const staged = $derived(stagedChanges(repo));
  const clashed = $derived(Object.keys(repo.merging?.files ?? {}));
  const quiet = $derived(repo.started ? Object.keys(repo.folder).filter((name) => !loose.some((change) => change.name === name) && !clashed.includes(name)) : []);
  /** During a search only one file matters. */
  const others = $derived(app && quiet.includes(app.file) ? quiet.length - 1 : 0);
  /** A file that isn't on this branch lifts out of the folder, so it can be seen to go. */
  const leave = (_node: Element): { duration: number; css: (t: number, u: number) => string } => ({ duration: time(800), css: (t, u) => `opacity:${Math.min(1, t * 2)};transform:translateY(${-u * 14}px);color:var(--folder);font-weight:700` });
  const [url, site] = $derived(siteAt(repo.online, repo.origin) ?? Object.entries(repo.online)[0] ?? []);
  /** The files that `git stash` put aside. */
  const aside = $derived(repo.stash.flatMap(({ id, base, folder }) => changes(base, folder).map(({ name }) => ({ key: `${id}-${name}`, name }))));
  const works = $derived(app !== undefined && get(repo.folder, app.file) === app.good);
  const kept = $derived(reachable(repo));
  const seen = $derived(far ? Object.fromEntries(Object.entries(repo.tracking).filter(([name, id]) => repo.branches[name] !== undefined && repo.branches[name] !== id)) : {});
  const marks = $derived.by(() => {
    const bad = repo.found ?? repo.bisect?.bad ?? null;
    const good = (repo.bisect?.good ?? []).flatMap((id) => [...historyOf(repo, id)]);
    return { ...Object.fromEntries(good.map((id) => [id, 'good' as const])), ...(bad === null ? {} : { [bad]: 'bad' as const }) };
  });
  const count = $derived(Object.keys(savedFiles(repo)).length);
</script>

{#snippet card(change: Change, tag: string)}
  <span class="sheet" aria-hidden="true"></span><span class="file">{change.name}</span>{#if tag}<span class="tag">{tag}</span>{/if}
{/snippet}

<div class={['boxes', { four: github, list: repo.list !== null }]}>
  <section class="folder" aria-labelledby="box-folder">
    <h2 id="box-folder">Your folder</h2>
    <div class="inside">
      <ul>
        {#each loose.filter(({ name }) => !clashed.includes(name)) as change (change.name)}
          <li class={['card', looked && (beat % 2 === 0 ? 'look-a' : 'look-b')]} in:receive={{ key: change.name }} out:send={{ key: change.name }} animate:flip={{ duration: time(260) }}>{@render card(change, repo.started ? change.kind : '')}</li>
        {/each}
      </ul>
      {#if repo.merging}
        {#each clashed as file (file)}<Clash {repo} merging={repo.merging} {file} {onkeep} />{/each}
      {/if}
      <p class="quiet">
        {#if quiet.length > 0}<span class="hidden">Nothing new in: </span>{/if}
        {#each others > 0 ? quiet.filter((name) => name === app?.file) : quiet as name (name)}<span class="saved" in:fade={{ duration: time(500) }} out:leave>{name}</span>{/each}
        {#if others > 0}and {others} more{/if}
      </p>
      {#if app}<p class={['app', { broken: !works }]}><span class="hidden">When you try the app: </span><span class="long">{'The app: '}</span><b>{works ? app.works : app.broken}</b></p>{/if}
      {#if aside.length > 0}
        <div class="aside">
          <span>Put aside</span>
          <ul>
            {#each aside as { key, name } (key)}<li class="card" in:receive={{ key: name }} out:send={{ key: name }}><span class="file">{name}</span></li>{/each}
          </ul>
        </div>
      {/if}
    </div>
    <p class={['watch', { on: repo.started }]}><span class="long">{'Git is '}</span>{repo.started ? 'watching' : narrow ? 'no Git yet' : 'not watching'}</p>
  </section>
  <span class="arrow" aria-hidden="true"></span>
  <section class={['staged', { off: !repo.started }]} aria-labelledby="box-staged">
    <h2 id="box-staged">Staged</h2>
    <div class="inside">
      <ul>
        {#each staged as change (change.name)}
          <li class="card" in:receive={{ key: change.name }} out:send={{ key: change.name }} animate:flip={{ duration: time(260) }}>{@render card(change, '')}</li>
        {/each}
      </ul>
      {#if staged.length === 0}<p class="empty">Picked for the next save</p>{/if}
    </div>
  </section>
  <span class="arrow" aria-hidden="true"></span>
  <section class={['commits', { off: !repo.started }]} aria-labelledby="box-commits">
    <h2 id="box-commits">Commits</h2>
    <div class="inside">
      {#if repo.commits.length === 0}
        <p class="empty">Your saves</p>
      {:else}
        <Commits commits={kept} branches={repo.branches} tags={repo.tags} {seen} head={repo.loose === null ? repo.head : 'HEAD'} at={lastCommit(repo)?.id} {marks} small={day >= 3 && (narrow || low)} most={narrow && github && !app ? 4 : 5} {time} {narrow} />
        <span class="hidden">{count} files saved</span>
      {/if}
    </div>
  </section>
  <span class="arrow" aria-hidden="true"></span>
  <section class={['github', { off: !github, beckon }]} aria-labelledby="box-github">
    <h2 id="box-github">GitHub</h2>
    <div class="inside">
      {#if !github}
        <p class="empty">Opens on Day 3</p>
      {:else if site === undefined}
        <p class="empty">No repository yet</p>
      {:else}
        {#if site.commits.length === 0}<p class="empty"><b>{site.name}</b> is empty</p>{:else}<Commits commits={inUse(site.commits, Object.values(site.branches))} branches={site.branches} small={day >= 3 && (narrow || low)} most={narrow ? (app ? 1 : 3) : 5} sent {time} {narrow} />{/if}
        {#if repo.origin === null && url !== undefined}<button type="button" class="address" title="Put this address in the command box" onclick={() => onpaste(url)}>{url}</button>{/if}
      {/if}
    </div>
    {#if github}<button type="button" class="open" aria-label="Open GitHub" onclick={onopen}><span class="long">Open</span><span class="tiny">GitHub</span></button>{/if}
  </section>
</div>

<style>
  .boxes {
    display: grid;
    grid-template-columns: 1.15fr auto 1fr auto 1fr auto 0.62fr;
    gap: 6px;
    align-items: stretch;
    min-height: 236px;
  }
  .four {
    grid-template-columns: 1.15fr auto 0.8fr auto 1.2fr auto 1.1fr;
  }
  section {
    --bright: var(--folder);
    --pale: var(--folder-pale);
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 12px;
    border: 3px solid var(--bright);
    border-radius: 18px;
    background: var(--pale);
    transition: opacity 300ms;
  }
  .staged {
    --bright: var(--staged);
    --pale: var(--staged-pale);
  }
  .commits {
    --bright: var(--commits);
    --pale: var(--commits-pale);
  }
  .github {
    --bright: var(--github);
    --pale: var(--github-pale);
  }
  .tiny {
    display: none;
  }
  .github:not(.off) {
    position: relative;
  }
  .github:not(.off) .inside {
    padding-top: 28px;
  }
  .open {
    position: absolute;
    top: 7px;
    right: 8px;
    border-color: var(--github);
    color: var(--github);
    font-weight: 700;
  }
  .beckon .open {
    background: var(--github);
    color: var(--on-bright);
    animation: beckon 1.4s ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .beckon .open {
      box-shadow: 0 0 0 5px #7046c940;
    }
  }
  @keyframes beckon {
    50% {
      box-shadow: 0 0 0 7px #7046c940;
    }
  }
  .address {
    padding: 4px 8px;
    border-color: var(--github);
    font-family: var(--mono);
    font-size: 14px;
    line-height: 1.25;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .off {
    border-color: var(--off-line);
    border-style: dashed;
    background: transparent;
  }
  h2 {
    color: var(--bright);
    font-size: 20px;
    line-height: 1.2;
  }
  .off h2 {
    color: var(--off);
  }
  .inside {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding-top: 10px;
  }
  .inside ul {
    display: grid;
    gap: 8px;
  }
  .inside ul:empty {
    display: none;
  }
  .card {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 9px 10px;
    border: 2px solid var(--bright);
    border-radius: 10px;
    background: var(--paper);
    font-size: 17px;
    position: relative;
    z-index: 1;
  }
  .four .card {
    flex-wrap: wrap;
    gap: 2px 6px;
    font-size: 16px;
  }
  .off .card {
    border-color: var(--line);
  }
  .sheet {
    flex: none;
    width: 14px;
    height: 18px;
    border: 2px solid var(--bright);
    border-radius: 3px 6px 3px 3px;
  }
  .file {
    min-width: 0;
    overflow-wrap: anywhere;
    font-weight: 600;
  }
  .tag {
    margin-left: auto;
    padding: 0 8px;
    border-radius: 99px;
    background: var(--bright);
    color: var(--on-bright);
    font-size: 14px;
  }
  .quiet {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
  }
  .quiet:not(:has(.saved)) {
    display: none;
  }
  .quiet,
  .empty {
    color: var(--soft);
    font-size: 16px;
  }
  .off .empty {
    color: var(--off);
  }
  .app {
    padding: 4px 10px;
    border-radius: 10px;
    background: var(--good-pale);
    color: var(--good);
    font-size: 16px;
    line-height: 1.3;
  }
  .app::before {
    content: '✓ ';
    font-weight: 700;
  }
  .broken {
    background: var(--bad-pale);
    color: var(--bad);
  }
  .broken::before {
    content: '✗ ';
  }
  /* A drawer below the folder. */
  .aside {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    margin-top: auto;
    padding: 6px 8px;
    border: 2px dashed var(--folder);
    border-radius: 10px;
    color: var(--folder);
    font-size: 15px;
    font-weight: 700;
  }
  .aside .card {
    padding: 2px 10px;
    border-style: dashed;
    color: var(--soft);
    font-size: 15px;
  }
  .watch {
    padding-top: 8px;
    color: var(--soft);
    font-size: 15px;
  }
  .watch::before {
    content: '';
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 7px;
    border: 2px solid currentColor;
    border-radius: 50%;
  }
  .watch.on {
    color: var(--folder);
    font-weight: 700;
    animation: wake 500ms ease-out;
  }
  .watch.on::before {
    background: currentColor;
  }
  .arrow {
    align-self: center;
    border: 9px solid transparent;
    border-right: 0;
    border-left: 12px solid var(--off-line);
  }
  @keyframes wake {
    40% {
      transform: scale(1.12);
    }
  }
  .look-a {
    animation: look-a 700ms ease-in-out;
  }
  .look-b {
    animation: look-b 700ms ease-in-out;
  }
  @keyframes look-a {
    40% {
      transform: scale(1.07) rotate(-1deg);
    }
  }
  @keyframes look-b {
    40% {
      transform: scale(1.07) rotate(-1deg);
    }
  }
  @media (max-height: 740px) and (min-width: 701px) {
    .boxes {
      min-height: 190px;
    }
    .inside {
      padding-top: 6px;
    }
    .card {
      padding: 5px 10px;
    }
  }
  @media (max-width: 700px) {
    .boxes {
      grid-template-columns: 1fr;
      gap: 4px;
      min-height: 0;
    }
    .arrow {
      display: none;
    }
    section {
      display: grid;
      grid-template-columns: 80px 1fr;
      gap: 0 8px;
      align-items: center;
      min-height: 38px;
      padding: 5px 8px;
      border-width: 2px;
      border-radius: 12px;
    }
    .long {
      display: none;
    }
    h2 {
      font-size: 14px;
      white-space: nowrap;
      grid-column: 1;
      grid-row: 1;
    }
    .inside {
      grid-column: 2;
      grid-row: 1 / span 2;
      gap: 3px;
      padding: 0;
    }
    .inside ul {
      gap: 4px;
    }
    .card {
      padding: 3px 8px;
      font-size: 15px;
    }
    .sheet {
      width: 10px;
      height: 13px;
    }
    .tag {
      font-size: 13px;
    }
    .quiet,
    .empty {
      font-size: 14px;
      line-height: 1.25;
    }
    .app {
      padding: 1px 8px;
      font-size: 14px;
    }
    .aside {
      padding: 2px 6px;
      font-size: 13px;
    }
    .aside .card {
      padding: 0 8px;
      font-size: 14px;
    }
    .watch {
      grid-column: 1;
      grid-row: 2;
      padding: 0;
      font-size: 12px;
      line-height: 1.15;
    }
    .watch::before {
      width: 8px;
      height: 8px;
      margin-right: 4px;
    }
    .four {
      grid-template-columns: 1fr;
    }
    /* The editor needs the room, and nothing happens here until it closes. */
    .list section:not(.commits) {
      display: none;
    }
    .four .card {
      font-size: 15px;
    }
    .github.off {
      min-height: 24px;
      padding-block: 0;
    }
    .tiny {
      display: inline;
    }
    .github:not(.off) {
      padding-block: 3px;
    }
    .github:not(.off) h2 {
      display: none;
    }
    .github:not(.off) .inside {
      padding: 0;
    }
    .open {
      position: static;
      grid-column: 1;
      grid-row: 1 / span 2;
      padding: 0 6px;
      font-size: 15px;
    }
    .address {
      font-size: 12.5px;
    }
  }
</style>
