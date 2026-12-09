<script lang="ts">
  import type { Speaker } from "../lib/types";
  import Checkbox from "./Checkbox.svelte";
  import Icon from "./Icon.svelte";
  let {
    active,
    speakers,
    checked,
    onchange,
    onroom,
    onrooms,
  }: {
    active: string;
    speakers: Speaker[];
    checked: Set<string>;
    onchange: (v: string) => void;
    onroom: (ip: string) => void;
    onrooms: () => void;
  } = $props();
  const navigation = [
    { id: "radio", label: "Mijn radio", icon: "radio" },
    { id: "discover", label: "Ontdek", icon: "search" },
    { id: "alarm", label: "Wekker", icon: "alarm" },
  ] as const;
</script>

<aside>
  <div class="brand"><img src="/icon.svg" alt="" />SonoRadio</div>
  <nav>
    {#each navigation as item}<button
        class:active={active === item.id}
        onclick={() => onchange(item.id)}
      >
        <Icon name={item.icon} />{item.label}
      </button>{/each}
  </nav>
  <section>
    <h2>Speelt in</h2>
    {#each speakers as speaker (speaker.ip)}<div class="speaker">
        <Checkbox
          checked={checked.has(speaker.ip)}
          label={speaker.room}
          onchange={() => onroom(speaker.ip)}
        /><span><b>{speaker.room}</b><small>{speaker.modelName}</small></span>
      </div>{/each}<button class="rooms" onclick={onrooms}>
      Kamers beheren
    </button>
  </section>
</aside>

<style>
  aside {
    width: 244px;
    flex: none;
    padding: 20px 14px;
    background: var(--panel);
    border-right: 1px solid #1d2030;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 6px;
    font-size: 17px;
    font-weight: 700;
  }
  .brand img {
    width: 30px;
    height: 30px;
  }
  nav {
    display: grid;
    gap: 2px;
  }
  nav button,
  .rooms {
    min-height: 40px;
    padding: 0 10px;
    text-align: left;
    background: none;
    border: 0;
    border-radius: 9px;
    color: #c9cde0;
  }
  nav button {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  nav button.active {
    background: #22202a;
    color: #ffc978;
    font-weight: 600;
  }
  section h2 {
    padding: 0 10px;
    color: var(--dim);
    font-size: 12px;
  }
  .speaker {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 46px;
    padding: 4px 10px;
  }
  .speaker span {
    display: grid;
    gap: 3px;
  }
  .speaker b {
    font-size: 14px;
  }
  small {
    color: var(--dim);
    font-size: 12px;
  }
  .rooms {
    color: var(--amber);
  }
</style>
