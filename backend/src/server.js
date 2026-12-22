const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const { randomBytes, createHash } = require("crypto");
require("dotenv").config();

const { Prisma } = require("@prisma/client");
const prisma = require("./config/prisma");

const app = express();
const PORT = process.env.PORT || 3002;

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (mobile apps, curl, etc.)
        if (!origin) return callback(null, true);

        // Allow any localhost/127.0.0.1 port for development
        const allowedOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
        if (allowedOrigin.test(origin)) {
            return callback(null, true);
        }

        // Allow specific production origins
        const productionOrigins = [
            "http://127.0.0.1:5500",
            "http://localhost:5500",
            "http://127.0.0.1:5501",
            "http://localhost:5501"
        ];
        if (productionOrigins.includes(origin)) {
            return callback(null, true);
        }

        callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Idempotency-Key"
]
}));
app.use(express.json());
app.use(cookieParser());

// ============================================
// HEALTH CHECK
// ============================================

app.get("/api/health", async (req, res) => {
    try {
        await prisma.$queryRaw`SELECT 1`;

        res.json({
            success: true,
            message: "Ganesh Grace API and database are running"
        });
    } catch (error) {
        console.error("Database health check failed:", error.message);

        res.status(503).json({
            success: false,
            message: "Database is unavailable"
        });
    }
});

// GET ALL PRODUCTS (with optional category/brand filter + category tree + price/rating/stock)
// ============================================

app.get("/api/products", async (req, res) => {
    try {
        const { category, brand, categoryTree, priceMin, priceMax, rating, inStock, onSale, featured, limit, search, sort, shop, miniCategory } = req.query;

        const where = { isActive: true };

        if (shop) {
            where.category = { shop: { slug: shop } };
        }

        if (brand) {
            where.brandId = Number(brand);
        }

        if (category) {
            if (categoryTree === "true") {
                const cat = await prisma.category.findUnique({
                    where: { slug: category },
                    select: { id: true }
                });
                if (cat) {
                    async function getDescendantIds(parentId) {
                        const children = await prisma.category.findMany({
                            where: { parentId },
                            select: { id: true }
                        });
                        let ids = children.map(c => c.id);
                        for (const child of children) {
                            ids = ids.concat(await getDescendantIds(child.id));
                        }
                        return ids;
                    }
                    const descendantIds = await getDescendantIds(cat.id);
                    const allIds = [cat.id, ...descendantIds];
                    where.categoryId = { in: allIds };
                }
            } else {
                where.category = { slug: category };
            }
        }

        if (priceMin || priceMax) {
            where.price = {};
            if (priceMin) where.price.gte = Number(priceMin);
            if (priceMax) where.price.lte = Number(priceMax);
        }

        if (rating) {
            where.rating = { gte: Number(rating) };
        }

        if (inStock === "true") {
            where.stock = { gt: 0 };
        }

        if (onSale === "true") {
            where.onSale = true;
        }

        if (featured === "true") {
            where.featured = true;
        }

        if (search) {
            where.OR = [
                { name: { contains: search } },
                { description: { contains: search } },
                { brand: { name: { contains: search } } }
            ];
        }

        // Determine sort order
        let orderBy = { id: "asc" };
        if (sort) {
            switch (sort) {
                case "price-asc":
                    orderBy = { price: "asc" };
                    break;
                case "price-desc":
                    orderBy = { price: "desc" };
                    break;
                case "rating":
                    orderBy = { rating: "desc" };
                    break;
                case "newest":
                    orderBy = { createdAt: "desc" };
                    break;
                case "featured":
                    orderBy = [{ featured: "desc" }, { onSale: "desc" }, { id: "asc" }];
                    break;
                default:
                    orderBy = { id: "asc" };
            }
        }

        if (miniCategory) {
            where.miniCategory = { slug: miniCategory };
        }

        const take = limit ? Math.min(Number(limit), 100) : undefined;

        const products = await prisma.product.findMany({
            where,
            include: {
                category: true,
                brand: true
            },
            orderBy,
            take
        });

        res.json({
            success: true,
            count: products.length,
            data: products
        });
    } catch (error) {
        console.error("Failed to fetch products:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve products" });
    }
});


// ============================================
// GET PRODUCT BY ID
// ============================================

app.get("/api/products/:id", async (req, res) => {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    try {
        const product = await prisma.product.findFirst({
            where: {
                id,
                isActive: true
            },
            include: {
                category: true,
                brand: true
            }
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        res.json({
            success: true,
            data: product
        });
    } catch (error) {
        console.error("Failed to fetch product:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve product"
        });
    }
});

// ============================================
// REVIEWS - GET PRODUCT REVIEWS
// ============================================

app.get("/api/products/:id/reviews", async (req, res) => {
    const productId = Number(req.params.id);

    if (!Number.isSafeInteger(productId) || productId < 1) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    try {
        const reviews = await prisma.review.findMany({
            where: {
                productId,
                isApproved: true
            },
            orderBy: { createdAt: "desc" },
            include: {
                user: {
                    select: { name: true }
                }
            }
        });

        res.json({
            success: true,
            data: reviews.map(r => ({
                id: r.id,
                rating: r.rating,
                title: r.title,
                comment: r.comment,
                userName: r.user.name,
                createdAt: r.createdAt
            }))
        });
    } catch (error) {
        console.error("Failed to fetch reviews:", error.message);
        res.status(500).json({
            success: false,
            message: "Unable to retrieve reviews"
        });
    }
});

// ============================================
// REVIEWS - ADD REVIEW (Authenticated)
// ============================================

app.post("/api/products/:id/reviews", async (req, res) => {
    const productId = Number(req.params.id);
    const { rating, title, comment } = req.body;

    if (!Number.isSafeInteger(productId) || productId < 1) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID"
        });
    }

    // Validate rating
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return res.status(400).json({
            success: false,
            message: "Rating must be an integer between 1 and 5"
        });
    }

    // Get user from session
    const token = req.cookies?.session_token;
    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Please log in to add a review"
        });
    }

    try {
        const tokenHash = createHash("sha256").update(token).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt < new Date()) {
            return res.status(401).json({
                success: false,
                message: "Session expired. Please log in again."
            });
        }

        const userId = session.user.id;

        // Check if product exists and is active
        const product = await prisma.product.findFirst({
            where: { id: productId, isActive: true }
        });

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        // Check if user already reviewed this product
        const existingReview = await prisma.review.findFirst({
            where: { productId, userId }
        });

        if (existingReview) {
            return res.status(400).json({
                success: false,
                message: "You have already reviewed this product"
            });
        }

        // Create review
        const review = await prisma.review.create({
            data: {
                productId,
                userId,
                rating,
                title: title || null,
                comment: comment || null,
                isApproved: true // Auto-approve for now
            }
        });

        // Update product average rating
        const reviews = await prisma.review.findMany({
            where: { productId, isApproved: true }
        });
        const avgRating = reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
        await prisma.product.update({
            where: { id: productId },
            data: { rating: Math.round(avgRating * 10) / 10 }
        });

        res.json({
            success: true,
            message: "Review added successfully",
            data: review
        });
    } catch (error) {
        console.error("Failed to add review:", error.message);
        res.status(500).json({
            success: false,
            message: "Unable to add review"
        });
    }
});

// ============================================
// PUBLIC - CATEGORIES (with hierarchy)
// ============================================

// GET /api/categories - Add shop filter
app.get("/api/categories", async (req, res) => {
  try {
    const { shop, parentId } = req.query;
    
    const where = { isActive: true };
    
    if (shop) {
      where.shop = { slug: shop };
    }
    
    if (parentId) {
      where.parentId = parseInt(parentId);
    } else {
      where.parentId = null; // Default to top-level
    }
    
    const categories = await prisma.category.findMany({
      where,
      orderBy: { sortOrder: "asc" },
      include: {
        _count: { select: { product: true, miniCategory: true } },
        miniCategory: { where: { isActive: true }, orderBy: { sortOrder: "asc" } }
      }
    });
    
    res.json({ success: true, data: categories });
  } catch (error) {
    console.error("Get categories error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch categories" });
  }
});

// GET /api/mini-categories - Filter by category
app.get("/api/mini-categories", async (req, res) => {
  try {
    const { category } = req.query;
    
    const where = { isActive: true };
    if (category) {
      where.category = { slug: category };
    }
    
    const miniCategories = await prisma.miniCategory.findMany({
      where,
      orderBy: { sortOrder: "asc" },
      include: {
        _count: { select: { product: true } }
      }
    });
    
    res.json({ success: true, data: miniCategories });
  } catch (error) {
    console.error("Get mini-categories error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch mini-categories" });
  }
});


// ============================================
// SHOP ROUTES
// ============================================

// GET /api/shops - List all shops
app.get("/api/shops", async (req, res) => {
  try {
    const shops = await prisma.shop.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      include: {
        _count: { select: { category: true } }
      }
    });
    res.json({ success: true, data: shops });
  } catch (error) {
    console.error("Get shops error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch shops" });
  }
});

// GET /api/shops/:slug - Shop with categories tree
app.get("/api/shops/:slug", async (req, res) => {
  try {
    const shop = await prisma.shop.findUnique({
      where: { slug: req.params.slug },
      include: {
        category: {
          where: { isActive: true, parentId: null }, // Only top-level categories
          orderBy: { sortOrder: "asc" },
          include: {
            other_category: { // Subcategories
              where: { isActive: true },
              orderBy: { sortOrder: "asc" },
              include: {
                miniCategory: {
                  where: { isActive: true },
                  orderBy: { sortOrder: "asc" }
                }
              }
            },
            miniCategory: {
              where: { isActive: true },
              orderBy: { sortOrder: "asc" }
            }
          }
        }
      }
    });
    
    if (!shop) {
      return res.status(404).json({ success: false, message: "Shop not found" });
    }
    
    res.json({ success: true, data: shop });
  } catch (error) {
    console.error("Get shop error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch shop" });
  }
});
// ============================================
// PUBLIC - HIERARCHY ENDPOINTS (Phase 3)
// ============================================

// GET /api/shops/:slug/categories - Nested categories for a shop
app.get("/api/shops/:slug/categories", async (req, res) => {
    try {
        const shop = await prisma.shop.findUnique({
            where: { slug: req.params.slug, isActive: true },
            select: { id: true }
        });

        if (!shop) {
            return res.status(404).json({ success: false, message: "Shop not found" });
        }

        // Fetch top-level categories with full nested tree
        const categories = await prisma.category.findMany({
            where: {
                shopId: shop.id,
                isActive: true,
                parentId: null
            },
            orderBy: { sortOrder: "asc" },
            include: {
                _count: { select: { product: true } },
                other_category: { // Subcategories (self-referencing relation)
                    where: { isActive: true },
                    orderBy: { sortOrder: "asc" },
                    include: {
                        _count: { select: { product: true } },
                        other_category: { // Level 3 subcategories
                            where: { isActive: true },
                            orderBy: { sortOrder: "asc" },
                            include: {
                                _count: { select: { product: true } },
                                miniCategory: {
                                    where: { isActive: true },
                                    orderBy: { sortOrder: "asc" },
                                    include: {
                                        _count: { select: { product: true } }
                                    }
                                }
                            }
                        },
                        miniCategory: {
                            where: { isActive: true },
                            orderBy: { sortOrder: "asc" },
                            include: {
                                _count: { select: { product: true } }
                            }
                        }
                    }
                },
                miniCategory: {
                    where: { isActive: true },
                    orderBy: { sortOrder: "asc" },
                    include: {
                        _count: { select: { product: true } }
                    }
                }
            }
        });

        return res.status(200).json({
            success: true,
            data: categories
        });

    } catch (error) {
        console.error("Get shop categories error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch shop categories" });
    }
});

// GET /api/categories/:id/tree - Full category tree with mini-categories
app.get("/api/categories/:id/tree", async (req, res) => {
    try {
        const categoryId = Number(req.params.id);
        if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
            return res.status(400).json({ success: false, message: "Invalid category ID" });
        }

        // Get the category with its ancestors (for breadcrumb)
        const category = await prisma.category.findUnique({
            where: { id: categoryId, isActive: true },
            include: {
                category: { // Parent category (relation name is 'category' for parent)
                    select: { id: true, name: true, slug: true, parentId: true }
                }
            }
        });

        if (!category) {
            return res.status(404).json({ success: false, message: "Category not found" });
        }

        // Build breadcrumb trail
        const breadcrumb = [];
        let current = category.category; // Parent relation is 'category'
        while (current) {
            breadcrumb.unshift({ id: current.id, name: current.name, slug: current.slug });
            current = await prisma.category.findUnique({
                where: { id: current.parentId },
                select: { id: true, name: true, slug: true, parentId: true }
            });
        }
        breadcrumb.push({ id: category.id, name: category.name, slug: category.slug });

        // Get full subtree (descendants + mini-categories)
        const descendants = await prisma.category.findMany({
            where: {
                // Recursive: find all descendants using parentId path
                // Prisma doesn't support recursive CTE directly, so we fetch all and filter in JS
            },
            orderBy: { sortOrder: "asc" }
        });

        // Simpler approach: fetch category with all nested children and mini-categories
        const categoryWithTree = await prisma.category.findUnique({
            where: { id: categoryId },
            include: {
                other_category: {
                    where: { isActive: true },
                    orderBy: { sortOrder: "asc" },
                    include: {
                        other_category: {
                            where: { isActive: true },
                            orderBy: { sortOrder: "asc" },
                            include: {
                                other_category: {
                                    where: { isActive: true },
                                    orderBy: { sortOrder: "asc" },
                                    include: {
                                        miniCategory: {
                                            where: { isActive: true },
                                            orderBy: { sortOrder: "asc" }
                                        }
                                    }
                                },
                                miniCategory: {
                                    where: { isActive: true },
                                    orderBy: { sortOrder: "asc" }
                                }
                            }
                        },
                        miniCategory: {
                            where: { isActive: true },
                            orderBy: { sortOrder: "asc" }
                        }
                    }
                },
                miniCategory: {
                    where: { isActive: true },
                    orderBy: { sortOrder: "asc" }
                }
            }
        });

        return res.status(200).json({
            success: true,
            data: {
                category: categoryWithTree,
                breadcrumb
            }
        });

    } catch (error) {
        console.error("Get category tree error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch category tree" });
    }
});

