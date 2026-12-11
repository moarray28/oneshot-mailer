# OneShot Mailer

OneShot Mailer is a single-owner, queue-backed cold email application built with Next.js 16, React 19, Prisma, SQLite, and Nodemailer.

It lets one verified sender create email campaigns, import recipients from CSV, personalize subject lines and message bodies, send through an SMTP account, pause and resume delivery, retry failures, and receive a campaign summary by email.

## What the Project Does

The application provides a complete outbound mail workflow:

1. A sender signs in with a real email address and SMTP credentials.
2. The application verifies the SMTP login before creating the owner account.
3. The sender creates a campaign with a name, subject, body, and delivery delay.
4. A CSV is uploaded to create one persistent queue job per recipient.
5. The sender starts the queue from the campaign workspace.
6. Before each send, the application validates the recipient email and checks the recipient domain's DNS/MX records.
7. Nodemailer sends each personalized message through the owner's SMTP account.
8. The queue records delivery, failure, SMTP response, retry count, and processing timestamps.
9. The sender can pause, resume, retry eligible failures, or delete the campaign.
10. When the queue finishes, a summary email is sent to the owner with successful and failed recipients.

The sender is locked to the account used during login. Outgoing mail is constructed from that verified account and domain, preventing campaign or API calls from changing the sender identity.

## Core Features

- **Single-owner authentication:** Verifies SMTP credentials and stores a signed, HttpOnly session cookie.
- **Locked sender identity:** Campaign sends can only use the registered owner's email and domain.
- **Campaign management:** Create, view, filter, and delete campaigns.
- **CSV recipient import:** Reads email, name, company, and arbitrary extra columns.
- **Template personalization:** Renders `{{name}}`, `{{company}}`, `{{email}}`, and case-insensitive CSV column placeholders.
- **Persistent queue:** Stores every recipient as a database row rather than relying only on an in-memory array.
- **Delivery pacing:** Supports a configurable delay between sends.
- **Pause and resume:** Checks campaign status before every queued job.
- **Failure diagnostics:** Stores SMTP codes, server responses, and human-readable failure reasons.
- **Recipient domain checks:** Validates syntax and DNS/MX or A/AAAA mail records before sending.
- **Retry controls:** Requeues delivery failures and optionally domain-related failures.
- **Attachments:** Uploads one campaign attachment, limited to 10 MB.
- **Completion summary:** Emails the owner a campaign report of successful and failed deliveries.
- **SMTP test delivery:** Sends a test email and verifies the configured sender.

## How It Works

### 1. Owner login and SMTP verification

The login API validates and normalizes the email address, verifies it against the SMTP server with Nodemailer, and only then creates or updates the `OwnerAccount`.

The SMTP password is encrypted with AES-256-GCM using `APP_SECRET`. It is not stored as plain text. The application creates a signed session token containing the owner ID, email, and expiry, and stores it in an HttpOnly cookie.

The optional `OWNER_EMAIL` environment variable hard-locks the instance to one exact address. The database also prevents a second owner account from taking over an existing instance.

### 2. Campaign creation

A campaign is a reusable email template containing:

- Campaign name
- Subject template
- Plain-text body template
- Delay between sends
- Optional attachment
- Delivery counters and status

Creating a campaign does not send mail. It produces a `DRAFT` record until a CSV is imported.

### 3. CSV import

The CSV route uses Papa Parse to read the uploaded file. Include a header row. It recognizes common email, name, and company column names:

| Purpose | Accepted column names |
|---|---|
| Email | `email`, `e-mail`, `mail`, `email_address`, `recipient` |
| Name | `name`, `full_name`, `fullname`, `first_name`, `firstname`, `contact` |
| Company | `company`, `organization`, `org`, `company_name` |

Column names are matched case-insensitively. Any other CSV column is stored in `customFields` JSON and can be rendered by its lowercase placeholder name.

Name and company columns are optional. If either column is absent or a row has an empty value, the campaign still imports and sends; the corresponding built-in placeholder (such as `{{name}}` or `{{company}}`) renders as an empty string. Additional fields are optional too, and an empty value renders as empty.

An email address is required for each recipient because the mailer needs a destination. Rows with an empty email value are skipped, and the import result reports how many rows were skipped. If the CSV has no recognized email column or no rows with email addresses, the import returns a clear error instead of queueing unsendable messages. A CSV can contain recipients with email addresses only; name, company, and other columns are not required.

CSV rows are rendered immediately into `EmailQueueJob.renderedSubject` and `EmailQueueJob.renderedBody`. This freezes personalized content for the queued send and keeps template rendering separate from SMTP delivery.

