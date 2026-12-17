"use strict";

// ============================================
// GANESH GRACE - FRONTEND APPLICATION
// ============================================

// Use centralized config (loaded via config.js script)
const API_BASE_URL = window.APP_CONFIG?.API_BASE_URL || "http://127.0.0.1:3002/api";

const currentYear = document.getElementById("current-year");
const productGrid = document.getElementById("product-grid");
const cartCount = document.getElementById("cart-count");

// ============================================
// INITIALIZE PAGE
// ============================================

if (currentYear) {
    currentYear.textContent = new Date().getFullYear();
}

// ============================================
// Category Box
// ============================================
let currentFilter = {
    category: null,
    priceMin: null,
    priceMax: null,
    rating: null,
    inStockOnly: true
};
let allProducts = [];

const priceMinInput = document.getElementById("price-min");
const priceMaxInput = document.getElementById("price-max");
const applyPriceBtn = document.getElementById("apply-price");
const ratingFilter = document.getElementById("rating-filter");
const inStockOnlyCheckbox = document.getElementById("in-stock-only");
const clearAllFiltersBtn = document.getElementById("clear-all-filters");

// Price filter
applyPriceBtn?.addEventListener("click", () => {
    currentFilter.priceMin = priceMinInput.value ? parseInt(priceMinInput.value) : null;
    currentFilter.priceMax = priceMaxInput.value ? parseInt(priceMaxInput.value) : null;
    applyFiltersAndRender();
});

// Rating filter
ratingFilter?.addEventListener("change", (e) => {
    if (e.target.type === "checkbox") {
        const value = parseInt(e.target.value);
        currentFilter.rating = e.target.checked ? value : null;
        // Uncheck other rating checkboxes (single selection)
        ratingFilter.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            if (cb !== e.target) cb.checked = false;
        });
        applyFiltersAndRender();
    }
});

// Stock filter
inStockOnlyCheckbox?.addEventListener("change", (e) => {
    currentFilter.inStockOnly = e.target.checked;
    applyFiltersAndRender();
});

// Clear all
clearAllFiltersBtn?.addEventListener("click", () => {
    currentFilter = { category: null, priceMin: null, priceMax: null, rating: null, inStockOnly: true };
    priceMinInput.value = "";
    priceMaxInput.value = "";
    ratingFilter.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
    inStockOnlyCheckbox.checked = true;
    // Also clear category selection in tree
    document.querySelectorAll(".category-tree-link.active").forEach(el => el.classList.remove("active"));
    document.getElementById("clear-category-filter").hidden = true;
    applyFiltersAndRender();
});

// ============================================
// SHOPPING CART - PERSISTED IN LOCAL STORAGE
// ============================================

// CART_STORAGE_KEY declared in auth-status.js (loads first)

function loadCart() {
    try {
        const savedCart = JSON.parse(
            localStorage.getItem(CART_STORAGE_KEY) || "[]"
        );

        if (!Array.isArray(savedCart)) {
            return new Map();
        }

        return new Map(
            savedCart
                .filter(
                    ([id, quantity]) =>
                        Number.isInteger(Number(id)) &&
                        Number.isInteger(quantity) &&
                        Number(id) > 0 &&
                        quantity > 0
                )
                .map(([id, quantity]) => [Number(id), quantity])
        );
    } catch (error) {
        console.error("Unable to load saved cart:", error);
        return new Map();
    }
}

const cart = loadCart();

function saveCart() {
    try {
        localStorage.setItem(
            CART_STORAGE_KEY,
            JSON.stringify(Array.from(cart.entries()))
        );
    } catch (error) {
        console.error("Unable to save cart:", error);
    }
}

// ============================================
// FORMAT PRICE
// ============================================

function formatPrice(price) {
    return `NPR ${Number(price).toLocaleString("en-NP")}`;
}

// ============================================
// FETCH PRODUCTS FROM BACKEND
// ============================================

async function fetchProducts() {
    if (!productGrid) {
        console.error("Product grid element not found.");
        return;
    }

    productGrid.textContent = "Loading products...";

    try {
        const response = await fetch(`${API_BASE_URL}/products`);

        if (!response.ok) {
            throw new Error(`API request failed: ${response.status}`);
        }

        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid product response from API.");
        }

        allProducts = result.data;  // Store for filtering
        renderProducts(result.data);

    } catch (error) {
        console.error("Unable to load products:", error);

        productGrid.replaceChildren();

        const message = document.createElement("p");
        message.textContent =
            "We couldn't load our products. Please try again.";

        const retryButton = document.createElement("button");
        retryButton.type = "button";
        retryButton.textContent = "Retry";
        retryButton.addEventListener("click", fetchProducts);

        productGrid.append(message, retryButton);
    }
}

