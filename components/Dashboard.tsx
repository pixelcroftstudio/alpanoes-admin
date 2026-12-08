"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CATS, GRADES, STATUSES, inr, waLink,
  type Category, type Grade, type Order, type OrderStatus, type Product,
} from "@/lib/catalog";
import { ProductArt } from "./ProductArt";

type Tab = "orders" | "inventory" | "add";
type Filter = "open" | "shipped" | "done" | "all";
const ALL_STATUSES: OrderStatus[] = [...STATUSES, "Cancelled"];
const FILTERS: Record<Filter, { label: string; statuses: OrderStatus[] }> = {
  open: { label: "To do", statuses: ["New", "Confirmed", "Packed"] },
  shipped: { label: "Shipped", statuses: ["Shipped"] },
  done: { label: "Completed", statuses: ["Delivered", "Cancelled"] },
  all: { label: "All", statuses: ALL_STATUSES },
};
const REFRESH_MS = 15000;

function statusMessage(o: Order) {
  const first = o.customer.name.split(" ")[0];
  const msgs: Record<OrderStatus, string> = {
    New: `Hi ${first}, we've received your Alpanoes order ${o.id}. We'll confirm it shortly.`,
    Confirmed: o.payment === "UPI"
      ? `Hi ${first}, your order ${o.id} is confirmed. Please pay ${inr(o.total)} by UPI and send a screenshot here.`
      : `Hi ${first}, your order ${o.id} is confirmed (Cash on Delivery, ${inr(o.total)}). We'll pack it today.`,
    Packed: `Hi ${first}, your order ${o.id} is tested and packed. It ships soon.`,
    Shipped: `Hi ${first}, your order ${o.id} has shipped${o.courier ? ` with ${o.courier}` : ""}.${o.tracking ? ` Tracking no: ${o.tracking}.` : ""}`,
    Delivered: `Hi ${first}, your order ${o.id} shows as delivered. Hope you like it! Any problem, message us within 7 days.`,
    Cancelled: `Hi ${first}, your order ${o.id} has been cancelled. Message us if you have any questions.`,
  };
  return msgs[o.status];
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", headers: { "Content-Type": "application/json" }, ...init });
  // A full page load clears any stale state after the session has expired.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (res.status === 401) { location.href = "/login"; throw new Error("Signed out"); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data as T;
}

