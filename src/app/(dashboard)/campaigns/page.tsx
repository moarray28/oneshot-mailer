import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Mail, Plus, Circle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function CampaignsPage() {
  const owner = await getSessionOwner();
  if (!owner) {
    redirect("/login");
  }

  const campaigns = await prisma.campaign.findMany({
    where: { ownerId: owner.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <main className="min-h-screen bg-[#FAFBF8]">
      <div className="mx-auto max-w-7xl px-8 py-12">
        <div className="mb-10 flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold tracking-tight text-slate-800">
              Campaigns
            </h1>
            <p className="mt-2 text-base text-slate-500">
              Manage your cold-email campaigns and CSV queues.
            </p>
          </div>

          <Link href="/campaigns/new">
            <Button className="h-11 rounded-2xl bg-[#7C8F5B] px-6 text-white shadow-sm hover:bg-[#6D8150]">
              <Plus className="mr-2 h-5 w-5" />
              New Campaign
            </Button>
          </Link>
        </div>

        {campaigns.length === 0 ? (
          <Card className="rounded-3xl border border-[#E7ECE4] bg-white shadow-sm">
            <CardContent className="py-20 text-center">
              <Mail className="mx-auto mb-6 h-12 w-12 text-[#7C8F5B]" />
              <h2 className="mb-3 text-2xl font-semibold">No Campaigns Yet</h2>
              <p className="mb-8 text-slate-500">
                Create your first campaign to start queuing emails.
              </p>
              <Link href="/campaigns/new">
                <Button className="rounded-xl bg-[#7C8F5B] text-white hover:bg-[#6D8150]">
                  Create Campaign
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
            {campaigns.map((campaign) => (
              <Link key={campaign.id} href={`/campaigns/${campaign.id}`}>
                <Card className="h-full rounded-3xl border border-[#E7ECE4] bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
                  <CardHeader>
                    <div className="mb-4 flex items-center justify-between">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F6EF]">
                        <Mail className="h-6 w-6 text-[#7C8F5B]" />
                      </div>
                      <span className="rounded-full bg-[#F2F5EE] px-3 py-1 text-xs font-semibold text-[#7C8F5B]">
                        {campaign.status}
                      </span>
                    </div>

                    <h2 className="text-xl font-semibold text-slate-800">
                      {campaign.name}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-500">
                      {campaign.subject}
                    </p>
                  </CardHeader>

                  <CardContent className="space-y-3 text-sm">
                    <hr className="border-[#ECEFE9]" />

                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-slate-600">
                        <Circle className="h-2 w-2 fill-[#A4B48A] text-[#A4B48A]" />
                        <span>Queue Progress</span>
                      </div>
                      <span className="font-semibold text-slate-800">
                        {campaign.sentCount}/{campaign.totalQueued} sent
                      </span>
                    </div>

                    {campaign.domainIssueCount > 0 && (
                      <div className="flex items-center justify-between text-red-600">
                        <span>Domain Issues</span>
                        <span className="font-semibold">
                          {campaign.domainIssueCount} marked red
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-slate-500">
                      <div className="flex items-center gap-2">
                        <CalendarDays className="h-4 w-4 text-slate-400" />
                        <span>Created</span>
                      </div>
                      <span>{campaign.createdAt.toLocaleDateString()}</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
