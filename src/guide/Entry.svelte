<script lang="ts">
  import { plainLine } from '../sheet';
  import CopyLine from '../ui/CopyLine.svelte';
  import Rich from '../ui/Rich.svelte';
  import type { Command } from './commands';
  import Picture from './Picture.svelte';

  let { command }: { command: Command } = $props();
  const { title, line, does, also = [], how, makes, careful, danger, before, after, says } = $derived(command);
  let back = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Jumps back to the first picture, waits a moment, and lets it change into the second. */
  function play(): void {
    clearTimeout(timer);
    back = true;
    timer = setTimeout(() => (back = false), 800);
  }
</script>

<li id={command.id} class="entry">
  <div class="words">
    {#if title}<h3>{title}</h3>{/if}
    <CopyLine {line} small text={makes?.join('\n').concat('\n')} />
    <p><Rich text={does} /></p>
    {#each also as one (one.line)}
      <div class="also"><CopyLine line={one.line} small /><p><Rich text={one.does} /></p></div>
    {/each}
    {#if careful}<p class={['careful', { danger }]}><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 2.5l8 14.5H2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /><path d="M10 8v4M10 14.3v.1" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg><span>{#if danger}<b>This can destroy work.</b>{:else}<b class="hidden">Careful:</b>{/if} <Rich text={careful} /></span></p>{/if}
    {#if how}
      <details open={makes !== undefined}>
        <summary>{how.title}</summary>
        <ol>{#each how.steps as step (step)}<li><Rich text={step} /></li>{/each}</ol>
        {#if how.file}<pre>{how.file.join('\n')}</pre>{/if}
      </details>
    {/if}
  </div>
  <div class="show">
  {#if before && after}
    <div class="pictures">
      <figure><figcaption>Before</figcaption><div class="frame"><Picture scene={before} {before} {after} /></div></figure>
      <button type="button" onclick={play} aria-label="Play {plainLine(line)}" title="Play it again"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 4.5v15l12-7.5Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /></svg></button>
      <figure class="after"><figcaption>After</figcaption><div class={['frame', { back }]}><Picture scene={back ? before : after} {before} {after} /></div></figure>
    </div>
  {:else if says}
    <figure>
      <figcaption>Git prints</figcaption>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <pre tabindex="0" aria-label="What Git prints">{#each says as text, i (i)}<span class={{ plus: text.startsWith('+'), minus: text.startsWith('-') }}>{text}{'\n'}</span>{/each}</pre>
    </figure>
  {/if}
  {#if makes}
    <figure>
      <figcaption>An example of what's in it</figcaption>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <pre tabindex="0" aria-label="An example of a .gitignore file">{#each makes as text, i (i)}<span class={{ note: text.startsWith('#') }}>{text}{'\n'}</span>{/each}</pre>
    </figure>
  {/if}
  </div>
</li>

<style>
  .entry {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 26px;
    padding: 20px;
    scroll-margin-top: 90px;
  }
  .entry + :global(.entry) {
    border-top: 1px solid var(--line);
  }
  .entry:target {
    box-shadow: inset 4px 0 var(--topic);
  }
  .words {
    display: grid;
    align-content: start;
    gap: 10px;
  }
  .show {
    display: grid;
    align-content: start;
    gap: 14px;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 17px;
    line-height: 1.3;
  }
  .also {
    display: grid;
    gap: 6px;
  }
  details {
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  summary {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 44px;
    padding: 0 12px;
    border-radius: 11px;
    font-size: 15px;
    font-weight: 700;
    list-style: none;
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary::before {
    content: '';
    flex: none;
    width: 7px;
    height: 7px;
    margin: 0 3px 0 1px;
    border: solid var(--topic);
    border-width: 2.5px 2.5px 0 0;
    transform: rotate(45deg);
    transition: transform 150ms;
  }
  details[open] summary::before {
    transform: rotate(135deg);
  }
  summary:hover {
    background: var(--wall);
  }
  ol {
    display: grid;
    gap: 7px;
    margin: 0;
    padding: 2px 14px 14px 32px;
    font-size: 15px;
    line-height: 1.45;
  }
  ol li::marker {
    color: var(--topic);
    font-weight: 700;
  }
  details pre {
    margin: 0 12px 12px;
  }
  details :global(code) {
    white-space: normal;
    overflow-wrap: anywhere;
  }
  p {
    font-size: 16px;
    line-height: 1.45;
  }
  .careful {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 8px;
    color: var(--warn);
    font-size: 15px;
  }
  .danger {
    padding: 9px 11px;
    border-radius: 10px;
    background: var(--bad-pale);
    color: var(--bad);
  }
  .careful svg {
    margin-top: 2px;
  }
  .careful :global(code) {
    color: var(--ink);
  }
  .pictures {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: 10px;
  }
  figure {
    display: flex;
    flex-direction: column;
    min-width: 0;
    margin: 0;
  }
  figcaption {
    margin-bottom: 5px;
    color: var(--soft);
    font-size: 13px;
    font-weight: 700;
    line-height: 1.2;
  }
  .frame {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--wall);
  }
  /* Only the way forwards moves. */
  .back :global(svg *) {
    transition: none !important;
    animation-duration: 0s !important;
  }
  .after .frame {
    border-color: var(--topic);
  }
  .pictures > button {
    align-self: center;
    display: grid;
    place-items: center;
    width: 44px;
    margin-top: 18px;
    padding: 0;
    border-color: var(--topic);
    border-radius: 50%;
    color: var(--topic);
  }
  .pictures > button:hover {
    background: var(--topic);
    color: var(--on-bright);
  }
  pre {
    flex: 1;
    margin: 0;
    padding: 12px 16px;
    overflow-x: auto;
    border-radius: 12px;
    background: var(--screen);
    font-family: var(--mono);
    font-size: 14px;
    line-height: 1.5;
    tab-size: 4;
  }
  .plus {
    color: var(--good);
    font-weight: 700;
  }
  .note {
    color: var(--soft);
  }
  .minus {
    color: var(--bad);
    font-weight: 700;
  }
  @media (max-width: 860px) {
    .entry {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
      padding: 14px 12px 18px;
      scroll-margin-top: 170px;
    }
  }
  @media (max-width: 620px) {
    .pictures {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
    .pictures > button {
      justify-self: center;
      margin: 4px 0 -18px;
    }
    /* On a phone the pictures are below each other, so it points down. */
    .pictures > button svg {
      transform: rotate(90deg);
    }
  }
</style>