export default function Dashboard({ storeUrl }: { storeUrl?: string }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("orders");
  const [filter, setFilter] = useState<Filter>("open");
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 2400);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api<{ products: Product[]; orders: Order[] }>("/api/data");
      setProducts(d.products);
      setOrders(d.orders);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  // Load now, then check for new orders every 15 seconds while nobody is typing.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load of dashboard data
    load();
    const t = window.setInterval(() => {
      const el = document.activeElement;
      if (document.visibilityState === "visible" && !(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) load();
    }, REFRESH_MS);
    return () => window.clearInterval(t);
  }, [load]);

  const stats = useMemo(() => {
    const live = orders.filter(o => o.status !== "Cancelled");
    return [
      ["Orders", String(live.length)],
      ["Sales", inr(live.reduce((s, o) => s + o.total, 0))],
      ["Waiting to ship", String(orders.filter(o => FILTERS.open.statuses.includes(o.status)).length)],
      ["Low or sold out", String((products ?? []).filter(p => p.stock <= 2).length)],
    ];
  }, [orders, products]);

  const patchOrder = async (id: string, patch: Partial<Pick<Order, "status" | "courier" | "tracking">>) => {
    try {
      const { order } = await api<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
      setOrders(os => os.map(o => (o.id === id ? order : o)));
      toast(patch.status ? `${id} marked ${patch.status}` : "Saved");
      if (patch.status) load(); // stock may have changed
    } catch (e) { toast((e as Error).message); }
  };

  const patchProduct = async (id: string, patch: { price?: number; stockDelta?: number }) => {
    try {
      const { product } = await api<{ product: Product }>(`/api/products/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
      setProducts(ps => (ps ?? []).map(p => (p.id === id ? { ...p, ...product } : p)));
      if (patch.price !== undefined) toast("Price updated");
    } catch (e) { toast((e as Error).message); }
  };

  const removeProduct = async (id: string) => {
    try {
      await api(`/api/products/${encodeURIComponent(id)}`, { method: "DELETE" });
      setProducts(ps => (ps ?? []).filter(p => p.id !== id));
      toast("Product removed");
    } catch (e) { toast((e as Error).message); }
  };

  const router = useRouter();
  const signOut = async () => {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <>
      <div className="demo-bar">Seller dashboard demo. Products, prices and orders are shared live with the store.</div>
      <header className="topbar">
        <Link className="brand" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logo" src="/logo.png" alt="" width={38} height={38} />
          <span>Alpanoes<small>Seller dashboard</small></span>
        </Link>
        <nav className="top-actions" style={{ marginLeft: "auto" }}>
          {storeUrl && <a className="btn ghost hide-sm" href={storeUrl} target="_blank" rel="noopener">View store ↗</a>}
          <button className="btn ghost" onClick={load}>Refresh</button>
          <button className="btn ghost" onClick={signOut}>Sign out</button>
        </nav>
      </header>

      <main className="admin">
        {error && <div className="error-box" style={{ marginBottom: 16 }}>{error}</div>}
        <div className="stats">
          {stats.map(([k, v]) => <div className="stat" key={k}><span>{k}</span><b>{products ? v : "…"}</b></div>)}
        </div>
        <div className="tabs" role="tablist">
          {(["orders", "inventory", "add"] as Tab[]).map(t => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
              {t === "orders" ? "Orders" : t === "inventory" ? "Inventory" : "Add product"}
            </button>
          ))}
        </div>

        {tab === "orders" && (
          <section>
            <div className="filter-row">
              {(Object.keys(FILTERS) as Filter[]).map(k => (
                <button key={k} className={`chip ${k === filter ? "on" : ""}`} onClick={() => setFilter(k)}>
                  {FILTERS[k].label}<span>{orders.filter(o => FILTERS[k].statuses.includes(o.status)).length}</span>
                </button>
              ))}
            </div>
            {!products && !error && <div className="muted">Loading…</div>}
            {products && !orders.some(o => FILTERS[filter].statuses.includes(o.status)) && (
              <div className="empty">{orders.length ? "Nothing here." : "No orders yet. Orders placed on the store show up here within 15 seconds."}</div>
            )}
            {orders.filter(o => FILTERS[filter].statuses.includes(o.status)).map(o => (
              <OrderCard key={o.id} o={o} onPatch={p => patchOrder(o.id, p)} />
            ))}
          </section>
        )}

        {tab === "inventory" && (
          <section>
            <p className="note" style={{ margin: "0 0 12px" }}>
              Change a price or stock here and the store updates straight away.
              {storeUrl && " “Copy link” gives a product link to paste in an Instagram story, bio or WhatsApp reply."}
            </p>
            <div className="table-wrap">
              <table>
                <thead><tr><th></th><th>Product</th><th>Price (₹)</th><th>Stock</th><th></th></tr></thead>
                <tbody>
                  {(products ?? []).map(p => (
                    <InventoryRow key={`${p.id}:${p.price}`} p={p} storeUrl={storeUrl} toast={toast}
                      onPrice={price => patchProduct(p.id, { price })}
                      onStock={d => patchProduct(p.id, { stockDelta: d })}
                      onDelete={() => removeProduct(p.id)} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === "add" && (
          <AddProduct onAdded={p => { setProducts(ps => [p, ...(ps ?? [])]); toast("Product added to the store"); setTab("inventory"); }} />
        )}
      </main>
      <div className={`toast ${toastMsg ? "show" : ""}`} role="status">{toastMsg}</div>
    </>
  );
}

function OrderCard({ o, onPatch }: { o: Order; onPatch: (p: Partial<Pick<Order, "status" | "courier" | "tracking">>) => void }) {
  const c = o.customer;
  const when = new Date(o.date).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div className="order">
      <div className="order-top">
        <span className="oid">{o.id}</span><span className={`pill ${o.status}`}>{o.status}</span>
        <span className="when">{when} · {o.payment}</span>
        <span className="amt">{inr(o.total)}</span>
      </div>
      <div className="order-grid">
        <div><h4>Items</h4>{o.items.map(i => <p key={i.id}>{i.qty} × {i.name}</p>)}</div>
        <div>
          <h4>Ship to</h4>
          <p><b>{c.name}</b> · {c.phone}</p>
          {c.email && <p className="muted small">{c.email}</p>}
          <p>{c.address}, {c.city}, {c.state} {c.pincode}</p>
        </div>
        <div className="order-ctrl">
          <h4>Update</h4>
          <select aria-label={`Status of ${o.id}`} value={o.status} onChange={e => onPatch({ status: e.target.value as OrderStatus })}>
            {ALL_STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          {/* Each box is keyed by its own saved value, so saving one never resets the other while you type. */}
          <div className="row">
            <input key={`c:${o.courier}`} aria-label="Courier" placeholder="Courier (e.g. DTDC)" defaultValue={o.courier}
              onBlur={e => { if (e.target.value.trim() !== o.courier) onPatch({ courier: e.target.value }); }} />
            <input key={`t:${o.tracking}`} aria-label="Tracking number" placeholder="Tracking no." defaultValue={o.tracking}
              onBlur={e => { if (e.target.value.trim() !== o.tracking) onPatch({ tracking: e.target.value }); }} />
          </div>
          <a className="btn wa small" target="_blank" rel="noopener" href={waLink(statusMessage(o), "91" + c.phone)}>
            Send update to customer on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}

function InventoryRow({ p, storeUrl, toast, onPrice, onStock, onDelete }: {
  p: Product; storeUrl?: string; toast: (m: string) => void;
  onPrice: (n: number) => void; onStock: (d: number) => void; onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <tr>
      <td><div className="thumb"><ProductArt cat={p.cat} /></div></td>
      <td><b>{p.name}</b><div className="muted small">{CATS[p.cat]} · {GRADES[p.grade].label} · new {inr(p.mrp)}</div></td>
      <td>
        <input className="price-in" type="number" min={1} defaultValue={p.price} aria-label={`Price of ${p.name}`}
          onBlur={e => { const v = Math.round(Number(e.target.value)); if (v > 0 && v !== p.price) onPrice(v); else e.target.value = String(p.price); }} />
      </td>
      <td>
        <div className="qty">
          <button onClick={() => onStock(-1)} aria-label="Less stock" disabled={p.stock <= 0}>−</button>
          <span>{p.stock}</span>
          <button onClick={() => onStock(1)} aria-label="More stock">+</button>
        </div>
        {p.stock <= 0 && <div className="sold-note">Sold out</div>}
      </td>
      <td style={{ whiteSpace: "nowrap" }}>
        {storeUrl && (
          <button className="btn small outline" onClick={() => {
            const url = `${storeUrl.replace(/\/$/, "")}/#p-${p.id}`;
            navigator.clipboard?.writeText(url).then(() => toast("Product link copied"), () => toast(url));
          }}>Copy link</button>
        )}{" "}
        {confirming ? (
          <>
            <button className="btn small danger" onClick={onDelete}>Remove</button>{" "}
            <button className="btn small ghost" onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : (
          <button className="btn small ghost" onClick={() => setConfirming(true)}>Delete</button>
        )}
      </td>
    </tr>
  );
}

