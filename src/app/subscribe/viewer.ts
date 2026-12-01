import "server-only";

import type { SubscribeViewer } from "@/components/subscription/subscription-plans";
import { getPlanView } from "@/server/plans/plans";
import { getCurrentActor, getRequestContext } from "@/server/request";

/** Where the viewer stands in the subscribe flow (US-06); shared by /subscribe and /subscribe/confirm. */
export async function subscribeViewerState(): Promise<SubscribeViewer> {
  const actor = await getCurrentActor();
  if (actor.kind === "anonymous") return "anonymous";
  if (actor.user.role !== "member") return "editorial";
  if (!actor.user.emailVerifiedAt) return "unverified";
  const plan = getPlanView(await getRequestContext(), actor.user.id);
  if (plan.status === "active") return "active";
  if (plan.status === "pending") return "pending";
  return "eligible";
}
