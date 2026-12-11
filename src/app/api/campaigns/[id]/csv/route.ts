import { NextRequest, NextResponse } from "next/server";
import Papa from "papaparse";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";
import { renderEmailTemplate } from "@/lib/mailer";
import { parseAndValidateEmail } from "@/lib/domain-check";

type Context = {
  params: Promise<{ id: string }>;
};

function pickField(
  row: Record<string, string>,
  candidates: string[]
): string {
  const entries = Object.entries(row);
  for (const candidate of candidates) {
    const found = entries.find(
      ([key]) => key.trim().toLowerCase() === candidate.toLowerCase()
    );
    if (found && found[1] !== undefined && String(found[1]).trim() !== "") {
      return String(found[1]).trim();
    }
  }
  return "";
}

export async function POST(req: NextRequest, context: Context) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, ownerId: owner.id },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const formData = await req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "CSV file is required." },
      { status: 400 }
    );
  }

  const csvText = await file.text();
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    return NextResponse.json(
      { error: `CSV parse error: ${parsed.errors[0].message}` },
      { status: 400 }
    );
  }

  const rows = parsed.data;
  if (rows.length === 0) {
    return NextResponse.json(
      { error: "CSV file contains no rows." },
      { status: 400 }
    );
  }

  const jobsToCreate = rows
    .map((row) => {
      const rawEmail = pickField(row, [
        "email",
        "e-mail",
        "mail",
        "email_address",
        "recipient",
      ]);
      if (!rawEmail) return null;

      const name = pickField(row, [
        "name",
        "full_name",
        "fullname",
        "first_name",
        "firstname",
        "contact",
      ]);
      const company = pickField(row, [
        "company",
        "organization",
        "org",
        "company_name",
      ]);

      const parsedEmail = parseAndValidateEmail(rawEmail);
      const emailValue = parsedEmail.valid
        ? parsedEmail.normalized
        : rawEmail.trim().toLowerCase();
      const domainValue = parsedEmail.domain || "";

      const templateVars: Record<string, string> = {};
      for (const [k, v] of Object.entries(row)) {
        templateVars[k.trim().toLowerCase()] = String(v ?? "").trim();
      }
      templateVars.name = name || templateVars.name || "";
      templateVars.company = company || templateVars.company || "";
      templateVars.email = emailValue;

      return {
        campaignId: campaign.id,
        recipientName: name,
        recipientEmail: emailValue,
        recipientDomain: domainValue,
        company,
        customFields: JSON.stringify(templateVars),
        renderedSubject: renderEmailTemplate(campaign.subject, templateVars),
        renderedBody: renderEmailTemplate(campaign.body, templateVars),
        status: "QUEUED",
        isDomainIssue: false,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (jobsToCreate.length === 0) {
    return NextResponse.json(
      {
        error:
          "No recipient email addresses were found. Include an email column (email, e-mail, mail, email_address, or recipient) with at least one non-empty value.",
      },
      { status: 400 }
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.emailQueueJob.createMany({
      data: jobsToCreate,
    });

    const totalQueued = await tx.emailQueueJob.count({
      where: { campaignId: campaign.id },
    });

    await tx.campaign.update({
      where: { id: campaign.id },
      data: {
        totalQueued,
        status: campaign.status === "SENDING" ? "SENDING" : "QUEUED",
        summarySentAt: null,
        completedAt: null,
      },
    });
  });

  return NextResponse.json({
    ok: true,
    enqueued: jobsToCreate.length,
    skippedMissingEmail: rows.length - jobsToCreate.length,
  });
}
