import type { TemplateEntity, TemplateFieldDef } from '../core/types';
import { sha256Text } from '../core/security/crypto';

export interface PreflightFinding {
  severity: 'WARNING' | 'INFO';
  title: string;
  detail: string;
}

export interface DiffLine {
  kind: 'UNCHANGED' | 'ADDED' | 'REMOVED';
  text: string;
}

export interface DocumentIntelligenceSuggestions {
  suggestedCrNos: string[];
  suggestedDates: string[];
  suggestedDocType: string | null;
  keywords: string[];
}

const RAW_BUILT_IN_TEMPLATES: Array<{
  id: string;
  name: string;
  category: string;
  body: string;
}> = [
  {
    id: 'tpl_case_diary',
    name: 'Case Diary',
    category: 'Investigation',
    body: `CASE DIARY (PLACEHOLDER TEMPLATE — DRAFT)
Station: {{STATION}} | Case Ref / CR No: {{CR_NO}} | Date: {{DATE}}
Investigating Officer: {{OFFICER_NAME}}

1. Time & Place of Action:
{{PLACE_TIME}}

2. Summary of Facts Observed (दिनांक / घटनाक्रम):
{{SUMMARY}}

3. Witnesses / Statements Recorded:
{{WITNESSES}}

4. Next Action / Follow-up:
{{NEXT_ACTION}}

Signature Placeholder: ______________________ ({{OFFICER_NAME}})`,
  },
  {
    id: 'tpl_investigation_report',
    name: 'Investigation Report',
    category: 'Investigation',
    body: `INVESTIGATION REPORT (DRAFT PLACEHOLDER)
Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
Submitting Officer: {{OFFICER_NAME}}

Scope & Reference:
{{SCOPE}}

Observed Evidence & Records:
{{FINDINGS}}

Assumptions & Limitations:
{{LIMITATIONS}}

Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_incident_report',
    name: 'Incident Report',
    category: 'Field',
    body: `INCIDENT REPORT (DRAFT PLACEHOLDER)
Incident ID: {{INCIDENT_ID}} | Date/Time: {{DATE}} | Station: {{STATION}}
Reporting Officer: {{OFFICER_NAME}}

Location / Landmark Note: {{LOCATION}}
Incident Narrative:
{{NARRATIVE}}

Immediate Measures Taken:
{{ACTION_TAKEN}}

Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_aavhal',
    name: 'Aavhal (अहवाल)',
    category: 'Marathi/Hindi',
    body: `अहवाल / रिपोर्ट (प्रारूप मसुदा)
पोलीस ठाणे: {{STATION}} | संदर्भ क्र.: {{CR_NO}} | दिनांक: {{DATE}}
प्रति, {{RECIPIENT}}

विषय: {{SUBJECT}}

सविस्तर तपशील:
{{DETAILS}}

स्वाक्षरी: ______________________ ({{OFFICER_NAME}})`,
  },
  {
    id: 'tpl_daily_report',
    name: 'Daily Report',
    category: 'Operations',
    body: `DAILY STATION SUMMARY REPORT (PLACEHOLDER)
Station: {{STATION}} | Shift Date: {{DATE}} | Duty Officer: {{OFFICER_NAME}}

Key Entries & Patrol Summary:
{{SUMMARY}}

Pending Urgent Tasks:
{{PENDING}}

Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_spot_report',
    name: 'Spot Report',
    category: 'Field',
    body: `SPOT INSPECTION REPORT (PLACEHOLDER)
Case / Incident Ref: {{CR_NO}} | Date & Time: {{DATE}}
Spot Location: {{LOCATION}} | Officer: {{OFFICER_NAME}}

Physical Observations at Scene:
{{OBSERVATIONS}}

Photos / Exhibits Captured:
{{EXHIBITS}}

Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_official_letter',
    name: 'Official Letter',
    category: 'Correspondence',
    body: `OFFICIAL CORRESPONDENCE DRAFT (PLACEHOLDER)
Ref No: {{REF_NO}} | Date: {{DATE}}
From: {{OFFICER_NAME}}, {{STATION}}
To: {{RECIPIENT}}

Subject: {{SUBJECT}}

Sir/Madam,
{{BODY}}

Yours faithfully,
{{OFFICER_NAME}}
Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_notice',
    name: 'Notice',
    category: 'Correspondence',
    body: `NOTICE DRAFT (PLACEHOLDER — REVIEW BEFORE ISSUE)
Notice Ref: {{REF_NO}} | Case Ref: {{CR_NO}} | Date: {{DATE}}
To: {{RECIPIENT_NAME}}, {{ADDRESS}}

You are hereby requested to appear / furnish records regarding:
{{MATTER}}

Date & Place of Appearance: {{APPEARANCE_DATE}} at {{STATION}}
Issuing Officer: {{OFFICER_NAME}}
Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_reminder_letter',
    name: 'Reminder Letter',
    category: 'Correspondence',
    body: `REMINDER LETTER DRAFT (PLACEHOLDER — REVIEW BEFORE ISSUE)
Reminder Priority: {{PRIORITY}} | Original Ref: {{REF_NO}} | Case Ref: {{CR_NO}} | Date: {{DATE}}
From: {{OFFICER_NAME}}, {{STATION}}
To: {{RECIPIENT}}

Subject: Reminder regarding {{SUBJECT}}

Reference is invited to our earlier communication dated {{EARLIER_DATE}}.
Please expedite the requested action/records:
{{DETAILS}}

Signature Placeholder: ______________________ ({{OFFICER_NAME}})`,
  },
  {
    id: 'tpl_forwarding_letter',
    name: 'Forwarding Letter',
    category: 'Correspondence',
    body: `FORWARDING LETTER DRAFT (PLACEHOLDER)
Outward Ref No: {{REF_NO}} | Case Ref: {{CR_NO}} | Date: {{DATE}}
From: {{OFFICER_NAME}}, {{STATION}}
To: {{RECIPIENT}}

Subject: Forwarding of {{SUBJECT}}

Enclosed please find the following documents/exhibits for necessary action:
{{ENCLOSURES}}

Remarks: {{DETAILS}}

Signature & Seal Placeholder: ______________________ ({{OFFICER_NAME}})`,
  },
  {
    id: 'tpl_panchnama',
    name: 'Panchnama (पंचनामा)',
    category: 'Field',
    body: `SPOT / SEIZURE PANCHNAMA DRAFT (PLACEHOLDER)
Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
Location: {{LOCATION}}
Panch Witnesses: {{PANCHAS}}

Details of Proceedings:
{{DETAILS}}

Panch Signatures: 1) ____________  2) ____________
Officer Signature: ______________________ ({{OFFICER_NAME}})`,
  },
  {
    id: 'tpl_seizure_memo',
    name: 'Seizure Memo',
    category: 'Evidence',
    body: `SEIZURE MEMO DRAFT (PLACEHOLDER)
Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
Seized From: {{PERSON_NAME}} | Location: {{LOCATION}}

Itemized Property Description:
{{ITEMS}}

Seal & Hash Reference (if digital): {{HASH_REF}}
Signature Placeholder: ______________________ ({{OFFICER_NAME}})`,
  },
  {
    id: 'tpl_statement',
    name: 'Statement',
    category: 'Investigation',
    body: `RECORDED STATEMENT DRAFT (PLACEHOLDER)
Case Ref: {{CR_NO}} | Date: {{DATE}} | Station: {{STATION}}
Deponent Name & Details: {{WITNESS_NAME}}

Statement Text:
{{STATEMENT_TEXT}}

Read over and admitted correct.
Deponent Sign: ____________ | Recorded By: {{OFFICER_NAME}}`,
  },
  {
    id: 'tpl_court_submission',
    name: 'Court Submission',
    category: 'Judicial',
    body: `SUBMISSION / COMPLIANCE DRAFT (PLACEHOLDER)
Case Ref: {{CR_NO}} | Station: {{STATION}} | Date: {{DATE}}
Before: {{COURT_NAME}}

Subject: {{SUBJECT}}

Brief Submission:
{{SUBMISSION_BODY}}

Submitted by: {{OFFICER_NAME}}
Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_compliance_report',
    name: 'Compliance Report',
    category: 'Operations',
    body: `COMPLIANCE REPORT DRAFT (PLACEHOLDER)
Reference Order: {{REF_NO}} | Date: {{DATE}} | Station: {{STATION}}
Compliance Officer: {{OFFICER_NAME}}

Actions Completed:
{{ACTIONS}}

Supporting Attachments: {{ATTACHMENTS}}
Signature Placeholder: ______________________`,
  },
  {
    id: 'tpl_leave_app',
    name: 'Leave Application',
    category: 'Admin',
    body: `LEAVE APPLICATION DRAFT (PLACEHOLDER)
Date: {{DATE}} | Station/Unit: {{STATION}}
Applicant: {{OFFICER_NAME}}

Leave Type & Period: {{LEAVE_PERIOD}}
Reason: {{REASON}}
Alternate Charge Arrangement: {{ALTERNATE}}

Applicant Signature: ______________________`,
  },
  {
    id: 'tpl_duty_order',
    name: 'Duty Order',
    category: 'Admin',
    body: `DUTY ORDER DRAFT (PLACEHOLDER)
Order No: {{REF_NO}} | Date: {{DATE}} | Station: {{STATION}}
Assigned Officer(s): {{OFFICER_NAME}}

Duty Assignment & Shift: {{DUTY_DETAILS}}
Reporting Time & Location: {{REPORT_TIME}}

Issuing Authority Signature: ______________________`,
  },
];

export function detectFields(body: string): TemplateFieldDef[] {
  const regex = /\{\{([A-Za-z0-9_]+)\}\}/g;
  const seen = new Set<string>();
  const out: TemplateFieldDef[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    const key = match[1];
    if (seen.has(key)) continue;
    seen.add(key);
    const lower = key.replace(/_/g, ' ').toLowerCase();
    const label = lower.charAt(0).toUpperCase() + lower.slice(1);
    let type: TemplateFieldDef['type'] = 'TEXT';
    let options: string[] | undefined;

    if (key.includes('DATE')) type = 'DATE';
    else if (key.includes('SIGNATURE') || key.includes('SIGN')) type = 'SIGNATURE';
    else if (key.includes('ATTACHMENT') || key.includes('ENCLOSURE')) type = 'ATTACHMENT';
    else if (key === 'PRIORITY') {
      type = 'DROPDOWN';
      options = ['Urgent', 'Normal', 'Routine'];
    } else if (key.includes('CHECK') || key.includes('VERIFIED')) {
      type = 'CHECKBOX';
    } else if (
      key.includes('SUMMARY') ||
      key.includes('DETAILS') ||
      key.includes('BODY') ||
      key.includes('TEXT') ||
      key.includes('FINDINGS') ||
      key.includes('ITEMS') ||
      key.includes('NARRATIVE') ||
      key.includes('OBSERVATIONS') ||
      key.includes('ACTIONS')
    ) {
      type = 'MULTILINE';
    }
    out.push({ key, label, type, required: true, options });
  }
  return out;
}

export function extractFieldsFromUploadedText(rawText: string): {
  suggestedBody: string;
  detectedFields: TemplateFieldDef[];
} {
  let normalized = rawText.trim();
  // Convert [Field Name] placeholders or underscores to {{FIELD_NAME}} for officer review
  normalized = normalized.replace(/\[([A-Za-z0-9_ /-]{2,32})\]/g, (_, inner: string) => {
    const key = inner
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return key ? `{{${key}}}` : _;
  });

  // If no {{PLACEHOLDERS}} exist yet, detect common header lines like "Station:", "CR No:", "Date:", "Subject:"
  if (!/\{\{[A-Za-z0-9_]+\}\}/.test(normalized)) {
    const fieldRules: Array<[RegExp, string]> = [
      [/^(Police\s*Station|Station)\s*:\s*$/im, '$1: {{STATION}}'],
      [/^(CR\s*No\.?|Case\s*Ref\.?)\s*:\s*$/im, '$1: {{CR_NO}}'],
      [/^(Date|दिनांक)\s*:\s*$/im, '$1: {{DATE}}'],
      [/^(Officer(\s*Name)?)\s*:\s*$/im, '$1: {{OFFICER_NAME}}'],
      [/^(Subject|विषय)\s*:\s*$/im, '$1: {{SUBJECT}}'],
      [/^(Applicant(\s*Details)?)\s*:\s*$/im, '$1: {{APPLICANT_DETAILS}}'],
    ];
    for (const [pat, rep] of fieldRules) {
      normalized = normalized.replace(pat, rep);
    }
    if (!/\{\{[A-Za-z0-9_]+\}\}/.test(normalized)) {
      normalized = `Station: {{STATION}} | CR No: {{CR_NO}} | Date: {{DATE}}\nOfficer: {{OFFICER_NAME}}\n\n${normalized}\n\nSignature Placeholder: {{SIGNATURE}}`;
    }
  }

  return {
    suggestedBody: normalized,
    detectedFields: detectFields(normalized),
  };
}

export function extractDocumentIntelligence(text: string): DocumentIntelligenceSuggestions {
  const crMatches = Array.from(
    new Set([
      ...Array.from(text.matchAll(/\b(?:CR|FIR|INC)[-\s/#:]*\d{2,4}[-/]\d{1,6}\b/gi)).map((m) => m[0].trim()),
      ...Array.from(text.matchAll(/\b(?:CR\s*No\.?\s*:?\s*)([A-Z0-9/-]{3,20})/gi)).map((m) => m[1].trim()),
    ]),
  ).slice(0, 5);

  const dateMatches = Array.from(
    new Set([
      ...Array.from(text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)).map((m) => m[0]),
      ...Array.from(text.matchAll(/\b\d{2}[/-]\d{2}[/-]\d{4}\b/g)).map((m) => m[0]),
    ]),
  ).slice(0, 6);

  const lower = text.toLowerCase();
  let suggestedDocType: string | null = null;
  if (lower.includes('panchnama') || text.includes('पंचनामा')) suggestedDocType = 'Panchnama';
  else if (lower.includes('seizure memo')) suggestedDocType = 'Seizure Memo';
  else if (lower.includes('case diary')) suggestedDocType = 'Case Diary';
  else if (lower.includes('spot inspection') || lower.includes('spot report')) suggestedDocType = 'Spot Report';
  else if (lower.includes('reminder')) suggestedDocType = 'Reminder Letter';
  else if (lower.includes('forwarding')) suggestedDocType = 'Forwarding Letter';
  else if (lower.includes('notice')) suggestedDocType = 'Notice';
  else if (lower.includes('aavhal') || text.includes('अहवाल')) suggestedDocType = 'Aavhal';
  else if (lower.includes('statement')) suggestedDocType = 'Statement';

  const keywords: string[] = [];
  for (const kw of ['CDR', 'IPDR', 'SHA-256', 'FIR', 'Court', 'BNS', 'BNSS', 'IPC', 'CrPC', 'Evidence']) {
    if (lower.includes(kw.toLowerCase())) keywords.push(kw);
  }

  return {
    suggestedCrNos: crMatches,
    suggestedDates: dateMatches,
    suggestedDocType,
    keywords,
  };
}

export function parseFieldsJson(fieldsJson: string): TemplateFieldDef[] {
  try {
    return JSON.parse(fieldsJson) as TemplateFieldDef[];
  } catch {
    return [];
  }
}

export function renderTemplateBody(bodyTemplate: string, values: Record<string, string>): string {
  let result = bodyTemplate;
  for (const [k, v] of Object.entries(values)) {
    result = result.split(`{{${k}}}`).join(v);
  }
  return result;
}

export async function buildDefaultTemplates(): Promise<TemplateEntity[]> {
  const list: TemplateEntity[] = [];
  for (const item of RAW_BUILT_IN_TEMPLATES) {
    const fields = detectFields(item.body);
    const checksum = await sha256Text(item.body);
    list.push({
      templateId: item.id,
      name: item.name,
      category: item.category,
      version: 1,
      effectiveDate: '2026-12-01',
      owner: 'Police Vault Placeholder Library',
      checksum,
      bodyTemplate: item.body,
      fieldsJson: JSON.stringify(fields),
      isBuiltIn: true,
      scope: 'STATION',
    });
  }
  return list;
}

export function checkDocumentPreflight(title: string, text: string): PreflightFinding[] {
  const findings: PreflightFinding[] = [];
  if (!title.trim()) {
    findings.push({
      severity: 'WARNING',
      title: 'Missing title',
      detail: 'Provide a clear document title before export.',
    });
  }
  const unresolvedMatches = Array.from(text.matchAll(/\{\{([A-Za-z0-9_]+)\}\}/g)).map((m) => m[1]);
  const unresolved = Array.from(new Set(unresolvedMatches));
  if (unresolved.length > 0) {
    findings.push({
      severity: 'WARNING',
      title: 'Unfilled template placeholders',
      detail: `Remaining placeholders: ${unresolved.join(', ')}`,
    });
  }
  if (text.trim().length < 20) {
    findings.push({
      severity: 'WARNING',
      title: 'Near-empty page content',
      detail: 'Document has fewer than 20 characters.',
    });
  }
  const isoDates = Array.from(text.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)).map((m) => m[0]);
  const slashDates = Array.from(text.matchAll(/\b\d{2}\/\d{2}\/\d{4}\b/g)).map((m) => m[0]);
  if (isoDates.length > 0 && slashDates.length > 0) {
    findings.push({
      severity: 'INFO',
      title: 'Mixed date formats detected',
      detail: `Found both YYYY-MM-DD (${isoDates[0]}) and DD/MM/YYYY (${slashDates[0]}). Verify consistency.`,
    });
  }
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 15);
  const counts = new Map<string, number>();
  for (const l of lines) counts.set(l, (counts.get(l) ?? 0) + 1);
  const duplicates = Array.from(counts.entries())
    .filter(([, count]) => count > 1)
    .map(([line]) => line);
  if (duplicates.length > 0) {
    findings.push({
      severity: 'INFO',
      title: 'Duplicate paragraphs detected',
      detail: `Repeated line(s): ${duplicates.slice(0, 2).join(' | ')}`,
    });
  }
  if (!/signature/i.test(text) && !text.includes('स्वाक्षरी')) {
    findings.push({
      severity: 'INFO',
      title: 'No signature placeholder detected',
      detail: 'Consider verifying whether an officer/witness sign-off block is needed.',
    });
  }
  findings.push({
    severity: 'INFO',
    title: 'Assistive check notice',
    detail: 'Preflight checks are assistive only and do not certify legal correctness or admissibility.',
  });
  return findings;
}

export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const m = oldLines.length;
  const n = newLines.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = oldLines[i] === newLines[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      out.push({ kind: 'UNCHANGED', text: oldLines[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'REMOVED', text: oldLines[i] });
      i += 1;
    } else {
      out.push({ kind: 'ADDED', text: newLines[j] });
      j += 1;
    }
  }
  while (i < m) out.push({ kind: 'REMOVED', text: oldLines[i++] });
  while (j < n) out.push({ kind: 'ADDED', text: newLines[j++] });
  return out;
}
