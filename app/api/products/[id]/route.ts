import { AdminError, deleteProduct, updateProduct } from "@/lib/db";

function fail(e: unknown) {
  if (e instanceof AdminError) return Response.json({ error: e.message }, { status: e.status });
  throw e;
}

// Change a price, or add/remove stock ({ stockDelta: 1 } or -1).
export async function PATCH(request: Request, ctx: RouteContext<"/api/products/[id]">) {
  const { id } = await ctx.params;
  const body = await request.json().catch(() => ({}));
  try {
    return Response.json({ product: await updateProduct(id, { price: body.price, stockDelta: body.stockDelta }) });
  } catch (e) { return fail(e); }
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/products/[id]">) {
  const { id } = await ctx.params;
  try {
    await deleteProduct(id);
    return Response.json({ ok: true });
  } catch (e) { return fail(e); }
}
