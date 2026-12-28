"use server";

import { revalidatePath, updateTag } from "next/cache";
import { Timestamp } from "firebase-admin/firestore";
import { adminAllowed } from "@/lib/auth/session";
import { MANAGEMENT_ONLY_MESSAGE } from "@/lib/auth/roles";
import { logActivity } from "@/lib/admin/activity";
import { CLOSABLE, LAUNCH_TAG, launchRef, type LaunchTaskId } from "@/lib/admin/launch-tasks";

const NAMES: Record<string, string> = { invite: "Invite members to the portal", setup: "Members finish setting up" };

/** Close a people task that's done enough, or open it again. Management; logged. Changes no member. */
export async function setLaunchTaskClosed(id: LaunchTaskId, closed: boolean): Promise<{ ok: boolean; message: string }> {
  const admin = await adminAllowed("members.money");
  if (!admin) return { ok: false, message: MANAGEMENT_ONLY_MESSAGE };
  if (!CLOSABLE.includes(id)) return { ok: false, message: "That task finishes on its own." };
  await launchRef().set({ closed: { [id]: closed ? { by: admin.name || admin.email, at: Timestamp.now() } : null } }, { merge: true });
  await logActivity(admin, { area: "members", action: `${closed ? "closed" : "reopened"} the launch task`, label: NAMES[id], href: "/portal/admin/launch" });
  updateTag(LAUNCH_TAG);
  revalidatePath("/portal/admin", "layout");
  return { ok: true, message: closed ? "Closed." : "Open again." };
}