// GET /api/mini-categories/:id/products - Products with filters & pagination
app.get("/api/mini-categories/:id/products", async (req, res) => {
    try {
        const miniCategoryId = Number(req.params.id);
        if (!Number.isSafeInteger(miniCategoryId) || miniCategoryId < 1) {
            return res.status(400).json({ success: false, message: "Invalid mini-category ID" });
        }

        // Verify mini-category exists and is active
        const miniCategory = await prisma.miniCategory.findUnique({
            where: { id: miniCategoryId, isActive: true },
            select: { id: true, name: true, slug: true, categoryId: true }
        });

        if (!miniCategory) {
            return res.status(404).json({ success: false, message: "Mini-category not found" });
        }

        // Parse query parameters
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
        const sort = req.query.sort || "featured";
        const minPrice = req.query.minPrice ? parseFloat(req.query.minPrice) : undefined;
        const maxPrice = req.query.maxPrice ? parseFloat(req.query.maxPrice) : undefined;
        const minRating = req.query.minRating ? parseFloat(req.query.minRating) : undefined;
        const inStock = req.query.inStock === "true";
        const search = req.query.search?.trim();

        // Build where clause
        const where = {
            miniCategoryId,
            isActive: true,
            ...(inStock && { stock: { gt: 0 } }),
            ...(minPrice !== undefined && { price: { gte: minPrice } }),
            ...(maxPrice !== undefined && { price: { lte: maxPrice } }),
            ...(minRating !== undefined && { averageRating: { gte: minRating } }),
            ...(search && {
                OR: [
                    { name: { contains: search } },
                    { description: { contains: search } }
                ]
            })
        };

        // Build orderBy
        let orderBy = { createdAt: "desc" }; // default: newest
        switch (sort) {
            case "price-asc": orderBy = { price: "asc" }; break;
            case "price-desc": orderBy = { price: "desc" }; break;
            case "rating": orderBy = { averageRating: "desc" }; break;
            case "featured": orderBy = [{ featured: "desc" }, { createdAt: "desc" }]; break;
            case "newest": orderBy = { createdAt: "desc" }; break;
        }

        const [products, total] = await Promise.all([
            prisma.product.findMany({
                where,
                orderBy,
                skip: (page - 1) * limit,
                take: limit,
                include: {
                    brand: { select: { id: true, name: true } },
                    miniCategory: { select: { id: true, name: true, slug: true } }
                }
            }),
            prisma.product.count({ where })
        ]);

        const totalPages = Math.ceil(total / limit);

        return res.status(200).json({
            success: true,
            data: {
                miniCategory: {
                    id: miniCategory.id,
                    name: miniCategory.name,
                    slug: miniCategory.slug
                },
                products: products.map(p => ({
                    id: p.id,
                    name: p.name,
                    slug: p.slug,
                    description: p.description,
                    price: p.price,
                    originalPrice: p.originalPrice,
                    averageRating: p.rating, // Note: field is 'rating' not 'averageRating'
                    reviewCount: p.reviewCount,
                    stock: p.stock,
                    featured: p.featured,
                    primaryImage: p.imageUrl, // Use imageUrl field directly
                    brand: p.brand,
                    miniCategory: p.miniCategory
                })),
                pagination: {
                    page,
                    limit,
                    total,
                    totalPages,
                    hasNext: page < totalPages,
                    hasPrev: page > 1
                },
                filters: {
                    sort,
                    minPrice,
                    maxPrice,
                    minRating,
                    inStock,
                    search
                }
            }
        });

    } catch (error) {
        console.error("Get mini-category products error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch products" });
    }
});


// ============================================
// PUBLIC - BRANDS
// ============================================

app.get("/api/brands", async (req, res) => {
    try {
        const brands = await prisma.brand.findMany({
            orderBy: { name: "asc" },
            include: {
                _count: { select: { product: true } }
            }
        });

        res.json({
            success: true,
            data: brands.map(b => ({
                id: b.id,
                name: b.name,
                productCount: b._count.product
            }))
        });
    } catch (error) {
        console.error("Failed to fetch brands:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve brands" });
    }
});

// ============================================
// PUBLIC - CATEGORY DESCENDANTS (for filtering)
// ============================================

app.get("/api/categories/:slug/descendants", async (req, res) => {
    try {
        const { slug } = req.params;

        const category = await prisma.category.findUnique({
            where: { slug }
        });

        if (!category) {
            return res.status(404).json({ success: false, message: "Category not found" });
        }

        // Recursive function to get all descendant IDs
        async function getDescendantIds(parentId) {
            const children = await prisma.category.findMany({
                where: { parentId },
                select: { id: true }
            });
            let ids = children.map(c => c.id);
            for (const child of children) {
                ids = ids.concat(await getDescendantIds(child.id));
            }
            return ids;
        }

        const descendantIds = await getDescendantIds(category.id);
        const allIds = [category.id, ...descendantIds];

        res.json({ success: true, data: allIds });
    } catch (error) {
        console.error("Failed to fetch category descendants:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve category tree" });
    }
});



// ============================================
// PUBLIC - HERO BANNERS (Homepage Slider)
// ============================================

app.get("/api/hero-banners", async (req, res) => {
    try {
        const banners = await prisma.heroBanner.findMany({
            where: { isActive: true },
            orderBy: { sortOrder: "asc" }
        });

        const formatted = banners.map(b => ({
            id: b.id,
            title: b.title,
            subtitle: b.subtitle,
            image: b.imageUrl,
            link: b.link
        }));

        // Fallback if no banners in DB
        if (formatted.length === 0) {
            const fallback = [
                { id: 1, title: "New Arrivals", subtitle: "Discover the latest in skincare", image: "./images/hero-banner-1.jpg", link: "./shop.html?new=true" },
                { id: 2, title: "Summer Essentials", subtitle: "Protect & glow all season", image: "./images/hero-banner-2.jpg", link: "./shop.html?category=sun-protection" },
                { id: 3, title: "Best Sellers", subtitle: "Customer favorites at great prices", image: "./images/hero-banner-3.jpg", link: "./shop.html?sort=featured" }
            ];
            return res.json({ success: true, data: fallback });
        }

        res.json({ success: true, data: formatted });
    } catch (error) {
        console.error("Failed to fetch hero banners:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve hero banners" });
    }
});


// ============================================
// PUBLIC - PROMO BANNER
// ============================================

app.get("/api/promo-banner", async (req, res) => {
    try {
        // Could be a separate model, for now return static
        const promo = {
            title: "Summer Sale",
            subtitle: "Up to 50% off selected items",
            image: "./images/hero-banner-1.jpg",
            link: "./shop.html?sale=true"
        };

        res.json({ success: true, data: promo });
    } catch (error) {
        console.error("Failed to fetch promo banner:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve promo banner" });
    }
});


// ============================================
// ADMIN - GET ALL PRODUCTS, CATEGORIES AND BRANDS
// ============================================

app.get("/api/admin/products", async (req, res) => {
    try {
        // 1. Authenticate the admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to access product management."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        // 2. Only administrators can access this endpoint.
        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 3. Retrieve all products, including inactive products.
        const [products, categories, brands] = await Promise.all([
            prisma.product.findMany({
                include: {
                    category: true,
                    brand: true
                },
                orderBy: {
                    id: "desc"
                }
            }),

            prisma.category.findMany({
                orderBy: {
                    name: "asc"
                }
            }),

            prisma.brand.findMany({
                orderBy: {
                    name: "asc"
                }
            })
        ]);

        // 4. Return product management data.
        return res.status(200).json({
            success: true,
            data: {
                products,
                categories,
                brands
            }
        });

    } catch (error) {
        console.error("Admin product retrieval failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve product management data."
        });
    }
});


// ============================================
// ADMIN - CREATE A NEW PRODUCT
// ============================================

app.post("/api/admin/products", async (req, res) => {
    try {
        // 1. Authenticate the admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to manage products."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 2. Read product information.
        const {
            name,
            description,
            price,
            rating,
            imageUrl,
            stock,
            categoryId,
            brandId
        } = req.body || {};

        // 3. Validate product name.
        if (
            typeof name !== "string" ||
            !name.trim() ||
            name.trim().length > 200
        ) {
            return res.status(400).json({
                success: false,
                message: "Product name is required and must not exceed 200 characters."
            });
        }

        // 4. Validate description.
        if (
            description !== undefined &&
            description !== null &&
            typeof description !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Product description must be text."
            });
        }

        // 5. Validate price.
        const priceText = String(price ?? "");

        if (
            !/^\d{1,8}(\.\d{1,2})?$/.test(priceText) ||
            Number(priceText) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid price greater than zero with up to two decimal places."
            });
        }

        // 6. Validate optional rating.
        let cleanRating = null;

        if (rating !== undefined && rating !== null && rating !== "") {
            const ratingText = String(rating);

            if (
                !/^\d(\.\d)?$/.test(ratingText) ||
                Number(ratingText) < 0 ||
                Number(ratingText) > 5
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Rating must be between 0 and 5."
                });
            }

            cleanRating = ratingText;
        }

        // 7. Validate image URL.
        let cleanImageUrl = null;

        if (imageUrl !== undefined && imageUrl !== null && imageUrl !== "") {
            if (
                typeof imageUrl !== "string" ||
                imageUrl.trim().length > 500
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Image URL must not exceed 500 characters."
                });
            }

            try {
                const parsedUrl = new URL(imageUrl.trim());

                if (!["http:", "https:"].includes(parsedUrl.protocol)) {
                    throw new Error("Invalid protocol");
                }

                cleanImageUrl = parsedUrl.toString();
            } catch {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid HTTP or HTTPS image URL."
                });
            }
        }

        // 8. Validate stock.
        if (
            !Number.isSafeInteger(stock) ||
            stock < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Stock must be a non-negative whole number."
            });
        }

        // 9. Validate category and brand IDs.
        if (
            !Number.isSafeInteger(categoryId) ||
            categoryId < 1 ||
            !Number.isSafeInteger(brandId) ||
            brandId < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Select a valid category and brand."
            });
        }

        // 10. Verify category and brand exist.
        const [category, brand] = await Promise.all([
            prisma.category.findUnique({
                where: { id: categoryId }
            }),
            prisma.brand.findUnique({
                where: { id: brandId }
            })
        ]);

        if (!category || !brand) {
            return res.status(400).json({
                success: false,
                message: "Selected category or brand does not exist."
            });
        }

        // 11. Create the product.
        const product = await prisma.product.create({
            data: {
                name: name.trim(),
                description: description?.trim() || null,
                price: priceText,
                rating: cleanRating,
                imageUrl: cleanImageUrl,
                stock,
                isActive: true,
                categoryId,
                brandId
            },
            include: {
                category: true,
                brand: true
            }
        });

        return res.status(201).json({
            success: true,
            message: "Product created successfully.",
            data: product
        });

    } catch (error) {
        console.error("Admin product creation failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create product."
        });
    }
});


// ============================================
// ADMIN - UPDATE AN EXISTING PRODUCT
// ============================================

app.put("/api/admin/products/:id", async (req, res) => {
    try {
        // 1. Authenticate admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to manage products."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 2. Validate product ID.
        const productId = Number(req.params.id);

        if (!Number.isSafeInteger(productId) || productId < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID."
            });
        }

        // 3. Check whether the product exists.
        const existingProduct = await prisma.product.findUnique({
            where: { id: productId }
        });

        if (!existingProduct) {
            return res.status(404).json({
                success: false,
                message: "Product not found."
            });
        }

        // 4. Read submitted product data.
        const {
            name,
            description,
            price,
            rating,
            imageUrl,
            stock,
            categoryId,
            brandId
        } = req.body || {};

        // 5. Validate name.
        if (
            typeof name !== "string" ||
            !name.trim() ||
            name.trim().length > 200
        ) {
            return res.status(400).json({
                success: false,
                message: "Product name is required and must not exceed 200 characters."
            });
        }

        // 6. Validate description.
        if (
            description !== undefined &&
            description !== null &&
            typeof description !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Product description must be text."
            });
        }

        // 7. Validate price.
        const priceText = String(price ?? "");

        if (
            !/^\d{1,8}(\.\d{1,2})?$/.test(priceText) ||
            Number(priceText) <= 0
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid price greater than zero."
            });
        }

        // 8. Validate rating.
        let cleanRating = null;

        if (rating !== undefined && rating !== null && rating !== "") {
            const ratingText = String(rating);

            if (
                !/^\d(\.\d)?$/.test(ratingText) ||
                Number(ratingText) < 0 ||
                Number(ratingText) > 5
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Rating must be between 0 and 5."
                });
            }

            cleanRating = ratingText;
        }

        // 9. Validate image URL.
        let cleanImageUrl = null;

        if (imageUrl !== undefined && imageUrl !== null && imageUrl !== "") {
            if (
                typeof imageUrl !== "string" ||
                imageUrl.trim().length > 500
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Image URL must not exceed 500 characters."
                });
            }

            try {
                const parsedUrl = new URL(imageUrl.trim());

                if (!["http:", "https:"].includes(parsedUrl.protocol)) {
                    throw new Error("Invalid protocol");
                }

                cleanImageUrl = parsedUrl.toString();
            } catch {
                return res.status(400).json({
                    success: false,
                    message: "Enter a valid HTTP or HTTPS image URL."
                });
            }
        }

        // 10. Validate stock.
        if (!Number.isSafeInteger(stock) || stock < 0) {
            return res.status(400).json({
                success: false,
                message: "Stock must be a non-negative whole number."
            });
        }

        // 11. Validate category and brand IDs.
        if (
            !Number.isSafeInteger(categoryId) ||
            categoryId < 1 ||
            !Number.isSafeInteger(brandId) ||
            brandId < 1
        ) {
            return res.status(400).json({
                success: false,
                message: "Select a valid category and brand."
            });
        }

        // 12. Verify category and brand exist.
        const [category, brand] = await Promise.all([
            prisma.category.findUnique({
                where: { id: categoryId }
            }),
            prisma.brand.findUnique({
                where: { id: brandId }
            })
        ]);

        if (!category || !brand) {
            return res.status(400).json({
                success: false,
                message: "Selected category or brand does not exist."
            });
        }

        // 13. Update the existing product.
        const updatedProduct = await prisma.product.update({
            where: { id: productId },
            data: {
                name: name.trim(),
                description: description?.trim() || null,
                price: priceText,
                rating: cleanRating,
                imageUrl: cleanImageUrl,
                stock,
                categoryId,
                brandId
            },
            include: {
                category: true,
                brand: true
            }
        });

        return res.status(200).json({
            success: true,
            message: "Product updated successfully.",
            data: updatedProduct
        });

    } catch (error) {
        console.error("Admin product update failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update product."
        });
    }
});


