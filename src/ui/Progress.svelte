<script lang="ts">
  import type { App } from '../app/index';
  import Dialog from './Dialog.svelte';
  let { app, onclose }: { app: App; onclose: () => void } = $props();
  let pasted = $state('');
  let said = $state('');
  // svelte-ignore state_referenced_locally
  const mine = app.profileText();

  async function copy(): Promise<void> {
    said = (await app.copy(mine)) ? 'Copied. Paste it into the same box on your other device.' : "This browser didn't allow copying. Select the text and copy it yourself.";
  }
  function take(): void {
    if (app.importProfile(pasted)) onclose();
    else said = "That isn't a profile from this game, so nothing changed.";
  }
</script>

<Dialog title="Move your progress" {onclose}>
  <div class="part">
    <label for="mine">Your banked stars, finished lessons and settings, as text. The run you're in stays on this device.</label>
    <textarea id="mine" readonly rows="3" onfocus={(event) => event.currentTarget.select()}>{mine}</textarea>
    <button type="button" onclick={copy}>Copy</button>
  </div>
  <form
    class="part"
    onsubmit={(event) => {
      event.preventDefault();
      take();
    }}
  >
    <label for="theirs">Paste the text from another device here. It replaces what this device has.</label>
    <textarea id="theirs" rows="3" bind:value={pasted} autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    <button type="submit" disabled={pasted.trim() === ''}>Use this progress</button>
  </form>
  <p role="status">{said}</p>
</Dialog>

<style>
  .part {
    display: grid;
    gap: 8px;
  }
  textarea {
    width: 100%;
    padding: 8px 10px;
    border: 2px solid var(--dust);
    background: var(--night);
    color: var(--bone);
    font: inherit;
    overflow-wrap: anywhere;
    resize: vertical;
  }
  button {
    justify-self: start;
    min-height: 44px;
    padding: 0 14px;
    border: 2px solid var(--line);
    background: var(--night);
  }
  button:disabled {
    cursor: default;
    color: var(--dust);
  }
  p {
    min-height: 1.45em;
    color: var(--coin);
  }
</style>
