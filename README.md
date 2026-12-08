# Multi-Document Intelligence Workbench

A full-stack TypeScript application for banking credit analysts to upload multiple loan-application and supporting documents, execute source-traceable cross-document analysis instructions, and inspect verified findings, discrepancies, missing fields, and exact chunk citations.

---

## 1. Overview & Screenshots

Analysts evaluating commercial working-capital loan packets must verify borrower declarations against supporting records (audited financials, bank statements, trade licences) without conflating documents or trusting unverified AI claims.

- **Document Ingestion:** Drag-and-drop multi-file uploader (`.pdf`, `.txt`, `.csv`) with magic-byte validation, per-file error reporting, and partial-batch resilience.
- **Two-Stage Isolated Analysis:** Each document is extracted and analyzed independently first; only structured facts are compared collectively.
- **Provenance Verification:** Every `extracted_fact` quote is checked against the cited chunk text; unverified claims are automatically downgraded to `ai_interpretation` with a visible warning.
- **Interactive Evidence Drawer:** Clicking any `SourceBadge` opens a side drawer showing the exact source chunk with the cited quote highlighted.

### Screenshots (Placeholder)

- `[Screenshot: Workbench upload zone, corpus list with parsed/failed status chips, and prompt presets]`
- `[Screenshot: Results Comparison Table and Discrepancies tab with Extracted Fact vs AI Interpretation badges]`
- `[Screenshot: Source Evidence Drawer highlighting verified quote inside source chunk]`

---

## 2. Architecture & Data Flow

```mermaid
flowchart LR
  UI["React + Vite + Shadcn CSS<br/>(apps/web)"] -->|"/api/v1/*"| API["Express REST API + Zod<br/>(apps/server/routes)"]
  API -->|"Validate & Extract"| PIPE["validate.ts + Extractors<br/>(PDF / TXT / CSV / OCR stub)"]
  PIPE -->|"~2,500 char chunks (200 overlap)"| DB[("SQLite<br/>better-sqlite3")]
  API -->|"Stage 1 (p-limit=3, isolated per doc)"| LLM["LlmProvider Interface<br/>(Mock | OpenAI | Gemini)"]
  LLM -->|"Stage 2 (Stage-1 facts only)"| PROV["provenance.ts<br/>Quote Verification & Downgrade"]
  PROV -->|"AnalysisResult + Findings"| DB
  PROV --> UI
```

### Two-Stage Design & Why Documents Are Never Merged

1. **Stage 1 (Per-Document Isolation):** Each document's chunks are sent independently (`p-limit(3)` concurrency, map-reduced across chunk batches when exceeding the per-call budget) inside `<UNTRUSTED_DOCUMENT_DATA>` delimiters. The model returns structured `Stage1Fact` records (`field`, `value`, `quote`, `chunkId`, `page`/`row`, `confidence`).
2. **Stage 2 (Collective Comparison):** Only the validated `Stage1Fact[]` arrays—tagged by `documentId`—are passed to `compare()`. Raw document text is never concatenated into a single prompt, preventing cross-document context bleeding, bounding token growth, preserving per-document attribution, and limiting prompt-injection blast radius to a single isolated extraction call.
3. **Schema Validation & Repair:** Every LLM output is validated against shared Zod schemas (`packages/shared`). On failure, the analyzer performs one repair prompt containing the Zod validation issues; persistent failures record `raw_response` in SQLite for debugging and return `LLM_INVALID_OUTPUT` without leaking raw payloads to the client.

---

## 3. Setup Instructions

### Prerequisites

- Node.js `>= 20` (tested on Node `v24.16.0`) and npm `>= 10`

### Install, Configure, Migrate, Seed, Run, Test

```bash
# 1. Install all workspace dependencies
npm install

# 2. (Optional) Copy environment template; defaults work offline with LLM_PROVIDER=mock
cp .env.example .env

# 3. Apply SQLite schema migrations
npm run db:migrate

# 4. Generate synthetic banking samples in /samples and seed the database
npm run db:seed

# 5. Start shared watcher, backend API (:3001), and frontend (:5173)
npm run dev
```

Additional commands:

```bash
npm run typecheck         # Build @workbench/shared and run strict tsc across workspaces
npm run lint              # Run ESLint (no-explicit-any enforced)
npm test                  # Run Vitest unit & Supertest API integration tests
npm run build             # Production build for shared, server, and web
npm run samples:generate  # Regenerate synthetic files in /samples
```

---

