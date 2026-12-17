"use strict";

// ============================================
// GANESHA GRACE - SHOP PAGE
// ============================================

// Use centralized config (loaded via config.js script)
const API_BASE_URL = window.APP_CONFIG?.API_BASE_URL || "http://127.0.0.1:3002/api";

const currentYear = document.getElementById("current-year");
const cartCount = document.getElementById("cart-count");

const categoryGrid = document.getElementById("category-grid");
const brandGrid = document.getElementById("brand-grid");
const productGrid = document.getElementById("product-grid");
const productsSection = document.getElementById("products");
const productsSectionTitle = document.getElementById("products-section-title");
const productsSectionSubtitle = document.getElementById("products-section-subtitle");
const sortSelect = document.getElementById("sort-select");
const pagination = document.getElementById("pagination");
const prevPageBtn = document.getElementById("prev-page");
const nextPageBtn = document.getElementById("next-page");
const pageInfo = document.getElementById("page-info");
const backToCategoriesBtn = document.getElementById("back-to-categories");
const categoriesSection = document.getElementById("categories");
const brandsSection = document.getElementById("brands");

// Sidebar elements
const categoryTree = document.getElementById("category-tree");
const clearCategoryFilterBtn = document.getElementById("clear-category-filter");
const priceMin = document.getElementById("price-min");
const priceMax = document.getElementById("price-max");
const applyPriceBtn = document.getElementById("apply-price");
const ratingFilter = document.getElementById("rating-filter");
const inStockOnly = document.getElementById("in-stock-only");
const clearAllFiltersBtn = document.getElementById("clear-all-filters");
const sidebarToggle = document.getElementById("sidebar-toggle");
const shopSidebar = document.getElementById("shop-sidebar");

const PRODUCTS_PER_PAGE = 12;
// const CART_STORAGE_KEY = window.APP_CONFIG?.CART_STORAGE_KEY || "ganesh-grace-cart";

let cart = new Map();
let allCategories = [];
let allBrands = [];
let filteredProducts = [];
let currentPage = 1;
let totalPages = 1;

let currentFilter = {
    category: null,      // { type: 'main'|'sub'|'mini', id, slug, name, parentSlug, level }
    brand: null,
    priceMin: null,
    priceMax: null,
    rating: null,        // minimum rating
    inStockOnly: true,
    search: null         // search query
};

// ============================================
// INITIALIZE PAGE
// ============================================

if (currentYear) {
    currentYear.textContent = new Date().getFullYear();
}

// Load cart from localStorage
function loadCart() {
    try {
        const savedCart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
        if (!Array.isArray(savedCart)) return new Map();
        return new Map(savedCart.filter(([id, qty]) => Number.isInteger(Number(id)) && Number.isInteger(qty) && Number(id) > 0 && qty > 0).map(([id, qty]) => [Number(id), qty]));
    } catch (e) {
        console.error("Unable to load cart:", e);
        return new Map();
    }
}

function saveCart() {
    try {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(Array.from(cart.entries())));
    } catch (e) {
        console.error("Unable to save cart:", e);
    }
}

function updateCartCount() {
    if (!cartCount) return;
    const total = Array.from(cart.values()).reduce((sum, qty) => sum + qty, 0);
    cartCount.textContent = total;
}

function formatPrice(price) {
    return `NPR ${Number(price).toLocaleString("en-NP")}`;
}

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
// FETCH CATEGORIES (with hierarchy)
// ============================================

