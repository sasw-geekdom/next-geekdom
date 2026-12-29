import { RequestList } from "@/components/admin/request-list";

export const metadata = { title: "Studio partners" };

export default async function Page(props: PageProps<"/portal/admin/studio-partners">) {
  return <RequestList kind="partner" params={await props.searchParams} />;
}
