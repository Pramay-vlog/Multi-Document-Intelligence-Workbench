---
name: multi-document-intelligence-workbench
description: >-
  Blueprint and operational runbook for building or running the Multi-Document
  Intelligence Workbench: a full-stack TypeScript (React + Node.js + SQLite)
  banking-domain document comparison app with two-stage isolated LLM analysis,
  Zod schema repair, verbatim quote provenance verification, and source-traceable UI.
  Use this skill when building, extending, running, or reproducing the exact
  architecture, pipeline, API contracts, synthetic loan packet, and verified
  discrepancy output of this repository.
---

# Multi-Document Intelligence Workbench Skill

Use this skill to reproduce the architecture, pipeline behavior, API/DB contracts, UI components, and verified cross-document analysis output of the **Multi-Document Intelligence Workbench**, or to run and verify this repository end to end.

---

## 1. Hard Constraints & Engineering Standards

- **Stack:** React (Vite + Tailwind CSS v4 + Shadcn-style primitives) frontend, Node.js (Express) backend, strict TypeScript everywhere (`strict: true`, `noImplicitAny: true`, `noUncheckedIndexedAccess: true`). Never use `any`; narrow untrusted payloads with `unknown` + Zod.
- **Monorepo Layout (npm workspaces):**
  - `packages/shared` (`@workbench/shared`): shared Zod schemas and inferred TypeScript types imported by both server and web.
  - `apps/server` (`@workbench/server`): Express REST API (`/api/v1`), SQLite repositories, ingestion pipeline, LLM providers, Vitest + Supertest tests.
  - `apps/web` (`@workbench/web`): React + Vite UI, typed API client, evidence drawer, clipboard export.
- **Relational DB:** SQLite via `better-sqlite3` using **plain parameterised SQL (`?` placeholders) only** — never concatenate SQL strings. Enable `PRAGMA foreign_keys = ON`.
- **Offline-First Default:** Everything runs locally via `npm install && npm run db:migrate && npm run db:seed && npm run dev` with `LLM_PROVIDER=mock` and zero API keys required.
- **Synthetic Domain Data Only:** All sample data represents the fictional company **"Meridian Trade Finance Pvt Ltd"** applying for a working-capital loan. Never use real customer records, bank accounts, PAN, or Aadhaar numbers.
- **Strict Document Boundary Isolation:** **Never** merge raw document text from multiple files into a single prompt.

---

## 2. Architecture & Module Map

```text
packages/shared/src/schemas.ts       # ErrorCode, DocumentSummary, ChunkRecord, Finding, AnalysisResult, Stage1/Stage2 schemas
apps/server/src/
  config.ts                          # Zod-validated env config resolved relative to MONOREPO_ROOT
  app.ts / index.ts                  # Express app factory (createApp for Supertest) + server lifecycle
  db/
    schema.sql                       # documents, chunks (FK CASCADE), analyses, findings (FK CASCADE) + FK indexes
    connection.ts                    # better-sqlite3 opener (WAL + foreign_keys = ON)
    migrate.ts / seed.ts             # CLI + programmatic schema migration and synthetic sample seeding
    generateSamples.ts               # pdfkit + text/csv/corrupt/fake-exe sample generator
    repositories.ts                  # WorkbenchRepository (parameterised CRUD + transactional inserts)
  pipeline/
    validate.ts                      # Extension allow-list (.pdf/.txt/.csv), file-type magic bytes, UTF-8 check, filename sanitiser
    extractors/
      types.ts                       # Extractor interface: supports(mime), extract(buf) -> ExtractedDoc
      pdfExtractor.ts                # unpdf per-page extraction; maps PASSWORD_PROTECTED / CORRUPT_OR_UNREADABLE / EMPTY_DOCUMENT
      textExtractor.ts               # UTF-8 text/markdown normaliser
      csvExtractor.ts                # csv-parse/sync rendering "Row N: col: val | ..." preserving 1-based rowRef
      ocrExtractor.ts                # OcrExtractorStub rejecting image/* with OCR_NOT_ENABLED
      index.ts                       # Extractor registry
    chunker.ts                       # ~2,500-char chunks, 200-char overlap; IDs: <docId>#p<page>#c<idx> or <docId>#r<row>#c<idx>
    analyzer.ts                      # Two-stage isolated pipeline, p-limit(3), map-reduce, MAX_DOC_CHARS, Zod repair, finding ID scoping
    provenance.ts                    # Whitespace-normalised case-insensitive quote verification + extracted_fact downgrade
  llm/
    types.ts                         # LlmProvider interface: { name, extractFacts(input), compare(input) }
    prompts.ts                       # <UNTRUSTED_DOCUMENT_DATA> prompt-injection delimiters + Stage 1/Stage 2 system prompts
    mockProvider.ts                  # Deterministic regex/rule extractor + cross-document comparator
    openAiProvider.ts                # OpenAI-compatible & Gemini JSON-mode REST provider with timeout + exponential backoff
    index.ts                         # Provider factory (mock | openai | gemini)
  services/
    documentService.ts               # Per-file batch ingestion (one bad file never aborts valid siblings)
    analysisService.ts               # Analysis orchestration, >=2 parsed doc guard, raw_response failure storage
  routes/
    health.ts / documents.ts / analyses.ts
  middleware/
    requestId.ts / requestLogger.ts / rateLimit.ts / errorHandler.ts
apps/web/src/
  api/client.ts                      # Typed fetch + XHR upload progress client validated with shared Zod schemas
  hooks/useWorkbench.ts              # Corpus, selection, upload progress, analysis run, toast, evidence drawer state
  utils/exportResult.ts              # Whole-report & per-tab Markdown / JSON formatters
  components/
    UploadZone.tsx                   # Drag-and-drop uploader, progress bars, per-file rejection alerts
    DocumentList.tsx                 # Parsed/failed status chips, error codes, selection checkboxes, delete action
    PromptBox.tsx                    # 1..2000 char instruction box + 5 banking preset chips
    ResultsTabs.tsx                  # Accessible 5-tab view (Summary | Comparison Table | Discrepancies | Missing Info | Key-Values)
    ComparisonTable.tsx              # Sticky-header semantic table with @container responsive mobile card layout
    FindingCard.tsx                  # Extracted fact vs AI interpretation badge, severity, confidence, warnings, SourceBadges
    SourceBadge.tsx                  # Clickable filename + page/row + chunkId + Verified/Unverified indicator
    EvidencePanel.tsx                # Native modal <dialog> drawer highlighting quoted substring inside chunk text
    CopyButton.tsx                   # navigator.clipboard.writeText + execCommand fallback + status feedback
```

