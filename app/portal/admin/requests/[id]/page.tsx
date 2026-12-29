import { notFound, redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { getInquiry } from "@/lib/admin/inquiries";
import { requestHref } from "@/lib/inquiries";

/** ONE REQUEST, WHICHEVER KIND — the address in every staff email and Slack message. Sends you to its own page. */
export default async function Page(props: PageProps<"/portal/admin/requests/[id]">) {
  await requireAdmin();
  const i = await getInquiry((await props.params).id);
  if (!i) notFound();
  redirect(requestHref(i));
}
