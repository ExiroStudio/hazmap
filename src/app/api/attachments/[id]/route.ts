import { connection } from "next/server";
import { serveAttachmentById } from "@/lib/attachments-serve";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await params;
  return serveAttachmentById(request, id);
}
