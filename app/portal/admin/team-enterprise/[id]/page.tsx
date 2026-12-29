import { RequestPage, requestTitle } from "@/components/admin/request-page";

export async function generateMetadata(props: PageProps<"/portal/admin/team-enterprise/[id]">) {
  return requestTitle((await props.params).id);
}

export default async function Page(props: PageProps<"/portal/admin/team-enterprise/[id]">) {
  return <RequestPage kind="team" id={(await props.params).id} params={await props.searchParams} />;
}
