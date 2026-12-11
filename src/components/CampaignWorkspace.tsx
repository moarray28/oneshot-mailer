"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Mail,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export interface QueueJobView {
  id: string;
  recipientName: string;
  recipientEmail: string;
  recipientDomain: string;
  company: string;
  status: string;
  isDomainIssue: boolean;
  failureReason: string | null;
  errorCode: string | null;
  smtpResponse: string | null;
  messageId: string | null;
  queuedAt: string;
  processedAt: string | null;
}

export interface CampaignView {
  id: string;
  name: string;
  subject: string;
  body: string;
  attachmentName: string | null;
  status: string;
  delayMs: number;
  totalQueued: number;
  sentCount: number;
  failedCount: number;
  domainIssueCount: number;
  summarySentAt: string | null;
  completedAt: string | null;
  createdAt: string;
  ownerEmail: string;
  jobs: QueueJobView[];
}

type FilterTab = "ALL" | "QUEUED" | "SENT" | "FAILED" | "DOMAIN_ISSUE";

export function CampaignWorkspace({
  initialCampaign,
}: {
  initialCampaign: CampaignView;
}) {
  const router = useRouter();
  const [campaign, setCampaign] = useState<CampaignView>(initialCampaign);
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const csvInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  const refreshCampaign = useCallback(async () => {
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as CampaignView;
      setCampaign(data);
    } catch {
      // Ignore transient polling errors
    }
  }, [campaign.id]);

  // Poll automatically while queue is actively sending
  useEffect(() => {
    if (campaign.status !== "SENDING") return;
    const interval = setInterval(() => {
      void refreshCampaign();
    }, 2000);
    return () => clearInterval(interval);
  }, [campaign.status, refreshCampaign]);

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyAction("csv");
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/campaigns/${campaign.id}/csv`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to import CSV.",
        });
        return;
      }

      setNotice({
        type: "success",
        text: [
          `Added ${data.enqueued} email(s) to the persistent queue.`,
          data.skippedMissingEmail
            ? `Skipped ${data.skippedMissingEmail} row(s) with no email address.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      });
      await refreshCampaign();
    } catch {
      setNotice({ type: "error", text: "Error uploading CSV file." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAttachmentUpload(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setBusyAction("attachment");
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/campaigns/${campaign.id}/attachment`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Failed to upload attachment.",
        });
        return;
      }

      setNotice({
        type: "success",
        text: `Attachment "${data.attachmentName}" saved.`,
      });
      await refreshCampaign();
    } catch {
      setNotice({ type: "error", text: "Error uploading attachment." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartQueue() {
    setBusyAction("send");
    setNotice(null);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/send`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Unable to start queue.",
        });
        return;
      }

      setNotice({
        type: "success",
        text: data.message || "Queue started.",
      });
      await refreshCampaign();
    } catch {
      setNotice({ type: "error", text: "Failed to start mail queue." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePauseQueue() {
    setBusyAction("pause");
    setNotice(null);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/pause`, {
        method: "POST",
      });
      if (!res.ok) {
        const data = await res.json();
        setNotice({ type: "error", text: data.error || "Unable to pause." });
        return;
      }
      setNotice({ type: "success", text: "Queue paused." });
      await refreshCampaign();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRetryFailed(includeDomainIssues: boolean) {
    setBusyAction("retry");
    setNotice(null);
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ includeDomainIssues }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "No eligible failed emails to retry.",
        });
        return;
      }
      setNotice({
        type: "success",
        text: `Requeued ${data.requeued} failed email(s).`,
      });
      await refreshCampaign();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteCampaign() {
    if (!confirm("Delete this campaign and all queued emails?")) return;
    setBusyAction("delete");
    try {
      const res = await fetch(`/api/campaigns/${campaign.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        setNotice({ type: "error", text: data.error || "Unable to delete." });
        return;
      }
      router.push("/campaigns");
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  function downloadSampleCsv() {
    const sample =
      "name,email,company\nAlex Johnson,alex@example.com,Example Corp\nSam Lee,sam@invalid-nonexistent-domain-xyz123.com,Broken Domain Inc\n";
    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample-recipients.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const queuedCount = campaign.jobs.filter(
    (j) => j.status === "QUEUED" || j.status === "PROCESSING"
  ).length;
  const processedCount = campaign.sentCount + campaign.failedCount;
  const progressPct =
    campaign.totalQueued > 0
      ? Math.round((processedCount / campaign.totalQueued) * 100)
      : 0;

  const filteredJobs = campaign.jobs.filter((job) => {
    if (filter === "QUEUED")
      return job.status === "QUEUED" || job.status === "PROCESSING";
    if (filter === "SENT") return job.status === "SENT";
    if (filter === "FAILED") return job.status === "FAILED";
    if (filter === "DOMAIN_ISSUE")
      return job.status === "FAILED" && job.isDomainIssue;
    return true;
  });

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <div className="mx-auto max-w-7xl px-6 py-10">
        {/* Header */}
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/campaigns">
              <Button variant="outline" size="sm" className="rounded-xl">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to Campaigns
              </Button>
            </Link>

            <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900">
              {campaign.name}
            </h1>
            <p className="mt-1.5 text-base text-slate-500">
              Subject: <span className="font-medium text-slate-700">{campaign.subject}</span>
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="rounded-full bg-[#F2F5EE] px-4 py-1.5 text-xs font-bold tracking-wide text-[#5D6E41]">
              {campaign.status}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={refreshCampaign}
              className="rounded-xl"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={campaign.status === "SENDING" || busyAction !== null}
              onClick={handleDeleteCampaign}
              className="rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </div>

        {notice && (
          <div
            className={`mb-6 rounded-2xl border px-5 py-3.5 text-sm font-medium ${
              notice.type === "error"
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {notice.text}
          </div>
        )}

        {campaign.summarySentAt && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl border border-[#DCE6CE] bg-[#F5F8F1] px-5 py-3.5 text-sm text-[#495930]">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#6A7C4C]" />
            <span>
              Completion summary email sent to{" "}
              <strong>{campaign.ownerEmail}</strong> on{" "}
              {new Date(campaign.summarySentAt).toLocaleString()}.
            </span>
          </div>
        )}

        {/* Stats */}
        <div className="mb-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="rounded-3xl border-0 shadow-md">
            <CardContent className="p-6">
              <Clock className="mb-3 h-5 w-5 text-slate-500" />
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Total Queued
              </p>
              <p className="mt-1 text-3xl font-bold text-slate-900">
                {campaign.totalQueued}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {queuedCount} waiting
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 shadow-md">
            <CardContent className="p-6">
              <CheckCircle2 className="mb-3 h-5 w-5 text-emerald-600" />
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Successful
              </p>
              <p className="mt-1 text-3xl font-bold text-emerald-600">
                {campaign.sentCount}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 shadow-md">
            <CardContent className="p-6">
              <Mail className="mb-3 h-5 w-5 text-amber-600" />
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Total Failed
              </p>
              <p className="mt-1 text-3xl font-bold text-amber-600">
                {campaign.failedCount}
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border border-red-200 bg-red-50/60 shadow-md">
            <CardContent className="p-6">
              <AlertTriangle className="mb-3 h-5 w-5 text-red-600" />
              <p className="text-xs font-medium uppercase tracking-wider text-red-700">
                Domain Issues (Marked Red)
              </p>
              <p className="mt-1 text-3xl font-bold text-red-600">
                {campaign.domainIssueCount}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Progress Bar */}
        {campaign.totalQueued > 0 && (
          <Card className="mb-8 rounded-3xl border-0 shadow-md">
            <CardContent className="p-6">
              <div className="mb-2 flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-700">
                  Queue Progress
                </span>
                <span className="font-medium text-slate-600">
                  {processedCount} / {campaign.totalQueued} processed ({progressPct}%)
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#7C8F5B] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </CardContent>
          </Card>
        )}

        {/* Actions + Template Preview */}
        <div className="mb-8 grid gap-8 lg:grid-cols-2">
          <Card className="rounded-3xl border-0 shadow-md">
            <CardContent className="space-y-4 p-7">
              <h2 className="text-xl font-semibold text-slate-900">
                Queue Controls
              </h2>

              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
              <input
                ref={attachmentInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={handleAttachmentUpload}
                className="hidden"
              />

              <div className="grid gap-3 sm:grid-cols-2">
                <Button
                  variant="outline"
                  disabled={busyAction !== null}
                  onClick={() => csvInputRef.current?.click()}
                  className="h-11 rounded-xl"
                >
                  <Upload className="mr-2 h-4 w-4" />
                  {busyAction === "csv" ? "Importing CSV..." : "Upload CSV to Queue"}
                </Button>

                <Button
                  variant="outline"
                  disabled={busyAction !== null}
                  onClick={() => attachmentInputRef.current?.click()}
                  className="h-11 rounded-xl"
                >
                  <FileText className="mr-2 h-4 w-4" />
                  {busyAction === "attachment"
                    ? "Uploading..."
                    : campaign.attachmentName
                      ? `PDF: ${campaign.attachmentName}`
                      : "Attach Resume / PDF"}
                </Button>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                {campaign.status === "SENDING" ? (
                  <Button
                    onClick={handlePauseQueue}
                    disabled={busyAction !== null}
                    className="h-11 flex-1 rounded-xl bg-amber-600 text-white hover:bg-amber-700"
                  >
                    <Pause className="mr-2 h-4 w-4" />
                    Pause Queue
                  </Button>
                ) : (
                  <Button
                    onClick={handleStartQueue}
                    disabled={queuedCount === 0 || busyAction !== null}
                    className="h-11 flex-1 rounded-xl bg-[#7C8F5B] text-white hover:bg-[#6A7C4C]"
                  >
                    <Play className="mr-2 h-4 w-4" />
                    {busyAction === "send"
                      ? "Starting..."
                      : `Start Sending (${queuedCount} queued)`}
                  </Button>
                )}

                {campaign.failedCount > 0 && campaign.status !== "SENDING" && (
                  <Button
                    variant="outline"
                    onClick={() => handleRetryFailed(false)}
                    disabled={busyAction !== null}
                    className="h-11 rounded-xl"
                  >
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Retry Non-Domain Failures
                  </Button>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                <span>
                  CSV columns: <code>name</code>, <code>email</code>,{" "}
                  <code>company</code>
                </span>
                <button
                  type="button"
                  onClick={downloadSampleCsv}
                  className="inline-flex items-center gap-1 font-medium text-[#5D6E41] hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Sample CSV
                </button>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 shadow-md">
            <CardContent className="p-7">
              <h2 className="mb-3 text-xl font-semibold text-slate-900">
                Email Template Preview
              </h2>
              <div className="max-h-52 overflow-y-auto whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[var(--secondary)] p-4 text-sm leading-relaxed text-slate-700">
                {campaign.body}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Queue Table */}
        <Card className="rounded-3xl border-0 shadow-md">
          <CardContent className="p-7">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">
                  Mail Queue ({filteredJobs.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Emails with DNS, MX, or domain issues are automatically marked in red.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["ALL", "All"],
                    ["QUEUED", "Queued"],
                    ["SENT", "Sent"],
                    ["FAILED", "Failed"],
                    ["DOMAIN_ISSUE", "Domain Issues (Red)"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      filter === key
                        ? key === "DOMAIN_ISSUE"
                          ? "bg-red-600 text-white"
                          : "bg-[#7C8F5B] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredJobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 py-14 text-center text-sm text-slate-500">
                No queued emails match this filter. Upload a CSV above to populate the queue.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-3">Recipient</th>
                      <th className="px-4 py-3">Company</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Details / Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredJobs.map((job) => {
                      const isRed = job.status === "FAILED" && job.isDomainIssue;

                      return (
                        <tr
                          key={job.id}
                          className={
                            isRed
                              ? "border-l-4 border-l-red-600 bg-red-50/90 text-red-900"
                              : "hover:bg-slate-50/70"
                          }
                        >
                          <td className="px-4 py-3.5">
                            <div
                              className={`font-semibold ${
                                isRed ? "text-red-700" : "text-slate-900"
                              }`}
                            >
                              {job.recipientEmail}
                            </div>
                            {job.recipientName && (
                              <div className="text-xs opacity-75">
                                {job.recipientName}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600">
                            {job.company || "-"}
                          </td>
                          <td className="px-4 py-3.5">
                            {isRed ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-bold text-white">
                                <AlertTriangle className="h-3 w-3" />
                                DOMAIN ISSUE
                              </span>
                            ) : job.status === "SENT" ? (
                              <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                                SENT
                              </span>
                            ) : job.status === "FAILED" ? (
                              <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                FAILED
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                                {job.status}
                              </span>
                            )}
                          </td>
                          <td className="max-w-md px-4 py-3.5 text-xs">
                            {job.status === "SENT" ? (
                              <span className="text-slate-500">
                                {job.smtpResponse || "Delivered"}
                              </span>
                            ) : job.failureReason ? (
                              <span
                                className={
                                  isRed
                                    ? "font-medium text-red-700"
                                    : "text-amber-800"
                                }
                              >
                                {job.failureReason}
                              </span>
                            ) : (
                              <span className="text-slate-400">
                                Waiting in queue
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
