require("dotenv").config();
const { PrismaClient } = require("@prisma/client");
const { PrismaMariaDb } = require("@prisma/adapter-mariadb");

const databaseUrl = new URL(process.env.DATABASE_URL);

const adapter = new PrismaMariaDb({
  host: databaseUrl.hostname,
  port: Number(databaseUrl.port || 3306),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: databaseUrl.pathname.slice(1),
  connectionLimit: 5
});

const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("🌱 Starting seed...");

  // Clean existing data (respecting foreign key constraints)
  await prisma.orderitem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.review.deleteMany();
  await prisma.product.deleteMany();
  await prisma.miniCategory.deleteMany();
  await prisma.category.deleteMany();
  await prisma.shop.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.heroBanner.deleteMany();

  console.log("✅ Cleaned existing data");

  // ===== BRANDS =====
  const brands = await Promise.all([
    prisma.brand.create({ data: { name: "Ganesha Grace" } }),
    prisma.brand.create({ data: { name: "Pond's" } }),
    prisma.brand.create({ data: { name: "Nivea" } }),
    prisma.brand.create({ data: { name: "Himalaya" } }),
    prisma.brand.create({ data: { name: "Biotique" } }),
  ]);
  console.log(`✅ Created ${brands.length} brands`);

  // ===== SHOPS =====
  const shops = await Promise.all([
    prisma.shop.create({
      data: {
        name: "Face Care",
        slug: "face-care",
        description: "Complete facial care solutions for radiant skin",
        imageUrl: "/images/shops/face-care.jpg",
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.shop.create({
      data: {
        name: "Body Care",
        slug: "body-care",
        description: "Nourishing body care for head-to-toe wellness",
        imageUrl: "/images/shops/body-care.jpg",
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.shop.create({
      data: {
        name: "Hair Care",
        slug: "hair-care",
        description: "Professional hair care for healthy, beautiful hair",
        imageUrl: "/images/shops/hair-care.jpg",
        sortOrder: 3,
        isActive: true,
      },
    }),
    prisma.shop.create({
      data: {
        name: "Men's Grooming",
        slug: "mens-grooming",
        description: "Essential grooming products for the modern man",
        imageUrl: "/images/shops/mens-grooming.jpg",
        sortOrder: 4,
        isActive: true,
      },
    }),
  ]);
  console.log(`✅ Created ${shops.length} shops`);

  // ===== CATEGORIES (Face Care shop) =====
  const faceCareShop = shops[0];
  const bodyCareShop = shops[1];
  const hairCareShop = shops[2];
  const mensGroomingShop = shops[3];

  // Face Care - Top Level Categories
  const faceCategories = await Promise.all([
    prisma.category.create({
      data: {
        name: "Cleansers",
        slug: "cleansers",
        description: "Gentle cleansers for every skin type",
        imageUrl: "/images/categories/cleansers.jpg",
        shopId: faceCareShop.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Moisturizers",
        slug: "moisturizers",
        description: "Hydrating moisturizers for day & night",
        imageUrl: "/images/categories/moisturizers.jpg",
        shopId: faceCareShop.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Serums & Treatments",
        slug: "serums-treatments",
        description: "Targeted serums for specific skin concerns",
        imageUrl: "/images/categories/serums.jpg",
        shopId: faceCareShop.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Sun Protection",
        slug: "sun-protection",
        description: "SPF protection for daily defense",
        imageUrl: "/images/categories/sun-protection.jpg",
        shopId: faceCareShop.id,
        sortOrder: 4,
        isActive: true,
      },
    }),
  ]);
  console.log(`✅ Created ${faceCategories.length} face care categories`);

  // Body Care - Top Level Categories
  const bodyCategories = await Promise.all([
    prisma.category.create({
      data: {
        name: "Body Wash",
        slug: "body-wash",
        description: "Refreshing body washes and shower gels",
        imageUrl: "/images/categories/body-wash.jpg",
        shopId: bodyCareShop.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Body Lotions",
        slug: "body-lotions",
        description: "Deeply moisturizing body lotions & creams",
        imageUrl: "/images/categories/body-lotions.jpg",
        shopId: bodyCareShop.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Hand & Foot Care",
        slug: "hand-foot-care",
        description: "Specialized care for hands and feet",
        imageUrl: "/images/categories/hand-foot.jpg",
        shopId: bodyCareShop.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);
  console.log(`✅ Created ${bodyCategories.length} body care categories`);

  // Hair Care - Top Level Categories
  const hairCategories = await Promise.all([
    prisma.category.create({
      data: {
        name: "Shampoo",
        slug: "shampoo",
        description: "Cleansing shampoos for all hair types",
        imageUrl: "/images/categories/shampoo.jpg",
        shopId: hairCareShop.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Conditioner",
        slug: "conditioner",
        description: "Nourishing conditioners for soft hair",
        imageUrl: "/images/categories/conditioner.jpg",
        shopId: hairCareShop.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Hair Oil & Serum",
        slug: "hair-oil-serum",
        description: "Treatment oils and serums for hair health",
        imageUrl: "/images/categories/hair-oil.jpg",
        shopId: hairCareShop.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);
  console.log(`✅ Created ${hairCategories.length} hair care categories`);

  // Men's Grooming - Top Level Categories
  const menCategories = await Promise.all([
    prisma.category.create({
      data: {
        name: "Face Wash",
        slug: "mens-face-wash",
        description: "Deep cleansing face washes for men",
        imageUrl: "/images/categories/mens-face-wash.jpg",
        shopId: mensGroomingShop.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Beard Care",
        slug: "beard-care",
        description: "Beard oils, balms and grooming kits",
        imageUrl: "/images/categories/beard-care.jpg",
        shopId: mensGroomingShop.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.category.create({
      data: {
        name: "Shaving",
        slug: "shaving",
        description: "Shaving creams, foams and aftershaves",
        imageUrl: "/images/categories/shaving.jpg",
        shopId: mensGroomingShop.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);
  console.log(`✅ Created ${menCategories.length} men's grooming categories`);

  // ===== MINI-CATEGORIES =====
  // Cleansers sub-mini-categories
  const cleansers = faceCategories[0];
  const cleanserMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Face Wash",
        slug: "face-wash",
        description: "Daily face washes for all skin types",
        imageUrl: "/images/mini-categories/face-wash.jpg",
        categoryId: cleansers.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Cleansing Oil",
        slug: "cleansing-oil",
        description: "Oil-based cleansers for makeup removal",
        imageUrl: "/images/mini-categories/cleansing-oil.jpg",
        categoryId: cleansers.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Micellar Water",
        slug: "micellar-water",
        description: "Gentle no-rinse cleansing water",
        imageUrl: "/images/mini-categories/micellar-water.jpg",
        categoryId: cleansers.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);

  // Moisturizers mini-categories
  const moisturizers = faceCategories[1];
  const moisturizerMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Day Cream",
        slug: "day-cream",
        description: "Lightweight day creams with SPF",
        imageUrl: "/images/mini-categories/day-cream.jpg",
        categoryId: moisturizers.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Night Cream",
        slug: "night-cream",
        description: "Rich night creams for overnight repair",
        imageUrl: "/images/mini-categories/night-cream.jpg",
        categoryId: moisturizers.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Gel Moisturizer",
        slug: "gel-moisturizer",
        description: "Lightweight gel formulas for oily skin",
        imageUrl: "/images/mini-categories/gel-moisturizer.jpg",
        categoryId: moisturizers.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);

  // Serums mini-categories
  const serums = faceCategories[2];
  const serumMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Vitamin C",
        slug: "vitamin-c",
        description: "Brightening vitamin C serums",
        imageUrl: "/images/mini-categories/vitamin-c.jpg",
        categoryId: serums.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Hyaluronic Acid",
        slug: "hyaluronic-acid",
        description: "Hydrating hyaluronic acid serums",
        imageUrl: "/images/mini-categories/hyaluronic-acid.jpg",
        categoryId: serums.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Retinol",
        slug: "retinol",
        description: "Anti-aging retinol treatments",
        imageUrl: "/images/mini-categories/retinol.jpg",
        categoryId: serums.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);

  // Sun Protection mini-categories
  const sunProtection = faceCategories[3];
  const sunMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "SPF 30",
        slug: "spf-30",
        description: "Daily SPF 30 protection",
        imageUrl: "/images/mini-categories/spf-30.jpg",
        categoryId: sunProtection.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "SPF 50",
        slug: "spf-50",
        description: "High protection SPF 50+",
        imageUrl: "/images/mini-categories/spf-50.jpg",
        categoryId: sunProtection.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Tinted Sunscreen",
        slug: "tinted-sunscreen",
        description: "Sunscreen with light coverage",
        imageUrl: "/images/mini-categories/tinted-sunscreen.jpg",
        categoryId: sunProtection.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);

  // Body Wash mini-categories
  const bodyWash = bodyCategories[0];
  const bodyWashMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Shower Gel",
        slug: "shower-gel",
        description: "Refreshing shower gels",
        imageUrl: "/images/mini-categories/shower-gel.jpg",
        categoryId: bodyWash.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Body Scrub",
        slug: "body-scrub",
        description: "Exfoliating body scrubs",
        imageUrl: "/images/mini-categories/body-scrub.jpg",
        categoryId: bodyWash.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
  ]);

  // Body Lotions mini-categories
  const bodyLotions = bodyCategories[1];
  const bodyLotionMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Daily Lotion",
        slug: "daily-lotion",
        description: "Lightweight daily body lotions",
        imageUrl: "/images/mini-categories/daily-lotion.jpg",
        categoryId: bodyLotions.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Body Butter",
        slug: "body-butter",
        description: "Rich body butters for dry skin",
        imageUrl: "/images/mini-categories/body-butter.jpg",
        categoryId: bodyLotions.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
  ]);

  // Shampoo mini-categories
  const shampoo = hairCategories[0];
  const shampooMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Anti-Dandruff",
        slug: "anti-dandruff",
        description: "Dandruff control shampoos",
        imageUrl: "/images/mini-categories/anti-dandruff.jpg",
        categoryId: shampoo.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Damage Repair",
        slug: "damage-repair",
        description: "Repairing shampoos for damaged hair",
        imageUrl: "/images/mini-categories/damage-repair.jpg",
        categoryId: shampoo.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Volume Boost",
        slug: "volume-boost",
        description: "Volumizing shampoos for fine hair",
        imageUrl: "/images/mini-categories/volume-boost.jpg",
        categoryId: shampoo.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);

  // Men's Face Wash mini-categories
  const mensFaceWash = menCategories[0];
  const mensFaceWashMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Oil Control",
        slug: "oil-control",
        description: "Oil controlling face washes",
        imageUrl: "/images/mini-categories/oil-control.jpg",
        categoryId: mensFaceWash.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Charcoal Deep Clean",
        slug: "charcoal-deep-clean",
        description: "Charcoal based deep cleansing",
        imageUrl: "/images/mini-categories/charcoal.jpg",
        categoryId: mensFaceWash.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
  ]);

  // Beard Care mini-categories
  const beardCare = menCategories[1];
  const beardMinis = await Promise.all([
    prisma.miniCategory.create({
      data: {
        name: "Beard Oil",
        slug: "beard-oil",
        description: "Nourishing beard oils",
        imageUrl: "/images/mini-categories/beard-oil.jpg",
        categoryId: beardCare.id,
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Beard Balm",
        slug: "beard-balm",
        description: "Styling beard balms",
        imageUrl: "/images/mini-categories/beard-balm.jpg",
        categoryId: beardCare.id,
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.miniCategory.create({
      data: {
        name: "Beard Wash",
        slug: "beard-wash",
        description: "Gentle beard cleansers",
        imageUrl: "/images/mini-categories/beard-wash.jpg",
        categoryId: beardCare.id,
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);

  console.log("✅ Created mini-categories");

  // ===== PRODUCTS =====
  const allMiniCategories = [
    ...cleanserMinis,
    ...moisturizerMinis,
    ...serumMinis,
    ...sunMinis,
    ...bodyWashMinis,
    ...bodyLotionMinis,
    ...shampooMinis,
    ...mensFaceWashMinis,
    ...beardMinis,
  ];

  // Map mini-categories by slug for easy lookup
  const miniBySlug = Object.fromEntries(allMiniCategories.map(m => [m.slug, m]));

  const products = [
    // Face Wash products
    {
      name: "Gentle Foaming Face Wash",
      description: "A gentle, pH-balanced foaming cleanser that removes impurities without stripping skin's natural moisture. Suitable for all skin types including sensitive skin.",
      price: 299,
      originalPrice: 349,
      stock: 50,
      imageUrl: "/images/products/face-wash-gentle.jpg",
      categoryId: cleansers.id,
      brandId: brands[0].id, // Ganesha Grace
      miniCategoryId: miniBySlug["face-wash"].id,
      featured: true,
      onSale: true,
      rating: 4.5,
    },
    {
      name: "Deep Clean Charcoal Face Wash",
      description: "Activated charcoal draws out deep-seated impurities, excess oil, and toxins. Leaves skin feeling fresh and clean without over-drying.",
      price: 349,
      originalPrice: 399,
      stock: 40,
      imageUrl: "/images/products/face-wash-charcoal.jpg",
      categoryId: cleansers.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["face-wash"].id,
      featured: true,
      onSale: true,
      rating: 4.3,
    },
    {
      name: "Hydrating Cleansing Oil",
      description: "Luxurious oil-to-milk cleanser that dissolves makeup, sunscreen, and impurities while nourishing skin with botanical oils.",
      price: 599,
      stock: 30,
      imageUrl: "/images/products/cleansing-oil.jpg",
      categoryId: cleansers.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["cleansing-oil"].id,
      featured: false,
      onSale: false,
      rating: 4.7,
    },
    {
      name: "Micellar Cleansing Water",
      description: "Ultra-gentle no-rinse formula with micelles that attract dirt and makeup like a magnet. Perfect for sensitive skin and travel.",
      price: 249,
      stock: 60,
      imageUrl: "/images/products/micellar-water.jpg",
      categoryId: cleansers.id,
      brandId: brands[1].id, // Pond's
      miniCategoryId: miniBySlug["micellar-water"].id,
      featured: false,
      onSale: false,
      rating: 4.2,
    },

    // Day Cream products
    {
      name: "Daily Glow Day Cream SPF 30",
      description: "Lightweight day cream with broad-spectrum SPF 30 protection. Enriched with niacinamide and vitamin E for radiant, protected skin all day.",
      price: 499,
      originalPrice: 599,
      stock: 35,
      imageUrl: "/images/products/day-cream-spf30.jpg",
      categoryId: moisturizers.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["day-cream"].id,
      featured: true,
      onSale: true,
      rating: 4.6,
    },
    {
      name: "Brightening Vitamin C Day Cream",
      description: "Day cream infused with stabilized vitamin C to brighten dark spots and even skin tone while providing hydration.",
      price: 549,
      stock: 25,
      imageUrl: "/images/products/vitamin-c-day-cream.jpg",
      categoryId: moisturizers.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["day-cream"].id,
      featured: false,
      onSale: false,
      rating: 4.4,
    },

    // Night Cream products
    {
      name: "Repair & Renew Night Cream",
      description: "Rich night cream with peptides and ceramides that work overnight to repair skin barrier and reduce fine lines.",
      price: 699,
      stock: 30,
      imageUrl: "/images/products/night-cream.jpg",
      categoryId: moisturizers.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["night-cream"].id,
      featured: true,
      onSale: false,
      rating: 4.8,
    },

    // Gel Moisturizer
    {
      name: "Oil-Free Gel Moisturizer",
      description: "Ultra-lightweight water-gel formula that hydrates without clogging pores. Perfect for oily and combination skin.",
      price: 399,
      stock: 45,
      imageUrl: "/images/products/gel-moisturizer.jpg",
      categoryId: moisturizers.id,
      brandId: brands[2].id, // Nivea
      miniCategoryId: miniBySlug["gel-moisturizer"].id,
      featured: false,
      onSale: false,
      rating: 4.1,
    },

    // Vitamin C Serum
    {
      name: "15% Vitamin C Brightening Serum",
      description: "Potent 15% L-ascorbic acid serum with vitamin E and ferulic acid. Brightens, firms, and protects against environmental damage.",
      price: 799,
      originalPrice: 999,
      stock: 20,
      imageUrl: "/images/products/vitamin-c-serum.jpg",
      categoryId: serums.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["vitamin-c"].id,
      featured: true,
      onSale: true,
      rating: 4.7,
    },
    {
      name: "Vitamin C Glow Drops",
      description: "Lightweight vitamin C drops for daily radiance boost. Can be mixed with moisturizer or applied directly.",
      price: 549,
      stock: 30,
      imageUrl: "/images/products/vitamin-c-drops.jpg",
      categoryId: serums.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["vitamin-c"].id,
      featured: false,
      onSale: false,
      rating: 4.3,
    },

    // Hyaluronic Acid Serum
    {
      name: "Multi-Molecular Hyaluronic Acid Serum",
      description: "Multi-weight hyaluronic acid penetrates multiple skin layers for intense hydration. Plumps fine lines instantly.",
      price: 649,
      stock: 25,
      imageUrl: "/images/products/hyaluronic-serum.jpg",
      categoryId: serums.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["hyaluronic-acid"].id,
      featured: true,
      onSale: false,
      rating: 4.6,
    },

    // Retinol
    {
      name: "0.5% Retinol Night Treatment",
      description: "Encapsulated retinol for reduced irritation. Improves texture, reduces wrinkles, and promotes cell turnover while you sleep.",
      price: 899,
      stock: 15,
      imageUrl: "/images/products/retinol-serum.jpg",
      categoryId: serums.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["retinol"].id,
      featured: false,
      onSale: false,
      rating: 4.5,
    },

    // SPF 30
    {
      name: "Invisible Daily Sunscreen SPF 30",
      description: "Weightless, invisible finish sunscreen with broad-spectrum SPF 30. No white cast, perfect under makeup.",
      price: 449,
      stock: 40,
      imageUrl: "/images/products/spf30-invisible.jpg",
      categoryId: sunProtection.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["spf-30"].id,
      featured: true,
      onSale: false,
      rating: 4.4,
    },

    // SPF 50
    {
      name: "Ultra Protection Sunscreen SPF 50+",
      description: "High-performance SPF 50+ with water resistance. Broad-spectrum UVA/UVB protection for outdoor activities.",
      price: 599,
      stock: 30,
      imageUrl: "/images/products/spf50-ultra.jpg",
      categoryId: sunProtection.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["spf-50"].id,
      featured: false,
      onSale: false,
      rating: 4.5,
    },

    // Tinted Sunscreen
    {
      name: "Tinted Mineral Sunscreen SPF 40",
      description: "100% mineral tinted sunscreen with natural coverage. Evens skin tone while protecting. Reef-safe formula.",
      price: 649,
      stock: 25,
      imageUrl: "/images/products/tinted-sunscreen.jpg",
      categoryId: sunProtection.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["tinted-sunscreen"].id,
      featured: true,
      onSale: true,
      rating: 4.6,
    },

    // Body Wash - Shower Gel
    {
      name: "Refreshing Aloe Vera Shower Gel",
      description: "Soothing aloe vera shower gel that cleanses and hydrates. Leaves skin feeling fresh and soft all day.",
      price: 299,
      stock: 50,
      imageUrl: "/images/products/aloe-shower-gel.jpg",
      categoryId: bodyWash.id,
      brandId: brands[3].id, // Himalaya
      miniCategoryId: miniBySlug["shower-gel"].id,
      featured: false,
      onSale: false,
      rating: 4.2,
    },

    // Body Scrub
    {
      name: "Exfoliating Walnut Body Scrub",
      description: "Natural walnut shell granules gently buff away dead skin cells. Reveals smoother, brighter skin instantly.",
      price: 399,
      stock: 35,
      imageUrl: "/images/products/walnut-body-scrub.jpg",
      categoryId: bodyWash.id,
      brandId: brands[4].id, // Biotique
      miniCategoryId: miniBySlug["body-scrub"].id,
      featured: true,
      onSale: false,
      rating: 4.3,
    },

    // Daily Lotion
    {
      name: "24-Hour Moisture Body Lotion",
      description: "Fast-absorbing body lotion with shea butter and glycerin. Provides 24-hour hydration without greasy residue.",
      price: 349,
      stock: 45,
      imageUrl: "/images/products/24hr-body-lotion.jpg",
      categoryId: bodyLotions.id,
      brandId: brands[2].id, // Nivea
      miniCategoryId: miniBySlug["daily-lotion"].id,
      featured: false,
      onSale: false,
      rating: 4.4,
    },

    // Body Butter
    {
      name: "Intensive Repair Body Butter",
      description: "Ultra-rich body butter with cocoa butter and ceramides. Melts into very dry skin for intense nourishment.",
      price: 499,
      stock: 25,
      imageUrl: "/images/products/body-butter.jpg",
      categoryId: bodyLotions.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["body-butter"].id,
      featured: true,
      onSale: true,
      rating: 4.7,
    },

    // Shampoo - Anti-Dandruff
    {
      name: "Anti-Dandruff Tea Tree Shampoo",
      description: "Clinically proven formula with tea tree oil and zinc pyrithione. Eliminates dandruff and soothes itchy scalp.",
      price: 349,
      originalPrice: 399,
      stock: 40,
      imageUrl: "/images/products/tea-tree-shampoo.jpg",
      categoryId: shampoo.id,
      brandId: brands[3].id, // Himalaya
      miniCategoryId: miniBySlug["anti-dandruff"].id,
      featured: true,
      onSale: true,
      rating: 4.5,
    },

    // Damage Repair Shampoo
    {
      name: "Keratin Repair Shampoo",
      description: "Keratin-infused shampoo that reconstructs damaged hair bonds. Restores strength, shine, and manageability.",
      price: 449,
      stock: 30,
      imageUrl: "/images/products/keratin-shampoo.jpg",
      categoryId: shampoo.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["damage-repair"].id,
      featured: false,
      onSale: false,
      rating: 4.3,
    },

    // Volume Boost Shampoo
    {
      name: "Volumizing Biotin Shampoo",
      description: "Lightweight formula with biotin and collagen. Adds body and lift to fine, flat hair without weighing it down.",
      price: 399,
      stock: 35,
      imageUrl: "/images/products/biotin-shampoo.jpg",
      categoryId: shampoo.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["volume-boost"].id,
      featured: false,
      onSale: false,
      rating: 4.1,
    },

    // Men's Face Wash - Oil Control
    {
      name: "Oil Control Charcoal Face Wash",
      description: "Deep cleansing formula with activated charcoal and clay. Controls excess oil for up to 12 hours. Fresh, matte finish.",
      price: 299,
      stock: 50,
      imageUrl: "/images/products/mens-charcoal-facewash.jpg",
      categoryId: mensFaceWash.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["oil-control"].id,
      featured: true,
      onSale: false,
      rating: 4.4,
    },

    // Charcoal Deep Clean
    {
      name: "Charcoal Deep Detox Face Wash",
      description: "Double-action charcoal and volcanic ash formula. Draws out deep impurities and minimizes pore appearance.",
      price: 349,
      stock: 40,
      imageUrl: "/images/products/mens-charcoal-deep.jpg",
      categoryId: mensFaceWash.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["charcoal-deep-clean"].id,
      featured: false,
      onSale: false,
      rating: 4.2,
    },

    // Beard Oil
    {
      name: "Premium Argan Beard Oil",
      description: "Lightweight blend of argan, jojoba, and vitamin E oils. Softens beard, reduces itch, promotes healthy growth.",
      price: 499,
      stock: 30,
      imageUrl: "/images/products/beard-oil-argan.jpg",
      categoryId: beardCare.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["beard-oil"].id,
      featured: true,
      onSale: false,
      rating: 4.6,
    },

    // Beard Balm
    {
      name: "Styling Beard Balm",
      description: "Shea butter and beeswax based balm for hold and conditioning. Tames flyaways, shapes beard with natural finish.",
      price: 449,
      stock: 25,
      imageUrl: "/images/products/beard-balm.jpg",
      categoryId: beardCare.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["beard-balm"].id,
      featured: false,
      onSale: false,
      rating: 4.3,
    },

    // Beard Wash
    {
      name: "Gentle Beard & Face Wash",
      description: "Sulfate-free cleanser for beard and face. Removes buildup without stripping natural oils. Softens coarse beard hair.",
      price: 349,
      stock: 35,
      imageUrl: "/images/products/beard-wash.jpg",
      categoryId: beardCare.id,
      brandId: brands[0].id,
      miniCategoryId: miniBySlug["beard-wash"].id,
      featured: false,
      onSale: false,
      rating: 4.2,
    },
  ];

  for (const product of products) {
    await prisma.product.create({ data: product });
  }
  console.log(`✅ Created ${products.length} products`);

  // ===== HERO BANNERS =====
  const banners = await Promise.all([
    prisma.heroBanner.create({
      data: {
        title: "Radiant Skin Starts Here",
        subtitle: "Discover your perfect skincare routine with Ganesha Grace",
        imageUrl: "/images/banners/hero-1.jpg",
        link: "/shop.html?shop=face-care",
        sortOrder: 1,
        isActive: true,
      },
    }),
    prisma.heroBanner.create({
      data: {
        title: "Men's Grooming Essentials",
        subtitle: "Look sharp, feel confident with our curated collection",
        imageUrl: "/images/banners/hero-2.jpg",
        link: "/shop.html?shop=mens-grooming",
        sortOrder: 2,
        isActive: true,
      },
    }),
    prisma.heroBanner.create({
      data: {
        title: "Hair Care That Cares",
        subtitle: "Professional formulas for every hair type and concern",
        imageUrl: "/images/banners/hero-3.jpg",
        link: "/shop.html?shop=hair-care",
        sortOrder: 3,
        isActive: true,
      },
    }),
  ]);
  console.log(`✅ Created ${banners.length} hero banners`);

  console.log("\n🎉 Seed completed successfully!");
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });