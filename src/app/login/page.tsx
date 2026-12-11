"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [senderName, setSenderName] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("");
  const [smtpSecure, setSmtpSecure] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Please enter your email and password / app password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          senderName: senderName.trim() || undefined,
          smtpHost: smtpHost.trim() || undefined,
          smtpPort: smtpPort ? Number(smtpPort) : undefined,
          smtpSecure: smtpPort ? smtpSecure : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed.");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while verifying SMTP login.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4 py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#7C8F5B] text-white shadow-lg shadow-[#7C8F5B]/25">
            <Mail className="h-8 w-8" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900">
            OneShot Mailer
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with your sender email &amp; password to unlock your automated cold-mail queue.
          </p>
        </div>

        <Card className="rounded-3xl border border-[var(--border)] bg-white shadow-xl">
          <CardContent className="p-8">
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Your Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="email"
                    required
                    placeholder="you@gmail.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-12 rounded-xl pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Password / Gmail App Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="password"
                    required
                    placeholder="16-char App Password or SMTP password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 rounded-xl pl-10"
                  />
                </div>
                <p className="text-xs text-slate-500">
                  For Gmail, use a 16-character Google App Password. Verified directly via Nodemailer SMTP.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Sender Display Name <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    placeholder="Ritesh More"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    className="h-12 rounded-xl pl-10"
                  />
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {showAdvanced ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                  Custom SMTP Host / Port (auto-detected for Gmail, Outlook, Yahoo, Zoho)
                </button>

                {showAdvanced && (
                  <div className="mt-3 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="col-span-2 space-y-1">
                      <label className="text-xs font-medium text-slate-600">
                        SMTP Host
                      </label>
                      <Input
                        placeholder="smtp.gmail.com"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        className="h-10 rounded-lg bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-600">
                        Port
                      </label>
                      <Input
                        type="number"
                        placeholder="587"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        className="h-10 rounded-lg bg-white"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={smtpSecure}
                          onChange={(e) => setSmtpSecure(e.target.checked)}
                          className="h-4 w-4 rounded accent-[#7C8F5B]"
                        />
                        Use SSL/TLS (port 465)
                      </label>
                    </div>
                  </div>
                )}
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="h-12 w-full rounded-xl bg-[#7C8F5B] text-base font-semibold text-white hover:bg-[#6A7C4C]"
              >
                <Lock className="mr-2 h-4 w-4" />
                {loading ? "Verifying SMTP Credentials..." : "Verify & Sign In"}
              </Button>
            </form>

            <div className="mt-6 flex items-start gap-3 rounded-2xl border border-[#DCE6CE] bg-[#F5F8F1] p-4 text-xs text-[#4C5C33]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="leading-relaxed">
                <strong>Single-Owner Domain Lock:</strong> Once signed in, this
                instance locks outgoing mail strictly to your verified email &amp;
                domain so nobody else can hijack your domain to send messages.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
