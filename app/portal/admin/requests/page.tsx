import { redirect } from "next/navigation";
import { INQUIRY_KINDS, REQUEST_PATHS, type InquiryKind } from "@/lib/inquiries";

/** The three kinds shared this page until December 2026. Old bookmarks land on the right one. */
export default async function Page(props: PageProps<"/portal/admin/requests">) {
  const { kind } = await props.searchParams;
  redirect(REQUEST_PATHS[INQUIRY_KINDS.includes(kind as InquiryKind) ? (kind as InquiryKind) : "event"]);
}