// ============================================
// ADMIN - ACTIVATE OR DEACTIVATE A PRODUCT
// ============================================

app.patch("/api/admin/products/:id/status", async (req, res) => {
    try {
        // 1. Authenticate admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to manage products."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        // 2. Verify administrator role.
        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 3. Validate product ID.
        const productId = Number(req.params.id);

        if (!Number.isSafeInteger(productId) || productId < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID."
            });
        }

        // 4. Validate requested status.
        const { isActive } = req.body || {};

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "Product status must be true or false."
            });
        }

        // 5. Check whether the product exists.
        const existingProduct = await prisma.product.findUnique({
            where: { id: productId }
        });

        if (!existingProduct) {
            return res.status(404).json({
                success: false,
                message: "Product not found."
            });
        }

        // 6. Update product status.
        const updatedProduct = await prisma.product.update({
            where: { id: productId },
            data: { isActive },
            select: {
                id: true,
                name: true,
                isActive: true
            }
        });

        return res.status(200).json({
            success: true,
            message: isActive
                ? "Product activated successfully."
                : "Product deactivated successfully.",
            data: updatedProduct
        });

    } catch (error) {
        console.error("Product status update failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update product status."
        });
    }
});

// ============================================
// ADMIN - UPDATE PRODUCT STOCK
// ============================================
app.patch("/api/admin/products/:id/stock", async (req, res) => {
    try {
        // Verify admin session
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Authentication required."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired session."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Admin access required."
            });
        }

        // Validate product ID
        const productId = Number(req.params.id);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID."
            });
        }

        // Validate stock quantity
        const { stock } = req.body;

        if (!Number.isSafeInteger(stock) || stock < 0) {
            return res.status(400).json({
                success: false,
                message: "Stock must be a non-negative whole number."
            });
        }

        // Check whether product exists
        const existingProduct = await prisma.product.findUnique({
            where: { id: productId }
        });

        if (!existingProduct) {
            return res.status(404).json({
                success: false,
                message: "Product not found."
            });
        }

        // Update only stock
        const updatedProduct = await prisma.product.update({
            where: { id: productId },
            data: { stock },
            select: {
                id: true,
                name: true,
                stock: true
            }
        });

        return res.status(200).json({
            success: true,
            message: "Product stock updated successfully.",
            data: { product: updatedProduct }
        });

    } catch (error) {
        console.error("Update product stock error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update product stock."
        });
    }
});

// ============================================
// ADMIN - GET ALL CUSTOMERS
// ============================================

app.get("/api/admin/customers", async (req, res) => {
    try {
        // 1. Authenticate admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to access customer management."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 2. Fetch only CUSTOMER accounts with safe fields.
        const customers = await prisma.user.findMany({
            where: {
                role: "CUSTOMER"
            },
            select: {
                id: true,
                name: true,
                email: true,
                isActive: true,
                createdAt: true
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        return res.status(200).json({
            success: true,
            data: customers
        });

    } catch (error) {
        console.error("Admin customer retrieval failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve customers."
        });
    }
});

// ============================================
// ADMIN - ACTIVATE OR DEACTIVATE A CUSTOMER
// ============================================

app.patch("/api/admin/customers/:id/status", async (req, res) => {
    try {
        // 1. Authenticate admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to manage customers."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 2. Validate customer ID.
        const customerId = Number(req.params.id);

        if (!Number.isSafeInteger(customerId) || customerId < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID."
            });
        }

        // 3. Validate requested status.
        const { isActive } = req.body || {};

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                success: false,
                message: "Customer status must be true or false."
            });
        }

        // 4. Check whether the customer exists and is a CUSTOMER (not ADMIN).
        const existingCustomer = await prisma.user.findUnique({
            where: { id: customerId }
        });

        if (!existingCustomer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found."
            });
        }

        if (existingCustomer.role !== "CUSTOMER") {
            return res.status(403).json({
                success: false,
                message: "Cannot modify administrator accounts."
            });
        }

        // 5. Prevent admin from deactivating themselves (extra safety).
        if (customerId === session.user.id) {
            return res.status(400).json({
                success: false,
                message: "You cannot change your own account status."
            });
        }

        // 6. Update customer status.
        const updatedCustomer = await prisma.user.update({
            where: { id: customerId },
            data: { isActive },
            select: {
                id: true,
                name: true,
                email: true,
                isActive: true
            }
        });

        return res.status(200).json({
            success: true,
            message: isActive
                ? "Customer activated successfully."
                : "Customer deactivated successfully.",
            data: updatedCustomer
        });

    } catch (error) {
        console.error("Customer status update failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update customer status."
        });
    }
});

// ============================================
// ADMIN - GET CUSTOMER ORDER HISTORY
// ============================================

app.get("/api/admin/customers/:id/orders", async (req, res) => {
    try {
        // 1. Authenticate admin session.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to access customer orders."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 2. Validate customer ID.
        const customerId = Number(req.params.id);

        if (!Number.isSafeInteger(customerId) || customerId < 1) {
            return res.status(400).json({
                success: false,
                message: "Invalid customer ID."
            });
        }

        // 3. Verify customer exists and is a CUSTOMER.
        const customer = await prisma.user.findUnique({
            where: { id: customerId },
            select: { id: true, name: true, email: true, role: true }
        });

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found."
            });
        }

        if (customer.role !== "CUSTOMER") {
            return res.status(403).json({
                success: false,
                message: "This account is not a customer."
            });
        }

        // 4. Pagination (reuse pattern from admin orders).
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters."
            });
        }

        // 5. Fetch orders for this customer.
        const [orders, totalOrders] = await prisma.$transaction([
            prisma.order.findMany({
                where: { userId: customerId },
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    orderNumber: true,
                    subtotal: true,
                    deliveryCharge: true,
                    total: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    status: true,
                    createdAt: true,
                    updatedAt: true,
                    orderitem: {
                        select: {
                            productName: true,
                            unitPrice: true,
                            quantity: true,
                            lineTotal: true
                        }
                    }
                }
            }),
            prisma.order.count({ where: { userId: customerId } })
        ]);

        return res.status(200).json({
            success: true,
            data: {
                customer: {
                    id: customer.id,
                    name: customer.name,
                    email: customer.email
                },
                orders,
                pagination: {
                    currentPage: page,
                    pageSize: limit,
                    totalOrders,
                    totalPages: Math.ceil(totalOrders / limit)
                }
            }
        });

    } catch (error) {
        console.error("Admin customer orders retrieval failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve customer orders."
        });
    }
});

// ============================================
// ADMIN - ANALYTICS ENDPOINTS
// ============================================

// Helper: date range filter
function buildDateFilter(period) {
    const now = new Date();
    let startDate;

    switch (period) {
        case "day":
            startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            break;
        case "week":
            startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            break;
        case "month":
            startDate = new Date(now.getFullYear(), now.getMonth(), 1);
            break;
        case "year":
            startDate = new Date(now.getFullYear(), 0, 1);
            break;
        default:
            startDate = new Date(now.getFullYear(), now.getMonth(), 1); // default: this month
    }

    return { createdAt: { gte: startDate } };
}

// GET /api/admin/analytics/summary
app.get("/api/admin/analytics/summary", async (req, res) => {
    try {
        // Authenticate admin
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const period = req.query.period || "month";
        const dateFilter = buildDateFilter(period);

        // Parallel queries for all summary metrics
        const [
            totalRevenueResult,
            totalOrdersResult,
            totalCustomersResult,
            totalProductsResult,
            avgOrderValueResult,
            conversionRateResult
        ] = await Promise.all([
            // Total revenue
            prisma.order.aggregate({
                where: { ...dateFilter, status: { not: "CANCELLED" } },
                _sum: { total: true }
            }),
            // Total orders
            prisma.order.count({ where: dateFilter }),
            // Total customers
            prisma.user.count({ where: { role: "CUSTOMER" } }),
            // Total products
            prisma.product.count({ where: { isActive: true } }),
            // Average order value
            prisma.order.aggregate({
                where: { ...dateFilter, status: { not: "CANCELLED" } },
                _avg: { total: true }
            }),
            // Conversion rate: orders / unique visitors (approximated via sessions)
            // For now: orders with paymentStatus = PAID / total orders
            prisma.order.groupBy({
                by: ["paymentStatus"],
                where: dateFilter,
                _count: { paymentStatus: true }
            })
        ]);

        const paidOrders = conversionRateResult.find(r => r.paymentStatus === "PAID")?._count.paymentStatus || 0;
        const totalOrdersCount = totalOrdersResult;
        const conversionRate = totalOrdersCount > 0 ? (paidOrders / totalOrdersCount * 100) : 0;

        return res.status(200).json({
            success: true,
            data: {
                period,
                totalRevenue: totalRevenueResult._sum.total || 0,
                totalOrders: totalOrdersCount,
                totalCustomers: totalCustomersResult,
                totalProducts: totalProductsResult,
                avgOrderValue: avgOrderValueResult._avg.total || 0,
                conversionRate: Math.round(conversionRate * 100) / 100
            }
        });

    } catch (error) {
        console.error("Analytics summary error:", error);
        return res.status(500).json({ success: false, message: "Unable to load analytics summary." });
    }
});

// GET /api/admin/analytics/revenue
app.get("/api/admin/analytics/revenue", async (req, res) => {
    try {
        // Authenticate admin (same pattern)
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const period = req.query.period || "month"; // day, week, month, year
        const dateFilter = buildDateFilter(period);

        // Determine grouping granularity
        let groupByFormat;
        let labelFormat;
        if (period === "day") {
            groupByFormat = "%H:00"; // hourly
            labelFormat = "HH:mm";
        } else if (period === "week") {
            groupByFormat = "%Y-%m-%d"; // daily
            labelFormat = "MMM dd";
        } else if (period === "month") {
            groupByFormat = "%Y-%m-%d"; // daily
            labelFormat = "MMM dd";
        } else {
            groupByFormat = "%Y-%m"; // monthly
            labelFormat = "MMM yyyy";
        }

        // Revenue over time (completed orders only) - using subquery to satisfy ONLY_FULL_GROUP_BY
        const revenueData = await prisma.$queryRaw(
            Prisma.sql`
                SELECT 
                    period,
                    SUM(revenue) as revenue,
                    SUM(orders) as orders
                FROM (
                    SELECT 
                        DATE_FORMAT(createdAt, ${groupByFormat}) as period,
                        CAST(total AS DECIMAL(10,2)) as revenue,
                        1 as orders
                    FROM \`Order\`
                    WHERE createdAt >= ${dateFilter.createdAt.gte}
                      AND status != 'CANCELLED'
                ) as t
                GROUP BY period
                ORDER BY period ASC
            `
        );


        // Format for chart
        const formatted = revenueData.map(row => ({
            period: row.period,
            revenue: Number(row.revenue),
            orders: Number(row.orders)
        }));

        return res.status(200).json({
            success: true,
            data: { period, revenue: formatted }
        });

    } catch (error) {
        console.error("Analytics revenue error:", error);
        return res.status(500).json({ success: false, message: "Unable to load revenue data." });
    }
});

// GET /api/admin/analytics/top-products
app.get("/api/admin/analytics/top-products", async (req, res) => {
    try {
        // Authenticate admin
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const period = req.query.period || "month";
        const limit = Math.min(Number(req.query.limit) || 10, 50);
        const dateFilter = buildDateFilter(period);

        // Top products by revenue
        const topByRevenue = await prisma.$queryRaw`
            SELECT 
                oi.productName,
                SUM(oi.quantity) as totalQuantity,
                SUM(CAST(oi.lineTotal AS DECIMAL(10,2))) as totalRevenue,
                COUNT(DISTINCT oi.orderId) as orderCount
            FROM OrderItem oi
            JOIN \`Order\` o ON oi.orderId = o.id
            WHERE o.createdAt >= ${dateFilter.createdAt.gte}
              AND o.status != 'CANCELLED'
            GROUP BY oi.productName
            ORDER BY totalRevenue DESC
            LIMIT ${limit}
        `;

        // Top products by quantity
        const topByQuantity = await prisma.$queryRaw`
            SELECT 
                oi.productName,
                SUM(oi.quantity) as totalQuantity,
                SUM(CAST(oi.lineTotal AS DECIMAL(10,2))) as totalRevenue,
                COUNT(DISTINCT oi.orderId) as orderCount
            FROM OrderItem oi
            JOIN \`Order\` o ON oi.orderId = o.id
            WHERE o.createdAt >= ${dateFilter.createdAt.gte}
              AND o.status != 'CANCELLED'
            GROUP BY oi.productName
            ORDER BY totalQuantity DESC
            LIMIT ${limit}
        `;

        return res.status(200).json({
            success: true,
            data: {
                period,
                topByRevenue: topByRevenue.map(r => ({
                    productName: r.productName,
                    totalQuantity: Number(r.totalQuantity),
                    totalRevenue: Number(r.totalRevenue),
                    orderCount: Number(r.orderCount)
                })),
                topByQuantity: topByQuantity.map(r => ({
                    productName: r.productName,
                    totalQuantity: Number(r.totalQuantity),
                    totalRevenue: Number(r.totalRevenue),
                    orderCount: Number(r.orderCount)
                }))
            }
        });

    } catch (error) {
        console.error("Analytics top-products error:", error);
        return res.status(500).json({ success: false, message: "Unable to load top products." });
    }
});

