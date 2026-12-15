import { connection, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/guards";
import { getWorkshopMapData, type MapFilters } from "@/lib/db/queries/map";

export async function GET(request: Request) {
  await connection();
  const auth = await requireApiSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const rangeParam = searchParams.get("range");
  const range: MapFilters["range"] =
    rangeParam === "today" || rangeParam === "7d" || rangeParam === "30d" || rangeParam === "all"
      ? rangeParam
      : "30d";

  const hazard = searchParams.get("hazard") ?? "all";
  const status = searchParams.get("status") ?? "open";

  const data = getWorkshopMapData({ range, hazard, status }, auth.session.role);
  return NextResponse.json(data);
}
