<p align="center">
  <img src="public/VarTrackerName3Trans.png" alt="VarTracker" width="360">
</p>

<p align="center"><strong>Track variations. Get client sign-off. Get paid for the extra work.</strong></p>

<p align="center"><a href="https://www.vartracker.com">vartracker.com</a></p>

---

## The problem

Self-employed and small-team contractors in the UK (electricians, builders, kitchen fitters) agree a fixed price for a job, then the client asks for extra work halfway through. That extra work, a "variation", often gets agreed with a quick chat on site and never written down. When the invoice goes out, the client doesn't remember agreeing to it, and the contractor loses money.

VarTracker's goal is simple: **no variation goes unbilled.**

## What it does

- **Jobs:** log each job with its contract value, client and site address (with address lookup).
- **Variations:** record extra work or cost changes as they come up, on a phone, on site. Group them by category.
- **Client sign-off:** send the client a shareable link. They review the variation and sign on screen, no account needed.
- **Email confirmations:** the client and contractor get an email when a variation is signed, and reminders before an unsigned one expires.
- **PDFs:** export a signed variation, or an invoice for the job's agreed total including every signed variation.
- **Subscriptions:** a free trial at sign-up, then a monthly subscription through Stripe.
- **Admin dashboard:** an overview of contractor accounts for the operator.

Designed mobile-first: it's used outdoors, one-handed, often in bright light, so money and dates have to be readable at a glance.

## Built with

Next.js (App Router) and TypeScript · Supabase (Postgres, auth, row-level security) · Stripe · Resend (email) · React PDF · Tailwind CSS · Sentry · Vercel

## Quality and security

Every change goes through a pull request. Nothing reaches `main` without passing these gates:

- **Automated checks on every PR:** type check, lint, production build, a dependency vulnerability scan, a scan for hardcoded secrets and a check for unsafe code patterns.
- **End-to-end tests:** 100+ Playwright tests covering sign-up, jobs, variations, signing, PDF export and payments, plus visual regression tests run locally.
- **Code review and security review** on each PR before it's approved for release.
- **Data protection:** row-level security on the database, so each contractor can only ever see their own jobs. CSRF protection on forms and validated inputs on the API.
- **Monitoring:** a health check on production every 15 minutes, error tracking with Sentry, and Dependabot keeping dependencies up to date.
- **Secrets:** real keys live only in encrypted environment settings. The values you see in the CI files are placeholders.

## How it was made

I designed, tested and shipped VarTracker with AI tools. The problem, the scope and the decisions are mine: I directed the research into the market gap, planned the product from the contractor's and the client's side, signed off each design, tested every change in development and approved each release. AI tools wrote the code, inside written rules, automated tests and review gates that I set up and enforce.

## Running it locally

```bash
npm install
cp .env.example .env.local   # fill in your own Supabase, Stripe and Resend keys
npm run dev                  # http://localhost:3000
npm run test:e2e             # Playwright end-to-end tests
```

---

Built by [Jacques Parker](https://www.linkedin.com/in/jacquesparker/) · Kent, UK
