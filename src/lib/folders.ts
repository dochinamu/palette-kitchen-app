import { ensureAnonymousSession, getSupabaseClient } from "@/lib/supabase";
import type { Folder } from "@/types/recipe";

export function normalizeFolderRow(row: Record<string, unknown>): Folder {
  return {
    id: String(row.id ?? ""),
    user_id: String(row.user_id ?? ""),
    name: typeof row.name === "string" ? row.name : "",
    created_at: typeof row.created_at === "string" ? row.created_at : "",
  };
}

export async function fetchUserFolderRows(userId: string): Promise<Folder[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return [];
  }

  const { data, error } = await supabase
    .from("folders")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) =>
    normalizeFolderRow(row as Record<string, unknown>),
  );
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function fetchFolderById(
  folderId: string,
  userId: string,
): Promise<Folder | null> {
  if (!UUID_PATTERN.test(folderId)) {
    return null;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase
    .from("folders")
    .select("*")
    .eq("id", folderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return normalizeFolderRow(data as Record<string, unknown>);
}

export async function createUserFolder(params: {
  userId?: string | null;
  name: string;
}): Promise<Folder> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  let activeUserId = params.userId ?? null;
  if (!activeUserId) {
    const anonymousUser = await ensureAnonymousSession();
    activeUserId = anonymousUser?.id ?? null;
  }

  if (!activeUserId) {
    throw new Error("Anonymous user session is unavailable.");
  }

  const trimmedName = params.name.trim();
  if (!trimmedName) {
    throw new Error("Folder name is required.");
  }

  const { data, error } = await supabase
    .from("folders")
    .insert({
      user_id: activeUserId,
      name: trimmedName,
    })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeFolderRow(data as Record<string, unknown>);
}

export async function renameUserFolder(params: {
  folderId: string;
  userId: string;
  name: string;
}): Promise<Folder> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const trimmedName = params.name.trim();
  if (!trimmedName) {
    throw new Error("Folder name is required.");
  }

  const { data, error } = await supabase
    .from("folders")
    .update({ name: trimmedName })
    .eq("id", params.folderId)
    .eq("user_id", params.userId)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return normalizeFolderRow(data as Record<string, unknown>);
}

export async function deleteUserFolder(params: {
  folderId: string;
  userId: string;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase is not configured.");
  }

  const { error } = await supabase
    .from("folders")
    .delete()
    .eq("id", params.folderId)
    .eq("user_id", params.userId);

  if (error) {
    throw error;
  }
}