// ============================================
// APPLY FILTERS AND RE-RENDER
// ============================================

function applyFiltersAndRender() {
    // Filter products based on currentFilter
    const filtered = allProducts.filter(product => {
        // Category filter (if implemented)
        if (currentFilter.category && product.categoryId !== currentFilter.category) {
            return false;
        }
        // Price range
        if (currentFilter.priceMin !== null && Number(product.price) < currentFilter.priceMin) {
            return false;
        }
        if (currentFilter.priceMax !== null && Number(product.price) > currentFilter.priceMax) {
            return false;
        }
        // Rating
        if (currentFilter.rating !== null && Number(product.rating) < currentFilter.rating) {
            return false;
        }
        // Stock
        if (currentFilter.inStockOnly && (!product.isActive || Number(product.stock) <= 0)) {
            return false;
        }
        return true;
    });

    // Re-render all product grids on homepage
    renderProducts(filtered);                    // Main product grid (bestsellers)
    renderSpecialOffers(filtered.filter(p => p.onSale));  // Special offers
    renderRecommendedProducts(filtered);         // Recommended
}

const categoryGrid = document.getElementById("category-grid");
const brandGrid = document.getElementById("brand-grid");
const shopsGrid = document.getElementById("shops-grid");

// ============================================
// FETCH & RENDER CATEGORIES
// ============================================

async function fetchCategories() {
    if (!categoryGrid) return;

    try {
        // Use new hierarchy API for the main shop
        const response = await fetch(`${API_BASE_URL}/shops/ganesh-grace/categories`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid categories response");
        }

        // Flatten hierarchy for display - show all top-level categories
        // The new API returns nested structure, we'll use top-level for main grid
        renderCategories(result.data);
    } catch (error) {
        console.error("Unable to load categories:", error);
        categoryGrid.innerHTML = "<p>Could not load categories.</p>";
    }
}

function renderCategories(categories) {
    categoryGrid.replaceChildren();

    // Helper to count total products in a category tree (uses _count.product from API)
    function countTotalProducts(cat) {
        let total = cat._count?.product || 0;
        if (cat.other_category && cat.other_category.length > 0) {
            total += cat.other_category.reduce((sum, child) => sum + countTotalProducts(child), 0);
        }
        if (cat.miniCategory && cat.miniCategory.length > 0) {
            total += cat.miniCategory.reduce((sum, child) => sum + (child._count?.product || 0), 0);
        }
        return total;
    }

    categories.forEach(category => {
        const card = document.createElement("article");
        card.className = "category-card";
        card.dataset.categorySlug = category.slug;

        const name = document.createElement("h3");
        name.textContent = category.name;

        const totalProducts = countTotalProducts(category);
        const count = document.createElement("p");
        count.textContent = `${totalProducts} product${totalProducts !== 1 ? "s" : ""}`;

        card.append(name, count);
        card.style.cursor = "pointer";
        card.addEventListener("click", () => {
            window.location.href = `./shop.html?category=${category.slug}`;
        });

        categoryGrid.appendChild(card);
    });
}

// ============================================
// FETCH & RENDER BRANDS
// ============================================

async function fetchBrands() {
    if (!brandGrid) return;

    try {
        const response = await fetch(`${API_BASE_URL}/brands`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid brands response");
        }

        renderBrands(result.data);
    } catch (error) {
        console.error("Unable to load brands:", error);
        brandGrid.innerHTML = "<p>Could not load brands.</p>";
    }
}

function renderBrands(brands) {
    brandGrid.replaceChildren();

    brands.forEach(brand => {
        const card = document.createElement("article");
        card.className = "brand-card";

        const name = document.createElement("h3");
        name.textContent = brand.name;

        const count = document.createElement("p");
        count.textContent = `${brand.productCount} product${brand.productCount !== 1 ? "s" : ""}`;

        card.append(name, count);
        card.style.cursor = "pointer";
        card.addEventListener("click", () => {
            window.location.href = `./shop.html?brand=${brand.id}`;
        });

        brandGrid.appendChild(card);
    });
}


// ============================================
// FETCH & RENDER SHOPS
// ============================================

