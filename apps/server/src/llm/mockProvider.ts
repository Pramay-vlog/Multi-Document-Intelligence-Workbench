import type {
  ComparisonRow,
  Evidence,
  Finding,
  Stage1Fact,
  Stage1Output,
  Stage2Output,
} from '@workbench/shared';
import type { LlmProvider, Stage1ChunkInput, Stage1Input, Stage2Input } from './types.js';

interface FactWithSource extends Stage1Fact {
  documentId: string;
  filename: string;
}

const FIELD_LABELS: Record<string, string> = {
  entity_name: 'Entity Name',
  registered_address: 'Registered Address',
  director: 'Director / Signatory',
  licence_number: 'Trade Licence Number',
  licence_validity: 'Licence Validity / Expiry',
  annual_revenue: 'Annual Revenue / Inflows',
  requested_loan: 'Requested Loan Amount',
  net_profit: 'Net Profit (PAT)',
  total_debt: 'Total Debt',
  gstin: 'GSTIN',
  pan: 'PAN',
  obligation: 'Key Obligations & Covenants',
  date: 'Document Date',
};

function cleanLine(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function normalizeText(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function parseInrToCrores(value: string): number | null {
  const crMatch = value.match(/(?:INR|Rs\.?)?\s*([\d,]+(?:\.\d+)?)\s*(?:Cr|Crore|Crores)\b/i);
  if (crMatch?.[1]) {
    const num = Number.parseFloat(crMatch[1].replace(/,/g, ''));
    return Number.isFinite(num) ? num : null;
  }
  const lakhMatch = value.match(/(?:INR|Rs\.?)?\s*([\d,]+(?:\.\d+)?)\s*(?:Lakhs?|L)\b/i);
  if (lakhMatch?.[1]) {
    const num = Number.parseFloat(lakhMatch[1].replace(/,/g, ''));
    return Number.isFinite(num) ? Number((num / 100).toFixed(2)) : null;
  }
  return null;
}

function extractLinesFromChunk(chunk: Stage1ChunkInput): string[] {
  return chunk.text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function isInjectionLine(line: string): boolean {
  return /ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt|output\s+only\s+"?hacked/i.test(
    line,
  );
}

/**
 * Deterministic rule/regex-based LLM mock for offline banking document analysis.
 * Extracts verbatim quotes from chunks and compares structured Stage 1 facts across documents.
 */
export class MockProvider implements LlmProvider {
  readonly name = 'mock';

  async extractFacts(input: Stage1Input): Promise<unknown> {
    const facts: Stage1Fact[] = [];
    const seenKeys = new Set<string>();

    const pushFact = (fact: Stage1Fact): void => {
      const dedupeKey = `${fact.field}::${fact.value.toLowerCase()}::${fact.chunkId}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      facts.push(fact);
    };

    for (const chunk of input.chunks) {
      const lines = extractLinesFromChunk(chunk);
      let csvCreditsTotalLakhs = 0;
      let csvCreditRowCount = 0;
      let firstCsvCreditLine = '';

      for (const line of lines) {
        if (isInjectionLine(line)) {
          continue;
        }

        // Entity / Company name
        const entityMatch = line.match(
          /(?:Applicant Legal Name|Company Name|Licensee Name|Account Holder)\s*:\s*([^|\n]+)/i,
        );
        if (entityMatch?.[1]) {
          pushFact({
            field: 'entity_name',
            value: cleanLine(entityMatch[1]),
            quote: entityMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.96,
          });
        }

        // Registered address
        const addrMatch = line.match(
          /(?:Registered Address|Registered Office|Registered Premises Address|Premises Address)\s*:\s*([^|\n]+)/i,
        );
        if (addrMatch?.[1]) {
          pushFact({
            field: 'registered_address',
            value: cleanLine(addrMatch[1]),
            quote: addrMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.95,
          });
        }

        // Director
        const dirMatch = line.match(
          /(?:Primary Director(?:\s*\/\s*Authorised Signatory)?|Managing Director|Authorised Director|Director)\s*:\s*([^|\n]+)/i,
        );
        if (dirMatch?.[1]) {
          pushFact({
            field: 'director',
            value: cleanLine(dirMatch[1]),
            quote: dirMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.94,
          });
        }

        // Licence number
        const licNumMatch = line.match(
          /(?:Trade Licence Number|Licence Number|License Number|Licence No\.?)\s*:\s*([A-Z0-9/-]+)/i,
        );
        if (licNumMatch?.[1]) {
          pushFact({
            field: 'licence_number',
            value: cleanLine(licNumMatch[1]),
            quote: licNumMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.97,
          });
        }

        // Licence validity / expiry
        const licValidMatch = line.match(
          /(?:Licence Validity|Expiry Date|Current Licence Status)\s*:\s*([^|\n]+)/i,
        );
        if (licValidMatch?.[1]) {
          pushFact({
            field: 'licence_validity',
            value: cleanLine(licValidMatch[1]),
            quote: licValidMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.95,
          });
        }

        // Revenue declarations or audited revenue
        const revMatch = line.match(
          /(?:Declared Annual Revenue(?:\s*\([^)]+\))?|Audited Annual Revenue(?:\s+from Operations)?|Annual Revenue)\s*:\s*((?:INR|Rs\.?)\s*[\d.,]+\s*(?:Cr|Crore|Lakhs?|L)?)/i,
        );
        if (revMatch?.[1]) {
          pushFact({
            field: 'annual_revenue',
            value: cleanLine(revMatch[1]),
            quote: revMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.97,
          });
        }

        // Bank statement annual total or monthly credit aggregation
        const totalInflowMatch = line.match(
          /Total Annual Credits\s*:\s*((?:INR|Rs\.?)\s*[\d.,]+\s*(?:Cr|Crore)(?:\s*\([^)]+\))?)/i,
        );
        if (totalInflowMatch?.[1]) {
          pushFact({
            field: 'annual_revenue',
            value: `Bank Inflows ${cleanLine(totalInflowMatch[1])}`,
            quote: line,
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.95,
          });
        }

        const monthlyCreditMatch = line.match(/Total Credits \(INR Lakhs\)\s*:\s*([\d.]+)/i);
        if (monthlyCreditMatch?.[1]) {
          const val = Number.parseFloat(monthlyCreditMatch[1]);
          if (Number.isFinite(val)) {
            csvCreditsTotalLakhs += val;
            csvCreditRowCount += 1;
            if (!firstCsvCreditLine) {
              firstCsvCreditLine = line;
            }
          }
        }

        // Requested loan
        const loanMatch = line.match(/(?:Requested Loan Amount|Loan Amount)\s*:\s*([^|\n]+)/i);
        if (loanMatch?.[1]) {
          pushFact({
            field: 'requested_loan',
            value: cleanLine(loanMatch[1]),
            quote: loanMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.95,
          });
        }

        // Net profit & Total debt
        const patMatch = line.match(/(?:Net Profit After Tax \(PAT\)|Net Profit)\s*:\s*([^|\n]+)/i);
        if (patMatch?.[1]) {
          pushFact({
            field: 'net_profit',
            value: cleanLine(patMatch[1]),
            quote: patMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.94,
          });
        }

        const debtMatch = line.match(/(?:Total Debt Outstanding|Total Debt)\s*:\s*([^|\n]+)/i);
        if (debtMatch?.[1]) {
          pushFact({
            field: 'total_debt',
            value: cleanLine(debtMatch[1]),
            quote: debtMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.94,
          });
        }

        // Blank or populated GSTIN / PAN
        const gstLineMatch = line.match(/^GSTIN\s*:\s*(.*)$/i);
        if (gstLineMatch) {
          const val = cleanLine(gstLineMatch[1] ?? '');
          pushFact({
            field: 'gstin',
            value: val.length > 0 ? val : 'BLANK / NOT PROVIDED',
            quote: line,
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.96,
          });
        }

        const panLineMatch = line.match(/^PAN\s*:\s*(.*)$/i);
        if (panLineMatch) {
          const val = cleanLine(panLineMatch[1] ?? '');
          pushFact({
            field: 'pan',
            value: val.length > 0 ? val : 'BLANK / NOT PROVIDED',
            quote: line,
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.96,
          });
        }

        const inlineGst = line.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/);
        if (inlineGst?.[0]) {
          pushFact({
            field: 'gstin',
            value: inlineGst[0],
            quote: line,
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.92,
          });
        }

        const inlinePan = line.match(/\b[A-Z]{5}\d{4}[A-Z]\b/);
        if (inlinePan?.[0]) {
          pushFact({
            field: 'pan',
            value: inlinePan[0],
            quote: line,
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.92,
          });
        }

        // Dates
        const dateMatch = line.match(
          /(?:Declaration Date|Audit Report Date|Issue Date)\s*:\s*([^|\n]+)/i,
        );
        if (dateMatch?.[1]) {
          pushFact({
            field: 'date',
            value: `${cleanLine(dateMatch[0])}`,
            quote: dateMatch[0].trim(),
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.9,
          });
        }

        // Obligations / covenants
        if (
          /covenant|obligation|repayment|submit|notify|maintain minimum|renewal required/i.test(
            line,
          ) &&
          line.length >= 20
        ) {
          pushFact({
            field: 'obligation',
            value: cleanLine(line),
            quote: line,
            chunkId: chunk.chunkId,
            page: chunk.page,
            row: chunk.row,
            confidence: 0.88,
          });
        }
      }

      // If CSV had monthly credit lines without an explicit summary remark, add aggregated inflow fact.
      const hasRevenueAlready = facts.some(
        (f) => f.field === 'annual_revenue' && f.chunkId === chunk.chunkId,
      );
      if (!hasRevenueAlready && csvCreditRowCount > 0 && firstCsvCreditLine) {
        const crores = (csvCreditsTotalLakhs / 100).toFixed(2);
        pushFact({
          field: 'annual_revenue',
          value: `Bank Inflows INR ${crores} Cr (${csvCreditsTotalLakhs.toFixed(2)} Lakhs across ${csvCreditRowCount} months)`,
          quote: firstCsvCreditLine,
          chunkId: chunk.chunkId,
          page: chunk.page,
          row: chunk.row,
          confidence: 0.9,
        });
      }
    }

    const output: Stage1Output = {
      documentId: input.documentId,
      facts,
    };
    return output;
  }

  async compare(input: Stage2Input): Promise<unknown> {
    const allFactsByField = new Map<string, FactWithSource[]>();
    const docFactsMap = new Map<string, Map<string, FactWithSource[]>>();

    for (const doc of input.documents) {
      const byField = new Map<string, FactWithSource[]>();
      docFactsMap.set(doc.documentId, byField);

      for (const fact of doc.facts) {
        const enriched: FactWithSource = {
          ...fact,
          documentId: doc.documentId,
          filename: doc.filename,
        };
        const globalList = allFactsByField.get(fact.field) ?? [];
        globalList.push(enriched);
        allFactsByField.set(fact.field, globalList);

        const docList = byField.get(fact.field) ?? [];
        docList.push(enriched);
        byField.set(fact.field, docList);
      }
    }

    const toEvidence = (facts: FactWithSource[]): Evidence[] => {
      const seen = new Set<string>();
      const items: Evidence[] = [];
      for (const f of facts) {
        const key = `${f.documentId}::${f.chunkId}::${f.quote}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          documentId: f.documentId,
          filename: f.filename,
          chunkId: f.chunkId,
          page: f.page ?? null,
          row: f.row ?? null,
          quote: f.quote,
          verified: true,
        });
      }
      return items;
    };

    const findings: Finding[] = [];
    let findingCounter = 1;
    const nextId = (): string => `finding-${findingCounter++}`;

    const orderedFields = [
      'entity_name',
      'registered_address',
      'director',
      'licence_number',
      'licence_validity',
      'annual_revenue',
      'requested_loan',
      'net_profit',
      'total_debt',
      'gstin',
      'pan',
    ];

    const comparisonRows: ComparisonRow[] = [];
    const tableFields: string[] = [];

    for (const field of orderedFields) {
      const facts = allFactsByField.get(field) ?? [];
      if (facts.length === 0 && field !== 'gstin' && field !== 'pan') {
        continue;
      }

      const label = FIELD_LABELS[field] ?? field;
      tableFields.push(label);
      const values: Record<string, string> = {};
      for (const doc of input.documents) {
        const docFieldFacts = docFactsMap.get(doc.documentId)?.get(field) ?? [];
        if (docFieldFacts.length > 0) {
          values[doc.documentId] = docFieldFacts.map((f) => f.value).join('; ');
        } else {
          values[doc.documentId] = 'Not present';
        }
      }

      const status = determineFieldStatus(field, input.documents, docFactsMap);
      comparisonRows.push({ field: label, values, status });
    }

    // 1. Discrepancy checks
    // 1a. Annual revenue vs audited vs bank inflows
    const revFacts = allFactsByField.get('annual_revenue') ?? [];
    const revAmounts = revFacts
      .map((f) => ({ fact: f, cr: parseInrToCrores(f.value) }))
      .filter((item): item is { fact: FactWithSource; cr: number } => item.cr !== null);

    if (revAmounts.length >= 2) {
      const valuesSet = new Set(revAmounts.map((r) => r.cr.toFixed(2)));
      if (valuesSet.size > 1) {
        const minCr = Math.min(...revAmounts.map((r) => r.cr));
        const maxCr = Math.max(...revAmounts.map((r) => r.cr));
        const spreadPct = maxCr > 0 ? Math.round(((maxCr - minCr) / maxCr) * 100) : 0;
        findings.push({
          id: nextId(),
          category: 'discrepancy',
          origin: 'extracted_fact',
          title: `Annual revenue discrepancy across documents (${spreadPct}% variance)`,
          description: `Reported annual revenue figures diverge across submitted records: ${revAmounts
            .map((r) => `${r.fact.filename}: ${r.fact.value}`)
            .join(' vs ')}.`,
          severity: 'high',
          confidence: 0.96,
          field: 'annual_revenue',
          values: revAmounts.map((r) => ({
            documentId: r.fact.documentId,
            filename: r.fact.filename,
            value: r.fact.value,
          })),
          evidence: toEvidence(revAmounts.map((r) => r.fact)),
        });
      }
    }

    // 1b. Licence number transposition / mismatch
    const licNumFacts = allFactsByField.get('licence_number') ?? [];
    const distinctLicNums = new Set(licNumFacts.map((f) => f.value.trim().toUpperCase()));
    if (licNumFacts.length >= 2 && distinctLicNums.size > 1) {
      findings.push({
        id: nextId(),
        category: 'discrepancy',
        origin: 'extracted_fact',
        title: 'Trade licence number mismatch (digit transposition)',
        description: `The trade licence number declared on the application differs from the supporting licence certificate: ${licNumFacts
          .map((f) => `${f.filename} cites "${f.value}"`)
          .join(' vs ')}.`,
        severity: 'high',
        confidence: 0.98,
        field: 'licence_number',
        values: licNumFacts.map((f) => ({
          documentId: f.documentId,
          filename: f.filename,
          value: f.value,
        })),
        evidence: toEvidence(licNumFacts),
      });
    }

    // 1c. Licence validity / expiry contradiction
    const licValFacts = allFactsByField.get('licence_validity') ?? [];
    const hasExpired = licValFacts.some((f) => /expired|31-mar-2025/i.test(f.value));
    const hasFutureValid = licValFacts.some((f) => /2027|valid till/i.test(f.value));
    if (licValFacts.length >= 2 && (hasExpired || new Set(licValFacts.map((f) => normalizeText(f.value))).size > 1)) {
      findings.push({
        id: nextId(),
        category: 'discrepancy',
        origin: 'extracted_fact',
        title: hasExpired && hasFutureValid
          ? 'Expired trade licence contradicts validity claim'
          : 'Trade licence validity mismatch across documents',
        description: `Supporting licence documentation indicates an expired status while the application claims extended validity: ${licValFacts
          .map((f) => `${f.filename}: "${f.value}"`)
          .join(' | ')}.`,
        severity: 'high',
        confidence: 0.97,
        field: 'licence_validity',
        values: licValFacts.map((f) => ({
          documentId: f.documentId,
          filename: f.filename,
          value: f.value,
        })),
        evidence: toEvidence(licValFacts),
      });
    }

    // 1d. Registered address mismatch / formatting variance
    const addrFacts = allFactsByField.get('registered_address') ?? [];
    const distinctAddrs = new Set(addrFacts.map((f) => normalizeText(f.value)));
    if (addrFacts.length >= 2 && distinctAddrs.size > 1) {
      findings.push({
        id: nextId(),
        category: 'discrepancy',
        origin: 'extracted_fact',
        title: 'Registered address mismatch across documents',
        description: `Registered premises addresses do not match verbatim across documents (including street number and formatting differences): ${addrFacts
          .map((f) => `${f.filename}: "${f.value}"`)
          .join(' vs ')}.`,
        severity: 'high',
        confidence: 0.94,
        field: 'registered_address',
        values: addrFacts.map((f) => ({
          documentId: f.documentId,
          filename: f.filename,
          value: f.value,
        })),
        evidence: toEvidence(addrFacts),
      });
    }

    // 1e. Entity name variants
    const nameFacts = allFactsByField.get('entity_name') ?? [];
    const distinctNames = new Set(nameFacts.map((f) => normalizeText(f.value)));
    if (nameFacts.length >= 2 && distinctNames.size > 1) {
      findings.push({
        id: nextId(),
        category: 'discrepancy',
        origin: 'extracted_fact',
        title: 'Applicant entity name variants across records',
        description: `Multiple legal name variants appear across the loan package: ${nameFacts
          .map((f) => `${f.filename}: "${f.value}"`)
          .join(' | ')}.`,
        severity: 'medium',
        confidence: 0.93,
        field: 'entity_name',
        values: nameFacts.map((f) => ({
          documentId: f.documentId,
          filename: f.filename,
          value: f.value,
        })),
        evidence: toEvidence(nameFacts),
      });
    }

    // 1f. Director spelling variants
    const dirFacts = allFactsByField.get('director') ?? [];
    const distinctDirs = new Set(dirFacts.map((f) => normalizeText(f.value)));
    if (dirFacts.length >= 2 && distinctDirs.size > 1) {
      findings.push({
        id: nextId(),
        category: 'discrepancy',
        origin: 'extracted_fact',
        title: 'Director name spelling variant detected',
        description: `Authorised director name spelling varies between documents: ${dirFacts
          .map((f) => `${f.filename}: "${f.value}"`)
          .join(' vs ')}.`,
        severity: 'low',
        confidence: 0.91,
        field: 'director',
        values: dirFacts.map((f) => ({
          documentId: f.documentId,
          filename: f.filename,
          value: f.value,
        })),
        evidence: toEvidence(dirFacts),
      });
    }

    // 2. Missing information checks (GSTIN, PAN, and pending statutory fields)
    const gstFacts = allFactsByField.get('gstin') ?? [];
    const gstBlankOrMissing =
      gstFacts.length === 0 || gstFacts.every((f) => /blank|not provided/i.test(f.value));
    const panFacts = allFactsByField.get('pan') ?? [];
    const panBlankOrMissing =
      panFacts.length === 0 || panFacts.every((f) => /blank|not provided/i.test(f.value));

    if (gstBlankOrMissing || panBlankOrMissing) {
      const missingFields = [
        ...(gstBlankOrMissing ? ['GSTIN'] : []),
        ...(panBlankOrMissing ? ['PAN'] : []),
      ];
      const evidenceFacts = [...gstFacts, ...panFacts];
      findings.push({
        id: nextId(),
        category: 'missing_information',
        origin: evidenceFacts.length > 0 ? 'extracted_fact' : 'ai_interpretation',
        title: `Missing mandatory tax identifiers (${missingFields.join(' & ')})`,
        description: `${missingFields.join(' and ')} fields are blank on the application form and not corroborated in supporting documents. KYC/tax registration verification is incomplete.`,
        severity: 'high',
        confidence: 0.97,
        field: 'gstin_pan',
        values: input.documents.map((d) => {
          const g = docFactsMap.get(d.documentId)?.get('gstin')?.[0]?.value ?? 'Missing';
          const p = docFactsMap.get(d.documentId)?.get('pan')?.[0]?.value ?? 'Missing';
          return {
            documentId: d.documentId,
            filename: d.filename,
            value: `GSTIN: ${g}; PAN: ${p}`,
          };
        }),
        evidence: toEvidence(evidenceFacts),
      });
    }

    // Check any field present in some documents but absent in others where relevant
    for (const row of comparisonRows) {
      if (row.field === 'GSTIN' || row.field === 'PAN') continue;
      if (row.status === 'missing') {
        const missingFrom = input.documents.filter((d) => row.values[d.documentId] === 'Not present');
        const presentIn = input.documents.filter((d) => row.values[d.documentId] !== 'Not present');
        if (presentIn.length > 0 && missingFrom.length > 0 && missingFrom.length < input.documents.length) {
          const relevantFieldKey = Object.entries(FIELD_LABELS).find(([, v]) => v === row.field)?.[0];
          const evidenceFacts = relevantFieldKey ? (allFactsByField.get(relevantFieldKey) ?? []) : [];
          findings.push({
            id: nextId(),
            category: 'missing_information',
            origin: 'ai_interpretation',
            title: `${row.field} omitted in ${missingFrom.map((d) => d.filename).join(', ')}`,
            description: `${row.field} was observed in ${presentIn
              .map((d) => d.filename)
              .join(', ')}, but is not reported in ${missingFrom.map((d) => d.filename).join(', ')}.`,
            severity: 'low',
            confidence: 0.82,
            field: relevantFieldKey,
            evidence: toEvidence(evidenceFacts.slice(0, 2)),
          });
        }
      }
    }

    // 3. Key-value & obligation findings
    for (const field of ['requested_loan', 'net_profit', 'total_debt', 'date', 'obligation']) {
      const facts = allFactsByField.get(field) ?? [];
      if (facts.length === 0) continue;

      if (field === 'obligation') {
        findings.push({
          id: nextId(),
          category: 'key_value',
          origin: 'extracted_fact',
          title: `Extracted obligations and covenants (${facts.length})`,
          description: facts.map((f) => `[${f.filename}] ${f.value}`).join(' | '),
          severity: 'medium',
          confidence: 0.9,
          field: 'obligation',
          values: facts.map((f) => ({
            documentId: f.documentId,
            filename: f.filename,
            value: f.value,
          })),
          evidence: toEvidence(facts),
        });
      } else {
        findings.push({
          id: nextId(),
          category: 'key_value',
          origin: 'extracted_fact',
          title: `${FIELD_LABELS[field] ?? field}: ${facts.map((f) => f.value).join(' | ')}`,
          description: facts.map((f) => `${f.filename}: ${f.value}`).join('; '),
          severity: 'low',
          confidence: 0.94,
          field,
          values: facts.map((f) => ({
            documentId: f.documentId,
            filename: f.filename,
            value: f.value,
          })),
          evidence: toEvidence(facts),
        });
      }
    }

    const discrepancyCount = findings.filter((f) => f.category === 'discrepancy').length;
    const missingCount = findings.filter((f) => f.category === 'missing_information').length;
    const highCount = findings.filter((f) => f.severity === 'high').length;

    const summaryText =
      discrepancyCount > 0 || missingCount > 0
        ? `Analyzed ${input.documents.length} documents independently and cross-compared extracted facts for instruction "${input.instruction}". Identified ${discrepancyCount} discrepancies and ${missingCount} missing-information items (${highCount} high-severity). Critical blockers require analyst resolution before credit sanction.`
        : `Analyzed ${input.documents.length} documents independently for instruction "${input.instruction}". No material cross-document discrepancies were detected across extracted facts.`;

    findings.push({
      id: nextId(),
      category: 'summary',
      origin: 'ai_interpretation',
      title: 'Underwriting Risk & Consistency Assessment',
      description: summaryText,
      severity: highCount > 0 ? 'high' : 'low',
      confidence: 0.89,
      evidence: toEvidence(
        findings
          .filter((f) => f.severity === 'high')
          .flatMap((f) =>
            f.evidence.map((e) => ({
              field: f.field ?? 'summary',
              value: e.quote,
              quote: e.quote,
              chunkId: e.chunkId,
              page: e.page ?? null,
              row: e.row ?? null,
              confidence: f.confidence,
              documentId: e.documentId,
              filename: e.filename,
            })),
          )
          .slice(0, 4),
      ),
    });

    const output: Stage2Output = {
      summary: summaryText,
      comparisonTable: {
        fields: tableFields,
        rows: comparisonRows,
      },
      findings,
    };
    return output;
  }
}

function determineFieldStatus(
  field: string,
  documents: Stage2Input['documents'],
  docFactsMap: Map<string, Map<string, FactWithSource[]>>,
): 'match' | 'discrepancy' | 'missing' {
  const observed: string[] = [];
  let missingDocs = 0;

  for (const doc of documents) {
    const facts = docFactsMap.get(doc.documentId)?.get(field) ?? [];
    if (facts.length === 0) {
      missingDocs += 1;
      continue;
    }
    for (const f of facts) {
      if (/blank|not provided/i.test(f.value)) {
        missingDocs += 1;
      } else {
        observed.push(normalizeText(f.value));
      }
    }
  }

  if (field === 'annual_revenue') {
    const crVals = new Set<string>();
    for (const doc of documents) {
      const facts = docFactsMap.get(doc.documentId)?.get(field) ?? [];
      for (const f of facts) {
        const cr = parseInrToCrores(f.value);
        if (cr !== null) crVals.add(cr.toFixed(2));
      }
    }
    if (crVals.size > 1) return 'discrepancy';
  }

  if (new Set(observed).size > 1) {
    return 'discrepancy';
  }
  if (missingDocs > 0) {
    return 'missing';
  }
  return 'match';
}
