import { Suspense } from "react";
import { connection } from "next/server";
import { getCurrentSession } from "@/lib/auth/guards";
import { getEnv } from "@/lib/env";
import { LoginForm } from "@/components/auth/login-form";

async function MasukContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  await connection();
  const params = await searchParams;
  const env = getEnv();
  const session = await getCurrentSession();

  const nextPath =
    params.next && params.next.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : "/peta";

  return (
    <LoginForm
      demoMode={env.DEMO_MODE}
      nextPath={nextPath}
      initialError={params.error}
      currentUser={
        session
          ? { name: session.name, email: session.email, role: session.role }
          : null
      }
    />
  );
}

export default function MasukPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense
        fallback={
          <div className="mx-auto max-w-xl rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground">
            Memuat halaman masuk...
          </div>
        }
      >
        <MasukContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
