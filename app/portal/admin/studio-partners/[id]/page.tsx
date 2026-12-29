import { RequestPage, requestTitle } from "@/components/admin/request-page";

export async function generateMetadata(props: PageProps<"/portal/admin/studio-partners/[id]">) {
  return requestTitle((await props.params).id);
}

export default async function Page(props: PageProps<"/portal/admin/studio-partners/[id]">) {
  return <RequestPage kind="partner" id={(await props.params).id} params={await props.searchParams} />;
}