// GET /api/admin/analytics/conversion
app.get("/api/admin/analytics/conversion", async (req, res) => {
    try {
        // Authenticate admin
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const period = req.query.period || "month";
        const dateFilter = buildDateFilter(period);

        // Order status funnel
        const statusFunnel = await prisma.order.groupBy({
            by: ["status"],
            where: dateFilter,
            _count: { status: true }
        });

        // Payment status funnel
        const paymentFunnel = await prisma.order.groupBy({
            by: ["paymentStatus"],
            where: dateFilter,
            _count: { paymentStatus: true }
        });

        // Total sessions (unique visitors proxy) - using sessions created in period
        const totalSessions = await prisma.session.count({
            where: { createdAt: { gte: dateFilter.createdAt.gte } }
        });

        const totalOrders = statusFunnel.reduce((sum, s) => sum + s._count.status, 0);
        const completedOrders = statusFunnel.find(s => s.status === "DELIVERED")?._count.status || 0;
        const paidOrders = paymentFunnel.find(p => p.paymentStatus === "PAID")?._count.paymentStatus || 0;

        return res.status(200).json({
            success: true,
            data: {
                period,
                totalSessions,
                totalOrders,
                completedOrders,
                paidOrders,
                sessionToOrderRate: totalSessions > 0 ? Math.round((totalOrders / totalSessions) * 10000) / 100 : 0,
                orderToPaymentRate: totalOrders > 0 ? Math.round((paidOrders / totalOrders) * 10000) / 100 : 0,
                orderToCompleteRate: totalOrders > 0 ? Math.round((completedOrders / totalOrders) * 10000) / 100 : 0,
                statusFunnel: statusFunnel.map(s => ({ status: s.status, count: s._count.status })),
                paymentFunnel: paymentFunnel.map(p => ({ status: p.paymentStatus, count: p._count.paymentStatus }))
            }
        });

    } catch (error) {
        console.error("Analytics conversion error:", error);
        return res.status(500).json({ success: false, message: "Unable to load conversion data." });
    }
});
// ============================================
// ADMIN - CATEGORIES MANAGEMENT
// ============================================

// GET /api/admin/categories
app.get("/api/admin/categories", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const categories = await prisma.category.findMany({
            orderBy: { name: "asc" },
            include: {
                _count: { select: { product: true } }
            }
        });

        return res.status(200).json({
            success: true,
            data: categories.map(c => ({
                id: c.id,
                name: c.name,
                slug: c.slug,
                productCount: c._count.products,
                createdAt: c.createdAt,
                updatedAt: c.updatedAt
            }))
        });

    } catch (error) {
        console.error("Categories fetch error:", error);
        return res.status(500).json({ success: false, message: "Unable to load categories." });
    }
});

// POST /api/admin/categories
app.post("/api/admin/categories", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { name, slug } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Category name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        let cleanSlug = slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || cleanName.toLowerCase().replace(/\s+/g, "-");
        if (cleanSlug.length > 120) cleanSlug = cleanSlug.slice(0, 120);

        // Check unique
        const existing = await prisma.category.findFirst({
            where: { OR: [{ name: cleanName }, { slug: cleanSlug }] }
        });
        if (existing) {
            return res.status(409).json({ success: false, message: "Category with this name or slug already exists." });
        }

        const category = await prisma.category.create({
            data: { name: cleanName, slug: cleanSlug }
        });

        return res.status(201).json({ success: true, message: "Category created.", data: category });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Category already exists." });
        }
        console.error("Category create error:", error);
        return res.status(500).json({ success: false, message: "Unable to create category." });
    }
});

// PUT /api/admin/categories/:id
app.put("/api/admin/categories/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const categoryId = Number(req.params.id);
        if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
            return res.status(400).json({ success: false, message: "Invalid category ID." });
        }

        const { name, slug } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Category name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        let cleanSlug = slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || cleanName.toLowerCase().replace(/\s+/g, "-");
        if (cleanSlug.length > 120) cleanSlug = cleanSlug.slice(0, 120);

        // Check exists
        const existingCategory = await prisma.category.findUnique({ where: { id: categoryId } });
        if (!existingCategory) {
            return res.status(404).json({ success: false, message: "Category not found." });
        }

        // Check unique (excluding self)
        const conflict = await prisma.category.findFirst({
            where: {
                OR: [{ name: cleanName }, { slug: cleanSlug }],
                NOT: { id: categoryId }
            }
        });
        if (conflict) {
            return res.status(409).json({ success: false, message: "Category with this name or slug already exists." });
        }

        const category = await prisma.category.update({
            where: { id: categoryId },
            data: { name: cleanName, slug: cleanSlug }
        });

        return res.status(200).json({ success: true, message: "Category updated.", data: category });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Category already exists." });
        }
        console.error("Category update error:", error);
        return res.status(500).json({ success: false, message: "Unable to update category." });
    }
});

// DELETE /api/admin/categories/:id
app.delete("/api/admin/categories/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const categoryId = Number(req.params.id);
        if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
            return res.status(400).json({ success: false, message: "Invalid category ID." });
        }

        // Check if category has products
        const productCount = await prisma.product.count({ where: { categoryId } });
        if (productCount > 0) {
            return res.status(409).json({ success: false, message: `Cannot delete: ${productCount} product(s) use this category.` });
        }

        await prisma.category.delete({ where: { id: categoryId } });

        return res.status(200).json({ success: true, message: "Category deleted." });

    } catch (error) {
        if (error.code === "P2003") {
            return res.status(409).json({ success: false, message: "Cannot delete: category is in use." });
        }
        console.error("Category delete error:", error);
        return res.status(500).json({ success: false, message: "Unable to delete category." });
    }
});

// ============================================
// ADMIN - BRANDS MANAGEMENT
// ============================================

// GET /api/admin/brands
app.get("/api/admin/brands", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const brands = await prisma.brand.findMany({
            orderBy: { name: "asc" },
            include: {
                _count: { select: { product: true } }
            }
        });

        return res.status(200).json({
            success: true,
            data: brands.map(b => ({
                id: b.id,
                name: b.name,
                productCount: b._count.products,
                createdAt: b.createdAt,
                updatedAt: b.updatedAt
            }))
        });

    } catch (error) {
        console.error("Brands fetch error:", error);
        return res.status(500).json({ success: false, message: "Unable to load brands." });
    }
});

// POST /api/admin/brands
app.post("/api/admin/brands", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { name } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Brand name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        const existing = await prisma.brand.findUnique({ where: { name: cleanName } });
        if (existing) {
            return res.status(409).json({ success: false, message: "Brand already exists." });
        }

        const brand = await prisma.brand.create({ data: { name: cleanName } });

        return res.status(201).json({ success: true, message: "Brand created.", data: brand });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Brand already exists." });
        }
        console.error("Brand create error:", error);
        return res.status(500).json({ success: false, message: "Unable to create brand." });
    }
});

// PUT /api/admin/brands/:id
app.put("/api/admin/brands/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const brandId = Number(req.params.id);
        if (!Number.isSafeInteger(brandId) || brandId < 1) {
            return res.status(400).json({ success: false, message: "Invalid brand ID." });
        }

        const { name } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Brand name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        const existingBrand = await prisma.brand.findUnique({ where: { id: brandId } });
        if (!existingBrand) {
            return res.status(404).json({ success: false, message: "Brand not found." });
        }

        const conflict = await prisma.brand.findFirst({
            where: { name: cleanName, NOT: { id: brandId } }
        });
        if (conflict) {
            return res.status(409).json({ success: false, message: "Brand already exists." });
        }

        const brand = await prisma.brand.update({
            where: { id: brandId },
            data: { name: cleanName }
        });

        return res.status(200).json({ success: true, message: "Brand updated.", data: brand });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Brand already exists." });
        }
        console.error("Brand update error:", error);
        return res.status(500).json({ success: false, message: "Unable to update brand." });
    }
});

// DELETE /api/admin/brands/:id
app.delete("/api/admin/brands/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const brandId = Number(req.params.id);
        if (!Number.isSafeInteger(brandId) || brandId < 1) {
            return res.status(400).json({ success: false, message: "Invalid brand ID." });
        }

        const productCount = await prisma.product.count({ where: { brandId } });
        if (productCount > 0) {
            return res.status(409).json({ success: false, message: `Cannot delete: ${productCount} product(s) use this brand.` });
        }

        await prisma.brand.delete({ where: { id: brandId } });

        return res.status(200).json({ success: true, message: "Brand deleted." });

    } catch (error) {
        if (error.code === "P2003") {
            return res.status(409).json({ success: false, message: "Cannot delete: brand is in use." });
        }
        console.error("Brand delete error:", error);
        return res.status(500).json({ success: false, message: "Unable to delete brand." });
    }
});

// ============================================
// ADMIN - SHOPS MANAGEMENT
// ============================================

// GET /api/admin/shops - List all shops
app.get("/api/admin/shops", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const shops = await prisma.shop.findMany({
            orderBy: { sortOrder: "asc" },
            include: {
                _count: { select: { category: true } }
            }
        });

        return res.status(200).json({
            success: true,
            data: shops.map(s => ({
                id: s.id,
                name: s.name,
                slug: s.slug,
                description: s.description,
                imageUrl: s.imageUrl,
                isActive: s.isActive,
                sortOrder: s.sortOrder,
                categoryCount: s._count.category,
                createdAt: s.createdAt,
                updatedAt: s.updatedAt
            }))
        });

    } catch (error) {
        console.error("Shops fetch error:", error);
        return res.status(500).json({ success: false, message: "Unable to load shops." });
    }
});

// POST /api/admin/shops - Create shop
app.post("/api/admin/shops", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { name, slug, description, imageUrl, isActive, sortOrder } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Shop name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        let cleanSlug = slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || cleanName.toLowerCase().replace(/\s+/g, "-");
        if (cleanSlug.length > 120) cleanSlug = cleanSlug.slice(0, 120);

        // Check unique
        const existing = await prisma.shop.findFirst({
            where: { OR: [{ name: cleanName }, { slug: cleanSlug }] }
        });
        if (existing) {
            return res.status(409).json({ success: false, message: "Shop with this name or slug already exists." });
        }

        const shop = await prisma.shop.create({
            data: {
                name: cleanName,
                slug: cleanSlug,
                description: description?.trim() || null,
                imageUrl: imageUrl?.trim() || null,
                isActive: isActive !== undefined ? Boolean(isActive) : true,
                sortOrder: Number.isSafeInteger(sortOrder) ? sortOrder : 0
            }
        });

        return res.status(201).json({ success: true, message: "Shop created.", data: shop });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Shop already exists." });
        }
        console.error("Shop create error:", error);
        return res.status(500).json({ success: false, message: "Unable to create shop." });
    }
});

// PUT /api/admin/shops/:id - Update shop
app.put("/api/admin/shops/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const shopId = Number(req.params.id);
        if (!Number.isSafeInteger(shopId) || shopId < 1) {
            return res.status(400).json({ success: false, message: "Invalid shop ID." });
        }

        const { name, slug, description, imageUrl, isActive, sortOrder } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Shop name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        let cleanSlug = slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || cleanName.toLowerCase().replace(/\s+/g, "-");
        if (cleanSlug.length > 120) cleanSlug = cleanSlug.slice(0, 120);

        // Check exists
        const existingShop = await prisma.shop.findUnique({ where: { id: shopId } });
        if (!existingShop) {
            return res.status(404).json({ success: false, message: "Shop not found." });
        }

        // Check unique (excluding self)
        const conflict = await prisma.shop.findFirst({
            where: {
                OR: [{ name: cleanName }, { slug: cleanSlug }],
                NOT: { id: shopId }
            }
        });
        if (conflict) {
            return res.status(409).json({ success: false, message: "Shop with this name or slug already exists." });
        }

        const shop = await prisma.shop.update({
            where: { id: shopId },
            data: {
                name: cleanName,
                slug: cleanSlug,
                description: description?.trim() || null,
                imageUrl: imageUrl?.trim() || null,
                isActive: isActive !== undefined ? Boolean(isActive) : existingShop.isActive,
                sortOrder: Number.isSafeInteger(sortOrder) ? sortOrder : existingShop.sortOrder
            }
        });

        return res.status(200).json({ success: true, message: "Shop updated.", data: shop });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Shop already exists." });
        }
        console.error("Shop update error:", error);
        return res.status(500).json({ success: false, message: "Unable to update shop." });
    }
});

// DELETE /api/admin/shops/:id - Delete shop
app.delete("/api/admin/shops/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const shopId = Number(req.params.id);
        if (!Number.isSafeInteger(shopId) || shopId < 1) {
            return res.status(400).json({ success: false, message: "Invalid shop ID." });
        }

        // Check if shop has categories
        const categoryCount = await prisma.category.count({ where: { shopId } });
        if (categoryCount > 0) {
            return res.status(409).json({ success: false, message: `Cannot delete: ${categoryCount} category(ies) use this shop.` });
        }

        await prisma.shop.delete({ where: { id: shopId } });

        return res.status(200).json({ success: true, message: "Shop deleted." });

    } catch (error) {
        if (error.code === "P2003") {
            return res.status(409).json({ success: false, message: "Cannot delete: shop is in use." });
        }
        console.error("Shop delete error:", error);
        return res.status(500).json({ success: false, message: "Unable to delete shop." });
    }
});


// ============================================
// ADMIN - MINI-CATEGORIES MANAGEMENT
// ============================================

