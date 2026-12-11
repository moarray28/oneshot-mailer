"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Key,
  Mail,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SettingsPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [lockedDomain, setLockedDomain] = useState("");
  const [senderName, setSenderName] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [testEmail, setTestEmail] = useState("");

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    async function loadMe() {
      try {
        const res = await fetch("/api/auth/me");
        if (!res.ok) return;
        const data = await res.json();
        setEmail(data.email || "");
        setLockedDomain(data.lockedDomain || "");
        setSenderName(data.senderName || "");
        setSmtpHost(data.smtpHost || "");
        setSmtpPort(String(data.smtpPort || 587));
        setSmtpSecure(Boolean(data.smtpSecure));
      } finally {
        setLoadingProfile(false);
      }
    }
    void loadMe();
  }, []);

  async function saveConfiguration() {
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderName,
          smtpHost,
          smtpPort: Number(smtpPort) || 587,
          smtpSecure,
          password: newPassword || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Unable to save settings.",
        });
        return;
      }
      setNewPassword("");
      setNotice({
        type: "success",
        text: "SMTP configuration verified and saved.",
      });
    } catch {
      setNotice({ type: "error", text: "Failed to update settings." });
    } finally {
      setSaving(false);
    }
  }

  async function sendTestMail() {
    if (!testEmail.trim()) {
      setNotice({ type: "error", text: "Enter a recipient email." });
      return;
    }

    setSending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: testEmail.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error || "Unable to send test email.",
        });
        return;
      }
      setNotice({
        type: "success",
        text: `Test email sent! Message ID: ${data.messageId || "OK"}`,
      });
    } catch {
      setNotice({ type: "error", text: "Network error sending test email." });
    } finally {
      setSending(false);
    }
  }

  async function handleResetOwnerAccount() {
    if (
      !confirm(
        "This will remove your current owner account & campaigns from this instance so you can sign in with a different email. Continue?"
      )
    ) {
      return;
    }
    const res = await fetch("/api/settings", { method: "DELETE" });
    if (res.ok) {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <main className="min-h-screen bg-[var(--background)] py-12">
      <div className="mx-auto w-full max-w-4xl px-6">
        <div className="mb-8">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900">
            Mail Settings
          </h1>
          <p className="mt-2 text-base text-[var(--muted-foreground)]">
            Manage your locked sender account, SMTP settings, and test delivery.
          </p>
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

        <div className="grid gap-8">
          <Card className="rounded-[28px] border border-[var(--border)] bg-white shadow-lg">
            <CardContent className="p-8">
              <div className="mb-6 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="rounded-2xl bg-[var(--secondary)] p-3.5">
                    <Mail className="h-6 w-6 text-[var(--primary)]" />
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold">
                      Locked Owner SMTP Account
                    </h2>
                    <p className="text-sm text-[var(--muted-foreground)]">
                      {loadingProfile
                        ? "Loading..."
                        : `Locked to ${email} (domain: ${lockedDomain})`}
                    </p>
                  </div>
                </div>

                <div className="hidden items-center gap-1.5 rounded-full bg-[#F2F5EE] px-3 py-1 text-xs font-semibold text-[#536438] sm:flex">
                  <ShieldCheck className="h-4 w-4" />
                  Domain Locked
                </div>
              </div>

              <div className="space-y-5">
                <div>
                  <label className="mb-1.5 block text-sm font-medium">
                    Sender Display Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      className="h-11 pl-10"
                      placeholder="Ritesh More"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">
                      SMTP Host
                    </label>
                    <Input
                      className="h-11"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-medium">
                      SMTP Port
                    </label>
                    <Input
                      type="number"
                      className="h-11"
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(e.target.value)}
                    />
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={smtpSecure}
                    onChange={(e) => setSmtpSecure(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#7C8F5B]"
                  />
                  Use SSL/TLS (port 465)
                </label>

                <div>
                  <label className="mb-1.5 block text-sm font-medium">
                    Update Password / App Password{" "}
                    <span className="font-normal text-slate-400">
                      (leave blank to keep current)
                    </span>
                  </label>
                  <div className="relative">
                    <Key className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      className="h-11 pl-10"
                      placeholder="****************"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <Button
                    className="h-11 bg-[#7C8F5B] px-7 text-white hover:bg-[#6A7C4C]"
                    onClick={saveConfiguration}
                    disabled={saving}
                  >
                    <Save className="mr-2 h-4 w-4" />
                    {saving ? "Verifying & Saving..." : "Save Configuration"}
                  </Button>

                  <Button
                    variant="outline"
                    onClick={handleResetOwnerAccount}
                    className="h-11 text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Reset Owner Lock
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-[28px] border border-[var(--border)] bg-white shadow-lg">
            <CardContent className="p-8">
              <div className="mb-6 flex items-center gap-4">
                <div className="rounded-2xl bg-[var(--secondary)] p-3.5">
                  <Send className="h-6 w-6 text-[var(--primary)]" />
                </div>
                <div>
                  <h2 className="text-xl font-semibold">Send Test Email</h2>
                  <p className="text-sm text-[var(--muted-foreground)]">
                    Verify Nodemailer delivery from your locked email &amp; domain.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-4 sm:flex-row">
                <Input
                  className="h-11 flex-1"
                  placeholder="recipient@gmail.com"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                />
                <Button
                  className="h-11 bg-[#7C8F5B] px-7 text-white hover:bg-[#6A7C4C]"
                  onClick={sendTestMail}
                  disabled={sending}
                >
                  <Send className="mr-2 h-4 w-4" />
                  {sending ? "Sending..." : "Send Test Email"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