async function fetchCategories() {
    if (!categoryGrid && !categoryTree) return;

    if (categoryGrid) categoryGrid.innerHTML = '<div class="loading-message" style="grid-column: 1/-1; text-align: center; padding: 40px; color: #82716b;">Loading categories...</div>';
    if (categoryTree) categoryTree.innerHTML = '<li style="padding: 20px; text-align: center; color: #82716b;">Loading...</li>';

    try {
        const response = await fetch(`${API_BASE_URL}/shops/ganesh-grace/categories`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid categories response");
        }

        // The API now returns pre-built hierarchy with nested other_category and miniCategory
        // Flatten for allCategories (used by handleUrlParams and category grid)
        allCategories = flattenCategories(result.data);
        renderCategoryGrid(allCategories);
        renderCategoryTree(result.data);

    } catch (error) {
        console.error("Unable to load categories:", error);
        if (categoryGrid) categoryGrid.innerHTML = '<div class="empty-message" style="grid-column: 1/-1; text-align: center; padding: 40px; color: #b42318;">Could not load categories.</div>';
        if (categoryTree) categoryTree.innerHTML = '<li style="padding: 20px; text-align: center; color: #b42318;">Could not load categories.</li>';
    }
}

// Flatten nested hierarchy into flat array for backward compatibility
function flattenCategories(categories, parent = null) {
    let flat = [];
    categories.forEach(cat => {
        const catWithParent = { ...cat, parentId: cat.parentId || null, parentSlug: parent?.slug || null };
        flat.push(catWithParent);
        if (cat.other_category && cat.other_category.length > 0) {
            flat = flat.concat(flattenCategories(cat.other_category, cat));
        }
        if (cat.miniCategory && cat.miniCategory.length > 0) {
            flat = flat.concat(cat.miniCategory.map(mc => ({ ...mc, parentId: cat.id, parentSlug: cat.slug })));
        }
    });
    return flat;
}

function renderCategoryGrid(categories) {
    if (!categoryGrid) return;
    categoryGrid.replaceChildren();

    if (categories.length === 0) {
        categoryGrid.innerHTML = '<div class="empty-message" style="grid-column: 1/-1; text-align: center; padding: 40px; color: #82716b;">No categories available.</div>';
        return;
    }

    categories.forEach(category => {
        const card = document.createElement("a");
        card.className = "category-card";
        card.href = `./shop.html?category=${category.slug}`;

        const name = document.createElement("h3");
        name.textContent = category.name;

        const count = document.createElement("p");
        count.textContent = `${category.productCount} product${category.productCount !== 1 ? "s" : ""}`;

        card.append(name, count);
        categoryGrid.appendChild(card);
    });
}

function renderCategoryTree(categories) {
    if (!categoryTree) return;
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

    // Main category LINK (redirects to shop.html with category filter)
    const link = document.createElement("a");
    link.className = "category-tree-link";
    link.href = `./shop.html?category=${category.slug}`;
    const productCount = category._count?.product || 0;
    link.setAttribute("aria-label", `Shop ${category.name} (${productCount} products)`);

    const name = document.createElement("span");
    name.textContent = category.name;

    const count = document.createElement("span");
    count.className = "category-tree-child-count";
    count.textContent = productCount;

    link.append(name, count);

    if (hasChildren) {
        const toggleBtn = document.createElement("button");
        toggleBtn.className = "category-tree-toggle";
        toggleBtn.type = "button";
        toggleBtn.setAttribute("aria-expanded", "false");
        toggleBtn.setAttribute("aria-label", `Toggle ${category.name} subcategories`);
        toggleBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>';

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
        const childrenList = document.createElement("ul");
        childrenList.className = "category-tree-children";

        // Render subcategories (other_category)
        if (hasSubcategories) {
            category.other_category.forEach(subCategory => {
                renderCategoryNode(subCategory, childrenList, level + 1);
            });
        }

        // Render mini-categories
        if (hasMiniCategories) {
            category.miniCategory.forEach(miniCat => {
                renderMiniCategoryNode(miniCat, childrenList);
            });
        }

        li.appendChild(childrenList);
    }

    parentElement.appendChild(li);
}

function renderMiniCategoryNode(miniCategory, parentElement) {
    const li = document.createElement("li");
    li.className = "category-tree-child category-tree-item--mini";

    const link = document.createElement("a");
    link.className = "category-tree-link";
    link.href = `./shop.html?miniCategory=${miniCategory.slug}`;
    const productCount = miniCategory._count?.product || 0;
    link.setAttribute("aria-label", `Shop ${miniCategory.name} (${productCount} products)`);

    const name = document.createElement("span");
    name.textContent = miniCategory.name;

    const count = document.createElement("span");
    count.className = "category-tree-child-count";
    count.textContent = productCount;

    link.append(name, count);
    li.appendChild(link);
    parentElement.appendChild(li);
}

