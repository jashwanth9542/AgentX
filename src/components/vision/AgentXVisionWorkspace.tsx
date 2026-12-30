import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Check,
  Copy,
  Crop,
  Eraser,
  Eye,
  FileSearch,
  Maximize2,
  Minimize2,
  MonitorUp,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { analyzeScamMessage, type ScamAnalysisResult } from '../../services/scamDetectionService';
import { SCAM_GUARD_COPY } from '../../services/scamGuardTranslations';
import { companionAssist } from '../../services/supabaseBackendService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import {
  extractTextFromImage,
  maskSensitiveTokens,
} from '../../services/visionOcrService';
import { useAgentX } from '../../state/AgentXContext';
import type { PreferredLanguage } from '../../types/agentx';
import { LANGUAGE_TO_LOCALE } from '../../types/commands';

interface CropRect {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

const TONE_COLORS = ['#c0adff', '#9fd7ff', '#ffcf7b', '#ff9999'] as const;

export const AgentXVisionWorkspace: React.FC = () => {
  const {
    authSession,
    media,
    studentProfile,
    setVisionOpen,
    visionHintAction,
    setCompanionMood,
    voice,
    theme,
  } = useAgentX();

  const [assistLoading, setAssistLoading] = useState(false);
  const [assistOutput, setAssistOutput] = useState<string | null>(null);

  const [ocrLang, setOcrLang] = useState<PreferredLanguage>(
    studentProfile.preferredLanguage || 'en'
  );
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [scamResult, setScamResult] = useState<ScamAnalysisResult | null>(null);
  const [copied, setCopied] = useState(false);

  // Crop selection state
  const [cropMode, setCropMode] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const cropStartRef = useRef<{ x: number; y: number } | null>(null);
  const previewImgRef = useRef<HTMLImageElement | null>(null);

  // Read Aloud controls
  const [readSpeed, setReadSpeed] = useState(0.96);
  const [maskSensitive, setMaskSensitive] = useState(true);
  const [isReadingState, setIsReading] = useState(false);
  const [isReadPaused, setIsReadPaused] = useState(false);
  const isReading = isReadingState && (voice.isSpeaking || isReadPaused);
  const [lastReadText, setLastReadText] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);

  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = media.screenStream;
    }
  }, [media.screenStream]);

  useEffect(() => {
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = media.cameraStream;
    }
  }, [media.cameraStream]);

  // Clear temporary screenshots, extracted text, and streams on unmount
  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
      setCapturedDataUrl(null);
      setExtractedText('');
      setScamResult(null);
      media.stopAllStreams();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const captureFromVideo = (
    videoEl: HTMLVideoElement | null,
    stopAfter: 'screen' | 'camera' | null
  ) => {
    if (!videoEl || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) {
      setOcrError('Video preview is not ready yet.');
      return;
    }
    setCompanionMood('focused');
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    setCapturedDataUrl(canvas.toDataURL('image/png'));
    setCropRect(null);
    setCropMode(false);
    setOcrError(null);
    setScamResult(null);
    if (stopAfter === 'camera') {
      media.stopCamera();
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedDataUrl(reader.result);
        setCropRect(null);
        setCropMode(false);
        setOcrError(null);
        setScamResult(null);
        setCompanionMood('focused');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const buildCroppedCanvasIfSelected = async (
    dataUrl: string
  ): Promise<string | HTMLCanvasElement> => {
    if (
      !cropRect ||
      cropRect.wPct < 0.04 ||
      cropRect.hPct < 0.04
    ) {
      return dataUrl;
    }

    const img = new Image();
    img.src = dataUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to load image for crop'));
    });

    const sx = Math.round(cropRect.xPct * img.naturalWidth);
    const sy = Math.round(cropRect.yPct * img.naturalHeight);
    const sw = Math.max(10, Math.round(cropRect.wPct * img.naturalWidth));
    const sh = Math.max(10, Math.round(cropRect.hPct * img.naturalHeight));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    return canvas;
  };

  const handleExtractText = async () => {
    if (!capturedDataUrl) {
      setOcrError('Capture a screen, take a photo, or upload a screenshot first.');
      return;
    }

    setExtracting(true);
    setOcrError(null);
    setOcrProgress(0);
    setOcrStatus('Preparing local OCR...');
    setCompanionMood('thinking');

    try {
      const source = await buildCroppedCanvasIfSelected(capturedDataUrl);
      const res = await extractTextFromImage(source, ocrLang, (pct, st) => {
        setOcrProgress(pct);
        setOcrStatus(st);
      });

      setConfidence(res.confidence);
      if (!res.text) {
        setExtractedText('');
        setOcrError(
          'No readable text detected. Try a clearer image or crop a smaller region.'
        );
        setCompanionMood('confused');
      } else {
        setExtractedText(res.text);
        setCompanionMood('happy');
      }
    } catch {
      setOcrError(
        'Local OCR failed on this image. Check network for initial language download or try a clearer image.'
      );
      setCompanionMood('confused');
    } finally {
      setExtracting(false);
    }
  };

  const handleAnalyzeForScams = () => {
    if (!extractedText.trim()) {
      setOcrError('Extract or enter text first to check for scams.');
      return;
    }
    const res = analyzeScamMessage(extractedText, ocrLang);
    setScamResult(res);
    if (res.level === 2) {
      setCompanionMood('error');
    } else if (res.level === 1) {
      setCompanionMood('confused');
    } else {
      setCompanionMood('idle');
    }
  };

  const stopReadAloud = () => {
    voice.stopSpeaking();
    setIsReading(false);
    setIsReadPaused(false);
    setCompanionMood('idle');
  };

  const startReadAloud = (textOverride?: string) => {
    const raw = (textOverride ?? extractedText).trim();
    if (!raw || !('speechSynthesis' in window)) return;

    const toSpeak = maskSensitive ? maskSensitiveTokens(raw) : raw;
    setLastReadText(toSpeak);
    setIsReading(true);
    setIsReadPaused(false);

    const locale = LANGUAGE_TO_LOCALE[ocrLang];
    voice.speak(toSpeak, undefined, undefined, {
      allowRemote: false,
      localeOverride: locale,
    });
  };

  const handlePauseResumeRead = () => {
    if (!('speechSynthesis' in window)) return;
    if (isReadPaused) {
      window.speechSynthesis.resume();
      setIsReadPaused(false);
      setCompanionMood('speaking');
    } else {
      window.speechSynthesis.pause();
      setIsReadPaused(true);
      setCompanionMood('idle');
    }
  };

  const handleCopyText = async () => {
    if (!extractedText.trim()) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setOcrError('Clipboard copy failed.');
    }
  };

  const handleClear = () => {
    stopReadAloud();
    setCapturedDataUrl(null);
    setCropRect(null);
    setCropMode(false);
    setExtractedText('');
    setConfidence(null);
    setOcrError(null);
    setScamResult(null);
    setAssistOutput(null);
    setCompanionMood('idle');
  };

  const runContextAssist = async (
    requestedAction: 'explain' | 'summarize' | 'translate' | 'explain_error' | 'revision_notes',
    contextType: 'study' | 'coding' | 'document' = 'document'
  ) => {
    if (!extractedText.trim()) return;
    if (authSession?.mode !== 'authenticated' || !isSupabaseConfigured()) {
      setAssistOutput('Sign in to use live cloud Context Assistance (Explain, Summarize, Translate).');
      return;
    }
    setAssistLoading(true);
    setCompanionMood('thinking');
    const res = await companionAssist({
      consent: true,
      contextType,
      requestedAction,
      selectedText: extractedText.slice(0, 12000),
      preferredLanguage: ocrLang,
    });
    setAssistLoading(false);
    if (!res.ok) {
      setCompanionMood('error');
      setAssistOutput(res.error);
      return;
    }
    const text = res.data.answer || res.data.summary || 'Analysis completed.';
    setAssistOutput(text);
    setCompanionMood('success');
  };

  const handleClose = () => {
    handleClear();
    media.stopAllStreams();
    setVisionOpen(false);
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !previewImgRef.current) return;
    const rect = previewImgRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    cropStartRef.current = { x, y };
    setCropRect({ xPct: x, yPct: y, wPct: 0, hPct: 0 });
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !cropStartRef.current || !previewImgRef.current) return;
    const rect = previewImgRef.current.getBoundingClientRect();
    const curX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const curY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const sx = cropStartRef.current.x;
    const sy = cropStartRef.current.y;
    setCropRect({
      xPct: Math.min(sx, curX),
      yPct: Math.min(sy, curY),
      wPct: Math.abs(curX - sx),
      hPct: Math.abs(curY - sy),
    });
  };

  const handleCropPointerUp = () => {
    cropStartRef.current = null;
  };

  const copy = SCAM_GUARD_COPY[ocrLang];
  const scamIdx = scamResult ? scamResult.level + 1 : 0;

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.24 }}
      className={`pointer-events-auto flex w-full flex-col gap-3 overflow-y-auto rounded-2xl border border-white/15 bg-[#0b1020]/92 p-4 text-left text-sm text-slate-100 shadow-2xl backdrop-blur-xl transition-all ${
        isExpanded ? 'max-h-[82vh] max-w-4xl' : 'max-h-[66vh] max-w-2xl'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4 text-cyan-300" />
          <h2 className="font-display text-sm font-semibold text-white">
            AgentX Vision
          </h2>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
            Local OCR &amp; Safety
          </span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={ocrLang}
            onChange={(e) => setOcrLang(e.target.value as PreferredLanguage)}
            aria-label="Vision OCR Language"
            className="rounded-xl border border-white/15 bg-[#1a2038] px-2.5 py-1 text-xs text-white focus:outline-none"
          >
            <option value="en">English</option>
            <option value="te">తెలుగు (Telugu)</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={isExpanded ? 'Compact view' : 'Expand view'}
            title={isExpanded ? 'Compact view' : 'Expand view'}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close AgentX Vision"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Prominent Permission Prompt if opened via voice for Screen/Camera */}
      {visionHintAction && !media.isScreenSharing && !media.isCameraOn && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2">
          <span className="text-xs text-cyan-100">
            Browser permission requires a click to start{' '}
            {visionHintAction === 'camera' ? 'Camera' : 'Screen Sharing'}.
          </span>
          <button
            type="button"
            onClick={() =>
              void (visionHintAction === 'camera'
                ? media.toggleCamera()
                : media.toggleScreenShare())
            }
            className="rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
          >
            {visionHintAction === 'camera' ? 'Allow Camera' : 'Allow Screen Share'}
          </button>
        </div>
      )}

      {/* Source Action Toolbar */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => void media.toggleScreenShare()}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
            media.isScreenSharing
              ? 'border-violet-400/50 bg-violet-500/25 text-violet-100'
              : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/12'
          }`}
        >
          <MonitorUp className="h-3.5 w-3.5 text-violet-300" />
          <span>{media.isScreenSharing ? 'Sharing Screen' : 'Share Screen'}</span>
        </button>

        <button
          type="button"
          onClick={() => void media.toggleCamera()}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
            media.isCameraOn
              ? 'border-cyan-400/50 bg-cyan-500/25 text-cyan-100'
              : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/12'
          }`}
        >
          <Camera className="h-3.5 w-3.5 text-cyan-300" />
          <span>{media.isCameraOn ? 'Close Camera' : 'Open Camera'}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleUploadFile}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/12"
        >
          <Upload className="h-3.5 w-3.5 text-emerald-300" />
          <span>Upload Screenshot</span>
        </button>

        {(media.isScreenSharing || media.isCameraOn) && (
          <button
            type="button"
            onClick={media.stopAllStreams}
            className="inline-flex items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/30"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop Sharing</span>
          </button>
        )}
      </div>

      {media.mediaError && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
          {media.mediaError}
        </p>
      )}

      {/* Two-Column Preview + Extracted Text */}
      <div className="grid gap-3 md:grid-cols-2">
        {/* Left: Live Stream or Captured Screenshot + Crop */}
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/40 p-2.5">
          {media.isScreenSharing && (
            <div className="space-y-1.5">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="aspect-video w-full rounded-lg bg-black object-contain"
              />
              <button
                type="button"
                onClick={() => captureFromVideo(screenVideoRef.current, null)}
                className="w-full rounded-lg bg-violet-500/30 py-1.5 text-xs font-semibold text-violet-100 hover:bg-violet-500/40"
              >
                Capture Screen Frame
              </button>
            </div>
          )}

          {media.isCameraOn && (
            <div className="space-y-1.5">
              <video
                ref={cameraVideoRef}
                autoPlay
                playsInline
                muted
                className="aspect-video w-full rounded-lg bg-black object-cover"
              />
              <button
                type="button"
                onClick={() => captureFromVideo(cameraVideoRef.current, 'camera')}
                className="w-full rounded-lg bg-cyan-500/30 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/40"
              >
                Capture Photo
              </button>
            </div>
          )}

          {capturedDataUrl ? (
            <div className="space-y-1.5">
              <div
                onPointerDown={handleCropPointerDown}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                className={`relative overflow-hidden rounded-lg border border-white/15 bg-black ${
                  cropMode ? 'cursor-crosshair select-none' : ''
                }`}
              >
                <img
                  ref={previewImgRef}
                  src={capturedDataUrl}
                  alt="Captured preview"
                  draggable={false}
                  className="max-h-48 w-full object-contain"
                />
                {cropRect && cropRect.wPct > 0.01 && (
                  <div
                    className="pointer-events-none absolute border-2 border-cyan-300 bg-cyan-400/15"
                    style={{
                      left: `${cropRect.xPct * 100}%`,
                      top: `${cropRect.yPct * 100}%`,
                      width: `${cropRect.wPct * 100}%`,
                      height: `${cropRect.hPct * 100}%`,
                    }}
                  />
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCropMode((p) => !p);
                    if (cropMode) setCropRect(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] ${
                    cropMode
                      ? 'border-cyan-400/60 bg-cyan-500/25 text-cyan-100'
                      : 'border-white/15 bg-white/[0.06] text-slate-200'
                  }`}
                >
                  <Crop className="h-3 w-3" />
                  <span>{cropMode ? 'Cancel Crop' : 'Crop Area'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCapturedDataUrl(null);
                    setCropRect(null);
                    void media.toggleCamera();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/12"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retake</span>
                </button>

                <button
                  type="button"
                  disabled={extracting}
                  onClick={() => void handleExtractText()}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold text-slate-950 disabled:opacity-50"
                  style={{
                    background: 'linear-gradient(135deg, #90eee1, #67e8f9)',
                  }}
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  <span>{extracting ? `Extracting ${ocrProgress}%` : 'Extract Text'}</span>
                </button>
              </div>
            </div>
          ) : (
            !media.isScreenSharing &&
            !media.isCameraOn && (
              <div className="flex min-h-[140px] flex-col items-center justify-center gap-1.5 p-4 text-center text-slate-400">
                <Eye className="h-6 w-6 text-slate-500" />
                <span>Share your screen, open camera, or upload a screenshot.</span>
              </div>
            )
          )}

          {extracting && (
            <div className="space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-cyan-400 transition-all"
                  style={{ width: `${ocrProgress}%` }}
                />
              </div>
              <p className="text-[10px] text-slate-400">{ocrStatus}</p>
            </div>
          )}
        </div>

        {/* Right: Editable Extracted Text + Read Aloud + Scam Check */}
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/40 p-2.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-white">Extracted Text</span>
            {confidence !== null && (
              <span className="text-[10px] text-cyan-300">
                Confidence: {confidence}%
              </span>
            )}
          </div>

          <textarea
            rows={5}
            value={extractedText}
            onChange={(e) => setExtractedText(e.target.value)}
            dir="auto"
            spellCheck={false}
            placeholder="Extracted text appears here for review or editing..."
            className="w-full resize-y rounded-xl border border-white/15 bg-[#0c1021] p-2.5 text-xs text-white placeholder-slate-400 focus:border-cyan-400/60 focus:outline-none"
          />

          {ocrError && (
            <p className="text-[11px] text-amber-200">{ocrError}</p>
          )}

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={() => startReadAloud()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1.5 text-[11px] text-white hover:bg-white/15 disabled:opacity-40"
            >
              <Volume2 className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
              <span>Read Aloud</span>
            </button>

            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={handleAnalyzeForScams}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-40"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Analyze for Scams</span>
            </button>

            <button
              type="button"
              disabled={!extractedText.trim()}
              onClick={() => void handleCopyText()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/15 disabled:opacity-40"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy Text'}</span>
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/15"
            >
              <Eraser className="h-3 w-3" />
              <span>Clear</span>
            </button>
          </div>

          {/* Read Aloud Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-[10px]">
            <div className="flex items-center gap-1">
              {isReading && (
                <button
                  type="button"
                  onClick={handlePauseResumeRead}
                  className="rounded bg-white/10 px-2 py-0.5 text-white hover:bg-white/20"
                >
                  {isReadPaused ? (
                    <span className="inline-flex items-center gap-1">
                      <Play className="h-2.5 w-2.5" /> Resume
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Pause className="h-2.5 w-2.5" /> Pause
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={stopReadAloud}
                className="rounded bg-white/10 px-2 py-0.5 text-slate-200 hover:bg-white/20"
              >
                Stop
              </button>
              <button
                type="button"
                disabled={!lastReadText}
                onClick={() => startReadAloud(lastReadText)}
                className="rounded bg-white/10 px-2 py-0.5 text-slate-200 hover:bg-white/20 disabled:opacity-40"
              >
                Repeat
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1 text-slate-300">
                <input
                  type="checkbox"
                  checked={maskSensitive}
                  onChange={(e) => setMaskSensitive(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Mask codes</span>
              </label>
              <input
                type="range"
                min={0.7}
                max={1.3}
                step={0.05}
                value={readSpeed}
                onChange={(e) => setReadSpeed(Number(e.target.value))}
                aria-label="Reading speed"
                className="w-14 accent-cyan-400"
              />
              <span>{readSpeed.toFixed(2)}x</span>
            </div>
          </div>

          {extractedText.trim() && (
            <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="text-slate-400">Context Assist (with your consent):</span>
                <button
                  type="button"
                  disabled={assistLoading}
                  onClick={() => void runContextAssist('explain', 'study')}
                  className="rounded bg-cyan-500/20 px-2 py-0.5 text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
                >
                  Explain
                </button>
                <button
                  type="button"
                  disabled={assistLoading}
                  onClick={() => void runContextAssist('summarize', 'document')}
                  className="rounded bg-cyan-500/20 px-2 py-0.5 text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
                >
                  Summarize
                </button>
                <button
                  type="button"
                  disabled={assistLoading}
                  onClick={() => void runContextAssist('translate', 'document')}
                  className="rounded bg-cyan-500/20 px-2 py-0.5 text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
                >
                  Translate
                </button>
                <button
                  type="button"
                  disabled={assistLoading}
                  onClick={() => void runContextAssist('explain_error', 'coding')}
                  className="rounded bg-violet-500/20 px-2 py-0.5 text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
                >
                  Explain Error
                </button>
                <button
                  type="button"
                  disabled={assistLoading}
                  onClick={() => void runContextAssist('revision_notes', 'study')}
                  className="rounded bg-violet-500/20 px-2 py-0.5 text-violet-100 hover:bg-violet-500/30 disabled:opacity-50"
                >
                  Revision Notes
                </button>
              </div>
              {assistOutput && (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-cyan-400/25 bg-black/40 p-2 text-[11px] whitespace-pre-wrap text-slate-200">
                  {assistOutput}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Scam Guard Result Section */}
      {scamResult && (
        <div
          className="rounded-xl border border-white/12 bg-[#151b30]/90 p-3 space-y-1.5"
          style={{ borderTop: `3px solid ${TONE_COLORS[scamIdx]}` }}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold" style={{ color: TONE_COLORS[scamIdx] }}>
              {copy.badges[scamIdx]}
            </span>
            <span className="text-[10px] text-slate-400">
              {copy.headings[scamIdx]}
            </span>
          </div>
          {scamResult.reasons.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-slate-200">
              {scamResult.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          <p className="text-slate-300">{copy.nextSteps[scamIdx]}</p>
        </div>
      )}

      <p className="text-[10px] text-slate-400">
        Screenshots and extracted text stay in temporary memory only, are never uploaded, and are cleared when AgentX Vision closes.
      </p>
    </motion.div>
  );
};