## 4. Assumptions

- Single-analyst local workbench without authentication or multi-tenant isolation for the take-home scope.
- `LLM_PROVIDER=mock` is the default so the full application runs deterministically offline with zero API keys; setting `LLM_PROVIDER=openai` or `gemini` with `LLM_API_KEY` enables live JSON-mode model inference.
- Searchable PDFs (`.pdf`), UTF-8 plain text (`.txt`), and CSV (`.csv`) are supported; scanned/image documents return `OCR_NOT_ENABLED` via `OcrExtractorStub`.
- Documents exceeding `MAX_DOC_CHARS` (default `200,000`) are truncated at the character cap and surfaced as an explicit document warning in `AnalysisResult.documents[].warnings`.
- Analysis runs synchronously in the request lifecycle for small-to-medium loan packets (`<= 10` files, `<= 10 MB` each).

---

## 5. Completed Functionality

- [x] **Monorepo & Strict TypeScript:** npm workspaces (`apps/server`, `apps/web`, `packages/shared`) with `strict: true`, ESLint `@typescript-eslint/no-explicit-any: error`, Prettier, and Zod narrowing.
- [x] **SQLite Persistence:** `better-sqlite3` with parameterised SQL only, foreign keys + indexes (`documents`, `chunks`, `analyses`, `findings`), `npm run db:migrate`, and `npm run db:seed`.
- [x] **Upload & Extraction Pipeline:** Extension allow-list + `file-type` magic-byte sniffing, filename sanitisation, UUID disk storage outside served paths, `PdfExtractor` (`unpdf`), `TextExtractor`, `CsvExtractor` (`csv-parse`), `OcrExtractorStub`, and overlapping chunker (`~2,500` chars, `200` overlap, IDs like `doc-...#p1#c0`).
- [x] **Partial-Batch Error Handling:** Bad files in a batch return per-file rejections (`207 Multi-Status`) without failing valid sibling files.
- [x] **Two-Stage Analyzer & Provenance:** `p-limit(3)` Stage 1 isolation, map-reduce batching, `MAX_DOC_CHARS` truncation reporting, Zod repair loop, and `provenance.ts` verification with automatic `extracted_fact` -> `ai_interpretation` downgrade.
- [x] **REST API (`/api/v1`):** `POST /documents`, `GET /documents`, `GET /documents/:id/chunks/:chunkId`, `DELETE /documents/:id`, `POST /analyses`, `GET /analyses/:id`, `GET /health`.
- [x] **React + Shadcn UI:** Drag-and-drop uploader with progress, document corpus manager, 5 banking preset instructions, 5 results tabs, responsive comparison table, `Extracted fact` vs `AI interpretation` badges, clickable `SourceBadge`s opening a native `<dialog>` chunk inspector, and Markdown/JSON copy buttons.
- [x] **Tests:** Vitest suite covering provenance verification, file validation, `MockProvider` analysis over sample docs, prompt-injection resilience, truncation/map-reduce, and Supertest API integration.

---

## 6. Known Limitations

- **OCR Not Implemented:** `OcrExtractorStub` intentionally rejects image files (`.png`, `.jpg`, `.tiff`, etc.) with `OCR_NOT_ENABLED`; scanned PDFs without embedded text return `EMPTY_DOCUMENT`.
- **Synchronous Analysis:** `POST /api/v1/analyses` awaits completion before responding rather than using an async background job queue.
- **Heuristic Mock LLM:** `MockProvider` uses deterministic regex/rule extraction tailored to structured banking documents rather than semantic reasoning.
- **No Auth or Multi-Tenancy:** All uploaded documents and analyses share a single local SQLite workspace.
- **File Size & Corpus Bounds:** Capped at `MAX_FILES=10`, `MAX_FILE_MB=10`, and `MAX_DOC_CHARS=200000` per document.

---

## 7. Security Considerations

### Implemented

- Extension allow-list (`.pdf`, `.txt`, `.csv`) combined with `file-type` magic-byte sniffing and binary/UTF-8 checks.
- Random UUID filenames stored in `UPLOAD_DIR` outside any static web root; original filenames sanitised against path traversal and control chars.
- React JSX escaping throughout (zero `dangerouslySetInnerHTML`) so uploaded content is never interpreted as HTML/script.
- `helmet`, `cors` allow-list from `ALLOWED_ORIGINS`, `express-rate-limit` on upload and analysis routes, Zod validation on all inputs, and parameterised SQL only.
- Prompt-injection hygiene: untrusted chunks wrapped in `<UNTRUSTED_DOCUMENT_DATA>` tags with explicit system-prompt instructions to ignore embedded directives.
- Structured pino logging logs document IDs, sizes, and status codes only (never document text or PII); error responses use `{ error: { code, message, requestId } }` with no stack traces.

