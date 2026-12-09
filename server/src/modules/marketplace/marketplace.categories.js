/**
 * Marketplace categories: the single source of truth for categories,
 * subcategories, which listing types each allows, the extra details
 * ("attributes") each needs, and the safety rules. The server validates every
 * listing against this file and GET /marketplace/categories sends it to the app,
 * so adding a category or a field is a change here only (plus translations).
 *
 * listingTypes: 'sale' | 'rent' | 'service'. A subcategory may fix the type
 * (for example "Houses for Rent" is always rent).
 * attributes:   keys of ATTRIBUTES below; `required` lists the ones that must be given,
 *               `when` limits a field to some subcategories or listing types.
 * condition:    whether the item's condition (new / used...) is asked.
 * declaration:  a statement the seller must confirm before posting (animals, seeds).
 * legacy:       kept only so ads posted before ManaVignan stay valid and visible; not offered
 *               for new ads and not shown as a category (on a category or a subcategory).
 * includes:     older category/subcategory pairs this category also lists (no data migration:
 *               a phone posted under Electronics > Mobile Phones shows under Mobiles).
 * separate:     has its own screen in the app (Hostels, Rents) and is kept out of the general
 *               marketplace feed, browse and categories.
 */

const sub = (key, en, te, extra = {}) => ({ key, name: { en, te }, ...extra });

export const LISTING_TYPES = Object.freeze(['sale', 'rent', 'service']);
export const CONDITIONS = Object.freeze(['new', 'like_new', 'good', 'fair', 'for_parts']);
/** What a price is per. Sale prices are for the item; rent and services say per what. */
export const PRICE_UNITS = Object.freeze({
  sale: ['total'],
  rent: ['month', 'day', 'hour'],
  service: ['visit', 'hour', 'day', 'job'],
});

/** Extra details, with their input type and limits (labels live in the app's translation files). */
export const ATTRIBUTES = Object.freeze({
  brand: { type: 'text', max: 60 },
  model: { type: 'text', max: 60 },
  bedrooms: { type: 'int', min: 0, max: 20 },
  bathrooms: { type: 'int', min: 0, max: 20 },
  builtUpArea: { type: 'int', min: 50, max: 1_000_000, unit: 'sqft' },
  landArea: { type: 'number', min: 0.01, max: 100_000, unit: 'cents' },
  furnishing: { type: 'enum', options: ['unfurnished', 'semi_furnished', 'furnished'] },
  floor: { type: 'int', min: -2, max: 100 },
  parking: { type: 'enum', options: ['none', 'two_wheeler', 'car', 'both'] },
  deposit: { type: 'int', min: 0, max: 100_000_000 },
  breed: { type: 'text', max: 60 },
  ageMonths: { type: 'int', min: 0, max: 600 },
  gender: { type: 'enum', options: ['male', 'female'] },
  health: { type: 'text', max: 300 },
  vaccination: { type: 'text', max: 300 },
  year: { type: 'int', min: 1950, max: new Date().getFullYear() + 1 },
  kmDriven: { type: 'int', min: 0, max: 3_000_000 },
  fuel: { type: 'enum', options: ['petrol', 'diesel', 'electric', 'cng', 'lpg', 'hybrid'] },
  owners: { type: 'int', min: 1, max: 15 },
  size: { type: 'text', max: 30 },
  material: { type: 'text', max: 60 },
  experienceYears: { type: 'int', min: 0, max: 70 },
  serviceArea: { type: 'text', max: 120 },
  // Hostels and rents
  hostelFor: { type: 'enum', options: ['boys', 'girls', 'co_living'] },
  sharing: { type: 'enum', options: ['single', 'shared', 'both'] },
  food: { type: 'enum', options: ['included', 'optional', 'not_available'] },
  ac: { type: 'enum', options: ['ac', 'non_ac', 'both'] },
  facilities: {
    type: 'multi',
    options: ['wifi', 'food', 'laundry', 'hot_water', 'power_backup', 'ro_water', 'cctv', 'security', 'housekeeping', 'study_room', 'gym', 'parking', 'attached_bathroom'],
  },
  availability: { type: 'enum', options: ['available', 'few_left', 'full'] },
  distanceKm: { type: 'number', min: 0, max: 50, unit: 'km' },
  postedBy: { type: 'enum', options: ['owner', 'broker'] },
  // Bike & Car Rentals: when the vehicle can be rented.
  rentalAvailability: { type: 'enum', options: ['available', 'weekends', 'on_request', 'booked'] },
});

