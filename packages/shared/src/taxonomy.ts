export interface SubcategorySpec {
  id: string;
  name: string;
}

export interface CategorySpec {
  id: string;
  name: string;
  icon: string;
  description: string;
  subcategories: SubcategorySpec[];
}

export const BUSINESS_TAXONOMY: readonly CategorySpec[] = [
  {
    id: 'fashion-apparel',
    name: 'Fashion & Apparel',
    icon: 'shirt',
    description: 'Apparel, footwear, accessories, bags, and children wear.',
    subcategories: [
      { id: 'clothing-store', name: 'Clothing Store' },
      { id: 'footwear-store', name: 'Footwear Store' },
      { id: 'accessories-jewelry', name: 'Accessories & Jewelry' },
      { id: 'bags-luggage', name: 'Bags & Luggage' },
      { id: 'kids-baby-wear', name: 'Kids & Baby Wear' },
      { id: 'other-fashion-apparel', name: 'Other Fashion & Apparel' },
    ],
  },
  {
    id: 'beauty-personal-care',
    name: 'Beauty & Personal Care',
    icon: 'sparkles',
    description: 'Cosmetics, skincare, hair care, fragrances, and wellness spas.',
    subcategories: [
      { id: 'cosmetics-makeup', name: 'Cosmetics & Makeup' },
      { id: 'skincare-bath', name: 'Skincare & Bath' },
      { id: 'hair-care-salons', name: 'Hair Care & Salons' },
      { id: 'fragrances', name: 'Fragrances' },
      { id: 'spas-wellness', name: 'Spas & Wellness' },
      { id: 'other-beauty-personal-care', name: 'Other Beauty & Personal Care' },
    ],
  },
  {
    id: 'home-living',
    name: 'Home & Living',
    icon: 'sofa',
    description: 'Furniture, lighting, kitchenware, bedding, garden, and hardware.',
    subcategories: [
      { id: 'furniture-store', name: 'Furniture Store' },
      { id: 'home-decor-lighting', name: 'Home Decor & Lighting' },
      { id: 'kitchen-dining', name: 'Kitchen & Dining' },
      { id: 'bedding-linens', name: 'Bedding & Linens' },
      { id: 'garden-outdoor', name: 'Garden & Outdoor' },
      { id: 'home-improvement-hardware', name: 'Home Improvement & Hardware' },
      { id: 'other-home-living', name: 'Other Home & Living' },
    ],
  },
  {
    id: 'food-drink',
    name: 'Food & Drink',
    icon: 'utensils',
    description: 'Restaurants, cafes, bakeries, specialty groceries, and catering.',
    subcategories: [
      { id: 'restaurant-cafe', name: 'Restaurant & Café' },
      { id: 'bakery-desserts', name: 'Bakery & Desserts' },
      { id: 'specialty-food-groceries', name: 'Specialty Food & Groceries' },
      { id: 'catering-meal-prep', name: 'Catering & Meal Prep' },
      { id: 'other-food-drink', name: 'Other Food & Drink' },
    ],
  },
  {
    id: 'electronics-tech',
    name: 'Electronics & Tech',
    icon: 'cpu',
    description: 'Phones, computers, audio, cameras, appliances, and tech repair.',
    subcategories: [
      { id: 'phones-tablets-computers', name: 'Phones, Tablets & Computers' },
      { id: 'audio-cameras-gadgets', name: 'Audio, Cameras & Gadgets' },
      { id: 'home-appliances', name: 'Home Appliances' },
      { id: 'tech-accessories-repair', name: 'Tech Accessories & Repair' },
      { id: 'other-electronics-tech', name: 'Other Electronics & Tech' },
    ],
  },
  {
    id: 'health-fitness',
    name: 'Health & Fitness',
    icon: 'heart-pulse',
    description: 'Wellness products, supplements, gyms, and sports gear.',
    subcategories: [
      { id: 'health-wellness-products', name: 'Health & Wellness Products' },
      { id: 'vitamins-supplements', name: 'Vitamins & Supplements' },
      { id: 'gyms-fitness-studios', name: 'Gyms & Fitness Studios' },
      { id: 'sports-outdoor-gear', name: 'Sports & Outdoor Gear' },
      { id: 'other-health-fitness', name: 'Other Health & Fitness' },
    ],
  },
  {
    id: 'baby-kids-toys',
    name: 'Baby, Kids & Toys',
    icon: 'baby',
    description: 'Baby gear, toys, games, and school supplies.',
    subcategories: [
      { id: 'baby-toddler-store', name: 'Baby & Toddler Store' },
      { id: 'toys-games', name: 'Toys & Games' },
      { id: 'school-kids-supplies', name: 'School & Kids Supplies' },
      { id: 'other-baby-kids-toys', name: 'Other Baby, Kids & Toys' },
    ],
  },
  {
    id: 'pets',
    name: 'Pets',
    icon: 'paw-print',
    description: 'Pet food, supplies, grooming, and animal care.',
    subcategories: [
      { id: 'pet-store-supplies', name: 'Pet Store & Supplies' },
      { id: 'pet-grooming-care', name: 'Pet Grooming & Care' },
      { id: 'other-pets', name: 'Other Pets' },
    ],
  },
  {
    id: 'art-crafts-media',
    name: 'Art, Crafts & Media',
    icon: 'palette',
    description: 'Art prints, handmade crafts, books, stationery, and creative studios.',
    subcategories: [
      { id: 'art-prints', name: 'Art & Prints' },
      { id: 'handmade-crafts', name: 'Handmade & Crafts' },
      { id: 'books-stationery', name: 'Books & Stationery' },
      { id: 'photography-creative-studios', name: 'Photography & Creative Studios' },
      { id: 'other-art-crafts-media', name: 'Other Art, Crafts & Media' },
    ],
  },
  {
    id: 'automotive-transport',
    name: 'Automotive & Transport',
    icon: 'car',
    description: 'Auto parts, car detailing, repair, and vehicle rentals.',
    subcategories: [
      { id: 'auto-parts-accessories', name: 'Auto Parts & Accessories' },
      { id: 'car-wash-detailing-repair', name: 'Car Wash, Detailing & Repair' },
      { id: 'vehicle-rentals-transport', name: 'Vehicle Rentals & Transport' },
      { id: 'other-automotive-transport', name: 'Other Automotive & Transport' },
    ],
  },
  {
    id: 'services-bookings-events',
    name: 'Services, Bookings & Events',
    icon: 'calendar-check',
    description: 'Consulting, home trades, event venues, classes, and coaching.',
    subcategories: [
      { id: 'consulting-agency-services', name: 'Consulting & Agency Services' },
      { id: 'home-trade-services', name: 'Home & Trade Services' },
      { id: 'events-venues-rentals', name: 'Events, Venues & Rentals' },
      { id: 'classes-coaching-appointments', name: 'Classes, Coaching & Appointments' },
      { id: 'other-services-bookings-events', name: 'Other Services, Bookings & Events' },
    ],
  },
  {
    id: 'digital-products-b2b',
    name: 'Digital Products & B2B',
    icon: 'layers',
    description: 'Digital downloads, courses, software, and wholesale B2B supply.',
    subcategories: [
      { id: 'digital-downloads-courses-software', name: 'Digital Downloads, Courses & Software' },
      { id: 'wholesale-b2b-supply', name: 'Wholesale & B2B Supply' },
      { id: 'other-digital-products-b2b', name: 'Other Digital Products & B2B' },
    ],
  },
  {
    id: 'other-general',
    name: 'Other / General Business',
    icon: 'store',
    description: 'General retail stores and multi-department shops.',
    subcategories: [
      { id: 'general-store', name: 'General Store / Everything Else' },
    ],
  },
] as const;

export function findCategoryById(categoryId: string): CategorySpec | undefined {
  return BUSINESS_TAXONOMY.find((c) => c.id === categoryId);
}

export function findSubcategoryById(
  categoryId: string,
  subcategoryId: string
): SubcategorySpec | undefined {
  const cat = findCategoryById(categoryId);
  return cat?.subcategories.find((s) => s.id === subcategoryId);
}

export function isValidCategoryPair(categoryId: string, subcategoryId: string): boolean {
  return Boolean(findSubcategoryById(categoryId, subcategoryId));
}
