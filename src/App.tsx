import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  DayPlan,
  DistanceInfo,
  HotelPlace,
  ItineraryPlace,
  LatLngLiteral,
  RouteSummary,
  TravelModeType,
  TripState,
} from './types';
import {
  DAY_COLORS,
  serializeLatLng,
  suggestNearestOrder,
} from './utils/hcmcHelpers';
import { fetchOsrmHotelMatrix, fetchOsrmRoute } from './services/osrmRouting';
import type { ResolvedPlaceResult } from './services/osmSearch';
import { PRELOADED_DAYS, PRELOADED_TRIP_STATE } from './data/defaultTrip';
import { BulkPasteDialog } from './components/BulkPasteDialog';
import { ItinerarySidebar } from './components/ItinerarySidebar';
import { TripMap } from './components/TripMap';

const STORAGE_KEY = 'hcmc_trip_planner_v6';

function loadSavedState(): TripState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return PRELOADED_TRIP_STATE;
    const parsed = JSON.parse(raw) as Partial<TripState>;
    return {
      hotel: parsed.hotel ?? null,
      days:
        Array.isArray(parsed.days) && parsed.days.length > 0
          ? parsed.days
          : PRELOADED_DAYS,
      places: Array.isArray(parsed.places) ? parsed.places : [],
      selectedDayId: parsed.selectedDayId ?? 'day-1',
      travelMode: parsed.travelMode === 'WALKING' ? 'WALKING' : 'DRIVING',
      returnToHotel: parsed.returnToHotel ?? true,
    };
  } catch {
    return PRELOADED_TRIP_STATE;
  }
}

