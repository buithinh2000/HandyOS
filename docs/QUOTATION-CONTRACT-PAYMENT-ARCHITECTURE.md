# HandyOS — Quotation, Contract & Payment Management: baseline architecture audit (2026-12-05)

## Ground truth / scope

VIN T PTY LTD's William renovation document is an **actual customer job**, not a synthetic test. The uploaded workbook `(00130) William - 6 James st Stardale.xlsx`, Sheet2 cells A4/A7/A9, G6:H7, A14:A22, A30:A36, H30:H36 and A51 was directly inspected on 2026-12-08. Source XLSX SHA-256: `3d4259ff3ce973413200a0cb0a487236d9db3d625679264850181e49e8fd7c28`; do not store the customer XLSX or bank details in source control. It explicitly labels itself **TAX INVOICE**, not QUOTATION, dated 04.12.2026, number `VINRE13D04122026`, billed to William, `JOB: 6 James St, Stradale Bendigo`. The owner reports that customer accepted the commercial offer; acceptance date/channel and actual payment receipts are not substantiated by this spreadsheet. Record source kind exactly as `tax_invoice` and acceptance as `owner_reported`, not falsely as a signed contract. Do not create a duplicate production Job, change commercial milestones, record money as received, fabricate customer acceptance/signature, or render an executed building contract. Resolve the existing matching Job by tenant + stable ID before any linking. The first production rollout must be read-only discovery/mapping until the operator verifies the primary quotation document and the actual acceptance evidence.

Owner-reported milestone schedule:
- AUD 1,000 booking;
- AUD 8,900: `PAYMENT 2 (30% including payment 1): 30/12/2026 confirm the start date and get payment to buy material`;
- AUD 9,900: after new wall and painting new wall;
- AUD 13,200: after flooring, shower screen, sink and clean up.
Source totals: AUD 30,000 before GST + AUD 3,000 GST = AUD 33,000 gross; first two payments sum to AUD 9,900 (30%), third is 30%, fourth is 40%. Source describes demolition, 4 new timber/plaster walls, 4 doors and locks, new shower screen, hybrid floor replacing carpet (excluding heavy floor levelling), small sink and benchtop in storage, skip bin, patch/paint and included materials, with extras to be agreed before starting. Sum = AUD 33,000 gross. Treat as *agreed schedule imported from evidence*, NOT legal approval of deposit or stage-payment terms. Payment due vs requested vs received must remain distinct; preserve original quote immutable on acceptance.

## Current implementation: directly inspected 2026-12-05

- `backend/src/handyos-workspace-shell.mjs`: single-section navigation Today / Jobs / Employees / Bills. There is no top-level dedicated quotation or contract flow; do NOT cram all tools on Today.
- `backend/src/handyos-jobs-view.mjs`: existing tenant-scoped Jobs creation, stages (survey, scope, estimate, quoted, approved, scheduled, active, handover, closed), on-demand Job detail. Extend as dedicated 'Commercial' tab in Job detail and a quote-focused journey only when requested.
- `backend/src/job-financials.mjs` and `backend/src/handyos-financials-view.mjs`: job cost ledger, contract EX GST preliminary input, wage costs, reserve, variations/receipts forecast reconciliation. Do NOT create a parallel profit ledger; use one authoritative immutable commercial document history with derived totals and independently verified reconciliation.
- `backend/src/daily-crew.mjs`, `backend/src/weekly-payroll.mjs`: existing attendance, wage snapshot, bonuses and paid wages. Reuse by Job ID, do not count payroll payments twice as additional job expense.
- `backend/src/handyos-cloud-api-transport.mjs`: explicit method/path allowlist for authenticated tenant-scoped API. Every added commercial route requires explicit allowlist and contract tests.
- `backend/src/frontend-assets.mjs`: fixed frontend asset allowlist. Register every new browser module in allowlist and test the complete ESM import graph; previously missing asset caused production startup blank screen.
- `deploy/internal/release-app.sh`: app-only SHA-pinned release with health check and rollback. Any schema migration must be separately verified and reversible via backup; do not release blindly.
- `deploy/internal/backup-to-s3.sh`: S3 off-host script is NOT scheduled. Lightsail credential identity and target backup bucket account differ, so unattended backup needs separate least-privilege approved authorization, not long-lived secrets pasted to SSH.

## Architecture contract

Keep the existing tenant-scoped Job as the *single project entity*. Add **Commercial** as a bounded domain, not a second Job database. Suggested data model, to be reviewed before SQL:

