<script lang="ts">
  import { onMount } from "svelte";
  let {
    title,
    onclose,
    children,
  }: {
    title: string;
    onclose: () => void;
    children: import("svelte").Snippet;
  } = $props();
  let panel: HTMLElement;
  onMount(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      [
        ...panel.querySelectorAll<HTMLElement>(
          'button,input,select,a,[tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => !el.hasAttribute("disabled"));
    focusable()[0]?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onclose();
        return;
      }
      if (event.key === "Tab") {
        const items = focusable();
        if (items.length === 0) return;
        const first = items[0],
          last = items.at(-1)!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      previous?.focus();
    };
  });
</script>

<div
  class="scrim"
  role="presentation"
  onclick={(event) => {
    if (event.target === event.currentTarget) onclose();
  }}
>
  <div
    bind:this={panel}
    class="panel"
    role="dialog"
    aria-modal="true"
    aria-label={title}
    tabindex="-1"
  >
    <div class="handle"></div>
    <header>
      <h2>{title}</h2>
      <button onclick={onclose} aria-label="Sluiten">×</button>
    </header>
    {@render children()}
  </div>
</div>

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: #0009;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .scrim::before {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .panel {
    position: relative;
    width: min(100%, 560px);
    max-height: 92dvh;
    overflow: auto;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 24px 24px 0 0;
    padding: 8px 16px max(20px, env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .handle {
    width: 40px;
    height: 5px;
    border-radius: 4px;
    background: #343950;
    align-self: center;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    font-size: 20px;
    margin: 0;
  }
  header button {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--raised);
    font-size: 24px;
  }
  @media (min-width: 900px) {
    .scrim {
      align-items: center;
    }
    .panel {
      border-radius: 20px;
      max-height: 85vh;
    }
  }
</style>
