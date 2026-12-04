import { redirect } from "next/navigation";

/** The list of emails to members lives on the Emails page itself now. */
export default function MemberEmailsPage() {
  redirect("/portal/admin/emails");
}