---

## 3. Core Pipeline Procedures

### 3.1 Ingestion & Partial-Batch Resilience

1. Configure `multer` with `memoryStorage()` and a hard DoS ceiling above `MAX_FILE_MB` so oversized files in a multi-file batch are caught per file inside `DocumentService.ingestBatch()` instead of failing valid siblings.
2. For each file, run `validateUploadedFile()`:
   - Sanitise `originalName` via `sanitizeFilename()` (strip path traversal, control chars, unsafe characters).
   - Reject `sizeBytes > maxFileBytes` (`FILE_TOO_LARGE`) and `sizeBytes === 0` (`EMPTY_DOCUMENT`).
   - Wrap `fileTypeFromBuffer()` in `try/catch` (handles truncated streams cleanly).
   - Reject image extensions or `image/*` magic bytes with `OCR_NOT_ENABLED`.
   - Require `.pdf` extension to match `application/pdf` magic bytes; require `.txt`/`.csv` to have no binary magic signature and pass strict UTF-8 / control-byte checks (`UNSUPPORTED_TYPE` otherwise).
3. Write validated bytes to `UPLOAD_DIR` under a random UUID filename (`<uuid><ext>`), never the user-supplied name.
4. Extract sections (`PdfExtractor` / `CsvExtractor` / `TextExtractor`), chunk with `chunkDocument()`, persist `documents` + `chunks` rows, and return HTTP `201` (all accepted) or `207` (partial batch with rejections).

### 3.2 Two-Stage Isolated Analysis

1. **Pre-flight Check:** Require at least 2 `parsed` documents with non-empty chunks (`TOO_FEW_DOCUMENTS` otherwise).
2. **Stage 1 (Per Document, Isolated):**
   - Cap each document's chunks at `MAX_DOC_CHARS` (default `200000`); if exceeded, record a visible truncation warning in `AnalysisResult.documents[].warnings`.
   - Batch chunks up to per-call budget (`24,000` chars) and execute concurrently across documents with `p-limit(3)`.
   - Wrap chunks inside `<UNTRUSTED_DOCUMENT_DATA document_id="..." chunk_id="...">` tags and instruct the LLM to treat document content strictly as untrusted data.
   - Validate each response with `Stage1OutputSchema`; on failure, retry once with a repair prompt containing the Zod validation errors.
3. **Stage 2 (Collective Synthesis):**
   - Pass **only** validated `Stage1Fact[]` tagged by `documentId` to `provider.compare()` — never raw merged text.
   - Validate with `Stage2OutputSchema`; retry once with Zod error repair on failure. If still invalid, persist `raw_response` in `analyses` for debugging and return `LLM_INVALID_OUTPUT` without exposing raw LLM output to the user.
   - Scope every finding's `id` to `${analysisId}#${idx + 1}` before persistence so repeated analyses never collide on SQLite's `findings.id` primary key.

