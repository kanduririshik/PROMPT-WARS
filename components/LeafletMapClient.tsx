'use client';

import React, { useEffect, useRef } from 'react';
import L from 'leaflet';

export interface MapPinPoint {
  latitude: number;
  longitude: number;
  label: string;
  color?: 'emerald' | 'amber' | 'blue';
  accuracyMeters?: number;
}

interface LeafletMapClientProps {
  latitude: number;
  longitude: number;
  label: string;
  accuracyMeters?: number;
  extraPins?: MapPinPoint[];
  onSelectCoordinates?: (lat: number, lng: number) => void;
}

export function LeafletMapClient({
  latitude,
  longitude,
  label,
  accuracyMeters,
  extraPins = [],
  onSelectCoordinates,
}: LeafletMapClientProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!mapRef.current) {
      const map = L.map(container, {
        center: [latitude, longitude],
        zoom: 16,
        scrollWheelZoom: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      if (onSelectCoordinates) {
        map.on('click', (e: L.LeafletMouseEvent) => {
          onSelectCoordinates(
            Number(e.latlng.lat.toFixed(6)),
            Number(e.latlng.lng.toFixed(6))
          );
        });
      }

      layerGroupRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
    }

    const map = mapRef.current;
    const group = layerGroupRef.current!;
    group.clearLayers();

    const allPoints: Array<[number, number]> = [[latitude, longitude]];

    L.circleMarker([latitude, longitude], {
      radius: 9,
      color: '#111111',
      weight: 2.5,
      fillColor: '#111111',
      fillOpacity: 0.9,
    })
      .addTo(group)
      .bindPopup(label);

    if (accuracyMeters && accuracyMeters > 0) {
      L.circle([latitude, longitude], {
        radius: Math.min(accuracyMeters, 500),
        color: '#111111',
        weight: 1,
        fillColor: '#111111',
        fillOpacity: 0.1,
      }).addTo(group);
    }

    for (const pin of extraPins) {
      allPoints.push([pin.latitude, pin.longitude]);
      const fill =
        pin.color === 'amber'
          ? '#d97706'
          : pin.color === 'blue'
            ? '#2563eb'
            : '#10b981';
      L.circleMarker([pin.latitude, pin.longitude], {
        radius: 8,
        color: '#0f172a',
        weight: 2,
        fillColor: fill,
        fillOpacity: 0.9,
      })
        .addTo(group)
        .bindPopup(pin.label);
    }

    if (allPoints.length > 1) {
      map.fitBounds(L.latLngBounds(allPoints), { padding: [36, 36], maxZoom: 16 });
    } else {
      map.setView([latitude, longitude], map.getZoom());
    }
  }, [latitude, longitude, label, accuracyMeters, extraPins, onSelectCoordinates]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="h-56 w-full rounded-xl border border-[#D8CFC0] z-0"
      aria-label={`Interactive OpenStreetMap showing ${label}`}
    />
  );
}
