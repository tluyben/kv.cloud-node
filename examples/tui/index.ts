#!/usr/bin/env tsx
/**
 * keyvalue.cloud TUI — a blessed-based terminal UI for browsing and editing
 * your key-value stores.
 *
 * Usage:
 *   KV_API_KEY=kv_... tsx examples/tui/index.ts
 *   KV_API_KEY=kv_... KV_BASE_URL=http://localhost:3000 tsx examples/tui/index.ts
 */
import 'dotenv/config';
import blessed from 'blessed';
import { KvClient } from '../../src/index.js';
import type { Store, KvEntry } from '../../src/index.js';

const apiKey = process.env.KV_API_KEY ?? process.env.KV_USER_KEY ?? process.env.KV_STORE_KEY;
if (!apiKey) {
  console.error('Set KV_API_KEY in your environment.');
  process.exit(1);
}

const kv = new KvClient({
  apiKey,
  baseUrl: process.env.KV_BASE_URL,
});

// ─── Screen ──────────────────────────────────────────────────────────────────

const screen = blessed.screen({
  smartCSR: true,
  title: 'keyvalue.cloud TUI',
});

// ─── Header ──────────────────────────────────────────────────────────────────

const header = blessed.box({
  top: 0,
  left: 0,
  width: '100%',
  height: 3,
  content: ' {bold}{cyan-fg}⚡ keyvalue.cloud{/cyan-fg}{/bold}   [q] quit  [r] refresh  [Tab] switch pane  [Enter] select  [d] delete  [e] edit  [n] new',
  tags: true,
  style: { bg: '#1a1a2e', fg: 'white' },
  padding: { left: 1 },
});

// ─── Store list ───────────────────────────────────────────────────────────────

const storeList = blessed.list({
  label: ' {bold}Stores{/bold} ',
  tags: true,
  top: 3,
  left: 0,
  width: '25%',
  height: '90%-3',
  border: { type: 'line' },
  style: {
    border: { fg: 'cyan' },
    selected: { bg: 'cyan', fg: 'black', bold: true },
    focus: { border: { fg: 'yellow' } },
    item: { fg: 'white' },
  },
  keys: true,
  vi: true,
  mouse: true,
  scrollbar: { ch: '│', style: { fg: 'cyan' } },
});

// ─── Key list ─────────────────────────────────────────────────────────────────

const keyList = blessed.list({
  label: ' {bold}Keys{/bold} ',
  tags: true,
  top: 3,
  left: '25%',
  width: '35%',
  height: '90%-3',
  border: { type: 'line' },
  style: {
    border: { fg: 'cyan' },
    selected: { bg: 'blue', fg: 'white', bold: true },
    focus: { border: { fg: 'yellow' } },
    item: { fg: 'white' },
  },
  keys: true,
  vi: true,
  mouse: true,
  scrollbar: { ch: '│', style: { fg: 'cyan' } },
});

// ─── Value viewer ─────────────────────────────────────────────────────────────

const valueBox = blessed.box({
  label: ' {bold}Value{/bold} ',
  tags: true,
  top: 3,
  left: '60%',
  width: '40%',
  height: '90%-3',
  border: { type: 'line' },
  style: {
    border: { fg: 'cyan' },
    focus: { border: { fg: 'yellow' } },
    fg: 'green',
  },
  scrollable: true,
  alwaysScroll: true,
  keys: true,
  vi: true,
  mouse: true,
  scrollbar: { ch: '│', style: { fg: 'green' } },
  padding: { left: 1, right: 1 },
});

// ─── Status bar ───────────────────────────────────────────────────────────────

const statusBar = blessed.box({
  bottom: 0,
  left: 0,
  width: '100%',
  height: 1,
  style: { bg: '#0d0d1a', fg: '#888' },
  padding: { left: 1 },
});

screen.append(header);
screen.append(storeList);
screen.append(keyList);
screen.append(valueBox);
screen.append(statusBar);

// ─── State ────────────────────────────────────────────────────────────────────

let stores: Store[] = [];
let keys: KvEntry[] = [];
let currentStoreIdx = 0;

function setStatus(msg: string, color = 'white'): void {
  statusBar.setContent(`{${color}-fg}${msg}{/${color}-fg}`);
  statusBar.style = { ...statusBar.style, tags: true };
  screen.render();
}