### 4. Queue processing

Starting a campaign:

1. Changes any stuck `PROCESSING` jobs back to `QUEUED`.
2. Marks the campaign `SENDING`.
3. Starts an in-process worker for that campaign.
4. Reads the oldest `QUEUED` job.
5. Marks it `PROCESSING`.
6. Validates the recipient and recipient domain.
7. Sends the pre-rendered message with a pooled Nodemailer transporter.
8. Updates the job as `SENT` or `FAILED`.
9. Recalculates campaign counters.
10. Sleeps for the configured delay.
11. Repeats until no queue jobs remain.

The worker is deduplicated by campaign ID in process memory, so only one worker is started for a campaign in the current Next.js process. Campaign and job state is persisted in SQLite, while the worker loop itself is in-process.

### 5. Error handling and retries

The worker distinguishes:

- Invalid email syntax or domains
- DNS or MX lookup failures
- Domain-related SMTP rejections
- General SMTP delivery failures
- Fatal worker or database errors

Domain issues are stored with `isDomainIssue = true` and highlighted separately in the workspace and summary email. Failed jobs can be requeued as `QUEUED`; domain issues can be excluded or included by the retry action.

## Schema Design

The Prisma SQLite schema is organized around an owner, campaigns, and one queue row per recipient.

```mermaid
erDiagram
    OwnerAccount ||--o{ Campaign : owns
    Campaign ||--o{ EmailQueueJob : contains

    OwnerAccount {
        string id PK
        string email UK
        string senderName
        string smtpHost
        int smtpPort
        boolean smtpSecure
        string encryptedPass
        string lockedDomain
        datetime createdAt
        datetime updatedAt
    }

    Campaign {
        string id PK
        string ownerId FK
        string name
        string subject
        string body
        string attachmentPath
        string attachmentName
        string status
        int delayMs
        int totalQueued
        int sentCount
        int failedCount
        int domainIssueCount
        datetime summarySentAt
        datetime completedAt
        datetime createdAt
        datetime updatedAt
    }

    EmailQueueJob {
        string id PK
        string campaignId FK
        string recipientName
        string recipientEmail
        string recipientDomain
        string company
        string customFields
        string renderedSubject
        string renderedBody
        string status
        boolean isDomainIssue
        string failureReason
        string errorCode
        string smtpResponse
        string messageId
        int attempts
        datetime queuedAt
        datetime processedAt
    }
```

### Why this schema is used

- **`OwnerAccount` is separate from campaigns:** SMTP credentials and sender identity belong to the account, while delivery settings belong to campaigns.
- **Campaign counters are denormalized:** Dashboard and campaign views read aggregate counts quickly instead of repeatedly calculating every job state.
- **Each recipient is a queue row:** Retains exact recipient, rendered content, status, and error history across restarts and UI refreshes.
- **Custom fields use JSON:** CSV headers vary by sender, so extra columns do not require schema migrations.
- **Rendered subject/body are stored:** Personalization is captured at import time, making queue processing and retries deterministic.
- **Cascade deletes remove dependent records:** Deleting an owner or campaign removes its campaigns or queue jobs rather than leaving orphan rows.
- **Indexes target queue scans and filtering:** The campaign/status compound index supports worker and UI queries; the recipient email index supports recipient lookups.

### Status values

| Entity | Status | Meaning |
|---|---|---|
| Campaign | `DRAFT` | Campaign exists but has not been queued |
| Campaign | `QUEUED` | Recipients are available to send |
| Campaign | `SENDING` | Queue worker is processing the campaign |
| Campaign | `PAUSED` | Worker stops before the next queued job |
| Campaign | `COMPLETED` | No queue jobs remain |
| Campaign | `FAILED` | Worker encountered a fatal error |
| Queue job | `QUEUED` | Waiting for processing |
| Queue job | `PROCESSING` | Currently being prepared or sent |
| Queue job | `SENT` | SMTP accepted the message |
| Queue job | `FAILED` | Validation or delivery failed |

## Technology Stack

- **Next.js 16 App Router:** Pages, layouts, server components, and API route handlers.
- **React 19:** Interactive dashboard and campaign workspace components.
- **Prisma 7 + better-sqlite3:** Typed database access backed by a local SQLite file.
- **SQLite:** Small, persistent, file-backed storage with no separate database server.
- **Nodemailer:** SMTP verification and outbound email delivery.
- **Papa Parse:** CSV parsing and header extraction.
- **Zod:** Request and payload validation.
- **AES-256-GCM:** Encryption for stored SMTP passwords.
- **HMAC-SHA256:** Signed session payload verification.
- **Tailwind CSS 4 / Base UI:** Application styling and UI primitives.

