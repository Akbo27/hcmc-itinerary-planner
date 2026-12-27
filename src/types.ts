export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export type TravelModeType = 'DRIVING' | 'WALKING';

export interface HotelPlace {
  placeId: string;
  name: string;
  address: string;
  location: LatLngLiteral;
  googleMapsURI?: string;
}

export interface DistanceInfo {
  distanceMeters: number;
  durationMillis: number;
}

export interface ItineraryPlace {
  id: string;
  placeId: string;
  name: string;
  address: string;
  location: LatLngLiteral;
  googleMapsURI?: string;
  notes: string;
  dayId: string; // 'unassigned' or a DayPlan.id
  order: number;
}

export interface DayPlan {
  id: string;
  label: string;
  color: string;
}

export interface RouteLegInfo {
  fromLabel: string;
  toLabel: string;
  distanceMeters: number;
  durationMillis: number;
}

export interface RouteSummary {
  totalDistanceMeters: number;
  totalDurationMillis: number;
  legs: RouteLegInfo[];
  isEstimate?: boolean;
}

export interface TripState {
  hotel: HotelPlace | null;
  days: DayPlan[];
  places: ItineraryPlace[];
  selectedDayId: string; // 'all' | 'unassigned' | DayPlan.id
  travelMode: TravelModeType;
  returnToHotel: boolean;
}
