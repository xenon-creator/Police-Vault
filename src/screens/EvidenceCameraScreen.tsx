import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  Download,
  ImagePlus,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { formatUtcDisplay } from '../core/timeAndId';
import { readVaultBlobBytes, triggerBrowserDownload } from '../core/storage/vaultFileStore';
import { bytesToDataUrl, createSyntheticSceneDataUrl } from '../engines/ocrAndSpeechEngine';
import {
  DisclaimerBanner,
  EmptyVaultState,
  HashChip,
  IosGroupedSection,
  IosSegmentedControl,
} from '../components/VaultUi';

type CaptureLocationMode = 'VERIFIED_25M' | 'CAPTURE_NOW' | 'NO_LOCATION';

export const EvidenceCameraScreen: React.FC = () => {
  const { db, captureEvidence, verifyIntegrity, postStatus } = useVault();

  const [tab, setTab] = useState<'CAPTURE' | 'GALLERY' | 'MAP'>('CAPTURE');
  const [locMode, setLocMode] = useState<CaptureLocationMode>('CAPTURE_NOW');
  const [gpsFix, setGpsFix] = useState<{ lat: number; lon: number; accuracyM: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('GPS idle — tap Check GPS or capture directly.');
  const [landmarkNote, setLandmarkNote] = useState('');
  const [incidentNotes, setIncidentNotes] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [derivativeUrls, setDerivativeUrls] = useState<Record<string, string>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!cameraActive) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      return;
    }
    let mounted = true;
    setCameraError(null);
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Browser camera stream unavailable.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch (err) {
        setCameraError(err instanceof Error ? err.message : 'Camera permission unavailable.');
      }
    })();
    return () => {
      mounted = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [cameraActive]);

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
        setGpsStatus(`GPS unavailable: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const commitPhotoDataUrl = async (dataUrl: string) => {
    if (locMode === 'VERIFIED_25M' && (!gpsFix || gpsFix.accuracyM > 25)) {
      postStatus('Verified Fix (<=25m) requires an active GPS fix <= 25m, or switch mode.');
      return;
    }
    setBusy(true);
    try {
      const useLoc = locMode !== 'NO_LOCATION' && gpsFix !== null;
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
        notes: incidentNotes,
      });
      setIncidentNotes('');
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
    const cap = db.evidenceCaptures.find((c) => c.captureId === capId);
    if (!cap) return;
    const lines = [
      'POLICE VAULT — EVIDENCE CAPTURE MANIFEST',
      `Capture ID: ${cap.captureId}`,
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
      `Manual Landmark Note: ${cap.manualLandmarkNote || 'None'}`,
      `Notes: ${cap.notes || 'None'}`,
      '',
      'NOTICE: Original image remains unwatermarked and immutable. GPS coordinates reflect device accuracy uncertainty.',
    ];
    triggerBrowserDownload(new TextEncoder().encode(lines.join('\n')), `${cap.captureId}_manifest.txt`, 'text/plain');
    postStatus(`Exported ${cap.captureId}_manifest.txt`);
  };

  const geoCaptures = db.evidenceCaptures.filter((c) => c.lat !== null && c.lon !== null);

  return (
    <div className="space-y-4">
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

      {tab === 'CAPTURE' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-[18px] border border-[var(--pv-border)]/70 bg-[var(--pv-surface)] p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCameraActive((a) => !a)}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-primary)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#090B0F]"
              >
                <Camera className="h-4 w-4" />
                <span>{cameraActive ? 'Stop Camera' : 'Open Camera'}</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
              >
                <ImagePlus className="h-4 w-4 text-[var(--pv-primary)]" />
                <span>Upload Photo</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void commitPhotoDataUrl(createSyntheticSceneDataUrl())}
                className="ios-press inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] bg-[var(--pv-fill)] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--pv-text)]"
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
                  <DisclaimerBanner
                    tone="warning"
                    text={`${cameraError} Use "Upload Photo" or "Test Photo" instead.`}
                  />
                ) : (
                  <>
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="max-h-72 w-full rounded-[14px] bg-black object-contain"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={snapFromCamera}
                      className="ios-press min-h-[48px] w-full rounded-[12px] bg-[var(--pv-emerald)] px-4 py-2 text-xs font-semibold text-[#090B0F]"
                    >
                      {busy ? 'Storing Original & Derivative…' : 'Capture Evidence Frame'}
                    </button>
                  </>
                )}
              </div>
            )}

            <DisclaimerBanner
              text="Original frame is saved untouched in originals/ before generating a stamped visual derivative."
            />
          </div>

          <div className="space-y-3.5 lg:col-span-5">
            <IosGroupedSection header="Location & Scene Notes">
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
              </div>

              <div className="px-4 py-2.5">
                <label className="block text-[11px] font-medium text-[var(--pv-text-muted)]">
                  Manual Landmark Note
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
            {db.evidenceCaptures.map((cap) => (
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
                    <span className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                      {cap.deviceTimeRaw}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-[11px] text-[var(--pv-text-muted)]">
                    {cap.lat !== null && cap.lon !== null
                      ? `GPS: ${cap.lat.toFixed(5)}, ${cap.lon.toFixed(5)} (±${Math.round(cap.accuracyM ?? 0)}m)`
                      : `GPS: UNAVAILABLE (${cap.locationSource})`}
                    {cap.manualLandmarkNote ? ` · ${cap.manualLandmarkNote}` : ''}
                  </div>
                  {cap.notes && <p className="text-[var(--pv-text-secondary)]">{cap.notes}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <HashChip sha256={cap.originalSha256} label="Orig" length={10} />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void verifyIntegrity(cap.captureId, cap.originalPath, cap.originalSha256).then((r) =>
                            postStatus(r.matches ? `Original ${cap.captureId} verified intact.` : r.message),
                          )
                        }
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-medium text-[var(--pv-emerald)]"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Verify</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportManifest(cap.captureId)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-[10px] bg-[var(--pv-fill)] px-3 py-1 text-xs font-medium text-[var(--pv-text)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Manifest</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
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
    </div>
  );
};
