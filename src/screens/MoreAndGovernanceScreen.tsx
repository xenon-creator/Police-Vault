import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  Camera,
  CheckCircle2,
  FolderLock,
  Mic,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { AppRoute, WorkflowStatus, WorkflowTaskEntity } from '../core/types';
import { formatUtcDisplay, newId } from '../core/timeAndId';
import { readVaultBlobBytes } from '../core/storage/vaultFileStore';
import { getTtsLanguageStatuses } from '../engines/ocrAndSpeechEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  IosListRow,
  IosSegmentedControl,
  IosSwitch,
  MetricReadout,
  ModalDialog,
  SectionHeader,
} from '../components/VaultUi';

export const MoreHubScreen: React.FC = () => {
  const { navigate } = useVault();

  const workspaceRows: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    route: AppRoute;
  }> = [
    {
      title: 'Case & Evidence Vault',
      subtitle: 'CR records, legal holds & immutable hashes',
      icon: <FolderLock className="h-4 w-4" />,
      iconBg: 'bg-purple-500/20 text-purple-300',
      route: { name: 'case_vault' },
    },
    {
      title: 'Evidence Camera',
      subtitle: 'Untouched originals + stamped GPS derivatives',
      icon: <Camera className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]',
      route: { name: 'evidence_camera' },
    },
    {
      title: 'Safe External Import',
      subtitle: 'Magic-byte, macro & zip-bomb inspection',
      icon: <ShieldCheck className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]',
      route: { name: 'incoming_share' },
    },
    {
      title: 'Station Registers (7)',
      subtitle: 'Inward, Visitor, Duty, Movement, Property & Dispatch',
      icon: <BookOpen className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      route: { name: 'registers' },
    },
    {
      title: 'Forensic Suite',
      subtitle: 'CDR / IPDR / Tower analysis & comm graph',
      icon: <Activity className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-crimson)]/18 text-[var(--pv-crimson)]',
      route: { name: 'forensic_suite' },
    },
  ];

  const governanceRows: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    tab: number;
  }> = [
    {
      title: 'Approval Workflow',
      subtitle: 'Task stages from draft to dispatch',
      icon: <CheckCircle2 className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
      tab: 0,
    },
    {
      title: 'Audio Notes & TTS',
      subtitle: 'Encrypted voice memos & EN/HI/MR readback',
      icon: <Mic className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      tab: 1,
    },
    {
      title: 'Privacy & Backup',
      subtitle: 'Auto-lock, high contrast & .pvault archive',
      icon: <Archive className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]',
      tab: 2,
    },
    {
      title: 'Audit Hash Chain',
      subtitle: 'Verify tamper-evident local event chain',
      icon: <ShieldCheck className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]',
      tab: 3,
    },
  ];

  return (
    <div className="space-y-6">
      <IosGroupedSection header="Investigation Workspaces">
        {workspaceRows.map((item) => (
          <IosListRow
            key={item.title}
            icon={item.icon}
            iconBgClass={item.iconBg}
            title={item.title}
            subtitle={item.subtitle}
            onClick={() => navigate(item.route)}
          />
        ))}
      </IosGroupedSection>

      <IosGroupedSection header="Governance, Audio & Security">
        {governanceRows.map((g) => (
          <IosListRow
            key={g.title}
            icon={g.icon}
            iconBgClass={g.iconBg}
            title={g.title}
            subtitle={g.subtitle}
            onClick={() => navigate({ name: 'governance', initialTab: g.tab })}
          />
        ))}
      </IosGroupedSection>
    </div>
  );
};

const WORKFLOW_STAGES: WorkflowStatus[] = ['DRAFT', 'REVIEW', 'APPROVED', 'DISPATCH', 'COMPLETED'];