// ============================================
// FETCH BRANDS
// ============================================

async function fetchBrands() {
    if (!brandGrid) return;

    brandGrid.innerHTML = '<div class="loading-message">Loading brands...</div>';

    try {
        const response = await fetch(`${API_BASE_URL}/brands`);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid brands response");
        }

        allBrands = result.data;
        renderBrands(allBrands);

    } catch (error) {
        console.error("Unable to load brands:", error);
        brandGrid.innerHTML = '<div class="empty-message">Could not load brands.</div>';
    }
}

function renderBrands(brands) {
    brandGrid.replaceChildren();

    if (brands.length === 0) {
        brandGrid.innerHTML = '<div class="empty-message">No brands available.</div>';
        return;
    }

    brands.forEach(brand => {
        const card = document.createElement("a");
        card.className = "brand-card";
        card.href = `./shop.html?brand=${brand.id}`;

        const name = document.createElement("h3");
        name.textContent = brand.name;

        const count = document.createElement("p");
        count.textContent = `${brand.productCount} product${brand.productCount !== 1 ? "s" : ""}`;

        card.append(name, count);
        card.addEventListener("click", (e) => {
            e.preventDefault();
            filterByBrand(brand);
        });

        brandGrid.appendChild(card);
    });
}

// ============================================
// FILTER HANDLERS
// ============================================

function filterByMainCategory(mainCat) {
    currentFilter.category = { type: "main", id: mainCat.id, slug: mainCat.slug, name: mainCat.name, parentSlug: null, level: 0 };
    productsSectionTitle.textContent = mainCat.name;
    productsSectionSubtitle.textContent = `All products in ${mainCat.name}`;
    updateCategoryTreeSelection();
    clearCategoryFilterBtn.hidden = false;
    loadFilteredProducts();
    showProductsSection();
}

function filterBySubCategory(parentCat, subCat, level = 1) {
    currentFilter.category = { type: "sub", id: subCat.id, slug: subCat.slug, name: subCat.name, parentSlug: parentCat.slug, level: level };
    productsSectionTitle.textContent = subCat.name;
    productsSectionSubtitle.textContent = `${subCat.name} · ${parentCat.name}`;
    updateCategoryTreeSelection();
    clearCategoryFilterBtn.hidden = false;
    loadFilteredProducts();
    showProductsSection();
}

function filterByMiniCategory(parentCat, miniCat) {
    currentFilter.category = { type: "mini", id: miniCat.id, slug: miniCat.slug, name: miniCat.name, parentSlug: parentCat.slug, level: 2 };
    productsSectionTitle.textContent = miniCat.name;
    productsSectionSubtitle.textContent = `${miniCat.name} · ${parentCat.name}`;
    updateCategoryTreeSelection();
    clearCategoryFilterBtn.hidden = false;
    loadFilteredProducts();
    showProductsSection();
}

function filterByBrand(brand) {
    currentFilter.brand = { id: brand.id, name: brand.name };
    productsSectionTitle.textContent = brand.name;
    productsSectionSubtitle.textContent = `All products from ${brand.name}`;
    renderBrands(allBrands); // refresh to show active
    loadFilteredProducts();
    showProductsSection();
}

function updateCategoryTreeSelection() {
    // All category links (main, sub, mini)
    document.querySelectorAll(".category-tree-link").forEach(link => {
        const href = link.getAttribute("href");
        if (!href) return;

        const url = new URL(href, window.location.origin);
        const catSlug = url.searchParams.get("category");
        const miniSlug = url.searchParams.get("miniCategory");

        if (currentFilter.category) {
            if (catSlug && currentFilter.category.slug === catSlug) {
                link.classList.add("active");
            } else if (miniSlug && currentFilter.category.slug === miniSlug) {
                link.classList.add("active");
            } else {
                link.classList.remove("active");
            }
        } else {
            link.classList.remove("active");
        }
    });
}