// ─── Load stores ──────────────────────────────────────────────────────────────

async function loadStores(): Promise<void> {
  setStatus('Loading stores…', 'yellow');
  try {
    stores = await kv.listStores();
    storeList.setItems(
      stores.map((s) => ` {cyan-fg}${s.name}{/cyan-fg} {#555-fg}(${s.key_count ?? 0}){/#555-fg}`),
    );
    setStatus(`Loaded ${stores.length} store(s). Key: ${kv.keyPrefix}`, 'green');
    if (stores.length > 0) {
      storeList.select(currentStoreIdx);
      await loadKeys(stores[currentStoreIdx].id);
    }
    screen.render();
  } catch (err: unknown) {
    setStatus(`Error: ${(err as Error).message}`, 'red');
  }
}

// ─── Load keys ────────────────────────────────────────────────────────────────

async function loadKeys(storeId: string): Promise<void> {
  setStatus('Loading keys…', 'yellow');
  try {
    const result = await kv.find(storeId, { limit: 500 });
    keys = result.results;
    keyList.setItems(
      keys.map((e) => {
        const expiry = e.expires_at ? ` {yellow-fg}⏱{/yellow-fg}` : '';
        return ` {white-fg}${e.key}{/white-fg}${expiry}`;
      }),
    );
    keyList.select(0);
    setStatus(`${result.count} key(s) in store`, 'green');
    if (keys.length > 0) showValue(keys[0]);
    screen.render();
  } catch (err: unknown) {
    setStatus(`Error loading keys: ${(err as Error).message}`, 'red');
  }
}

// ─── Show value ───────────────────────────────────────────────────────────────

function showValue(entry: KvEntry): void {
  const formatted = JSON.stringify(entry.value, null, 2);
  const expiry = entry.expires_at
    ? `\n{yellow-fg}Expires: ${entry.expires_at}{/yellow-fg}`
    : '';
  const meta = `{#555-fg}Created: ${entry.created_at}\nUpdated: ${entry.updated_at}{/#555-fg}`;
  valueBox.setLabel(` {bold}${entry.key}{/bold} `);
  valueBox.setContent(`{green-fg}${formatted}{/green-fg}${expiry}\n\n${meta}`);
  screen.render();
}

// ─── Edit dialog ──────────────────────────────────────────────────────────────

function openEditDialog(key: string, currentValue: unknown, storeId: string): void {
  const form = blessed.form({
    top: 'center',
    left: 'center',
    width: '60%',
    height: 12,
    border: { type: 'line' },
    label: ` {bold}Edit: ${key}{/bold} `,
    tags: true,
    style: { border: { fg: 'yellow' }, bg: '#1a1a2e' },
    keys: true,
  });

  const input = blessed.textarea({
    parent: form,
    top: 1,
    left: 1,
    width: '100%-4',
    height: 6,
    inputOnFocus: true,
    content: JSON.stringify(currentValue, null, 2),
    style: { fg: 'green', bg: '#0d0d1a', focus: { border: { fg: 'yellow' } } },
    border: { type: 'line' },
  });

  const saveBtn = blessed.button({
    parent: form,
    bottom: 1,
    left: 2,
    width: 10,
    height: 1,
    content: ' Save ',
    style: { bg: 'green', fg: 'black', hover: { bg: 'brightGreen' } },
    mouse: true,
    keys: true,
  });

  const cancelBtn = blessed.button({
    parent: form,
    bottom: 1,
    left: 14,
    width: 10,
    height: 1,
    content: ' Cancel ',
    style: { bg: 'red', fg: 'white' },
    mouse: true,
    keys: true,
  });

  screen.append(form);
  input.focus();
  screen.render();

  saveBtn.on('press', async () => {
    const raw = input.getValue();
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      value = raw;
    }
    try {
      await kv.set(key, value, { storeId });
      setStatus(`Saved "${key}"`, 'green');
      await loadKeys(storeId);
    } catch (err: unknown) {
      setStatus(`Save failed: ${(err as Error).message}`, 'red');
    }
    form.destroy();
    screen.render();
  });

  cancelBtn.on('press', () => {
    form.destroy();
    screen.render();
  });

  form.key(['escape'], () => {
    form.destroy();
    screen.render();
  });
}

// ─── New key dialog ───────────────────────────────────────────────────────────

