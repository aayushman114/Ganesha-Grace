// =========================================
// GANESHA GRACE - SETTINGS PAGE
// =========================================

// Use centralized config
const API_BASE_URL = window.APP_CONFIG?.API_BASE_URL || "http://127.0.0.1:3002/api";

// State
let currentUser = null;
let activeTab = 'profile';

// DOM Elements
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanels = document.querySelectorAll('.tab-panel');
const globalMessage = document.getElementById('global-message');

// Forms
const profileForm = document.getElementById('profile-form');
const passwordForm = document.getElementById('password-form');
const deleteForm = document.getElementById('delete-form');

// Session elements
const sessionsLoading = document.getElementById('sessions-loading');
const sessionsError = document.getElementById('sessions-error');
const sessionsList = document.getElementById('sessions-list');
const sessionsEmpty = document.getElementById('sessions-empty');
const revokeAllBtn = document.getElementById('revoke-all-btn');

// Profile image elements
const profileImagePreview = document.getElementById('profile-image-preview');
const profileImageInitial = profileImagePreview?.querySelector('.profile-image-initial');
const changeImageBtn = document.getElementById('change-image-btn');
const removeImageBtn = document.getElementById('remove-image-btn');
const profileImageInput = document.getElementById('profile-image-input');

// Modals
const deleteModal = document.getElementById('delete-modal');
const deleteModalCancel = document.getElementById('delete-modal-cancel');
const deleteModalConfirm = document.getElementById('delete-modal-confirm');
const successModal = document.getElementById('success-modal');
const successModalMessage = document.getElementById('success-modal-message');
const successModalOk = document.getElementById('success-modal-ok');

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    await initializePage();
    setupEventListeners();
});

// Initialize page - check auth and load profile
async function initializePage() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
            method: 'GET',
            credentials: 'include'
        });

        if (!response.ok) {
            window.location.href = './login.html?redirect=settings.html';
            return;
        }

        const result = await response.json();

        if (!result.success || !result.data) {
            window.location.href = './login.html?redirect=settings.html';
            return;
        }

        currentUser = result.data;
        await loadProfile();
        setupTabs();

        // Check for hash in URL to open specific tab
        if (window.location.hash) {
            const tabId = window.location.hash.slice(1);
            const tabButton = document.getElementById(`${tabId}-tab`);
            if (tabButton) {
                switchTab(tabId);
            }
        }
    } catch (error) {
        console.error('Failed to initialize settings page:', error);
        showGlobalMessage('Unable to load settings. Please try again.', 'error');
    }
}

// Load full profile data
async function loadProfile() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
            method: 'GET',
            credentials: 'include'
        });

        if (!response.ok) {
            throw new Error('Failed to load profile');
        }

        const result = await response.json();

        if (result.success && result.data) {
            populateProfileForm(result.data);
            updateProfileImage(result.data);
        }
    } catch (error) {
        console.error('Failed to load profile:', error);
        showGlobalMessage('Unable to load profile data.', 'error');
    }
}

// Populate profile form with user data
function populateProfileForm(user) {
    document.getElementById('profile-name').value = user.name || '';
    document.getElementById('profile-email').value = user.email || '';
    document.getElementById('profile-phone').value = user.phone || '';
    document.getElementById('profile-address').value = user.address || '';
    document.getElementById('profile-city').value = user.city || '';
    document.getElementById('profile-state').value = user.state || '';
    document.getElementById('profile-postal-code').value = user.postalCode || '';
    document.getElementById('profile-country').value = user.country || 'Nepal';

    // Update profile image initial
    if (profileImageInitial) {
        profileImageInitial.textContent = (user.name || 'U').charAt(0).toUpperCase();
    }
}

// Update profile image preview
function updateProfileImage(user) {
    if (!profileImagePreview) return;

    // Clear existing content
    profileImagePreview.innerHTML = '';

    if (user.profileImageUrl) {
        const img = document.createElement('img');
        img.src = user.profileImageUrl;
        img.alt = `${user.name}'s profile picture`;
        img.loading = 'lazy';
        profileImagePreview.appendChild(img);
        if (removeImageBtn) removeImageBtn.hidden = false;
    } else {
        const initial = document.createElement('span');
        initial.className = 'profile-image-initial';
        initial.textContent = (user.name || 'U').charAt(0).toUpperCase();
        profileImagePreview.appendChild(initial);
        if (removeImageBtn) removeImageBtn.hidden = true;
    }
}

// Setup tab switching
function setupTabs() {
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.id.replace('-tab', '');
            switchTab(tabId);
        });
    });
}