function clearCategoryFilter() {
    currentFilter.category = null;
    clearCategoryFilterBtn.hidden = true;
    updateCategoryTreeSelection();
    if (!currentFilter.brand) {
        hideProductsSection();
    } else {
        loadFilteredProducts();
    }
}

function clearAllFilters() {
    currentFilter = {
        category: null,
        brand: null,
        priceMin: null,
        priceMax: null,
        rating: null,
        inStockOnly: true,
        search: null
    };
    clearCategoryFilterBtn.hidden = true;
    if (priceMin) priceMin.value = "";
    if (priceMax) priceMax.value = "";
    if (ratingFilter) ratingFilter.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
    if (inStockOnly) inStockOnly.checked = true;
    // Clear search input
    const searchInput = document.getElementById("header-search-input");
    if (searchInput) searchInput.value = "";
    updateCategoryTreeSelection();
    renderBrands(allBrands);
    hideProductsSection();
}

function showProductsSection() {
    categoriesSection.hidden = true;
    brandsSection.hidden = true;
    productsSection.hidden = false;
    if (backToCategoriesBtn) backToCategoriesBtn.hidden = false;
    productsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function hideProductsSection() {
    categoriesSection.hidden = false;
    brandsSection.hidden = false;
    productsSection.hidden = true;
    if (backToCategoriesBtn) backToCategoriesBtn.hidden = true;
    currentPage = 1;
    categoriesSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ============================================
// LOAD FILTERED PRODUCTS
// ============================================

async function loadFilteredProducts() {
    currentPage = 1;
    productGrid.innerHTML = '<div class="loading-message">Loading products...</div>';
    pagination.hidden = true;

    try {
        const params = new URLSearchParams();

        if (currentFilter.category) {
            params.set("category", currentFilter.category.slug);
            // Send categoryTree=true for main categories and subcategories (they can have nested children)
            if (currentFilter.category.type === "main" || currentFilter.category.type === "sub") {
                params.set("categoryTree", "true");
            }
        }

        if (currentFilter.brand) {
            params.set("brand", currentFilter.brand.id);
        }

        if (currentFilter.priceMin) params.set("priceMin", currentFilter.priceMin);
        if (currentFilter.priceMax) params.set("priceMax", currentFilter.priceMax);
        if (currentFilter.rating) params.set("rating", currentFilter.rating);
        if (currentFilter.inStockOnly) params.set("inStock", "true");
        if (currentFilter.search) params.set("search", currentFilter.search);

        const url = `${API_BASE_URL}/products?${params.toString()}`;
        const response = await fetch(url);
        const result = await response.json();

        if (!result.success || !Array.isArray(result.data)) {
            throw new Error("Invalid products response");
        }

        filteredProducts = result.data;
        applySort();
        renderProductsPage();

    } catch (error) {
        console.error("Unable to load products:", error);
        productGrid.innerHTML = `<div class="empty-message">Could not load products.<br><button class="retry-button" onclick="loadFilteredProducts()">Retry</button></div>`;
        pagination.hidden = true;
    }
}

function applySort() {
    const sort = sortSelect?.value || "featured";

    filteredProducts.sort((a, b) => {
        switch (sort) {
            case "price-asc": return Number(a.price) - Number(b.price);
            case "price-desc": return Number(b.price) - Number(a.price);
            case "rating": return Number(b.rating || 0) - Number(a.rating || 0);
            case "newest": return b.id - a.id;
            default: return 0;
        }
    });
}

function renderProductsPage() {
    productGrid.replaceChildren();

    totalPages = Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE) || 1;
    if (currentPage > totalPages) currentPage = totalPages;

    const start = (currentPage - 1) * PRODUCTS_PER_PAGE;
    const end = start + PRODUCTS_PER_PAGE;
    const pageProducts = filteredProducts.slice(start, end);

    if (pageProducts.length === 0) {
        productGrid.innerHTML = '<div class="empty-message">No products found.</div>';
        pagination.hidden = true;
        return;
    }

    pageProducts.forEach(product => renderProductCard(product));

    pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
    prevPageBtn.disabled = currentPage <= 1;
    nextPageBtn.disabled = currentPage >= totalPages;
    pagination.hidden = false;
}

function renderProductCard(product) {
    const card = document.createElement("article");
    // Show discount styling if product has originalPrice and is on sale
    if (product.originalPrice && product.originalPrice > product.price) {
        card.className = "product-card has-discount";
    } else {
        card.className = "product-card";
    }

    const image = document.createElement("img");
    image.className = "product-image";
    image.src = `./images/${getProductImage(product)}`;
    image.alt = product.name;
    image.loading = "lazy";
    image.addEventListener("error", () => {
        image.removeAttribute("src");
        image.alt = `${product.name} image unavailable`;
    }, { once: true });

    const info = document.createElement("div");
    info.className = "product-info";

    const brand = document.createElement("p");
    brand.className = "product-brand";
    brand.textContent = product.brand?.name || "Ganesh Grace";

    const name = document.createElement("h3");
    name.className = "product-name";
    name.textContent = product.name;

    const rating = document.createElement("p");
    rating.className = "product-rating";
    if (Number.isFinite(Number(product.rating))) {
        rating.textContent = `★ ${Number(product.rating).toFixed(1)} / 5`;
    } else {
        rating.textContent = "New arrival";
    }

    // Price row with original price and discount
    const priceRow = document.createElement("div");
    priceRow.className = "product-price-row";

    const price = document.createElement("p");
    price.className = "product-price";
    price.textContent = formatPrice(product.price);
    priceRow.appendChild(price);

    // Original price and discount if on sale
    if (product.originalPrice && product.originalPrice > product.price) {
        const originalPrice = document.createElement("p");
        originalPrice.className = "product-original-price";
        originalPrice.textContent = formatPrice(product.originalPrice);

        const discountPercent = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);
        const discount = document.createElement("p");
        discount.className = "product-discount";
        discount.textContent = `-${discountPercent}%`;

        priceRow.append(originalPrice, discount);
    }

    const actions = document.createElement("div");
    actions.className = "product-actions";

    const addToCartBtn = document.createElement("button");
    addToCartBtn.className = "add-to-cart";
    addToCartBtn.type = "button";
    addToCartBtn.textContent = "Add to Cart";
    addToCartBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        addToCart(product.id);
    });

    const buyNowBtn = document.createElement("button");
    buyNowBtn.className = "buy-now";
    buyNowBtn.type = "button";
    buyNowBtn.innerHTML = `
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 7H7l-2 8h16l-2-8z"></path>
            <circle cx="11" cy="16" r="1"></circle>
            <circle cx="19" cy="16" r="1"></circle>
        </svg>
        Buy Now
    `;
    buyNowBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        buyNow(product.id);
    });

    actions.append(addToCartBtn, buyNowBtn);
    info.append(brand, name, rating, priceRow, actions);
    card.append(image, info);

    // Make card clickable to go to product detail page
    card.style.cursor = "pointer";
    card.addEventListener("click", () => {
        window.location.href = `./product.html?id=${product.id}`;
    });

    productGrid.appendChild(card);
}

