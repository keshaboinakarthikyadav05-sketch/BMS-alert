import type { City, Theatre } from './types.js';

export const INDIAN_CITIES: City[] = [
  { id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka' },
  { id: 'mumbai', name: 'Mumbai', state: 'Maharashtra' },
  { id: 'delhi-ncr', name: 'Delhi NCR', state: 'Delhi / Haryana / UP' },
  { id: 'hyderabad', name: 'Hyderabad', state: 'Telangana' },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu' },
  { id: 'pune', name: 'Pune', state: 'Maharashtra' },
  { id: 'kochi', name: 'Kochi', state: 'Kerala' },
  { id: 'kolkata', name: 'Kolkata', state: 'West Bengal' },
];

export const INDIAN_THEATRES: Theatre[] = [
  // Bengaluru
  {
    id: 'blr-pvr-orion',
    name: 'PVR: Orion Mall, Rajajinagar',
    cityId: 'bengaluru',
    area: 'Rajajinagar',
    formats: ['2D', 'IMAX', '4DX', 'Dolby Atmos'],
  },
  {
    id: 'blr-inox-mantri',
    name: 'INOX: Mantri Square, Malleswaram',
    cityId: 'bengaluru',
    area: 'Malleswaram',
    formats: ['2D', 'IMAX', 'INSIGNIA'],
  },
  {
    id: 'blr-cinepolis-nexus',
    name: 'Cinepolis: Nexus Shantiniketan',
    cityId: 'bengaluru',
    area: 'Whitefield',
    formats: ['2D', 'IMAX', '4DX'],
  },
  {
    id: 'blr-pvr-phoenix',
    name: 'PVR: Phoenix Marketcity',
    cityId: 'bengaluru',
    area: 'Mahadevapura',
    formats: ['2D', '4DX', 'IMAX', 'P[XL]'],
  },
  // Mumbai
  {
    id: 'bom-pvr-icon-phoenix',
    name: 'PVR ICON: Phoenix Palladium',
    cityId: 'mumbai',
    area: 'Lower Parel',
    formats: ['2D', 'IMAX', 'LUXE'],
  },
  {
    id: 'bom-inox-malad',
    name: 'INOX: Inorbit Mall, Malad',
    cityId: 'mumbai',
    area: 'Malad West',
    formats: ['2D', 'IMAX', '4DX'],
  },
  {
    id: 'bom-maison-jio',
    name: 'Maison PVR: Jio World Drive',
    cityId: 'mumbai',
    area: 'Bandra Kurla Complex',
    formats: ['2D', 'IMAX', 'Dolby Atmos'],
  },
  // Delhi NCR
  {
    id: 'del-pvr-select',
    name: 'PVR: Select CITYWALK, Saket',
    cityId: 'delhi-ncr',
    area: 'Saket',
    formats: ['2D', 'IMAX', '4DX', 'Gold'],
  },
  {
    id: 'del-pvr-ambience-ggn',
    name: 'PVR Director’s Cut: Ambience Mall',
    cityId: 'delhi-ncr',
    area: 'Gurugram',
    formats: ['2D', 'IMAX', 'Dolby Atmos'],
  },
  {
    id: 'del-inox-noida',
    name: 'INOX: DLF Mall of India',
    cityId: 'delhi-ncr',
    area: 'Noida',
    formats: ['2D', 'IMAX', '4DX'],
  },
  // Hyderabad
  {
    id: 'hyd-prasads',
    name: 'Prasads Multiplex: Necklace Road',
    cityId: 'hyderabad',
    area: 'Khairatabad',
    formats: ['2D', 'PCX', 'Dolby Atmos'],
  },
  {
    id: 'hyd-amb-cinemas',
    name: 'AMB Cinemas: Gachibowli',
    cityId: 'hyderabad',
    area: 'Gachibowli',
    formats: ['2D', 'Laser', 'Dolby Atmos'],
  },
  {
    id: 'hyd-pvr-inorbit',
    name: 'PVR: Inorbit Mall, Cyberabad',
    cityId: 'hyderabad',
    area: 'Madhapur',
    formats: ['2D', '4DX', 'Dolby Atmos'],
  },
  // Chennai
  {
    id: 'maa-sathyam',
    name: 'PVR: Sathyam Cinemas, Royapettah',
    cityId: 'chennai',
    area: 'Royapettah',
    formats: ['2D', 'Dolby Atmos', '4DX'],
  },
  {
    id: 'maa-jazz-luxe',
    name: 'Jazz Cinemas LUXE: Phoenix Marketcity',
    cityId: 'chennai',
    area: 'Velachery',
    formats: ['2D', 'IMAX', 'Dolby Atmos'],
  },
  // Pune
  {
    id: 'pnq-cinepolis-seasons',
    name: 'Cinepolis: Seasons Mall, Magarpatta',
    cityId: 'pune',
    area: 'Hadapsar',
    formats: ['2D', 'IMAX', '4DX'],
  },
  {
    id: 'pnq-pvr-pavillion',
    name: 'PVR ICON: The Pavillion, SB Road',
    cityId: 'pune',
    area: 'Shivajinagar',
    formats: ['2D', 'Dolby Atmos', 'LUXE'],
  },
  // Kochi
  {
    id: 'cok-pvr-lulu',
    name: 'PVR: Lulu Mall, Edappally',
    cityId: 'kochi',
    area: 'Edappally',
    formats: ['2D', '4DX', 'P[XL]'],
  },
  // Kolkata
  {
    id: 'ccu-inox-south-city',
    name: 'INOX: South City Mall',
    cityId: 'kolkata',
    area: 'Jadavpur',
    formats: ['2D', 'IMAX', 'INSIGNIA'],
  },
];

export const ALL_LANGUAGES = ['Hindi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'English'] as const;
export const ALL_FORMATS = ['2D', 'IMAX', '4DX', 'Dolby Atmos', 'PCX', 'P[XL]'] as const;

export function resolveCityName(cityId: string): string {
  return INDIAN_CITIES.find((c) => c.id === cityId)?.name ?? cityId;
}

export function resolveTheatreName(theatreId: string | null, cityId: string): string {
  if (!theatreId) {
    return `Any theatre in ${resolveCityName(cityId)}`;
  }
  return INDIAN_THEATRES.find((t) => t.id === theatreId)?.name ?? theatreId;
}
