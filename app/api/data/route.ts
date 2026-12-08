import { AdminError, listOrders, listProducts } from "@/lib/db";

// Everything the dashboard shows: products with stock, and all orders.
export async function GET() {
  try {
    const [products, orders] = await Promise.all([listProducts(), listOrders()]);
    return Response.json({ products, orders });
  } catch (e) {
    if (e instanceof AdminError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
