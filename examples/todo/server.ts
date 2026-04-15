/**
 * Todo List — powered by keyvalue.cloud
 *
 * Usage:
 *   KV_API_KEY=kv_... KV_STORE_ID=<storeId> tsx examples/todo/server.ts
 */
import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { KvClient } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const apiKey = process.env.KV_API_KEY ?? process.env.KV_STORE_KEY ?? process.env.KV_USER_KEY;
const storeId = process.env.KV_STORE_ID;
if (!apiKey) { console.error('Set KV_API_KEY'); process.exit(1); }
if (!storeId) { console.error('Set KV_STORE_ID'); process.exit(1); }

const kv = new KvClient({ apiKey, baseUrl: process.env.KV_BASE_URL, storeId });

interface Todo {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// List all todos
app.get('/api/todos', async (_req, res) => {
  try {
    const result = await kv.find<Todo>({ pattern: 'todo:*', limit: 1000 });
    const todos = result.results
      .map((e) => e.value)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    res.json(todos);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Create todo
app.post('/api/todos', async (req, res) => {
  try {
    const text = String(req.body.text ?? '').trim();
    if (!text) return res.status(400).json({ error: 'text is required' });
    const todo: Todo = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      text,
      done: false,
      createdAt: new Date().toISOString(),
    };
    await kv.set(`todo:${todo.id}`, todo);
    res.status(201).json(todo);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Toggle done
app.patch('/api/todos/:id', async (req, res) => {
  try {
    const entry = await kv.getOrNull<Todo>(`todo:${req.params.id}`);
    if (!entry) return res.status(404).json({ error: 'Not found' });
    const updated = { ...entry.value, done: !entry.value.done };
    await kv.set(`todo:${req.params.id}`, updated);
    res.json(updated);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Delete todo
app.delete('/api/todos/:id', async (req, res) => {
  try {
    await kv.delete(`todo:${req.params.id}`);
    res.json({ deleted: true });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Clear completed
app.delete('/api/todos', async (_req, res) => {
  try {
    const result = await kv.find<Todo>({ pattern: 'todo:*', limit: 5000 });
    const done = result.results.filter((e) => e.value.done);
    await Promise.all(done.map((e) => kv.delete(e.key)));
    res.json({ deleted: done.length });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const PORT = process.env.PORT ?? 3001;
app.listen(PORT, () => {
  console.log(`\n  ✓ Todo app running at http://localhost:${PORT}`);
  console.log(`  ✓ Using store: ${storeId}`);
  console.log(`  ✓ API key: ${apiKey!.slice(0, 10)}...\n`);
});