## Project Structure

```text
src/
  app/
    (dashboard)/        Dashboard, campaigns, and settings pages
    api/
      auth/             Login, logout, and session endpoints
      campaigns/        Campaign CRUD, CSV, attachments, send, pause, retry
      settings/         SMTP settings and test mail
    login/              Owner login page
  components/           Dashboard and campaign UI components
  lib/
    auth.ts             Session and single-owner enforcement
    crypto.ts           Encryption and session signing
    domain-check.ts     Email and DNS/MX validation
    mailer.ts           SMTP transports and template rendering
    queue-worker.ts     Persistent campaign queue worker
    summary-mailer.ts   Campaign completion reports
    prisma.ts           Shared Prisma/SQLite client
prisma/
  schema.prisma         Database models and relationships
uploads/                Campaign attachment storage
dev.db                  Default local SQLite database
```

## Environment Setup

Create a local environment file:

```bash
cp .env.example .env
```

Configure the variables:

```dotenv
DATABASE_URL="file:./dev.db"
APP_SECRET="replace-with-a-long-random-secret"
# Optional:
OWNER_EMAIL="you@example.com"
```

`APP_SECRET` must contain at least 16 characters. A stable secret is required so saved credentials and sessions remain decryptable and valid across restarts.

Use an SMTP app password when required by the provider. For example, Gmail commonly requires a 16-character App Password instead of the normal account password.

## Installation and Database

```bash
npm install
npm run db:push
```

`npm install` also generates the Prisma client. `db:push` creates or updates the SQLite schema from `prisma/schema.prisma`.

## Running Locally

```bash
npm run dev
```

Open `http://localhost:3000`.

On first use:

1. Open the login page.
2. Enter your sender email and SMTP password.
3. Optionally enter a sender name, SMTP host, port, and secure mode.
4. Send a test email from Settings.
5. Create a campaign and upload a CSV.

## Running in Production

```bash
npm run build
npm start
```

`npm run build` generates the Prisma client and builds Next.js. Set a production-safe `APP_SECRET`, `DATABASE_URL`, and optional `OWNER_EMAIL` before starting.

Because attachments and SQLite are stored on the local filesystem, production deployments should use persistent storage and a single application instance for worker consistency. Container restarts or ephemeral hosting may replace `dev.db` and uploaded files unless storage is mounted and retained.

## CSV Example

```csv
email,name,company,plan
person1@example.com,Alice,Acme,Annual
person2@example.com,Bob,Northstar,Monthly
```

Example subject:

```text
Quick question for {{company}}
```

Example body:

```text
Hi {{name}},

I am reaching out from a conversation about {{company}}.
Your current plan is {{plan}}.

Best,
OneShot Mailer
```

Unknown template placeholders are rendered as an empty string. Email addresses are lowercased and trimmed; recipient names and company values are also trimmed.

## API Overview

| Area | Main route behavior |
|---|---|
| `/api/auth/login` | Verifies SMTP credentials and starts the owner session |
| `/api/auth/logout` | Clears the session cookie |
| `/api/auth/me` | Returns the authenticated owner's profile |
| `/api/campaigns` | Lists or creates campaigns |
| `/api/campaigns/[id]` | Reads or deletes a campaign |
| `/api/campaigns/[id]/csv` | Imports recipient jobs from CSV |
| `/api/campaigns/[id]/attachment` | Saves one campaign attachment |
| `/api/campaigns/[id]/send` | Starts or resumes the queue worker |
| `/api/campaigns/[id]/pause` | Marks the campaign paused |
| `/api/campaigns/[id]/retry` | Requeues eligible failed jobs |
| `/api/settings` | Updates or resets owner settings |
| `/api/settings/test` | Sends an SMTP test email |

All campaign and settings routes require the authenticated owner session.

## Security and Operational Notes

- Do not commit `.env` or production database files.
- Use a strong, unique `APP_SECRET` and keep it unchanged across restarts.
- Prefer SMTP App Passwords over account passwords.
- The application is designed as a single-owner mailer, not a multi-tenant SaaS.
- Domain DNS checks reduce obvious invalid addresses but do not guarantee mailbox existence.
- The in-process queue worker is persistent in data but not a distributed job system.
- A server restart does not automatically resume a campaign worker; processing must be restarted through the send/retry action.
- A sending campaign should be paused before deletion.
- Campaign attachments are stored under `uploads/<campaign-id>/` and must be backed up with the database for full recovery.
