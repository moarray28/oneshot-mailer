"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export default function NewCampaignPage() {
  const router = useRouter();

  const [campaign, setCampaign] = useState({
    name: "",
    subject: "",
    body: "Hi {{name}},\n\nI came across {{company}} and wanted to reach out.\n\nBest regards,",
    delayMs: 2500,
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setCampaign((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      setLoading(true);
      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...campaign,
          delayMs: Number(campaign.delayMs) || 2500,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Unable to create campaign.");
        return;
      }

      router.push(`/campaigns/${data.id}`);
    } catch {
      setError("Unable to create campaign.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <div className="mx-auto max-w-4xl px-8 py-12">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold tracking-tight">
              Create Campaign
            </h1>
            <p className="mt-2 text-base text-[var(--muted-foreground)]">
              Define your cold email template, then upload a CSV to queue recipients.
            </p>
          </div>

          <Button
            variant="outline"
            onClick={() => router.push("/campaigns")}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
        </div>

        <Card className="rounded-[28px] border border-[var(--border)] bg-white shadow-xl">
          <CardContent className="p-8">
            <form onSubmit={handleSubmit} className="space-y-6">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-semibold">Campaign Name</label>
                <Input
                  name="name"
                  required
                  value={campaign.name}
                  onChange={handleChange}
                  placeholder="December Cold Outreach"
                  className="h-12 rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold">Email Subject</label>
                <Input
                  name="subject"
                  required
                  value={campaign.subject}
                  onChange={handleChange}
                  placeholder="Quick question for {{company}}"
                  className="h-12 rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-semibold">Email Body</label>
                  <span className="text-xs text-slate-500">
                    Placeholders: {"{{name}}"}, {"{{company}}"}, {"{{email}}"}
                  </span>
                </div>
                <Textarea
                  name="body"
                  required
                  value={campaign.body}
                  onChange={handleChange}
                  rows={10}
                  placeholder="Write your personalized cold email..."
                  className="resize-none rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-semibold">
                  Delay Between Queued Emails (ms)
                </label>
                <Input
                  name="delayMs"
                  type="number"
                  min={0}
                  max={60000}
                  value={campaign.delayMs}
                  onChange={handleChange}
                  className="h-11 w-48 rounded-xl"
                />
                <p className="text-xs text-slate-500">
                  Recommended: 2500ms (2.5s) to avoid SMTP rate limits.
                </p>
              </div>

              <div className="flex justify-end gap-4 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/campaigns")}
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  disabled={loading}
                  className="bg-[#7C8F5B] px-8 text-white hover:bg-[#6A7C4C]"
                >
                  <Save className="mr-2 h-4 w-4" />
                  {loading ? "Saving..." : "Save Campaign"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