async function fetchShops() {
    if (!shopsGrid) return;

    try {
        const response = await fetch(`${API_BASE_URL}/shops`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid shops response");
        }

        renderShops(result.data);
    } catch (error) {
        console.error("Unable to load shops:", error);
        shopsGrid.innerHTML = "<p>Could not load shops.</p>";
    }
}

function renderShops(shops) {
    shopsGrid.replaceChildren();

    if (shops.length === 0) {
        shopsGrid.innerHTML = "<p>No shops available.</p>";
        return;
    }

    shops.forEach(shop => {
        const card = document.createElement("a");
        card.className = "shop-card";
        card.href = `./shop.html?shop=${shop.slug}`;
        card.setAttribute("aria-label", `Explore ${shop.name} (${shop._count?.category || 0} categories)`);

        const categoryCount = shop._count?.category || 0;
        const imageUrl = shop.imageUrl
            ? `./images/shops/${shop.imageUrl.replace('/images/shops/', '')}`
            : `./images/shop-${shop.slug}.jpg`;

        card.innerHTML = `
            <img
                class="shop-image"
                src="${imageUrl}"
                alt="${shop.name}"
                loading="lazy"
                onerror="this.onerror=null; this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjgwIiBoZWlnaHQ9IjE2MCIgdmlld0JveD0iMCAwIDI4MCAxNjAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIyODAiIGhlaWdodD0iMTYwIiBmaWxsPSIjRjVGMEVCIi8+Cjx0ZXh0IHg9IjE0MCIgeT0iODAiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC1zaXplPSIxNCIgZmlsbD0iI0NDOTk3RiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZG9taW5hbnQtYmFzZWxpbmU9Im1pZGRsZSI+pICYIG5vIGltYWdlPC90ZXh0Pgo8L3N2Zz4='"
            >
            <h3 class="shop-name">${shop.name}</h3>
            ${shop.description ? `<p class="shop-description">${shop.description}</p>` : ''}
            <div class="shop-meta">
                <span class="shop-category-count">${categoryCount} categor${categoryCount !== 1 ? 'ies' : 'y'}</span>
            </div>
        `;

        shopsGrid.appendChild(card);
    });
}


// ============================================
// RENDER PRODUCT CARDS
// ============================================

function renderProducts(products) {
    productGrid.replaceChildren();

    if (products.length === 0) {
        const message = document.createElement("p");
        message.textContent = "No products are available right now.";

        productGrid.appendChild(message);
        return;
    }

    products.forEach((product) => {
        const card = document.createElement("article");
        card.className = "product-card";

        // Product image
        const image = document.createElement("img");

        image.className = "product-image";
        image.src = `./images/${getProductImage(product)}`;
        image.alt = product.name;
        image.loading = "lazy";

        image.addEventListener("error", () => {
            image.removeAttribute("src");
            image.alt = `${product.name} image unavailable`;
        }, { once: true });

        // Product information container
        const info = document.createElement("div");
        info.className = "product-info";

        // Brand
        const brand = document.createElement("p");
        brand.className = "product-brand";
        brand.textContent = product.brand?.name || "Ganesh Grace";

        // Product name
        const name = document.createElement("h3");
        name.className = "product-name";
        name.textContent = product.name;

        // Rating
        const rating = document.createElement("p");
        rating.className = "product-rating";

        if (Number.isFinite(Number(product.rating))) {
            rating.textContent =
                `★ ${Number(product.rating).toFixed(1)} / 5`;
        } else {
            rating.textContent = "New arrival";
        }

        // Price
        const price = document.createElement("p");
        price.className = "product-price";
        price.textContent = formatPrice(product.price);

        // Product action buttons
        const productActions = document.createElement("div");
        productActions.className = "product-actions";

        // Add to Cart button
        const addToCartButton = document.createElement("button");

        addToCartButton.className = "add-to-cart";
        addToCartButton.type = "button";
        addToCartButton.textContent = "Add to Cart";

        addToCartButton.addEventListener("click", (e) => {
            e.stopPropagation();
            addToCart(product.id);
        });

        // Buy Now button
        const buyNowButton = document.createElement("button");

        buyNowButton.className = "buy-now";
        buyNowButton.type = "button";
        buyNowButton.innerHTML = `
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 7H7l-2 8h16l-2-8z"></path>
                <circle cx="11" cy="16" r="1"></circle>
                <circle cx="19" cy="16" r="1"></circle>
            </svg>
            Buy Now
        `;

        buyNowButton.addEventListener("click", (e) => {
            e.stopPropagation();
            buyNow(product.id);
        });

        productActions.append(addToCartButton, buyNowButton);

        info.append(brand, name, rating, price, productActions);
        card.append(image, info);

        // Make card clickable to go to product detail page
        card.style.cursor = "pointer";
        card.addEventListener("click", () => {
            window.location.href = `./product.html?id=${product.id}`;
        });

        productGrid.appendChild(card);
    });
}