const PROPERTY_LIVING = ['houses-sale', 'houses-rent', 'flats-sale', 'flats-rent', 'single-rooms', 'pg-hostels'];
const PROPERTY_LAND = ['open-plots', 'agricultural-land'];
const MOTOR_VEHICLES = ['motorcycles', 'scooters', 'cars', 'tractors', 'commercial-vehicles', 'other-vehicles'];

export const MARKET_CATEGORIES = Object.freeze([
  {
    key: 'mobiles',
    name: { en: 'Mobiles', te: 'మొబైల్స్' },
    icon: 'smartphone',
    listingTypes: ['sale'],
    condition: true,
    attributes: ['brand', 'model'],
    includes: [{ category: 'electronics', subcategories: ['mobile-phones'] }],
    subcategories: [
      sub('smartphones', 'Smartphones', 'స్మార్ట్‌ఫోన్లు'),
      sub('feature-phones', 'Feature Phones', 'ఫీచర్ ఫోన్లు'),
      sub('mobile-accessories', 'Chargers, Cases & Accessories', 'ఛార్జర్లు, కేసులు, యాక్సెసరీలు'),
    ],
  },
  {
    key: 'computers',
    name: { en: 'Laptops & Computers', te: 'ల్యాప్‌టాప్‌లు & కంప్యూటర్లు' },
    icon: 'laptop',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand', 'model'],
    includes: [{ category: 'electronics', subcategories: ['laptops', 'desktops', 'tablets'] }],
    subcategories: [
      sub('laptops', 'Laptops', 'ల్యాప్‌టాప్‌లు'),
      sub('desktops', 'Desktop Computers', 'డెస్క్‌టాప్ కంప్యూటర్లు'),
      sub('tablets', 'Tablets', 'టాబ్లెట్లు'),
      sub('computer-accessories', 'Monitors, Keyboards & Accessories', 'మానిటర్లు, కీబోర్డులు, యాక్సెసరీలు'),
    ],
  },
  {
    key: 'electronics',
    name: { en: 'Electronics & Accessories', te: 'ఎలక్ట్రానిక్స్ & యాక్సెసరీలు' },
    icon: 'smartphone',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand', 'model'],
    subcategories: [
      sub('headphones-speakers', 'Headphones & Speakers', 'హెడ్‌ఫోన్లు & స్పీకర్లు'),
      sub('calculators', 'Calculators', 'కాలిక్యులేటర్లు'),
      sub('smartwatches', 'Smartwatches & Wearables', 'స్మార్ట్‌వాచ్‌లు'),
      sub('televisions', 'Televisions', 'టీవీలు'),
      sub('refrigerators', 'Refrigerators', 'రిఫ్రిజిరేటర్లు'),
      sub('washing-machines', 'Washing Machines', 'వాషింగ్ మెషీన్లు'),
      sub('air-conditioners', 'Air Conditioners', 'ఏసీలు'),
      sub('cameras', 'Cameras', 'కెమెరాలు'),
      sub('other-electronics', 'Other Electronics', 'ఇతర ఎలక్ట్రానిక్స్'),
      // Before ManaVignan: now under Mobiles and Laptops & Computers (see their `includes`).
      sub('mobile-phones', 'Mobile Phones', 'మొబైల్ ఫోన్లు', { legacy: true }),
      sub('laptops', 'Laptops', 'ల్యాప్‌టాప్‌లు', { legacy: true }),
      sub('desktops', 'Desktop Computers', 'డెస్క్‌టాప్ కంప్యూటర్లు', { legacy: true }),
      sub('tablets', 'Tablets', 'టాబ్లెట్లు', { legacy: true }),
    ],
  },
  {
    key: 'books',
    name: { en: 'Books & Study Materials', te: 'పుస్తకాలు & స్టడీ మెటీరియల్' },
    icon: 'book',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: [],
    includes: [{ category: 'others', subcategories: ['books'] }],
    subcategories: [
      sub('textbooks', 'Textbooks', 'పాఠ్యపుస్తకాలు'),
      sub('exam-prep', 'Competitive Exam Books', 'పోటీ పరీక్షల పుస్తకాలు'),
      sub('lab-equipment', 'Lab Coats, Drafters & Instruments', 'ల్యాబ్ కోట్లు, డ్రాఫ్టర్లు, పరికరాలు'),
      sub('stationery', 'Stationery', 'స్టేషనరీ'),
      sub('novels', 'Novels & Other Books', 'నవలలు & ఇతర పుస్తకాలు'),
    ],
  },
  {
    key: 'properties',
    legacy: true, // town marketplace: existing ads stay valid and visible; not offered for new ads
    name: { en: 'Properties', te: 'ఆస్తులు' },
    icon: 'house',
    listingTypes: ['sale', 'rent'],
    condition: false,
    attributes: ['bedrooms', 'bathrooms', 'builtUpArea', 'landArea', 'furnishing', 'floor', 'parking', 'deposit'],
    when: {
      bedrooms: { subcategories: PROPERTY_LIVING },
      bathrooms: { subcategories: [...PROPERTY_LIVING, 'commercial'] },
      builtUpArea: { subcategories: [...PROPERTY_LIVING, 'commercial'] },
      furnishing: { subcategories: [...PROPERTY_LIVING, 'commercial'] },
      floor: { subcategories: [...PROPERTY_LIVING, 'commercial'] },
      parking: { subcategories: [...PROPERTY_LIVING, 'commercial'] },
      landArea: { subcategories: PROPERTY_LAND },
      deposit: { listingTypes: ['rent'] },
    },
    required: ['bedrooms', 'landArea'],
    subcategories: [
      sub('houses-sale', 'Houses for Sale', 'అమ్మకానికి ఇళ్లు', { listingType: 'sale' }),
      sub('houses-rent', 'Houses for Rent', 'అద్దెకు ఇళ్లు', { listingType: 'rent' }),
      sub('flats-sale', 'Flats for Sale', 'అమ్మకానికి ఫ్లాట్లు', { listingType: 'sale' }),
      sub('flats-rent', 'Flats for Rent', 'అద్దెకు ఫ్లాట్లు', { listingType: 'rent' }),
      sub('single-rooms', 'Single Rooms', 'సింగిల్ రూమ్‌లు', { listingType: 'rent' }),
      sub('pg-hostels', 'PG / Hostels', 'పీజీ / హాస్టళ్లు', { listingType: 'rent' }),
      sub('commercial', 'Commercial Properties', 'వాణిజ్య ఆస్తులు'),
      sub('open-plots', 'Open Plots', 'ఖాళీ స్థలాలు', { listingType: 'sale' }),
      sub('agricultural-land', 'Agricultural Land', 'వ్యవసాయ భూమి'),
    ],
  },
  {
    key: 'animals',
    legacy: true, // town marketplace: existing ads stay valid and visible; not offered for new ads
    name: { en: 'Animals & Livestock', te: 'జంతువులు & పశువులు' },
    icon: 'paw-print',
    listingTypes: ['sale'],
    condition: false,
    attributes: ['breed', 'ageMonths', 'gender', 'health', 'vaccination'],
    required: ['ageMonths', 'gender', 'health'],
    // Puppies and kittens must not leave their mother before 8 weeks.
    minAgeMonths: { dogs: 2, cats: 2 },
    requiredFor: { vaccination: ['dogs', 'cats'] },
    declaration: 'animals',
    subcategories: [
      sub('cows', 'Cows', 'ఆవులు'),
      sub('buffaloes', 'Buffaloes', 'గేదెలు'),
      sub('goats', 'Goats', 'మేకలు'),
      sub('sheep', 'Sheep', 'గొర్రెలు'),
      sub('poultry', 'Poultry', 'కోళ్లు'),
      sub('dogs', 'Dogs', 'కుక్కలు'),
      sub('cats', 'Cats', 'పిల్లులు'),
      sub('other-pets', 'Other Pets', 'ఇతర పెంపుడు జంతువులు'),
    ],
  },
  {
    key: 'vehicles',
    // Offered again for bikes, scooters and cars; the town-only subcategories stay legacy.
    name: { en: 'Bikes & Cars', te: 'బైకులు & కార్లు' },
    icon: 'car',
    listingTypes: ['sale', 'rent'],
    condition: true,
    // Rent ads (Bike & Car Rentals) say when the vehicle is available and are priced per day (or hour);
    // km driven and the number of owners are only asked when selling.
    attributes: ['brand', 'model', 'year', 'kmDriven', 'fuel', 'owners', 'rentalAvailability'],
    when: {
      kmDriven: { subcategories: MOTOR_VEHICLES, listingTypes: ['sale'] },
      fuel: { subcategories: MOTOR_VEHICLES },
      owners: { subcategories: MOTOR_VEHICLES, listingTypes: ['sale'] },
      rentalAvailability: { listingTypes: ['rent'] },
    },
    required: ['brand', 'year', 'kmDriven', 'fuel', 'rentalAvailability'],
    priceUnits: { rent: ['day', 'hour'] },
    subcategories: [
      sub('motorcycles', 'Motorcycles', 'మోటార్ సైకిళ్లు'),
      sub('scooters', 'Scooters', 'స్కూటర్లు'),
      sub('cars', 'Cars', 'కార్లు'),
      sub('other-vehicles', 'Other Vehicles', 'ఇతర వాహనాలు'),
      // Before ManaVignan: bicycles are their own category; the farm and trade ones are not offered.
      sub('bicycles', 'Bicycles', 'సైకిళ్లు', { legacy: true }),
      sub('tractors', 'Tractors', 'ట్రాక్టర్లు', { legacy: true }),
      sub('commercial-vehicles', 'Commercial Vehicles', 'వాణిజ్య వాహనాలు', { legacy: true }),
    ],
  },
  {
    key: 'furniture',
    name: { en: 'Furniture', te: 'ఫర్నిచర్' },
    icon: 'sofa',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['material'],
    subcategories: [
      sub('study-tables', 'Study Tables', 'స్టడీ టేబుళ్లు'),
      sub('chairs', 'Chairs', 'కుర్చీలు'),
      sub('beds', 'Beds & Mattresses', 'మంచాలు & పరుపులు'),
      sub('shelves', 'Shelves & Racks', 'షెల్ఫ్‌లు & ర్యాక్‌లు'),
      sub('tables', 'Tables', 'టేబుళ్లు'),
      sub('sofas', 'Sofas', 'సోఫాలు'),
      sub('wardrobes', 'Wardrobes', 'బీరువాలు'),
      sub('office-furniture', 'Office Furniture', 'ఆఫీస్ ఫర్నిచర్'),
      sub('kitchen-furniture', 'Kitchen Furniture', 'వంటగది ఫర్నిచర్'),
      sub('other-furniture', 'Other Furniture', 'ఇతర ఫర్నిచర్'),
    ],
  },
  {
    // Hostels: its own screen (/hostels). PG / hostel ads posted under Rooms or Properties show here.
    key: 'hostels',
    separate: true,
    name: { en: 'Hostels & PG', te: 'హాస్టళ్లు & పీజీ' },
    icon: 'bed-double',
    listingTypes: ['rent'],
    condition: false,
    attributes: ['hostelFor', 'sharing', 'food', 'ac', 'facilities', 'availability', 'distanceKm', 'deposit', 'postedBy'],
    required: ['hostelFor', 'sharing', 'availability'],
    includes: [
      { category: 'rooms', subcategories: ['pg-hostels'] },
      { category: 'properties', subcategories: ['pg-hostels'] },
    ],
    subcategories: [
      sub('student-hostels', 'Student Hostels', 'విద్యార్థి హాస్టళ్లు', { listingType: 'rent' }),
      sub('pg-accommodation', 'PG Accommodation', 'పీజీ వసతి', { listingType: 'rent' }),
    ],
  },
  {
    // Rents: its own screen (/rents). Key kept from "Rooms & Rentals" so earlier ads stay put.
    key: 'rooms',
    separate: true,
    name: { en: 'Houses & Rooms for Rent', te: 'అద్దెకు ఇళ్లు & రూమ్‌లు' },
    icon: 'house',
    listingTypes: ['rent'],
    condition: false,
    attributes: ['bedrooms', 'furnishing', 'builtUpArea', 'deposit', 'availability', 'facilities', 'distanceKm', 'postedBy'],
    when: {
      bedrooms: { subcategories: ['houses-rent', 'flats-rent'] },
      builtUpArea: { subcategories: ['houses-rent', 'flats-rent', 'commercial-rent'] },
    },
    includes: [{ category: 'properties', subcategories: ['single-rooms', 'flats-rent', 'houses-rent'] }],
    subcategories: [
      sub('houses-rent', 'Houses for Rent', 'అద్దెకు ఇళ్లు', { listingType: 'rent' }),
      sub('single-rooms', 'Individual Rooms', 'వ్యక్తిగత రూమ్‌లు', { listingType: 'rent' }),
      sub('shared-rooms', 'Shared Rooms', 'షేర్డ్ రూమ్‌లు', { listingType: 'rent' }),
      sub('flats-rent', 'Flats / Apartments', 'ఫ్లాట్లు / అపార్ట్‌మెంట్లు', { listingType: 'rent' }),
      sub('student-accommodation', 'Student Accommodation', 'విద్యార్థుల వసతి', { listingType: 'rent' }),
      sub('commercial-rent', 'Commercial Spaces', 'వాణిజ్య స్థలాలు', { listingType: 'rent' }),
      // Before Hostels had its own screen: these ads now show under Hostels (see its `includes`).
      sub('pg-hostels', 'PG / Hostels', 'పీజీ / హాస్టళ్లు', { listingType: 'rent', legacy: true }),
    ],
  },
  {
    key: 'bicycles',
    name: { en: 'Bicycles', te: 'సైకిళ్లు' },
    icon: 'bike',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand'],
    includes: [{ category: 'vehicles', subcategories: ['bicycles'] }],
    subcategories: [
      sub('bicycles', 'Bicycles', 'సైకిళ్లు'),
      sub('electric-cycles', 'Electric Cycles', 'ఎలక్ట్రిక్ సైకిళ్లు'),
      sub('cycle-accessories', 'Locks, Helmets & Accessories', 'తాళాలు, హెల్మెట్లు, యాక్సెసరీలు'),
    ],
  },
  {
    key: 'sports',
    name: { en: 'Sports & Fitness', te: 'క్రీడలు & ఫిట్‌నెస్' },
    icon: 'dumbbell',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand'],
    includes: [{ category: 'others', subcategories: ['sports'] }],
    subcategories: [
      sub('cricket', 'Cricket', 'క్రికెట్'),
      sub('racket-sports', 'Badminton & Tennis', 'బ్యాడ్మింటన్ & టెన్నిస్'),
      sub('fitness', 'Gym & Fitness Equipment', 'జిమ్ & ఫిట్‌నెస్ పరికరాలు'),
      sub('other-sports', 'Other Sports Equipment', 'ఇతర క్రీడా సామగ్రి'),
    ],
  },
  {
    key: 'agriculture',
    legacy: true, // town marketplace: existing ads stay valid and visible; not offered for new ads
    name: { en: 'Agriculture', te: 'వ్యవసాయం' },
    icon: 'tractor',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand', 'model', 'year'],
    when: { year: { subcategories: ['tractors', 'farming-equipment', 'machinery', 'irrigation', 'sprayers'] } },
    declaration: 'seeds',
    declarationFor: ['seeds'],
    noConditionFor: ['seeds'],
    subcategories: [
      sub('tractors', 'Tractors', 'ట్రాక్టర్లు'),
      sub('farming-equipment', 'Farming Equipment', 'వ్యవసాయ పరికరాలు'),
      sub('machinery', 'Agricultural Machinery', 'వ్యవసాయ యంత్రాలు'),
      sub('seeds', 'Seeds', 'విత్తనాలు', { listingType: 'sale' }),
      sub('irrigation', 'Irrigation Equipment', 'నీటిపారుదల పరికరాలు'),
      sub('sprayers', 'Sprayers', 'స్ప్రేయర్లు'),
      sub('other-agriculture', 'Other Agricultural Products', 'ఇతర వ్యవసాయ ఉత్పత్తులు'),
    ],
  },
  {
    key: 'fashion',
    name: { en: 'Fashion', te: 'ఫ్యాషన్' },
    icon: 'shirt',
    listingTypes: ['sale'],
    condition: true,
    attributes: ['brand', 'size'],
    subcategories: [
      sub('mens-clothing', "Men's Clothing", 'పురుషుల దుస్తులు'),
      sub('womens-clothing', "Women's Clothing", 'మహిళల దుస్తులు'),
      sub('kids-clothing', "Kids' Clothing", 'పిల్లల దుస్తులు'),
      sub('footwear', 'Footwear', 'పాదరక్షలు'),
      sub('watches', 'Watches', 'గడియారాలు'),
      sub('accessories', 'Accessories', 'యాక్సెసరీలు'),
      sub('bags', 'Bags & Backpacks', 'బ్యాగులు'),
    ],
  },
  {
    key: 'household',
    name: { en: 'Household Items', te: 'గృహోపకరణాలు' },
    icon: 'lamp',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand'],
    subcategories: [
      sub('kitchen', 'Kettles, Cookers & Kitchen Items', 'కెటిల్స్, కుక్కర్లు, వంటగది వస్తువులు'),
      sub('fans-coolers', 'Fans, Coolers & Heaters', 'ఫ్యాన్లు, కూలర్లు, హీటర్లు'),
      sub('lamps', 'Lamps & Extension Boards', 'ల్యాంప్‌లు & ఎక్స్‌టెన్షన్ బోర్డులు'),
      sub('hostel-essentials', 'Buckets, Storage & Hostel Essentials', 'బకెట్లు, స్టోరేజ్, హాస్టల్ వస్తువులు'),
      sub('other-household', 'Other Household Items', 'ఇతర గృహోపకరణాలు'),
    ],
  },
  {
    key: 'music',
    name: { en: 'Musical Instruments', te: 'సంగీత వాయిద్యాలు' },
    icon: 'music',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand'],
    includes: [{ category: 'others', subcategories: ['musical-instruments'] }],
    subcategories: [
      sub('guitars', 'Guitars', 'గిటార్లు'),
      sub('keyboards', 'Keyboards & Pianos', 'కీబోర్డులు & పియానోలు'),
      sub('percussion', 'Drums & Percussion', 'డ్రమ్స్ & పెర్కషన్'),
      sub('other-instruments', 'Other Instruments', 'ఇతర వాయిద్యాలు'),
    ],
  },
  {
    key: 'services',
    legacy: true, // town marketplace: existing ads stay valid and visible; not offered for new ads
    name: { en: 'Services', te: 'సేవలు' },
    icon: 'wrench',
    listingTypes: ['service'],
    condition: false,
    attributes: ['experienceYears', 'serviceArea'],
    subcategories: [
      sub('electricians', 'Electricians', 'ఎలక్ట్రీషియన్లు'),
      sub('plumbers', 'Plumbers', 'ప్లంబర్లు'),
      sub('mechanics', 'Mechanics', 'మెకానిక్‌లు'),
      sub('carpenters', 'Carpenters', 'వడ్రంగులు'),
      sub('ac-repair', 'AC Repair', 'ఏసీ రిపేర్'),
      sub('computer-repair', 'Computer Repair', 'కంప్యూటర్ రిపేర్'),
      sub('home-services', 'Home Services', 'ఇంటి సేవలు'),
      sub('other-services', 'Other Local Services', 'ఇతర స్థానిక సేవలు'),
    ],
  },
  {
    key: 'others',
    name: { en: 'Other Items', te: 'ఇతర వస్తువులు' },
    icon: 'package',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand'],
    subcategories: [
      sub('other-items', 'Other Items', 'ఇతర వస్తువులు'),
      sub('toys', 'Toys & Games', 'బొమ్మలు & ఆటలు'),
      // Before ManaVignan: now their own categories (see `includes`).
      sub('books', 'Books', 'పుస్తకాలు', { legacy: true }),
      sub('sports', 'Sports Equipment', 'క్రీడా సామగ్రి', { legacy: true }),
      sub('musical-instruments', 'Musical Instruments', 'సంగీత వాయిద్యాలు', { legacy: true }),
    ],
  },
]);

