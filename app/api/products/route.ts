import { AdminError, addProduct, validateProduct } from "@/lib/db";

// Add a new listing to the store.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { product, error } = validateProduct(body);
  if (!product) return Response.json({ error }, { status: 400 });
  try {
    return Response.json({ product: await addProduct(product) }, { status: 201 });
  } catch (e) {
    if (e instanceof AdminError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
