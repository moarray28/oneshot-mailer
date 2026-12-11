import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const owner = await getSessionOwner();
  if (!owner) {
    redirect("/login");
  }

  const campaigns = await prisma.campaign.findMany({
    where: { ownerId: owner.id },
    orderBy: { createdAt: "desc" },
  });

  const totalCampaigns = campaigns.length;
  const totalQueued = campaigns.reduce((acc, c) => acc + c.totalQueued, 0);
  const totalSent = campaigns.reduce((acc, c) => acc + c.sentCount, 0);
  const totalFailed = campaigns.reduce((acc, c) => acc + c.failedCount, 0);
  const totalDomainIssues = campaigns.reduce(
    (acc, c) => acc + c.domainIssueCount,
    0
  );

  return (
    <main className="px-8 py-12">
      <div className="mx-auto max-w-7xl space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-slate-900">
              Dashboard
            </h1>
            <p className="mt-2 text-base text-slate-500">
              Queue-backed cold outreach locked to{" "}
              <span className="font-semibold text-slate-700">{owner.email}</span>
            </p>
          </div>

          <div className="flex gap-3">
            <Link href="/settings">
              <Button variant="outline" className="h-11 rounded-xl px-6">
                Settings
              </Button>
            </Link>

            <Link href="/campaigns/new">
              <Button className="h-11 rounded-xl bg-[#7C8F5B] px-6 text-white hover:bg-[#6A7C4C]">
                + New Campaign
              </Button>
            </Link>
          </div>
        </div>

        <section className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          <Card className="rounded-3xl border-0 shadow-md shadow-slate-200/40">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-slate-500">
                Campaigns
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold text-slate-900">
                {totalCampaigns}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 shadow-md shadow-slate-200/40">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-slate-500">
                Queued Mails
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold text-slate-900">{totalQueued}</p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 shadow-md shadow-slate-200/40">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-slate-500">
                Emails Sent
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold text-emerald-600">{totalSent}</p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 shadow-md shadow-slate-200/40">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-slate-500">
                Failed / Domain Issues
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-bold text-red-600">
                {totalFailed}
                {totalDomainIssues > 0 && (
                  <span className="ml-2 text-sm font-semibold text-red-500">
                    ({totalDomainIssues} domain)
                  </span>
                )}
              </p>
            </CardContent>
          </Card>
        </section>

        <Card className="rounded-3xl border-0 shadow-md shadow-slate-200/40">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-2xl">Recent Campaigns</CardTitle>
              <p className="mt-1 text-sm text-slate-500">
                Upload a CSV to queue emails, send them, and receive a completion summary.
              </p>
            </div>

            <Link href="/campaigns">
              <Button variant="outline">View All</Button>
            </Link>
          </CardHeader>

          <CardContent>
            {campaigns.length === 0 ? (
              <div className="flex h-60 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50">
                <div className="text-center">
                  <p className="text-lg font-medium">No Campaigns Yet</p>
                  <p className="mt-2 text-sm text-slate-500">
                    Create your first campaign to upload a CSV and start the mail queue.
                  </p>
                  <Link href="/campaigns/new">
                    <Button className="mt-6 bg-[#7C8F5B] text-white hover:bg-[#6A7C4C]">
                      Create Campaign
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {campaigns.slice(0, 6).map((campaign) => (
                  <Link
                    key={campaign.id}
                    href={`/campaigns/${campaign.id}`}
                  >
                    <Card className="h-full rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 hover:border-[#7C8F5B] hover:shadow-lg">
                      <CardHeader>
                        <CardTitle className="line-clamp-1">
                          {campaign.name}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-sm">
                        <p className="line-clamp-2 text-slate-500">
                          {campaign.subject}
                        </p>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Status</span>
                          <span className="rounded-full bg-[#F2F5EE] px-3 py-1 text-xs font-semibold text-[#5D6E41]">
                            {campaign.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span>
                            {campaign.sentCount}/{campaign.totalQueued} sent
                          </span>
                          {campaign.domainIssueCount > 0 && (
                            <span className="font-semibold text-red-600">
                              {campaign.domainIssueCount} domain issue(s)
                            </span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