// GET /api/admin/mini-categories - List all mini-categories
app.get("/api/admin/mini-categories", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { categoryId, shopId } = req.query;

        const where = {};
        if (categoryId) where.categoryId = Number(categoryId);
        if (shopId) where.category = { shopId: Number(shopId) };

        const miniCategories = await prisma.miniCategory.findMany({
            where,
            orderBy: { sortOrder: "asc" },
            include: {
                category: {
                    select: { id: true, name: true, slug: true, shop: { select: { id: true, name: true } } }
                },
                _count: { select: { product: true } }
            }
        });

        return res.status(200).json({
            success: true,
            data: miniCategories.map(m => ({
                id: m.id,
                name: m.name,
                slug: m.slug,
                description: m.description,
                imageUrl: m.imageUrl,
                isActive: m.isActive,
                sortOrder: m.sortOrder,
                categoryId: m.categoryId,
                category: m.category,
                productCount: m._count.product,
                createdAt: m.createdAt,
                updatedAt: m.updatedAt
            }))
        });

    } catch (error) {
        console.error("Mini-categories fetch error:", error);
        return res.status(500).json({ success: false, message: "Unable to load mini-categories." });
    }
});

// POST /api/admin/mini-categories - Create mini-category
app.post("/api/admin/mini-categories", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { name, slug, description, imageUrl, isActive, sortOrder, categoryId } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Mini-category name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        let cleanSlug = slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || cleanName.toLowerCase().replace(/\s+/g, "-");
        if (cleanSlug.length > 120) cleanSlug = cleanSlug.slice(0, 120);

        if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
            return res.status(400).json({ success: false, message: "Valid category ID is required." });
        }

        // Verify category exists
        const category = await prisma.category.findUnique({ where: { id: categoryId } });
        if (!category) {
            return res.status(400).json({ success: false, message: "Selected category does not exist." });
        }

        // Check unique within category
        const existing = await prisma.miniCategory.findFirst({
            where: { OR: [{ name: cleanName }, { slug: cleanSlug }], categoryId }
        });
        if (existing) {
            return res.status(409).json({ success: false, message: "Mini-category with this name or slug already exists in this category." });
        }

        const miniCategory = await prisma.miniCategory.create({
            data: {
                name: cleanName,
                slug: cleanSlug,
                description: description?.trim() || null,
                imageUrl: imageUrl?.trim() || null,
                isActive: isActive !== undefined ? Boolean(isActive) : true,
                sortOrder: Number.isSafeInteger(sortOrder) ? sortOrder : 0,
                categoryId
            },
            include: {
                category: { select: { id: true, name: true, slug: true, shop: { select: { id: true, name: true } } } }
            }
        });

        return res.status(201).json({ success: true, message: "Mini-category created.", data: miniCategory });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Mini-category already exists." });
        }
        if (error.code === "P2003") {
            return res.status(400).json({ success: false, message: "Invalid category reference." });
        }
        console.error("Mini-category create error:", error);
        return res.status(500).json({ success: false, message: "Unable to create mini-category." });
    }
});

// PUT /api/admin/mini-categories/:id - Update mini-category
app.put("/api/admin/mini-categories/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const miniCategoryId = Number(req.params.id);
        if (!Number.isSafeInteger(miniCategoryId) || miniCategoryId < 1) {
            return res.status(400).json({ success: false, message: "Invalid mini-category ID." });
        }

        const { name, slug, description, imageUrl, isActive, sortOrder, categoryId } = req.body || {};

        if (!name || typeof name !== "string" || !name.trim()) {
            return res.status(400).json({ success: false, message: "Mini-category name is required." });
        }

        const cleanName = name.trim();
        if (cleanName.length > 100) {
            return res.status(400).json({ success: false, message: "Name must not exceed 100 characters." });
        }

        let cleanSlug = slug?.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || cleanName.toLowerCase().replace(/\s+/g, "-");
        if (cleanSlug.length > 120) cleanSlug = cleanSlug.slice(0, 120);

        // Check exists
        const existingMiniCategory = await prisma.miniCategory.findUnique({ where: { id: miniCategoryId } });
        if (!existingMiniCategory) {
            return res.status(404).json({ success: false, message: "Mini-category not found." });
        }

        // If changing category, verify it exists
        let targetCategoryId = existingMiniCategory.categoryId;
        if (categoryId !== undefined && categoryId !== null) {
            if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
                return res.status(400).json({ success: false, message: "Valid category ID is required." });
            }
            const category = await prisma.category.findUnique({ where: { id: categoryId } });
            if (!category) {
                return res.status(400).json({ success: false, message: "Selected category does not exist." });
            }
            targetCategoryId = categoryId;
        }

        // Check unique (excluding self)
        const conflict = await prisma.miniCategory.findFirst({
            where: {
                OR: [{ name: cleanName }, { slug: cleanSlug }],
                categoryId: targetCategoryId,
                NOT: { id: miniCategoryId }
            }
        });
        if (conflict) {
            return res.status(409).json({ success: false, message: "Mini-category with this name or slug already exists in this category." });
        }

        const miniCategory = await prisma.miniCategory.update({
            where: { id: miniCategoryId },
            data: {
                name: cleanName,
                slug: cleanSlug,
                description: description?.trim() || null,
                imageUrl: imageUrl?.trim() || null,
                isActive: isActive !== undefined ? Boolean(isActive) : existingMiniCategory.isActive,
                sortOrder: Number.isSafeInteger(sortOrder) ? sortOrder : existingMiniCategory.sortOrder,
                categoryId: targetCategoryId
            },
            include: {
                category: { select: { id: true, name: true, slug: true, shop: { select: { id: true, name: true } } } }
            }
        });

        return res.status(200).json({ success: true, message: "Mini-category updated.", data: miniCategory });

    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({ success: false, message: "Mini-category already exists." });
        }
        if (error.code === "P2003") {
            return res.status(400).json({ success: false, message: "Invalid category reference." });
        }
        console.error("Mini-category update error:", error);
        return res.status(500).json({ success: false, message: "Unable to update mini-category." });
    }
});

// DELETE /api/admin/mini-categories/:id - Delete mini-category
app.delete("/api/admin/mini-categories/:id", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const miniCategoryId = Number(req.params.id);
        if (!Number.isSafeInteger(miniCategoryId) || miniCategoryId < 1) {
            return res.status(400).json({ success: false, message: "Invalid mini-category ID." });
        }

        // Check if mini-category has products
        const productCount = await prisma.product.count({ where: { miniCategoryId } });
        if (productCount > 0) {
            return res.status(409).json({ success: false, message: `Cannot delete: ${productCount} product(s) use this mini-category.` });
        }

        await prisma.miniCategory.delete({ where: { id: miniCategoryId } });

        return res.status(200).json({ success: true, message: "Mini-category deleted." });

    } catch (error) {
        if (error.code === "P2003") {
            return res.status(409).json({ success: false, message: "Cannot delete: mini-category is in use." });
        }
        console.error("Mini-category delete error:", error);
        return res.status(500).json({ success: false, message: "Unable to delete mini-category." });
    }
});

// ============================================
// CUSTOMER SUPPORT - SUPPORT TICKETS
// ============================================

// POST /api/support/tickets - Create a new support ticket (customer)
app.post("/api/support/tickets", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in to submit a ticket." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({ success: false, message: "Your session is invalid or expired. Please log in again." });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({ success: false, message: "Only customers can submit support tickets." });
        }

        const { subject, category, message, productId, orderId } = req.body || {};

        if (!subject || !category || !message || !subject.trim() || !message.trim()) {
            return res.status(400).json({ success: false, message: "Subject, category, and message are required." });
        }

        if (subject.trim().length > 200) {
            return res.status(400).json({ success: false, message: "Subject must not exceed 200 characters." });
        }

        if (message.trim().length > 5000) {
            return res.status(400).json({ success: false, message: "Message must not exceed 5000 characters." });
        }

        // Validate category
        const validCategories = ["PRODUCT_COMPLAINT", "PRODUCT_FEEDBACK", "ORDER_ISSUE", "GENERAL_QUERY"];
        if (!validCategories.includes(category)) {
            return res.status(400).json({ success: false, message: "Invalid category." });
        }

        // Validate productId if provided
        if (productId) {
            const product = await prisma.product.findUnique({ where: { id: Number(productId) }, select: { id: true } });
            if (!product) {
                return res.status(400).json({ success: false, message: "Invalid product." });
            }
        }

        // Validate orderId if provided - must belong to the user
        if (orderId) {
            const order = await prisma.order.findFirst({ where: { id: Number(orderId), userId: session.user.id }, select: { id: true } });
            if (!order) {
                return res.status(400).json({ success: false, message: "Invalid order." });
            }
        }

        // Generate unique ticket ID
        const ticketId = "GG-" + Date.now().toString(36).toUpperCase() + "-" + randomBytes(4).toString("hex").toUpperCase();

        const ticket = await prisma.supportTicket.create({
            data: {
                ticketId,
                userId: session.user.id,
                subject: subject.trim(),
                category,
                productId: productId ? Number(productId) : null,
                orderId: orderId ? Number(orderId) : null,
                messages: {
                    create: {
                        userId: session.user.id,
                        message: message.trim(),
                        isAdmin: false,
                        isRead: false
                    }
                }
            },
            include: {
                messages: true,
                product: { select: { id: true, name: true } },
                order: { select: { id: true, orderNumber: true } }
            }
        });

        return res.status(201).json({
            success: true,
            message: "Support ticket created successfully.",
            data: {
                id: ticket.id,
                ticketId: ticket.ticketId,
                subject: ticket.subject,
                category: ticket.category,
                status: ticket.status,
                productId: ticket.productId,
                product: ticket.product,
                orderId: ticket.orderId,
                order: ticket.order,
                createdAt: ticket.createdAt,
                messages: ticket.messages.map(m => ({
                    id: m.id,
                    message: m.message,
                    isAdmin: m.isAdmin,
                    createdAt: m.createdAt
                }))
            }
        });

    } catch (error) {
        console.error("Create support ticket error:", error);
        return res.status(500).json({ success: false, message: "Unable to create support ticket." });
    }
});

// GET /api/support/tickets - List customer's tickets
app.get("/api/support/tickets", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({ success: false, message: "Your session is invalid or expired. Please log in again." });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({ success: false, message: "Customer access required." });
        }

        const tickets = await prisma.supportTicket.findMany({
            where: { userId: session.user.id },
            orderBy: { updatedAt: "desc" },
            include: {
                product: { select: { id: true, name: true } },
                order: { select: { id: true, orderNumber: true } },
                messages: { take: 1, orderBy: { createdAt: "desc" } }
            }
        });

        const ticketIds = tickets.map(t => t.id);
        const unreadGroups = ticketIds.length > 0
            ? await prisma.supportMessage.groupBy({
                by: ["ticketId"],
                where: { ticketId: { in: ticketIds }, isAdmin: true, isRead: false },
                _count: { id: true }
            })
            : [];
        const unreadMap = new Map(unreadGroups.map(g => [g.ticketId, g._count.id]));

        return res.status(200).json({
            success: true,
            data: tickets.map(t => ({
                id: t.id,
                ticketId: t.ticketId,
                subject: t.subject,
                category: t.category,
                status: t.status,
                productId: t.productId,
                product: t.product,
                orderId: t.orderId,
                order: t.order,
                createdAt: t.createdAt,
                updatedAt: t.updatedAt,
                lastMessage: t.messages[0] ? {
                    message: t.messages[0].message,
                    isAdmin: t.messages[0].isAdmin,
                    createdAt: t.messages[0].createdAt
                } : null,
                unreadCount: unreadMap.get(t.id) || 0
            }))
        });

    } catch (error) {
        console.error("List support tickets error:", error);
        return res.status(500).json({ success: false, message: "Unable to load tickets." });
    }
});

// GET /api/support/tickets/:ticketId - Get ticket with messages (customer)
app.get("/api/support/tickets/:ticketId", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({ success: false, message: "Your session is invalid or expired. Please log in again." });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({ success: false, message: "Customer access required." });
        }

        const ticket = await prisma.supportTicket.findFirst({
            where: { ticketId: req.params.ticketId, userId: session.user.id },
            include: {
                product: { select: { id: true, name: true } },
                order: { select: { id: true, orderNumber: true } },
                messages: { orderBy: { createdAt: "asc" } }
            }
        });

        if (!ticket) {
            return res.status(404).json({ success: false, message: "Ticket not found." });
        }

        // Mark admin replies as read by the customer
        await prisma.supportMessage.updateMany({
            where: { ticketId: ticket.id, isAdmin: true, isRead: false },
            data: { isRead: true }
        });

        return res.status(200).json({
            success: true,
            data: {
                id: ticket.id,
                ticketId: ticket.ticketId,
                subject: ticket.subject,
                category: ticket.category,
                status: ticket.status,
                productId: ticket.productId,
                product: ticket.product,
                orderId: ticket.orderId,
                order: ticket.order,
                createdAt: ticket.createdAt,
                updatedAt: ticket.updatedAt,
                closedAt: ticket.closedAt,
                messages: ticket.messages.map(m => ({
                    id: m.id,
                    message: m.message,
                    isAdmin: m.isAdmin,
                    isRead: m.isRead,
                    createdAt: m.createdAt
                }))
            }
        });

    } catch (error) {
        console.error("Get support ticket error:", error);
        return res.status(500).json({ success: false, message: "Unable to load ticket." });
    }
});