- `commercial_customers` or an existing verified customer table (reuse if present); legal business/billing addresses, contact and GST metadata.
- `job_quotes`: tenant_id, job_id, version, number, type (fixed-price supply-install / labour-only / customer-supplied material / subcontract), scope, inclusions/exclusions, quoted gross/GST/net, validity, owner-approved status.
- `job_quote_lines`: optional labour/material work breakdown and tax classification; money in integer AUD cents, authoritative GST totals.
- `commercial_acceptance_evidence`: method (signed doc / email / message / recorded external agreement), date, actor, document ID/hash; never falsely imply a signed contract.
- `job_contract_records`: binding external contract reference and document state, builder/license/insurance classification and compliance review outcome; cannot auto-generate an 'executed' contract from a quote.
- `job_payment_milestones`: accepted quote snapshot, order, description, trigger, gross amount, contract-specific due dates, configurable terms, immutable when issued except approved documented variation.
- `job_payment_requests` / `job_payment_receipts`: requested versus received amounts, dates, reference, GST documentation, partial payment and reconciliation, audit-safe unique identifiers.
- `job_variations`: proposed/approved/rejected with scope, price change, customer evidence, approval timestamp and link to revised remaining progress milestone amounts.
- `commercial_documents`: VT-01 Quote, VT-02 Building Contract/record, VT-03 Progress Invoice, VT-04 Variation, VT-05 Completion, VT-06 Final Tax Invoice with version/number/status, exact content hash, provenance, send/acceptance event, no destructive overwrite.

Avoid double-entry: Job ID links quote → acceptance/contract evidence → milestone schedule → material purchases (existing Bills) → progress invoicing and payments → variations → completion → final tax invoice → job cost and profit. Reuse job-financials rather than duplicating contract receipts or income. Keep the Bills reimbursement workflow separate from materials included within fixed-price supply-and-install.

## Required compliance gate (Victoria, policy must be versioned by effective date)

Domestic Building Contracts Act obligations depend on **nature of the work, contractual relationship, amount, exemptions, applicable commencement date and relevant builder registration/insurance status**. An accepted quote without a separate signed contract is NOT evidence of compliance. Do not conflate direct-to-homeowner multi-trade renovation with a subcontract to a registered builder or an exempt single trade.

Official references checked 2026-12-05:
- https://www.consumer.vic.gov.au/licensing-and-registration/builders-and-tradespeople/running-your-business/domestic-building-contracts/laws-about-home-building-contracts
- https://www.consumer.vic.gov.au/licensing-and-registration/builders-and-tradespeople/running-your-business/domestic-building-contracts/deposits-and-payments
- https://www.planning.vic.gov.au/guides-and-resources/building-policy/building-reform

Government guidance says new Domestic Building Contracts Amendment Regulations **commence 31 March 2027** and increase major-contract threshold from AUD 10,000 to AUD 20,000 then; do NOT apply future rules retroactively to the 2026 accepted quote. Confirm the legally applicable deposit limit, insurance and payments based on evidence before generating/issuing real documents. A AUD 1,000 booking amount and subsequent AUD 8,900 milestone cannot be labelled automatically legally compliant; legality of stage payments needs individual review.

## Release roadmap — explicit stop

- Gate 0 (this document): existing-source audit, domain architecture, clear real-job identity, legal/commercial risk classification. No production write.
- Gate 1: add isolated domain schema + migrations + tenant RLS + fixed cents/GST computations + immutable quote version + read-only import of accepted historical quote. Existing Job ID reuse verified.
- Gate 2: dedicated Quote → acceptance/contract evidence → milestone scheduler with ability to record *historical* events without rewriting customer documents.
- Gate 3: payment request/invoice/receipt + variation + finance/profit integration and anti-duplicate idempotency; existing bills reimbursements remain separate.
- Gate 4: export VT-01..VT-06 with legally reviewed templates, test approval and immutability, owner-only publishing, audit log, acceptance UX.
- Gate 5: source CI + migration/rollback rehearsal + off-host backup verification + staging checks + SHA-pinned release + owner UAT of real job (redact secrets/customer details) + scheduled off-host backup and recovery proof.

**Definition of done:** one verified customer and existing Job mapped, accepted document evidence, GST and milestone totals reconciled, no duplicate contract income or costs, no fabricated acceptance/signature, safe payment states, complete variation/handover docs, passing CI and owner UAT, restorable off-host backup and repeatable release. Close gates independently; no unsupported PASS.
