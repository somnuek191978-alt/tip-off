import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Crosshair, ExternalLink, Layers, MapPin, Search, Share2 } from 'lucide-react';
import { buildGoogleMapsUrl } from '../lib/lineUtils';
import type { CaseRecord, LocationInfo, RiskLevel } from '../types';
import { CATEGORY_LABELS, RISK_LABELS } from '../types';

const DEFAULT_CENTER = { lat: 13.7367, lng: 100.5232 }; // Bangkok metro
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

interface PlaceLike {
  location?: { lat: () => number; lng: () => number } | null;
  formattedAddress?: string;
  displayName?: string;
  fetchFields: (opts: { fields: string[] }) => Promise<void>;
}

interface AutocompleteSuggestionLike {
  placePrediction?: {
    placeId?: string;
    text: { text: string };
    toPlace: () => PlaceLike;
  };
}

function useAutocompleteSuggestions(inputString: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<unknown>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestionLike[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib) return;
    if (trimmed.length < 2) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib as unknown as {
        AutocompleteSessionToken: new () => unknown;
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: (req: Record<string, unknown>) => Promise<{
            suggestions?: AutocompleteSuggestionLike[];
          }>;
        };
      };
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        language: 'th',
        region: 'TH',
        includedRegionCodes: ['th'],
        sessionToken: sessionTokenRef.current,
      })
        .then((res: { suggestions?: AutocompleteSuggestionLike[] }) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          setError(err instanceof Error ? err : new Error(String(err)));
          if (String(err).includes('RESOURCE_EXHAUSTED') || String(err).includes('429')) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) lastFetchedKeyRef.current = null;
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setError(null);
    setIsLoading(false);
  }, []);

  return { suggestions, isLoading, error, retry, resetSession };
}

