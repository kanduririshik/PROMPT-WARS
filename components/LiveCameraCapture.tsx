'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  RefreshCw,
  X,
} from 'lucide-react';

interface LiveCameraCaptureProps {
  onConfirmFile: (file: File) => void;
  onClose: () => void;
}

const VIRTUAL_CAMERA_PATTERN =
  /droidcam|iriun|obs|snap|manycam|virtual|epoccam|ivcam|camo|ndi/i;
const INTEGRATED_CAMERA_PATTERN =
  /integrated|built-in|internal|laptop|webcam|hd camera|hp |dell |lenovo |asus |acer |facetime|usb2\.0/i;

function pickPreferredCamera(devices: MediaDeviceInfo[]): MediaDeviceInfo | null {
  const videoInputs = devices.filter((d) => d.kind === 'videoinput');
  if (videoInputs.length === 0) return null;

  const nonVirtual = videoInputs.filter(
    (d) => !VIRTUAL_CAMERA_PATTERN.test(d.label)
  );
  if (nonVirtual.length > 0) {
    const integrated = nonVirtual.find((d) =>
      INTEGRATED_CAMERA_PATTERN.test(d.label)
    );
    return integrated ?? nonVirtual[0]!;
  }

  return videoInputs[0]!;
}

/**
 * User-initiated live camera capture using navigator.mediaDevices.getUserMedia.
 * Explicitly prioritizes integrated/physical webcams and avoids virtual camera apps like DroidCam.
 */
