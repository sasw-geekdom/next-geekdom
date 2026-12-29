import { RequestList } from "@/components/admin/request-list";

export const metadata = { title: "Event requests" };

export default async function Page(props: PageProps<"/portal/admin/event-requests">) {
  return <RequestList kind="event" params={await props.searchParams} />;
}
