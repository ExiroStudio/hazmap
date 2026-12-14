import { connection, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";

export async function GET() {
  await connection();
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  return NextResponse.json({ user: session });
}
