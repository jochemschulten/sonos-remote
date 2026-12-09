<script lang="ts">
  import Icon from "./Icon.svelte";
  let {
    active,
    onchange,
  }: { active: string; onchange: (value: string) => void } = $props();
  const navigation = [
    { id: "radio", label: "Mijn radio", icon: "radio" },
    { id: "discover", label: "Ontdek", icon: "search" },
    { id: "alarm", label: "Wekker", icon: "alarm" },
  ] as const;
</script>

<nav aria-label="Hoofdmenu">
  {#each navigation as item}<button
      class:active={active === item.id}
      onclick={() => onchange(item.id)}
    >
      <Icon name={item.icon} size={23} />{item.label}
    </button>{/each}
</nav>

<style>
  nav {
    display: flex;
    justify-content: space-around;
    border-top: 1px solid #1d2030;
    padding: 6px 0 max(16px, env(safe-area-inset-bottom));
    background: var(--bg);
  }
  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 96px;
    min-height: 48px;
    background: none;
    border: 0;
    color: var(--dim);
    font-size: 11px;
    font-weight: 600;
  }
  button.active {
    color: var(--amber);
  }
</style>
