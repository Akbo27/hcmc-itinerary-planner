import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Car,
  ClipboardPaste,
  Download,
  ExternalLink,
  Footprints,
  Navigation,
  Plus,
  RotateCcw,
  Route,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DayPlan,
  DistanceInfo,
  HotelPlace,
  ItineraryPlace,
  RouteSummary,
  TravelModeType,
} from '../types';
import {
  buildGoogleMapsDirectionsUrl,
  formatDistance,
  formatDuration,
  haversineMeters,
} from '../utils/hcmcHelpers';
import { HotelCard } from './HotelCard';
import { PlaceSearchInput, type ResolvedPlaceResult } from './PlaceSearchInput';

interface ItinerarySidebarProps {
  hotel: HotelPlace | null;
  days: DayPlan[];
  visiblePlaces: ItineraryPlace[];
  allPlaces: ItineraryPlace[];
  selectedDayId: string;
  selectedPlaceId: string | null;
  travelMode: TravelModeType;
  returnToHotel: boolean;
  hotelDistances: Record<string, DistanceInfo>;
  routeSummary: RouteSummary | null;
  routeError: string | null;
  routeLoading: boolean;
  onSetHotel: (hotel: HotelPlace) => void;
  onClearHotel: () => void;
  onAddSinglePlace: (place: ResolvedPlaceResult) => void;
  onOpenBulkPaste: () => void;
  onSelectDay: (dayId: string) => void;
  onAddDay: () => void;
  onSelectPlace: (id: string | null) => void;
  onMovePlaceDay: (id: string, targetDayId: string) => void;
  onMovePlaceOrder: (id: string, direction: 'up' | 'down') => void;
  onUpdatePlaceNote: (id: string, notes: string) => void;
  onDeletePlace: (id: string) => void;
  onSetTravelMode: (mode: TravelModeType) => void;
  onSetReturnToHotel: (val: boolean) => void;
  onAutoOrderDay: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onResetTrip: () => void;
}