function openNewKeyDialog(storeId: string): void {
  const form = blessed.form({
    top: 'center',
    left: 'center',
    width: '60%',
    height: 14,
    border: { type: 'line' },
    label: ' {bold}New Key{/bold} ',
    tags: true,
    style: { border: { fg: 'cyan' }, bg: '#1a1a2e' },
    keys: true,
  });

  blessed.text({ parent: form, top: 1, left: 2, content: 'Key name:' });
  const keyInput = blessed.textbox({
    parent: form,
    top: 2,
    left: 2,
    width: '100%-6',
    height: 1,
    inputOnFocus: true,
    style: { fg: 'white', bg: '#0d0d1a', focus: { bg: '#111' } },
  });

  blessed.text({ parent: form, top: 4, left: 2, content: 'Value (JSON):' });
  const valInput = blessed.textarea({
    parent: form,
    top: 5,
    left: 2,
    width: '100%-6',
    height: 4,
    inputOnFocus: true,
    style: { fg: 'green', bg: '#0d0d1a' },
    border: { type: 'line' },
  });

  const saveBtn = blessed.button({
    parent: form,
    bottom: 1,
    left: 2,
    width: 10,
    height: 1,
    content: ' Create ',
    style: { bg: 'cyan', fg: 'black' },
    mouse: true,
    keys: true,
  });

  const cancelBtn = blessed.button({
    parent: form,
    bottom: 1,
    left: 14,
    width: 10,
    height: 1,
    content: ' Cancel ',
    style: { bg: 'red', fg: 'white' },
    mouse: true,
    keys: true,
  });

  screen.append(form);
  keyInput.focus();
  screen.render();

  saveBtn.on('press', async () => {
    const key = keyInput.getValue().trim();
    const raw = valInput.getValue();
    if (!key) {
      setStatus('Key name is required', 'red');
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      value = raw || null;
    }
    try {
      await kv.set(key, value, { storeId });
      setStatus(`Created "${key}"`, 'green');
      await loadKeys(storeId);
    } catch (err: unknown) {
      setStatus(`Create failed: ${(err as Error).message}`, 'red');
    }
    form.destroy();
    screen.render();
  });

  cancelBtn.on('press', () => { form.destroy(); screen.render(); });
  form.key(['escape'], () => { form.destroy(); screen.render(); });
}

// ─── Event handlers ───────────────────────────────────────────────────────────

storeList.on('select item', async (_item, idx) => {
  currentStoreIdx = idx;
  if (stores[idx]) {
    keyList.setLabel(` {bold}Keys — ${stores[idx].name}{/bold} `);
    await loadKeys(stores[idx].id);
  }
});

keyList.on('select item', (_item, idx) => {
  if (keys[idx]) showValue(keys[idx]);
});

// Delete key
keyList.key(['d'], async () => {
  const idx = keyList.selected ?? 0;
  const entry = keys[idx];
  if (!entry || !stores[currentStoreIdx]) return;
  try {
    await kv.delete(entry.key, stores[currentStoreIdx].id);
    setStatus(`Deleted "${entry.key}"`, 'yellow');
    await loadKeys(stores[currentStoreIdx].id);
  } catch (err: unknown) {
    setStatus(`Delete failed: ${(err as Error).message}`, 'red');
  }
});

// Edit value
keyList.key(['e'], () => {
  const idx = keyList.selected ?? 0;
  const entry = keys[idx];
  if (!entry || !stores[currentStoreIdx]) return;
  openEditDialog(entry.key, entry.value, stores[currentStoreIdx].id);
});

// New key
keyList.key(['n'], () => {
  if (!stores[currentStoreIdx]) return;
  openNewKeyDialog(stores[currentStoreIdx].id);
});

storeList.key(['n'], () => {
  if (!stores[currentStoreIdx]) return;
  openNewKeyDialog(stores[currentStoreIdx].id);
});

// Refresh
screen.key(['r'], async () => {
  await loadStores();
});

// Tab between panes
screen.key(['tab'], () => {
  if (screen.focused === storeList) {
    keyList.focus();
  } else if (screen.focused === keyList) {
    valueBox.focus();
  } else {
    storeList.focus();
  }
  screen.render();
});

// Quit
screen.key(['q', 'C-c'], () => {
  process.exit(0);
});

// ─── Init ─────────────────────────────────────────────────────────────────────

storeList.focus();
screen.render();
loadStores();