export const CATEGORY_BY_KEY = new Map(MARKET_CATEGORIES.map((c) => [c.key, c]));

/** Categories with their own screen (Hostels, Rents), kept out of the general marketplace. */
export const SEPARATE_KEYS = Object.freeze(MARKET_CATEGORIES.filter((c) => c.separate).map((c) => c.key));

/** Older subcategories another category now lists, per category: `electronics` -> ['mobile-phones', ...]. */
const CLAIMED = new Map();
for (const c of MARKET_CATEGORIES) {
  for (const inc of c.includes ?? []) CLAIMED.set(inc.category, [...(CLAIMED.get(inc.category) ?? []), ...inc.subcategories]);
}

/**
 * Mongo filter for "ads in category `key`": its own ads (minus older subcategories another
 * category took over) plus the older pairs it includes.
 */
export function categoryFilter(key) {
  const cat = CATEGORY_BY_KEY.get(key);
  if (!cat) return { category: key };
  const claimed = CLAIMED.get(key) ?? [];
  const own = claimed.length ? { category: key, subcategory: { $nin: claimed } } : { category: key };
  const inc = (cat.includes ?? []).map((i) => ({ category: i.category, subcategory: { $in: i.subcategories } }));
  return inc.length ? { $or: [own, ...inc] } : own;
}