export const ItinerarySidebar: React.FC<ItinerarySidebarProps> = ({
  hotel,
  days,
  visiblePlaces,
  allPlaces,
  selectedDayId,
  selectedPlaceId,
  travelMode,
  returnToHotel,
  hotelDistances,
  routeSummary,
  routeError,
  routeLoading,
  onSetHotel,
  onClearHotel,
  onAddSinglePlace,
  onOpenBulkPaste,
  onSelectDay,
  onAddDay,
  onSelectPlace,
  onMovePlaceDay,
  onMovePlaceOrder,
  onUpdatePlaceNote,
  onDeletePlace,
  onSetTravelMode,
  onSetReturnToHotel,
  onAutoOrderDay,
  onExportJson,
  onImportJson,
  onResetTrip,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);

  const isSpecificDay =
    selectedDayId !== 'all' && selectedDayId !== 'unassigned';

  const dayCounts: Record<string, number> = {
    all: allPlaces.length,
    unassigned: 0,
  };
  for (const d of days) dayCounts[d.id] = 0;
  for (const p of allPlaces) {
    dayCounts[p.dayId] = (dayCounts[p.dayId] ?? 0) + 1;
  }

  const googleMapsRouteUrl = isSpecificDay
    ? buildGoogleMapsDirectionsUrl(hotel, visiblePlaces, travelMode, returnToHotel)
    : null;

  return (
    <aside className="sidebar" aria-label="Itinerary planner">
      <header className="sidebar__header">
        <div>
          <h1 className="sidebar__title">Saigon Trip Planner</h1>
          <p className="sidebar__subtitle">
            Ho Chi Minh City · OpenStreetMap &amp; Day Routes
          </p>
        </div>
        <div className="sidebar__top-actions">
          <button
            type="button"
            className="icon-btn"
            title="Reset to pre-loaded HCMC trip"
            aria-label="Reset to pre-loaded HCMC trip"
            onClick={onResetTrip}
          >
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Export trip JSON"
            aria-label="Export trip JSON"
            onClick={onExportJson}
          >
            <Download size={16} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Import trip JSON"
            aria-label="Import trip JSON"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportJson(file);
              e.target.value = '';
            }}
          />
        </div>
      </header>

      <div className="sidebar__scroll">
        <HotelCard
          hotel={hotel}
          onSetHotel={onSetHotel}
          onClearHotel={onClearHotel}
        />

        <section className="add-places-box" aria-label="Add places">
          <PlaceSearchInput
            label="Add a place"
            placeholder="Search place, address, or paste Google Maps link..."
            onSelect={onAddSinglePlace}
            compact
          />
          <button
            type="button"
            className="btn btn--secondary btn--full"
            onClick={onOpenBulkPaste}
          >
            <ClipboardPaste size={15} aria-hidden="true" />
            Paste List of Places
          </button>
        </section>

        <nav className="day-tabs" aria-label="Itinerary days">
          <button
            type="button"
            className={`day-tab ${selectedDayId === 'all' ? 'day-tab--active' : ''}`}
            onClick={() => onSelectDay('all')}
          >
            All ({dayCounts.all})
          </button>
          <button
            type="button"
            className={`day-tab ${selectedDayId === 'unassigned' ? 'day-tab--active' : ''}`}
            onClick={() => onSelectDay('unassigned')}
          >
            Backlog ({dayCounts.unassigned ?? 0})
          </button>
          {days.map((day) => (
            <button
              key={day.id}
              type="button"
              className={`day-tab ${selectedDayId === day.id ? 'day-tab--active' : ''}`}
              onClick={() => onSelectDay(day.id)}
            >
              <span
                className="day-tab__dot"
                style={{ backgroundColor: day.color }}
                aria-hidden="true"
              />
              {day.label} ({dayCounts[day.id] ?? 0})
            </button>
          ))}
          <button
            type="button"
            className="day-tab day-tab--add"
            onClick={onAddDay}
            title="Add another day"
          >
            <Plus size={13} aria-hidden="true" />
            Day
          </button>
        </nav>

        <div className="controls-bar">
          <div className="mode-toggle" role="group" aria-label="Travel mode">
            <button
              type="button"
              className={`mode-btn ${travelMode === 'DRIVING' ? 'mode-btn--active' : ''}`}
              onClick={() => onSetTravelMode('DRIVING')}
            >
              <Car size={14} aria-hidden="true" />
              Grab / Car
            </button>
            <button
              type="button"
              className={`mode-btn ${travelMode === 'WALKING' ? 'mode-btn--active' : ''}`}
              onClick={() => onSetTravelMode('WALKING')}
            >
              <Footprints size={14} aria-hidden="true" />
              Walk
            </button>
          </div>

          {isSpecificDay && hotel && (
            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={returnToHotel}
                onChange={(e) => onSetReturnToHotel(e.target.checked)}
              />
              <span>Return to hotel</span>
            </label>
          )}
        </div>

        {isSpecificDay && visiblePlaces.length > 0 && (
          <section className="route-summary-card" aria-label="Day route summary">
            <div className="route-summary-card__top">
              <div className="route-summary-card__stats">
                <Route size={15} aria-hidden="true" />
                {routeLoading && <span>Calculating HCMC route...</span>}
                {!routeLoading && routeSummary && (
                  <span>
                    <strong>{formatDistance(routeSummary.totalDistanceMeters)}</strong>{' '}
                    · {formatDuration(routeSummary.totalDurationMillis)} total
                    {routeSummary.isEstimate ? ' (approx)' : ''}
                  </span>
                )}
                {!routeLoading && !routeSummary && !routeError && (
                  <span>
                    {hotel
                      ? `${visiblePlaces.length} stop${visiblePlaces.length === 1 ? '' : 's'} from hotel`
                      : 'Set your hotel to calculate route from hotel'}
                  </span>
                )}
                {routeError && <span className="text-danger">{routeError}</span>}
              </div>
            </div>

            <div className="route-summary-card__actions">
              {visiblePlaces.length >= 2 && (
                <button
                  type="button"
                  className="btn btn--xs btn--secondary"
                  onClick={onAutoOrderDay}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  Auto-Order Nearest
                </button>
              )}
              {googleMapsRouteUrl && (
                <a
                  href={googleMapsRouteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn--xs btn--primary"
                >
                  <Navigation size={13} aria-hidden="true" />
                  Open in Google Maps
                </a>
              )}
            </div>
          </section>
        )}

        {visiblePlaces.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state__title">No places here yet</p>
            <p className="empty-state__desc">
              Use the search bar above or click <strong>Paste List of Places</strong> to
              drop your booked spots onto the map.
            </p>
          </div>
        ) : (
          <ol className="places-list">
            {visiblePlaces.map((place, index) => {
              const distFromHotel = hotelDistances[place.id];
              const approxStraightMeters = hotel
                ? haversineMeters(hotel.location, place.location)
                : null;
              const legBefore =
                isSpecificDay && routeSummary?.legs?.[index]
                  ? routeSummary.legs[index]
                  : null;
              const isSelected = selectedPlaceId === place.id;
              const dayObj = days.find((d) => d.id === place.dayId);

              return (
                <React.Fragment key={place.id}>
                  {legBefore && (
                    <li className="leg-connector" aria-hidden="true">
                      <span className="leg-connector__line" />
                      <span className="leg-connector__pill">
                        {formatDistance(legBefore.distanceMeters)} ·{' '}
                        {formatDuration(legBefore.durationMillis)}
                      </span>
                    </li>
                  )}

                  <li
                    className={`place-card ${isSelected ? 'place-card--selected' : ''}`}
                    onClick={() => onSelectPlace(place.id)}
                  >
                    <div className="place-card__top">
                      <span
                        className="place-card__badge"
                        style={{
                          backgroundColor: dayObj?.color ?? '#64748b',
                        }}
                      >
                        {isSpecificDay ? index + 1 : '•'}
                      </span>

                      <div className="place-card__main">
                        <div className="place-card__name">{place.name}</div>
                        <div className="place-card__address">{place.address}</div>
                      </div>

                      <div
                        className="place-card__reorder"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isSpecificDay && (
                          <>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Move ${place.name} up`}
                              disabled={index === 0}
                              onClick={() => onMovePlaceOrder(place.id, 'up')}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Move ${place.name} down`}
                              disabled={index === visiblePlaces.length - 1}
                              onClick={() => onMovePlaceOrder(place.id, 'down')}
                            >
                              <ArrowDown size={13} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="icon-btn icon-btn--danger"
                          aria-label={`Remove ${place.name}`}
                          onClick={() => onDeletePlace(place.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div
                      className="place-card__meta"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {hotel && (
                        <span className="distance-pill" title="Distance from hotel">
                          From hotel:{' '}
                          {distFromHotel ? (
                            <strong>
                              {formatDistance(distFromHotel.distanceMeters)} ·{' '}
                              {formatDuration(distFromHotel.durationMillis)}
                            </strong>
                          ) : approxStraightMeters != null ? (
                            <span>~{formatDistance(approxStraightMeters)}</span>
                          ) : null}
                        </span>
                      )}

                      <select
                        aria-label={`Assign day for ${place.name}`}
                        value={place.dayId}
                        onChange={(e) => onMovePlaceDay(place.id, e.target.value)}
                        className="day-select"
                      >
                        <option value="unassigned">Backlog</option>
                        {days.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>

                      {place.googleMapsURI && (
                        <a
                          href={place.googleMapsURI}
                          target="_blank"
                          rel="noreferrer"
                          className="mini-link"
                          title="Open place in Google Maps"
                        >
                          Map <ExternalLink size={11} />
                        </a>
                      )}
                    </div>

                    <div
                      className="place-card__note-row"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {editingNoteId === place.id ? (
                        <input
                          type="text"
                          autoFocus
                          defaultValue={place.notes}
                          placeholder="Add booking time or note..."
                          className="note-input"
                          onBlur={(e) => {
                            onUpdatePlaceNote(place.id, e.target.value.trim());
                            setEditingNoteId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onUpdatePlaceNote(
                                place.id,
                                e.currentTarget.value.trim()
                              );
                              setEditingNoteId(null);
                            } else if (e.key === 'Escape') {
                              setEditingNoteId(null);
                            }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="note-trigger"
                          onClick={() => setEditingNoteId(place.id)}
                        >
                          {place.notes
                            ? `Note: ${place.notes}`
                            : '+ Add booking time / note'}
                        </button>
                      )}
                    </div>
                  </li>
                </React.Fragment>
              );
            })}

            {isSpecificDay &&
              hotel &&
              returnToHotel &&
              routeSummary?.legs?.[visiblePlaces.length] && (
                <li className="leg-connector leg-connector--return">
                  <span className="leg-connector__line" />
                  <span className="leg-connector__pill">
                    Back to hotel:{' '}
                    {formatDistance(
                      routeSummary.legs[visiblePlaces.length].distanceMeters
                    )}{' '}
                    ·{' '}
                    {formatDuration(
                      routeSummary.legs[visiblePlaces.length].durationMillis
                    )}
                  </span>
                </li>
              )}
          </ol>
        )}
      </div>
    </aside>
  );
};