// ============================================
// TEMPORARY PRODUCT IMAGE MAPPING
// ============================================

function getProductImage(product) {
    const imageNames = {
        1: "cleanser.jpg",
        2: "moisturizer.jpg",
        3: "serum.jpg",
        4: "sunscreen.jpg",
        5: "pond.png",
        6: "Ponds.png"
    };

    return imageNames[product.id] || "products/placeholder.jpg";
}

// ============================================
// SHOPPING CART FUNCTIONALITY
// ============================================

async function requireAuth() {
    try {
        const response = await fetch(`${API_BASE_URL}/auth/me`, {
            method: "GET",
            credentials: "include"
        });

        if (!response.ok) return false;

        const result = await response.json();
        return result.success && result.data;
    } catch (error) {
        console.error("Auth check failed:", error);
        return false;
    }
}

function addToCart(productId) {
    // Check authentication first
    requireAuth().then(isAuthenticated => {
        if (!isAuthenticated) {
            window.location.href = "./login.html?redirect=" + encodeURIComponent(window.location.pathname + window.location.search);
            return;
        }

        const currentQuantity = cart.get(productId) || 0;
        cart.set(productId, currentQuantity + 1);
        saveCart();
        updateCartCount();
        console.log("Cart updated:", Array.from(cart.entries()));
    });
}

function buyNow(productId) {
    const checkoutSelection = {
        productId: Number(productId),
        quantity: 1
    };

    try {
        sessionStorage.setItem(
            "gg_buy_now",
            JSON.stringify(checkoutSelection)
        );

        window.location.href = "./checkout.html";
    } catch (error) {
        console.error("Unable to prepare Buy Now checkout:", error);
        alert("Unable to start checkout. Please try again.");
    }
}

function updateCartCount() {
    if (!cartCount) return;

    const totalItems = Array.from(cart.values()).reduce(
        (total, quantity) => total + quantity,
        0
    );

    cartCount.textContent = totalItems;
}

function getCartSubtotal(products) {
    return products.reduce((total, product) => {
        const quantity = cart.get(product.id) || 0;

        return total + Number(product.price) * quantity;
    }, 0);
}

// ============================================
// HERO BANNER SLIDER
// ============================================

const heroBannerTrack = document.getElementById("hero-banner-track");
const heroBannerNav = document.getElementById("hero-banner-nav");
const heroBannerPrev = document.getElementById("hero-banner-prev");
const heroBannerNext = document.getElementById("hero-banner-next");

let heroCurrentSlide = 0;
let heroSlideInterval = null;
const HERO_AUTO_SLIDE_DELAY = 5000;

async function fetchHeroBanners() {
    if (!heroBannerTrack) return;

    try {
        const response = await fetch(`${API_BASE_URL}/hero-banners`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid hero banners response");
        }

        renderHeroBanners(result.data);
    } catch (error) {
        console.error("Unable to load hero banners:", error);
        // Fallback to static banners
        renderHeroBanners(getFallbackHeroBanners());
    }
}

function getFallbackHeroBanners() {
    return [
        {
            id: 1,
            title: "New Arrivals",
            subtitle: "Discover the latest in skincare",
            image: "./images/hero-banner-1.jpg",
            link: "./shop.html?new=true"
        },
        {
            id: 2,
            title: "Summer Essentials",
            subtitle: "Protect & glow all season",
            image: "./images/hero-banner-2.jpg",
            link: "./shop.html?category=sun-protection"
        },
        {
            id: 3,
            title: "Best Sellers",
            subtitle: "Customer favorites at great prices",
            image: "./images/hero-banner-3.jpg",
            link: "./shop.html?sort=featured"
        }
    ];
}