function PlacesSearchBar({
  onSelect,
}: {
  onSelect: (loc: { lat: number; lng: number; address: string }) => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState('');
  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(query);

  const handleChoose = async (suggestion: AutocompleteSuggestionLike) => {
    if (!placesLib || !suggestion.placePrediction) return;
    const place = suggestion.placePrediction.toPlace();
    try {
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'viewport'] });
      if (place.location) {
        const lat = place.location.lat();
        const lng = place.location.lng();
        const address = place.formattedAddress || place.displayName || query;
        map?.panTo({ lat, lng });
        map?.setZoom(16);
        onSelect({ lat, lng, address });
      }
      setQuery('');
      resetSession();
    } catch (err) {
      console.error('Place detail fetch failed:', err);
      if (String(err).includes('RESOURCE_EXHAUSTED') || String(err).includes('429')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
    }
  };

  return (
    <div className="relative w-full max-w-sm">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ค้นหาสถานที่ ถนน หรือเขตในประเทศไทย..."
          className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm text-[#0F172A] shadow-sm focus:border-[#1E3A8A] focus:outline-none"
        />
      </div>
      {(suggestions.length > 0 || error || isLoading) && query.trim().length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-white shadow-lg">
          {isLoading && (
            <div className="px-3 py-2 text-xs text-[#64748B]">กำลังค้นหาสถานที่...</div>
          )}
          {error && (
            <div className="flex items-center justify-between px-3 py-2 text-xs text-[#B91C1C]">
              <span>ไม่สามารถค้นหาสถานที่ได้</span>
              <button type="button" onClick={retry} className="font-medium underline">
                ลองใหม่
              </button>
            </div>
          )}
          {suggestions.map((s) => {
            const pred = s.placePrediction;
            if (!pred) return null;
            return (
              <button
                key={pred.placeId || pred.text.text}
                type="button"
                onClick={() => void handleChoose(s)}
                className="flex w-full items-start gap-2 border-b border-[#F1F5F9] px-3 py-2.5 text-left text-xs text-[#0F172A] last:border-b-0 hover:bg-[#F8FAFC]"
              >
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                <span>{pred.text.text}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CaseMarkerItem({
  record,
  isSelected,
  onSelect,
  onShareLine,
}: {
  record: CaseRecord;
  isSelected: boolean;
  onSelect: (record: CaseRecord) => void;
  onShareLine?: (record: CaseRecord) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  if (!record.location) return null;

  const pinColor: Record<RiskLevel, { bg: string; border: string }> = {
    high: { bg: '#B91C1C', border: '#7F1D1D' },
    medium: { bg: '#B45309', border: '#78350F' },
    low: { bg: '#15803D', border: '#14532D' },
  };
  const colors = pinColor[record.riskLevel];

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: record.location.lat, lng: record.location.lng }}
        onClick={() => onSelect(record)}
        title={`${record.caseCode} - ${record.title}`}
        zIndex={isSelected ? 20 : 1}
      >
        <Pin
          background={colors.bg}
          borderColor={colors.border}
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1}
        />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={290}
          onCloseClick={() => onSelect({ ...record, id: '' })}
        >
          <div className="p-1 font-sans text-[#0F172A]">
            <p className="font-mono text-[11px] font-semibold text-[#1E3A8A] tabular-nums">
              {record.caseCode} · {RISK_LABELS[record.riskLevel]}
            </p>
            <p className="mt-1 text-sm font-semibold leading-snug">{record.title}</p>
            <p className="mt-1 text-xs text-[#475569]">
              {CATEGORY_LABELS[record.category]} · {record.location.address}
            </p>
            <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
              {record.location.lat.toFixed(6)}, {record.location.lng.toFixed(6)}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <a
                href={buildGoogleMapsUrl(record.location.lat, record.location.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] px-2 py-1 text-[11px] font-medium text-[#1E3A8A] hover:bg-slate-50"
              >
                นำทาง
                <ExternalLink className="h-3 w-3" />
              </a>
              {onShareLine && (
                <button
                  type="button"
                  onClick={() => onShareLine(record)}
                  className="inline-flex items-center gap-1 rounded bg-[#06C755] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#05A848]"
                >
                  <Share2 className="h-3 w-3" />
                  ส่งเข้า LINE
                </button>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface GoogleMapCanvasProps {
  mode: 'picker' | 'explorer';
  heightClass?: string;
  cases?: CaseRecord[];
  selectedCaseId?: string | null;
  onSelectCase?: (record: CaseRecord | null) => void;
  onShareLine?: (record: CaseRecord) => void;
  pickedLocation?: LocationInfo | null;
  onPickLocation?: (loc: LocationInfo) => void;
}

export function GoogleMapCanvas({
  mode,
  heightClass = 'h-[480px]',
  cases = [],
  selectedCaseId = null,
  onSelectCase,
  onShareLine,
  pickedLocation = null,
  onPickLocation,
}: GoogleMapCanvasProps) {
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number } | null>(null);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS');
      return;
    }
    setGpsStatus('กำลังขอสิทธิ์ดึงตำแหน่งปัจจุบัน...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setGpsStatus(`ดึงพิกัดสำเร็จ (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
        setPanTarget({ lat, lng });
        if (onPickLocation) {
          onPickLocation({
            lat,
            lng,
            address: pickedLocation?.address || `พิกัด GPS ปัจจุบัน (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
            landmark: pickedLocation?.landmark || '',
          });
        }
      },
      () => {
        setGpsStatus('ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้ กรุณาปักหมุดบนแผนที่หรือกรอกพิกัดเอง');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  if (!MAPS_API_KEY) {
    return (
      <div
        className={`flex ${heightClass} flex-col items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-6 text-center`}
      >
        <MapPin className="h-8 w-8 text-[#94A3B8]" />
        <p className="mt-3 text-sm font-semibold text-[#0F172A]">ยังไม่ได้โหลดคีย์ Google Maps</p>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
          คุณยังสามารถกรอกค่าละติจูด/ลองจิจูด กดปุ่มดึงพิกัด GPS และเปิดลิงก์ Google Maps หรือส่งเข้า LINE ได้ตามปกติ
        </p>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#1E3A8A] hover:bg-slate-50"
        >
          <Crosshair className="h-4 w-4" />
          ดึงพิกัด GPS ปัจจุบัน
        </button>
        {gpsStatus && <p className="mt-2 text-xs text-[#475569]">{gpsStatus}</p>}
      </div>
    );
  }

  const initialCenter =
    pickedLocation
      ? { lat: pickedLocation.lat, lng: pickedLocation.lng }
      : cases.find((c) => c.location)?.location
        ? {
            lat: cases.find((c) => c.location)!.location!.lat,
            lng: cases.find((c) => c.location)!.location!.lng,
          }
        : DEFAULT_CENTER;

  return (
    <APIProvider apiKey={MAPS_API_KEY} language="th" region="TH" libraries={['marker', 'places']}>
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        {/* Map toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
          <PlacesSearchBar
            onSelect={(loc) => {
              setPanTarget({ lat: loc.lat, lng: loc.lng });
              if (mode === 'picker' && onPickLocation) {
                onPickLocation({
                  lat: Number(loc.lat.toFixed(6)),
                  lng: Number(loc.lng.toFixed(6)),
                  address: loc.address,
                  landmark: pickedLocation?.landmark || '',
                });
              }
            }}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#1E3A8A]" />
              พิกัดฉัน
            </button>
            <button
              type="button"
              onClick={() => setMapTypeId((m) => (m === 'roadmap' ? 'hybrid' : 'roadmap'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Layers className="h-3.5 w-3.5 text-[#475569]" />
              {mapTypeId === 'roadmap' ? 'ดาวเทียม' : 'แผนที่ถนน'}
            </button>
          </div>
        </div>

        {/* Actual Map viewport */}
        <div className={`relative w-full ${heightClass}`}>
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultZoom={mode === 'picker' ? 14 : 11}
            defaultCenter={initialCenter}
            mapTypeId={mapTypeId}
            gestureHandling="greedy"
            disableDefaultUI={false}
            streetViewControl={true}
            fullscreenControl={true}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(ev) => {
              if (mode === 'picker' && onPickLocation && ev.detail.latLng) {
                const lat = Number(ev.detail.latLng.lat.toFixed(6));
                const lng = Number(ev.detail.latLng.lng.toFixed(6));
                onPickLocation({
                  lat,
                  lng,
                  address: pickedLocation?.address || `พิกัดปักหมุด (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
                  landmark: pickedLocation?.landmark || '',
                });
              }
            }}
          >
            <MapPanController target={panTarget} />

            {mode === 'picker' && pickedLocation && (
              <AdvancedMarker
                position={{ lat: pickedLocation.lat, lng: pickedLocation.lng }}
                title="พิกัดจุดเกิดเหตุที่เลือก"
              >
                <Pin background="#1E3A8A" borderColor="#172554" glyphColor="#FFFFFF" scale={1.2} />
              </AdvancedMarker>
            )}

            {mode === 'explorer' &&
              cases.map((record) =>
                record.location ? (
                  <CaseMarkerItem
                    key={record.id}
                    record={record}
                    isSelected={selectedCaseId === record.id}
                    onSelect={(r) => onSelectCase?.(r.id ? r : null)}
                    onShareLine={onShareLine}
                  />
                ) : null
              )}
          </GoogleMap>
        </div>

        {(gpsStatus || mode === 'picker') && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-xs text-[#475569]">
            <span>
              {gpsStatus ||
                (mode === 'picker'
                  ? 'คลิกบนแผนที่ Google Maps หรือค้นหาสถานที่ด้านบนเพื่อปักหมุดพิกัดจริง'
                  : '')}
            </span>
            {pickedLocation && (
              <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                {pickedLocation.lat.toFixed(6)}, {pickedLocation.lng.toFixed(6)}
              </span>
            )}
          </div>
        )}
      </div>
    </APIProvider>
  );
}

function MapPanController({ target }: { target: { lat: number; lng: number } | null }) {
  const map = useMap();
  const lastPanRef = useRef<string>('');
  useEffect(() => {
    if (!map || !target) return;
    const key = `${target.lat},${target.lng}`;
    if (lastPanRef.current === key) return;
    lastPanRef.current = key;
    map.panTo(target);
    map.setZoom(15);
  }, [map, target]);
  return null;
}
