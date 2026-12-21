import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  CalendarClock,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderLock,
  Globe,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Upload,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type {
  AppRoute,
  FontScaleMode,
  UiLanguageMode,
  WorkflowStatus,
  WorkflowTaskEntity,
} from '../core/types';
import { formatUtcDisplay, newId } from '../core/timeAndId';
import { readVaultBlobBytes } from '../core/storage/vaultFileStore';
import { describeMediaAccessError, getUserMediaWithTimeout } from '../core/device/permissions';
import { DevicePermissionsCard } from '../components/DevicePermissionsCard';
import { getTtsLanguageStatuses, isSpeechRecognitionAvailable } from '../engines/ocrAndSpeechEngine';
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
  const { navigate, can } = useVault();

  const workspaceRows: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    route: AppRoute;
    visible?: boolean;
  }> = [
    {
      title: 'Case & Evidence Vault',
      subtitle: 'CR records, legal holds & immutable hashes',
      icon: <FolderLock className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-purple)]/18 text-[var(--pv-purple)]',
      route: { name: 'case_vault' },
      visible: true,
    },
    {
      title: 'Evidence Camera',
      subtitle: 'Untouched originals + stamped GPS derivatives',
      icon: <Camera className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]',
      route: { name: 'evidence_camera' },
      visible: true,
    },
    {
      title: 'Safe External Import',
      subtitle: 'Magic-byte, macro & zip-bomb inspection',
      icon: <ShieldCheck className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]',
      route: { name: 'incoming_share' },
      visible: true,
    },
    {
      title: 'Station Registers (8)',
      subtitle: 'Inward, Outward, Visitor, Duty, Movement, Property, Dispatch & Pending',
      icon: <BookOpen className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      route: { name: 'registers' },
      visible: true,
    },
    {
      title: 'PDF Utilities & Deadlines',
      subtitle: 'Merge, split, rotate, extract, BNSS deadlines & QR check',
      icon: <CalendarClock className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
      route: { name: 'pdf_utilities' },
      visible: true,
    },
    {
      title: 'Forensic Suite',
      subtitle: 'CDR / IPDR / Tower correlation, EXIF, Email & URL parsers',
      icon: <Activity className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-crimson)]/18 text-[var(--pv-crimson)]',
      route: { name: 'forensic_suite' },
      visible: can('FORENSIC_ANALYZER'),
    },
    {
      title: 'OSINT Workspace (Guarded)',
      subtitle: 'Case-authorized indicators & offline structural checks',
      icon: <Globe className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      route: { name: 'osint_workspace' },
      visible: can('OSINT_MODULE'),
    },
  ];

  const governanceRows: Array<{
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    action: () => void;
  }> = [
    {
      title: 'RBAC Admin Console',
      subtitle: 'L0–L5 role delegation, identity switcher & policy controls',
      icon: <Users className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
      action: () => navigate({ name: 'rbac_admin' }),
    },
    {
      title: 'Approval Workflow',
      subtitle: 'Task stages, return-for-correction & comments',
      icon: <CheckCircle2 className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-primary-container)] text-[var(--pv-primary)]',
      action: () => navigate({ name: 'governance', initialTab: 0 }),
    },
    {
      title: 'Audio Notes & TTS',
      subtitle: 'Encrypted voice memos, dictation & EN/HI/MR readback',
      icon: <Mic className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-blue)]/18 text-[var(--pv-blue)]',
      action: () => navigate({ name: 'governance', initialTab: 1 }),
    },
    {
      title: 'Privacy, Accessibility & Backup',
      subtitle: 'Font scale, UI language, letterhead & .pvault transfer',
      icon: <Archive className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-emerald)]/18 text-[var(--pv-emerald)]',
      action: () => navigate({ name: 'governance', initialTab: 2 }),
    },
    {
      title: 'Audit Hash Chain',
      subtitle: 'Verify tamper-evident local event chain',
      icon: <ShieldCheck className="h-4 w-4" />,
      iconBg: 'bg-[var(--pv-amber)]/18 text-[var(--pv-amber)]',
      action: () => navigate({ name: 'governance', initialTab: 3 }),
    },
  ];

  return (
    <div className="space-y-6">
      <IosGroupedSection header="Investigation & Station Workspaces">
        {workspaceRows
          .filter((item) => item.visible !== false)
          .map((item) => (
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

      <IosGroupedSection header="Administration, Governance & Security">
        {governanceRows.map((g) => (
          <IosListRow
            key={g.title}
            icon={g.icon}
            iconBgClass={g.iconBg}
            title={g.title}
            subtitle={g.subtitle}
            onClick={g.action}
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
    can,
    saveWorkflowTask,
    recordAndSaveAudioNote,
    updateAutoLockTimeout,
    setAccessibilityFlags,
    setExtendedPreferences,
    auditVerification,
    storageStats,
    refreshAuditAndStats,
    runEncryptedBackup,
    runRestoreDrill,
    importBackupArchiveFile,
    postStatus,
  } = useVault();

  const [tab, setTab] = useState<number>(initialTab);
  const [taskFilter, setTaskFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED'>('ALL');
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState(settings.officerDisplayName || 'Duty Officer');
  const [taskPriority, setTaskPriority] = useState<'HIGH' | 'NORMAL' | 'LOW'>('NORMAL');
  const [reviewCommentDrafts, setReviewCommentDrafts] = useState<Record<string, string>>({});

  const [ttsLang, setTtsLang] = useState<'en' | 'hi' | 'mr'>('en');
  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsText, setTtsText] = useState(
    'Case diary draft ready for supervisory review.\nAll SHA-256 hashes verified intact.\nDispatch register prepared for station seal.',
  );
  const [ttsParaIndex, setTtsParaIndex] = useState(0);
  const [ttsPaused, setTtsPaused] = useState(false);

  const [recording, setRecording] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [audioSubject, setAudioSubject] = useState('Field Memo');
  const [transcriptDraft, setTranscriptDraft] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [audioUrls, setAudioUrls] = useState<Record<string, string>>({});

  const [letterStation, setLetterStation] = useState(settings.letterheadStation || settings.officerStation || 'Police Station');
  const [letterSignOff, setLetterSignOff] = useState(settings.letterheadSignOff || 'Station House Officer');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef<number>(0);
  const pvaultDrillInputRef = useRef<HTMLInputElement | null>(null);
  const pvaultMergeInputRef = useRef<HTMLInputElement | null>(null);

  const canCreate = can('CREATE');
  const canEdit = can('EDIT');
  const canApprove = can('APPROVE');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void refreshAuditAndStats();
  }, [refreshAuditAndStats, db.auditEvents.length]);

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

  const ttsParagraphs = useMemo(
    () =>
      ttsText
        .split(/\r?\n+/)
        .map((p) => p.trim())
        .filter(Boolean),
    [ttsText],
  );

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !canCreate) return;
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
    const nextStage = WORKFLOW_STAGES[idx + 1];
    if (nextStage === 'APPROVED' && !canApprove) {
      postStatus('Moving a task to APPROVED requires APPROVE permission.');
      return;
    }
    const comment = reviewCommentDrafts[task.taskId]?.trim() || task.reviewComment;
    await saveWorkflowTask({ ...task, status: nextStage, reviewComment: comment });
  };

  const returnTaskToDraft = async (task: WorkflowTaskEntity) => {
    if (!canApprove && !canEdit) return;
    const comment = reviewCommentDrafts[task.taskId]?.trim() || 'Returned for revision';
    await saveWorkflowTask({ ...task, status: 'DRAFT', reviewComment: comment });
    postStatus(`Returned '${task.title}' to DRAFT with review comment.`);
  };

  const speakParagraph = (paraIdx: number) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      postStatus('Browser SpeechSynthesis is unavailable.');
      return;
    }
    const bounded = Math.max(0, Math.min(ttsParagraphs.length - 1, paraIdx));
    const text = ttsParagraphs[bounded] ?? ttsText;
    setTtsParaIndex(bounded);
    setTtsPaused(false);
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = ttsLang === 'hi' ? 'hi-IN' : ttsLang === 'mr' ? 'mr-IN' : 'en-IN';
    utt.rate = ttsRate;
    window.speechSynthesis.speak(utt);
  };

  const handlePauseResumeTts = () => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    if (ttsPaused) {
      window.speechSynthesis.resume();
      setTtsPaused(false);
    } else {
      window.speechSynthesis.pause();
      setTtsPaused(true);
    }
  };

  const handleVoiceDictateNote = () => {
    if (!isSpeechRecognitionAvailable()) {
      postStatus('Offline browser SpeechRecognition engine unavailable on this device.');
      return;
    }
    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    const w = window as unknown as { SpeechRecognition?: SpeechRecCtor; webkitSpeechRecognition?: SpeechRecCtor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = ttsLang === 'hi' ? 'hi-IN' : ttsLang === 'mr' ? 'mr-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setDictating(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript ?? '';
      if (spoken) setTranscriptDraft((prev) => (prev ? `${prev} ${spoken}` : spoken));
    };
    rec.onerror = () => setDictating(false);
    rec.onend = () => setDictating(false);
    rec.start();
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
      const stream = await getUserMediaWithTimeout({ audio: true }, 'microphone');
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
      setMicError(describeMediaAccessError(err, 'microphone'));
    }
  };

  const visibleTasks = useMemo(
    () =>
      db.workflowTasks.filter((t) => {
        if (taskFilter === 'PENDING') return t.status !== 'COMPLETED';
        if (taskFilter === 'COMPLETED') return t.status === 'COMPLETED';
        return true;
      }),
    [db.workflowTasks, taskFilter],
  );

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
              <div className="flex flex-wrap items-center gap-2">
                <IosSegmentedControl
                  options={[
                    { value: 'ALL', label: 'All' },
                    { value: 'PENDING', label: 'Pending' },
                    { value: 'COMPLETED', label: 'Done' },
                  ]}
                  value={taskFilter}
                  onChange={setTaskFilter}
                  ariaLabel="Filter tasks"
                />
                <button
                  type="button"
                  disabled={!canCreate}
                  onClick={() => setShowTaskModal(true)}
                  className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)] disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Task</span>
                </button>
              </div>
            }
          />

          {visibleTasks.length === 0 ? (
            <EmptyVaultState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="No workflow tasks matching filter"
              description="Create an assignment to track supervisory review and dispatch milestones."
            />
          ) : (
            <IosGroupedSection>
              {visibleTasks.map((t) => {
                const canAdvance = WORKFLOW_STAGES.indexOf(t.status) < WORKFLOW_STAGES.length - 1;
                return (
                  <div key={t.taskId} className="space-y-2 p-4 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-[14px] font-semibold text-[var(--pv-text)]">{t.title}</div>
                        <div className="font-mono-tabular mt-0.5 text-[11px] text-[var(--pv-text-muted)]">
                          <span className="text-[var(--pv-primary)]">{t.status}</span> · {t.priority} · {t.assignee} · Due {formatUtcDisplay(t.dueDate)}
                        </div>
                        {t.reviewComment && (
                          <div className="mt-1 text-[11px] text-[var(--pv-amber)]">
                            Note: {t.reviewComment}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {t.status !== 'DRAFT' && t.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            disabled={!canEdit && !canApprove}
                            onClick={() => void returnTaskToDraft(t)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-[8px] bg-[var(--pv-amber)]/18 px-2.5 py-1 text-xs font-semibold text-[var(--pv-amber)] disabled:opacity-40"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Return</span>
                          </button>
                        )}
                        {canAdvance && (
                          <button
                            type="button"
                            disabled={!canEdit && !canApprove}
                            onClick={() => void advanceTaskStage(t)}
                            className="min-h-[36px] rounded-[8px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-semibold text-[var(--pv-primary)] disabled:opacity-40"
                          >
                            Advance →
                          </button>
                        )}
                      </div>
                    </div>
                    {canAdvance && (
                      <input
                        type="text"
                        value={reviewCommentDrafts[t.taskId] ?? ''}
                        onChange={(e) =>
                          setReviewCommentDrafts((prev) => ({ ...prev, [t.taskId]: e.target.value }))
                        }
                        placeholder="Optional reviewer comment before advancing or returning…"
                        className="min-h-[34px] w-full rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-[11px] text-[var(--pv-text)]"
                      />
                    )}
                  </div>
                );
              })}
            </IosGroupedSection>
          )}
        </div>
      )}

      {tab === 1 && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <IosGroupedSection header="Text-to-Speech & Speech Packs">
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

              <div className="font-mono-tabular flex items-center justify-between text-[11px] text-[var(--pv-text-muted)]">
                <span>
                  Paragraph {Math.min(ttsParaIndex + 1, Math.max(1, ttsParagraphs.length))} of {Math.max(1, ttsParagraphs.length)}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={ttsParaIndex <= 0}
                    onClick={() => speakParagraph(ttsParaIndex - 1)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[var(--pv-text)] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Prev Para</span>
                  </button>
                  <button
                    type="button"
                    disabled={ttsParaIndex >= ttsParagraphs.length - 1}
                    onClick={() => speakParagraph(ttsParaIndex + 1)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-[8px] bg-[var(--pv-fill)] px-2.5 text-[var(--pv-text)] disabled:opacity-40"
                  >
                    <span>Next Para</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => speakParagraph(ttsParaIndex)}
                  className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>Speak</span>
                </button>
                <button
                  type="button"
                  onClick={handlePauseResumeTts}
                  className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  {ttsPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  <span>{ttsPaused ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.speechSynthesis?.cancel();
                    setTtsPaused(false);
                  }}
                  className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  <VolumeX className="h-4 w-4" />
                  <span>Stop</span>
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {micError && <DisclaimerBanner tone="warning" text={micError} />}

            <IosGroupedSection header="Record Field Voice Note & Dictate">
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
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                    Transcript / Context Note
                  </label>
                  <button
                    type="button"
                    onClick={handleVoiceDictateNote}
                    className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 text-[11px] font-semibold ${
                      dictating ? 'bg-[var(--pv-crimson)]/20 text-[var(--pv-crimson)]' : 'bg-[var(--pv-fill)] text-[var(--pv-primary)]'
                    }`}
                  >
                    {dictating ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
                    <span>{dictating ? 'Listening…' : 'Dictate Draft'}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                  className="font-devanagari mt-1 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
              <div className="p-3">
                <button
                  type="button"
                  disabled={!canCreate}
                  onClick={() => void toggleRecording()}
                  className={`ios-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] px-4 py-2 text-xs font-semibold disabled:opacity-40 ${
                    recording ? 'bg-[var(--pv-danger-fill)] text-[var(--pv-on-danger)]' : 'bg-[var(--pv-primary-fill)] text-[var(--pv-on-primary)]'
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

          <DevicePermissionsCard />

          <IosGroupedSection header="Security, Accessibility & Simple UX (§22.2 & §45.2)">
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

            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="text-[14px] font-medium text-[var(--pv-text)]">Dynamic Font Size</div>
              <IosSegmentedControl
                options={[
                  { value: 'NORMAL', label: 'Normal' },
                  { value: 'LARGE', label: 'Large' },
                  { value: 'XL', label: 'Extra Large' },
                ]}
                value={settings.fontScale ?? 'NORMAL'}
                onChange={(fontScale: FontScaleMode) => setExtendedPreferences({ fontScale })}
                ariaLabel="Dynamic font size"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="text-[14px] font-medium text-[var(--pv-text)]">Interface Language Pack</div>
              <IosSegmentedControl
                options={[
                  { value: 'EN', label: 'English' },
                  { value: 'HI', label: 'हिन्दी' },
                  { value: 'MR', label: 'मराठी' },
                ]}
                value={settings.uiLanguage ?? 'EN'}
                onChange={(uiLanguage: UiLanguageMode) => setExtendedPreferences({ uiLanguage })}
                ariaLabel="Interface language pack"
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

            <IosSwitch
              checked={Boolean(settings.lowEndPerformanceMode)}
              onChange={(lowEndPerformanceMode) => setExtendedPreferences({ lowEndPerformanceMode })}
              label="Low-End Device Performance Mode"
              description="Reduces blur effects and heavy canvas previews for entry hardware"
            />
          </IosGroupedSection>

          <IosGroupedSection header="Default Official Letterhead & Sign-Off">
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Station Header</label>
                <input
                  type="text"
                  value={letterStation}
                  onChange={(e) => setLetterStation(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-xs text-[var(--pv-text)]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--pv-text-muted)]">Authorized Sign-Off</label>
                <input
                  type="text"
                  value={letterSignOff}
                  onChange={(e) => setLetterSignOff(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-xs text-[var(--pv-text)]"
                />
              </div>
            </div>
            <div className="px-4 pb-3">
              <button
                type="button"
                onClick={() => {
                  setExtendedPreferences({ letterheadStation: letterStation, letterheadSignOff: letterSignOff });
                  postStatus('Updated default station letterhead & sign-off.');
                }}
                className="min-h-[38px] rounded-[10px] bg-[var(--pv-fill)] px-3.5 text-xs font-semibold text-[var(--pv-primary)]"
              >
                Save Letterhead Defaults
              </button>
            </div>
          </IosGroupedSection>

          <IosGroupedSection header="Encrypted Archive (.pvault) & Controlled Transfer (§20.4)">
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1 text-xs">
                <div className="text-[14px] font-semibold text-[var(--pv-text)]">Backup, Restore Drill & Device Handover</div>
                <p className="mt-0.5 text-[var(--pv-text-muted)]">
                  Exports AES-256-GCM encrypted ZIP archive with SHA-256 manifest verification.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void runEncryptedBackup()}
                  className="ios-press min-h-[42px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
                >
                  Create Backup
                </button>
                <button
                  type="button"
                  onClick={() => void runRestoreDrill()}
                  className="ios-press min-h-[42px] rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  Verify Last
                </button>
                <button
                  type="button"
                  onClick={() => pvaultDrillInputRef.current?.click()}
                  className="ios-press inline-flex min-h-[42px] items-center gap-1 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold text-[var(--pv-text)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Drill .pvault</span>
                </button>
                <button
                  type="button"
                  onClick={() => pvaultMergeInputRef.current?.click()}
                  className="ios-press inline-flex min-h-[42px] items-center gap-1 rounded-[12px] bg-[var(--pv-primary-container)] px-3.5 py-2 text-xs font-semibold text-[var(--pv-primary)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import Transfer</span>
                </button>
              </div>
              <input
                ref={pvaultDrillInputRef}
                type="file"
                accept=".pvault,application/octet-stream"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.arrayBuffer().then((ab) => runRestoreDrill(new Uint8Array(ab)));
                  e.target.value = '';
                }}
              />
              <input
                ref={pvaultMergeInputRef}
                type="file"
                accept=".pvault,application/octet-stream"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void f.arrayBuffer().then((ab) => importBackupArchiveFile(new Uint8Array(ab)));
                  e.target.value = '';
                }}
              />
            </div>
          </IosGroupedSection>

          <IosGroupedSection header="Bundled Offline Language & Font Readiness (§22.1)">
            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span>English (Latin) · Inter & JetBrains Mono</span>
              <span className="text-[var(--pv-emerald)]">Bundled Offline</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span>Hindi / Marathi (Devanagari) · Noto Sans Devanagari</span>
              <span className="text-[var(--pv-emerald)]">Bundled Offline</span>
            </div>
            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span>Kruti Dev 010 Bi-Directional Transcoder</span>
              <span className="text-[var(--pv-emerald)]">Built-In Offline</span>
            </div>
          </IosGroupedSection>

          <div className="pt-2 text-center text-[11px] text-[var(--pv-text-muted)]">
            POLICE VAULT — Developed by CODELANCER CYBER SECURITY AND FORENSICS PVT. LTD.
          </div>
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
              className="ios-press inline-flex min-h-[42px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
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
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
            >
              Create Task
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