/** The category an ad is shown under now (a phone posted under Electronics > Mobile Phones -> mobiles). */
export function displayCategory(category, subcategory) {
  for (const c of MARKET_CATEGORIES) {
    if ((c.includes ?? []).some((i) => i.category === category && i.subcategories.includes(subcategory))) return c.key;
  }
  return category;
}

/** Statements a seller must confirm before posting (shown in the app, stored as `declaration: true`). */
export const DECLARATIONS = Object.freeze({
  animals: {
    en: 'I own this animal legally. It is healthy and well cared for, it is not a wild or protected animal, and it is not being sold for slaughter where the law forbids it.',
    te: 'ఈ జంతువు చట్టబద్ధంగా నాది. ఇది ఆరోగ్యంగా, బాగా సంరక్షించబడుతోంది. ఇది వన్యప్రాణి లేదా రక్షిత జంతువు కాదు, చట్టం నిషేధించిన చోట వధ కోసం అమ్మడం లేదు.',
  },
  seeds: {
    en: 'These seeds are labelled and lawfully sold, and they are not banned or genetically modified varieties that are not approved.',
    te: 'ఈ విత్తనాలకు లేబుల్ ఉంది, చట్టబద్ధంగా అమ్ముతున్నాను. ఇవి నిషేధిత లేదా అనుమతి లేని జన్యుమార్పిడి రకాలు కావు.',
  },
});

