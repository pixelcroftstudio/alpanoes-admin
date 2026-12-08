import { AdminError, updateOrder } from "@/lib/db";

// Change an order's status, courier or tracking number.
export async function PATCH(request: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const { id } = await ctx.params;
  const body = await request.json().catch(() => ({}));
  try {
    const order = await updateOrder(id, { status: body.status, courier: body.courier, tracking: body.tracking });
    return Response.json({ order });
  } catch (e) {
    if (e instanceof AdminError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