// ============================================
// CART FUNCTIONS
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

        const currentQty = cart.get(productId) || 0;
        cart.set(productId, currentQty + 1);
        saveCart();
        updateCartCount();

        const btn = event.target;
        const originalText = btn.textContent;
        btn.textContent = "Added!";
        btn.style.background = "#22c55e";
        btn.style.borderColor = "#22c55e";
        btn.style.color = "#fff";
        setTimeout(() => {
            btn.textContent = originalText;
            btn.style.background = "";
            btn.style.borderColor = "";
            btn.style.color = "";
        }, 1500);
    });
}

function buyNow(productId) {
    const checkoutSelection = { productId: Number(productId), quantity: 1 };
    try {
        sessionStorage.setItem("gg_buy_now", JSON.stringify(checkoutSelection));
        window.location.href = "./checkout.html";
    } catch (e) {
        console.error("Unable to prepare Buy Now:", e);
        alert("Unable to start checkout. Please try again.");
    }
}

// ============================================
// EVENT LISTENERS
// ============================================

sortSelect?.addEventListener("change", () => {
    applySort();
    currentPage = 1;
    renderProductsPage();
});

prevPageBtn?.addEventListener("click", () => {
    if (currentPage > 1) {
        currentPage--;
        renderProductsPage();
        productGrid.scrollIntoView({ behavior: "smooth", block: "start" });
    }
});

