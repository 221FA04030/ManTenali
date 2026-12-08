import { createContext, useContext, useState } from 'react';
import { storage, STORAGE_KEYS } from '../../lib/storage.js';

const LocationContext = createContext(null);

/**
 * Location for the lists. The Near me / All areas choosers were removed from the app (Dec 2026),
 * so every list shows all places: there is never an area or a near-me point, and nothing can set
 * one (saving a preferred area on the profile does not filter the lists). An area saved on this
 * device before then is cleared. The same shape as before, so the pages need no changes.
 */
const NO_LOCATION = Object.freeze({
  area: '',
  coords: null,
  status: 'idle',
  setArea: () => {},
  requestNearMe: async () => null,
  clearNearMe: () => {},
});

export function LocationProvider({ children }) {
  useState(() => storage.remove(STORAGE_KEYS.AREA));
  return <LocationContext.Provider value={NO_LOCATION}>{children}</LocationContext.Provider>;
}

export function useLocationContext() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocationContext must be used inside LocationProvider');
  return ctx;
}
