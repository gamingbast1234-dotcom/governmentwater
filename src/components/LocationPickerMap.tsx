import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, MapPin, Minus, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface LocationPickerMapProps {
  latitude: number | null;
  longitude: number | null;
  address: string;
  onChangeLocation: (next: {
    latitude: number | null;
    longitude: number | null;
    address: string;
    villageHint?: string;
  }) => void;
}

const DEFAULT_CENTER: [number, number] = [26.8467, 80.9462];

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'gw-location-pin',
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#075985;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function LocationPickerMap({
  latitude,
  longitude,
  address,
  onChangeLocation,
}: LocationPickerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [gpsStatus, setGpsStatus] = useState<string>('Click anywhere on the map to drop a pin or use device GPS.');
  const [locating, setLocating] = useState(false);

  const reverseGeocodeAndEmit = useCallback(
    async (lat: number, lng: number) => {
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      onChangeLocation({
        latitude: roundedLat,
        longitude: roundedLng,
        address: `${roundedLat.toFixed(5)}, ${roundedLng.toFixed(5)}`,
      });

      try {
        const res = await fetch(
          `/api/geocode/reverse?lat=${encodeURIComponent(roundedLat)}&lng=${encodeURIComponent(roundedLng)}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { address?: string; villageHint?: string };
        onChangeLocation({
          latitude: roundedLat,
          longitude: roundedLng,
          address: data.address || `${roundedLat.toFixed(5)}, ${roundedLng.toFixed(5)}`,
          villageHint: data.villageHint || undefined,
        });
      } catch {
        // Keep coordinate string fallback
      }
    },
    [onChangeLocation],
  );

  const reverseRef = useRef(reverseGeocodeAndEmit);
  reverseRef.current = reverseGeocodeAndEmit;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center:
        latitude !== null && longitude !== null ? [latitude, longitude] : DEFAULT_CENTER,
      zoom: 13,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      void reverseRef.current(event.latlng.lat, event.latlng.lng);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude === null || longitude === null) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    if (!markerRef.current) {
      const marker = L.marker([latitude, longitude], {
        icon: createPinIcon(),
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        void reverseRef.current(pos.lat, pos.lng);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([latitude, longitude]);
    }
  }, [latitude, longitude]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Device GPS is unavailable in this browser. Drop a pin on the map instead.');
      return;
    }
    setLocating(true);
    setGpsStatus('Requesting device GPS location...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setLocating(false);
        setGpsStatus('GPS coordinates captured. Drag the pin to fine-tune if needed.');
        if (mapRef.current) {
          mapRef.current.setView([lat, lng], 15);
        }
        void reverseRef.current(lat, lng);
      },
      (error) => {
        setLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGpsStatus('GPS permission denied. Click on the map to drop a pin manually.');
        } else {
          setGpsStatus('Could not acquire GPS fix. Click on the map to drop a pin manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleClearPin = () => {
    onChangeLocation({ latitude: null, longitude: null, address: '' });
    setGpsStatus('Pin cleared. Click on the map to select a new location.');
  };

  return (
    <div className="space-y-3 border-t border-slate-100 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <MapPin className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <span>Pin Complaint Location (Optional)</span>
          </span>
          <p className="mt-0.5 text-xs text-slate-500" aria-live="polite">
            {gpsStatus}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-700" aria-hidden="true" />
            <span>{locating ? 'Locating...' : 'Use My GPS'}</span>
          </button>

          {latitude !== null && longitude !== null && (
            <button
              type="button"
              onClick={handleClearPin}
              aria-label="Clear selected location pin"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-md border border-slate-200 bg-slate-100">
        <div
          ref={containerRef}
          data-testid="location-picker-map"
          className="h-56 w-full z-0"
          aria-label="Interactive OpenStreetMap for pinning complaint location"
        />

        <div className="absolute right-2.5 top-2.5 z-[400] flex flex-col overflow-hidden rounded-md border border-slate-200 bg-white">
          <button
            type="button"
            aria-label="Zoom in location picker map"
            onClick={() => mapRef.current?.zoomIn()}
            className="flex h-8 w-8 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Zoom out location picker map"
            onClick={() => mapRef.current?.zoomOut()}
            className="flex h-8 w-8 items-center justify-center text-slate-700 hover:bg-slate-50"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-7">
          <label htmlFor="complaint-address" className="block text-xs font-medium text-slate-700">
            Street / Landmark Address
          </label>
          <input
            id="complaint-address"
            type="text"
            value={address}
            onChange={(e) =>
              onChangeLocation({
                latitude,
                longitude,
                address: e.target.value,
              })
            }
            placeholder="Drop a pin or type street / landmark address"
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
          />
        </div>
        <div className="sm:col-span-5">
          <p className="text-xs font-medium text-slate-700">Selected Coordinates</p>
          <p
            data-testid="selected-coordinates"
            className="mt-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 tabular-nums"
          >
            {latitude !== null && longitude !== null
              ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
              : 'No pin selected'}
          </p>
        </div>
      </div>
    </div>
  );
}