export function LiveCameraCapture({
  onConfirmFile,
  onClose,
}: LiveCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraReady, setCameraReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const openStreamForDevice = useCallback(
    async (explicitDeviceId?: string) => {
      stopStream();
      setErrorMsg(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setErrorMsg(
          'Live camera API is unavailable in this browser context. Please upload an image file instead.'
        );
        return;
      }

      try {
        let targetDeviceId = explicitDeviceId;
        let activeStream: MediaStream | null = null;

        if (!targetDeviceId) {
          let devices = await navigator.mediaDevices.enumerateDevices();
          let videoInputs = devices.filter((d) => d.kind === 'videoinput');

          const labelsHidden =
            videoInputs.length > 0 && videoInputs.every((d) => !d.label);
          if (labelsHidden) {
            const tempStream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
            devices = await navigator.mediaDevices.enumerateDevices();
            videoInputs = devices.filter((d) => d.kind === 'videoinput');
            const preferredAfterPerm = pickPreferredCamera(videoInputs);
            const currentTrackDeviceId =
              tempStream.getVideoTracks()[0]?.getSettings?.().deviceId;

            if (
              preferredAfterPerm?.deviceId &&
              currentTrackDeviceId === preferredAfterPerm.deviceId
            ) {
              // Reuse the already-open integrated camera stream without tearing it down!
              activeStream = tempStream;
              targetDeviceId = preferredAfterPerm.deviceId;
            } else {
              for (const track of tempStream.getTracks()) track.stop();
              // Allow Windows UVC / laptop camera drivers time to release hardware handle
              await new Promise((r) => setTimeout(r, 220));
              targetDeviceId = preferredAfterPerm?.deviceId;
            }
          } else {
            const preferred = pickPreferredCamera(videoInputs);
            targetDeviceId = preferred?.deviceId;
          }

          setCameras(videoInputs);
          if (targetDeviceId) {
            setSelectedDeviceId(targetDeviceId);
          }
        }

        if (!activeStream) {
          const attemptOpen = async (devId?: string): Promise<MediaStream> => {
            if (!devId) {
              return navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false,
              });
            }
            try {
              return await navigator.mediaDevices.getUserMedia({
                video: { deviceId: { exact: devId } },
                audio: false,
              });
            } catch (firstErr) {
              const errName = firstErr instanceof Error ? firstErr.name : '';
              if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
                throw firstErr;
              }
              // Retry after brief hardware release delay, then soften exact -> ideal -> default
              await new Promise((r) => setTimeout(r, 250));
              try {
                return await navigator.mediaDevices.getUserMedia({
                  video: { deviceId: { ideal: devId } },
                  audio: false,
                });
              } catch {
                return navigator.mediaDevices.getUserMedia({
                  video: true,
                  audio: false,
                });
              }
            }
          };

          activeStream = await attemptOpen(targetDeviceId);
        }

        streamRef.current = activeStream;

        if (videoRef.current) {
          videoRef.current.srcObject = activeStream;
          await videoRef.current.play();
        }
        setCameraReady(true);

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const freshVideoInputs = allDevices.filter((d) => d.kind === 'videoinput');
        setCameras(freshVideoInputs);
        const activeId = activeStream.getVideoTracks()[0]?.getSettings?.().deviceId;
        if (activeId) {
          setSelectedDeviceId(activeId);
        }
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMsg(
            'Camera permission was denied. Please grant browser camera permission or upload an image file instead.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMsg(
            'No camera hardware was detected on this device. Please upload an image file instead.'
          );
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setErrorMsg(
            'Integrated camera is busy or locked by another application (such as Zoom, Teams, Windows Camera, or another tab). Close other camera apps and click Retry Camera, or upload a photograph.'
          );
        } else {
          setErrorMsg(
            `Unable to start integrated camera feed (${name || 'CameraError'}). Click Retry Camera, switch cameras, or upload a photograph from your device.`
          );
        }
      }
    },
    [stopStream]
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void openStreamForDevice(undefined);
    }, 0);
    return () => {
      clearTimeout(id);
      stopStream();
    };
  }, [openStreamForDevice, stopStream]);

  useEffect(() => {
    return () => {
      if (capturedPreviewUrl) {
        URL.revokeObjectURL(capturedPreviewUrl);
      }
    };
  }, [capturedPreviewUrl]);

  const handleCaptureStill = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setErrorMsg('Camera frame not ready yet.');
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setErrorMsg('Unable to capture frame.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setErrorMsg('Failed to encode captured photograph.');
          return;
        }
        stopStream();
        if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
        setCapturedBlob(blob);
        setCapturedPreviewUrl(URL.createObjectURL(blob));
      },
      'image/jpeg',
      0.9
    );
  };

  const handleRetake = () => {
    if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    setCapturedPreviewUrl(null);
    setCapturedBlob(null);
    void openStreamForDevice(selectedDeviceId || undefined);
  };

  const handleConfirm = () => {
    if (!capturedBlob) return;
    stopStream();
    const file = new File([capturedBlob], `drishti-capture-${Date.now()}.jpg`, {
      type: 'image/jpeg',
    });
    onConfirmFile(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Live Camera Capture"
      className="rounded-2xl border border-[#111111]/20 bg-[#FAF7F0] p-4 shadow-md space-y-3 animate-fade-slide-up"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Camera className="h-4 w-4 text-[#111111]" aria-hidden={true} />
          <h3 className="text-sm font-semibold text-[#111111]">
            Integrated Camera Capture
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {cameras.length > 1 && !capturedPreviewUrl && (
            <select
              aria-label="Select camera device"
              value={selectedDeviceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeviceId(nextId);
                void openStreamForDevice(nextId);
              }}
              className="rounded-xl border border-[#C9BFA9] bg-white px-2.5 py-1 text-xs font-medium text-[#111111] max-w-48"
            >
              {cameras.map((cam, idx) => (
                <option key={cam.deviceId || idx} value={cam.deviceId}>
                  {cam.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            aria-label="Close camera"
            className="rounded-lg border border-[#C9BFA9] bg-white p-1 text-[#111111] hover:bg-[#EAE2D3]"
          >
            <X className="h-4 w-4" aria-hidden={true} />
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden={true} />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void openStreamForDevice(selectedDeviceId || undefined)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden={true} />
            Retry Camera
          </button>
        </div>
      ) : capturedPreviewUrl ? (
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={capturedPreviewUrl}
            alt="Captured item preview"
            className="max-h-72 w-full rounded-xl border border-[#D8CFC0] object-contain bg-[#111111]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620]"
            >
              <Check className="h-4 w-4" aria-hidden={true} />
              Confirm &amp; Analyze Photo
            </button>
            <button
              type="button"
              onClick={handleRetake}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-white px-4 py-2 text-sm font-semibold text-[#111111] hover:bg-[#EAE2D3]"
            >
              <RefreshCw className="h-4 w-4" aria-hidden={true} />
              Retake Photo
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-xl border border-[#D8CFC0] bg-[#111111]">
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-72 w-full object-contain"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!cameraReady}
              onClick={handleCaptureStill}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-4 py-2 text-sm font-semibold text-[#F3EEE3] hover:bg-[#2A2620] disabled:opacity-50"
            >
              <Camera className="h-4 w-4" aria-hidden={true} />
              Capture Still Photo
            </button>
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="rounded-xl border border-[#C9BFA9] bg-white px-3.5 py-2 text-sm font-semibold text-[#111111] hover:bg-[#EAE2D3]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
