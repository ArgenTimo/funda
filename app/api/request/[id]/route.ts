import { getDb } from "@/server/db";
import { getRequestStatus } from "@/server/services/listener-requests";

// The status of one request, for the device that holds its token (docs/04, docs/05).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const status = await getRequestStatus(getDb(), id, token);
  const headers = { "cache-control": "no-store" };
  return status ? Response.json(status, { headers }) : Response.json({ error: "not_found" }, { status: 404, headers });
}
