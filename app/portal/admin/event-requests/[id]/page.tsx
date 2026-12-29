import { RequestPage, requestTitle } from "@/components/admin/request-page";

export async function generateMetadata(props: PageProps<"/portal/admin/event-requests/[id]">) {
  return requestTitle((await props.params).id);
}

export default async function Page(props: PageProps<"/portal/admin/event-requests/[id]">) {
  return <RequestPage kind="event" id={(await props.params).id} params={await props.searchParams} />;
}
