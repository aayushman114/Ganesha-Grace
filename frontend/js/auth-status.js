// Use centralized config (loaded via config.js script)
const AUTH_STATUS_API = window.APP_CONFIG?.API_BASE_URL || "http://127.0.0.1:3002/api";
const CART_STORAGE_KEY = window.APP_CONFIG?.CART_STORAGE_KEY || "ganesh-grace-cart";

// Run immediately (scripts have defer, so DOM is ready)
initializeAuthStatus();
initializeCartCount();

const footerYear = document.getElementById("current-year");
if (footerYear && !footerYear.textContent) {
    footerYear.textContent = new Date().getFullYear();
}

async function initializeAuthStatus() {
    // Try old header structure first
    const authStatusOld = document.getElementById("auth-status");
    const logoutButtonOld = document.getElementById("logout-button");
    const myOrdersLinkOld = document.getElementById("my-orders-link");
    const adminLinkOld = document.getElementById("admin-link");

    // Try new header structure
    const authButtonsNew = document.getElementById("auth-buttons");
    const userMenuNew = document.getElementById("user-menu");
    const logoutBtnNew = document.getElementById("logout-btn");
    const mobileLogoutBtnNew = document.getElementById("mobile-logout-btn");

    const hasOldStructure = authStatusOld && logoutButtonOld;
    const hasNewStructure = authButtonsNew && userMenuNew;

    // Pages without account controls do not need this script.
    if (!hasOldStructure && !hasNewStructure) {
        console.log("[auth-status] Required elements not found, skipping");
        return;
    }

    try {
        const response = await fetch(`${AUTH_STATUS_API}/auth/me`, {
            method: "GET",
            credentials: "include"
        });

        if (!response.ok) {
            console.log("[auth-status] Not logged in (response not ok)");
            if (hasOldStructure) {
                showLoggedOutStateOld(authStatusOld, logoutButtonOld, myOrdersLinkOld, adminLinkOld);
            }
            if (hasNewStructure) {
                showLoggedOutStateNew(authButtonsNew, userMenuNew);
            }
            return;
        }

        const result = await response.json();

        if (!result.success || !result.data) {
            console.log("[auth-status] Not logged in (no data)");
            if (hasOldStructure) {
                showLoggedOutStateOld(authStatusOld, logoutButtonOld, myOrdersLinkOld, adminLinkOld);
            }
            if (hasNewStructure) {
                showLoggedOutStateNew(authButtonsNew, userMenuNew);
            }
            return;
        }

        console.log("[auth-status] Logged in as:", result.data.name, result.data.role);
        if (hasOldStructure) {
            showLoggedInStateOld(
                authStatusOld,
                logoutButtonOld,
                myOrdersLinkOld,
                adminLinkOld,
                result.data
            );
        }
        if (hasNewStructure) {
            showLoggedInStateNew(authButtonsNew, userMenuNew, logoutBtnNew, mobileLogoutBtnNew, result.data);
        }

    } catch (error) {
        console.error("[auth-status] Unable to check login status:", error);

        // Keep login and registration links available if the API is offline.
        if (hasOldStructure) {
            showLoggedOutStateOld(authStatusOld, logoutButtonOld, myOrdersLinkOld, adminLinkOld);
        }
        if (hasNewStructure) {
            showLoggedOutStateNew(authButtonsNew, userMenuNew);
        }
    }

    // Add logout event listeners for both structures
    if (hasOldStructure) {
        logoutButtonOld.addEventListener("click", handleLogout);
    }
    if (hasNewStructure) {
        if (logoutBtnNew) logoutBtnNew.addEventListener("click", handleLogout);
        if (mobileLogoutBtnNew) mobileLogoutBtnNew.addEventListener("click", handleLogout);
    }
}

