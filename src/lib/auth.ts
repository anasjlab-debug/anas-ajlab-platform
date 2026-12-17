import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

export type Viewer = { id: string; isAdmin: boolean; profile: { username: string; display_name: string; avatar_url: string | null } | null } | null;

/** Current signed-in reader (verified with the Auth server) or null. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase.from("profiles").select("username, display_name, avatar_url").eq("id", data.user.id).maybeSingle(),
    supabase.rpc("is_admin"),
  ]);
  return { id: data.user.id, isAdmin: isAdmin === true, profile };
});

export async function requireUser(next = "/") {
  const viewer = await getViewer();
  if (!viewer) redirect(`/auth/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

/** Server-side administrator gate. The database re-checks via RLS on every write. */
export async function requireAdmin() {
  const viewer = await getViewer();
  if (!viewer) redirect("/auth/login?next=/studio");
  if (!viewer.isAdmin) redirect("/");
  return viewer;
}
