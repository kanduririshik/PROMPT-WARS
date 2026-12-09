'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Trash2,
} from 'lucide-react';
import type { GeoCoordinates } from '@/types/drishti';

const DynamicLeafletMap = dynamic(
  () => import('./LeafletMapClient').then((m) => m.LeafletMapClient),
  {
    ssr: false,
    loading: () => (
      <div className="h-56 w-full rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-600">
        Loading free OpenStreetMap...
      </div>
    ),
  }
);

interface LocationPickerProps {
  idPrefix: string;
  label: string;
  locationText: string;
  onLocationTextChange: (val: string) => void;
  coordinates: GeoCoordinates | null;
  onCoordinatesChange: (coords: GeoCoordinates | null) => void;
  placeholder?: string;
}

export function LocationPicker({
  idPrefix,
  label,
  locationText,
  onLocationTextChange,
  coordinates,
  onCoordinatesChange,
  placeholder = 'e.g., Campus Library, Bhongir, Main Gate',
}: LocationPickerProps) {
  const [locating, setLocating] = useState(false);
  const [liveTracking, setLiveTracking] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const stopWatch = () => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setLiveTracking(false);
  };

  useEffect(() => {
    return () => {
      if (
        watchIdRef.current !== null &&
        typeof navigator !== 'undefined' &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const handleDetectLiveLocation = () => {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError(
        'Browser geolocation is unavailable. Enter a place name and click Locate on Map.'
      );
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextCoords: GeoCoordinates = {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          capturedAt: new Date().toISOString(),
        };
        onCoordinatesChange(nextCoords);

        // Attempt free OpenStreetMap Nominatim reverse lookup for readable place name
        if (!locationText.trim()) {
          try {
            const resp = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${nextCoords.latitude}&lon=${nextCoords.longitude}`,
              { headers: { Accept: 'application/json' } }
            );
            if (resp.ok) {
              const data = await resp.json();
              const place =
                data?.address?.suburb ||
                data?.address?.city ||
                data?.address?.town ||
                data?.display_name;
              if (typeof place === 'string' && place.trim()) {
                onLocationTextChange(place.split(',').slice(0, 2).join(', ').trim());
              } else {
                onLocationTextChange(
                  `Live GPS (${nextCoords.latitude}, ${nextCoords.longitude})`
                );
              }
            }
          } catch {
            onLocationTextChange(
              `Live GPS (${nextCoords.latitude}, ${nextCoords.longitude})`
            );
          }
        }
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError(
            'Location permission was denied. You can enter a place name manually and click Locate on Map.'
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGeoError(
            'GPS position is unavailable. Enter a place name and click Locate on Map.'
          );
        } else {
          setGeoError(
            'Location request timed out. Try again or locate your place name on the map.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 }
    );
  };

  const handleToggleLiveTracking = () => {
    setGeoError(null);
    if (liveTracking) {
      stopWatch();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Live GPS tracking is unavailable in this browser.');
      return;
    }
    setLiveTracking(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        onCoordinatesChange({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          capturedAt: new Date().toISOString(),
        });
      },
      () => {
        stopWatch();
        setGeoError('Unable to maintain live location tracking.');
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
  };

  const handleLocatePlaceOnFreeMap = async () => {
    setGeoError(null);
    const query = locationText.trim();
    if (query.length < 2) {
      setGeoError('Enter a location name (at least 2 characters) to search on OpenStreetMap.');
      return;
    }

    setSearchingPlace(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!resp.ok) {
        throw new Error('Map lookup unavailable.');
      }
      const results = (await resp.json()) as Array<{
        lat: string;
        lon: string;
        display_name: string;
      }>;
      const first = results[0];
      if (!first) {
        setGeoError(
          `Could not find "${query}" on OpenStreetMap. Try a nearby landmark or click Detect Live Location.`
        );
        return;
      }
      onCoordinatesChange({
        latitude: Number(parseFloat(first.lat).toFixed(6)),
        longitude: Number(parseFloat(first.lon).toFixed(6)),
        accuracyMeters: 50,
        capturedAt: new Date().toISOString(),
      });
    } catch {
      setGeoError('Unable to query OpenStreetMap right now; text location is still saved.');
    } finally {
      setSearchingPlace(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={`${idPrefix}-location`}
          className="block text-sm font-semibold text-[#111111]"
        >
          {label} <span className="text-red-700">*</span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={locating}
            onClick={handleDetectLiveLocation}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-1.5 text-xs font-semibold text-[#F3EEE3] hover:bg-[#2A2620] disabled:opacity-60 transition-colors"
          >
            {locating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
            ) : (
              <MapPin className="h-3.5 w-3.5" aria-hidden={true} />
            )}
            <span>{locating ? 'Detecting Live Location...' : 'Detect Live Location'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleLiveTracking}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              liveTracking
                ? 'border-[#111111] bg-[#111111] text-[#F3EEE3]'
                : 'border-[#C9BFA9] bg-[#FAF7F0] text-[#111111] hover:bg-[#EAE2D3]'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden={true} />
            <span>{liveTracking ? 'Stop Live Tracking' : 'Live GPS Track'}</span>
          </button>

          {coordinates && (
            <button
              type="button"
              onClick={() => {
                stopWatch();
                onCoordinatesChange(null);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#C9BFA9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111111] hover:bg-[#EAE2D3]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden={true} />
              Clear Map Pin
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id={`${idPrefix}-location`}
          type="text"
          required
          value={locationText}
          onChange={(e) => onLocationTextChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 rounded-xl border border-[#C9BFA9] bg-white px-3 py-2 text-sm text-[#111111]"
        />
        <button
          type="button"
          disabled={searchingPlace}
          onClick={() => void handleLocatePlaceOnFreeMap()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C9BFA9] bg-[#FAF7F0] px-3.5 py-2 text-xs font-semibold text-[#111111] hover:bg-[#EAE2D3] disabled:opacity-60 shrink-0"
        >
          {searchingPlace ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden={true} />
          ) : (
            <Search className="h-3.5 w-3.5" aria-hidden={true} />
          )}
          <span>Pin on OpenStreetMap</span>
        </button>
      </div>

      {geoError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 p-2.5 text-xs text-amber-950"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden={true} />
          <span>{geoError}</span>
        </div>
      )}

      {coordinates && (
        <div className="rounded-2xl border border-[#D8CFC0] bg-[#FAF7F0] p-3 space-y-2.5 animate-fade-slide-up">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A453C]">
            <span>
              Live Coordinates (OpenStreetMap):{' '}
              <strong className="font-mono text-[#111111]">
                {coordinates.latitude}, {coordinates.longitude}
              </strong>{' '}
              (accuracy ±{coordinates.accuracyMeters} m)
            </span>
            <a
              href={`https://www.openstreetmap.org/?mlat=${coordinates.latitude}&mlon=${coordinates.longitude}#map=17/${coordinates.latitude}/${coordinates.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#111111] hover:underline"
            >
              <span>Open Directions / Map</span>
              <ExternalLink className="h-3 w-3" aria-hidden={true} />
            </a>
          </div>

          <DynamicLeafletMap
            latitude={coordinates.latitude}
            longitude={coordinates.longitude}
            label={locationText || 'Live Item Location'}
            accuracyMeters={coordinates.accuracyMeters}
            onSelectCoordinates={(lat, lng) =>
              onCoordinatesChange({
                latitude: lat,
                longitude: lng,
                accuracyMeters: coordinates.accuracyMeters,
                capturedAt: new Date().toISOString(),
              })
            }
          />
          <p className="text-[11px] text-[#4A453C]">
            Click anywhere on the OpenStreetMap to fine-tune the exact pin.
          </p>
        </div>
      )}
    </div>
  );
}