// Old header structure functions
function showLoggedOutStateOld(authStatus, logoutButton, myOrdersLink, adminLink) {
    authStatus.replaceChildren();

    const loginLink = document.createElement("a");
    loginLink.href = "./login.html";
    loginLink.id = "account-link";
    loginLink.textContent = "Log In";

    const registerLink = document.createElement("a");
    registerLink.href = "./register.html";
    registerLink.id = "register-link";
    registerLink.textContent = "Create Account";

    authStatus.append(loginLink, registerLink);

    logoutButton.hidden = true;

    // Hide My Orders link when logged out
    if (myOrdersLink) {
        myOrdersLink.hidden = true;
    }

    // Hide admin link when logged out
    if (adminLink) {
        adminLink.hidden = true;
    }
}

function showLoggedInStateOld(authStatus, logoutButton, myOrdersLink, adminLink, user) {
    authStatus.replaceChildren();

    const accountLink = document.createElement("a");
    accountLink.href = "./my-orders.html";
    accountLink.className = "account-name";
    accountLink.textContent = `Hello, ${user.name}`;

    authStatus.appendChild(accountLink);

    logoutButton.hidden = false;

    // Show My Orders link when logged in
    if (myOrdersLink) {
        myOrdersLink.hidden = false;
    }

    // Show admin link for admin users
    if (adminLink) {
        if (user.role === "ADMIN") {
            adminLink.hidden = false;
        } else {
            adminLink.hidden = true;
        }
    }
}

// New header structure functions
function showLoggedOutStateNew(authButtons, userMenu) {
    // Show login/register buttons
    authButtons.hidden = false;
    // Hide user menu
    userMenu.hidden = true;
}

function showLoggedInStateNew(authButtons, userMenu, logoutBtn, mobileLogoutBtn, user) {
    // Hide login/register buttons
    authButtons.hidden = true;
    // Show user menu
    userMenu.hidden = false;

    // Update user name in dropdown toggle
    const userNameSpan = userMenu.querySelector(".user-name");
    if (userNameSpan) {
        userNameSpan.textContent = user.name;
    }

    // Update user avatar (first letter of name)
    const userAvatar = userMenu.querySelector(".user-avatar");
    if (userAvatar) {
        userAvatar.textContent = user.name.charAt(0).toUpperCase();
    }
}

async function handleLogout() {
    const logoutButtons = [
        document.getElementById("logout-button"),
        document.getElementById("logout-btn"),
        document.getElementById("mobile-logout-btn")
    ].filter(Boolean);

    logoutButtons.forEach(btn => {
        btn.disabled = true;
        btn.textContent = "Logging out...";
    });

    try {
        const response = await fetch(`${AUTH_STATUS_API}/auth/logout`, {
            method: "POST",
            credentials: "include"
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            alert(result.message || "Unable to log out.");
            logoutButtons.forEach(btn => {
                btn.disabled = false;
                btn.textContent = "Log Out";
            });
            return;
        }

        // Clear cart on logout (use key from centralized config)
        const cartStorageKey = window.APP_CONFIG?.CART_STORAGE_KEY || "ganesh-grace-cart";
        localStorage.removeItem(cartStorageKey);

        window.location.href = "./index.html";

    } catch (error) {
        console.error("Logout request failed:", error);

        alert("Unable to contact the server. Please try again.");

        logoutButtons.forEach(btn => {
            btn.disabled = false;
            btn.textContent = "Log Out";
        });
    }
}

function initializeCartCount() {
    // Support both old and new cart count elements
    const cartCountOld = document.getElementById("cart-count");
    const cartCountNew = document.querySelector(".cart-count");
    const cartCountBadge = document.querySelector(".cart-count-badge");

    const elementsToUpdate = [cartCountOld, cartCountNew, cartCountBadge].filter(Boolean);

    if (elementsToUpdate.length === 0) return;

    try {
        const savedCart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
        const totalItems = Array.isArray(savedCart)
            ? savedCart.reduce((total, [, quantity]) => total + Number(quantity), 0)
            : 0;
        elementsToUpdate.forEach(el => {
            el.textContent = totalItems;
        });
    } catch (error) {
        console.error("Unable to load cart count:", error);
        elementsToUpdate.forEach(el => {
            el.textContent = 0;
        });
    }
}

// Export for other scripts to use
window.updateCartCount = initializeCartCount;