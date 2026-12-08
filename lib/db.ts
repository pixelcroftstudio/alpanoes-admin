import "server-only";
import { connection } from "next/server";
import { Redis } from "@upstash/redis";
import {
  CATS, GRADES, SEED_PRODUCTS,
  type Category, type Grade, type Order, type OrderStatus, type Product,
} from "./catalog";

// Same Upstash Redis keys as the store site (alpanoes-store/lib/db.ts).
// Keep the two in step.
//
//   alp:products   hash  id -> product JSON (without stock)
//   alp:stock      hash  id -> stock count (changed with HINCRBY)
//   alp:orders     hash  order id -> order JSON
//   alp:seeded     flag  set once the sample catalogue is loaded

const K = { products: "alp:products", stock: "alp:stock", orders: "alp:orders", seeded: "alp:seeded" };

export class AdminError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

function redisFromEnv(): Redis | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new Redis({ url, token }) : null;
}
const redis = redisFromEnv();
export const dbConnected = redis !== null;

// Local `next dev` without a database keeps data in memory.
type Memory = { products: Map<string, Product>; orders: Map<string, Order> };
const g = globalThis as unknown as { __alpAdminMemory?: Memory };
function memory(): Memory {
  g.__alpAdminMemory ??= {
    products: new Map(SEED_PRODUCTS.map(p => [p.id, structuredClone(p)])),
    orders: new Map(),
  };
  return g.__alpAdminMemory;
}
const useMemory = !redis && process.env.NODE_ENV === "development";

function db(): Redis {
  if (!redis) throw new AdminError("The database isn't connected yet. Add Upstash Redis to this project in Vercel.", 503);
  return redis;
}
const parse = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

async function seedIfEmpty(r: Redis) {
  if (!(await r.set(K.seeded, Date.now(), { nx: true }))) return;
  const products: Record<string, string> = {};
  const stock: Record<string, number> = {};
  for (const { stock: s, ...p } of SEED_PRODUCTS) { products[p.id] = JSON.stringify(p); stock[p.id] = s; }
  await r.hset(K.products, products);
  await r.hset(K.stock, stock);
}

// ---------- Read ----------
export async function listProducts(): Promise<Product[]> {
  await connection();
  if (useMemory) return [...memory().products.values()].map(p => ({ ...p }));
  const r = db();
  await seedIfEmpty(r);
  const [rows, stock] = await Promise.all([
    r.hgetall<Record<string, unknown>>(K.products),
    r.hgetall<Record<string, unknown>>(K.stock),
  ]);
  return Object.values(rows ?? {}).map(v => {
    const p = parse<Omit<Product, "stock">>(v);
    return { ...p, stock: Math.max(0, Number(stock?.[p.id] ?? 0)) };
  });
}

export async function listOrders(): Promise<Order[]> {
  await connection();
  if (useMemory) return [...memory().orders.values()].sort((a, b) => b.date - a.date);
  const rows = await db().hgetall<Record<string, unknown>>(K.orders);
  return Object.values(rows ?? {}).map(v => parse<Order>(v)).sort((a, b) => b.date - a.date);
}

// ---------- Orders ----------
const ALL_STATUSES: OrderStatus[] = ["New", "Confirmed", "Packed", "Shipped", "Delivered", "Cancelled"];
export type OrderPatch = { status?: OrderStatus; courier?: string; tracking?: string };

// Merges the changed fields into the stored order inside Redis, in one step,
// so two quick edits (say courier, then tracking) can't overwrite each other.
// Returns [previous status, updated order JSON], or nil if there's no such order.
const MERGE_ORDER = `
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then return nil end
local order = cjson.decode(raw)
local prev = order.status
for k, v in pairs(cjson.decode(ARGV[2])) do order[k] = v end
local out = cjson.encode(order)
redis.call('HSET', KEYS[1], ARGV[1], out)
return {prev, out}`;