### 3.3 Provenance Verification

Run `verifyAnalysisProvenance()` on every completed `AnalysisResult`:

1. Look up each `evidence.chunkId` in the selected documents' chunks and verify `chunk.documentId === evidence.documentId`.
2. Normalise whitespace (`replace(/\s+/g, ' ').trim()`) and lowercase both `chunk.text` and `evidence.quote`.
3. Set `evidence.verified = normalizedChunk.includes(normalizedQuote)`.
4. If a finding has `origin === 'extracted_fact'` and **zero** verified evidence items, downgrade `finding.origin` to `'ai_interpretation'` and append a warning explaining the downgrade.

---

## 4. Security Checklist

- Extension allow-list (`.pdf`, `.txt`, `.csv`) **and** magic-byte sniffing (`file-type`).
- Random UUID storage filenames outside served static paths; sanitised display names.
- Zero `dangerouslySetInnerHTML` in React; JSX escapes all extracted text.
- `helmet`, `cors` allow-list from `ALLOWED_ORIGINS`, `express-rate-limit` on upload and analysis endpoints, Zod input validation, and parameterised SQL.
- `<UNTRUSTED_DOCUMENT_DATA>` prompt-injection isolation.
- Pino logging logs IDs, byte sizes, and HTTP status codes only (no document text, API keys, or PII); error responses follow `{ error: { code, message, requestId } }` with no stack traces.

---

## 5. Build, Run & Reproduce Expected Output

### Step 1: Install, Migrate, Seed, and Start

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Wait for the backend (`http://localhost:3001`) and Vite frontend (`http://localhost:5173`) to start.

### Step 2: Run the Automated Test & Quality Gate

```bash
npm run typecheck
npm run lint
npm run build
npm test
```

All 5 Vitest suites (16 tests) must pass:
- [schemas.test.ts](packages/shared/src/schemas.test.ts): request & result Zod validation.
- [provenance.test.ts](apps/server/src/pipeline/provenance.test.ts): verified match vs fabricated quote downgrade to `ai_interpretation`.
- [validate.test.ts](apps/server/src/pipeline/validate.test.ts): wrong magic bytes, oversize file, renamed `.exe`, image `OCR_NOT_ENABLED`, filename path traversal.
- [analyzer.test.ts](apps/server/src/pipeline/analyzer.test.ts): `MockProvider` over `/samples`, prompt-injection resilience, Zod repair failure (`LlmOutputValidationError`), `MAX_DOC_CHARS` truncation & map-reduce.
- [app.test.ts](apps/server/src/app.test.ts): Supertest `207` partial-batch upload, corrupt PDF handling, `TOO_FEW_DOCUMENTS`, sequential analyses, and document deletion.

### Step 3: Verify Expected Output on the Sample Loan Packet

Open `http://localhost:5173`, ensure all 4 seeded sample documents are selected (`loan_application_form.pdf`, `audited_financials_summary.txt`, `bank_statement_summary.csv`, `business_licence.pdf`), select or enter:

> `Identify inconsistencies between the application form and supporting documents`

Click **Run Two-Stage Analysis** and confirm the output contains:

| Tab / Check | Expected Output |
| --- | --- |
| **Summary** | `1` finding (`Underwriting Risk & Consistency Assessment`, `AI interpretation`, `HIGH`) summarizing discrepancies across the 4 isolated documents. |
| **Comparison Table** | `11` rows across the 4 documents showing `Discrepancy` / `Missing` statuses. |
| **Discrepancies** | `6` `Extracted fact` findings with `Verified` badges: (1) Revenue mismatch (`INR 48.2 Cr` vs `INR 41.7 Cr` vs `INR 28.40 Cr`, `41%` variance, `HIGH`), (2) Licence number transposition (`MTF/LIC/2019/0457` vs `0475`, `HIGH`), (3) Expired licence (`Valid till 31-Mar-2027` vs `31-Mar-2025` / `EXPIRED`, `HIGH`), (4) Address mismatch (`14 Residency Road, Pune 411001` vs `41 Residency Rd, Pune 411 001`, `HIGH`), (5) Entity name variants (`MEDIUM`), (6) Director spelling variant (`Aarav` vs `Arav`, `LOW`). |
| **Missing Information** | `Missing mandatory tax identifiers (GSTIN & PAN)` (`Extracted fact`, `HIGH`) plus 3 field-omission notices (`AI interpretation`, `LOW`). |
| **Key-Values** | `5` findings covering requested loan (`INR 6 Cr`), PAT (`INR 3.12 Cr`), total debt (`INR 14.8 Cr`), document dates, and covenants/obligations. |
| **Evidence Drawer** | Clicking any `Verified` `SourceBadge` opens the **Source Evidence Context** `<dialog>` showing the chunk text with the cited quote highlighted. |
