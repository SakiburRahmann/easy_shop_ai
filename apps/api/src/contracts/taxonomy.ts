/**
 * Store category taxonomy — EXACTLY as specified in PRD §3.5.
 * This is a shared contract: DB seed, API validation and all clients must agree.
 * Slugs are derived mechanically (kebab-case); do not rename — store records
 * reference these slugs persistently.
 */
export interface Subcategory {
  name: string;
  slug: string;
}

export interface Category {
  name: string;
  slug: string;
  subcategories: Subcategory[];
}

/**
 * Slug convention must MATCH Lane 1's seeded taxonomy exactly (verified against
 * the live DB: fashion-apparel, digital-products-b2b, home-decor-lighting):
 * lowercase, accents transliterated (é -> e), "&" REMOVED (not expanded),
 * non-alphanumerics -> single dashes, trimmed.
 */
const slugify = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip combining accents
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const sub = (name: string): Subcategory => ({ name, slug: slugify(name) });
const cat = (name: string, subs: string[]): Category => ({
  name,
  slug: slugify(name),
  subcategories: subs.map(sub),
});

export const CATEGORIES: readonly Category[] = [
  cat('Fashion & Apparel', [
    'Clothing Store', 'Footwear Store', 'Accessories & Jewelry', 'Bags & Luggage',
    'Kids & Baby Wear', 'Other Fashion & Apparel',
  ]),
  cat('Beauty & Personal Care', [
    'Cosmetics & Makeup', 'Skincare & Bath', 'Hair Care & Salons', 'Fragrances',
    'Spas & Wellness', 'Other Beauty & Personal Care',
  ]),
  cat('Home & Living', [
    'Furniture Store', 'Home Decor & Lighting', 'Kitchen & Dining', 'Bedding & Linens',
    'Garden & Outdoor', 'Home Improvement & Hardware', 'Other Home & Living',
  ]),
  cat('Food & Drink', [
    'Restaurant & Café', 'Bakery & Desserts', 'Specialty Food & Groceries',
    'Catering & Meal Prep', 'Other Food & Drink',
  ]),
  cat('Electronics & Tech', [
    'Phones, Tablets & Computers', 'Audio, Cameras & Gadgets', 'Home Appliances',
    'Tech Accessories & Repair', 'Other Electronics & Tech',
  ]),
  cat('Health & Fitness', [
    'Health & Wellness Products', 'Vitamins & Supplements', 'Gyms & Fitness Studios',
    'Sports & Outdoor Gear', 'Other Health & Fitness',
  ]),
  cat('Baby, Kids & Toys', [
    'Baby & Toddler Store', 'Toys & Games', 'School & Kids Supplies',
    'Other Baby, Kids & Toys',
  ]),
  cat('Pets', [
    'Pet Store & Supplies', 'Pet Grooming & Care', 'Other Pets',
  ]),
  cat('Art, Crafts & Media', [
    'Art & Prints', 'Handmade & Crafts', 'Books & Stationery',
    'Photography & Creative Studios', 'Other Art, Crafts & Media',
  ]),
  cat('Automotive & Transport', [
    'Auto Parts & Accessories', 'Car Wash, Detailing & Repair',
    'Vehicle Rentals & Transport', 'Other Automotive & Transport',
  ]),
  cat('Services, Bookings & Events', [
    'Consulting & Agency Services', 'Home & Trade Services', 'Events, Venues & Rentals',
    'Classes, Coaching & Appointments', 'Other Services, Bookings & Events',
  ]),
  cat('Digital Products & B2B', [
    'Digital Downloads, Courses & Software', 'Wholesale & B2B Supply',
    'Other Digital Products & B2B',
  ]),
  cat('Other / General Business', [
    'General Store / Everything Else',
  ]),
];

export const CATEGORY_NAMES: readonly string[] = CATEGORIES.map((c) => c.name);
export const CATEGORY_SLUGS: readonly string[] = CATEGORIES.map((c) => c.slug);

export function findCategory(slug: string): Category | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

export function findSubcategory(categorySlug: string, subSlug: string): Subcategory | undefined {
  return findCategory(categorySlug)?.subcategories.find((s) => s.slug === subSlug);
}

/** Flat list of every subcategory slug, for validation. */
export const ALL_SUBCATEGORY_SLUGS: readonly string[] = CATEGORIES.flatMap((c) =>
  c.subcategories.map((s) => s.slug),
);