export function App() {
  const [trip, setTrip] = useState<TripState>(loadSavedState);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  const [hotelDistances, setHotelDistances] = useState<Record<string, DistanceInfo>>({});
  const [routePath, setRoutePath] = useState<LatLngLiteral[]>([]);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
    } catch {
      // Ignore storage quota errors
    }
  }, [trip]);

  const visiblePlaces = useMemo(() => {
    const filtered =
      trip.selectedDayId === 'all'
        ? trip.places
        : trip.places.filter((p) => p.dayId === trip.selectedDayId);
    return [...filtered].sort((a, b) => a.order - b.order);
  }, [trip.places, trip.selectedDayId]);

  const activeDayPlaces = useMemo(() => {
    if (trip.selectedDayId === 'all' || trip.selectedDayId === 'unassigned') {
      return [];
    }
    return trip.places
      .filter((p) => p.dayId === trip.selectedDayId)
      .sort((a, b) => a.order - b.order);
  }, [trip.places, trip.selectedDayId]);

  // Compute distance & travel time from Hotel to all places via OSRM Table
  const hotelKey = trip.hotel ? serializeLatLng(trip.hotel.location) : '';
  const allPlacesKey = trip.places
    .map((p) => `${p.id}:${serializeLatLng(p.location)}`)
    .join('|');

  useEffect(() => {
    if (!trip.hotel || trip.places.length === 0) {
      setHotelDistances({});
      return;
    }

    const controller = new AbortController();
    fetchOsrmHotelMatrix(
      trip.hotel.location,
      trip.places.map((p) => ({ id: p.id, location: p.location })),
      trip.travelMode,
      controller.signal
    )
      .then((distances) => {
        if (!controller.signal.aborted) {
          setHotelDistances(distances);
        }
      })
      .catch(() => {
        // Abort or fallback already handled
      });

    return () => controller.abort();
  }, [hotelKey, allPlacesKey, trip.travelMode]);

  // Compute active day route via OSRM Route
  const activeRouteKey = useMemo(() => {
    if (activeDayPlaces.length === 0) return '';
    const pts: string[] = [];
    if (trip.hotel) pts.push(`${trip.hotel.name}@${serializeLatLng(trip.hotel.location)}`);
    for (const s of activeDayPlaces) {
      pts.push(`${s.name}@${serializeLatLng(s.location)}`);
    }
    if (trip.hotel && trip.returnToHotel) {
      pts.push(`${trip.hotel.name}@${serializeLatLng(trip.hotel.location)}`);
    }
    return pts.join('->');
  }, [trip.hotel, activeDayPlaces, trip.returnToHotel]);

  useEffect(() => {
    const waypoints: Array<{ label: string; location: LatLngLiteral }> = [];
    if (trip.hotel) {
      waypoints.push({ label: trip.hotel.name, location: trip.hotel.location });
    }
    for (const s of activeDayPlaces) {
      waypoints.push({ label: s.name, location: s.location });
    }
    if (trip.hotel && trip.returnToHotel && activeDayPlaces.length > 0) {
      waypoints.push({
        label: `${trip.hotel.name} (Return)`,
        location: trip.hotel.location,
      });
    }

    if (waypoints.length < 2) {
      setRoutePath([]);
      setRouteSummary(null);
      setRouteError(null);
      setRouteLoading(false);
      return;
    }

    const controller = new AbortController();
    setRouteLoading(true);
    setRouteError(null);

    fetchOsrmRoute(waypoints, trip.travelMode, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setRoutePath(res.path);
        setRouteSummary({
          totalDistanceMeters: res.totalDistanceMeters,
          totalDurationMillis: res.totalDurationMillis,
          legs: res.legs,
          isEstimate: res.isEstimate,
        });
        setRouteLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setRouteLoading(false);
        setRouteError(err instanceof Error ? err.message : 'Route calculation failed.');
      });

    return () => controller.abort();
  }, [activeRouteKey, trip.travelMode]);

  const handleSetHotel = useCallback((hotel: HotelPlace) => {
    setTrip((prev) => ({ ...prev, hotel }));
  }, []);

  const handleClearHotel = useCallback(() => {
    setTrip((prev) => ({ ...prev, hotel: null }));
    setHotelDistances({});
  }, []);

  const handleAddSinglePlace = useCallback((res: ResolvedPlaceResult) => {
    setTrip((prev) => {
      const targetDayId =
        prev.selectedDayId === 'all' ? 'unassigned' : prev.selectedDayId;
      const dayItems = prev.places.filter((p) => p.dayId === targetDayId);
      const nextOrder =
        dayItems.length > 0 ? Math.max(...dayItems.map((p) => p.order)) + 1 : 0;

      const newPlace: ItineraryPlace = {
        id: crypto.randomUUID(),
        placeId: res.placeId,
        name: res.name,
        address: res.address,
        location: res.location,
        googleMapsURI: res.googleMapsURI,
        notes: '',
        dayId: targetDayId,
        order: nextOrder,
      };
      return { ...prev, places: [...prev.places, newPlace] };
    });
  }, []);

  const handleImportBulkPlaces = useCallback(
    (items: Array<ResolvedPlaceResult & { note: string }>, targetDayId: string) => {
      setTrip((prev) => {
        const dayItems = prev.places.filter((p) => p.dayId === targetDayId);
        let nextOrder =
          dayItems.length > 0 ? Math.max(...dayItems.map((p) => p.order)) + 1 : 0;

        const added: ItineraryPlace[] = items.map((res) => ({
          id: crypto.randomUUID(),
          placeId: res.placeId,
          name: res.name,
          address: res.address,
          location: res.location,
          googleMapsURI: res.googleMapsURI,
          notes: res.note,
          dayId: targetDayId,
          order: nextOrder++,
        }));

        return {
          ...prev,
          places: [...prev.places, ...added],
          selectedDayId: targetDayId,
        };
      });
    },
    []
  );

  const handleAddDay = useCallback(() => {
    setTrip((prev) => {
      const num = prev.days.length + 1;
      const nextDay: DayPlan = {
        id: `day-${Date.now()}`,
        label: `Day ${num}`,
        color: DAY_COLORS[(num - 1) % DAY_COLORS.length],
      };
      return {
        ...prev,
        days: [...prev.days, nextDay],
        selectedDayId: nextDay.id,
      };
    });
  }, []);

  const handleMovePlaceDay = useCallback((id: string, targetDayId: string) => {
    setTrip((prev) => {
      const targetItems = prev.places.filter((p) => p.dayId === targetDayId);
      const nextOrder =
        targetItems.length > 0 ? Math.max(...targetItems.map((p) => p.order)) + 1 : 0;
      return {
        ...prev,
        places: prev.places.map((p) =>
          p.id === id ? { ...p, dayId: targetDayId, order: nextOrder } : p
        ),
      };
    });
  }, []);

  const handleMovePlaceOrder = useCallback(
    (id: string, direction: 'up' | 'down') => {
      setTrip((prev) => {
        const target = prev.places.find((p) => p.id === id);
        if (!target) return prev;
        const siblings = prev.places
          .filter((p) => p.dayId === target.dayId)
          .sort((a, b) => a.order - b.order);
        const idx = siblings.findIndex((p) => p.id === id);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return prev;

        const reordered = [...siblings];
        [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];

        const orderById: Record<string, number> = {};
        reordered.forEach((p, i) => {
          orderById[p.id] = i;
        });

        return {
          ...prev,
          places: prev.places.map((p) =>
            p.dayId === target.dayId ? { ...p, order: orderById[p.id] ?? p.order } : p
          ),
        };
      });
    },
    []
  );

  const handleUpdatePlaceNote = useCallback((id: string, notes: string) => {
    setTrip((prev) => ({
      ...prev,
      places: prev.places.map((p) => (p.id === id ? { ...p, notes } : p)),
    }));
  }, []);

  const handleDeletePlace = useCallback((id: string) => {
    setTrip((prev) => ({
      ...prev,
      places: prev.places.filter((p) => p.id !== id),
    }));
    setSelectedPlaceId((curr) => (curr === id ? null : curr));
  }, []);

  const handleAutoOrderDay = useCallback(() => {
    setTrip((prev) => {
      if (prev.selectedDayId === 'all' || prev.selectedDayId === 'unassigned') {
        return prev;
      }
      const dayStops = prev.places
        .filter((p) => p.dayId === prev.selectedDayId)
        .sort((a, b) => a.order - b.order);
      const optimized = suggestNearestOrder(prev.hotel, dayStops);
      const orderById: Record<string, number> = {};
      optimized.forEach((p, i) => {
        orderById[p.id] = i;
      });
      return {
        ...prev,
        places: prev.places.map((p) =>
          p.dayId === prev.selectedDayId
            ? { ...p, order: orderById[p.id] ?? p.order }
            : p
        ),
      };
    });
  }, []);

  const handleExportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(trip, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hcmc-itinerary.json';
    a.click();
    URL.revokeObjectURL(url);
  }, [trip]);

  const handleImportJson = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<TripState>;
        if (!Array.isArray(parsed.places)) return;
        setTrip({
          hotel: parsed.hotel ?? null,
          days:
            Array.isArray(parsed.days) && parsed.days.length > 0
              ? parsed.days
              : PRELOADED_DAYS,
          places: parsed.places,
          selectedDayId: parsed.selectedDayId ?? 'day-1',
          travelMode: parsed.travelMode === 'WALKING' ? 'WALKING' : 'DRIVING',
          returnToHotel: parsed.returnToHotel ?? true,
        });
      } catch {
        // Ignore invalid JSON files
      }
    };
    reader.readAsText(file);
  }, []);

  const handleResetToPreloaded = useCallback(() => {
    setTrip(PRELOADED_TRIP_STATE);
    setSelectedPlaceId(null);
  }, []);

  return (
    <div className="app-shell">
      <ItinerarySidebar
        hotel={trip.hotel}
        days={trip.days}
        visiblePlaces={visiblePlaces}
        allPlaces={trip.places}
        selectedDayId={trip.selectedDayId}
        selectedPlaceId={selectedPlaceId}
        travelMode={trip.travelMode}
        returnToHotel={trip.returnToHotel}
        hotelDistances={hotelDistances}
        routeSummary={routeSummary}
        routeError={routeError}
        routeLoading={routeLoading}
        onSetHotel={handleSetHotel}
        onClearHotel={handleClearHotel}
        onAddSinglePlace={handleAddSinglePlace}
        onOpenBulkPaste={() => setBulkOpen(true)}
        onSelectDay={(selectedDayId) => setTrip((prev) => ({ ...prev, selectedDayId }))}
        onAddDay={handleAddDay}
        onSelectPlace={setSelectedPlaceId}
        onMovePlaceDay={handleMovePlaceDay}
        onMovePlaceOrder={handleMovePlaceOrder}
        onUpdatePlaceNote={handleUpdatePlaceNote}
        onDeletePlace={handleDeletePlace}
        onSetTravelMode={(travelMode: TravelModeType) =>
          setTrip((prev) => ({ ...prev, travelMode }))
        }
        onSetReturnToHotel={(returnToHotel: boolean) =>
          setTrip((prev) => ({ ...prev, returnToHotel }))
        }
        onAutoOrderDay={handleAutoOrderDay}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onResetTrip={handleResetToPreloaded}
      />

      <main className="map-stage" aria-label="Ho Chi Minh City interactive map">
        <TripMap
          hotel={trip.hotel}
          days={trip.days}
          visiblePlaces={visiblePlaces}
          selectedDayId={trip.selectedDayId}
          selectedPlaceId={selectedPlaceId}
          routePath={routePath}
          hotelDistances={hotelDistances}
          onSelectPlace={setSelectedPlaceId}
        />
      </main>

      <BulkPasteDialog
        open={bulkOpen}
        days={trip.days}
        defaultDayId={trip.selectedDayId}
        onClose={() => setBulkOpen(false)}
        onImportPlaces={handleImportBulkPlaces}
      />
    </div>
  );
}

export default App;