function renderHeroBanners(banners) {
    if (!heroBannerTrack || !heroBannerNav) return;

    heroBannerTrack.innerHTML = "";
    heroBannerNav.innerHTML = "";

    banners.forEach((banner, index) => {
        // Create slide
        const slide = document.createElement("div");
        slide.className = "hero-banner-slide";
        slide.innerHTML = `
            <a href="${banner.link}" aria-label="${banner.title}">
                <img
                    class="hero-banner-image"
                    src="${banner.image}"
                    alt="${banner.title}"
                    loading="${index === 0 ? 'eager' : 'lazy'}"
                >
            </a>
        `;
        heroBannerTrack.appendChild(slide);

        // Create dot
        const dot = document.createElement("button");
        dot.className = "hero-banner-dot" + (index === 0 ? " active" : "");
        dot.setAttribute("aria-label", `Go to slide ${index + 1}`);
        dot.addEventListener("click", () => goToSlide(index));
        heroBannerNav.appendChild(dot);
    });

    // Start auto-slide
    startHeroAutoSlide();
}

function goToSlide(index) {
    const slides = heroBannerTrack.querySelectorAll(".hero-banner-slide");
    const dots = heroBannerNav.querySelectorAll(".hero-banner-dot");

    if (slides.length === 0) return;

    heroCurrentSlide = (index + slides.length) % slides.length;

    heroBannerTrack.style.transform = `translateX(-${heroCurrentSlide * 100}%)`;

    dots.forEach((dot, i) => {
        dot.classList.toggle("active", i === heroCurrentSlide);
    });

    resetHeroAutoSlide();
}

function nextSlide() {
    goToSlide(heroCurrentSlide + 1);
}

function prevSlide() {
    goToSlide(heroCurrentSlide - 1);
}

function startHeroAutoSlide() {
    heroSlideInterval = setInterval(nextSlide, HERO_AUTO_SLIDE_DELAY);
}

function resetHeroAutoSlide() {
    clearInterval(heroSlideInterval);
    startHeroAutoSlide();
}

// Hero banner event listeners
if (heroBannerPrev) {
    heroBannerPrev.addEventListener("click", prevSlide);
}
if (heroBannerNext) {
    heroBannerNext.addEventListener("click", nextSlide);
}

// Pause auto-slide on hover
if (heroBannerTrack) {
    heroBannerTrack.addEventListener("mouseenter", () => clearInterval(heroSlideInterval));
    heroBannerTrack.addEventListener("mouseleave", startHeroAutoSlide);
}

// ============================================
// CATEGORY SHORTCUTS (Horizontal Scroll)
// ============================================

const categoryShortcutsTrack = document.getElementById("category-shortcuts-track");

async function fetchCategoryShortcuts() {
    if (!categoryShortcutsTrack) return;

    try {
        // Use new hierarchy API for the main shop
        const response = await fetch(`${API_BASE_URL}/shops/ganesh-grace/categories`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid categories response");
        }

        // The new API returns top-level categories with nested children
        // Use top-level categories for shortcuts
        renderCategoryShortcuts(result.data);
    } catch (error) {
        console.error("Unable to load category shortcuts:", error);
        categoryShortcutsTrack.innerHTML = "<p>Could not load categories.</p>";
    }
}

function renderCategoryShortcuts(categories) {
    categoryShortcutsTrack.replaceChildren();

    categories.forEach(category => {
        const card = document.createElement("a");
        card.className = "category-shortcut-card";
        card.href = `./shop.html?category=${category.slug}`;
        card.setAttribute("aria-label", `Shop ${category.name}`);

        // Use category imageUrl if available, otherwise placeholder
        const imageUrl = category.imageUrl
            ? `.${category.imageUrl}`
            : 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiBmaWxsPSIjRjVGMEVCIi8+Cjx0ZXh0IHg9IjUwIiB5PSI1MCIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjEyIiBmaWxsPSIjQ0M5OTdGIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj7igJkgbm8gaW1hZ2U8L3RleHQ+Cjwvc3ZnPg==';

        card.innerHTML = `
            <img
                class="category-shortcut-image"
                src="${imageUrl}"
                alt="${category.name}"
                loading="lazy"
                onerror="this.onerror=null; this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiBmaWxsPSIjRjVGMEVCIi8+Cjx0ZXh0IHg9IjUwIiB5PSI1MCIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjEyIiBmaWxsPSIjQ0M5OTdGIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj7igJkgbm8gaW1hZ2U8L3RleHQ+Cjwvc3ZnPg=='"
            >
            <span class="category-shortcut-name">${category.name}</span>
        `;

        categoryShortcutsTrack.appendChild(card);
    });
}

// ============================================
// FEATURED CATEGORIES
// ============================================

const featuredCategoriesGrid = document.getElementById("featured-categories-grid");

