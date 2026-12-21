import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  FilePlus2,
  FileUp,
  Mic,
  MicOff,
  Plus,
  Save,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { TemplateEntity, TemplateFieldDef } from '../core/types';
import {
  detectFields,
  extractFieldsFromUploadedText,
  parseFieldsJson,
  renderTemplateBody,
} from '../engines/builtInTemplates';
import { readDocxBytes } from '../engines/docxEngine';
import { isSpeechRecognitionAvailable } from '../engines/ocrAndSpeechEngine';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import {
  DisclaimerBanner,
  IosGroupedSection,
  IosSegmentedControl,
  ModalDialog,
} from '../components/VaultUi';

export const TemplatesScreen: React.FC = () => {
  const { db, navigate, createTemplate, postStatus, can } = useVault();
  const [selectedCat, setSelectedCat] = useState('All');
  const [showBuilder, setShowBuilder] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Custom');
  const [newScope, setNewScope] = useState<TemplateEntity['scope']>('STATION');
  const [newBody, setNewBody] = useState(
    'CUSTOM STATION DRAFT\nStation: {{STATION}} | Case Ref: {{CR_NO}} | Date: {{DATE}}\nOfficer: {{OFFICER_NAME}}\n\nDetails:\n{{DETAILS}}\n\nSignature Placeholder: ______________________',
  );
  const [reviewedFields, setReviewedFields] = useState<TemplateFieldDef[]>(() => detectFields(newBody));
  const uploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setReviewedFields(detectFields(newBody));
  }, [newBody]);

  const categories = useMemo(() => {
    const cats = Array.from(new Set(db.templates.map((t) => t.category)));
    return ['All', ...cats].map((c) => ({ value: c, label: c }));
  }, [db.templates]);

  const visibleTemplates = useMemo(() => {
    if (selectedCat === 'All') return db.templates;
    return db.templates.filter((t) => t.category === selectedCat);
  }, [db.templates, selectedCat]);

  const handleUploadSource = async (file: File) => {
    const lower = file.name.toLowerCase();
    try {
      let extracted = '';
      if (lower.endsWith('.docx')) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const model = await readDocxBytes(bytes, file.name);
        extracted = model.paragraphs.map((p) => p.text).join('\n');
      } else {
        extracted = await file.text();
      }
      const res = extractFieldsFromUploadedText(extracted);
      if (!newName.trim()) {
        setNewName(file.name.replace(/\.[^.]+$/, ''));
      }
      setNewBody(res.suggestedBody);
      setReviewedFields(res.detectedFields);
      postStatus(`Extracted ${res.detectedFields.length} candidate field(s) from ${file.name} for review.`);
    } catch (err) {
      postStatus(`Unable to parse ${file.name}: ${err instanceof Error ? err.message : 'unsupported binary'}`);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newBody.trim()) return;
    await createTemplate(newName.trim(), newCategory.trim() || 'Custom', newBody, reviewedFields, newScope);
    setNewName('');
    setShowBuilder(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-full overflow-x-auto pb-1">
          <IosSegmentedControl
            options={categories}
            value={selectedCat}
            onChange={setSelectedCat}
            ariaLabel="Template category filter"
          />
        </div>

        <button
          type="button"
          disabled={!can('CREATE')}
          onClick={() => setShowBuilder(true)}
          className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
          <span>Custom Template</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleTemplates.map((tpl) => {
          const fields = parseFieldsJson(tpl.fieldsJson);
          return (
            <button
              key={tpl.templateId}
              type="button"
              onClick={() => navigate({ name: 'template_fill', templateId: tpl.templateId })}
              className="ios-press flex flex-col justify-between rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 text-left transition-colors hover:bg-[var(--pv-surface-variant)]/55"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-[var(--pv-primary-container)] text-[var(--pv-primary)]">
                      <FilePlus2 className="h-4 w-4" />
                    </div>
                    <span className="text-[14px] font-semibold text-[var(--pv-text)]">{tpl.name}</span>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[var(--pv-text-muted)]" />
                </div>
                <div className="font-mono-tabular mt-2 text-[11px] text-[var(--pv-text-muted)]">
                  {tpl.category} · v{tpl.version} · {tpl.effectiveDate} · {fields.length} fields
                </div>
              </div>
              <p className="font-devanagari mt-3 line-clamp-2 text-xs text-[var(--pv-text-secondary)]">
                {tpl.bodyTemplate.split('\n')[0]}
              </p>
            </button>
          );
        })}
      </div>

      <ModalDialog
        open={showBuilder}
        onClose={() => setShowBuilder(false)}
        title="Custom Template & Form Builder"
        subtitle="Upload DOCX/TXT or edit {{FIELD_NAME}} placeholders and review field types"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3">
            <span className="text-xs text-[var(--pv-text-secondary)]">
              Import an existing DOCX or text file to extract candidate placeholders:
            </span>
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-primary)]"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Upload DOCX / TXT</span>
            </button>
            <input
              ref={uploadRef}
              type="file"
              accept=".docx,.txt,.md"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadSource(file);
                e.target.value = '';
              }}
            />
          </div>

          <IosGroupedSection>
            <div className="grid grid-cols-1 divide-y divide-[var(--pv-border)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Template Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Property Release Memo"
                  className="mt-0.5 w-full bg-transparent text-sm text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Category
                </label>
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-sm text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Library Scope
                </label>
                <select
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value as TemplateEntity['scope'])}
                  className="mt-0.5 w-full bg-[var(--pv-surface)] text-sm text-[var(--pv-text)] outline-none"
                >
                  <option value="PERSONAL">User Library</option>
                  <option value="STATION">Station Library</option>
                  <option value="DEPARTMENT">Department Library</option>
                </select>
              </div>
            </div>
          </IosGroupedSection>

          <div>
            <label className="mb-1.5 block px-1 text-xs font-medium text-[var(--pv-text-muted)]">
              Template Body (English, Devanagari & {'{{PLACEHOLDERS}}'})
            </label>
            <textarea
              rows={8}
              required
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              className="font-devanagari w-full rounded-[14px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3.5 text-xs text-[var(--pv-text)] outline-none focus:border-[var(--pv-primary)]"
            />
          </div>

          {reviewedFields.length > 0 && (
            <div className="space-y-2 rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3">
              <div className="text-xs font-semibold text-[var(--pv-primary)]">
                Field Mapping Review ({reviewedFields.length} fields)
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {reviewedFields.map((f, idx) => (
                  <div key={f.key} className="flex items-center justify-between gap-2 rounded-[8px] bg-[var(--pv-surface)] px-2.5 py-1.5 text-xs">
                    <span className="font-mono-tabular truncate text-[var(--pv-text)]">{f.key}</span>
                    <select
                      value={f.type}
                      onChange={(e) => {
                        const nextType = e.target.value as TemplateFieldDef['type'];
                        setReviewedFields((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, type: nextType } : item)),
                        );
                      }}
                      className="rounded bg-[var(--pv-bg)] px-1.5 py-0.5 text-[11px] text-[var(--pv-text-secondary)]"
                    >
                      <option value="TEXT">Text</option>
                      <option value="DATE">Date</option>
                      <option value="NUMBER">Number</option>
                      <option value="MULTILINE">Multiline</option>
                      <option value="DROPDOWN">Dropdown</option>
                      <option value="CHECKBOX">Checkbox</option>
                      <option value="ATTACHMENT">Attachment</option>
                      <option value="SIGNATURE">Signature</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              Save Template
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};

export const TemplateFillScreen: React.FC<{ templateId: string }> = ({ templateId }) => {
  const { db, settings, saveDocumentText, addRegisterEntry, navigate, postStatus, can } = useVault();
  const template = db.templates.find((t) => t.templateId === templateId);
  const fields = useMemo(
    () => (template ? parseFieldsJson(template.fieldsJson) : []),
    [template],
  );

  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [targetRegisterId, setTargetRegisterId] = useState('reg_inward_outward');
  const [missingRequired, setMissingRequired] = useState<string[]>([]);
  const [dictatingField, setDictatingField] = useState<string | null>(null);
  const speechAvail = isSpeechRecognitionAvailable();

  useEffect(() => {
    if (!template) return;
    const today = new Date().toISOString().slice(0, 10);
    const initial: Record<string, string> = {};
    for (const f of fields) {
      if (f.key === 'OFFICER_NAME') initial[f.key] = settings.officerDisplayName || 'Duty Officer';
      else if (f.key === 'STATION') initial[f.key] = settings.officerStation || 'Station HQ';
      else if (f.key === 'DATE') initial[f.key] = today;
      else if (f.type === 'CHECKBOX') initial[f.key] = f.defaultValue ?? 'No';
      else if (f.type === 'DROPDOWN') initial[f.key] = f.options?.[0] ?? 'Normal';
      else initial[f.key] = f.defaultValue ?? '';
    }
    setValues(initial);
    setMissingRequired([]);
  }, [template, fields, settings.officerDisplayName, settings.officerStation]);

  if (!template) {
    return <DisclaimerBanner tone="danger" text="Template not found in vault." />;
  }

  const rendered = renderTemplateBody(template.bodyTemplate, values);

  const validateRequired = () => {
    const missing = fields.filter((f) => f.required && !(values[f.key] ?? '').trim()).map((f) => f.label);
    setMissingRequired(missing);
    return missing.length === 0;
  };

  const handleVoiceDictate = (fieldKey: string) => {
    if (!speechAvail) {
      postStatus('Speech-to-Text unavailable in this browser/offline mode.');
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
      webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'en-IN';
    setDictatingField(fieldKey);
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript ?? '';
      if (text) {
        setValues((prev) => ({
          ...prev,
          [fieldKey]: prev[fieldKey] ? `${prev[fieldKey]} ${text}` : text,
        }));
      }
    };
    rec.onend = () => setDictatingField(null);
    rec.start();
  };

  const handleSaveDocx = async () => {
    if (!validateRequired()) {
      postStatus('Please fill highlighted required fields before saving.');
      return;
    }
    setSaving(true);
    try {
      const created = await saveDocumentText({
        existingDocId: null,
        title: `${template.name} · ${values.CR_NO || values.DATE || 'Draft'}`,
        text: rendered,
        type: 'TEMPLATE_OUT',
        tags: `template,${template.category.toLowerCase()}`,
      });
      navigate({ name: 'document_editor', docId: created.docId });
    } finally {
      setSaving(false);
    }
  };

  const handleDirectPdf = () => {
    if (!validateRequired()) {
      postStatus('Fill required fields first.');
      return;
    }
    const title = `${template.name} Draft`;
    const bytes = generateTextPdfBytes(title, rendered.split('\n'));
    triggerBrowserDownload(bytes, `${template.name.replace(/\s+/g, '_')}.pdf`, 'application/pdf');
    postStatus(`Exported ${template.name} PDF.`);
  };

  const handleLogToRegister = async () => {
    const reg = db.registers.find((r) => r.registerId === targetRegisterId);
    if (!reg) return;
    const cols = JSON.parse(reg.columnsJson) as string[];
    const rowValues: Record<string, string> = {};
    cols.forEach((col, i) => {
      const cLower = col.toLowerCase();
      if (cLower.includes('date')) rowValues[col] = values.DATE || new Date().toISOString().slice(0, 10);
      else if (cLower.includes('subject') || cLower.includes('purpose') || cLower.includes('action'))
        rowValues[col] = values.SUBJECT || values.DETAILS || template.name;
      else if (cLower.includes('officer') || cLower.includes('assignee'))
        rowValues[col] = values.OFFICER_NAME || settings.officerDisplayName;
      else if (cLower.includes('ref') || cLower.includes('case'))
        rowValues[col] = values.REF_NO || values.CR_NO || template.name;
      else if (i === 1) rowValues[col] = template.name;
      else rowValues[col] = values.RECIPIENT || values.STATION || '';
    });
    await addRegisterEntry(reg.registerId, rowValues);
    postStatus(`Logged ${template.name} entry into ${reg.name}.`);
  };

  return (
    <div className="space-y-4">
      {missingRequired.length > 0 && (
        <DisclaimerBanner
          tone="warning"
          title="Missing Required Fields"
          text={`Please complete: ${missingRequired.join(', ')}`}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <IosGroupedSection
            header={`${template.name} · v${template.version} (${template.effectiveDate})`}
          >
            {fields.map((f) => (
              <div key={f.key} className="px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                    {f.label} {f.required ? '*' : ''}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleVoiceDictate(f.key)}
                    title={speechAvail ? 'Voice Dictation' : 'Speech-to-Text unsupported'}
                    className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[10px] text-[var(--pv-primary)] hover:bg-[var(--pv-fill)]"
                  >
                    {dictatingField === f.key ? <MicOff className="h-3 w-3 text-[var(--pv-crimson)]" /> : <Mic className="h-3 w-3" />}
                    <span>{dictatingField === f.key ? 'Listening…' : 'Dictate'}</span>
                  </button>
                </div>

                {f.type === 'MULTILINE' ? (
                  <textarea
                    rows={3}
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="font-devanagari mt-1 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                  />
                ) : f.type === 'DROPDOWN' ? (
                  <select
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="mt-1 min-h-[34px] w-full rounded bg-[var(--pv-bg)] px-2 text-xs text-[var(--pv-text)]"
                  >
                    {(f.options ?? ['Urgent', 'Normal', 'Routine']).map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : f.type === 'CHECKBOX' ? (
                  <label className="mt-1.5 flex items-center gap-2 text-xs text-[var(--pv-text)]">
                    <input
                      type="checkbox"
                      checked={values[f.key] === 'Yes'}
                      onChange={(e) =>
                        setValues((prev) => ({ ...prev, [f.key]: e.target.checked ? 'Yes' : 'No' }))
                      }
                      className="h-4 w-4 accent-[var(--pv-primary)]"
                    />
                    <span>Confirmed / Verified</span>
                  </label>
                ) : f.type === 'ATTACHMENT' ? (
                  <input
                    type="text"
                    placeholder="Reference filename or vault attachment ID…"
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="mt-1 min-h-[32px] w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                  />
                ) : (
                  <input
                    type={f.type === 'DATE' ? 'date' : f.type === 'NUMBER' ? 'number' : 'text'}
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="font-devanagari mt-1 min-h-[32px] w-full bg-transparent text-sm text-[var(--pv-text)] outline-none"
                  />
                )}
              </div>
            ))}
          </IosGroupedSection>
        </div>

        <section className="flex flex-col justify-between space-y-4 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 lg:col-span-6">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-[var(--pv-primary)]">Live Preview</div>
              <div className="flex items-center gap-1 text-[11px] text-[var(--pv-emerald)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Offline Ready</span>
              </div>
            </div>
            <pre className="font-devanagari max-h-[460px] overflow-y-auto rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-4 text-xs leading-relaxed whitespace-pre-wrap text-[var(--pv-text)]">
              {rendered}
            </pre>
          </div>

          <div className="space-y-3 border-t border-[var(--pv-border)] pt-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={targetRegisterId}
                onChange={(e) => setTargetRegisterId(e.target.value)}
                className="min-h-[38px] flex-1 rounded-[10px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-xs text-[var(--pv-text)]"
              >
                {db.registers.map((r) => (
                  <option key={r.registerId} value={r.registerId}>{r.name}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={!can('CREATE')}
                onClick={() => void handleLogToRegister()}
                className="ios-press inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-primary)] disabled:opacity-40"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Push to Register</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={!can('EXPORT')}
                onClick={handleDirectPdf}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export PDF</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveDocx()}
                disabled={saving || !can('CREATE')}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving…' : 'Save DOCX to Vault'}</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
