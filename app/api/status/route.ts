import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const hasKey = Boolean(process.env.CLOTHSY_API_KEY);
  return NextResponse.json({
    provider: "clothsy",
    credentialsPresent: hasKey,
    integrationReady: false,
    state: hasKey ? "adapter-pending" : "waiting-for-credentials",
  });
}