// POST /api/support/tickets/:ticketId/messages - Add message to ticket (customer)
app.post("/api/support/tickets/:ticketId/messages", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({ success: false, message: "Your session is invalid or expired. Please log in again." });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({ success: false, message: "Customer access required." });
        }

        const { message } = req.body || {};
        if (!message || typeof message !== "string" || !message.trim()) {
            return res.status(400).json({ success: false, message: "Message is required." });
        }
        if (message.trim().length > 5000) {
            return res.status(400).json({ success: false, message: "Message must not exceed 5000 characters." });
        }

        const ticket = await prisma.supportTicket.findFirst({
            where: { ticketId: req.params.ticketId, userId: session.user.id }
        });

        if (!ticket) {
            return res.status(404).json({ success: false, message: "Ticket not found." });
        }

        // Mark admin replies as read by the customer
        await prisma.supportMessage.updateMany({
            where: { ticketId: ticket.id, isAdmin: true, isRead: false },
            data: { isRead: true }
        });

        if (ticket.status === "CLOSED") {
            return res.status(400).json({ success: false, message: "Cannot add messages to a closed ticket." });
        }

        const newMessage = await prisma.supportMessage.create({
            data: {
                ticketId: ticket.id,
                userId: session.user.id,
                message: message.trim(),
                isAdmin: false,
                isRead: false
            }
        });

        await prisma.supportTicket.update({
            where: { id: ticket.id },
            data: { updatedAt: new Date() }
        });

        return res.status(201).json({
            success: true,
            message: "Message sent.",
            data: {
                id: newMessage.id,
                message: newMessage.message,
                isAdmin: newMessage.isAdmin,
                createdAt: newMessage.createdAt
            }
        });

    } catch (error) {
        console.error("Add support message error:", error);
        return res.status(500).json({ success: false, message: "Unable to send message." });
    }
});

// ============================================
// ADMIN - CUSTOMER SUPPORT
// ============================================

// GET /api/admin/support/tickets - List all tickets (admin)
app.get("/api/admin/support/tickets", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { status, category, search, period, page = 1, limit = 20 } = req.query;

        const where = {};
        if (status) where.status = status;
        if (category) where.category = category;
        if (period && ["day", "week", "month", "year"].includes(period)) {
            Object.assign(where, buildDateFilter(period));
        }
        if (search) {
            where.OR = [
                { ticketId: { contains: search } },
                { subject: { contains: search } },
                { user: { name: { contains: search } } },
                { user: { email: { contains: search } } }
            ];
        }

        const [tickets, total] = await Promise.all([
            prisma.supportTicket.findMany({
                where,
                orderBy: { updatedAt: "desc" },
                skip: (Number(page) - 1) * Number(limit),
                take: Number(limit),
                include: {
                    user: { select: { id: true, name: true, email: true } },
                    product: { select: { id: true, name: true } },
                    order: { select: { id: true, orderNumber: true } },
                    messages: { take: 1, orderBy: { createdAt: "desc" } }
                }
            }),
            prisma.supportTicket.count({ where })
        ]);

        const ticketIds = tickets.map(t => t.id);
        const unreadGroups = ticketIds.length > 0
            ? await prisma.supportMessage.groupBy({
                by: ["ticketId"],
                where: { ticketId: { in: ticketIds }, isAdmin: false, isRead: false },
                _count: { id: true }
            })
            : [];
        const unreadMap = new Map(unreadGroups.map(g => [g.ticketId, g._count.id]));

        return res.status(200).json({
            success: true,
            data: tickets.map(t => ({
                id: t.id,
                ticketId: t.ticketId,
                subject: t.subject,
                category: t.category,
                status: t.status,
                user: t.user,
                productId: t.productId,
                product: t.product,
                orderId: t.orderId,
                order: t.order,
                createdAt: t.createdAt,
                updatedAt: t.updatedAt,
                closedAt: t.closedAt,
                lastMessage: t.messages[0] ? {
                    message: t.messages[0].message,
                    isAdmin: t.messages[0].isAdmin,
                    createdAt: t.messages[0].createdAt
                } : null,
                unreadCount: unreadMap.get(t.id) || 0
            })),
            pagination: {
                page: Number(page),
                limit: Number(limit),
                total,
                totalPages: Math.ceil(total / Number(limit))
            }
        });

    } catch (error) {
        console.error("Admin list support tickets error:", error);
        return res.status(500).json({ success: false, message: "Unable to load tickets." });
    }
});

// GET /api/admin/support/tickets/:ticketId - Get ticket with messages (admin)
app.get("/api/admin/support/tickets/:ticketId", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const ticket = await prisma.supportTicket.findUnique({
            where: { ticketId: req.params.ticketId },
            include: {
                user: { select: { id: true, name: true, email: true } },
                product: { select: { id: true, name: true } },
                order: { select: { id: true, orderNumber: true } },
                messages: { orderBy: { createdAt: "asc" } }
            }
        });

        if (!ticket) {
            return res.status(404).json({ success: false, message: "Ticket not found." });
        }

        // Mark admin replies as read by the customer
        await prisma.supportMessage.updateMany({
            where: { ticketId: ticket.id, isAdmin: true, isRead: false },
            data: { isRead: true }
        });

        // Mark customer messages as read by admin
        await prisma.supportMessage.updateMany({
            where: { ticketId: ticket.id, isAdmin: false, isRead: false },
            data: { isRead: true }
        });

        return res.status(200).json({
            success: true,
            data: {
                id: ticket.id,
                ticketId: ticket.ticketId,
                subject: ticket.subject,
                category: ticket.category,
                status: ticket.status,
                user: ticket.user,
                productId: ticket.productId,
                product: ticket.product,
                orderId: ticket.orderId,
                order: ticket.order,
                createdAt: ticket.createdAt,
                updatedAt: ticket.updatedAt,
                closedAt: ticket.closedAt,
                messages: ticket.messages.map(m => ({
                    id: m.id,
                    userId: m.userId,
                    message: m.message,
                    isAdmin: m.isAdmin,
                    isRead: m.isRead,
                    createdAt: m.createdAt
                }))
            }
        });

    } catch (error) {
        console.error("Admin get support ticket error:", error);
        return res.status(500).json({ success: false, message: "Unable to load ticket." });
    }
});

// POST /api/admin/support/tickets/:ticketId/messages - Admin reply
app.post("/api/admin/support/tickets/:ticketId/messages", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { message } = req.body || {};
        if (!message || typeof message !== "string" || !message.trim()) {
            return res.status(400).json({ success: false, message: "Message is required." });
        }
        if (message.trim().length > 5000) {
            return res.status(400).json({ success: false, message: "Message must not exceed 5000 characters." });
        }

        const ticket = await prisma.supportTicket.findUnique({
            where: { ticketId: req.params.ticketId }
        });

        if (!ticket) {
            return res.status(404).json({ success: false, message: "Ticket not found." });
        }

        // Mark admin replies as read by the customer
        await prisma.supportMessage.updateMany({
            where: { ticketId: ticket.id, isAdmin: true, isRead: false },
            data: { isRead: true }
        });

        const newMessage = await prisma.supportMessage.create({
            data: {
                ticketId: ticket.id,
                userId: session.user.id,
                message: message.trim(),
                isAdmin: true,
                isRead: false // Customer hasn't read it yet
            }
        });

        await prisma.supportTicket.update({
            where: { id: ticket.id },
            data: { updatedAt: new Date() }
        });

        return res.status(201).json({
            success: true,
            message: "Reply sent.",
            data: {
                id: newMessage.id,
                message: newMessage.message,
                isAdmin: newMessage.isAdmin,
                createdAt: newMessage.createdAt
            }
        });

    } catch (error) {
        console.error("Admin reply error:", error);
        return res.status(500).json({ success: false, message: "Unable to send reply." });
    }
});

// PATCH /api/admin/support/tickets/:ticketId/status - Update ticket status (admin)
app.patch("/api/admin/support/tickets/:ticketId/status", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({ success: false, message: "Please log in." });
        }

        const tokenHash = createHash("sha256").update(sessionToken).digest("hex");
        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive || session.user.role !== "ADMIN") {
            return res.status(403).json({ success: false, message: "Administrator access required." });
        }

        const { status } = req.body || {};
        const validStatuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid status." });
        }

        const ticket = await prisma.supportTicket.findUnique({
            where: { ticketId: req.params.ticketId }
        });

        if (!ticket) {
            return res.status(404).json({ success: false, message: "Ticket not found." });
        }

        // Mark admin replies as read by the customer
        await prisma.supportMessage.updateMany({
            where: { ticketId: ticket.id, isAdmin: true, isRead: false },
            data: { isRead: true }
        });

        const updateData = { status, updatedAt: new Date() };
        if (status === "CLOSED") {
            updateData.closedAt = new Date();
        }

        const updatedTicket = await prisma.supportTicket.update({
            where: { id: ticket.id },
            data: updateData
        });

        return res.status(200).json({
            success: true,
            message: "Ticket status updated.",
            data: { status: updatedTicket.status, closedAt: updatedTicket.closedAt }
        });

    } catch (error) {
        console.error("Update ticket status error:", error);
        return res.status(500).json({ success: false, message: "Unable to update ticket status." });
    }
});

// ============================================
// GET ORDER BY ORDER NUMBER
// ============================================

app.get("/api/orders/:orderNumber", async (req, res) => {
    try {
        // 1. Require a valid customer session.
        const sessionToken = req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to view this order."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({
                success: false,
                message: "A customer account is required."
            });
        }

        // 2. Find an order belonging to this authenticated customer.
        const order = await prisma.order.findFirst({
            where: {
                orderNumber: req.params.orderNumber,
                userId: session.user.id
            },
            select: {
                orderNumber: true,
                subtotal: true,
                deliveryCharge: true,
                total: true,
                paymentMethod: true,
                paymentStatus: true,
                status: true,
                createdAt: true,
                orderitem: {
                    select: {
                        productName: true,
                        unitPrice: true,
                        quantity: true,
                        lineTotal: true
                    }
                }
            }
        });

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Order not found."
            });
        }

        // 3. Return only the order details needed by the customer.
        return res.status(200).json({
            success: true,
            data: order
        });

    } catch (error) {
        console.error("Order retrieval failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve your order right now."
        });
    }
});
// GET /api/orders
// Retrieve orders belonging to the authenticated customer.
app.get("/api/orders", async (req, res) => {
    try {
        // 1. Check for the session cookie.
        const sessionToken = req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to view your orders."
            });
        }

        // 2. Hash the session token to find the database session.
        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        // 3. Validate the session and account.
        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({
                success: false,
                message: "A customer account is required."
            });
        }

        // 4. Retrieve only this customer's orders.
        const orders = await prisma.order.findMany({
            where: {
                userId: session.user.id
            },
            orderBy: {
                createdAt: "desc"
            },
            select: {
                orderNumber: true,
                subtotal: true,
                deliveryCharge: true,
                total: true,
                paymentMethod: true,
                paymentStatus: true,
                status: true,
                createdAt: true,
                orderitem: {
                    select: {
                        productName: true,
                        unitPrice: true,
                        quantity: true,
                        lineTotal: true
                    }
                }
            }
        });

        // 5. Return the customer's order history.
        return res.status(200).json({
            success: true,
            data: orders
        });

    } catch (error) {
        console.error("My Orders retrieval failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve your orders right now."
        });
    }
});


// ============================================
// ADMIN - GET ALL CUSTOMER ORDERS
// ============================================

app.get("/api/admin/orders", async (req, res) => {
    try {
        // 1. Authenticate using the existing session cookie.
        const sessionToken = req.cookies?.gg_admin_session;
        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to access the admin dashboard."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        // 2. Only administrators can access this endpoint.
        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 3. Validate pagination.
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid pagination parameters."
            });
        }

        // 4. Validate optional status filter.
        const allowedStatuses = [
            "PENDING",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED"
        ];

        const status = req.query.status
            ? String(req.query.status).toUpperCase()
            : null;

        if (status && !allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status."
            });
        }

        // 5. Validate optional search term.
        const search = typeof req.query.search === "string"
            ? req.query.search.trim()
            : "";

        if (search.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Search term must not exceed 100 characters."
            });
        }

        // 6. Build database filters.
        const where = {};

        if (status) {
            where.status = status;
        }

        if (search) {
            where.OR = [
                {
                    orderNumber: {
                        contains: search
                    }
                },
                {
                    customerName: {
                        contains: search
                    }
                },
                {
                    email: {
                        contains: search
                    }
                }
            ];
        }

        // 7. Fetch orders and total count.
        const [orders, totalOrders] = await prisma.$transaction([
            prisma.order.findMany({
                where,
                orderBy: {
                    createdAt: "desc"
                },
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    orderNumber: true,
                    customerName: true,
                    email: true,
                    phone: true,
                    address: true,
                    city: true,
                    postalCode: true,
                    subtotal: true,
                    deliveryCharge: true,
                    total: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    status: true,
                    createdAt: true,
                    updatedAt: true,
                    orderitem: {
                        select: {
                            productName: true,
                            unitPrice: true,
                            quantity: true,
                            lineTotal: true
                        }
                    }
                }
            }),

            prisma.order.count({ where })
        ]);

        // 8. Return paginated results.
        return res.status(200).json({
            success: true,
            data: orders,
            pagination: {
                currentPage: page,
                pageSize: limit,
                totalOrders,
                totalPages: Math.ceil(totalOrders / limit)
            }
        });

    } catch (error) {
        console.error("Admin order retrieval failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve customer orders."
        });
    }
});



// ============================================
// CANCEL CUSTOMER ORDER
// ============================================

app.post("/api/orders/:orderNumber/cancel", async (req, res) => {
    try {
        // 1. Authenticate the customer.
        const sessionToken = req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to cancel your order."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({
                success: false,
                message: "A customer account is required."
            });
        }

        // 2. Validate the order number.
        const orderNumber = req.params.orderNumber;

        if (
            typeof orderNumber !== "string" ||
            !orderNumber.trim() ||
            orderNumber.length > 40
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order number."
            });
        }

        // 3. Restore stock and cancel the order atomically.
        const cancelledOrder = await prisma.$transaction(async (tx) => {

            // Find an order belonging to this customer.
            const order = await tx.order.findFirst({
                where: {
                    orderNumber: orderNumber.trim(),
                    userId: session.user.id
                },
                include: {
                    orderitem: {
                        select: {
                            productId: true,
                            productName: true,
                            quantity: true
                        }
                    }
                }
            });

            if (!order) {
                const error = new Error("Order not found.");
                error.statusCode = 404;
                throw error;
            }

            // Only pending orders can be cancelled.
            if (order.status !== "PENDING") {
                const error = new Error(
                    `This order cannot be cancelled because its current status is ${order.status}.`
                );
                error.statusCode = 409;
                throw error;
            }

            // Conditional update prevents duplicate stock restoration
            // if cancellation requests arrive simultaneously.
            const statusUpdate = await tx.order.updateMany({
                where: {
                    id: order.id,
                    userId: session.user.id,
                    status: "PENDING"
                },
                data: {
                    status: "CANCELLED"
                }
            });

            if (statusUpdate.count !== 1) {
                const error = new Error(
                    "This order has already been cancelled or its status has changed."
                );
                error.statusCode = 409;
                throw error;
            }

            // Restore the stock for every ordered product.
            for (const item of order.items) {
                await tx.product.update({
                    where: {
                        id: item.productId
                    },
                    data: {
                        stock: {
                            increment: item.quantity
                        }
                    }
                });
            }

            return {
                orderNumber: order.orderNumber,
                status: "CANCELLED"
            };
        });

        return res.status(200).json({
            success: true,
            message: "Your order has been cancelled successfully. Stock has been restored.",
            data: cancelledOrder
        });

    } catch (error) {

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
        }

        console.error("Order cancellation failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to cancel your order right now."
        });
    }
});



