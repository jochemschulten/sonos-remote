<script lang="ts">
  import type { Station } from "../lib/types";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { api } from "../lib/api";
  import { stationInitials, tintColor } from "../lib/logic";
  let { station, size = 42 }: { station: Station; size?: number } = $props();
  let logo = $state<{ path: string; color: string } | null>(null);
  $effect(() => {
    let alive = true;
    if (station.favicon)
      api.logo(station.url).then((value) => {
        if (alive) logo = value;
      });
    return () => {
      alive = false;
    };
  });
  let color = $derived(station.favicon || "#7654a8");
</script>

<span
  class="logo"
  style={`width:${size}px;height:${size}px;--logo-color:${color};--logo-tint:${tintColor(color)}`}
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
    border-radius: 11px;
    background: var(--logo-tint);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    overflow: hidden;
  }
  .logo img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