export async function updateOrder(id: string, patch: OrderPatch): Promise<Order> {
  await connection();
  if (patch.status && !ALL_STATUSES.includes(patch.status)) throw new AdminError("Unknown status.");
  const clean = (s: string) => String(s).trim().slice(0, 60);
  const changes: Partial<Order> = {};
  if (patch.status) changes.status = patch.status;
  if (patch.courier !== undefined) changes.courier = clean(patch.courier);
  if (patch.tracking !== undefined) changes.tracking = clean(patch.tracking);

  let prevStatus: OrderStatus;
  let next: Order;
  if (useMemory) {
    const current = memory().orders.get(id);
    if (!current) throw new AdminError("Order not found.", 404);
    prevStatus = current.status;
    next = { ...current, ...changes };
    memory().orders.set(id, next);
  } else {
    const res = await db().eval<[string, string], [string, string] | null>(MERGE_ORDER, [K.orders], [id, JSON.stringify(changes)]);
    if (!res) throw new AdminError("Order not found.", 404);
    prevStatus = res[0] as OrderStatus;
    next = parse<Order>(res[1]);
  }

  // Cancelling puts the items back in stock; un-cancelling takes them out again.
  const wasCancelled = prevStatus === "Cancelled";
  const isCancelled = next.status === "Cancelled";
  const sign = wasCancelled === isCancelled ? 0 : isCancelled ? 1 : -1;
  if (sign) {
    if (useMemory) {
      next.items.forEach(i => { const p = memory().products.get(i.id); if (p) p.stock = Math.max(0, p.stock + sign * i.qty); });
    } else {
      const r = db();
      await Promise.all(next.items.map(i => r.hincrby(K.stock, i.id, sign * i.qty)));
    }
  }
  return next;
}

// ---------- Products ----------
export type ProductInput = { name: string; cat: Category; grade: Grade; price: number; mrp: number; stock: number; specs: string[] };

export function validateProduct(raw: Record<string, unknown>): { product?: ProductInput; error?: string } {
  const name = String(raw.name ?? "").trim();
  const cat = String(raw.cat ?? "") as Category;
  const grade = String(raw.grade ?? "") as Grade;
  const price = Math.round(Number(raw.price));
  const mrp = Math.round(Number(raw.mrp));
  const stock = Math.round(Number(raw.stock ?? 0));
  const specs = (Array.isArray(raw.specs) ? raw.specs : String(raw.specs ?? "").split("\n"))
    .map(s => String(s).trim()).filter(Boolean).slice(0, 8);
  if (name.length < 3 || name.length > 120) return { error: "Enter a product name." };
  if (!(cat in CATS)) return { error: "Pick a category." };
  if (!(grade in GRADES)) return { error: "Pick a condition." };
  if (!(price > 0)) return { error: "Enter your price." };
  if (!(mrp >= price)) return { error: "The new price should be at least your price." };
  if (!(stock >= 0)) return { error: "Stock can't be negative." };
  if (!specs.length) return { error: "Add at least one detail." };
  return { product: { name, cat, grade, price, mrp, stock, specs } };
}

export async function addProduct(input: ProductInput): Promise<Product> {
  await connection();
  const product: Product = { id: "p" + Date.now().toString(36), ...input, featured: true };
  if (useMemory) { memory().products.set(product.id, product); return product; }
  const r = db();
  await seedIfEmpty(r);
  const { stock, ...rest } = product;
  await r.hset(K.products, { [product.id]: JSON.stringify(rest) });
  await r.hset(K.stock, { [product.id]: stock });
  return product;
}

export type ProductPatch = { price?: number; stockDelta?: number };

export async function updateProduct(id: string, patch: ProductPatch): Promise<Product> {
  await connection();
  const price = patch.price === undefined ? undefined : Math.round(Number(patch.price));
  const delta = Math.round(Number(patch.stockDelta ?? 0));
  if (price !== undefined && !(price > 0)) throw new AdminError("Price must be more than zero.");

  if (useMemory) {
    const p = memory().products.get(id);
    if (!p) throw new AdminError("Product not found.", 404);
    if (price !== undefined) p.price = price;
    p.stock = Math.max(0, p.stock + delta);
    return { ...p };
  }
  const r = db();
  const raw = await r.hget(K.products, id);
  if (!raw) throw new AdminError("Product not found.", 404);
  const p = parse<Omit<Product, "stock">>(raw);
  if (price !== undefined) {
    p.price = price;
    if (p.mrp < price) p.mrp = price;
    await r.hset(K.products, { [id]: JSON.stringify(p) });
  }
  let stock = Number((await r.hget(K.stock, id)) ?? 0);
  if (delta) {
    stock = await r.hincrby(K.stock, id, delta);
    if (stock < 0) { await r.hset(K.stock, { [id]: 0 }); stock = 0; }
  }
  return { ...p, stock };
}

export async function deleteProduct(id: string): Promise<void> {
  await connection();
  if (useMemory) { memory().products.delete(id); return; }
  const r = db();
  await r.hdel(K.products, id);
  await r.hdel(K.stock, id);
}