// GET /api/auth/me
app.get("/api/auth/me", async (req, res) => {
    try {
                // Check both admin and customer cookies
        const sessionToken = req.cookies?.gg_admin_session || req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "You are not logged in."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        return res.status(200).json({
            success: true,
            message: "You are logged in.",
            data: {
                id: session.user.id,
                name: session.user.name,
                email: session.user.email,
                role: session.user.role
            }
        });
    } catch (error) {
        console.error("Session verification failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to verify your session right now."
        });
    }
});

// POST /api/auth/logout
app.post("/api/auth/logout", async (req, res) => {
    try {
                // Clear both possible session cookies
        const adminToken = req.cookies?.gg_admin_session;
        const customerToken = req.cookies?.gg_session;

        if (adminToken) {
            const tokenHash = createHash("sha256")
                .update(adminToken)
                .digest("hex");
            await prisma.session.deleteMany({ where: { tokenHash } });
        }

        if (customerToken) {
            const tokenHash = createHash("sha256")
                .update(customerToken)
                .digest("hex");
            await prisma.session.deleteMany({ where: { tokenHash } });
        }

        res.clearCookie("gg_admin_session", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        res.clearCookie("gg_session", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        return res.status(200).json({
            success: true,
            message: "You have logged out successfully."
        });
    } catch (error) {
        console.error("Logout failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to log out right now."
        });
    }
});


// ============================================
// USER PROFILE ENDPOINTS
// ============================================

// GET /api/user/profile - Get current user's full profile
app.get("/api/user/profile", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session || req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to access your profile."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        const user = session.user;
        return res.status(200).json({
            success: true,
            data: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                phone: user.phone,
                address: user.address,
                city: user.city,
                state: user.state,
                postalCode: user.postalCode,
                country: user.country,
                profileImageUrl: user.profileImageUrl,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt
            }
        });
    } catch (error) {
        console.error("Get profile failed:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to fetch profile."
        });
    }
});

// PATCH /api/user/profile - Update current user's profile
app.patch("/api/user/profile", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session || req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to update your profile."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        const { name, phone, address, city, state, postalCode, country } = req.body;
        const userId = session.user.id;

        // Validation
        if (name !== undefined) {
            if (typeof name !== "string" || name.trim().length < 2) {
                return res.status(400).json({
                    success: false,
                    message: "Name must be at least 2 characters."
                });
            }
            if (name.trim().length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Name must not exceed 100 characters."
                });
            }
        }

        if (phone !== undefined && phone !== null && phone !== "") {
            if (typeof phone !== "string" || phone.trim().length < 10) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number must be at least 10 digits."
                });
            }
            if (phone.trim().length > 20) {
                return res.status(400).json({
                    success: false,
                    message: "Phone number must not exceed 20 characters."
                });
            }
        }

        if (address !== undefined && address !== null && address !== "") {
            if (typeof address !== "string" || address.trim().length > 500) {
                return res.status(400).json({
                    success: false,
                    message: "Address must not exceed 500 characters."
                });
            }
        }

        if (city !== undefined && city !== null && city !== "") {
            if (typeof city !== "string" || city.trim().length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "City must not exceed 100 characters."
                });
            }
        }

        if (state !== undefined && state !== null && state !== "") {
            if (typeof state !== "string" || state.trim().length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "State must not exceed 100 characters."
                });
            }
        }

        if (postalCode !== undefined && postalCode !== null && postalCode !== "") {
            if (typeof postalCode !== "string" || postalCode.trim().length > 20) {
                return res.status(400).json({
                    success: false,
                    message: "Postal code must not exceed 20 characters."
                });
            }
        }

        if (country !== undefined && country !== null && country !== "") {
            if (typeof country !== "string" || country.trim().length > 100) {
                return res.status(400).json({
                    success: false,
                    message: "Country must not exceed 100 characters."
                });
            }
        }

        // Build update object with only provided fields
        const updateData = {};
        if (name !== undefined) updateData.name = name.trim();
        if (phone !== undefined) updateData.phone = phone?.trim() || null;
        if (address !== undefined) updateData.address = address?.trim() || null;
        if (city !== undefined) updateData.city = city?.trim() || null;
        if (state !== undefined) updateData.state = state?.trim() || null;
        if (postalCode !== undefined) updateData.postalCode = postalCode?.trim() || null;
        if (country !== undefined) updateData.country = country?.trim() || null;

        const updatedUser = await prisma.user.update({
            where: { id: userId },
            data: updateData,
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                phone: true,
                address: true,
                city: true,
                state: true,
                postalCode: true,
                country: true,
                profileImageUrl: true,
                createdAt: true,
                updatedAt: true
            }
        });

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully.",
            data: updatedUser
        });
    } catch (error) {
        console.error("Update profile failed:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to update profile."
        });
    }
});

// POST /api/user/change-password - Change current user's password
app.post("/api/user/change-password", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session || req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to change your password."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        const { currentPassword, newPassword, confirmPassword } = req.body;
        const userId = session.user.id;

        // Validation
        if (!currentPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "All password fields are required."
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: "New passwords do not match."
            });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "New password must be at least 8 characters."
            });
        }

        // Check password strength
        const hasUpper = /[A-Z]/.test(newPassword);
        const hasLower = /[a-z]/.test(newPassword);
        const hasNumber = /[0-9]/.test(newPassword);
        const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(newPassword);

        if (!(hasUpper && hasLower && hasNumber && hasSpecial)) {
            return res.status(400).json({
                success: false,
                message: "Password must contain uppercase, lowercase, number, and special character."
            });
        }

        // Verify current password
        const passwordMatches = await bcrypt.compare(currentPassword, session.user.passwordHash);
        if (!passwordMatches) {
            return res.status(400).json({
                success: false,
                message: "Current password is incorrect."
            });
        }

        // Hash new password
        const newPasswordHash = await bcrypt.hash(newPassword, 12);

        // Update password
        await prisma.user.update({
            where: { id: userId },
            data: { passwordHash: newPasswordHash }
        });

        // Invalidate all other sessions for this user (force re-login on other devices)
        await prisma.session.deleteMany({
            where: { userId }
        });

        // Clear cookies
        res.clearCookie("gg_admin_session", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });
        res.clearCookie("gg_session", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        return res.status(200).json({
            success: true,
            message: "Password changed successfully. Please log in again.",
            requireRelogin: true
        });
    } catch (error) {
        console.error("Change password failed:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to change password."
        });
    }
});

// POST /api/user/revoke-sessions - Revoke all other sessions (keep current)
app.post("/api/user/revoke-sessions", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session || req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to manage sessions."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        const userId = session.user.id;

        // Delete all sessions except current one
        await prisma.session.deleteMany({
            where: {
                userId,
                tokenHash: { not: tokenHash }
            }
        });

        return res.status(200).json({
            success: true,
            message: "All other sessions have been revoked."
        });
    } catch (error) {
        console.error("Revoke sessions failed:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to revoke sessions."
        });
    }
});

// DELETE /api/user/account - Request account deletion (soft delete by deactivating)
app.delete("/api/user/account", async (req, res) => {
    try {
        const sessionToken = req.cookies?.gg_admin_session || req.cookies?.gg_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to delete your account."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        const { password, confirmation } = req.body;
        const userId = session.user.id;

        // Require confirmation
        if (confirmation !== "DELETE") {
            return res.status(400).json({
                success: false,
                message: "Please type 'DELETE' to confirm account deletion."
            });
        }

        // Verify password
        if (!password) {
            return res.status(400).json({
                success: false,
                message: "Password is required to delete account."
            });
        }

        const passwordMatches = await bcrypt.compare(password, session.user.passwordHash);
        if (!passwordMatches) {
            return res.status(400).json({
                success: false,
                message: "Password is incorrect."
            });
        }

        // Soft delete - deactivate user and revoke all sessions
        await prisma.$transaction([
            prisma.user.update({
                where: { id: userId },
                data: { isActive: false }
            }),
            prisma.session.deleteMany({ where: { userId } })
        ]);

        // Clear cookies
        res.clearCookie("gg_admin_session", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });
        res.clearCookie("gg_session", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        return res.status(200).json({
            success: true,
            message: "Your account has been deactivated. You can contact support to restore it within 30 days."
        });
    } catch (error) {
        console.error("Delete account failed:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to delete account."
        });
    }
});


// ============================================
// ADMIN - UPDATE ORDER STATUS
// ============================================

app.patch("/api/admin/orders/:orderNumber/status", async (req, res) => {
    try {
        // 1. Authenticate administrator.
        const sessionToken = req.cookies?.gg_admin_session;

        if (!sessionToken) {
            return res.status(401).json({
                success: false,
                message: "Please log in to access this feature."
            });
        }

        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired."
            });
        }

        if (session.user.role !== "ADMIN") {
            return res.status(403).json({
                success: false,
                message: "Administrator access required."
            });
        }

        // 2. Validate order number and requested status.
        const orderNumber = req.params.orderNumber?.trim();
        const newStatus = req.body?.status;

        if (
            !orderNumber ||
            orderNumber.length > 40
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order number."
            });
        }

        const allowedStatuses = [
            "PENDING",
            "PROCESSING",
            "SHIPPED",
            "DELIVERED",
            "CANCELLED"
        ];

        if (
            typeof newStatus !== "string" ||
            !allowedStatuses.includes(newStatus)
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid order status."
            });
        }

        // 3. Define permitted status transitions.
        const allowedTransitions = {
            PENDING: ["PROCESSING", "CANCELLED"],
            PROCESSING: ["SHIPPED", "CANCELLED"],
            SHIPPED: ["DELIVERED"],
            DELIVERED: [],
            CANCELLED: []
        };

        // 4. Update status inside a database transaction.
        const updatedOrder = await prisma.$transaction(async (tx) => {

            const order = await tx.order.findUnique({
                where: { orderNumber },
                include: {
                    orderitem: {
                        select: {
                            productId: true,
                            productName: true,
                            quantity: true
                        }
                    }
                }
            });

            if (!order) {
                const error = new Error("Order not found.");
                error.statusCode = 404;
                throw error;
            }

            if (!allowedTransitions[order.status]?.includes(newStatus)) {
                const error = new Error(
                    `Cannot change order status from ${order.status} to ${newStatus}.`
                );
                error.statusCode = 409;
                throw error;
            }

            // Conditional update protects against concurrent changes.
            const statusUpdate = await tx.order.updateMany({
                where: {
                    id: order.id,
                    status: order.status
                },
                data: {
                    status: newStatus
                }
            });

            if (statusUpdate.count !== 1) {
                const error = new Error(
                    "The order status changed during this request. Refresh and try again."
                );
                error.statusCode = 409;
                throw error;
            }

            // Restore product stock only when cancelling.
            if (newStatus === "CANCELLED") {
                for (const item of order.items) {
                    await tx.product.update({
                        where: {
                            id: item.productId
                        },
                        data: {
                            stock: {
                                increment: item.quantity
                            }
                        }
                    });
                }
            }

            return {
                orderNumber: order.orderNumber,
                previousStatus: order.status,
                status: newStatus
            };
        });

        return res.status(200).json({
            success: true,
            message: newStatus === "CANCELLED"
                ? "Order cancelled successfully. Product stock has been restored."
                : "Order status updated successfully.",
            data: updatedOrder
        });

    } catch (error) {

        if (error.statusCode) {
            return res.status(error.statusCode).json({
                success: false,
                message: error.message
            });
        }

        console.error("Admin order status update failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update order status."
        });
    }
});


// ============================================
// CUSTOMER REGISTRATION
// ============================================

app.post("/api/auth/register", async (req, res) => {
    try {
        const { name, email, password } = req.body || {};

        // Validate required fields.
        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                success: false,
                message: "Name, email, and password are required."
            });
        }

        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();

        if (cleanName.length < 2 || cleanName.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Name must contain between 2 and 100 characters."
            });
        }

        if (
            cleanEmail.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
        ) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address."
            });
        }

        // bcrypt uses only the first 72 bytes of a password.
        // Reject longer UTF-8 passwords rather than silently
        // accepting passwords that hash identically after truncation.
        const passwordBytes = Buffer.byteLength(password, "utf8");

        if (passwordBytes < 8 || passwordBytes > 72) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 8 characters and no more than 72 UTF-8 bytes."
            });
        }

        // Check whether the email is already registered.
        const existingUser = await prisma.user.findUnique({
            where: {
                email: cleanEmail
            },
            select: {
                id: true
            }
        });

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        // Hash the password before saving it.
        const passwordHash = await bcrypt.hash(password, 12);

        const user = await prisma.user.create({
            data: {
                name: cleanName,
                email: cleanEmail,
                passwordHash,
                role: "CUSTOMER",
                updatedAt: new Date()
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true
            }
        });

        return res.status(201).json({
            success: true,
            message: "Your account was created successfully. Please log in.",
            data: user
        });

    } catch (error) {
        // A concurrent registration may win the unique-email race.
        if (error.code === "P2002") {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists."
            });
        }

        console.error("Registration failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to create your account right now."
        });
    }
});

