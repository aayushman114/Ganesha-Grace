/**
 * Customer Support Page Functionality
 * Handles ticket listing, creation, and messaging
 */

(function() {
    'use strict';

    const API_BASE_URL = window.APP_CONFIG?.API_BASE_URL || 'http://127.0.0.1:3002/api';
    const LIST_POLL_INTERVAL_MS = 15000;
    const DIALOG_POLL_INTERVAL_MS = 8000;

    // ============================================
    // STATE
    // ============================================
    const state = {
        tickets: [],
        currentTicket: null,
        products: [],
        orders: [],
        isAuthenticated: false,
        listPollTimer: null,
        dialogPollTimer: null
    };

    // ============================================
    // DOM ELEMENTS
    // ============================================
    const elements = {
        // Tabs
        tabMyTickets: document.getElementById('tab-my-tickets'),
        tabCreateTicket: document.getElementById('tab-create-ticket'),
        panelMyTickets: document.getElementById('panel-my-tickets'),
        panelCreateTicket: document.getElementById('panel-create-ticket'),

        // My Tickets
        ticketsLoading: document.getElementById('tickets-loading'),
        ticketsEmpty: document.getElementById('tickets-empty'),
        ticketsList: document.getElementById('tickets-list'),
        ticketsError: document.getElementById('tickets-error'),
        ticketsErrorMessage: document.getElementById('tickets-error-message'),
        retryTicketsBtn: document.getElementById('retry-tickets-btn'),
        createFirstTicketBtn: document.getElementById('create-first-ticket-btn'),

        // Create Ticket Form
        createTicketForm: document.getElementById('create-ticket-form'),
        ticketSubject: document.getElementById('ticket-subject'),
        ticketCategory: document.getElementById('ticket-category'),
        ticketProduct: document.getElementById('ticket-product'),
        ticketOrder: document.getElementById('ticket-order'),
        ticketMessage: document.getElementById('ticket-message'),
        messageCharCount: document.getElementById('message-char-count'),
        productField: document.getElementById('product-field'),
        orderField: document.getElementById('order-field'),
        createTicketMessage: document.getElementById('create-ticket-message'),
        submitTicketBtn: document.getElementById('submit-ticket-btn'),

        // Dialog
        ticketDialog: document.getElementById('ticket-detail-dialog'),
        dialogTicketTitle: document.getElementById('dialog-ticket-title'),
        dialogTicketId: document.getElementById('dialog-ticket-id'),
        dialogTicketStatus: document.getElementById('dialog-ticket-status'),
        dialogTicketCategory: document.getElementById('dialog-ticket-category'),
        dialogTicketDate: document.getElementById('dialog-ticket-date'),
        dialogTicketRelated: document.getElementById('dialog-ticket-related'),
        dialogMessages: document.getElementById('dialog-messages'),
        replyForm: document.getElementById('reply-form'),
        replyMessage: document.getElementById('reply-message'),
        replyFeedback: document.getElementById('reply-feedback'),
        dialogClose: document.querySelector('.dialog-close'),
        authRequiredCard: document.getElementById('support-auth-required'),
        supportWorkspace: document.getElementById('support-workspace'),
        myTicketsUnreadBadge: document.getElementById('my-tickets-unread-badge')
    };

    // ============================================
    // UTILITIES
    // ============================================
    function formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('en-NP', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    function getStatusBadgeClass(status) {
        const classes = {
            'OPEN': 'status-open',
            'IN_PROGRESS': 'status-in-progress',
            'RESOLVED': 'status-resolved',
            'CLOSED': 'status-closed'
        };
        return classes[status] || 'status-open';
    }

    function getCategoryLabel(category) {
        const labels = {
            'PRODUCT_COMPLAINT': 'Product Complaint',
            'PRODUCT_FEEDBACK': 'Product Feedback',
            'ORDER_ISSUE': 'Order Issue',
            'GENERAL_QUERY': 'General Query'
        };
        return labels[category] || category;
    }

    function showMessage(element, message, type = 'error') {
        element.textContent = message;
        element.className = 'form-message ' + type;
        element.hidden = false;
    }

    function hideMessage(element) {
        element.hidden = true;
        element.className = 'form-message';
    }

    function setButtonLoading(button, loading) {
        const btnText = button.querySelector('.btn-text');
        const btnLoading = button.querySelector('.btn-loading');
        if (btnText && btnLoading) {
            btnText.hidden = loading;
            btnLoading.hidden = !loading;
        }
        button.disabled = loading;
    }

    // ============================================
    // API CALLS
    // ============================================
    async function checkCustomerAuth() {
        try {
            const response = await fetch(`${API_BASE_URL}/auth/me`, {
                method: 'GET',
                credentials: 'include'
            });
            if (!response.ok) return false;
            const result = await response.json();
            return Boolean(result.success && result.data && result.data.role === 'CUSTOMER');
        } catch {
            return false;
        }
    }

    async function fetchMyTickets(silent = false) {
        if (!silent) {
            elements.ticketsLoading.hidden = false;
            elements.ticketsEmpty.hidden = true;
            elements.ticketsList.hidden = true;
            elements.ticketsError.hidden = true;
        }

        try {
            const response = await fetch(`${API_BASE_URL}/support/tickets`, {
                credentials: 'include'
            });
            const data = await response.json();

            if (data.success) {
                state.tickets = data.data || [];
                renderTicketsList();
                updateUnreadBadge();
            } else {
                throw new Error(data.message || 'Failed to load tickets');
            }
        } catch (error) {
            console.error('Fetch tickets error:', error);
            if (!silent) {
                elements.ticketsLoading.hidden = true;
                elements.ticketsErrorMessage.textContent = error.message;
                elements.ticketsError.hidden = false;
            }
        }
    }

    async function fetchTicketDetail(ticketId, preserveScroll = false) {
        try {
            const response = await fetch(`${API_BASE_URL}/support/tickets/${encodeURIComponent(ticketId)}`, {
                credentials: 'include'
            });
            const data = await response.json();

            if (data.success) {
                const previousCount = state.currentTicket?.messages?.length || 0;
                state.currentTicket = data.data;

                // Clear unread count locally for this ticket once opened
                const listed = state.tickets.find(t => t.ticketId === ticketId);
                if (listed && listed.unreadCount > 0) {
                    listed.unreadCount = 0;
                    renderTicketsList();
                    updateUnreadBadge();
                }

                openTicketDialog(data.data, preserveScroll && previousCount === data.data.messages.length);
            } else {
                throw new Error(data.message || 'Failed to load ticket');
            }
        } catch (error) {
            console.error('Fetch ticket detail error:', error);
            if (elements.replyFeedback) {
                showMessage(elements.replyFeedback, error.message);
            }
        }
    }

    async function createTicket(formData) {
        try {
            const response = await fetch(`${API_BASE_URL}/support/tickets`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(formData)
            });
            const data = await response.json();

            if (data.success) {
                return { success: true, data: data.data };
            } else {
                return { success: false, message: data.message };
            }
        } catch (error) {
            console.error('Create ticket error:', error);
            return { success: false, message: 'Network error. Please try again.' };
        }
    }

    async function sendReply(ticketId, message) {
        try {
            const response = await fetch(`${API_BASE_URL}/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ message })
            });
            const data = await response.json();

            if (data.success) {
                return { success: true, data: data.data };
            } else {
                return { success: false, message: data.message };
            }
        } catch (error) {
            console.error('Send reply error:', error);
            return { success: false, message: 'Network error. Please try again.' };
        }
    }

    async function fetchProductsAndOrders() {
        try {
            const [productsRes, ordersRes] = await Promise.all([
                fetch(`${API_BASE_URL}/products?limit=100`, { credentials: 'include' }),
                fetch(`${API_BASE_URL}/orders`, { credentials: 'include' })
            ]);

            const [productsData, ordersData] = await Promise.all([
                productsRes.json(),
                ordersRes.json()
            ]);

            if (productsData.success) {
                state.products = productsData.data;
                populateProductSelect();
            }

            if (ordersData.success) {
                state.orders = ordersData.data;
                populateOrderSelect();
            }
        } catch (error) {
            console.error('Fetch products/orders error:', error);
        }
    }

    // ============================================
    // RENDER FUNCTIONS
    // ============================================
    function updateUnreadBadge() {
        if (!elements.myTicketsUnreadBadge) return;
        const totalUnread = state.tickets.reduce((sum, t) => sum + (t.unreadCount || 0), 0);
        elements.myTicketsUnreadBadge.textContent = totalUnread;
        elements.myTicketsUnreadBadge.hidden = totalUnread === 0;
    }

    function renderTicketsList() {
        elements.ticketsLoading.hidden = true;

        if (state.tickets.length === 0) {
            elements.ticketsEmpty.hidden = false;
            elements.ticketsList.hidden = true;
            return;
        }

        elements.ticketsEmpty.hidden = true;
        elements.ticketsList.hidden = false;

        elements.ticketsList.innerHTML = state.tickets.map(ticket => `
            <article class="ticket-card${ticket.unreadCount > 0 ? ' has-unread' : ''}" data-ticket-id="${ticket.ticketId}">
                <div class="ticket-header">
                    <div class="ticket-main">
                        <h3 class="ticket-subject">
                            ${escapeHtml(ticket.subject)}
                            ${ticket.unreadCount > 0 ? `<span class="unread-badge">${ticket.unreadCount} new</span>` : ''}
                        </h3>
                        <div class="ticket-meta-row">
                            <span class="ticket-id">${ticket.ticketId}</span>
                            <span class="status-badge ${getStatusBadgeClass(ticket.status)}">${ticket.status.replace('_', ' ')}</span>
                            <span class="ticket-category">${getCategoryLabel(ticket.category)}</span>
                        </div>
                    </div>
                    <time class="ticket-date" datetime="${ticket.createdAt}">${formatDate(ticket.createdAt)}</time>
                </div>

                ${ticket.product ? `
                    <div class="ticket-related">
                        <span class="related-label">Product:</span>
                        <span class="related-value">${escapeHtml(ticket.product.name)}</span>
                    </div>
                ` : ''}

                ${ticket.order ? `
                    <div class="ticket-related">
                        <span class="related-label">Order:</span>
                        <span class="related-value">${ticket.order.orderNumber}</span>
                    </div>
                ` : ''}

                ${ticket.lastMessage ? `
                    <div class="ticket-preview">
                        <span class="preview-label">${ticket.lastMessage.isAdmin ? 'Support' : 'You'}:</span>
                        <span class="preview-text">${escapeHtml(ticket.lastMessage.message.substring(0, 120))}${ticket.lastMessage.message.length > 120 ? '...' : ''}</span>
                    </div>
                ` : ''}

                <div class="ticket-actions">
                    <button type="button" class="btn-view-ticket" data-ticket-id="${ticket.ticketId}">
                        View Details
                    </button>
                </div>
            </article>
        `).join('');

        // Add click handlers
        elements.ticketsList.querySelectorAll('.btn-view-ticket').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const ticketId = btn.dataset.ticketId;
                fetchTicketDetail(ticketId);
            });
        });

        // Also allow clicking the card
        elements.ticketsList.querySelectorAll('.ticket-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (!e.target.closest('.btn-view-ticket')) {
                    const ticketId = card.dataset.ticketId;
                    fetchTicketDetail(ticketId);
                }
            });
        });
    }

    function openTicketDialog(ticket, preserveScroll = false) {
        elements.dialogTicketTitle.textContent = ticket.subject;
        elements.dialogTicketId.textContent = ticket.ticketId;
        elements.dialogTicketStatus.textContent = ticket.status.replace('_', ' ');
        elements.dialogTicketStatus.className = 'status-badge ' + getStatusBadgeClass(ticket.status);
        elements.dialogTicketCategory.textContent = getCategoryLabel(ticket.category);
        elements.dialogTicketDate.textContent = formatDate(ticket.createdAt);

        if (elements.dialogTicketRelated) {
            const parts = [];
            if (ticket.product?.name) parts.push(`Product: ${ticket.product.name}`);
            if (ticket.order?.orderNumber) parts.push(`Order: ${ticket.order.orderNumber}`);
            elements.dialogTicketRelated.textContent = parts.length ? parts.join(' | ') : '—';
        }

        if (elements.replyFeedback) {
            hideMessage(elements.replyFeedback);
        }

        // Render messages
        elements.dialogMessages.innerHTML = ticket.messages.map(msg => `
            <div class="message ${msg.isAdmin ? 'message-admin' : 'message-customer'}">
                <div class="message-header">
                    <span class="message-sender">${msg.isAdmin ? 'Support Team' : 'You'}</span>
                    <time class="message-time" datetime="${msg.createdAt}">${formatDate(msg.createdAt)}</time>
                </div>
                <div class="message-content">${escapeHtml(msg.message).replace(/\n/g, '<br>')}</div>
            </div>
        `).join('');

        // Show reply form if ticket is not closed
        if (ticket.status !== 'CLOSED') {
            elements.replyForm.hidden = false;
        } else {
            elements.replyForm.hidden = true;
        }

        if (!preserveScroll) {
            elements.dialogMessages.scrollTop = elements.dialogMessages.scrollHeight;
        }

        if (!elements.ticketDialog.open) {
            elements.replyMessage.value = '';
            elements.ticketDialog.showModal();
            startDialogPolling(ticket.ticketId);
        }
    }

    function startDialogPolling(ticketId) {
        stopDialogPolling();
        state.dialogPollTimer = setInterval(() => {
            if (elements.ticketDialog.open && state.currentTicket?.ticketId === ticketId && !document.hidden) {
                fetchTicketDetail(ticketId, true);
            }
        }, DIALOG_POLL_INTERVAL_MS);
    }

    function stopDialogPolling() {
        if (state.dialogPollTimer) {
            clearInterval(state.dialogPollTimer);
            state.dialogPollTimer = null;
        }
    }

    function closeTicketDialog() {
        stopDialogPolling();
        elements.ticketDialog.close();
        state.currentTicket = null;
    }

    function populateProductSelect() {
        if (!elements.ticketProduct) return;
        elements.ticketProduct.innerHTML = '<option value="">None (optional)</option>' +
            state.products.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
    }

    function populateOrderSelect() {
        if (!elements.ticketOrder) return;
        elements.ticketOrder.innerHTML = '<option value="">None (optional)</option>' +
            state.orders.map(o => `<option value="${o.id}">${o.orderNumber} - ${formatDate(o.createdAt)}</option>`).join('');
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // ============================================
    // TAB HANDLING
    // ============================================
    function switchTab(tabName) {
        const isMyTickets = tabName === 'my-tickets';

        elements.tabMyTickets.classList.toggle('active', isMyTickets);
        elements.tabCreateTicket.classList.toggle('active', !isMyTickets);
        elements.tabMyTickets.setAttribute('aria-selected', isMyTickets);
        elements.tabCreateTicket.setAttribute('aria-selected', !isMyTickets);
        elements.panelMyTickets.classList.toggle('active', isMyTickets);
        elements.panelMyTickets.hidden = !isMyTickets;
        elements.panelCreateTicket.classList.toggle('active', !isMyTickets);
        elements.panelCreateTicket.hidden = isMyTickets;

        if (isMyTickets) {
            fetchMyTickets();
        }
    }

    // ============================================
    // EVENT HANDLERS
    // ============================================
    function initEventListeners() {
        // Tab switching
        elements.tabMyTickets.addEventListener('click', () => switchTab('my-tickets'));
        elements.tabCreateTicket.addEventListener('click', () => switchTab('create-ticket'));

        // Create first ticket button
        elements.createFirstTicketBtn.addEventListener('click', () => switchTab('create-ticket'));

        // Retry button
        elements.retryTicketsBtn.addEventListener('click', fetchMyTickets);

        // Category change - show/hide product/order fields
        elements.ticketCategory.addEventListener('change', () => {
            const category = elements.ticketCategory.value;
            const showProduct = category === 'PRODUCT_COMPLAINT' || category === 'PRODUCT_FEEDBACK';
            const showOrder = category === 'ORDER_ISSUE';
            elements.productField.hidden = !showProduct;
            elements.orderField.hidden = !showOrder;
            if (!showProduct && elements.ticketProduct) elements.ticketProduct.value = '';
            if (!showOrder && elements.ticketOrder) elements.ticketOrder.value = '';
        });

        // Character count
        elements.ticketMessage.addEventListener('input', () => {
            const count = elements.ticketMessage.value.length;
            elements.messageCharCount.textContent = count;
        });

        // Create ticket form submit
        elements.createTicketForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            hideMessage(elements.createTicketMessage);

            const formData = {
                subject: elements.ticketSubject.value.trim(),
                category: elements.ticketCategory.value,
                message: elements.ticketMessage.value.trim(),
                productId: elements.ticketProduct.value || null,
                orderId: elements.ticketOrder.value || null
            };

            // Validation
            if (!formData.subject || !formData.category || !formData.message) {
                showMessage(elements.createTicketMessage, 'Please fill in all required fields.');
                return;
            }

            setButtonLoading(elements.submitTicketBtn, true);

            const result = await createTicket(formData);

            if (result.success) {
                showMessage(elements.createTicketMessage, 'Ticket created successfully! Redirecting...', 'success');
                elements.createTicketForm.reset();
                elements.messageCharCount.textContent = '0';

                setTimeout(() => {
                    switchTab('my-tickets');
                    hideMessage(elements.createTicketMessage);
                }, 1500);
            } else {
                showMessage(elements.createTicketMessage, result.message);
            }

            setButtonLoading(elements.submitTicketBtn, false);
        });

        // Reply form submit
        elements.replyForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (elements.replyFeedback) hideMessage(elements.replyFeedback);

            const message = elements.replyMessage.value.trim();
            if (!message || !state.currentTicket) return;

            const submitBtn = elements.replyForm.querySelector('button[type="submit"]');
            const originalText = submitBtn.textContent;
            submitBtn.disabled = true;
            submitBtn.textContent = 'Sending...';

            const result = await sendReply(state.currentTicket.ticketId, message);

            if (result.success) {
                elements.replyMessage.value = '';
                // Refresh ticket detail & ticket list
                await Promise.all([
                    fetchTicketDetail(state.currentTicket.ticketId),
                    fetchMyTickets(true)
                ]);
            } else if (elements.replyFeedback) {
                showMessage(elements.replyFeedback, result.message || 'Unable to send reply.');
            }

            submitBtn.disabled = false;
            submitBtn.textContent = originalText;
        });

        // Dialog close
        elements.dialogClose.addEventListener('click', closeTicketDialog);
        elements.ticketDialog.addEventListener('click', (e) => {
            if (e.target === elements.ticketDialog) {
                closeTicketDialog();
            }
        });

        // Close on Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && elements.ticketDialog.open) {
                closeTicketDialog();
            }
        });
    }

    // ============================================
    // INITIALIZATION
    // ============================================
    async function init() {
        state.isAuthenticated = await checkCustomerAuth();

        if (!state.isAuthenticated) {
            if (elements.authRequiredCard) elements.authRequiredCard.hidden = false;
            if (elements.supportWorkspace) elements.supportWorkspace.hidden = true;
            return;
        }

        if (elements.authRequiredCard) elements.authRequiredCard.hidden = true;
        if (elements.supportWorkspace) elements.supportWorkspace.hidden = false;

        initEventListeners();

        // Check if we should open create ticket tab (from URL hash)
        if (window.location.hash === '#create-ticket') {
            switchTab('create-ticket');
        } else {
            switchTab('my-tickets');
        }

        // Fetch products and orders for dropdowns
        await fetchProductsAndOrders();

        // Poll ticket list in background for new admin replies
        state.listPollTimer = setInterval(() => {
            if (!document.hidden && elements.panelMyTickets.classList.contains('active')) {
                fetchMyTickets(true);
            }
        }, LIST_POLL_INTERVAL_MS);
    }

    // Start when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();