function switchTab(tabId) {
    // Update buttons
    tabButtons.forEach(btn => {
        const isActive = btn.id === `${tabId}-tab`;
        btn.setAttribute('aria-selected', isActive);
        btn.setAttribute('tabindex', isActive ? '0' : '-1');
    });

    // Update panels
    tabPanels.forEach(panel => {
        const isActive = panel.id === `${tabId}-panel`;
        panel.hidden = !isActive;
    });

    activeTab = tabId;

    // Load tab-specific data
    if (tabId === 'sessions') {
        loadSessions();
    }

    // Update URL hash without scrolling
    history.replaceState(null, '', `#${tabId}-panel`);
}

// Setup all event listeners
function setupEventListeners() {
    // Profile form
    profileForm?.addEventListener('submit', handleProfileSubmit);

    // Password form
    passwordForm?.addEventListener('submit', handlePasswordSubmit);

    // Delete form
    deleteForm?.addEventListener('submit', handleDeleteSubmit);

    // Password toggles
    document.querySelectorAll('.password-toggle').forEach(btn => {
        btn.addEventListener('click', togglePasswordVisibility);
    });

    // New password validation
    const newPasswordInput = document.getElementById('new-password');
    newPasswordInput?.addEventListener('input', validatePasswordRequirements);

    // Confirm password match
    const confirmPasswordInput = document.getElementById('confirm-password');
    confirmPasswordInput?.addEventListener('input', validatePasswordMatch);

    // Delete confirmation validation
    const deleteConfirmationInput = document.getElementById('delete-confirmation');
    deleteConfirmationInput?.addEventListener('input', validateDeleteConfirmation);

    // Revoke all sessions
    revokeAllBtn?.addEventListener('click', handleRevokeAllSessions);

    // Profile image
    changeImageBtn?.addEventListener('click', () => profileImageInput?.click());
    profileImageInput?.addEventListener('change', handleProfileImageChange);
    removeImageBtn?.addEventListener('click', handleRemoveProfileImage);

    // Modals
    deleteModalCancel?.addEventListener('click', () => hideModal(deleteModal));
    deleteModalConfirm?.addEventListener('click', confirmDeleteAccount);
    successModalOk?.addEventListener('click', () => hideModal(successModal));

    // Close modals on overlay click
    [deleteModal, successModal].forEach(modal => {
        modal?.querySelector('.dialog-overlay')?.addEventListener('click', () => hideModal(modal));
    });

    // Close modals on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (!deleteModal?.hidden) hideModal(deleteModal);
            if (!successModal?.hidden) hideModal(successModal);
        }
    });

    // Form input validation clearing
    document.querySelectorAll('.form-input').forEach(input => {
        input.addEventListener('input', () => {
            clearFieldError(input);
        });
    });
}

// Profile form submission
async function handleProfileSubmit(e) {
    e.preventDefault();

    const saveBtn = document.getElementById('profile-save-btn');
    const formData = new FormData(profileForm);
    const data = {};

    // Only include fields that have values
    for (const [key, value] of formData.entries()) {
        if (value !== '' && value !== null) {
            data[key] = value.trim();
        }
    }

    // Don't send email (read-only)
    delete data.email;

    if (Object.keys(data).length === 0) {
        showGlobalMessage('No changes to save.', 'info');
        return;
    }

    setButtonLoading(saveBtn, true);

    try {
        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(data)
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || 'Failed to update profile');
        }

        // Update local user data
        currentUser = { ...currentUser, ...result.data };
        updateProfileImage(result.data);

        // Update user name in header dropdown
        const userNameSpan = document.querySelector('.user-name');
        if (userNameSpan && result.data.name) {
            userNameSpan.textContent = result.data.name;
        }
        const userAvatar = document.querySelector('.user-avatar');
        if (userAvatar && result.data.name) {
            userAvatar.textContent = result.data.name.charAt(0).toUpperCase();
        }

        showGlobalMessage('Profile updated successfully!', 'success');
    } catch (error) {
        console.error('Profile update failed:', error);
        showGlobalMessage(error.message || 'Unable to update profile. Please try again.', 'error');
    } finally {
        setButtonLoading(saveBtn, false);
    }
}

