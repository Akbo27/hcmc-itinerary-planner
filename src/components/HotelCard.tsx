import React, { useState } from 'react';
import { Building2, Check, Pencil, X } from 'lucide-react';
import { PlaceSearchInput } from './PlaceSearchInput';
import type { ResolvedPlaceResult } from '../services/osmSearch';
import type { HotelPlace } from '../types';

interface HotelCardProps {
  hotel: HotelPlace | null;
  onSetHotel: (hotel: HotelPlace) => void;
  onClearHotel: () => void;
}

export const HotelCard: React.FC<HotelCardProps> = ({
  hotel,
  onSetHotel,
  onClearHotel,
}) => {
  const [editing, setEditing] = useState(!hotel);

  const handleSelect = (res: ResolvedPlaceResult) => {
    onSetHotel({
      placeId: res.placeId,
      name: res.name,
      address: res.address,
      location: res.location,
      googleMapsURI: res.googleMapsURI,
    });
    setEditing(false);
  };

  return (
    <section className="hotel-card" aria-label="Hotel Home Base">
      <div className="hotel-card__header">
        <div className="hotel-card__badge">
          <Building2 size={15} aria-hidden="true" />
          <span>Hotel Home Base</span>
        </div>
        {hotel && !editing && (
          <div className="hotel-card__actions">
            <button
              type="button"
              className="btn btn--xs btn--ghost"
              onClick={() => setEditing(true)}
            >
              <Pencil size={12} aria-hidden="true" />
              Change Hotel
            </button>
          </div>
        )}
        {hotel && editing && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Cancel hotel edit"
            onClick={() => setEditing(false)}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {hotel && !editing ? (
        <div className="hotel-card__info">
          <div className="hotel-card__name">
            <Check size={14} className="text-amber" aria-hidden="true" />
            <span>{hotel.name}</span>
          </div>
          <p className="hotel-card__address">{hotel.address}</p>
        </div>
      ) : (
        <div className="hotel-card__search">
          <PlaceSearchInput
            label={hotel ? 'Switch to another hotel in HCMC' : 'Search your booked hotel in HCMC'}
            placeholder="e.g. Rex Hotel Saigon, Fusion Original..."
            onSelect={handleSelect}
            autoFocus={editing && Boolean(hotel)}
            compact
          />
          {hotel && (
            <div className="hotel-card__footer">
              <button
                type="button"
                className="link-btn link-btn--danger"
                onClick={() => {
                  onClearHotel();
                  setEditing(true);
                }}
              >
                Remove hotel
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
