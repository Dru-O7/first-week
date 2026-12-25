<script lang="ts">
  import { GLOSSARY, REAL_GIT, type App, type AppView } from '../app/index';
  import Dialog from './Dialog.svelte';
  import Rich from './Rich.svelte';
  let { app, view, onclose }: { app: App; view: AppView; onclose: () => void } = $props();
  let copied = $state<boolean | null>(null);
</script>

<Dialog title="Menu" {onclose}>
  <label>
    <input type="checkbox" checked={view.textView} onchange={(event) => app.setTextView(event.currentTarget.checked)} />
    Show the battlefield as text
  </label>
  <label>
    <input type="checkbox" checked={view.sound} onchange={(event) => app.setSound(event.currentTarget.checked)} />
    Sound
  </label>
  <div class="buttons">
    <button type="button" onclick={() => app.leave()}>Leave to the title screen</button>
    <button type="button" onclick={async () => (copied = await app.copyReport())}>Copy bug report</button>
  </div>
  <p role="status">
    {copied === null ? 'Your run is saved after every command.' : copied ? 'Copied. It holds your seed and the commands you typed.' : "This browser didn't allow copying."}
  </p>

  <details>
    <summary>Words</summary>
    <dl>
      {#each GLOSSARY as { word, meaning } (word)}
        <dt>{word}</dt>
        <dd><Rich text={meaning} /></dd>
      {/each}
    </dl>
  </details>
  <details>
    <summary>What's different in real Git</summary>
    <dl>
      {#each REAL_GIT as { title, text } (title)}
        <dt>{title}</dt>
        <dd><Rich {text} /></dd>
      {/each}
    </dl>
  </details>
</Dialog>

<style>
  label {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
  }
  label input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--ember);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .buttons button {
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line);
    background: var(--night);
  }
  p {
    color: var(--dust);
  }
  summary {
    display: flex;
    align-items: center;
    min-height: 44px;
    cursor: pointer;
    color: var(--frost);
    text-decoration: underline;
  }
  dl {
    display: grid;
    gap: 4px;
    margin: 0;
  }
  dt {
    margin-top: 8px;
    color: var(--ember);
  }
  dd {
    margin: 0;
  }
</style>
