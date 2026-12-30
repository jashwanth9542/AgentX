import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BellPlus,
  Camera,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crop,
  Eraser,
  ExternalLink,
  FileSearch,
  GitCompare,
  HelpCircle,
  MapPin,
  Maximize2,
  Minimize2,
  Pill,
  RotateCcw,
  RotateCw,
  ScanLine,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildMedicineSearchQuery,
  buildNearbyPharmaciesMapsUrl,
  checkDuplicateActiveIngredients,
  EMPTY_MEDICINE_LABEL,
  evaluateExpiryDate,
  getLocalizedSummary,
  isLikelyUnclearOcr,
  lookupMedicineInfo,
  MEDILENS_DISCLAIMER,
  MEDILENS_UNABLE_TO_VERIFY,
  ONLINE_PHARMACY_PROVIDERS,
  parseMedicineLabelText,
  PHARMACIST_QUESTIONS,
  sanitizeMedicineSpeechText,
} from '../../services/mediLensService';
import { getLocalDateString } from '../../services/planningService';
import { extractTextFromImage } from '../../services/visionOcrService';
import { useAgentX } from '../../state/AgentXContext';
import type { PreferredLanguage } from '../../types/agentx';
import { LANGUAGE_TO_LOCALE } from '../../types/commands';
import type {
  DuplicateCheckResult,
  ExpiryCheckResult,
  MedicineInfoRecord,
  MedicineLabelFields,
} from '../../types/mediLens';

