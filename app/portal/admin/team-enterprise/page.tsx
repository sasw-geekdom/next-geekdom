import { RequestList } from "@/components/admin/request-list";

export const metadata = { title: "Team & Enterprise" };

export default async function Page(props: PageProps<"/portal/admin/team-enterprise">) {
  return <RequestList kind="team" params={await props.searchParams} />;
}