async function fetchFeaturedCategories() {
    if (!featuredCategoriesGrid) return;

    try {
        // Use new hierarchy API for the main shop
        const response = await fetch(`${API_BASE_URL}/shops/ganesh-grace/categories`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid categories response");
        }

        // Use first 5 top-level categories from hierarchy
        const featured = result.data.slice(0, 5);
        renderFeaturedCategories(featured);
    } catch (error) {
        console.error("Unable to load featured categories:", error);
        featuredCategoriesGrid.innerHTML = "<p>Could not load featured categories.</p>";
    }
}

function renderFeaturedCategories(categories) {
    featuredCategoriesGrid.replaceChildren();

    categories.forEach(category => {
        const card = document.createElement("a");
        card.className = "featured-category-card";
        card.href = `./shop.html?category=${category.slug}`;
        card.setAttribute("aria-label", `Shop ${category.name} (${category.productCount} products)`);

        // Use category imageUrl if available, otherwise placeholder
        const imageUrl = category.imageUrl
            ? `.${category.imageUrl}`
            : 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAiIGhlaWdodD0iODAiIHZpZXdCb3g9IjAgMCA4MCA4MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjgwIiBoZWlnaHQ9IjgwIiBmaWxsPSIjRjVGMEVCIi8+Cjx0ZXh0IHg9IjQwIiB5PSI0MCIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjEwIiBmaWxsPSIjQ0M5OTdGIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj7igJkgbm8gaW1hZ2U8L3RleHQ+Cjwvc3ZnPg==';

        card.innerHTML = `
            <img
                class="featured-category-image"
                src="${imageUrl}"
                alt="${category.name}"
                loading="lazy"
                onerror="this.onerror=null; this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODAiIGhlaWdodD0iODAiIHZpZXdCb3g9IjAgMCA4MCA4MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjgwIiBoZWlnaHQ9IjgwIiBmaWxsPSIjRjVGMEVCIi8+Cjx0ZXh0IHg9IjQwIiB5PSI0MCIgZm9udC1mYW1pbHk9IkFyaWFsIiBmb250LXNpemU9IjEwIiBmaWxsPSIjQ0M5OTdGIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIj7igJkgbm8gaW1hZ2U8L3RleHQ+Cjwvc3ZnPg=='"
            >
            <span class="featured-category-name">${category.name}</span>
        `;

        featuredCategoriesGrid.appendChild(card);
    });
}

// ============================================
// PROMO BANNER
// ============================================

const promoBannerCard = document.getElementById("promo-banner-card");

async function fetchPromoBanner() {
    if (!promoBannerCard) return;

    try {
        const response = await fetch(`${API_BASE_URL}/promo-banner`);
        const result = await response.json();

        if (!result.success || !result.data) {
            throw new Error("Invalid promo banner response");
        }

        renderPromoBanner(result.data);
    } catch (error) {
        console.error("Unable to load promo banner:", error);
        // Fallback
        renderPromoBanner({
            title: "Summer Sale",
            subtitle: "Up to 50% off selected items",
            image: "./images/promo-banner.jpg",
            link: "./shop.html?sale=true"
        });
    }
}

function renderPromoBanner(banner) {
    promoBannerCard.innerHTML = `
        <a class="promo-banner-link" href="${banner.link}" aria-label="${banner.title}">
            <img
                class="promo-banner-image"
                src="${banner.image}"
                alt="${banner.title}"
                loading="eager"
            >
        </a>
    `;
}

// ============================================
// SPECIAL OFFERS
// ============================================

const specialOffersGrid = document.getElementById("special-offers-grid");

function renderSpecialOffers(products) {
    specialOffersGrid.replaceChildren();

    if (products.length === 0) {
        specialOffersGrid.innerHTML = "<p>No special offers available right now.</p>";
        return;
    }

    products.forEach(product => {
        const card = createProductCard(product, true);
        specialOffersGrid.appendChild(card);
    });
}

// ============================================
// RECOMMENDED PRODUCTS
// ============================================

const recommendedGrid = document.getElementById("recommended-grid");

function renderRecommendedProducts(products) {
    recommendedGrid.replaceChildren();

    if (products.length === 0) {
        recommendedGrid.innerHTML = "<p>No recommendations available.</p>";
        return;
    }

    products.forEach(product => {
        const card = createProductCard(product, false);
        recommendedGrid.appendChild(card);
    });
}

// ============================================
// SHARED PRODUCT CARD CREATION
// ============================================

