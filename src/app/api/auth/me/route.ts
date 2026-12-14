import { connection, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";
import { getEnv } from "@/lib/env";

export async function GET() {
  await connection();
  const session = await getCurrentSession();
  const workshopName = getEnv().WORKSHOP_NAME;
  if (!session) {
    return NextResponse.json({ user: null, workshopName }, { status: 200 });
  }
  return NextResponse.json({ user: session, workshopName });
}
