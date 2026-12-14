import { connection } from "next/server";
import pkg from "../../../../package.json";

export async function GET() {
  await connection();
  return Response.json({
    ok: true,
    version: pkg.version,
    db: "pending",
    timestamp: new Date().toISOString(),
  });
}
