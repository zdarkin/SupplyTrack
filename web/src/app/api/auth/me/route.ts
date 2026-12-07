import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth/server";

export async function GET() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { error: "Session expired. Sign in again." },
      { status: 401 }
    );
  }
  return NextResponse.json({ user });
}