function createProductCard(product, isSpecialOffer = false) {
    const card = document.createElement("article");
    card.className = "product-card" + (isSpecialOffer && product.originalPrice ? " has-discount" : "");

    // Product image
    const image = document.createElement("img");
    image.className = "product-image";
    image.src = `./images/${getProductImage(product)}`;
    image.alt = product.name;
    image.loading = "lazy";

    image.addEventListener("error", () => {
        image.removeAttribute("src");
        image.alt = `${product.name} image unavailable`;
    }, { once: true });

    // Product information container
    const info = document.createElement("div");
    info.className = "product-info";

    // Brand
    const brand = document.createElement("p");
    brand.className = "product-brand";
    brand.textContent = product.brand?.name || "Ganesh Grace";

    // Product name
    const name = document.createElement("h3");
    name.className = "product-name";
    name.textContent = product.name;

    // Rating
    const rating = document.createElement("p");
    rating.className = "product-rating";

    if (Number.isFinite(Number(product.rating))) {
        rating.textContent = `★ ${Number(product.rating).toFixed(1)} / 5`;
    } else {
        rating.textContent = "New arrival";
    }

    // Price row
    const priceRow = document.createElement("div");
    priceRow.className = "product-price-row";

    const price = document.createElement("p");
    price.className = "product-price";
    price.textContent = formatPrice(product.price);

    priceRow.appendChild(price);

    // Original price and discount if on sale
    if (isSpecialOffer && product.originalPrice && product.originalPrice > product.price) {
        const originalPrice = document.createElement("p");
        originalPrice.className = "product-original-price";
        originalPrice.textContent = formatPrice(product.originalPrice);

        const discountPercent = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
        const discount = document.createElement("p");
        discount.className = "product-discount";
        discount.textContent = `-${discountPercent}%`;

        priceRow.append(originalPrice, discount);
    }

    // Add to cart button
    const addToCartButton = document.createElement("button");
    addToCartButton.className = "add-to-cart";
    addToCartButton.type = "button";
    addToCartButton.textContent = "Add to Cart";

    addToCartButton.addEventListener("click", (e) => {
        e.stopPropagation();
        addToCart(product.id);
    });

    info.append(brand, name, rating, priceRow, addToCartButton);
    card.append(image, info);

    // Make card clickable to go to product detail
    card.style.cursor = "pointer";
    card.addEventListener("click", (e) => {
        if (e.target.tagName !== "BUTTON") {
            window.location.href = `./product.html?id=${product.id}`;
        }
    });

    return card;
}

// ============================================
// SEARCH FUNCTIONALITY (Header Search Form)
// ============================================

const headerSearchForm = document.getElementById("header-search-form");
const headerSearchInput = document.getElementById("header-search-input");

if (headerSearchForm) {
    headerSearchForm.addEventListener("submit", (e) => {
        const query = headerSearchInput?.value?.trim();
        if (!query) {
            e.preventDefault();
            headerSearchInput?.focus();
        }
        // Form naturally submits to shop.html with ?search= query param
    });
}

// ============================================
// CATEGORY TREE (Homepage Sidebar)
// ============================================

const categoryTree = document.getElementById("category-tree");
const sidebarToggle = document.getElementById("sidebar-toggle");
const sidebarOverlay = document.getElementById("sidebar-overlay");
const homeSidebar = document.getElementById("home-sidebar");

async function fetchCategoryTree() {
    if (!categoryTree) return;

    try {
        const response = await fetch(`${API_BASE_URL}/shops/ganesh-grace/categories`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid categories response");
        }

        // The API now returns pre-built hierarchy with nested other_category and miniCategory
        renderCategoryTree(result.data);
    } catch (error) {
        console.error("Unable to load category tree:", error);
        categoryTree.innerHTML = "<p>Could not load categories.</p>";
    }
}

function renderCategoryTree(categories) {
    categoryTree.replaceChildren();

    categories.forEach(category => {
        renderCategoryNode(category, categoryTree, 0);
    });
}

