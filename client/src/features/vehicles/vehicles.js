import { Bike, Car } from 'lucide-react';

/**
 * Bike & Car Rentals: rent ads in the Marketplace's Bikes & Cars category (listingType "rent"),
 * shown on their own screens. Bike Rentals covers motorcycles and scooters; Car Rentals, cars.
 * Owners post them as any ad (Bikes & Cars, "For rent"); the server stores and approves them as usual.
 */
export const RENTALS = {
  bikes: { to: '/bike-rentals', photo: 'mk-bikes', icon: Bike, subcategories: ['motorcycles', 'scooters'] },
  cars: { to: '/car-rentals', photo: 'mk-cars', icon: Car, subcategories: ['cars'] },
};

export const RENTAL_KINDS = Object.keys(RENTALS);

/** An ad without its own photo shows a car (cars) or a motorbike (motorcycles, scooters). */
export const rentalPhoto = (listing) => (listing.subcategory === 'cars' ? RENTALS.cars.photo : RENTALS.bikes.photo);

/** Every rent ad of this kind is in this category, with this listing type. */
export const RENTAL_QUERY = { category: 'vehicles', listingType: 'rent' };

/**
 * Where owners post a rental: the ad form opened on Bikes & Cars, "For rent", with the vehicle type
 * chosen (a bike: motorcycle unless a scooter is asked for; a car: car), so a rental can never be
 * posted as a sale by mistake and it shows on its own rental screen once approved.
 */
export const postRentalPath = (kind, subcategory) => {
  const sub = RENTALS[kind].subcategories.includes(subcategory) ? subcategory : RENTALS[kind].subcategories[0];
  return `/marketplace/create?category=${RENTAL_QUERY.category}&type=rent&subcategory=${sub}`;
};
