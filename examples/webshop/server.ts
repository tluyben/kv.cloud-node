/**
 * Simple Webshop — powered by keyvalue.cloud
 *
 * Features: product catalog, shopping cart (per session), order history
 *
 * Usage:
 *   KV_API_KEY=kv_... KV_STORE_ID=<storeId> tsx examples/webshop/server.ts
 */
import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { randomBytes } from 'crypto';
import { KvClient } from '../../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const apiKey = process.env.KV_API_KEY ?? process.env.KV_STORE_KEY ?? process.env.KV_USER_KEY;
const storeId = process.env.KV_STORE_ID;
if (!apiKey) { console.error('Set KV_API_KEY'); process.exit(1); }
if (!storeId) { console.error('Set KV_STORE_ID'); process.exit(1); }

const kv = new KvClient({ apiKey, baseUrl: process.env.KV_BASE_URL, storeId });

// ─── Types ────────────────────────────────────────────────────────────────────

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  stock: number;
}

interface CartItem {
  productId: string;
  quantity: number;
}

interface Cart {
  items: CartItem[];
  updatedAt: string;
}

interface Order {
  id: string;
  sessionId: string;
  items: Array<CartItem & { name: string; price: number }>;
  total: number;
  status: 'pending' | 'confirmed' | 'shipped';
  createdAt: string;
}

// ─── Seed products ────────────────────────────────────────────────────────────

const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-1', name: 'Cloud Mug', description: 'Keep your coffee warm while your data stays cold.',
    price: 14.99, image: '☕', category: 'accessories', stock: 42,
  },
  {
    id: 'prod-2', name: 'Developer Hoodie', description: '100% cotton. Ships on first deploy.',
    price: 59.99, image: '🧥', category: 'apparel', stock: 15,
  },
  {
    id: 'prod-3', name: 'Mechanical Keyboard', description: 'Clicky keys for clicky developers.',
    price: 129.99, image: '⌨️', category: 'hardware', stock: 8,
  },
  {
    id: 'prod-4', name: 'Rubber Duck', description: 'Debug your code the old fashioned way.',
    price: 4.99, image: '🦆', category: 'accessories', stock: 100,
  },
  {
    id: 'prod-5', name: 'Terminal Poster', description: 'Hang it. Ship it. Frame it.',
    price: 24.99, image: '🖼️', category: 'decor', stock: 30,
  },
  {
    id: 'prod-6', name: 'Sticker Pack', description: '20 dev stickers for your laptop.',
    price: 9.99, image: '🏷️', category: 'accessories', stock: 200,
  },
];

async function seedProducts() {
  const existing = await kv.find({ pattern: 'product:*', limit: 1 });
  if (existing.count === 0) {
    console.log('Seeding products…');
    await Promise.all(SEED_PRODUCTS.map((p) => kv.set(`product:${p.id}`, p)));
    console.log('Products seeded!');
  }
}

// ─── App ─────────────────────────────────────────────────────────────────────

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Session middleware (simple cookie-based)
app.use((req, _res, next) => {
  let sessionId = (req.headers.cookie ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith('session='))
    ?.split('=')[1];
  (req as express.Request & { sessionId: string }).sessionId =
    sessionId ?? randomBytes(16).toString('hex');
  next();
});

// ─── Products API ─────────────────────────────────────────────────────────────

app.get('/api/products', async (_req, res) => {
  try {
    const result = await kv.find<Product>({ pattern: 'product:*', limit: 100 });
    const products = result.results.map((e) => e.value);
    res.json(products);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── Cart API ─────────────────────────────────────────────────────────────────

app.get('/api/cart', async (req, res) => {
  const { sessionId } = req as express.Request & { sessionId: string };
  res.setHeader('Set-Cookie', `session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`);
  try {
    const entry = await kv.getOrNull<Cart>(`cart:${sessionId}`);
    res.json(entry?.value ?? { items: [], updatedAt: new Date().toISOString() });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/cart', async (req, res) => {
  const { sessionId } = req as express.Request & { sessionId: string };
  res.setHeader('Set-Cookie', `session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`);
  try {
    const { productId, quantity } = req.body as { productId: string; quantity: number };
    if (!productId || quantity == null) return res.status(400).json({ error: 'productId and quantity required' });

    const entry = await kv.getOrNull<Cart>(`cart:${sessionId}`);
    const cart: Cart = entry?.value ?? { items: [], updatedAt: '' };

    const idx = cart.items.findIndex((i) => i.productId === productId);
    if (quantity <= 0) {
      cart.items = cart.items.filter((i) => i.productId !== productId);
    } else if (idx >= 0) {
      cart.items[idx].quantity = quantity;
    } else {
      cart.items.push({ productId, quantity });
    }
    cart.updatedAt = new Date().toISOString();

    // Cart expires in 7 days
    const expires = new Date();
    expires.setDate(expires.getDate() + 7);
    await kv.set(`cart:${sessionId}`, cart, { expiresAt: expires });
    res.json(cart);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.delete('/api/cart', async (req, res) => {
  const { sessionId } = req as express.Request & { sessionId: string };
  try {
    await kv.delete(`cart:${sessionId}`);
    res.json({ cleared: true });
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── Orders API ───────────────────────────────────────────────────────────────

app.post('/api/orders', async (req, res) => {
  const { sessionId } = req as express.Request & { sessionId: string };
  try {
    const cartEntry = await kv.getOrNull<Cart>(`cart:${sessionId}`);
    const cart = cartEntry?.value;
    if (!cart || cart.items.length === 0) {
      return res.status(400).json({ error: 'Cart is empty' });
    }

    // Fetch products to compute total
    const productEntries = await Promise.all(
      cart.items.map((item) => kv.getOrNull<Product>(`product:${item.productId}`)),
    );

    const orderItems = cart.items.map((item, i) => {
      const product = productEntries[i]?.value;
      return {
        productId: item.productId,
        quantity: item.quantity,
        name: product?.name ?? item.productId,
        price: product?.price ?? 0,
      };
    });

    const total = orderItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const orderId = `order-${Date.now()}-${randomBytes(4).toString('hex')}`;

    const order: Order = {
      id: orderId,
      sessionId,
      items: orderItems,
      total: Math.round(total * 100) / 100,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };

    await kv.set(`order:${orderId}`, order);
    await kv.delete(`cart:${sessionId}`);

    res.status(201).json(order);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/orders', async (req, res) => {
  const { sessionId } = req as express.Request & { sessionId: string };
  try {
    const result = await kv.find<Order>({ pattern: 'order:*', limit: 1000 });
    const orders = result.results
      .map((e) => e.value)
      .filter((o) => o.sessionId === sessionId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json(orders);
  } catch (err: unknown) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT ?? 3002;
(async () => {
  await seedProducts();
  app.listen(PORT, () => {
    console.log(`\n  ✓ Webshop running at http://localhost:${PORT}`);
    console.log(`  ✓ Using store: ${storeId}`);
    console.log(`  ✓ API key: ${apiKey!.slice(0, 10)}...\n`);
  });
})();