/**
 * Words that mark items ManaVignan does not allow: protected wildlife (Wild Life
 * (Protection) Act, 1972 - native birds, turtles, tortoises, wild animals and
 * their parts), weapons, drugs, counterfeit goods and prescription medicines.
 * A listing whose title or description contains one is refused with a clear
 * message; admins review everything else before it is published.
 */
export const PROHIBITED_TERMS = Object.freeze([
  // protected wildlife and wildlife products
  'parrot', 'parakeet', 'myna', 'mynah', 'munia', 'peacock', 'peafowl', 'owl', 'hornbill', 'star tortoise', 'tortoise', 'turtle',
  'deer', 'antler', 'monkey', 'langur', 'loris', 'mongoose', 'pangolin', 'python', 'cobra', 'monitor lizard',
  'tiger', 'leopard', 'elephant tusk', 'ivory', 'rhino', 'bear bile', 'shark fin', 'red sanders', 'red sandalwood', 'wildlife',
  // weapons and explosives
  'pistol', 'revolver', 'rifle', 'gun', 'ammunition', 'bullets', 'explosive', 'country bomb',
  // drugs and regulated substances
  'ganja', 'cannabis', 'marijuana', 'charas', 'heroin', 'cocaine', 'mdma', 'brown sugar', 'opium',
  'prescription medicine', 'schedule h', 'tramadol', 'codeine syrup',
  // counterfeit
  'first copy', 'replica', 'counterfeit', 'duplicate brand',
]);
