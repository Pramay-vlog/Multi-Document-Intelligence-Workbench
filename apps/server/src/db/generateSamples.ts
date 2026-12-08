import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { MONOREPO_ROOT } from '../config.js';
import { logger } from '../lib/logger.js';

function createPdfFile(outputPath: string, render: (doc: PDFKit.PDFDocument) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);
    render(doc);
    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', (err) => reject(err));
  });
}

/**
 * Generates synthetic banking-domain sample documents in /samples.
 */
export async function generateSamples(
  samplesDir = path.resolve(MONOREPO_ROOT, 'samples'),
): Promise<void> {
  fs.mkdirSync(samplesDir, { recursive: true });

  // 1. loan_application_form.pdf
  await createPdfFile(path.join(samplesDir, 'loan_application_form.pdf'), (doc) => {
    doc.fontSize(16).text('MERIDIAN COMMERCIAL BANK (FICTIONAL) - WORKING CAPITAL LOAN APPLICATION', {
      align: 'left',
    });
    doc.moveDown(0.5);
    doc.fontSize(10).text('Document Type: Loan Application Form | Reference: APP-SYNTH-2026-001');
    doc.text('Notice: All entities, figures, and identifiers in this document are synthetic.');
    doc.moveDown(1);

    doc.fontSize(12).text('1. Applicant Entity Details');
    doc.fontSize(10);
    doc.text('Applicant Legal Name: Meridian Trade Finance Pvt Ltd');
    doc.text('Registered Address: 14 Residency Road, Pune 411001');
    doc.text('Primary Director / Authorised Signatory: Aarav K. Menon');
    doc.text('GSTIN: ');
    doc.text('PAN: ');
    doc.moveDown(0.8);

    doc.fontSize(12).text('2. Business & Licensing Declarations');
    doc.fontSize(10);
    doc.text('Trade Licence Number: MTF/LIC/2019/0457');
    doc.text('Licence Validity: Valid till 31-Mar-2027');
    doc.text('Years in Operation: 7 years');
    doc.moveDown(0.8);

    doc.fontSize(12).text('3. Financial Request & Declarations');
    doc.fontSize(10);
    doc.text('Declared Annual Revenue (FY2024-25): INR 48.2 Cr');
    doc.text('Requested Loan Amount: INR 6 Cr (Working-Capital Revolving Facility)');
    doc.text('Proposed Tenor: 24 months');
    doc.text('Declaration Date: 15-Nov-2026');
    doc.moveDown(0.8);

    doc.fontSize(12).text('4. Key Covenants Acknowledged');
    doc.fontSize(10);
    doc.text('1. Maintain minimum current ratio of 1.25x throughout facility tenure.');
    doc.text('2. Submit quarterly audited receivables ageing and stock statements within 30 days.');
    doc.text('3. Notify lender within 15 days of any change in shareholding or trade licence status.');
  });

  // 2. audited_financials_summary.txt
  const auditedText = [
    'AUDITED FINANCIAL STATEMENTS SUMMARY (SYNTHETIC SAMPLE)',
    'Fiscal Year: FY2024-25 (01-Apr-2024 to 31-Mar-2025)',
    'Audit Firm: K. Rao & Associates, Chartered Accountants (Fictional)',
    'Audit Report Date: 28-Sep-2025',
    '',
    'Entity Details:',
    'Company Name: Meridian Trading Finance Private Limited',
    'Registered Office: 14 Residency Road, Pune 411001',
    'Managing Director: Arav K. Menon',
    '',
    'Key Financial Highlights (FY2024-25):',
    'Audited Annual Revenue from Operations: INR 41.7 Cr',
    'EBITDA: INR 5.84 Cr',
    'Net Profit After Tax (PAT): INR 3.12 Cr',
    'Total Debt Outstanding: INR 14.8 Cr',
    'Net Worth: INR 11.4 Cr',
    '',
    'Obligations & Contingent Notes:',
    '- Existing Term Loan Debt Service Obligation: INR 1.85 Cr per annum payable monthly.',
    '- Working Capital Covenant: Borrower must submit monthly inventory & receivables schedules.',
    '- Statutory Registrations: Tax & GST schedules pending updated filing verification.',
  ].join('\n');
  fs.writeFileSync(path.join(samplesDir, 'audited_financials_summary.txt'), auditedText, 'utf-8');

  // 3. bank_statement_summary.csv
  const csvRows = [
    'Month,Account Holder,Total Credits (INR Lakhs),Total Debits (INR Lakhs),Closing Balance (INR Lakhs),Remarks',
    'Apr-2024,Meridian Trade Finance P Ltd,220.50,208.10,42.40,Opening quarter trade receipts',
    'May-2024,Meridian Trade Finance P Ltd,235.00,229.40,48.00,Domestic trade settlements',
    'Jun-2024,Meridian Trade Finance P Ltd,218.20,214.00,52.20,Regular vendor disbursements',
    'Jul-2024,Meridian Trade Finance P Ltd,241.80,236.50,57.50,Trade receivables inflow',
    'Aug-2024,Meridian Trade Finance P Ltd,228.40,225.10,60.80,Seasonal moderation',
    'Sep-2024,Meridian Trade Finance P Ltd,249.60,242.30,68.10,Half-year settlement cycle',
    'Oct-2024,Meridian Trade Finance P Ltd,255.10,247.00,76.20,Festival quarter inflows',
    'Nov-2024,Meridian Trade Finance P Ltd,238.90,234.60,80.50,Working capital drawdowns repaid',
    'Dec-2024,Meridian Trade Finance P Ltd,244.00,239.20,85.30,Year-end collections',
    'Jan-2025,Meridian Trade Finance P Ltd,231.50,228.00,88.80,Post-holiday receipts',
    'Feb-2025,Meridian Trade Finance P Ltd,226.00,222.80,92.00,Regular commercial credits',
    'Mar-2025,Meridian Trade Finance P Ltd,251.00,246.40,96.60,FY2024-25 Total Annual Credits: INR 28.40 Cr (2840.00 Lakhs)',
  ].join('\n');
  fs.writeFileSync(path.join(samplesDir, 'bank_statement_summary.csv'), csvRows, 'utf-8');

  // 4. business_licence.pdf
  await createPdfFile(path.join(samplesDir, 'business_licence.pdf'), (doc) => {
    doc.fontSize(16).text('MUNICIPAL TRADE & COMMERCIAL LICENCE CERTIFICATE (FICTIONAL)');
    doc.moveDown(0.5);
    doc.fontSize(10).text('Issuing Authority: Pune Commercial Licensing Board (Synthetic Sample)');
    doc.moveDown(1);

    doc.fontSize(11);
    doc.text('Licence Number: MTF/LIC/2019/0475');
    doc.text('Licensee Name: Meridian Trade Finance Pvt Ltd');
    doc.text('Registered Premises Address: 41 Residency Rd, Pune 411 001');
    doc.text('Authorised Director: Aarav K. Menon');
    doc.moveDown(0.5);
    doc.text('Issue Date: 01-Apr-2020');
    doc.text('Expiry Date: 31-Mar-2025');
    doc.text('Current Licence Status: EXPIRED (Renewal required before commercial lending)');
    doc.moveDown(0.8);
    doc.text('Conditions: Licence must be displayed at registered premises and renewed prior to expiry.');
  });

  // 5. corrupt_sample.pdf
  const corruptBytes = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages ', 'ascii'),
    Buffer.from([0x00, 0xff, 0xfe, 0x12, 0x89, 0x99, 0xaa, 0xbb]),
  ]);
  fs.writeFileSync(path.join(samplesDir, 'corrupt_sample.pdf'), corruptBytes);

  // 6. unsupported_sample.exe.txt
  const fakeExeBytes = Buffer.concat([
    Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]),
    Buffer.from('This binary payload simulates an executable renamed to .txt\x00\x00PE\x00\x00', 'latin1'),
  ]);
  fs.writeFileSync(path.join(samplesDir, 'unsupported_sample.exe.txt'), fakeExeBytes);

  logger.info({ samplesDir }, 'Generated synthetic sample documents');
}