// POST /api/auth/login
app.post("/api/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body || {};

        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        const cleanEmail = email.trim().toLowerCase();

        const user = await prisma.user.findUnique({
            where: { email: cleanEmail }
        });

        // Use the same response for an unknown email and an incorrect password.
        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            user.passwordHash
        );

        if (!passwordMatches || !user.isActive) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        // Use role-specific cookie name to allow simultaneous admin + customer sessions
        const cookieName = user.role === "ADMIN" ? "gg_admin_session" : "gg_session";
        
        // Clear only the cookie for this role (not the other)
        res.clearCookie(cookieName, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        // Delete only sessions for THIS user with THIS role (preserves other role's sessions)
        await prisma.session.deleteMany({
            where: { userId: user.id }
        });

        // Generate a random session token.
        const sessionToken = randomBytes(32).toString("hex");

        // Store only its SHA-256 hash in the database.
        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        // Session expires in 7 days.
        const expiresAt = new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000
        );

        await prisma.session.create({
            data: {
                userId: user.id,
                tokenHash,
                expiresAt
            }
        });

        const isProduction = process.env.NODE_ENV === "production";

            res.cookie(cookieName, sessionToken, {
            httpOnly: true,
            secure: isProduction,
            sameSite: "lax",
            path: "/",
            expires: expiresAt
        });

        return res.status(200).json({
            success: true,
            message: "Login successful.",
            data: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        console.error("Login failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to log in right now."
        });
    }
});

// ============================================
// CREATE ORDER - CASH ON DELIVERY
// ============================================

app.post("/api/orders", async (req, res) => {

    // ----------------------------------------
    // 0. Require an authenticated customer
    // ----------------------------------------

    const sessionToken = req.cookies?.gg_session;

    if (!sessionToken) {
        return res.status(401).json({
            success: false,
            message: "Please log in before placing an order."
        });
    }

    let authenticatedUser;

    try {
        const tokenHash = createHash("sha256")
            .update(sessionToken)
            .digest("hex");

        const session = await prisma.session.findUnique({
            where: { tokenHash },
            include: { user: true }
        });

        if (
            !session ||
            session.expiresAt <= new Date() ||
            !session.user.isActive
        ) {
            return res.status(401).json({
                success: false,
                message: "Your session is invalid or expired. Please log in again."
            });
        }

        if (session.user.role !== "CUSTOMER") {
            return res.status(403).json({
                success: false,
                message: "A customer account is required to place an order."
            });
        }

        authenticatedUser = session.user;

    } catch (error) {
        console.error("Order authentication failed:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to verify your account. Please try again."
        });
    }

    // ----------------------------------------
    // Read checkout details
    // ----------------------------------------

    const {
        phone,
        address,
        city,
        postalCode,
        paymentMethod,
        items
    } = req.body || {};

    // ----------------------------------------
    // 1. Validate customer information
    // ----------------------------------------

    const requiredFields = [
    ["phone", phone],
    ["address", address],
    ["city", city]
    ];

    for (const [field, value] of requiredFields) {
        if (typeof value !== "string" || !value.trim()) {
            return res.status(400).json({
                success: false,
                message: `${field} is required.`
            });
        }
    }

    // Identity comes from the verified account, not the browser.
    const cleanName = authenticatedUser.name;
    const cleanEmail = authenticatedUser.email;

    const cleanPhone = phone.trim();
    const cleanAddress = address.trim();
    const cleanCity = city.trim();

    if (cleanName.length > 100) {
        return res.status(400).json({
            success: false,
            message: "Name must not exceed 100 characters."
        });
    }

    if (
        cleanEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid email address."
        });
    }

    if (
        cleanPhone.length > 20 ||
        !/^[+0-9()\-\s]{7,20}$/.test(cleanPhone)
    ) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid phone number."
        });
    }

    if (cleanAddress.length > 500) {
        return res.status(400).json({
            success: false,
            message: "Address must not exceed 500 characters."
        });
    }

    if (cleanCity.length > 100) {
        return res.status(400).json({
            success: false,
            message: "City must not exceed 100 characters."
        });
    }

    let cleanPostalCode = null;

    if (postalCode !== undefined && postalCode !== null) {
        if (typeof postalCode !== "string") {
            return res.status(400).json({
                success: false,
                message: "Postal code must be text."
            });
        }

        cleanPostalCode = postalCode.trim() || null;

        if (cleanPostalCode && cleanPostalCode.length > 20) {
            return res.status(400).json({
                success: false,
                message: "Postal code must not exceed 20 characters."
            });
        }
    }

    // COD is the only payment method supported currently.
    if (paymentMethod !== "COD") {
        return res.status(400).json({
            success: false,
            message: "Only Cash on Delivery is currently supported."
        });
    }

    // ----------------------------------------
    // 2. Validate cart items
    // ----------------------------------------

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
            success: false,
            message: "Your cart is empty."
        });
    }

    if (items.length > 50) {
        return res.status(400).json({
            success: false,
            message: "An order cannot contain more than 50 different products."
        });
    }

    const requestedItems = new Map();

    for (const item of items) {
        if (!item || typeof item !== "object") {
            return res.status(400).json({
                success: false,
                message: "Invalid cart item."
            });
        }

        const { productId, quantity } = item;

        if (
            !Number.isSafeInteger(productId) ||
            productId < 1 ||
            !Number.isSafeInteger(quantity) ||
            quantity < 1 ||
            quantity > 99
        ) {
            return res.status(400).json({
                success: false,
                message: "Each item must have a valid product ID and quantity between 1 and 99."
            });
        }

        if (requestedItems.has(productId)) {
            return res.status(400).json({
                success: false,
                message: "Duplicate product IDs are not allowed."
            });
        }

        requestedItems.set(productId, quantity);
    }

    // Convert database prices to integer cents to avoid
    // floating-point arithmetic when calculating totals.
    function priceToCents(price) {
        const value = String(price);
        const [whole, fraction = ""] = value.split(".");

        return (
            Number(whole) * 100 +
            Number((fraction + "00").slice(0, 2))
        );
    }

    function centsToDecimal(cents) {
        return (cents / 100).toFixed(2);
    }
    // ----------------------------------------
// 3. Validate idempotency key
// ----------------------------------------

const idempotencyKey = req.get("Idempotency-Key");

if (
    typeof idempotencyKey !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)
) {
    return res.status(400).json({
        success: false,
        message: "A valid idempotency key is required."
    });
}

// ----------------------------------------
// 4. Calculate request fingerprint
// ----------------------------------------

const normalizedItems = Array.from(requestedItems.entries())
    .sort(([idA], [idB]) => idA - idB)
    .map(([productId, quantity]) => ({
        productId,
        quantity
    }));

const requestFingerprint = createHash("sha256")
    .update(JSON.stringify({
        userId: authenticatedUser.id,
        phone: cleanPhone,
        address: cleanAddress,
        city: cleanCity,
        postalCode: cleanPostalCode,
        paymentMethod: "COD",
        items: normalizedItems
    }))
    .digest("hex");

    // ----------------------------------------
    // 3. Create order and reserve stock
    //    inside one database transaction
    // ----------------------------------------

    try {
    const existingOrder = await prisma.order.findUnique({
        where: {
            idempotencyKey
        },
        select: {
            userId: true,
            idempotencyRequestHash: true,
            id: true,
            orderNumber: true,
            subtotal: true,
            deliveryCharge: true,
            total: true,
            paymentMethod: true,
            paymentStatus: true,
            status: true,
            createdAt: true,
            orderitem: {
                select: {
                    productName: true,
                    unitPrice: true,
                    quantity: true,
                    lineTotal: true
                }
            }
        }
    });

    if (existingOrder) {
        if (existingOrder.userId !== authenticatedUser.id) {
            return res.status(409).json({
                success: false,
                message: "This checkout key has already been used."
            });
        }

        if (existingOrder.idempotencyRequestHash !== requestFingerprint) {
            return res.status(409).json({
                success: false,
                message: "This checkout key belongs to a different order request."
            });
        }

        const {
            userId,
            idempotencyRequestHash,
            ...orderData
        } = existingOrder;

        return res.status(200).json({
            success: true,
            message: "This order was already placed successfully.",
            data: orderData
        });
    }

    const result = await prisma.$transaction(async (tx) => {
            const productIds = Array.from(requestedItems.keys());

            const products = await tx.product.findMany({
                where: {
                    id: {
                        in: productIds
                    },
                    isActive: true
                }
            });

            if (products.length !== productIds.length) {
                const error = new Error(
                    "One or more products no longer exist or are unavailable."
                );
                error.statusCode = 409;
                throw error;
            }

            let subtotalCents = 0;

            const orderItems = products.map((product) => {
                const quantity = requestedItems.get(product.id);

                if (product.stock < quantity) {
                    const error = new Error(
                        `${product.name} does not have enough stock. Available: ${product.stock}.`
                    );
                    error.statusCode = 409;
                    throw error;
                }

                const unitPriceCents = priceToCents(product.price);
                const lineTotalCents = unitPriceCents * quantity;

                subtotalCents += lineTotalCents;

                return {
                    productId: product.id,
                    productName: product.name,
                    unitPrice: centsToDecimal(unitPriceCents),
                    quantity,
                    lineTotal: centsToDecimal(lineTotalCents)
                };
            });

            // Avoid creating an order with an invalid total.
            if (
                !Number.isSafeInteger(subtotalCents) ||
                subtotalCents <= 0
            ) {
                const error = new Error(
                    "Unable to calculate the order total."
                );
                error.statusCode = 400;
                throw error;
            }

            // ----------------------------------------
            // Create the order and claim its unique
            // idempotency key before deducting stock.
            // ----------------------------------------

            const orderNumber =
                `GG-${Date.now()}-${randomBytes(4)
                    .toString("hex")
                    .toUpperCase()}`;

            const deliveryChargeCents = 0;
            const totalCents = subtotalCents + deliveryChargeCents;

            const order = await tx.order.create({
                data: {
                    orderNumber,
                    userId: authenticatedUser.id,
                    idempotencyKey,
                    idempotencyRequestHash: requestFingerprint,

                    customerName: cleanName,
                    email: cleanEmail,
                    phone: cleanPhone,
                    address: cleanAddress,
                    city: cleanCity,
                    postalCode: cleanPostalCode,

                    subtotal: centsToDecimal(subtotalCents),
                    deliveryCharge: centsToDecimal(deliveryChargeCents),
                    total: centsToDecimal(totalCents),

                    paymentMethod: "COD",
                    paymentStatus: "PENDING",
                    status: "PENDING",

                    orderitem: {
                        create: orderItems
                    }
                },
                select: {
                    id: true,
                    orderNumber: true,
                    subtotal: true,
                    deliveryCharge: true,
                    total: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    status: true,
                    createdAt: true,
                    orderitem: {
                        select: {
                            productName: true,
                            unitPrice: true,
                            quantity: true,
                            lineTotal: true
                        }
                    }
                }
            });

        // ----------------------------------------
        // Atomically deduct stock.
        // If any update fails, the entire
        // transaction (including order creation)
        // will roll back.
        // ----------------------------------------

        for (const item of orderItems) {
            const stockUpdate = await tx.product.updateMany({
                where: {
                    id: item.productId,
                    isActive: true,
                    stock: {
                        gte: item.quantity
                    }
                },
                data: {
                    stock: {
                        decrement: item.quantity
                    }
                }
            });

            if (stockUpdate.count !== 1) {
                const error = new Error(
                    `Stock for ${item.productName} changed. Please refresh your cart and try again.`
                );

                error.statusCode = 409;
                throw error;
            }
        }

        return order;
        });

        // Return confirmation only after the transaction succeeds.
        return res.status(201).json({
            success: true,
            message: "Your order has been placed successfully.",
            data: result
        });

    } catch (error) {

    // Handle business validation errors.
    if (error.statusCode) {
        return res.status(error.statusCode).json({
            success: false,
            message: error.message
        });
    }

    // Handle simultaneous requests using the same idempotency key.
    const isIdempotencyConflict =
    error.code === "P2002" &&
    (
        Array.isArray(error.meta?.target)
            ? error.meta.target.includes("idempotencyKey")
            : String(error.meta?.target || "").includes("idempotencyKey")
    );

    if (isIdempotencyConflict) {
        try {
            const existingOrder = await prisma.order.findUnique({
                where: {
                    idempotencyKey
                },
                select: {
                    userId: true,
                    idempotencyRequestHash: true,
                    id: true,
                    orderNumber: true,
                    subtotal: true,
                    deliveryCharge: true,
                    total: true,
                    paymentMethod: true,
                    paymentStatus: true,
                    status: true,
                    createdAt: true,
                    orderitem: {
                        select: {
                            productName: true,
                            unitPrice: true,
                            quantity: true,
                            lineTotal: true
                        }
                    }
                }
            });

            if (existingOrder) {

                if (existingOrder.userId !== authenticatedUser.id) {
                    return res.status(409).json({
                        success: false,
                        message: "This checkout key has already been used."
                    });
                }

                if (
                    existingOrder.idempotencyRequestHash !== requestFingerprint
                ) {
                    return res.status(409).json({
                        success: false,
                        message: "This checkout key belongs to a different order request."
                    });
                }

                const {
                    userId,
                    idempotencyRequestHash,
                    ...orderData
                } = existingOrder;

                return res.status(200).json({
                    success: true,
                    message: "This order was already placed successfully.",
                    data: orderData
                });
            }

        } catch (lookupError) {
            console.error(
                "Duplicate order lookup failed:",
                lookupError
            );
        }
    }

    console.error("Order creation failed:", error);

    return res.status(500).json({
        success: false,
        message: "Unable to place your order. Please try again."
    });
}
});

// ============================================
// 
// ============================================
// START SERVER
// ============================================

const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ganesh Grace API running at http://localhost:${PORT}`);
});

// ============================================
// GRACEFUL SHUTDOWN
// ============================================

async function shutdown() {
    console.log("Shutting down Ganesh Grace API...");

    server.close(async () => {
        await prisma.$disconnect();
        process.exit(0);
    });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);