// Password form submission
async function handlePasswordSubmit(e) {
    e.preventDefault();

    const saveBtn = document.getElementById('password-save-btn');
    const currentPassword = document.getElementById('current-password').value;
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-password').value;

    // Validation
    if (!currentPassword || !newPassword || !confirmPassword) {
        showGlobalMessage('All password fields are required.', 'error');
        return;
    }

    if (newPassword !== confirmPassword) {
        showFieldError(document.getElementById('confirm-password'), 'Passwords do not match');
        return;
    }

    if (!validatePasswordStrength(newPassword)) {
        showGlobalMessage('New password does not meet requirements.', 'error');
        return;
    }

    setButtonLoading(saveBtn, true);

    try {
        const response = await fetch(`${API_BASE_URL}/api/user/change-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || 'Failed to change password');
        }

        // Clear form
        passwordForm.reset();
        document.querySelectorAll('.requirement').forEach(req => req.classList.remove('met'));

        // Show success modal
        showSuccessModal('Password changed successfully. You will be logged out of all devices. Please log in again with your new password.');

        // Handle re-login if required
        if (result.requireRelogin) {
            setTimeout(() => {
                window.location.href = './login.html';
            }, 2000);
        }
    } catch (error) {
        console.error('Password change failed:', error);
        showGlobalMessage(error.message || 'Unable to change password. Please try again.', 'error');
    } finally {
        setButtonLoading(saveBtn, false);
    }
}

// Delete account form submission
async function handleDeleteSubmit(e) {
    e.preventDefault();

    // Show confirmation modal
    showModal(deleteModal);
}

// Confirm account deletion
async function confirmDeleteAccount() {
    const password = document.getElementById('delete-password').value;
    const confirmation = document.getElementById('delete-confirmation').value;

    if (confirmation !== 'DELETE') {
        showFieldError(document.getElementById('delete-confirmation'), 'Please type "DELETE" to confirm');
        return;
    }

    if (!password) {
        showFieldError(document.getElementById('delete-password'), 'Password is required');
        return;
    }

    const confirmBtn = document.getElementById('delete-modal-confirm');
    setButtonLoading(confirmBtn, true);
    hideModal(deleteModal);

    try {
        const response = await fetch(`${API_BASE_URL}/api/user/account`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ password, confirmation })
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || 'Failed to delete account');
        }

        // Account deleted - redirect to home
        showSuccessModal('Your account has been deactivated. Redirecting to homepage...');

        setTimeout(() => {
            window.location.href = './index.html';
        }, 2000);
    } catch (error) {
        console.error('Account deletion failed:', error);
        showGlobalMessage(error.message || 'Unable to delete account. Please try again.', 'error');
    } finally {
        setButtonLoading(confirmBtn, false);
    }
}

// Load active sessions
async function loadSessions() {
    sessionsLoading?.hidden = false;
    sessionsError?.hidden = true;
    sessionsList?.innerHTML = '';
    sessionsEmpty?.hidden = true;
    revokeAllBtn?.disabled = true;

    try {
        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
            method: 'GET',
            credentials: 'include'
        });

        if (!response.ok) {
            throw new Error('Failed to load sessions');
        }

        const result = await response.json();

        if (result.success && result.data) {
            renderSessions(result.data);
        }
    } catch (error) {
        console.error('Failed to load sessions:', error);
        sessionsLoading?.hidden = true;
        sessionsError?.hidden = false;
        sessionsError.textContent = 'Unable to load sessions. Please try again.';
    }
}

// Render sessions list
function renderSessions(user) {
    sessionsLoading?.hidden = true;

    // Note: The backend doesn't currently return session list in profile endpoint
    // We'll show a placeholder for now - in production you'd add a dedicated endpoint
    sessionsList.innerHTML = `
        <div class="session-card current">
            <div class="session-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
                    <path d="M8 21h8M12 17v4"/>
                </svg>
            </div>
            <div class="session-info">
                <div class="session-device">
                    <span class="session-device-name">Current Session</span>
                    <span class="session-current-badge">Current</span>
                </div>
                <div class="session-details">
                    <span class="session-detail">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                            <circle cx="12" cy="12" r="10"/>
                            <polyline points="12 6 12 12 16 14"/>
                        </svg>
                        Active now
                    </span>
                    <span class="session-detail">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                            <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
                            <path d="M8 21h8M12 17v4"/>
                        </svg>
                        This browser
                    </span>
                </div>
            </div>
        </div>
    `;

    // Note: Revoke all sessions would need a separate endpoint call
    // For now we'll enable the button but it will call the revoke endpoint
    revokeAllBtn.disabled = false;
}

// Revoke all other sessions
async function handleRevokeAllSessions() {
    const btn = revokeAllBtn;
    setButtonLoading(btn, true);

    try {
        const response = await fetch(`${API_BASE_URL}/api/user/revoke-sessions`, {
            method: 'POST',
            credentials: 'include'
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || 'Failed to revoke sessions');
        }

        showSuccessModal('All other sessions have been revoked. You are now logged in only on this device.');
        loadSessions(); // Refresh
    } catch (error) {
        console.error('Revoke sessions failed:', error);
        showGlobalMessage(error.message || 'Unable to revoke sessions. Please try again.', 'error');
    } finally {
        setButtonLoading(btn, false);
    }
}

// Password visibility toggle
function togglePasswordVisibility(e) {
    const btn = e.currentTarget;
    const input = btn.parentElement.querySelector('.form-input');
    const isVisible = btn.getAttribute('aria-pressed') === 'true';

    btn.setAttribute('aria-pressed', !isVisible);
    input.type = isVisible ? 'password' : 'text';

    const eyeIcon = btn.querySelector('.icon-eye');
    const eyeOffIcon = btn.querySelector('.icon-eye-off');

    eyeIcon.hidden = !isVisible;
    eyeOffIcon.hidden = isVisible;
}

// Password strength validation
function validatePasswordRequirements(e) {
    const password = e.target.value;
    const requirements = {
        length: password.length >= 8,
        upper: /[A-Z]/.test(password),
        lower: /[a-z]/.test(password),
        number: /[0-9]/.test(password),
        special: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)
    };

    document.querySelectorAll('.requirement').forEach(req => {
        const reqType = req.dataset.req;
        if (requirements[reqType]) {
            req.classList.add('met');
        } else {
            req.classList.remove('met');
        }
    });
}

function validatePasswordStrength(password) {
    return password.length >= 8 &&
           /[A-Z]/.test(password) &&
           /[a-z]/.test(password) &&
           /[0-9]/.test(password) &&
           /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
}

// Password match validation
function validatePasswordMatch(e) {
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = e.target.value;

    if (confirmPassword && newPassword !== confirmPassword) {
        showFieldError(e.target, 'Passwords do not match');
    } else {
        clearFieldError(e.target);
    }
}

// Delete confirmation validation
function validateDeleteConfirmation(e) {
    if (e.target.value === 'DELETE') {
        clearFieldError(e.target);
    }
}

// Profile image handling
function handleProfileImageChange(e) {
    const file = e.target.files[0];
    if (!file) return;

    // Validate file
    if (!file.type.startsWith('image/')) {
        showGlobalMessage('Please select an image file.', 'error');
        return;
    }

    if (file.size > 2 * 1024 * 1024) {
        showGlobalMessage('Image must be less than 2MB.', 'error');
        return;
    }

    // Preview image
    const reader = new FileReader();
    reader.onload = (event) => {
        profileImagePreview.innerHTML = '';
        const img = document.createElement('img');
        img.src = event.target.result;
        img.alt = 'Profile picture preview';
        profileImagePreview.appendChild(img);
        removeImageBtn.hidden = false;
    };
    reader.readAsDataURL(file);

    // Note: Actual upload would require a backend endpoint
    showGlobalMessage('Profile image preview updated. Note: Image upload requires backend support.', 'info');
}

function handleRemoveProfileImage() {
    profileImagePreview.innerHTML = '';
    const initial = document.createElement('span');
    initial.className = 'profile-image-initial';
    initial.textContent = (currentUser?.name || 'U').charAt(0).toUpperCase();
    profileImagePreview.appendChild(initial);
    removeImageBtn.hidden = true;
    profileImageInput.value = '';
    showGlobalMessage('Profile image removed.', 'info');
}

// Modal helpers
function showModal(modal) {
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    // Focus first focusable element
    setTimeout(() => {
        const focusable = modal.querySelector('button, input, [href]');
        focusable?.focus();
    }, 10);
}

function hideModal(modal) {
    modal.hidden = true;
    document.body.style.overflow = '';
}

function showSuccessModal(message) {
    successModalMessage.textContent = message;
    showModal(successModal);
}

// Button loading state
function setButtonLoading(btn, loading) {
    if (!btn) return;

    const loader = btn.querySelector('.btn-loader');
    const text = btn.querySelector('.btn-text');

    if (loading) {
        btn.disabled = true;
        if (loader) loader.hidden = false;
        if (text) text.hidden = true;
    } else {
        btn.disabled = false;
        if (loader) loader.hidden = true;
        if (text) text.hidden = false;
    }
}

// Field error handling
function showFieldError(input, message) {
    input.setAttribute('aria-invalid', 'true');
    const errorEl = input.parentElement.querySelector('.form-error');
    if (errorEl) errorEl.textContent = message;
}

function clearFieldError(input) {
    input.removeAttribute('aria-invalid');
    const errorEl = input.parentElement.querySelector('.form-error');
    if (errorEl) errorEl.textContent = '';
}

// Global message
function showGlobalMessage(message, type = 'info') {
    globalMessage.textContent = message;
    globalMessage.className = `settings-message settings-message-${type}`;
    globalMessage.hidden = false;

    // Auto-hide success/info messages
    if (type === 'success' || type === 'info') {
        setTimeout(() => {
            globalMessage.hidden = true;
        }, 5000);
    }

    // Scroll to message
    globalMessage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// Export for potential external use
window.settingsPage = {
    switchTab,
    showGlobalMessage
};