<script lang="ts">
  let {
    url,
    name,
    message,
    room,
    onurl,
    onname,
    ontest,
    onsave,
  }: {
    url: string;
    name: string;
    message: string;
    room: string;
    onurl: (value: string) => void;
    onname: (value: string) => void;
    ontest: () => void;
    onsave: () => void;
  } = $props();
</script>

<div class="tabs">
  <button>Zoek zender</button><button class="chosen">Eigen stream</button>
</div>
<label class="field">
  Stream-adres<input
    type="url"
    value={url}
    oninput={(event) => onurl(event.currentTarget.value)}
    placeholder="https://voorbeeld.nl/radio.mp3"
  />
</label>
<label class="field">
  Naam<input
    value={name}
    oninput={(event) => onname(event.currentTarget.value)}
    placeholder="Mijn stream"
  />
</label>
<button class="secondary" onclick={ontest}>Test op {room || "kamer"}</button>
{#if message}<p class="notice">{message}</p>{/if}
<p class="muted">Sonos speelt MP3 en AAC. Een HLS-stream (.m3u8) werkt niet.</p>
<button class="primary" onclick={onsave}>Opslaan in Mijn zenders</button>

<style>
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
  }
  .tabs button {
    min-height: 40px;
    border: 0;
    background: none;
    border-radius: 10px;
  }
  .tabs .chosen {
    background: var(--border);
  }
  .field {
    display: grid;
    gap: 6px;
    color: var(--muted);
    font-size: 13px;
    font-weight: 600;
  }
  .field input {
    height: 50px;
    padding: 0 14px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface);
  }
  .notice {
    padding: 12px;
    border: 1px solid #23503a;
    background: #13241a;
    border-radius: 14px;
  }
  .secondary {
    min-height: 48px;
    padding: 0 16px;
    border: 1px solid var(--border);
    background: var(--raised);
    border-radius: 14px;
  }
  .primary {
    min-height: 52px;
    padding: 0 20px;
    border: 0;
    border-radius: 14px;
    background: var(--amber);
    color: #1a1205;
    font-weight: 700;
  }
</style>
