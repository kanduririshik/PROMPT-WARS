'use client';

import React, { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getDb } from '@/lib/storage/db';
import { subscribeCrossTabEvents } from '@/lib/sync/cross-tab';

interface StoredImagePreviewProps {
  imageId: string | null;
  alt: string;
  className?: string;
  refreshKey?: string;
}

export function StoredImagePreview({
  imageId,
  alt,
  className = 'h-40 w-full object-cover rounded-lg border border-slate-200',
  refreshKey = '',
}: StoredImagePreviewProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!imageId) {
      return;
    }

    let active = true;
    let createdUrl: string | null = null;

    getDb()
      .images.get(imageId)
      .then((record) => {
        if (!active) return;
        if (!record?.blob) {
          setMissing(true);
          return;
        }
        createdUrl = URL.createObjectURL(record.blob);
        setObjectUrl(createdUrl);
        setMissing(false);
      })
      .catch(() => {
        if (active) setMissing(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [imageId, refreshKey, retryTick]);

  useEffect(() => {
    if (!imageId || !missing) return;
    return subscribeCrossTabEvents(() => {
      setRetryTick((t) => t + 1);
    });
  }, [imageId, missing]);

  const effectiveUrl = imageId ? objectUrl : null;
  const effectiveMissing = imageId ? missing : false;

  if (!imageId || effectiveMissing || !effectiveUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-600 p-4 text-center ${className}`}
        aria-label={alt}
      >
        <ImageOff className="h-6 w-6 text-slate-400 mb-1" aria-hidden={true} />
        <span className="text-xs font-medium">
          {imageId ? 'Stored photo unavailable' : 'No photograph attached'}
        </span>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={effectiveUrl} alt={alt} className={className} />
  );
}
