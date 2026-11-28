import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Minus, Plus, RotateCcw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { COMPLAINT_TYPES, type PublicMapComplaint } from '../types/complaint.ts';
import {
  findNearbyComplaints,
  getCategoryVisualStyle,
} from '../utils/complaints.ts';
import { StatusIndicator } from './StatusIndicator.tsx';

interface ComplaintMapViewProps {
  onTrackComplaint: (complaintNumber: string) => void;
  refreshTrigger?: number;
}

const DEFAULT_CENTER: [number, number] = [26.848, 80.946];

const MAP_LEGEND_ITEMS = [
  { type: 'No Water Supply', label: 'Water Shortage / No Supply' },
  { type: 'Pipeline Leakage', label: 'Pipeline Leakage' },
  { type: 'Low Water Pressure', label: 'Low Water Pressure' },
  { type: 'Irregular Water Supply', label: 'Irregular Water Supply' },
  { type: 'Contaminated Water', label: 'Contaminated Water' },
] as const;

function createCategoryMarkerIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'gw-map-marker',
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 2px 5px rgba(15,23,42,0.35);"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function buildSafePopupElement(
  item: PublicMapComplaint,
  onTrack: (complaintNumber: string) => void,
): HTMLElement {
  const root = document.createElement('div');
  root.style.minWidth = '210px';
  root.style.fontFamily = 'Public Sans, system-ui, sans-serif';

  const idEl = document.createElement('div');
  idEl.style.fontFamily = 'JetBrains Mono, monospace';
  idEl.style.fontWeight = '700';
  idEl.style.fontSize = '12px';
  idEl.style.color = '#0f172a';
  idEl.textContent = item.complaint_number;
  root.appendChild(idEl);

  const metaEl = document.createElement('div');
  metaEl.style.fontSize = '12px';
  metaEl.style.color = '#475569';
  metaEl.style.marginTop = '3px';
  metaEl.textContent = `${item.village} · ${item.complaint_type}`;
  root.appendChild(metaEl);

  const statusEl = document.createElement('div');
  statusEl.style.fontSize = '12px';
  statusEl.style.fontWeight = '600';
  statusEl.style.color = '#075985';
  statusEl.style.marginTop = '6px';
  statusEl.textContent = `Status: ${item.status}`;
  root.appendChild(statusEl);

  if (item.address) {
    const addrEl = document.createElement('div');
    addrEl.style.fontSize = '11px';
    addrEl.style.color = '#64748b';
    addrEl.style.marginTop = '4px';
    addrEl.textContent = item.address;
    root.appendChild(addrEl);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Track Complaint';
  btn.style.marginTop = '8px';
  btn.style.width = '100%';
  btn.style.padding = '6px 10px';
  btn.style.borderRadius = '5px';
  btn.style.border = 'none';
  btn.style.background = '#075985';
  btn.style.color = '#ffffff';
  btn.style.fontSize = '12px';
  btn.style.fontWeight = '600';
  btn.style.cursor = 'pointer';
  btn.addEventListener('click', () => onTrack(item.complaint_number));
  root.appendChild(btn);

  return root;
}

export function ComplaintMapView({
  onTrackComplaint,
  refreshTrigger = 0,
}: ComplaintMapViewProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const nearbyCircleRef = useRef<L.Circle | null>(null);

  const [complaints, setComplaints] = useState<PublicMapComplaint[]>([]);
  const [dataMode, setDataMode] = useState<'supabase' | 'preview'>('preview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [villageQuery, setVillageQuery] = useState('');

  const [nearbyOrigin, setNearbyOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(5);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);

  const loadMapComplaints = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/complaints/map');
      const data = (await res.json()) as {
        complaints?: PublicMapComplaint[];
        mode?: 'supabase' | 'preview';
        error?: string;
      };
      if (!res.ok || !data.complaints) {
        setError(data.error || 'Failed to load water complaint map.');
        return;
      }
      setComplaints(data.complaints);
      setDataMode(data.mode || 'preview');
    } catch {
      setError('Network error while loading map locations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMapComplaints();
  }, [loadMapComplaints, refreshTrigger]);

  const filteredComplaints = useMemo(() => {
    const q = villageQuery.trim().toLowerCase();
    return complaints.filter((item) => {
      if (categoryFilter !== 'All' && item.complaint_type !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'All' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.village.toLowerCase().includes(q) ||
        item.complaint_number.toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q)
      );
    });
  }, [complaints, categoryFilter, statusFilter, villageQuery]);

  const nearbyComplaints = useMemo(() => {
    if (!nearbyOrigin) return [];
    return findNearbyComplaints(
      filteredComplaints,
      nearbyOrigin.lat,
      nearbyOrigin.lng,
      nearbyRadiusKm,
    );
  }, [filteredComplaints, nearbyOrigin, nearbyRadiusKm]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 12,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      nearbyCircleRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markerByIdRef.current.clear();

    for (const item of filteredComplaints) {
      const style = getCategoryVisualStyle(item.complaint_type);
      const marker = L.marker([item.latitude, item.longitude], {
        icon: createCategoryMarkerIcon(style.color),
      });
      marker.bindPopup(() => buildSafePopupElement(item, onTrackComplaint));
      marker.addTo(layer);
      markerByIdRef.current.set(item.id, marker);
    }

    if (filteredComplaints.length > 0 && !nearbyOrigin) {
      const bounds = L.latLngBounds(
        filteredComplaints.map((item) => [item.latitude, item.longitude] as [number, number]),
      );
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
      }
    }
  }, [filteredComplaints, nearbyOrigin, onTrackComplaint]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (nearbyCircleRef.current) {
      nearbyCircleRef.current.remove();
      nearbyCircleRef.current = null;
    }

    if (nearbyOrigin) {
      nearbyCircleRef.current = L.circle([nearbyOrigin.lat, nearbyOrigin.lng], {
        radius: nearbyRadiusKm * 1000,
        color: '#075985',
        fillColor: '#0284C7',
        fillOpacity: 0.08,
        weight: 1.5,
      }).addTo(map);
    }
  }, [nearbyOrigin, nearbyRadiusKm]);

  const handleVillageSearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = villageQuery.trim();
    if (!q) return;

    const firstMatch = filteredComplaints[0];
    if (firstMatch && mapRef.current) {
      mapRef.current.setView([firstMatch.latitude, firstMatch.longitude], 14);
      return;
    }

    try {
      const res = await fetch(`/api/geocode/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return;
      const data = (await res.json()) as {
        results?: Array<{ lat: number; lng: number }>;
      };
      const hit = data.results?.[0];
      if (hit && mapRef.current) {
        mapRef.current.setView([hit.lat, hit.lng], 13);
      }
    } catch {
      // Ignore geocode network errors
    }
  };

  const handleFindNearbyFromGps = () => {
    if (!navigator.geolocation) {
      const center = mapRef.current?.getCenter();
      if (center) {
        setNearbyOrigin({ lat: center.lat, lng: center.lng });
        setGpsFeedback('Using current map center for nearby water problems.');
      }
      return;
    }

    setGpsFeedback('Requesting GPS for nearby search...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setNearbyOrigin(coords);
        setGpsFeedback('Showing complaints near your GPS location.');
        mapRef.current?.setView([coords.lat, coords.lng], 13);
      },
      () => {
        const center = mapRef.current?.getCenter() || {
          lat: DEFAULT_CENTER[0],
          lng: DEFAULT_CENTER[1],
        };
        setNearbyOrigin({ lat: center.lat, lng: center.lng });
        setGpsFeedback('GPS unavailable — showing complaints near map center.');
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleUseMapCenterNearby = () => {
    const center = mapRef.current?.getCenter() || {
      lat: DEFAULT_CENTER[0],
      lng: DEFAULT_CENTER[1],
    };
    setNearbyOrigin({ lat: center.lat, lng: center.lng });
    setGpsFeedback('Showing complaints near current map center.');
  };

  const handleResetView = () => {
    setNearbyOrigin(null);
    setGpsFeedback(null);
    setVillageQuery('');
    setCategoryFilter('All');
    setStatusFilter('All');
    mapRef.current?.setView(DEFAULT_CENTER, 12);
  };

  const focusComplaintPin = (item: PublicMapComplaint) => {
    mapRef.current?.setView([item.latitude, item.longitude], 15);
    markerByIdRef.current.get(item.id)?.openPopup();
  };

  return (
    <section aria-labelledby="map-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-xs font-medium text-sky-800">
            OpenStreetMap Live Spatial View ·{' '}
            {dataMode === 'supabase' ? 'Supabase public.complaints' : 'Preview Store'}
          </p>
          <h1
            id="map-heading"
            className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
          >
            District Water Complaint Map
          </h1>
          <p className="text-sm text-slate-600">
            Explore authorized water supply grievances by location and category. Resident names
            and phone numbers are never displayed on public maps.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetView}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Map View</span>
        </button>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={handleVillageSearchSubmit} className="flex flex-1 gap-2 sm:max-w-md">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search village or complaint ID on map"
                value={villageQuery}
                onChange={(e) => setVillageQuery(e.target.value)}
                placeholder="Search village, address, or complaint ID..."
                className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-700 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Find Village
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter map by complaint category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
            >
              <option value="All">All Complaint Types</option>
              {COMPLAINT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter map by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-sky-700 focus:outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Assigned">Assigned</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>
        </div>

        {/* Category Color Legend */}
        <div
          aria-label="Map marker legend"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700"
        >
          {MAP_LEGEND_ITEMS.map((item) => {
            const style = getCategoryVisualStyle(item.type);
            return (
              <div key={item.type} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-3 w-3 rounded-full border border-white shadow-xs"
                  style={{ backgroundColor: style.color }}
                />
                <span>{item.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* Map + Nearby Side Panel */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Leaflet OpenStreetMap Canvas */}
        <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-white lg:col-span-8">
          <div
            ref={mapContainerRef}
            data-testid="public-complaints-map"
            className="h-[420px] w-full sm:h-[520px] z-0"
            aria-label="OpenStreetMap displaying authorized water complaints"
          />

          <div className="absolute right-3 top-3 z-[400] flex flex-col overflow-hidden rounded-md border border-slate-200 bg-white">
            <button
              type="button"
              aria-label="Zoom in map"
              onClick={() => mapRef.current?.zoomIn()}
              className="flex h-9 w-9 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Zoom out map"
              onClick={() => mapRef.current?.zoomOut()}
              className="flex h-9 w-9 items-center justify-center text-slate-700 hover:bg-slate-50"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Nearby & Filtered List */}
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-4">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Nearby Water Problems
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Locate active water disruptions around your GPS position or current map center.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleFindNearbyFromGps}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-sky-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-900 whitespace-nowrap shrink-0"
              >
                <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Near My GPS</span>
              </button>

              <button
                type="button"
                onClick={handleUseMapCenterNearby}
                className="inline-flex min-h-[36px] items-center rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                Near Map Center
              </button>

              <select
                aria-label="Nearby search radius"
                value={nearbyRadiusKm}
                onChange={(e) => setNearbyRadiusKm(Number(e.target.value))}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
              >
                <option value={2}>2 km</option>
                <option value={5}>5 km</option>
                <option value={10}>10 km</option>
                <option value={25}>25 km</option>
              </select>
            </div>

            {gpsFeedback && (
              <p className="mt-2 text-xs text-sky-800" aria-live="polite">
                {gpsFeedback}
              </p>
            )}
          </div>

          <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
            {loading ? (
              <div className="space-y-2">
                <div className="h-14 animate-pulse rounded bg-slate-100" />
                <div className="h-14 animate-pulse rounded bg-slate-100" />
              </div>
            ) : nearbyOrigin ? (
              nearbyComplaints.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  No complaints found within {nearbyRadiusKm} km of selected point.
                </p>
              ) : (
                nearbyComplaints.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-slate-200 p-3 text-xs hover:border-sky-300"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {item.complaint_number}
                      </span>
                      <span className="font-mono text-sky-800 tabular-nums">
                        {item.distanceKm.toFixed(2)} km
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">
                      {item.village} · {item.complaint_type}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <StatusIndicator status={item.status} />
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => focusComplaintPin(item)}
                          className="font-medium text-sky-800 hover:underline"
                        >
                          Focus Pin
                        </button>
                        <button
                          type="button"
                          onClick={() => onTrackComplaint(item.complaint_number)}
                          className="font-medium text-slate-700 hover:text-slate-900 hover:underline"
                        >
                          Track Status
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )
            ) : filteredComplaints.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No mapped complaints match the selected filters.
              </p>
            ) : (
              filteredComplaints.map((item) => (
                <div
                  key={item.id}
                  className="rounded-md border border-slate-200 p-3 text-xs hover:border-sky-300"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {item.complaint_number}
                    </span>
                    <StatusIndicator status={item.status} />
                  </div>
                  <p className="mt-1 text-slate-600">
                    {item.village} · {item.complaint_type}
                  </p>
                  {item.address && (
                    <p className="mt-0.5 truncate text-slate-500">{item.address}</p>
                  )}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => focusComplaintPin(item)}
                      className="font-medium text-sky-800 hover:underline"
                    >
                      Focus Pin
                    </button>
                    <button
                      type="button"
                      onClick={() => onTrackComplaint(item.complaint_number)}
                      className="font-medium text-slate-700 hover:text-slate-900 hover:underline"
                    >
                      Track Status
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
