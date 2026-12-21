import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  ImagePlus,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import { readVaultBlobBytes, triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { describeGeolocationError, describeMediaAccessError, getUserMediaWithTimeout } from '../core/device/permissions';
import { bytesToDataUrl, createSyntheticSceneDataUrl } from '../engines/ocrAndSpeechEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  IosSegmentedControl,
  ModalDialog,
} from '../components/VaultUi';

type CaptureLocationMode = 'VERIFIED_25M' | 'CAPTURE_NOW' | 'NO_LOCATION';

export const EvidenceCameraScreen: React.FC = () => {
  const { db, captureEvidence, verifyIntegrity, postStatus, can } = useVault();

  const [tab, setTab] = useState<'CAPTURE' | 'GALLERY' | 'MAP'>('CAPTURE');
  const [locMode, setLocMode] = useState<CaptureLocationMode>('CAPTURE_NOW');
  const [gpsFix, setGpsFix] = useState<{ lat: number; lon: number; accuracyM: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('GPS idle — tap Check GPS or capture directly.');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [landmarkNote, setLandmarkNote] = useState('');
  const [incidentNotes, setIncidentNotes] = useState('');
  const [verifyOverrideReason, setVerifyOverrideReason] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [galleryExportConfirmId, setGalleryExportConfirmId] = useState<string | null>(null);

  const [derivativeUrls, setDerivativeUrls] = useState<Record<string, string>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canCreate = can('CREATE');
  const canExport = can('EXPORT');

  const stopCameraStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const closeCamera = () => {
    stopCameraStream();
    setCameraActive(false);
    setCameraError(null);
  };

  const openCamera = async () => {
    // Call getUserMedia directly from the click handler so the browser shows its permission prompt.
    setCameraError(null);
    setCameraActive(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(describeMediaAccessError(new Error('Camera API unavailable'), 'camera'));
      return;
    }
    try {
      stopCameraStream();
      const stream = await getUserMediaWithTimeout(
        { video: { facingMode: { ideal: 'environment' } } },
        'camera',
      );
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      setCameraError(describeMediaAccessError(err, 'camera'));
    }
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (tab !== 'GALLERY') return;
    let cancelled = false;
    void (async () => {
      for (const cap of db.evidenceCaptures) {
        if (!cap.stampedDerivativePath || derivativeUrls[cap.captureId]) continue;
        try {
          const bytes = await readVaultBlobBytes(cap.stampedDerivativePath);
          const url = bytesToDataUrl(bytes, 'image/jpeg');
          if (!cancelled) {
            setDerivativeUrls((prev) => ({ ...prev, [cap.captureId]: url }));
          }
        } catch {
          // ignore
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, db.evidenceCaptures, derivativeUrls]);

  const checkGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation unsupported in this browser.');
      return;
    }
    setGpsStatus('Querying device GPS…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        });
        setGpsStatus(
          `Fix: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`,
        );
      },
      (err) => {
        setGpsFix(null);
        setGpsStatus(describeGeolocationError(err));
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const commitPhotoDataUrl = async (dataUrl: string) => {
    if (!canCreate) {
      postStatus('Active role does not permit creating evidence captures.');
      return;
    }
    const needsVerifiedOverride = locMode === 'VERIFIED_25M' && (!gpsFix || gpsFix.accuracyM > 25);
    if (needsVerifiedOverride && verifyOverrideReason.trim().length < 5) {
      postStatus(
        'Verified Fix needs GPS accuracy <= 25m. Or write a reason below to override the check.',
      );
      return;
    }
    setBusy(true);
    try {
      const useLoc = locMode !== 'NO_LOCATION' && gpsFix !== null;
      const mergedNotes = needsVerifiedOverride
        ? `${incidentNotes.trim()} [GPS override reason: ${verifyOverrideReason.trim()}]`.trim()
        : incidentNotes;
      await captureEvidence({
        imageDataUrl: dataUrl,
        lat: useLoc ? gpsFix.lat : null,
        lon: useLoc ? gpsFix.lon : null,
        accuracyM: useLoc ? gpsFix.accuracyM : null,
        locationSource:
          locMode === 'NO_LOCATION'
            ? 'NONE_SELECTED'
            : useLoc
              ? 'BROWSER_GEOLOCATION'
              : 'UNAVAILABLE_AT_CAPTURE',
        isMockLocation: false,
        manualLandmarkNote: landmarkNote,
        notes: mergedNotes,
        caseId: selectedCaseId || null,
      });
      setIncidentNotes('');
      setVerifyOverrideReason('');
      setTab('GALLERY');
    } finally {
      setBusy(false);
    }
  };

  const snapFromCamera = () => {
    const v = videoRef.current;
    if (!v || v.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    void commitPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.92));
  };

  const exportManifest = (capId: string) => {
    if (!canExport) {
      postStatus('Export disabled by RBAC role or department policy.');
      return;
    }
    const cap = db.evidenceCaptures.find((c) => c.captureId === capId);
    if (!cap) return;
    const linkedCase = cap.caseId ? db.cases.find((c) => c.caseId === cap.caseId) : null;
    const lines = [
      'POLICE VAULT — EVIDENCE CAPTURE MANIFEST',
      `Capture ID: ${cap.captureId}`,
      `Case Reference: ${linkedCase ? `${linkedCase.crNo} (${linkedCase.station})` : 'Unassigned'}`,
      `Incident ID: ${cap.incidentId ?? 'N/A'}`,
      `Officer Ref: ${cap.officerRef}`,
      `Captured UTC: ${formatUtcDisplay(cap.capturedAt)}`,
      `Device Local Time: ${cap.deviceTimeRaw} (${cap.clockFlag})`,
      `Original Path: ${cap.originalPath}`,
      `Original SHA-256: ${cap.originalSha256}`,
      `Stamped Derivative Path: ${cap.stampedDerivativePath ?? 'N/A'}`,
      `Stamped Derivative SHA-256: ${cap.stampedDerivativeSha256 ?? 'N/A'}`,
      `GPS Coordinates: ${cap.lat !== null && cap.lon !== null ? `${cap.lat}, ${cap.lon} (±${cap.accuracyM ?? '?'}m)` : 'UNAVAILABLE'}`,
      `Location Source: ${cap.locationSource}`,
      `Landmark Status: ${cap.landmarkStatus} (Source: ${cap.landmarkSource ?? 'N/A'})`,
      `Manual Landmark Note: ${cap.manualLandmarkNote || 'None'}`,
      `Notes: ${cap.notes || 'None'}`,
      '',
      'NOTICE: Original image remains unwatermarked and immutable. GPS coordinates reflect device accuracy uncertainty.',
    ];
    triggerBrowserDownload(new TextEncoder().encode(lines.join('\n')), `${cap.captureId}_manifest.txt`, 'text/plain');
    postStatus(`Exported ${cap.captureId}_manifest.txt`);
  };

  const exportLocationSchedule = () => {
    if (!canExport) {
      postStatus('Export disabled by RBAC role or department policy.');
      return;
    }
    const header = 'capture_id,case_cr_no,captured_utc,latitude,longitude,accuracy_m,location_source,landmark_status,landmark_note,original_sha256';
    const rows = db.evidenceCaptures.map((c) => {
      const cr = c.caseId ? db.cases.find((k) => k.caseId === c.caseId)?.crNo ?? c.caseId : 'Unassigned';
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
      return [
        esc(c.captureId),
        esc(cr),
        esc(formatUtcDisplay(c.capturedAt)),
        c.lat !== null ? String(c.lat) : '',
        c.lon !== null ? String(c.lon) : '',
        c.accuracyM !== null ? String(Math.round(c.accuracyM)) : '',
        esc(c.locationSource),
        esc(c.landmarkStatus),
        esc(c.manualLandmarkNote || ''),
        esc(c.originalSha256),
      ].join(',');
    });
    const bomCsv = `\uFEFF${[header, ...rows].join('\n')}`;
    triggerBrowserDownload(new TextEncoder().encode(bomCsv), 'evidence_location_schedule.csv', 'text/csv');
    postStatus(`Exported location schedule (${db.evidenceCaptures.length} entries).`);
  };

  const handleConfirmGalleryCopyExport = async (capId: string) => {
    const cap = db.evidenceCaptures.find((c) => c.captureId === capId);
    if (!cap?.stampedDerivativePath) return;
    try {
      const bytes = await readVaultBlobBytes(cap.stampedDerivativePath);
      triggerBrowserDownload(bytes, `${cap.captureId}_gallery_copy.jpg`, 'image/jpeg');
      postStatus(`Exported external gallery copy for ${cap.captureId} (vault original untouched).`);
    } catch {
      postStatus('Unable to read stamped derivative for export.');
    } finally {
      setGalleryExportConfirmId(null);
    }
  };

  const geoCaptures = db.evidenceCaptures.filter((c) => c.lat !== null && c.lon !== null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IosSegmentedControl
          options={[
            { value: 'CAPTURE', label: 'Capture' },
            { value: 'GALLERY', label: `Gallery (${db.evidenceCaptures.length})` },
            { value: 'MAP', label: 'Accuracy Map' },
          ]}
          value={tab}
          onChange={setTab}
          ariaLabel="Evidence Camera sections"
        />
        {db.evidenceCaptures.length > 0 && (
          <button
            type="button"
            disabled={!canExport}
            onClick={exportLocationSchedule}
            className="ios-press inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Location Schedule CSV</span>
          </button>
        )}
      </div>

      {tab === 'CAPTURE' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canCreate}
                onClick={() => (cameraActive ? closeCamera() : void openCamera())}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-on-primary)] disabled:opacity-40"
              >
                <Camera className="h-4 w-4" />
                <span>{cameraActive ? 'Stop Camera' : 'Open Camera'}</span>
              </button>

              <button
                type="button"
                disabled={!canCreate}
                onClick={() => fileInputRef.current?.click()}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
              >
                <ImagePlus className="h-4 w-4 text-[var(--pv-primary)]" />
                <span>Upload Photo</span>
              </button>

              <button
                type="button"
                disabled={busy || !canCreate}
                onClick={() => void commitPhotoDataUrl(createSyntheticSceneDataUrl())}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)] disabled:opacity-40"
              >
                <span>Test Photo</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') void commitPhotoDataUrl(reader.result);
                    };
                    reader.readAsDataURL(file);
                  }
                  e.target.value = '';
                }}
              />
            </div>

            {cameraActive && (
              <div className="space-y-3">
                {cameraError ? (
                  <div className="space-y-2">
                    <DisclaimerBanner
                      tone="warning"
                      text={`${cameraError} You can also use "Upload Photo" or "Test Photo" instead.`}
                    />
                    <button
                      type="button"
                      onClick={() => void openCamera()}
                      className="ios-press min-h-[44px] w-full rounded-[12px] bg-[var(--pv-primary-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-primary)]"
                    >
                      Allow Camera Access / Retry
                    </button>
                  </div>
                ) : (
                  <>
                    <video
                      ref={(el) => {
                        videoRef.current = el;
                        if (el && streamRef.current) el.srcObject = streamRef.current;
                      }}
                      autoPlay
                      playsInline
                      muted
                      className="max-h-72 w-full rounded-[14px] bg-black object-contain"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={snapFromCamera}
                      className="ios-press min-h-[48px] w-full rounded-[12px] bg-[var(--pv-positive-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-positive)]"
                    >
                      {busy ? 'Storing Original & Derivative…' : 'Capture Evidence Frame'}
                    </button>
                  </>
                )}
              </div>
            )}

            <DisclaimerBanner
              text="Original frame is saved untouched in originals/ before generating a stamped visual derivative. Never fabricate coordinates if GPS is denied."
            />
          </div>

          <div className="space-y-3.5 lg:col-span-5">
            <IosGroupedSection header="Location, Case Link & Scene Notes">
              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Link Capture to Case / CR
                </label>
                <select
                  value={selectedCaseId}
                  onChange={(e) => setSelectedCaseId(e.target.value)}
                  className="mt-0.5 min-h-[36px] w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                >
                  <option value="">Unassigned Capture (Gallery Only)</option>
                  {db.cases.map((c) => (
                    <option key={c.caseId} value={c.caseId}>
                      {c.crNo} — {c.station}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                <div className="flex min-w-0 flex-1 items-center gap-2 text-[var(--pv-text-secondary)]">
                  <Compass className="h-4 w-4 shrink-0 text-[var(--pv-primary)]" />
                  <span className="truncate">{gpsStatus}</span>
                </div>
                <button
                  type="button"
                  onClick={checkGps}
                  className="min-h-[36px] rounded-[8px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-semibold whitespace-nowrap text-[var(--pv-primary)]"
                >
                  Check GPS
                </button>
              </div>

              <div className="px-4 py-3">
                <div className="mb-2 text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Location Mode
                </div>
                <IosSegmentedControl
                  options={[
                    { value: 'VERIFIED_25M', label: 'Fix <=25m' },
                    { value: 'CAPTURE_NOW', label: 'Capture Now' },
                    { value: 'NO_LOCATION', label: 'No GPS' },
                  ]}
                  value={locMode}
                  onChange={(v) => setLocMode(v as CaptureLocationMode)}
                  ariaLabel="Capture location mode"
                />
                {locMode === 'VERIFIED_25M' && (
                  <div className="mt-3">
                    <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                      Override Reason (required when GPS accuracy is worse than 25m)
                    </label>
                    <input
                      type="text"
                      value={verifyOverrideReason}
                      onChange={(e) => setVerifyOverrideReason(e.target.value)}
                      placeholder="e.g. Dense urban canyon, no clear sky view at scene"
                      className="mt-0.5 min-h-[34px] w-full rounded-[8px] border border-[var(--pv-border)] bg-[var(--pv-bg)] px-2.5 text-xs text-[var(--pv-text)] outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Manual Confirmed Landmark Note (Kept distinct from GPS)
                </label>
                <input
                  type="text"
                  value={landmarkNote}
                  onChange={(e) => setLandmarkNote(e.target.value)}
                  placeholder="Opposite Gate 2, Main Market Road"
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>

              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Scene / Incident Notes
                </label>
                <textarea
                  rows={3}
                  value={incidentNotes}
                  onChange={(e) => setIncidentNotes(e.target.value)}
                  placeholder="Describe item position or lighting conditions…"
                  className="mt-0.5 w-full bg-transparent text-xs text-[var(--pv-text)] outline-none"
                />
              </div>
            </IosGroupedSection>
          </div>
        </div>
      )}

      {tab === 'GALLERY' && (
        db.evidenceCaptures.length === 0 ? (
          <EmptyVaultState
            icon={<Camera className="h-5 w-5" />}
            title="No field captures yet"
            description="Capture a scene photo or add the test photo to inspect immutable originals and stamped derivatives."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {db.evidenceCaptures.map((cap) => {
              const linkedCase = cap.caseId ? db.cases.find((c) => c.caseId === cap.caseId) : null;
              return (
                <div
                  key={cap.captureId}
                  className="overflow-hidden rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)]"
                >
                  {derivativeUrls[cap.captureId] ? (
                    <img
                      src={derivativeUrls[cap.captureId]}
                      alt={`Stamped derivative ${cap.captureId}`}
                      className="h-52 w-full border-b border-[var(--pv-border)] bg-black object-cover"
                    />
                  ) : (
                    <div className="flex h-52 items-center justify-center border-b border-[var(--pv-border)] bg-[var(--pv-bg)] text-xs text-[var(--pv-text-muted)]">
                      Decrypting stamped derivative…
                    </div>
                  )}

                  <div className="space-y-2.5 p-4 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-semibold text-[var(--pv-text)]">
                        {cap.captureId}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[var(--pv-primary)]">
                        {linkedCase ? linkedCase.crNo : 'Unassigned'}
                      </span>
                    </div>
                    <div className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                      {cap.lat !== null && cap.lon !== null
                        ? `GPS: ${cap.lat.toFixed(5)}, ${cap.lon.toFixed(5)} (±${Math.round(cap.accuracyM ?? 0)}m)`
                        : `GPS: UNAVAILABLE (${cap.locationSource})`}
                      {cap.manualLandmarkNote ? ` · ${cap.manualLandmarkNote} [${cap.landmarkStatus}]` : ''}
                    </div>
                    <div className="font-mono-tabular text-[10px] text-[var(--pv-text-muted)]">
                      {cap.deviceTimeRaw}
                    </div>
                    {cap.notes && <p className="text-[var(--pv-text-secondary)]">{cap.notes}</p>}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <HashChip sha256={cap.originalSha256} label="Orig" length={10} />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void verifyIntegrity(cap.captureId, cap.originalPath, cap.originalSha256).then((r) =>
                              postStatus(r.matches ? `Original ${cap.captureId} verified intact.` : r.message),
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-2.5 py-1 text-xs font-medium text-[var(--pv-emerald)]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Verify</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canExport}
                          onClick={() => exportManifest(cap.captureId)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-2.5 py-1 text-xs font-medium text-[var(--pv-text)] disabled:opacity-40"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Manifest</span>
                        </button>
                        <button
                          type="button"
                          disabled={!canExport}
                          onClick={() => setGalleryExportConfirmId(cap.captureId)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-2.5 py-1 text-xs font-medium text-[var(--pv-amber)] disabled:opacity-40"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Gallery Copy</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === 'MAP' && (
        <div className="space-y-4">
          <DisclaimerBanner
            tone="warning"
            title="GPS Uncertainty Plot Only"
            text="Circles show approximate device GPS accuracy radius (±accuracyM), never exact building attribution."
          />

          {geoCaptures.length === 0 ? (
            <EmptyVaultState
              icon={<MapPin className="h-5 w-5" />}
              title="No geolocated captures recorded"
              description="Run Check GPS before capturing an evidence photo to plot its uncertainty radius."
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 lg:col-span-7">
                <svg viewBox="0 0 500 320" className="w-full rounded-[12px] bg-[var(--pv-bg)]">
                  {geoCaptures.map((cap, i) => {
                    const lats = geoCaptures.map((c) => c.lat!);
                    const lons = geoCaptures.map((c) => c.lon!);
                    const minLat = Math.min(...lats);
                    const maxLat = Math.max(...lats);
                    const minLon = Math.min(...lons);
                    const maxLon = Math.max(...lons);
                    const x =
                      maxLon === minLon
                        ? 250
                        : 60 + (((cap.lon! - minLon) / (maxLon - minLon)) * 380);
                    const y =
                      maxLat === minLat
                        ? 160
                        : 260 - (((cap.lat! - minLat) / (maxLat - minLat)) * 200);
                    const r = Math.min(70, Math.max(14, (cap.accuracyM ?? 20) * 0.45));
                    return (
                      <g key={cap.captureId}>
                        <circle cx={x} cy={y} r={r} fill="rgba(212,175,99,0.16)" stroke="#D4AF63" strokeWidth="1.5" strokeDasharray="4 3" />
                        <circle cx={x} cy={y} r={4} fill="#30D158" />
                        <text x={x + 8} y={y - 6} fill="#F5F5F7" fontSize="10" fontFamily="JetBrains Mono, monospace">
                          #{i + 1} (±{Math.round(cap.accuracyM ?? 0)}m)
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="lg:col-span-5">
                <IosGroupedSection header="Chronological Fixes">
                  {geoCaptures.map((cap, i) => (
                    <div key={cap.captureId} className="flex items-start gap-2.5 px-4 py-3 text-xs">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pv-emerald)]" />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono-tabular font-semibold text-[var(--pv-text)]">
                          Fix #{i + 1} · {cap.lat!.toFixed(5)}, {cap.lon!.toFixed(5)}
                        </div>
                        <div className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                          ±{Math.round(cap.accuracyM ?? 0)}m · {formatUtcDisplay(cap.capturedAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </IosGroupedSection>
              </div>
            </div>
          )}
        </div>
      )}

      <ModalDialog
        open={Boolean(galleryExportConfirmId)}
        onClose={() => setGalleryExportConfirmId(null)}
        title="External Gallery Export Warning"
        subtitle="Blueprint §39.3 Safeguard"
      >
        <div className="space-y-4">
          <DisclaimerBanner
            tone="warning"
            text="Exporting a stamped copy outside Police Vault removes app-level AES-GCM encryption and may be synced or backed up by your device gallery. The encrypted original inside the vault remains untouched."
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setGalleryExportConfirmId(null)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-text)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => galleryExportConfirmId && void handleConfirmGalleryCopyExport(galleryExportConfirmId)}
              className="min-h-[44px] rounded-[12px] bg-[var(--pv-warning-fill)] px-4 py-2 text-xs font-semibold text-[var(--pv-on-warning)]"
            >
              Export Unencrypted Derivative Copy
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
