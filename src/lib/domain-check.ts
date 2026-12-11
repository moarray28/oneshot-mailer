import dns from "node:dns/promises";

export interface EmailParseResult {
  valid: boolean;
  normalized: string;
  localPart: string;
  domain: string;
  reason?: string;
}

export interface DomainCheckResult {
  ok: boolean;
  isDomainIssue: boolean;
  errorCode?: string;
  reason?: string;
  mxHosts?: string[];
}

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

/**
 * Validates email syntax and prevents SMTP header injection (CR/LF).
 */
export function parseAndValidateEmail(raw: string): EmailParseResult {
  const trimmed = raw.trim();

  if (!trimmed || /[\r\n]/.test(trimmed)) {
    return {
      valid: false,
      normalized: "",
      localPart: "",
      domain: "",
      reason: "Invalid or empty email address.",
    };
  }

  if (!EMAIL_REGEX.test(trimmed)) {
    const atIdx = trimmed.lastIndexOf("@");
    return {
      valid: false,
      normalized: trimmed.toLowerCase(),
      localPart: atIdx > 0 ? trimmed.slice(0, atIdx) : "",
      domain: atIdx > 0 ? trimmed.slice(atIdx + 1).toLowerCase() : "",
      reason: "Malformed email address syntax.",
    };
  }

  const normalized = trimmed.toLowerCase();
  const [localPart, domain] = normalized.split("@");

  return {
    valid: true,
    normalized,
    localPart,
    domain,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Object.assign(new Error("DNS lookup timed out"), { code: "ETIMEOUT" })),
      ms
    );
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Verifies that the recipient domain can receive email via DNS MX (or A/AAAA fallback).
 * Any DNS/MX failure is flagged as `isDomainIssue: true` so it can be marked red.
 */
export async function checkRecipientDomain(
  domain: string
): Promise<DomainCheckResult> {
  if (!domain || !domain.includes(".") || domain.startsWith(".") || domain.endsWith(".")) {
    return {
      ok: false,
      isDomainIssue: true,
      errorCode: "INVALID_DOMAIN",
      reason: `Invalid recipient domain "${domain || "(empty)"}".`,
    };
  }

  try {
    const mxRecords = await withTimeout(dns.resolveMx(domain), 5000);
    const validMx = mxRecords
      .filter((r) => r.exchange && r.exchange.trim() !== "" && r.exchange !== ".")
      .sort((a, b) => a.priority - b.priority);

    if (validMx.length > 0) {
      return {
        ok: true,
        isDomainIssue: false,
        mxHosts: validMx.map((r) => r.exchange),
      };
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOTFOUND" || code === "NXDOMAIN") {
      return {
        ok: false,
        isDomainIssue: true,
        errorCode: code,
        reason: `Domain "${domain}" does not exist (DNS ${code}).`,
      };
    }
    // ENODATA / other MX errors may still have an A/AAAA record per RFC 5321; check below
  }

  // Fallback: check A / AAAA records if no MX records were returned
  try {
    const [v4, v6] = await Promise.allSettled([
      withTimeout(dns.resolve4(domain), 4000),
      withTimeout(dns.resolve6(domain), 4000),
    ]);

    const hasA = v4.status === "fulfilled" && v4.value.length > 0;
    const hasAAAA = v6.status === "fulfilled" && v6.value.length > 0;

    if (hasA || hasAAAA) {
      return {
        ok: true,
        isDomainIssue: false,
        mxHosts: [domain],
      };
    }

    return {
      ok: false,
      isDomainIssue: true,
      errorCode: "NO_MX_OR_A_RECORD",
      reason: `Domain "${domain}" has no MX or A/AAAA mail records.`,
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code || "DNS_LOOKUP_FAILED";
    return {
      ok: false,
      isDomainIssue: true,
      errorCode: code,
      reason: `Domain "${domain}" DNS lookup failed (${code}).`,
    };
  }
}

export interface ClassifiedMailError {
  isDomainIssue: boolean;
  errorCode: string;
  reason: string;
  smtpResponse?: string;
}

const DOMAIN_ERROR_PATTERNS = [
  /domain.*(not found|unknown|invalid|unverified|blocked|rejected|does not exist|blacklisted)/i,
  /no mx/i,
  /host.*(not found|unknown|unreachable)/i,
  /bad destination/i,
  /unrouteable address/i,
  /5\.1\.2/i, // Bad destination system address (domain)
  /5\.4\.4/i, // Unable to route (domain/DNS)
  /5\.7\.1.*(domain|spf|dkim|dmarc|relay|sender)/i,
  /spf|dkim|dmarc/i,
  /relay(ing)? (denied|not permitted)/i,
  /sender address rejected/i,
];

/**
 * Classifies Nodemailer / SMTP errors and flags domain-related failures.
 */
export function classifySmtpError(err: unknown): ClassifiedMailError {
  const e = err as {
    code?: string;
    responseCode?: number;
    response?: string;
    message?: string;
  };

  const errorCode = e?.code || (e?.responseCode ? `SMTP_${e.responseCode}` : "SMTP_ERROR");
  const smtpResponse = e?.response || undefined;
  const rawMessage = e?.message || smtpResponse || "Unknown SMTP error";

  const networkDomainCodes = new Set([
    "ENOTFOUND",
    "ENODATA",
    "EDNS",
    "EAI_AGAIN",
    "ESERVFAIL",
  ]);

  const combinedText = `${errorCode} ${rawMessage} ${smtpResponse ?? ""}`;
  const matchesDomainPattern = DOMAIN_ERROR_PATTERNS.some((re) =>
    re.test(combinedText)
  );

  const isDomainIssue =
    networkDomainCodes.has(errorCode) || matchesDomainPattern;

  return {
    isDomainIssue,
    errorCode,
    reason: rawMessage,
    smtpResponse,
  };
}
