'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  Camera,
  Loader2,
  Mic,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { LocationPicker } from './LocationPicker';

const LiveCameraCapture = dynamic(
  () => import('./LiveCameraCapture').then((m) => m.LiveCameraCapture),
  { ssr: false }
);
import {
  runVisionIntelligenceAgent,
  submitFoundReportWorkflow,
  submitLostReportWorkflow,
} from '@/lib/agents/orchestrator';
import { validateAndProcessImageFile } from '@/lib/storage/image-processor';
import {
  ReportInputSchema,
  validateTimestampNotUnreasonableFuture,
} from '@/lib/validation/schemas';
import type {
  DetectiveStepState,
  GeminiVisionResult,
  GeoCoordinates,
  LiveDetectiveSnapshot,
  MatchRecord,
  PortalType,
  ReportRecord,
  StoredImageRecord,
} from '@/types/drishti';

const PRESET_CATEGORIES = [
  'Electronics Accessories',
  'Electronics',
  'Mobile Device',
  'Drinkware',
  'Wallet / Cardholder',
  'Identity Card',
  'Books & Stationery',
  'Bags & Backpacks',
  'Keys & Keychains',
  'Eyewear',
  'Clothing',
  'Other',
];

function getLocalDateAndTime(): { date: string; time: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` };
}

interface PortalReportFormProps {
  portal: PortalType;
  onDetectiveSnapshot: (snapshot: LiveDetectiveSnapshot) => void;
  onReportSubmitted: (result: {
    report: ReportRecord;
    matchesCreated: MatchRecord[];
    snapshot: LiveDetectiveSnapshot;
  }) => Promise<void>;
}

export function PortalReportForm({
  portal,
  onDetectiveSnapshot,
  onReportSubmitted,
}: PortalReportFormProps) {
  const mode = portal === 'owner' ? 'lost' : 'found';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const initialDt = getLocalDateAndTime();

  const [submissionKey, setSubmissionKey] = useState(() => crypto.randomUUID());
  const [itemName, setItemName] = useState('');
  const [categoryChoice, setCategoryChoice] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [primaryColor, setPrimaryColor] = useState('');
  const [brand, setBrand] = useState('');
  const [location, setLocation] = useState('');
  const [coordinates, setCoordinates] = useState<GeoCoordinates | null>(null);
  const [date, setDate] = useState(initialDt.date);
  const [time, setTime] = useState(initialDt.time);
  const [characteristicsText, setCharacteristicsText] = useState('');
  const [privateOwnershipInfo, setPrivateOwnershipInfo] = useState('');
  const [privateDistinguishingEvidence, setPrivateDistinguishingEvidence] = useState('');
  const [suggestedHandoverLocation, setSuggestedHandoverLocation] = useState(
    'Campus Security & Lost-and-Found Desk'
  );

  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<{
    record: StoredImageRecord;
    base64: string;
  } | null>(null);

  const [aiAnalysis, setAiAnalysis] = useState<GeminiVisionResult | null>(null);
  const [aiDetectedFields, setAiDetectedFields] = useState<Set<string>>(new Set());
  const [userCorrectedFields, setUserCorrectedFields] = useState<Set<string>>(new Set());
  const [confirmedMultipleItems, setConfirmedMultipleItems] = useState(true);

  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Optional Voice Dictation (user-initiated only)
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isDictating, setIsDictating] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    const supported = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    queueMicrotask(() => setSpeechSupported(supported));
  }, []);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const markCorrected = (fieldName: string) => {
    if (aiDetectedFields.has(fieldName)) {
      setUserCorrectedFields((prev) => new Set(prev).add(fieldName));
    }
  };

  const renderProvenanceBadge = (fieldName: string) => {
    if (userCorrectedFields.has(fieldName)) {
      return (
        <span className="ml-2 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
          User-corrected
        </span>
      );
    }
    if (aiDetectedFields.has(fieldName)) {
      return (
        <span className="ml-2 inline-flex items-center rounded bg-[#EAE2D3] px-1.5 py-0.5 text-[11px] font-semibold text-[#111111]">
          AI-detected
        </span>
      );
    }
    return null;
  };

  const runGeminiVision = async (
    imageRecord: StoredImageRecord,
    base64: string,
    previewObjectUrl: string
  ) => {
    setIsAnalyzingImage(true);
    setImageError(null);
    const startedAt = new Date().toISOString();

    const updateStep = (step: DetectiveStepState) => {
      onDetectiveSnapshot({
        workflowId: `wf-vision-${imageRecord.hash.slice(0, 10)}`,
        step,
        imageId: imageRecord.id,
        previewUrl: previewObjectUrl,
        candidatesChecked: 0,
        matchesCreated: 0,
        notificationSent: false,
        errorMessage: null,
        startedAt,
        completedAt: null,
        durationMs: null,
        analysis: null,
      });
    };

    try {
      const { analysis } = await runVisionIntelligenceAgent({
        imageHash: imageRecord.hash,
        imageBase64: base64,
        mimeType: imageRecord.mimeType,
        onStep: updateStep,
      });

      setAiAnalysis(analysis);
      setConfirmedMultipleItems(!analysis.multiple_items_detected);

      const detected = new Set<string>();
      if (analysis.item_name) {
        setItemName(analysis.item_name);
        detected.add('itemName');
      }
      if (analysis.category) {
        if (PRESET_CATEGORIES.includes(analysis.category)) {
          setCategoryChoice(analysis.category);
          setCustomCategory('');
        } else {
          setCategoryChoice('Other');
          setCustomCategory(analysis.category);
        }
        detected.add('category');
      }
      if (analysis.colors.length > 0) {
        setPrimaryColor(analysis.colors.join(', '));
        detected.add('primaryColor');
      }
      if (analysis.brand) {
        setBrand(analysis.brand);
        detected.add('brand');
      } else {
        setBrand('');
      }
      if (analysis.description) {
        setDescription(analysis.description);
        detected.add('description');
      }
      const combinedChars = Array.from(
        new Set([...analysis.distinctive_features, ...analysis.visible_damage])
      );
      if (combinedChars.length > 0) {
        setCharacteristicsText(combinedChars.join(', '));
        detected.add('distinctiveCharacteristics');
      }

      setAiDetectedFields(detected);
      setUserCorrectedFields(new Set());

      const completedAt = new Date().toISOString();
      onDetectiveSnapshot({
        workflowId: `wf-vision-${imageRecord.hash.slice(0, 10)}`,
        step: 'Waiting for input',
        imageId: imageRecord.id,
        previewUrl: previewObjectUrl,
        candidatesChecked: 0,
        matchesCreated: 0,
        notificationSent: false,
        errorMessage: null,
        startedAt,
        completedAt,
        durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
        analysis,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Gemini image analysis failed. Your photo is preserved—you can retry or enter details manually.';
      setImageError(message);
      const completedAt = new Date().toISOString();
      onDetectiveSnapshot({
        workflowId: `wf-vision-${imageRecord.hash.slice(0, 10)}`,
        step: 'Processing failed',
        imageId: imageRecord.id,
        previewUrl: previewObjectUrl,
        candidatesChecked: 0,
        matchesCreated: 0,
        notificationSent: false,
        errorMessage: message,
        startedAt,
        completedAt,
        durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
        analysis: null,
      });
    } finally {
      setIsAnalyzingImage(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    setImageError(null);
    setAiAnalysis(null);
    setCameraModalOpen(false);

    try {
      const processed = await validateAndProcessImageFile(file);
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
      const nextPreviewUrl = URL.createObjectURL(processed.blob);
      setImagePreviewUrl(nextPreviewUrl);

      const record: StoredImageRecord = {
        id: `img-${crypto.randomUUID()}`,
        hash: processed.hash,
        blob: processed.blob,
        mimeType: processed.mimeType,
        width: processed.width,
        height: processed.height,
        sizeBytes: processed.sizeBytes,
        createdAt: new Date().toISOString(),
      };
      setProcessedImage({ record, base64: processed.base64 });

      await runGeminiVision(record, processed.base64, nextPreviewUrl);
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : 'Unable to process the selected image.'
      );
    }
  };

  const clearImage = () => {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(null);
    setProcessedImage(null);
    setAiAnalysis(null);
    setImageError(null);
    setAiDetectedFields(new Set());
    setUserCorrectedFields(new Set());
    setConfirmedMultipleItems(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraFallbackInputRef.current) cameraFallbackInputRef.current.value = '';
  };

  const handleVoiceDictation = () => {
    setVoiceNote(null);
    if (isDictating && speechRecRef.current) {
      speechRecRef.current.stop();
      setIsDictating(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((e: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((e: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('Speech recognition is not supported in this browser. Please type manually.');
      return;
    }

    try {
      const rec = new SpeechRec();
      speechRecRef.current = rec;
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setIsDictating(true);
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
          markCorrected('description');
        }
      };
      rec.onerror = (event) => {
        const code = event.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceNote('Microphone permission denied. Allow mic access in browser settings or type manually.');
        } else if (code === 'network') {
          setVoiceNote('Browser speech service unreachable (network). Please type manually.');
        } else if (code === 'no-speech') {
          setVoiceNote('No speech detected. Speak closer to your microphone and try again.');
        } else if (code === 'audio-capture') {
          setVoiceNote('No microphone detected on this device. Please type manually.');
        } else {
          setVoiceNote(`Voice dictation unavailable (${code}). Please type manually.`);
        }
        setIsDictating(false);
      };
      rec.onend = () => {
        setIsDictating(false);
        speechRecRef.current = null;
      };
      rec.start();
    } catch {
      setIsDictating(false);
      setVoiceNote('Unable to start microphone dictation. Please type manually.');
    }
  };

  const resetForm = () => {
    const dt = getLocalDateAndTime();
    setSubmissionKey(crypto.randomUUID());
    setItemName('');
    setCategoryChoice('');
    setCustomCategory('');
    setDescription('');
    setPrimaryColor('');
    setBrand('');
    setLocation('');
    setCoordinates(null);
    setDate(dt.date);
    setTime(dt.time);
    setCharacteristicsText('');
    setPrivateOwnershipInfo('');
    setPrivateDistinguishingEvidence('');
    clearImage();
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const resolvedCategory =
      categoryChoice === 'Other' ? customCategory.trim() : categoryChoice.trim();
    const distinctiveCharacteristics = characteristicsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const validation = ReportInputSchema.safeParse({
      itemName,
      category: resolvedCategory,
      description,
      primaryColor,
      brand: brand.trim() || null,
      location,
      date,
      time,
      distinctiveCharacteristics,
    });

    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? 'Please check required fields.');
      return;
    }

    const tsCheck = validateTimestampNotUnreasonableFuture(date, time);
    if (!tsCheck.valid) {
      setFormError(tsCheck.error ?? 'Invalid timestamp.');
      return;
    }

    if (mode === 'found' && privateDistinguishingEvidence.trim().length < 8) {
      setFormError(
        'Please provide private distinguishing evidence (at least 8 characters) so Drishti can verify the rightful owner.'
      );
      return;
    }

    if (mode === 'found' && suggestedHandoverLocation.trim().length < 2) {
      setFormError('Please specify a preferred safe handover location.');
      return;
    }

    if (aiAnalysis?.multiple_items_detected && !confirmedMultipleItems) {
      setFormError(
        'Multiple items were detected in this photo. Please confirm the target item name and description above.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const provenance = {
        aiDetectedFields: Array.from(aiDetectedFields),
        userCorrectedFields: Array.from(userCorrectedFields),
      };

      if (mode === 'lost') {
        const res = await submitLostReportWorkflow(
          {
            submissionKey,
            itemName: validation.data.itemName,
            category: validation.data.category,
            description: validation.data.description,
            primaryColor: validation.data.primaryColor,
            brand: validation.data.brand ?? null,
            location: validation.data.location,
            coordinates,
            occurredAt: tsCheck.isoString,
            distinctiveCharacteristics,
            privateOwnershipInfo: privateOwnershipInfo.trim() || null,
            imageRecord: processedImage?.record ?? null,
            aiAnalysis,
            provenance,
          },
          onDetectiveSnapshot
        );
        await onReportSubmitted({
          report: res.report,
          matchesCreated: res.matchesCreated,
          snapshot: res.snapshot,
        });
        resetForm();
      } else {
        const res = await submitFoundReportWorkflow(
          {
            submissionKey,
            itemName: validation.data.itemName,
            category: validation.data.category,
            description: validation.data.description,
            primaryColor: validation.data.primaryColor,
            brand: validation.data.brand ?? null,
            location: validation.data.location,
            coordinates,
            occurredAt: tsCheck.isoString,
            distinctiveCharacteristics,
            privateDistinguishingEvidence: privateDistinguishingEvidence.trim(),
            suggestedHandoverLocation: suggestedHandoverLocation.trim(),
            handoverCoordinates: coordinates,
            imageRecord: processedImage?.record ?? null,
            aiAnalysis,
            provenance,
          },
          onDetectiveSnapshot
        );
        await onReportSubmitted({
          report: res.report,
          matchesCreated: res.matchesCreated,
          snapshot: res.snapshot,
        });
        resetForm();
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to submit report. Your inputs are preserved.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#D8CFC0] bg-white p-5 sm:p-6 shadow-sm space-y-5"
      noValidate
    >
      <div className="border-b border-[#E2DACB] pb-3">
        <h2 className="text-lg font-bold text-[#111111]">
          {mode === 'lost' ? 'Report Lost Item' : 'Report Found Item'}
        </h2>
        <p className="text-xs text-[#4A453C] mt-0.5">
          {mode === 'lost'
            ? 'Upload or capture a reference photo (optional) and enter item details. Drishti automatically searches existing found reports and alerts you when new matches arrive.'
            : 'Capture or upload a real photo of the found item. Drishti analyzes it with Gemini and automatically notifies matching lost-item owners.'}
        </p>
      </div>

      {/* Photo Upload & Live Camera */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleFileSelected(dropped);
        }}
        className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
          dragActive
            ? 'border-[#111111] bg-[#FAF7F0]'
            : 'border-[#D8CFC0] bg-[#FAF7F0]'
        }`}
      >
        <input
          ref={fileInputRef}
          id={`${mode}-image-upload`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Upload item photograph"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFileSelected(file);
          }}
        />
        <input
          ref={cameraFallbackInputRef}
          id={`${mode}-camera-capture`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          aria-label="Capture item photograph using device camera"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFileSelected(file);
          }}
        />

        {cameraModalOpen ? (
          <LiveCameraCapture
            onConfirmFile={(file) => void handleFileSelected(file)}
            onClose={() => setCameraModalOpen(false)}
          />
        ) : !imagePreviewUrl ? (
          <div className="text-center space-y-3 py-2">
            <Upload className="mx-auto h-7 w-7 text-[#111111]" aria-hidden={true} />
            <p className="text-sm font-medium text-[#111111]">
              Drag &amp; drop a photograph (JPEG, PNG, WebP up to 10 MB), upload, or open live camera
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#111111] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#2A2620] transition-colors"
              >
                <Upload className="h-4 w-4" aria-hidden={true} />
                Upload Photograph
              </button>
              <button
                type="button"
                onClick={() => setCameraModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9BFA9] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#111111] hover:bg-[#FAF7F0] transition-colors"
              >
                <Camera className="h-4 w-4" aria-hidden={true} />
                Open Camera
              </button>
              <button
                type="button"
                onClick={() => cameraFallbackInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9BFA9] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A453C] hover:bg-[#FAF7F0]"
              >
                Mobile Camera Capture
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreviewUrl}
                alt="Uploaded item preview"
                className="max-h-60 w-full rounded-lg border border-[#D8CFC0] object-contain bg-white"
              />
              {processedImage && (
                <p className="text-xs text-[#4A453C]">
                  Compressed: {processedImage.record.width}×{processedImage.record.height}px •{' '}
                  {Math.round(processedImage.record.sizeBytes / 1024)} KB ({processedImage.record.mimeType})
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#C9BFA9] bg-white px-3 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#FAF7F0]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden={true} />
                  Replace Photo
                </button>
                <button
                  type="button"
                  onClick={() => setCameraModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#C9BFA9] bg-white px-3 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#FAF7F0]"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden={true} />
                  Retake with Camera
                </button>
                <button
                  type="button"
                  onClick={clearImage}
                  className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden={true} />
                  Remove
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#D8CFC0] bg-white p-4 space-y-2.5" aria-live="polite">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#111111]" aria-hidden={true} />
                <h3 className="text-sm font-bold text-[#111111]">
                  Gemini Vision Autofill
                </h3>
              </div>

              {isAnalyzingImage && (
                <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#111111] py-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
                  <span>Analyzing uploaded photograph with Google Gemini...</span>
                </div>
              )}

              {!isAnalyzingImage && imageError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 p-3 space-y-2 text-xs text-red-900"
                >
                  <p className="font-semibold">{imageError}</p>
                  {processedImage && (
                    <button
                      type="button"
                      onClick={() =>
                        void runGeminiVision(
                          processedImage.record,
                          processedImage.base64,
                          imagePreviewUrl ?? ''
                        )
                      }
                      className="inline-flex items-center gap-1 rounded bg-red-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-800"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden={true} />
                      Retry AI Analysis
                    </button>
                  )}
                </div>
              )}

              {!isAnalyzingImage && aiAnalysis && (
                <div className="space-y-2 text-xs text-[#4A453C]">
                  {!aiAnalysis.item_detected && (
                    <p className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900 font-medium">
                      No clear single object detected. Please enter item details manually below.
                    </p>
                  )}
                  {aiAnalysis.multiple_items_detected && (
                    <div className="rounded border border-amber-300 bg-amber-50 p-2 text-amber-900 space-y-1.5">
                      <p className="font-semibold">
                        Multiple items detected. Please confirm the target item fields below.
                      </p>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={confirmedMultipleItems}
                          onChange={(e) => setConfirmedMultipleItems(e.target.checked)}
                        />
                        <span>Confirm fields describe the target item</span>
                      </label>
                    </div>
                  )}
                  <dl className="grid grid-cols-2 gap-x-2 gap-y-1">
                    <dt className="font-semibold text-[#111111]">Detected Item:</dt>
                    <dd>{aiAnalysis.item_name ?? 'Unclear'}</dd>
                    <dt className="font-semibold text-[#111111]">Category:</dt>
                    <dd>{aiAnalysis.category ?? 'Unclear'}</dd>
                    <dt className="font-semibold text-[#111111]">Colors:</dt>
                    <dd>{aiAnalysis.colors.join(', ') || 'Unclear'}</dd>
                    <dt className="font-semibold text-[#111111]">Brand:</dt>
                    <dd>{aiAnalysis.brand ?? 'Unknown / Not visible'}</dd>
                  </dl>
                  {aiAnalysis.uncertainties.length > 0 && (
                    <p className="text-amber-900">
                      <strong>Uncertainties:</strong> {aiAnalysis.uncertainties.join('; ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {!imagePreviewUrl && imageError && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden={true} />
            <span>{imageError}</span>
          </div>
        )}
      </div>

      {/* Item Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor={`${mode}-item-name`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            Item Name <span className="text-red-700">*</span>
            {renderProvenanceBadge('itemName')}
          </label>
          <input
            id={`${mode}-item-name`}
            type="text"
            required
            value={itemName}
            onChange={(e) => {
              setItemName(e.target.value);
              markCorrected('itemName');
            }}
            placeholder="e.g., Matte black wireless earbuds case"
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
        </div>

        <div>
          <label
            htmlFor={`${mode}-category`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            Category <span className="text-red-700">*</span>
            {renderProvenanceBadge('category')}
          </label>
          <select
            id={`${mode}-category`}
            required
            value={categoryChoice}
            onChange={(e) => {
              setCategoryChoice(e.target.value);
              markCorrected('category');
            }}
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          >
            <option value="">Select category...</option>
            {PRESET_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {categoryChoice === 'Other' && (
          <div className="sm:col-span-2">
            <label
              htmlFor={`${mode}-custom-category`}
              className="block text-sm font-semibold text-[#111111] mb-1"
            >
              Custom Category <span className="text-red-700">*</span>
            </label>
            <input
              id={`${mode}-custom-category`}
              type="text"
              required
              value={customCategory}
              onChange={(e) => {
                setCustomCategory(e.target.value);
                markCorrected('category');
              }}
              placeholder="Specify custom item category"
              className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
            />
          </div>
        )}

        <div>
          <label
            htmlFor={`${mode}-color`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            Primary Color <span className="text-red-700">*</span>
            {renderProvenanceBadge('primaryColor')}
          </label>
          <input
            id={`${mode}-color`}
            type="text"
            required
            value={primaryColor}
            onChange={(e) => {
              setPrimaryColor(e.target.value);
              markCorrected('primaryColor');
            }}
            placeholder="e.g., Black, Cobalt Blue"
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
        </div>

        <div>
          <label
            htmlFor={`${mode}-brand`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            Brand (if known)
            {renderProvenanceBadge('brand')}
          </label>
          <input
            id={`${mode}-brand`}
            type="text"
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value);
              markCorrected('brand');
            }}
            placeholder="Leave blank if unknown"
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
        </div>

        <div className="sm:col-span-2">
          <LocationPicker
            idPrefix={mode}
            label={mode === 'lost' ? 'Last-Seen Location' : 'Found Location'}
            locationText={location}
            onLocationTextChange={setLocation}
            coordinates={coordinates}
            onCoordinatesChange={setCoordinates}
          />
        </div>

        <div>
          <label
            htmlFor={`${mode}-date`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            {mode === 'lost' ? 'Lost Date' : 'Found Date'}{' '}
            <span className="text-red-700">*</span>
          </label>
          <input
            id={`${mode}-date`}
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
        </div>

        <div>
          <label
            htmlFor={`${mode}-time`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            {mode === 'lost' ? 'Lost Time' : 'Found Time'}{' '}
            <span className="text-red-700">*</span>
          </label>
          <input
            id={`${mode}-time`}
            type="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
        </div>

        <div className="sm:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label
              htmlFor={`${mode}-description`}
              className="block text-sm font-semibold text-[#111111]"
            >
              Description <span className="text-red-700">*</span>
              {renderProvenanceBadge('description')}
            </label>
            {speechSupported && (
              <button
                type="button"
                onClick={handleVoiceDictation}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                  isDictating
                    ? 'border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                    : 'border-[#C9BFA9] bg-[#FAF7F0] text-[#111111] hover:bg-[#EAE2D3]'
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden={true} />
                <span>{isDictating ? 'Stop Listening' : 'Dictate Description'}</span>
              </button>
            )}
          </div>
          <textarea
            id={`${mode}-description`}
            required
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              markCorrected('description');
            }}
            placeholder="Describe appearance, condition, and distinguishing features."
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
          {voiceNote && <p className="text-xs text-amber-800 mt-1">{voiceNote}</p>}
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor={`${mode}-characteristics`}
            className="block text-sm font-semibold text-[#111111] mb-1"
          >
            Distinctive Identifying Details (comma-separated)
            {renderProvenanceBadge('distinctiveCharacteristics')}
          </label>
          <input
            id={`${mode}-characteristics`}
            type="text"
            value={characteristicsText}
            onChange={(e) => {
              setCharacteristicsText(e.target.value);
              markCorrected('distinctiveCharacteristics');
            }}
            placeholder="e.g., scuff on right corner, matte finish, blue strap"
            className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
          />
        </div>

        {mode === 'lost' ? (
          <div className="sm:col-span-2">
            <label
              htmlFor="lost-private-info"
              className="block text-sm font-semibold text-[#111111] mb-1"
            >
              Private Ownership Note (Optional)
            </label>
            <textarea
              id="lost-private-info"
              rows={2}
              value={privateOwnershipInfo}
              onChange={(e) => setPrivateOwnershipInfo(e.target.value)}
              placeholder="e.g., Initials R.K. written inside lid (never include passwords, PINs, or ID numbers)"
              className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
            />
          </div>
        ) : (
          <>
            <div className="sm:col-span-2">
              <label
                htmlFor="found-private-evidence"
                className="block text-sm font-semibold text-[#111111] mb-1"
              >
                Private Distinguishing Evidence <span className="text-red-700">*</span>
              </label>
              <textarea
                id="found-private-evidence"
                required
                rows={2}
                value={privateDistinguishingEvidence}
                onChange={(e) => setPrivateDistinguishingEvidence(e.target.value)}
                placeholder="Detail only the true owner would know (kept hidden from public match cards; Gemini generates non-leading questions from this)."
                className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="found-handover-location"
                className="block text-sm font-semibold text-[#111111] mb-1"
              >
                Preferred Safe Handover Location <span className="text-red-700">*</span>
              </label>
              <input
                id="found-handover-location"
                type="text"
                required
                value={suggestedHandoverLocation}
                onChange={(e) => setSuggestedHandoverLocation(e.target.value)}
                className="w-full rounded-lg border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
              />
            </div>
          </>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden={true} />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isSubmitting || isAnalyzingImage}
          className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-6 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#2A2620] disabled:opacity-60 transition-all duration-200"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden={true} />
          ) : (
            <Search className="h-4 w-4" aria-hidden={true} />
          )}
          <span>
            {isSubmitting
              ? 'Running Drishti AI Detective...'
              : mode === 'lost'
                ? 'Start AI Search'
                : 'Submit Found Item and Find Owner'}
          </span>
        </button>
      </div>
    </form>
  );
}