export const MediLensWorkspace: React.FC = () => {
  const {
    media,
    studentProfile,
    easyModeSettings,
    updateEasyModeSettings,
    setMediLensOpen,
    mediLensHintAction,
    setCompanionMood,
    addStudyTask,
    voice,
  } = useAgentX();

  const [lang, setLang] = useState<PreferredLanguage>(
    studentProfile.preferredLanguage || 'en'
  );
  const [isExpanded, setIsExpanded] = useState(false);
  const [easyView, setEasyView] = useState(easyModeSettings.enabled);
  const [oneStepMode, setOneStepMode] = useState(false);
  const [guidedStep, setGuidedStep] = useState<1 | 2 | 3>(1);

  // Image & OCR state (strictly temporary, never persisted)
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [unclearNotice, setUnclearNotice] = useState<string | null>(null);

  // Editable extracted label fields + explicit user confirmation gate
  const [fields, setFields] = useState<MedicineLabelFields>(EMPTY_MEDICINE_LABEL);
  const [confirmed, setConfirmed] = useState(false);
  const [allowExternalLookup, setAllowExternalLookup] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [infoRecord, setInfoRecord] = useState<MedicineInfoRecord | null>(null);
  const [lookupAttempted, setLookupAttempted] = useState(false);

  // Expiry state
  const [expiryResult, setExpiryResult] = useState<ExpiryCheckResult | null>(null);

  // Duplicate active ingredient comparator
  const [showCompare, setShowCompare] = useState(false);
  const [compareOtherLabel, setCompareOtherLabel] = useState('');
  const [duplicateResult, setDuplicateResult] =
    useState<DuplicateCheckResult | null>(null);

  // Prescription reminder form (manual timing only, confirmation required)
  const [showReminderForm, setShowReminderForm] = useState(false);
  const [remMedName, setRemMedName] = useState('');
  const [remTime, setRemTime] = useState('08:00');
  const [remStartDate, setRemStartDate] = useState(() => getLocalDateString());
  const [remEndDate, setRemEndDate] = useState(() => getLocalDateString());
  const [remRecurring, setRemRecurring] = useState<'none' | 'daily'>('daily');
  const [remConfirmChecked, setRemConfirmChecked] = useState(false);
  const [remSavedNotice, setRemSavedNotice] = useState<string | null>(null);
  const [remRemainingQty, setRemRemainingQty] = useState('');
  const [remRefillDate, setRemRefillDate] = useState(() => getLocalDateString());

  // Nearby Pharmacies & Online Availability (MediLens Pro)
  const [showNearby, setShowNearby] = useState(false);
  const [cityOrPin, setCityOrPin] = useState('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [showOnline, setShowOnline] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<
    '1mg' | 'apollo' | 'pharmeasy' | 'netmeds' | 'amazon'
  >('1mg');
  const [onlineConfirmChecked, setOnlineConfirmChecked] = useState(false);
  const [proActionNotice, setProActionNotice] = useState<string | null>(null);

  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setEasyView(easyModeSettings.enabled);
  }, [easyModeSettings.enabled]);

  useEffect(() => {
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = media.cameraStream;
    }
  }, [media.cameraStream]);

  useEffect(() => {
    if (mediLensHintAction === 'reminder') {
      setShowReminderForm(true);
    } else if (mediLensHintAction === 'scan') {
      setGuidedStep(1);
    } else if (mediLensHintAction === 'expiry') {
      setGuidedStep(2);
    }
  }, [mediLensHintAction]);

  const handleRotateImage90 = () => {
    if (!capturedDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      setCapturedDataUrl(canvas.toDataURL('image/png'));
    };
    img.src = capturedDataUrl;
  };

  const handleCenterCropImage = () => {
    if (!capturedDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const cropW = Math.round(img.width * 0.78);
      const cropH = Math.round(img.height * 0.78);
      const sx = Math.round((img.width - cropW) / 2);
      const sy = Math.round((img.height - cropH) / 2);
      const canvas = document.createElement('canvas');
      canvas.width = cropW;
      canvas.height = cropH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, cropW, cropH);
      setCapturedDataUrl(canvas.toDataURL('image/png'));
    };
    img.src = capturedDataUrl;
  };

  const handleRequestLocation = () => {
    setLocationNotice(null);
    if (!navigator.geolocation) {
      setLocationNotice('Geolocation is unavailable. Enter your city or PIN code manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocationNotice('Location ready. Open Google Maps below to view nearby pharmacies.');
      },
      () => {
        setLocationNotice('Location permission denied. Enter your city or PIN code manually.');
      },
      { timeout: 8000 }
    );
  };

  const handleCopyMedicineName = async () => {
    const query = buildMedicineSearchQuery(fields);
    if (!query) return;
    try {
      await navigator.clipboard.writeText(query);
      setProActionNotice(`Copied "${query}" to clipboard.`);
    } catch {
      setProActionNotice('Copy failed — please copy the medicine name manually.');
    }
  };

  const handleShareWithFamily = async () => {
    const name = infoRecord?.medicineName || fields.brandName || fields.genericName;
    if (!name) return;
    const summary = [
      `AgentX MediLens Reference: ${name}`,
      fields.strength ? `Strength: ${fields.strength}` : '',
      expiryResult ? `Expiry check: ${expiryResult.headline}` : '',
      infoRecord ? `Uses: ${infoRecord.commonUses.join(' ')}` : '',
      `Note: ${MEDILENS_DISCLAIMER}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: `Medicine Info: ${name}`, text: summary });
        setProActionNotice('Shared confirmed medicine summary.');
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(summary);
      setProActionNotice('Copied confirmed medicine summary so you can paste it to a family member.');
    } catch {
      setProActionNotice('Unable to share automatically.');
    }
  };

  // Cleanup temporary media/data on unmount
  useEffect(() => {
    return () => {
      setCapturedDataUrl(null);
      setExtractedText('');
    };
  }, []);

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedDataUrl(reader.result);
        setUnclearNotice(null);
        setConfirmed(false);
        setInfoRecord(null);
        setLookupAttempted(false);
        setCompanionMood('focused');
        setGuidedStep(2);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCaptureCamera = () => {
    const video = cameraVideoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCapturedDataUrl(canvas.toDataURL('image/png'));
    media.stopCamera();
    setUnclearNotice(null);
    setConfirmed(false);
    setInfoRecord(null);
    setLookupAttempted(false);
    setCompanionMood('focused');
    setGuidedStep(2);
  };

  const handleExtractText = async () => {
    if (!capturedDataUrl) return;
    setExtracting(true);
    setOcrProgress(0);
    setOcrStatus('Starting OCR...');
    setUnclearNotice(null);
    setCompanionMood('thinking');

    try {
      const res = await extractTextFromImage(capturedDataUrl, lang, (pct, status) => {
        setOcrProgress(pct);
        setOcrStatus(status);
      });
      setExtractedText(res.text);
      setOcrConfidence(res.confidence);

      if (isLikelyUnclearOcr(res.text, res.confidence)) {
        setUnclearNotice(
          'The label appears incomplete or blurry. Please capture a clearer photo of both sides of the packaging or verify with a pharmacist.'
        );
        setCompanionMood('confused');
      } else {
        setCompanionMood('idle');
      }

      const parsed = parseMedicineLabelText(res.text);
      setFields(parsed);
      setConfirmed(false);
      setInfoRecord(null);
      setLookupAttempted(false);
      setExpiryResult(evaluateExpiryDate(parsed.expiryDateRaw));
    } catch {
      setUnclearNotice(
        'Could not read the label clearly. Please upload a sharper photo or enter the printed name manually.'
      );
      setCompanionMood('confused');
    } finally {
      setExtracting(false);
    }
  };

  const handleCheckExpiry = () => {
    const res = evaluateExpiryDate(fields.expiryDateRaw);
    setExpiryResult(res);
    if (res.status === 'expired' || res.status === 'approaching') {
      setCompanionMood('confused');
    } else if (res.status === 'unable_to_verify') {
      setCompanionMood('confused');
    }
  };

  const handleConfirmAndLookup = async () => {
    const hasIdentifier = Boolean(
      fields.activeIngredients.trim() ||
        fields.genericName.trim() ||
        fields.brandName.trim()
    );
    if (!hasIdentifier) {
      setUnclearNotice(
        'Enter or confirm at least the printed medicine name or active ingredient before viewing medicine information.'
      );
      setCompanionMood('confused');
      return;
    }

    setConfirmed(true);
    setUnclearNotice(null);
    setLookingUp(true);
    setCompanionMood('thinking');

    const exp = evaluateExpiryDate(fields.expiryDateRaw);
    setExpiryResult(exp);

    try {
      const record = await lookupMedicineInfo(fields, {
        allowExternalLookup,
      });
      setInfoRecord(record);
      setLookupAttempted(true);
      setGuidedStep(3);
      setRemMedName(
        record?.medicineName || fields.brandName || fields.genericName
      );

      if (!record || exp.status === 'expired' || exp.status === 'approaching') {
        setCompanionMood('confused');
      } else {
        setCompanionMood('idle');
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleReadInformation = () => {
    const parts: string[] = [];
    if (infoRecord) {
      const loc = getLocalizedSummary(infoRecord, lang);
      parts.push(`Medicine: ${infoRecord.medicineName}.`);
      parts.push(`Active ingredients: ${infoRecord.activeIngredients.join(', ')}.`);
      if (expiryResult) {
        parts.push(`Expiry check: ${expiryResult.headline}.`);
      }
      parts.push(`Common uses: ${loc.commonUses.join(' ')}`);
      parts.push(`Common side effects: ${loc.commonSideEffects.join(' ')}`);
      parts.push(`Serious warning signs: ${loc.seriousWarningSigns.join(' ')}`);
      parts.push(`Important precautions: ${loc.importantPrecautions.join(' ')}`);
      parts.push(MEDILENS_DISCLAIMER);
    } else if (lookupAttempted) {
      parts.push(MEDILENS_UNABLE_TO_VERIFY);
    } else if (expiryResult) {
      parts.push(`${expiryResult.headline}. ${expiryResult.detail}`);
    }

    if (parts.length === 0) return;
    const safeSpeech = sanitizeMedicineSpeechText(parts.join(' '));
    voice.speak(safeSpeech, undefined, undefined, {
      allowRemote: false,
      localeOverride: LANGUAGE_TO_LOCALE[lang],
    });
  };

  const handleCompareIngredients = () => {
    const first =
      fields.activeIngredients || fields.genericName || fields.brandName;
    if (!first.trim() || !compareOtherLabel.trim()) return;
    const res = checkDuplicateActiveIngredients(first, compareOtherLabel);
    setDuplicateResult(res);
    if (res.overlapDetected) {
      setCompanionMood('confused');
    }
  };

  const handleSaveReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!remMedName.trim() || !remTime || !remConfirmChecked) return;
    const [hh, mm] = remTime.split(':').map(Number);
    const [yy, mo, dd] = remStartDate.split('-').map(Number);
    const due = new Date(yy, (mo || 1) - 1, dd || 1, hh || 8, mm || 0, 0);
    const weekday = due.getDay();
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

    addStudyTask({
      title: `Medicine: ${remMedName.trim()} (as prescribed · ends ${remEndDate})`,
      subject: 'Medicine Reminder',
      priority: 'high',
      deadline: remStartDate,
      daySlot: dayNames[weekday] as 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun',
      startTime: remTime,
      dueAtIso: due.toISOString(),
      reminderEnabled: true,
      recurrence: remRecurring,
      isDemo: false,
    });
    setRemSavedNotice(
      `Saved reminder for "${remMedName.trim()}" at ${remTime} (${remStartDate} to ${remEndDate}).`
    );
    setRemConfirmChecked(false);
  };

  const handleClear = () => {
    voice.stopSpeaking();
    media.stopCamera();
    setCapturedDataUrl(null);
    setExtractedText('');
    setOcrConfidence(null);
    setUnclearNotice(null);
    setFields(EMPTY_MEDICINE_LABEL);
    setConfirmed(false);
    setInfoRecord(null);
    setLookupAttempted(false);
    setExpiryResult(null);
    setDuplicateResult(null);
    setCompareOtherLabel('');
    setRemSavedNotice(null);
    setGuidedStep(1);
    setCompanionMood('idle');
  };

  const handleClose = () => {
    handleClear();
    setMediLensOpen(false);
  };

  const loadDemoSample = (
    sample: 'paracetamol' | 'expired_ibuprofen' | 'combo' | 'blurry'
  ) => {
    setUnclearNotice(null);
    setConfirmed(false);
    setInfoRecord(null);
    setLookupAttempted(false);
    if (sample === 'blurry') {
      setFields(EMPTY_MEDICINE_LABEL);
      setExtractedText('... tab 50 ...');
      setOcrConfidence(28);
      setUnclearNotice(
        'Demo blurry sample: Label text is incomplete. Please take a clearer photo of both sides of the packaging or verify with a pharmacist.'
      );
      setCompanionMood('confused');
      return;
    }
    if (sample === 'expired_ibuprofen') {
      setFields({
        brandName: 'Brufen 400 (Demo)',
        genericName: 'Ibuprofen',
        activeIngredients: 'Ibuprofen',
        strength: '400 mg',
        dosageForm: 'Tablet',
        manufacturer: 'Demo Packaging Example',
        mfgDateRaw: '01/2023',
        expiryDateRaw: '01/2025',
        route: 'Oral',
      });
      setExpiryResult(evaluateExpiryDate('01/2025'));
      setCompanionMood('confused');
      setGuidedStep(2);
      return;
    }
    if (sample === 'combo') {
      setFields({
        brandName: 'Paracetamol + Ibuprofen (Demo)',
        genericName: 'Paracetamol + Ibuprofen',
        activeIngredients: 'Paracetamol + Ibuprofen',
        strength: '500 mg + 400 mg',
        dosageForm: 'Tablet',
        manufacturer: 'Demo Packaging Example',
        mfgDateRaw: '06/2026',
        expiryDateRaw: '06/2028',
        route: 'Oral',
      });
      setExpiryResult(evaluateExpiryDate('06/2028'));
      setCompanionMood('focused');
      setGuidedStep(2);
      return;
    }
    setFields({
      brandName: 'Dolo-650 / Paracetamol (Demo)',
      genericName: 'Paracetamol',
      activeIngredients: 'Paracetamol',
      strength: '650 mg',
      dosageForm: 'Tablet',
      manufacturer: 'Demo Packaging Example',
      mfgDateRaw: '08/2026',
      expiryDateRaw: '08/2028',
      route: 'Oral',
    });
    setExpiryResult(evaluateExpiryDate('08/2028'));
    setCompanionMood('focused');
    setGuidedStep(2);
  };

  const localized = infoRecord ? getLocalizedSummary(infoRecord, lang) : null;
  const textSizeClass = easyView ? 'text-base leading-relaxed' : 'text-sm';

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.24 }}
      className={`pointer-events-auto flex w-full flex-col gap-3 overflow-y-auto rounded-2xl border border-teal-300/25 bg-[#08151d]/95 p-4 text-left text-slate-100 shadow-2xl backdrop-blur-xl transition-all ${
        isExpanded ? 'max-h-[85vh] max-w-4xl' : 'max-h-[70vh] max-w-2xl'
      } ${textSizeClass}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-300/15 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-500/20 text-teal-300">
            <Pill className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-semibold text-white">
              Agent<span className="text-teal-300">X</span> MediLens
            </h2>
            <p className="text-[11px] text-teal-200/75">
              Medicine Information &amp; Accessibility Assistant
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as PreferredLanguage)}
            aria-label="MediLens Language"
            className="rounded-xl border border-white/15 bg-[#0f2430] px-2.5 py-1 text-xs text-white focus:outline-none"
          >
            <option value="en">English</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>

          <button
            type="button"
            onClick={() => {
              const next = !easyView;
              setEasyView(next);
              updateEasyModeSettings({ enabled: next, slowerSpeech: next });
            }}
            aria-pressed={easyView}
            className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${
              easyView
                ? 'border-teal-300/60 bg-teal-500/25 text-teal-50'
                : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
            }`}
          >
            Easy Mode
          </button>

          <button
            type="button"
            onClick={() => setOneStepMode((p) => !p)}
            aria-pressed={oneStepMode}
            className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${
              oneStepMode
                ? 'border-sky-300/50 bg-sky-500/20 text-sky-100'
                : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            One Step
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((p) => !p)}
            aria-label={isExpanded ? 'Exit fullscreen view' : 'Fullscreen view'}
            title={isExpanded ? 'Compact' : 'Fullscreen'}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close MediLens"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Mandatory Medical Disclaimer */}
      <div className="flex items-start gap-2 rounded-xl border border-teal-400/25 bg-teal-500/10 px-3 py-2 text-xs text-teal-100">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
        <div>
          <p className="font-medium">{MEDILENS_DISCLAIMER}</p>
          <p className="mt-0.5 text-[11px] text-teal-200/80">
            Photos and extracted text stay temporary in this browser. Loose pills cannot be identified by appearance alone.
          </p>
        </div>
      </div>

      {/* Demo Examples Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-400">
          Demo Examples:
        </span>
        <button
          type="button"
          onClick={() => loadDemoSample('paracetamol')}
          className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
        >
          Paracetamol 650mg
        </button>
        <button
          type="button"
          onClick={() => loadDemoSample('expired_ibuprofen')}
          className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-100 hover:bg-amber-500/20"
        >
          Expired Sample
        </button>
        <button
          type="button"
          onClick={() => loadDemoSample('combo')}
          className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
        >
          Multi-Ingredient
        </button>
        <button
          type="button"
          onClick={() => loadDemoSample('blurry')}
          className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
        >
          Blurry Image
        </button>
      </div>

      {/* STEP 1: Scan / Capture / Upload */}
      {(!oneStepMode || guidedStep === 1) && (
        <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-teal-300">
              1. Scan or Enter Medicine Label
            </span>
            {oneStepMode && (
              <button
                type="button"
                onClick={() => setGuidedStep(2)}
                className="inline-flex items-center gap-1 text-xs text-sky-300 hover:underline"
              >
                Next Step <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setCompanionMood('focused');
                fileInputRef.current?.click();
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border border-teal-400/40 bg-teal-500/20 font-medium text-teal-50 hover:bg-teal-500/30 ${
                easyView ? 'px-4 py-3 text-sm' : 'px-3 py-2 text-xs'
              }`}
            >
              <Upload className="h-4 w-4" />
              Upload Medicine Photo
            </button>

            <button
              type="button"
              onClick={() => {
                setCompanionMood('focused');
                if (!media.isCameraOn) {
                  void media.toggleCamera();
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/20 font-medium text-sky-50 hover:bg-sky-500/30 ${
                easyView ? 'px-4 py-3 text-sm' : 'px-3 py-2 text-xs'
              }`}
            >
              <Camera className="h-4 w-4" />
              Capture From Camera
            </button>

            <button
              type="button"
              onClick={() => {
                setGuidedStep(2);
                setCompanionMood('focused');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
            >
              <ScanLine className="h-4 w-4 text-teal-300" />
              Scan Medicine / Enter Name
            </button>

            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-300 hover:bg-white/10"
            >
              <Eraser className="h-4 w-4" />
              Clear
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadFile}
            className="hidden"
          />

          {/* Live Camera Preview */}
          {media.isCameraOn && (
            <div className="space-y-2 rounded-xl border border-sky-400/30 bg-black/40 p-2.5">
              <video
                ref={cameraVideoRef}
                autoPlay
                playsInline
                muted
                className="max-h-48 w-full rounded-lg object-contain"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCaptureCamera}
                  className="rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-400"
                >
                  Capture Photo
                </button>
                <button
                  type="button"
                  onClick={() => media.stopCamera()}
                  className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                >
                  Close Camera
                </button>
              </div>
            </div>
          )}

          {/* Uploaded/Captured Image Preview & Extract Button */}
          {capturedDataUrl && (
            <div className="space-y-2">
              <img
                src={capturedDataUrl}
                alt="Temporary medicine label preview"
                className="max-h-44 w-full rounded-xl border border-white/10 object-contain bg-black/30"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExtractText()}
                  disabled={extracting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-300 disabled:opacity-50"
                >
                  <FileSearch className="h-4 w-4" />
                  {extracting ? `Extracting (${ocrProgress}%)...` : 'Extract Label Text'}
                </button>
                <button
                  type="button"
                  onClick={handleRotateImage90}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/10"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={handleCenterCropImage}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/10"
                >
                  <Crop className="h-3.5 w-3.5" />
                  Crop
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCapturedDataUrl(null);
                    void media.toggleCamera();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-xs text-slate-200 hover:bg-white/10"
                >
                  Retake
                </button>
                {ocrStatus && extracting && (
                  <span className="text-[11px] text-teal-200">{ocrStatus}</span>
                )}
                {ocrConfidence !== null && !extracting && (
                  <span className="text-[11px] text-slate-400">
                    OCR confidence: {ocrConfidence}% · Identification:{' '}
                    {confirmed && infoRecord
                      ? infoRecord.matchType === 'exact_product'
                        ? 'Exact match'
                        : 'General ingredient (user confirmed)'
                      : 'Pending confirmation'}
                  </span>
                )}
              </div>
            </div>
          )}

          {extractedText && (
            <details className="rounded-lg border border-white/10 bg-black/25 p-2 text-xs">
              <summary className="cursor-pointer text-slate-300">
                Raw Extracted Label Text (temporary)
              </summary>
              <pre className="mt-1.5 whitespace-pre-wrap font-mono text-[11px] text-slate-300">
                {extractedText}
              </pre>
            </details>
          )}
        </div>
      )}

      {/* Unclear / Warning Notice */}
      {unclearNotice && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>{unclearNotice}</span>
        </div>
      )}

      {/* STEP 2: Manual Review & Confirmation of Medicine Details */}
      {(!oneStepMode || guidedStep === 2) && (
        <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-teal-300">
              2. Confirm Medicine Details
            </span>
            {oneStepMode && (
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setGuidedStep(1)}
                  className="text-slate-300 hover:underline"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setGuidedStep(3)}
                  className="text-sky-300 hover:underline"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(
              [
                ['brandName', 'Enter Medicine Name / Brand'],
                ['genericName', 'Generic Name'],
                ['activeIngredients', 'Active Ingredients'],
                ['strength', 'Strength (e.g. 500 mg)'],
                ['dosageForm', 'Dosage Form (e.g. Tablet)'],
                ['manufacturer', 'Manufacturer'],
                ['mfgDateRaw', 'Manufacturing Date (MFG)'],
                ['expiryDateRaw', 'Expiry Date (EXP / USE BEFORE)'],
                ['batchNumber', 'Batch Number (if printed)'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-1 text-xs">
                <span className="text-slate-300">{label}</span>
                <input
                  type="text"
                  value={fields[key] ?? ''}
                  onChange={(e) => {
                    setFields((prev) => ({ ...prev, [key]: e.target.value }));
                    setConfirmed(false);
                  }}
                  placeholder={label}
                  className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-teal-400/50 focus:outline-none"
                />
              </label>
            ))}
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={allowExternalLookup}
              onChange={(e) => setAllowExternalLookup(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-teal-400"
            />
            <span>
              Allow optional public lookup (OpenFDA / DailyMed) using only the confirmed medicine name if no local demo record matches. (Photos and personal data are never sent.)
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleConfirmAndLookup()}
              disabled={lookingUp}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-300 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {lookingUp ? 'Checking...' : 'Confirm Medicine Details'}
            </button>

            <button
              type="button"
              onClick={handleCheckExpiry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-100 hover:bg-sky-500/25"
            >
              Check Expiry Date
            </button>

            <button
              type="button"
              onClick={() => setShowCompare((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
            >
              <GitCompare className="h-4 w-4 text-teal-300" />
              Compare Ingredients
            </button>

            <button
              type="button"
              onClick={() => setShowReminderForm((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-slate-200 hover:bg-white/10"
            >
              <BellPlus className="h-4 w-4 text-teal-300" />
              Add Prescription Reminder
            </button>
          </div>
        </div>
      )}

      {/* Expiry Date Result */}
      {expiryResult && (
        <div
          className={`rounded-xl border p-3 text-xs ${
            expiryResult.status === 'expired'
              ? 'border-rose-400/50 bg-rose-500/15 text-rose-100'
              : expiryResult.status === 'approaching' ||
                expiryResult.status === 'unable_to_verify'
              ? 'border-amber-400/45 bg-amber-500/15 text-amber-100'
              : 'border-teal-400/40 bg-teal-500/10 text-teal-50'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Expiry Check: {expiryResult.headline}</span>
          </div>
          <p className="mt-1">{expiryResult.detail}</p>
          <p className="mt-1 text-[11px] opacity-85">{expiryResult.safetyNote}</p>
        </div>
      )}

      {/* Duplicate Active Ingredient Check */}
      {showCompare && (
        <div className="space-y-2 rounded-xl border border-white/15 bg-white/[0.03] p-3 text-xs">
          <div className="font-semibold text-teal-300">
            Duplicate Active Ingredient Check
          </div>
          <p className="text-slate-300">
            Compare confirmed medicine ({fields.activeIngredients || fields.genericName || fields.brandName || 'none entered'}) with a second confirmed medicine label:
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={compareOtherLabel}
              onChange={(e) => setCompareOtherLabel(e.target.value)}
              placeholder="e.g., Acetaminophen 500 mg or Crocin"
              className="min-w-[220px] flex-1 rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCompareIngredients}
              className="rounded-xl bg-sky-500/25 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-500/35"
            >
              Check Overlap
            </button>
          </div>
          {duplicateResult && (
            <div
              className={`rounded-xl border p-2.5 ${
                duplicateResult.overlapDetected
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-100'
                  : 'border-white/15 bg-black/25 text-slate-200'
              }`}
            >
              <p className="font-semibold">{duplicateResult.message}</p>
              <p className="mt-1 text-[11px] opacity-85">{duplicateResult.safetyNote}</p>
            </div>
          )}
        </div>
      )}

      {/* Prescription Reminder Form */}
      {showReminderForm && (
        <form
          onSubmit={handleSaveReminder}
          className="space-y-2.5 rounded-xl border border-teal-400/25 bg-white/[0.03] p-3 text-xs"
        >
          <div className="font-semibold text-teal-300">
            Add Prescription Reminder (Manual Timing Only)
          </div>
          <p className="text-[11px] text-slate-300">
            Enter only the schedule written on your existing prescription. MediLens does not recommend doses or advise doubling a missed dose. Browser reminders require this page to stay open or browser notifications to be permitted.
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-slate-300">Medicine Name</span>
              <input
                type="text"
                required
                value={remMedName}
                onChange={(e) => setRemMedName(e.target.value)}
                placeholder="Medicine name"
                className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300">Prescribed Time</span>
              <input
                type="time"
                required
                value={remTime}
                onChange={(e) => setRemTime(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300">Start Date</span>
              <input
                type="date"
                required
                value={remStartDate}
                onChange={(e) => setRemStartDate(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-300">End Date</span>
              <input
                type="date"
                required
                value={remEndDate}
                onChange={(e) => setRemEndDate(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-slate-200">
              <input
                type="checkbox"
                checked={remRecurring === 'daily'}
                onChange={(e) => setRemRecurring(e.target.checked ? 'daily' : 'none')}
                className="h-4 w-4 rounded accent-teal-400"
              />
              Repeat daily
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-200">
              <input
                type="checkbox"
                required
                checked={remConfirmChecked}
                onChange={(e) => setRemConfirmChecked(e.target.checked)}
                className="h-4 w-4 rounded accent-teal-400"
              />
              I confirm this timing matches my prescription
            </label>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-teal-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-300"
          >
            Save Reminder to Daily Assistant
          </button>

          {remSavedNotice && (
            <p className="text-xs text-emerald-300">{remSavedNotice}</p>
          )}
        </form>
      )}

      {/* STEP 3: Verified Medicine Information */}
      {confirmed && lookupAttempted && (!oneStepMode || guidedStep === 3) && (
        <div className="space-y-3 rounded-xl border border-teal-400/30 bg-[#0b1f2a]/90 p-3.5">
          {oneStepMode && (
            <button
              type="button"
              onClick={() => setGuidedStep(2)}
              className="text-xs text-sky-300 hover:underline"
            >
              Back to Details
            </button>
          )}

          {!infoRecord ? (
            <div className="flex items-start gap-2 text-amber-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <p className="font-semibold">{MEDILENS_UNABLE_TO_VERIFY}</p>
                <p className="mt-1 text-xs text-slate-300">
                  MediLens never guesses missing ingredients or substitutes similarly named medicines.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-2.5">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    {infoRecord.medicineName}
                  </h3>
                  <p className="text-xs text-teal-200">
                    Active ingredients: {infoRecord.activeIngredients.join(', ')} ·{' '}
                    {infoRecord.strength} · {infoRecord.dosageForm} ({infoRecord.route})
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                    <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-teal-200">
                      {infoRecord.matchType === 'exact_product'
                        ? 'Exact Product Match'
                        : 'General Ingredient Info'}
                    </span>
                    {infoRecord.isDemoVerified && (
                      <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-sky-200">
                        Demo Verified Reference
                      </span>
                    )}
                    {!localized?.isTranslated && lang !== 'en' && (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-slate-300">
                        Shown in verified English (translation unavailable)
                      </span>
                    )}
                  </div>
                </div>

                {/* Read Aloud Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleReadInformation}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-300"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Read Information
                  </button>
                  <button
                    type="button"
                    onClick={() => voice.repeatLastResponse()}
                    disabled={!voice.lastSpokenText}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Repeat
                  </button>
                  <button
                    type="button"
                    onClick={() => voice.stopSpeaking()}
                    disabled={!voice.isSpeaking}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-400/30 bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-100 hover:bg-rose-500/25 disabled:opacity-40"
                  >
                    <Square className="h-3 w-3" />
                    Stop
                  </button>
                </div>
              </div>

              {localized && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/10 bg-black/20 p-2.5">
                    <h4 className="text-xs font-semibold text-teal-300">Common Medical Uses</h4>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-200">
                      {localized.commonUses.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/20 p-2.5">
                    <h4 className="text-xs font-semibold text-sky-300">Potential Benefits</h4>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-200">
                      {localized.potentialBenefits.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-black/20 p-2.5">
                    <h4 className="text-xs font-semibold text-slate-200">Common Side Effects</h4>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-300">
                      {localized.commonSideEffects.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Serious Warning Signs
                    </h4>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-amber-100">
                      {localized.seriousWarningSigns.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {localized && (
                <div className="rounded-xl border border-white/10 bg-black/20 p-2.5">
                  <h4 className="text-xs font-semibold text-teal-200">
                    Important Precautions &amp; Storage
                  </h4>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-200">
                    {localized.importantPrecautions.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-xs text-slate-300">
                    <strong className="text-white">Storage:</strong> {localized.storageInfo}
                  </p>
                </div>
              )}

              {/* Source & Retrieval Date */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-slate-300">
                <span>
                  Source: <strong>{infoRecord.sourceName}</strong> · Retrieved {infoRecord.retrievedAt}
                </span>
                <a
                  href={infoRecord.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-teal-300 hover:underline"
                >
                  View Official Source <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </>
          )}
        </div>
      )}

      {/* MediLens Pro Action Bar: Nearby Pharmacies, Find Online, Refill/Expiry & Family Share */}
      {confirmed && (
        <div className="space-y-2.5 rounded-xl border border-teal-400/25 bg-white/[0.03] p-3 text-xs">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowNearby((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/15 px-3 py-1.5 font-medium text-teal-100 hover:bg-teal-500/25"
            >
              <MapPin className="h-3.5 w-3.5" />
              Find Nearby Pharmacies
            </button>
            <button
              type="button"
              onClick={() => setShowOnline((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 font-medium text-sky-100 hover:bg-sky-500/25"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Find Online
            </button>
            <button
              type="button"
              onClick={() => {
                const name = fields.brandName || fields.genericName || 'Medicine';
                addStudyTask({
                  title: `Refill: ${name}`,
                  subject: 'Medicine Refill',
                  priority: 'medium',
                  deadline: remRefillDate,
                  daySlot: 'Mon',
                  startTime: '09:00',
                  dueAtIso: new Date(`${remRefillDate}T09:00:00`).toISOString(),
                  reminderEnabled: true,
                  recurrence: 'none',
                  medicineMeta: {
                    medicineName: name,
                    refillDate: remRefillDate,
                    remainingQuantity: remRemainingQty ? Number(remRemainingQty) : undefined,
                  },
                  isDemo: false,
                });
                setProActionNotice(`Saved refill reminder for "${name}" on ${remRefillDate}.`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-slate-200 hover:bg-white/10"
            >
              <BellPlus className="h-3.5 w-3.5 text-teal-300" />
              Set Refill Reminder
            </button>
            <button
              type="button"
              onClick={() => void handleShareWithFamily()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-slate-200 hover:bg-white/10"
            >
              <Share2 className="h-3.5 w-3.5 text-sky-300" />
              Share with Family Member
            </button>
          </div>

          {proActionNotice && (
            <p className="text-[11px] text-emerald-300">{proActionNotice}</p>
          )}

          {/* Refill quantity & date inputs */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
            <label className="flex items-center gap-1.5">
              <span>Remaining qty:</span>
              <input
                type="number"
                min="0"
                value={remRemainingQty}
                onChange={(e) => setRemRemainingQty(e.target.value)}
                placeholder="e.g. 4"
                className="w-16 rounded-lg border border-white/15 bg-black/35 px-2 py-1 text-white"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span>Refill date:</span>
              <input
                type="date"
                value={remRefillDate}
                onChange={(e) => setRemRefillDate(e.target.value)}
                className="rounded-lg border border-white/15 bg-black/35 px-2 py-1 text-white"
              />
            </label>
          </div>

          {/* Nearby Pharmacies Panel */}
          {showNearby && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/25 p-2.5">
              <div className="font-semibold text-teal-200">
                Find Nearby Pharmacies (Google Maps)
              </div>
              <p className="text-[11px] text-amber-200">
                Contact pharmacy to confirm availability. AgentX does not have live pharmacy stock data.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={cityOrPin}
                  onChange={(e) => setCityOrPin(e.target.value)}
                  placeholder="Enter City or PIN code (e.g., Visakhapatnam 530003)"
                  className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handleRequestLocation}
                  className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                >
                  Use Current Location
                </button>
                <a
                  href={buildNearbyPharmaciesMapsUrl(cityOrPin, userCoords)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl bg-teal-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-300"
                >
                  Open Maps <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              {locationNotice && (
                <p className="text-[11px] text-slate-300">{locationNotice}</p>
              )}
            </div>
          )}

          {/* Find Online Panel */}
          {showOnline && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/25 p-2.5">
              <div className="font-semibold text-sky-200">
                Find Online (Official Pharmacy Websites)
              </div>
              <p className="text-[11px] text-slate-300">
                Searching for: <strong>{buildMedicineSearchQuery(fields) || 'Confirmed medicine'}</strong>. Prices, discounts, and stock are shown only on the official pharmacy site. AgentX never collects payments or uploads prescriptions automatically.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ONLINE_PHARMACY_PROVIDERS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProviderId(p.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs ${
                      selectedProviderId === p.id
                        ? 'border-sky-400/60 bg-sky-500/25 text-white'
                        : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={onlineConfirmChecked}
                  onChange={(e) => setOnlineConfirmChecked(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-sky-400"
                />
                I have confirmed the exact medicine name, strength, and dosage form above.
              </label>
              {(() => {
                const provider =
                  ONLINE_PHARMACY_PROVIDERS.find((p) => p.id === selectedProviderId) ??
                  ONLINE_PHARMACY_PROVIDERS[0];
                const searchUrl = provider.buildSearchUrl(
                  buildMedicineSearchQuery(fields)
                );
                return (
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={onlineConfirmChecked ? searchUrl : '#'}
                      target={onlineConfirmChecked ? '_blank' : undefined}
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (!onlineConfirmChecked) {
                          e.preventDefault();
                          setProActionNotice(
                            'Please check the confirmation box before opening the pharmacy search.'
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                    >
                      Search Medicine / Check Availability <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href={provider.homepageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      Visit Pharmacy <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyMedicineName()}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                    >
                      <Copy className="h-3 w-3" />
                      Copy Medicine Name
                    </button>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Pharmacist Question Generator */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-sky-200">
          <HelpCircle className="h-4 w-4 text-sky-300" />
          Questions to ask your pharmacist
        </h3>
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-slate-300">
          {PHARMACIST_QUESTIONS.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </div>
    </motion.div>
  );
};
