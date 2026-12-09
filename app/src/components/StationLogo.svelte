<script lang="ts">
  import type { Station } from "../lib/types";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { api } from "../lib/api";
  import { stationColor, stationInitials } from "../lib/logic";
  let { station, size = 36 }: { station: Station; size?: number } = $props();
  let logo = $state<{ path: string; color: string } | null>(null);
  $effect(() => {
    let alive = true;
    logo = null;
    const favicon = station.favicon;
    if (favicon?.startsWith("http"))
      api.logo(favicon).then((value) => {
        if (alive) logo = value;
      });
    return () => {
      alive = false;
    };
  });
  let color = $derived(logo?.color || stationColor(station.name));
</script>

<span
  class="logo"
  class:has-img={!!logo?.path}
  style={`width:${size}px;height:${size}px;--logo-color:${color}`}
  aria-hidden="true"
>
  {#if logo?.path}<img
      src={convertFileSrc(logo.path)}
      alt=""
    />{:else}{stationInitials(station.name)}{/if}
</span>

<style>
  .logo {
    display: grid;
    place-items: center;
    flex: none;
    border-radius: 10px;
    background: var(--logo-color);
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    overflow: hidden;
  }
  /* Echte logo's op wit: veel favicons zijn transparant en verdwijnen op hun eigen kleur. */
  .logo.has-img {
    background: #fff;
  }
  .logo img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>
