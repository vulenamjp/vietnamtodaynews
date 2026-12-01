"use server";

import { isAppError } from "@/server/errors";
import { setSaved } from "@/server/reading/reading";
import { getCurrentActor, getRequestContext } from "@/server/request";

/** Save / unsave an article (US-43). Anonymous callers get `needsLogin` (API: 401). */
export async function setSavedAction(articleId: string, saved: boolean): Promise<{ ok: boolean; saved?: boolean; needsLogin?: boolean; message?: string }> {
  try {
    setSaved(await getRequestContext(), await getCurrentActor(), articleId, saved);
    return { ok: true, saved };
  } catch (error) {
    if (isAppError(error)) return { ok: false, needsLogin: error.code === "unauthenticated", message: error.message };
    throw error;
  }
}
