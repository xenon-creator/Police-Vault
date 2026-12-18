import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, FilePlus2, Plus, Save } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { parseFieldsJson, renderTemplateBody } from '../engines/builtInTemplates';
import { generateTextPdfBytes } from '../engines/pdfEngine';
import { triggerBrowserDownload } from '../core/storage/vaultFileStore';
import {
  DisclaimerBanner,
  IosGroupedSection,
  IosSegmentedControl,
  ModalDialog,
} from '../components/VaultUi';

export const TemplatesScreen: React.FC = () => {
  const { db, navigate, createTemplate } = useVault();
  const [selectedCat, setSelectedCat] = useState('All');
  const [showBuilder, setShowBuilder] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Custom');
  const [newBody, setNewBody] = useState(
    'CUSTOM STATION DRAFT\nStation: {{STATION}} | Case Ref: {{CR_NO}} | Date: {{DATE}}\nOfficer: {{OFFICER_NAME}}\n\nDetails:\n{{DETAILS}}\n\nSignature Placeholder: ______________________',
  );

  const categories = useMemo(() => {
    const cats = Array.from(new Set(db.templates.map((t) => t.category)));
    return ['All', ...cats].map((c) => ({ value: c, label: c }));
  }, [db.templates]);

  const visibleTemplates = useMemo(() => {
    if (selectedCat === 'All') return db.templates;
    return db.templates.filter((t) => t.category === selectedCat);
  }, [db.templates, selectedCat]);

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newBody.trim()) return;
    await createTemplate(newName.trim(), newCategory.trim() || 'Custom', newBody);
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
          onClick={() => setShowBuilder(true)}
          className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F]"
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
                  {tpl.category} · {fields.length} fields · {tpl.isBuiltIn ? 'Built-in' : 'Custom'}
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
        title="Custom Station Template"
        subtitle="Use {{FIELD_NAME}} placeholders for automatic forms"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <IosGroupedSection>
            <div className="grid grid-cols-1 divide-y divide-[var(--pv-border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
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
            </div>
          </IosGroupedSection>

          <div>
            <label className="mb-1.5 block px-1 text-xs font-medium text-[var(--pv-text-muted)]">
              Template Body (English, Devanagari & {'{{PLACEHOLDERS}}'})
            </label>
            <textarea
              rows={9}
              required
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              className="font-devanagari w-full rounded-[14px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3.5 text-xs text-[var(--pv-text)] outline-none focus:border-[var(--pv-primary)]"
            />
          </div>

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
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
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
  const { db, settings, saveDocumentText, navigate, postStatus } = useVault();
  const template = db.templates.find((t) => t.templateId === templateId);
  const fields = useMemo(
    () => (template ? parseFieldsJson(template.fieldsJson) : []),
    [template],
  );

  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!template) return;
    const today = new Date().toISOString().slice(0, 10);
    const initial: Record<string, string> = {};
    for (const f of fields) {
      if (f.key === 'OFFICER_NAME') initial[f.key] = settings.officerDisplayName || 'Duty Officer';
      else if (f.key === 'STATION') initial[f.key] = settings.officerStation || 'Station HQ';
      else if (f.key === 'DATE') initial[f.key] = today;
      else initial[f.key] = '';
    }
    setValues(initial);
  }, [template, fields, settings.officerDisplayName, settings.officerStation]);

  if (!template) {
    return <DisclaimerBanner tone="danger" text="Template not found in vault." />;
  }

  const rendered = renderTemplateBody(template.bodyTemplate, values);

  const handleSaveDocx = async () => {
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
    const title = `${template.name} Draft`;
    const bytes = generateTextPdfBytes(title, rendered.split('\n'));
    triggerBrowserDownload(bytes, `${template.name.replace(/\s+/g, '_')}.pdf`, 'application/pdf');
    postStatus(`Exported ${template.name} PDF.`);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <IosGroupedSection header={`${template.name} · ${template.category}`}>
          {fields.map((f) => (
            <div key={f.key} className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                {f.label}
              </label>
              {f.type === 'MULTILINE' ? (
                <textarea
                  rows={3}
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                  className="font-devanagari mt-1 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              ) : (
                <input
                  type={f.type === 'DATE' ? 'date' : 'text'}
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
          <div className="text-xs font-semibold text-[var(--pv-primary)]">Live Preview</div>
          <pre className="font-devanagari max-h-[500px] overflow-y-auto rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-4 text-xs leading-relaxed whitespace-pre-wrap text-[var(--pv-text)]">
            {rendered}
          </pre>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--pv-border)] pt-3.5">
          <button
            type="button"
            onClick={handleDirectPdf}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveDocx()}
            disabled={saving}
            className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F] disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving…' : 'Save DOCX to Vault'}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