function AddProduct({ onAdded }: { onAdded: (p: Product) => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    try {
      const { product } = await api<{ product: Product }>("/api/products", {
        method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      form.reset();
      onAdded(product);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="add-card">
      <form className="form" onSubmit={submit} noValidate>
        <div className="field full"><label htmlFor="a-name">Product name</label><input id="a-name" name="name" placeholder="e.g. Crucial 8GB DDR4 2400MHz Laptop RAM" /></div>
        <div className="field"><label htmlFor="a-cat">Category</label>
          <select id="a-cat" name="cat">{(Object.keys(CATS) as Category[]).map(k => <option key={k} value={k}>{CATS[k]}</option>)}</select></div>
        <div className="field"><label htmlFor="a-grade">Condition</label>
          <select id="a-grade" name="grade">{(Object.keys(GRADES) as Grade[]).map(k => <option key={k} value={k}>{GRADES[k].label}: {GRADES[k].desc.split(".")[0]}</option>)}</select></div>
        <div className="field"><label htmlFor="a-price">Your price (₹)</label><input id="a-price" name="price" type="number" min={1} /></div>
        <div className="field"><label htmlFor="a-mrp">New price / MRP (₹)</label><input id="a-mrp" name="mrp" type="number" min={1} /></div>
        <div className="field"><label htmlFor="a-stock">Stock</label><input id="a-stock" name="stock" type="number" min={0} defaultValue={1} /></div>
        <div className="field full"><label htmlFor="a-specs">Key details (one per line)</label>
          <textarea id="a-specs" name="specs" rows={4} placeholder={"8GB DDR4 SO-DIMM\n2400 MHz\nTested, health 100%"} /></div>
        {error && <div className="full error-box">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Adding…" : "Add to store"}</button>
      </form>
    </div>
  );
}