### Needed in Production

- Malware/antivirus scanning (ClamAV or cloud scanner) prior to extraction, strict PDF parser sandboxing, CSP headers on the frontend origin, authenticated sessions, per-tenant encryption keys, and PII redaction before calling external LLM APIs.

---

## 8. Production Roadmap (Banking Grade)

- **Identity & Access:** OIDC/SSO integration with role-based access control (Credit Analyst, Reviewer, Auditor) and strict tenant/branch row-level isolation.
- **Storage & Security:** Encrypted object storage (S3 / Azure Blob with KMS CMK), pre-ingestion AV scanning, and zero-trust VPC egress.
- **Async Orchestration:** Offload extraction and two-stage analysis to a durable queue (BullMQ / AWS SQS) with idempotency keys, progress polling/SSE, and dead-letter handling.
- **Scale & Retrieval:** Migrate to PostgreSQL + `pgvector` (or hybrid BM25 + dense retrieval) for large multi-hundred-page credit memos.
- **OCR & Ingestion:** Integrate AWS Textract or Azure Document Intelligence behind the existing `Extractor` interface for scanned KYC/financials.
- **LLM Governance & Compliance:** PII/PAN/account masking before external model calls, centralized model gateway with immutable audit trails, RBI / India DPDP data-residency & retention policies, rate/cost quotas, and OpenTelemetry tracing/metrics.
- **Quality & Ops:** Automated evaluation harness with golden banking datasets (extraction F1, citation precision, hallucination rate), human-in-the-loop sign-off workflow, CI/CD pipelines, and Terraform/IaC provisioning.

---

## 9. AI Tools Disclosure

- **Tools used:** Antigravity AI IDE (agent-assisted scaffolding/coding)

### Decisions made personally

- The usecase of Sqlite DB was intended for Speed (Raw level query execution without ORMs) with a Postgres migaration path.
- Two-stage design to keep provenance, quote verification to catch hallucination, mock provider so it runs offline.

---

## 10. Sample Synthetic Documents (`/samples`)

All entities, figures, and identifiers are synthetic and fictional (for **"Meridian Trade Finance Pvt Ltd"**):

| File | Purpose / Format | Seeded Discrepancies & Issues |
| --- | --- | --- |
| `loan_application_form.pdf` | Primary loan application (PDF) | Declares entity `Meridian Trade Finance Pvt Ltd`, address `14 Residency Road, Pune 411001`, revenue `INR 48.2 Cr`, requested loan `INR 6 Cr`, licence `MTF/LIC/2019/0457` valid till `31-Mar-2027`, director `Aarav K. Menon`, and **blank `GSTIN` & `PAN` fields**. |
| `audited_financials_summary.txt` | Audited FY2024-25 financials (TXT) | Entity name variant `Meridian Trading Finance Private Limited`, **audited revenue `INR 41.7 Cr`** (contradicts `48.2 Cr`), PAT `INR 3.12 Cr`, debt `INR 14.8 Cr`, **director spelling variant `Arav K. Menon`**, term-loan obligation `INR 1.85 Cr/yr`. |
| `bank_statement_summary.csv` | Monthly inflows & outflows (CSV) | Account holder variant `Meridian Trade Finance P Ltd`; 12 monthly rows summing to **annual credits `INR 28.40 Cr`** (contradicts both `48.2 Cr` and `41.7 Cr`). |
| `business_licence.pdf` | Trade licence certificate (PDF) | **Transposed licence number `MTF/LIC/2019/0475`** (vs `0457`), **address mismatch `41 Residency Rd, Pune 411 001`** (vs `14 Residency Road, Pune 411001`), and **status `EXPIRED` on `31-Mar-2025`** (vs `Valid till 31-Mar-2027`). |
| `corrupt_sample.pdf` | Truncated/corrupt PDF | Starts with `%PDF-1.4` magic bytes followed by invalid binary bytes to demonstrate graceful `CORRUPT_OR_UNREADABLE` failure. |
| `unsupported_sample.exe.txt` | Renamed PE binary | `MZ` executable header renamed to `.txt` to demonstrate magic-byte rejection (`UNSUPPORTED_TYPE`). |
