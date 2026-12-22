import type { FoodCategory } from '@sappbite/contracts';

export interface SeedFoodInput {
  name: string;
  slug: string;
  description: string;
  pricePaise: number;
  category: FoodCategory;
  imageKey: string;
  isAvailable: boolean;
  isActive: boolean;
}

export const SEED_FOODS: readonly SeedFoodInput[] = [
  // Salad (4)
  {
    name: 'Greek Garden Salad',
    slug: 'greek-garden-salad',
    description:
      'Crisp cucumber, cherry tomatoes, Kalamata olives, feta, and lemon-oregano dressing.',
    pricePaise: 21900,
    category: 'Salad',
    imageKey: 'salad-greek-garden',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Veg Caesar Crunch',
    slug: 'veg-caesar-crunch',
    description:
      'Romaine hearts, garlic herb croutons, shaved parmesan, and creamy Caesar drizzle.',
    pricePaise: 23900,
    category: 'Salad',
    imageKey: 'salad-veg-caesar',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Clover Quinoa Bowl',
    slug: 'clover-quinoa-bowl',
    description:
      'Tri-color quinoa, roasted sweet potato, baby spinach, and toasted sesame vinaigrette.',
    pricePaise: 25900,
    category: 'Salad',
    imageKey: 'salad-clover-quinoa',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Grilled Chicken Protein Salad',
    slug: 'grilled-chicken-protein-salad',
    description:
      'Herb-marinated grilled chicken breast over mixed greens, bell peppers, and mustard glaze.',
    pricePaise: 29900,
    category: 'Salad',
    imageKey: 'salad-chicken-protein',
    isAvailable: true,
    isActive: true,
  },

  // Rolls (4)
  {
    name: 'Lasagna Herb Roll',
    slug: 'lasagna-herb-roll',
    description:
      'Baked pasta roll stuffed with ricotta, spinach, and slow-simmered marinara sauce.',
    pricePaise: 22900,
    category: 'Rolls',
    imageKey: 'rolls-lasagna-herb',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Peri Peri Paneer Roll',
    slug: 'peri-peri-paneer-roll',
    description:
      'Flaky paratha wrap filled with smoky peri-peri paneer cubes, pickled onions, and mint mayo.',
    pricePaise: 19900,
    category: 'Rolls',
    imageKey: 'rolls-peri-peri-paneer',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Classic Chicken Kathi Roll',
    slug: 'classic-chicken-kathi-roll',
    description:
      'Char-grilled spiced chicken strips, egg-washed paratha, crunchy slaw, and green chutney.',
    pricePaise: 24900,
    category: 'Rolls',
    imageKey: 'rolls-chicken-kathi',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Crispy Veg Spring Rolls',
    slug: 'crispy-veg-spring-rolls',
    description:
      'Golden-fried pastry rolls packed with julienned cabbage, carrots, glass noodles, and sweet chili dip.',
    pricePaise: 16900,
    category: 'Rolls',
    imageKey: 'rolls-veg-spring',
    isAvailable: true,
    isActive: true,
  },

  // Dessert (4)
  {
    name: 'Ripple Berry Gelato',
    slug: 'ripple-berry-gelato',
    description:
      'Small-batch vanilla bean gelato swirled with tart raspberry and blueberry compote.',
    pricePaise: 17900,
    category: 'Dessert',
    imageKey: 'dessert-ripple-berry-gelato',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Belgian Chocolate Sundae',
    slug: 'belgian-chocolate-sundae',
    description:
      'Double dark chocolate scoops layered with warm fudge sauce and roasted hazelnuts.',
    pricePaise: 20900,
    category: 'Dessert',
    imageKey: 'dessert-chocolate-sundae',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Panna Cotta Berry Jar',
    slug: 'panna-cotta-berry-jar',
    description:
      'Silky vanilla cream pudding topped with chilled strawberry coulis and pistachio crumble.',
    pricePaise: 18900,
    category: 'Dessert',
    imageKey: 'dessert-panna-cotta-jar',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Mango Sorbet Cup',
    slug: 'mango-sorbet-cup',
    description: 'Refreshing Alphonso mango sorbet finished with fresh mint leaf and lime zest.',
    pricePaise: 15900,
    category: 'Dessert',
    imageKey: 'dessert-mango-sorbet',
    isAvailable: true,
    isActive: true,
  },

  // Sandwich (4)
  {
    name: 'Smoked Chicken Club Sandwich',
    slug: 'smoked-chicken-club-sandwich',
    description:
      'Triple-decker toasted sourdough with smoked chicken, cheddar, tomato, and herb aioli.',
    pricePaise: 23900,
    category: 'Sandwich',
    imageKey: 'sandwich-chicken-club',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Pesto Mozzarella Panini',
    slug: 'pesto-mozzarella-panini',
    description:
      'Pressed ciabatta with basil pesto, fresh mozzarella slices, and sun-dried tomatoes.',
    pricePaise: 21900,
    category: 'Sandwich',
    imageKey: 'sandwich-pesto-panini',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Mumbai Masala Toastie',
    slug: 'mumbai-masala-toastie',
    description:
      'Buttered grill sandwich with spiced potato mash, capsicum, onion, and coriander chutney.',
    pricePaise: 14900,
    category: 'Sandwich',
    imageKey: 'sandwich-mumbai-toastie',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Avocado Egg Brioche',
    slug: 'avocado-egg-brioche',
    description:
      'Warm toasted brioche bun with smashed avocado, soft-scrambled egg, and chili flakes.',
    pricePaise: 22900,
    category: 'Sandwich',
    imageKey: 'sandwich-avocado-brioche',
    isAvailable: true,
    isActive: true,
  },

  // Cake (4)
  {
    name: 'Classic Tiramisu Slice',
    slug: 'classic-tiramisu-slice',
    description:
      'Espresso-soaked sponge layered with whipped mascarpone cream and Dutch cocoa dusting.',
    pricePaise: 24900,
    category: 'Cake',
    imageKey: 'cake-classic-tiramisu',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Red Velvet Cream Cake',
    slug: 'red-velvet-cream-cake',
    description: 'Moist cocoa-tinted velvet sponge finished with tangy cream cheese frosting.',
    pricePaise: 22900,
    category: 'Cake',
    imageKey: 'cake-red-velvet',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Butterscotch Caramel Pastry',
    slug: 'butterscotch-caramel-pastry',
    description: 'Light vanilla sponge layered with praline crunch and salted butterscotch cream.',
    pricePaise: 17900,
    category: 'Cake',
    imageKey: 'cake-butterscotch',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Baked Blueberry Cheesecake',
    slug: 'baked-blueberry-cheesecake',
    description:
      'Rich New York-style cheesecake on a graham crust topped with wild blueberry glaze.',
    pricePaise: 26900,
    category: 'Cake',
    imageKey: 'cake-blueberry-cheesecake',
    isAvailable: true,
    isActive: true,
  },

  // Pure Veg (4)
  {
    name: 'Garlic Mushroom Stir-Fry',
    slug: 'garlic-mushroom-stir-fry',
    description:
      'Button mushrooms tossed in roasted garlic butter, thyme, and cracked black pepper.',
    pricePaise: 22900,
    category: 'Pure Veg',
    imageKey: 'pureveg-garlic-mushroom',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Paneer Tikka Masala Bowl',
    slug: 'paneer-tikka-masala-bowl',
    description:
      'Tandoor-charred cottage cheese simmered in spiced tomato-cashew gravy with jeera rice.',
    pricePaise: 27900,
    category: 'Pure Veg',
    imageKey: 'pureveg-paneer-tikka-bowl',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Mediterranean Zucchini Medley',
    slug: 'mediterranean-zucchini-medley',
    description:
      'Charred zucchini, chickpeas, bell peppers, and herbed couscous with tahini drizzle.',
    pricePaise: 23900,
    category: 'Pure Veg',
    imageKey: 'pureveg-zucchini-medley',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Dal Tadka Khichdi Pot',
    slug: 'dal-tadka-khichdi-pot',
    description:
      'Comforting yellow lentil and basmati rice pot tempered with cumin, ghee, and garlic.',
    pricePaise: 19900,
    category: 'Pure Veg',
    imageKey: 'pureveg-dal-khichdi',
    isAvailable: true,
    isActive: true,
  },

  // Pasta (4)
  {
    name: 'Creamy Cheese Penne',
    slug: 'creamy-cheese-penne',
    description: 'Al dente penne coated in four-cheese alfredo sauce with sweet corn and parsley.',
    pricePaise: 26900,
    category: 'Pasta',
    imageKey: 'pasta-creamy-cheese',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Arrabbiata Chili Rigatoni',
    slug: 'arrabbiata-chili-rigatoni',
    description:
      'Rigatoni pasta in fiery crushed tomato, garlic, red chili, and extra-virgin olive oil sauce.',
    pricePaise: 24900,
    category: 'Pasta',
    imageKey: 'pasta-arrabbiata-rigatoni',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Truffle Mushroom Fettuccine',
    slug: 'truffle-mushroom-fettuccine',
    description:
      'Ribbon fettuccine tossed with cremini mushrooms, cream, parmesan, and truffle aroma.',
    pricePaise: 31900,
    category: 'Pasta',
    imageKey: 'pasta-truffle-fettuccine',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Basil Pesto Fusilli',
    slug: 'basil-pesto-fusilli',
    description: 'Spiral fusilli with fresh Genovese basil pesto, pine nuts, and cherry tomatoes.',
    pricePaise: 25900,
    category: 'Pasta',
    imageKey: 'pasta-basil-pesto',
    isAvailable: true,
    isActive: true,
  },

  // Noodles (4)
  {
    name: 'Butter Garlic Hakka Noodles',
    slug: 'butter-garlic-hakka-noodles',
    description:
      'Wok-tossed noodles with burnt garlic, spring onions, bok choy, and toasted sesame.',
    pricePaise: 21900,
    category: 'Noodles',
    imageKey: 'noodles-butter-garlic',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Schezwan Veg Chowmein',
    slug: 'schezwan-veg-chowmein',
    description:
      'High-flame street-style noodles tossed with cabbage, peppers, and house Schezwan chili paste.',
    pricePaise: 22900,
    category: 'Noodles',
    imageKey: 'noodles-schezwan-veg',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Spicy Chicken Ramen Bowl',
    slug: 'spicy-chicken-ramen-bowl',
    description:
      'Wheat noodles in rich miso-chili broth topped with grilled chicken, scallions, and nori.',
    pricePaise: 32900,
    category: 'Noodles',
    imageKey: 'noodles-chicken-ramen',
    isAvailable: true,
    isActive: true,
  },
  {
    name: 'Thai Basil Pad Kee Mao',
    slug: 'thai-basil-pad-kee-mao',
    description:
      'Flat rice noodles stir-fried with holy basil, baby corn, soy glaze, and crushed peanuts.',
    pricePaise: 24900,
    category: 'Noodles',
    imageKey: 'noodles-thai-basil',
    isAvailable: true,
    isActive: true,
  },
];