export const GovernanceWorkspaceScreen: React.FC<{ initialTab?: number }> = ({ initialTab = 0 }) => {
  const {
    db,
    settings,
    saveWorkflowTask,
    recordAndSaveAudioNote,
    updateAutoLockTimeout,
    setAccessibilityFlags,
    auditVerification,
    storageStats,
    refreshAuditAndStats,
    runEncryptedBackup,
    runRestoreDrill,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<number>(initialTab);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState(settings.officerDisplayName || 'Duty Officer');
  const [taskPriority, setTaskPriority] = useState<'HIGH' | 'NORMAL' | 'LOW'>('NORMAL');

  const [ttsLang, setTtsLang] = useState<'en' | 'hi' | 'mr'>('en');
  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsText, setTtsText] = useState(
    'Case diary draft ready for supervisory review. All hashes verified intact.',
  );
  const [recording, setRecording] = useState(false);
  const [audioSubject, setAudioSubject] = useState('Field Memo');
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void refreshAuditAndStats();
  }, [refreshAuditAndStats]);

  useEffect(() => {
    if (tab !== 1) return;
    let cancelled = false;
    void (async () => {
      for (const note of db.audioNotes) {
        if (audioUrls[note.noteId]) continue;
        try {
          const bytes = await readVaultBlobBytes(note.filePath);
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'audio/webm' }));
          if (!cancelled) {
            setAudioUrls((prev) => ({ ...prev, [note.noteId]: url }));
          }
        } catch {
          // ignore
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, db.audioNotes, audioUrls]);

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const newTask: WorkflowTaskEntity = {
      taskId: newId('tsk'),
      title: taskTitle.trim(),
      linkedRecord: null,
      assignee: taskAssignee.trim() || settings.officerDisplayName,
      dueDate: Date.now() + 86_400_000,
      status: 'DRAFT',
      priority: taskPriority,
      repeatRule: 'NONE',
      reviewComment: '',
    };
    await saveWorkflowTask(newTask);
    setTaskTitle('');
    setShowTaskModal(false);
  };

  const advanceTaskStage = async (task: WorkflowTaskEntity) => {
    const idx = WORKFLOW_STAGES.indexOf(task.status);
    if (idx < 0 || idx >= WORKFLOW_STAGES.length - 1) return;
    await saveWorkflowTask({ ...task, status: WORKFLOW_STAGES[idx + 1] });
  };

  const handleSpeak = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      postStatus('Browser SpeechSynthesis is unavailable.');
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(ttsText);
    utt.lang = ttsLang === 'hi' ? 'hi-IN' : ttsLang === 'mr' ? 'mr-IN' : 'en-IN';
    utt.rate = ttsRate;
    window.speechSynthesis.speak(utt);
  };

  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setMicError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Browser microphone / MediaRecorder unsupported.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      recStartRef.current = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        void blob.arrayBuffer().then((ab) =>
          recordAndSaveAudioNote(
            audioSubject,
            new Uint8Array(ab),
            Date.now() - recStartRef.current,
            transcriptDraft,
          ),
        );
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : 'Microphone access denied.');
    }
  };

  const ttsStatuses = getTtsLanguageStatuses();
  const sortedAudits = [...db.auditEvents].sort((a, b) => b.seqNo - a.seqNo);

  return (
    <div className="space-y-4">
      <div className="max-w-full overflow-x-auto pb-1">
        <IosSegmentedControl
          options={[
            { value: 0, label: 'Workflow' },
            { value: 1, label: 'Audio & TTS' },
            { value: 2, label: 'Privacy & Backup' },
            { value: 3, label: 'Audit Chain' },
          ]}
          value={tab}
          onChange={setTab}
          ariaLabel="Governance sections"
        />
      </div>

      {tab === 0 && (
        <div className="space-y-4">
          <SectionHeader
            title="Approval & Dispatch Queue"
            subtitle="DRAFT → REVIEW → APPROVED → DISPATCH → COMPLETED"
            action={
              <button
                type="button"
                onClick={() => setShowTaskModal(true)}
                className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
              >
                <Plus className="h-4 w-4" />
                <span>Add Task</span>
              </button>
            }
          />

          {db.workflowTasks.length === 0 ? (
            <EmptyVaultState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No workflow tasks queued"
              description="Create an assignment to track supervisory review and dispatch milestones."
            />
          ) : (
            <IosGroupedSection>
              {db.workflowTasks.map((t) => {
                const canAdvance = WORKFLOW_STAGES.indexOf(t.status) < WORKFLOW_STAGES.length - 1;
                return (
                  <IosListRow
                    key={t.taskId}
                    title={t.title}
                    subtitle={
                      <span className="font-mono-tabular">
                        <span className="text-[var(--pv-primary)]">{t.status}</span> · {t.priority} · {t.assignee}
                      </span>
                    }
                    trailing={
                      canAdvance && (
                        <button
                          type="button"
                          onClick={() => void advanceTaskStage(t)}
                          className="min-h-[36px] rounded-[8px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-semibold text-[var(--pv-primary)]"
                        >
                          Advance →
                        </button>
                      )
                    }
                  />
                );
              })}
            </IosGroupedSection>
          )}
        </div>
      )}

      {tab === 1 && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <IosGroupedSection header="Text-to-Speech Language Packs">
              {ttsStatuses.map((s) => (
                <div key={s.code} className="flex items-center justify-between px-4 py-3 text-xs">
                  <span className="font-medium text-[var(--pv-text)]">{s.label}</span>
                  <span className={s.available ? 'text-[var(--pv-emerald)]' : 'text-[var(--pv-amber)]'}>
                    {s.detail}
                  </span>
                </div>
              ))}
            </IosGroupedSection>

            <div className="space-y-3 rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <IosSegmentedControl
                  options={[
                    { value: 'en', label: 'English' },
                    { value: 'hi', label: 'हिन्दी' },
                    { value: 'mr', label: 'मराठी' },
                  ]}
                  value={ttsLang}
                  onChange={setTtsLang}
                  ariaLabel="TTS language"
                />
                <label className="font-mono-tabular flex items-center gap-2 text-xs text-[var(--pv-text-muted)]">
                  {ttsRate.toFixed(1)}x
                  <input
                    type="range"
                    min={0.6}
                    max={1.6}
                    step={0.1}
                    value={ttsRate}
                    onChange={(e) => setTtsRate(Number(e.target.value))}
                    className="w-24 accent-[var(--pv-primary)]"
                  />
                </label>
              </div>

              <textarea
                rows={4}
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                className="font-devanagari w-full rounded-[12px] border border-[var(--pv-border)] bg-[var(--pv-bg)] p-3 text-xs text-[var(--pv-text)]"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSpeak}
                  className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>Speak</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.speechSynthesis?.cancel()}
                  className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  <VolumeX className="h-4 w-4" />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {micError && <DisclaimerBanner tone="warning" text={micError} />}

            <IosGroupedSection header="Record Field Voice Note">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Subject</label>
                <input
                  type="text"
                  value={audioSubject}
                  onChange={(e) => setAudioSubject(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Transcript / Context Note
                </label>
                <textarea
                  rows={2}
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="p-3">
                <button
                  type="button"
                  onClick={() => void toggleRecording()}
                  className={`ios-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] px-4 py-2 text-xs font-semibold ${
                    recording ? 'bg-[var(--pv-crimson)] text-white' : 'bg-[var(--pv-primary)] text-[#090B0F]'
                  }`}
                >
                  {recording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-4 w-4" />}
                  <span>{recording ? 'Stop & Encrypt Recording' : 'Record Voice Note'}</span>
                </button>
              </div>
            </IosGroupedSection>

            <IosGroupedSection header={`Encrypted Voice Notes (${db.audioNotes.length})`}>
              {db.audioNotes.length === 0 ? (
                <div className="p-4 text-center text-xs text-[var(--pv-text-muted)]">
                  No voice notes recorded yet.
                </div>
              ) : (
                db.audioNotes.map((n) => (
                  <div key={n.noteId} className="space-y-2 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--pv-text)]">{n.subject}</span>
                      <span className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                        {Math.round(n.durationMs / 1000)}s · {formatUtcDisplay(n.createdAt)}
                      </span>
                    </div>
                    {n.transcriptDraft && <p className="text-[var(--pv-text-secondary)]">{n.transcriptDraft}</p>}
                    <HashChip sha256={n.sha256} length={12} />
                    {audioUrls[n.noteId] && <audio controls src={audioUrls[n.noteId]} className="mt-1 h-8 w-full" />}
                  </div>
                ))
              )}
            </IosGroupedSection>
          </div>
        </div>
      )}

      {tab === 2 && (
        <div className="space-y-4">
          <section className="grid grid-cols-3 divide-x divide-[var(--pv-border)] rounded-[16px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] py-3.5 text-center">
            <MetricReadout label="Encrypted Blobs" value={storageStats.fileCount} accent="primary" />
            <MetricReadout
              label="Originals"
              value={`${(storageStats.originalsBytes / 1024).toFixed(1)} KB`}
            />
            <MetricReadout
              label="Derivatives"
              value={`${(storageStats.derivativesBytes / 1024).toFixed(1)} KB`}
            />
          </section>

          <IosGroupedSection header="Security & Accessibility">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="text-[14px] font-medium text-[var(--pv-text)]">Auto-Lock Timeout</div>
              <IosSegmentedControl
                options={[
                  { value: 0, label: 'Now' },
                  { value: 30, label: '30s' },
                  { value: 60, label: '1m' },
                  { value: 300, label: '5m' },
                ]}
                value={settings.autoLockTimeoutSeconds}
                onChange={updateAutoLockTimeout}
                ariaLabel="Auto-lock timeout"
              />
            </div>

            <IosSwitch
              checked={settings.highContrastMode}
              onChange={(checked) => setAccessibilityFlags(checked, settings.reducedMotionMode)}
              label="High Contrast Mode"
              description="Sharpen borders & text luminance for outdoor daylight legibility"
            />

            <IosSwitch
              checked={settings.reducedMotionMode}
              onChange={(checked) => setAccessibilityFlags(settings.highContrastMode, checked)}
              label="Reduced Motion"
              description="Minimize sheet and press transitions"
            />
          </IosGroupedSection>

          <IosGroupedSection header="Encrypted Archive (.pvault)">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1 text-xs">
                <div className="text-[14px] font-semibold text-[var(--pv-text)]">Vault Backup & Drill</div>
                <p className="mt-0.5 text-[var(--pv-text-muted)]">
                  Exports AES-256-GCM encrypted ZIP archive with manifest verification.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void runEncryptedBackup()}
                  className="ios-press min-h-[42px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
                >
                  Create Backup
                </button>
                <button
                  type="button"
                  onClick={() => void runRestoreDrill()}
                  className="ios-press min-h-[42px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  Restore Drill
                </button>
              </div>
            </div>
          </IosGroupedSection>
        </div>
      )}

      {tab === 3 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionHeader
              title={`Audit Hash Chain (${sortedAudits.length})`}
              subtitle="Tamper-evident local SHA-256 sequence"
            />
            <button
              type="button"
              onClick={() => void refreshAuditAndStats()}
              className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Verify Chain</span>
            </button>
          </div>

          {auditVerification && (
            <DisclaimerBanner
              tone={auditVerification.isValid ? 'success' : 'danger'}
              title={auditVerification.isValid ? 'Audit Hash Chain Intact' : 'Tamper Alert Detected'}
              text={auditVerification.message}
            />
          )}

          <IosGroupedSection>
            {sortedAudits.map((ev) => (
              <div key={ev.auditId} className="space-y-1 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono-tabular font-semibold text-[var(--pv-text)]">
                    #{ev.seqNo} · {ev.action} · {ev.actor}
                  </div>
                  <span
                    className={`font-mono-tabular flex items-center gap-1 text-[11px] font-semibold ${
                      ev.outcome === 'SUCCESS'
                        ? 'text-[var(--pv-emerald)]'
                        : ev.outcome === 'DENIED'
                          ? 'text-[var(--pv-amber)]'
                          : 'text-[var(--pv-crimson)]'
                    }`}
                  >
                    {ev.outcome === 'SUCCESS' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <ShieldAlert className="h-3 w-3" />
                    )}
                    {ev.outcome}
                  </span>
                </div>
                <p className="text-[var(--pv-text-secondary)]">{ev.detail}</p>
                <div className="font-mono-tabular text-[10px] text-[var(--pv-text-muted)]">
                  {formatUtcDisplay(ev.timestamp)} · {ev.entryHash.slice(0, 12)}… · Prev {ev.prevHash.slice(0, 12)}…
                </div>
              </div>
            ))}
          </IosGroupedSection>
        </div>
      )}

      {/* Add Task Sheet */}
      <ModalDialog
        open={showTaskModal}
        onClose={() => setShowTaskModal(false)}
        title="Add Workflow Task"
        subtitle="Starts at DRAFT stage"
      >
        <form onSubmit={handleAddTask} className="space-y-4">
          <IosGroupedSection>
            <div className="px-4 py-2.5">
              <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Task Title</label>
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Review CR-2026-104 Panchnama Draft"
                className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
              />
            </div>
            <div className="grid grid-cols-2 divide-x divide-[var(--pv-border)]">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Assignee</label>
                <input
                  type="text"
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">Priority</label>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as 'HIGH' | 'NORMAL' | 'LOW')}
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                >
                  <option value="HIGH">HIGH</option>
                  <option value="NORMAL">NORMAL</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
            </div>
          </IosGroupedSection>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowTaskModal(false)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
            >
              Create Task
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