function renderCategoryNode(category, parentElement, level = 0) {
    const li = document.createElement("li");
    li.className = "category-tree-item";
    if (level > 0) {
        li.classList.add("category-tree-item--nested");
    }

    // Check if this category has any children (other_category or miniCategory)
    const hasSubcategories = category.other_category && category.other_category.length > 0;
    const hasMiniCategories = category.miniCategory && category.miniCategory.length > 0;
    const hasChildren = hasSubcategories || hasMiniCategories;

    const link = document.createElement("a");
    link.className = "category-tree-link";
    link.href = `./shop.html?category=${category.slug}`;
    const productCount = category._count?.product || 0;
    link.setAttribute("aria-label", `Shop ${category.name} (${productCount} products)`);

    const nameSpan = document.createElement("span");
    nameSpan.textContent = category.name;

    const countSpan = document.createElement("span");
    countSpan.className = "category-product-count";
    countSpan.textContent = `(${productCount})`;

    link.append(nameSpan, countSpan);

    if (hasChildren) {
        const toggleBtn = document.createElement("button");
        toggleBtn.className = "category-tree-toggle";
        toggleBtn.setAttribute("aria-expanded", "false");
        toggleBtn.setAttribute("aria-label", `Toggle ${category.name} subcategories`);
        toggleBtn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
        `;

        toggleBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const childrenUl = li.querySelector(".category-tree-children");
            const isExpanded = toggleBtn.getAttribute("aria-expanded") === "true";

            toggleBtn.setAttribute("aria-expanded", !isExpanded);
            childrenUl.classList.toggle("expanded", !isExpanded);
        });

        link.appendChild(toggleBtn);
    }

    li.appendChild(link);

    if (hasChildren) {
        const childrenUl = document.createElement("ul");
        childrenUl.className = "category-tree-children";

        // Render subcategories (other_category)
        if (hasSubcategories) {
            category.other_category.forEach(subCategory => {
                renderCategoryNode(subCategory, childrenUl, level + 1);
            });
        }

        // Render mini-categories
        if (hasMiniCategories) {
            category.miniCategory.forEach(miniCat => {
                renderMiniCategoryNode(miniCat, childrenUl);
            });
        }

        li.appendChild(childrenUl);
    }

    parentElement.appendChild(li);
}

function renderMiniCategoryNode(miniCategory, parentElement) {
    const li = document.createElement("li");
    li.className = "category-tree-item category-tree-item--mini";

    const link = document.createElement("a");
    link.className = "category-tree-link";
    link.href = `./shop.html?miniCategory=${miniCategory.slug}`;
    const productCount = miniCategory._count?.product || 0;
    link.setAttribute("aria-label", `Shop ${miniCategory.name} (${productCount} products)`);

    const nameSpan = document.createElement("span");
    nameSpan.textContent = miniCategory.name;

    const countSpan = document.createElement("span");
    countSpan.className = "category-product-count";
    countSpan.textContent = `(${productCount})`;

    link.append(nameSpan, countSpan);
    li.appendChild(link);
    parentElement.appendChild(li);
}

// Sidebar toggle functionality
function initSidebarToggle() {
    if (!sidebarToggle || !homeSidebar || !sidebarOverlay) return;

    sidebarToggle.addEventListener("click", () => {
        const isOpen = homeSidebar.classList.toggle("open");
        sidebarOverlay.classList.toggle("visible", isOpen);
        sidebarToggle.setAttribute("aria-expanded", isOpen);
        sidebarOverlay.setAttribute("aria-hidden", !isOpen);
        document.body.style.overflow = isOpen ? "hidden" : "";
    });

    sidebarOverlay.addEventListener("click", () => {
        homeSidebar.classList.remove("open");
        sidebarOverlay.classList.remove("visible");
        sidebarToggle.setAttribute("aria-expanded", "false");
        sidebarOverlay.setAttribute("aria-hidden", "true");
        document.body.style.overflow = "";
    });

    // Close sidebar when clicking a category link on mobile
    categoryTree?.addEventListener("click", (e) => {
        if (e.target.closest(".category-tree-link") && window.innerWidth <= 768) {
            homeSidebar.classList.remove("open");
            sidebarOverlay.classList.remove("visible");
            sidebarToggle.setAttribute("aria-expanded", "false");
            sidebarOverlay.setAttribute("aria-hidden", "true");
            document.body.style.overflow = "";
        }
    });

    // Handle resize
    window.addEventListener("resize", () => {
        if (window.innerWidth > 768) {
            homeSidebar.classList.remove("open");
            sidebarOverlay.classList.remove("visible");
            sidebarToggle.setAttribute("aria-expanded", "false");
            sidebarOverlay.setAttribute("aria-hidden", "true");
            document.body.style.overflow = "";
        }
    });
}

// ============================================
// START APPLICATION
// ============================================

// Homepage-specific initializations
if (document.getElementById("hero-banner-track")) {
    fetchHeroBanners();
    fetchCategoryShortcuts();
    fetchFeaturedCategories();
    fetchPromoBanner();
    fetchCategoryTree();
    initSidebarToggle();
}

// Load all products (this will also render all grids)
fetchProducts();
fetchCategories();
fetchBrands();
fetchShops();
updateCartCount();