nextPageBtn?.addEventListener("click", () => {
    if (currentPage < totalPages) {
        currentPage++;
        renderProductsPage();
        productGrid.scrollIntoView({ behavior: "smooth", block: "start" });
    }
});

backToCategoriesBtn?.addEventListener("click", () => {
    hideProductsSection();
    currentFilter.category = null;
    clearCategoryFilterBtn.hidden = true;
});

clearCategoryFilterBtn?.addEventListener("click", clearCategoryFilter);
clearAllFiltersBtn?.addEventListener("click", clearAllFilters);

applyPriceBtn?.addEventListener("click", () => {
    const min = priceMin?.value ? Number(priceMin.value) : null;
    const max = priceMax?.value ? Number(priceMax.value) : null;
    if (min !== null && max !== null && min > max) {
        alert("Min price cannot be greater than max price");
        return;
    }
    currentFilter.priceMin = min;
    currentFilter.priceMax = max;
    loadFilteredProducts();
});

ratingFilter?.addEventListener("change", () => {
    const checked = ratingFilter.querySelectorAll('input[type="checkbox"]:checked');
    currentFilter.rating = checked.length > 0 ? Math.min(...Array.from(checked).map(cb => Number(cb.value))) : null;
    loadFilteredProducts();
});

inStockOnly?.addEventListener("change", () => {
    currentFilter.inStockOnly = inStockOnly.checked;
    loadFilteredProducts();
});

// Mobile sidebar toggle
if (sidebarToggle && shopSidebar) {
    const overlay = document.createElement("div");
    overlay.className = "sidebar-overlay";
    document.body.appendChild(overlay);

    sidebarToggle.addEventListener("click", () => {
        shopSidebar.classList.toggle("open");
        overlay.classList.toggle("open");
    });

    overlay.addEventListener("click", () => {
        shopSidebar.classList.remove("open");
        overlay.classList.remove("open");
    });
}

// Handle URL params on load
function handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const catSlug = params.get("category");
    const miniCatSlug = params.get("miniCategory");
    const brandId = params.get("brand");
    const searchQuery = params.get("search");

    // Handle search query
    if (searchQuery) {
        currentFilter.search = searchQuery.trim();
        // Pre-fill search input if on shop page
        const searchInput = document.getElementById("header-search-input");
        if (searchInput) {
            searchInput.value = currentFilter.search;
        }
    }

    if (catSlug) {
        const cat = allCategories.find(c => c.slug === catSlug);
        if (cat) {
            if (cat.parentId === null) {
                filterByMainCategory(cat);
            } else {
                const parent = allCategories.find(c => c.id === cat.parentId);
                if (parent) filterBySubCategory(parent, cat, cat.level || 1);
            }
        }
    } else if (miniCatSlug) {
        const miniCat = allCategories.find(c => c.slug === miniCatSlug);
        if (miniCat) {
            const parent = allCategories.find(c => c.id === miniCat.parentId);
            if (parent) filterByMiniCategory(parent, miniCat);
        }
    } else if (brandId) {
        const brand = allBrands.find(b => b.id === Number(brandId));
        if (brand) filterByBrand(brand);
    } else if (searchQuery) {
        // If only search is provided, load filtered products with search
        loadFilteredProducts();
        showProductsSection();
    }
}

// ============================================
// START
// ============================================

cart = loadCart();
updateCartCount();
fetchCategories().then(() => {
    fetchBrands();
    handleUrlParams();
});
