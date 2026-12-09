<script lang="ts">
  type Name =
    | "radio"
    | "search"
    | "alarm"
    | "settings"
    | "play"
    | "stop"
    | "plus"
    | "chevron"
    | "moon"
    | "music"
    | "close"
    | "more"
    | "volume";
  let { name, size = 20 }: { name: Name; size?: number } = $props();
  const paths: Record<Name, string> = {
    radio:
      "M4 6.5 20 3M5 8h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Zm3 3v7m4-7v7m4-7v7",
    search: "m20 20-4.5-4.5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z",
    alarm:
      "M12 8v4l2.5 1.5M5 4 2.5 6.5M19 4l2.5 2.5M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0Z",
    settings:
      "M4 7h9m4 0h3M4 17h3m4 0h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-6 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
    play: "m8 5 11 7-11 7V5Z",
    stop: "M6 6h12v12H6z",
    plus: "M12 5v14M5 12h14",
    chevron: "m6 9 6 6 6-6",
    moon: "M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.6 8.6 0 1 0 11 11Z",
    music:
      "M9 18V5l12-2v13M9 18a3 3 0 1 1-3-3c1.66 0 3 1.34 3 3Zm12-2a3 3 0 1 1-3-3c1.66 0 3 1.34 3 3Z",
    close: "m18 6-12 12M6 6l12 12",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    volume: "M11 5 6 9H3v6h3l5 4V5Zm4 4a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12",
  };
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.75"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
