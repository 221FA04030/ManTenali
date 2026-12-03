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
});

const PROPERTY_LIVING = ['houses-sale', 'houses-rent', 'flats-sale', 'flats-rent', 'single-rooms', 'pg-hostels'];
const PROPERTY_LAND = ['open-plots', 'agricultural-land'];
const MOTOR_VEHICLES = ['motorcycles', 'scooters', 'cars', 'tractors', 'commercial-vehicles', 'other-vehicles'];

export const MARKET_CATEGORIES = Object.freeze([
  {
    key: 'electronics',
    name: { en: 'Electronics', te: 'ఎలక్ట్రానిక్స్' },
    icon: 'smartphone',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand', 'model'],
    subcategories: [
      sub('mobile-phones', 'Mobile Phones', 'మొబైల్ ఫోన్లు'),
      sub('laptops', 'Laptops', 'ల్యాప్‌టాప్‌లు'),
      sub('desktops', 'Desktop Computers', 'డెస్క్‌టాప్ కంప్యూటర్లు'),
      sub('tablets', 'Tablets', 'టాబ్లెట్లు'),
      sub('televisions', 'Televisions', 'టీవీలు'),
      sub('refrigerators', 'Refrigerators', 'రిఫ్రిజిరేటర్లు'),
      sub('washing-machines', 'Washing Machines', 'వాషింగ్ మెషీన్లు'),
      sub('air-conditioners', 'Air Conditioners', 'ఏసీలు'),
      sub('cameras', 'Cameras', 'కెమెరాలు'),
      sub('other-electronics', 'Other Electronics', 'ఇతర ఎలక్ట్రానిక్స్'),
    ],
  },
  {
    key: 'properties',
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
    name: { en: 'Vehicles', te: 'వాహనాలు' },
    icon: 'car',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand', 'model', 'year', 'kmDriven', 'fuel', 'owners'],
    when: { kmDriven: { subcategories: MOTOR_VEHICLES }, fuel: { subcategories: MOTOR_VEHICLES }, owners: { subcategories: MOTOR_VEHICLES } },
    required: ['brand', 'year', 'kmDriven', 'fuel'],
    subcategories: [
      sub('motorcycles', 'Motorcycles', 'మోటార్ సైకిళ్లు'),
      sub('scooters', 'Scooters', 'స్కూటర్లు'),
      sub('cars', 'Cars', 'కార్లు'),
      sub('bicycles', 'Bicycles', 'సైకిళ్లు'),
      sub('tractors', 'Tractors', 'ట్రాక్టర్లు'),
      sub('commercial-vehicles', 'Commercial Vehicles', 'వాణిజ్య వాహనాలు'),
      sub('other-vehicles', 'Other Vehicles', 'ఇతర వాహనాలు'),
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
      sub('sofas', 'Sofas', 'సోఫాలు'),
      sub('beds', 'Beds', 'మంచాలు'),
      sub('tables', 'Tables', 'టేబుళ్లు'),
      sub('chairs', 'Chairs', 'కుర్చీలు'),
      sub('wardrobes', 'Wardrobes', 'బీరువాలు'),
      sub('office-furniture', 'Office Furniture', 'ఆఫీస్ ఫర్నిచర్'),
      sub('kitchen-furniture', 'Kitchen Furniture', 'వంటగది ఫర్నిచర్'),
      sub('other-furniture', 'Other Furniture', 'ఇతర ఫర్నిచర్'),
    ],
  },
  {
    key: 'agriculture',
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
    ],
  },
  {
    key: 'services',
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
    name: { en: 'Others', te: 'ఇతరాలు' },
    icon: 'package',
    listingTypes: ['sale', 'rent'],
    condition: true,
    attributes: ['brand'],
    subcategories: [
      sub('books', 'Books', 'పుస్తకాలు'),
      sub('sports', 'Sports Equipment', 'క్రీడా సామగ్రి'),
      sub('musical-instruments', 'Musical Instruments', 'సంగీత వాయిద్యాలు'),
      sub('toys', 'Toys', 'బొమ్మలు'),
      sub('other-items', 'Other Items', 'ఇతర వస్తువులు'),
    ],
  },
]);

export const CATEGORY_BY_KEY = new Map(MARKET_CATEGORIES.map((c) => [c.key, c]));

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
 * Words that mark items Mana Tenali does not allow: protected wildlife (Wild Life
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
