const app = document.querySelector("#app");
const tokenKey = "vertex_ticket_token";

let token = localStorage.getItem(tokenKey);
let state = {
  user: null,
  users: [],
  tickets: [],
  selectedTicketId: null,
  selectedTicket: null,
  comments: [],
  filters: { status: "", priority: "", assigneeId: "" },
  error: "",
  authMode: "login",
};

const priorityClass = {
  Low: "priority-low",
  Medium: "priority-medium",
  High: "priority-high",
};

const statusClass = {
  Open: "status-open",
  "In Progress": "status-in-progress",
  Done: "status-done",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }
  return data;
}

function setError(error) {
  state.error = error ? error.message || String(error) : "";
  render();
}

function authView() {
  const isSignup = state.authMode === "signup";
  app.innerHTML = `
    <section class="auth-shell">
      <div class="auth-card">
        <h1>Vertex Ticket System</h1>
        <p class="muted">${isSignup ? "Create an account to start managing tickets." : "Log in to manage tickets."}</p>
        ${state.error ? `<div class="error">${escapeHtml(state.error)}</div>` : ""}
        <form id="auth-form" class="form-grid">
          ${isSignup ? `
            <div>
              <label for="name">Name</label>
              <input id="name" name="name" required />
            </div>
          ` : ""}
          <div>
            <label for="email">Email</label>
            <input id="email" name="email" type="email" required />
          </div>
          <div>
            <label for="password">Password</label>
            <input id="password" name="password" type="password" minlength="6" required />
          </div>
          <button type="submit">${isSignup ? "Sign up" : "Log in"}</button>
          <button type="button" class="link-button" id="switch-auth">
            ${isSignup ? "Already have an account? Log in" : "Need an account? Sign up"}
          </button>
        </form>
      </div>
    </section>
  `;

  document.querySelector("#switch-auth").addEventListener("click", () => {
    state.authMode = isSignup ? "login" : "signup";
    state.error = "";
    render();
  });

  document.querySelector("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      email: form.get("email"),
      password: form.get("password"),
    };
    if (isSignup) payload.name = form.get("name");

    try {
      const data = await request(isSignup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      token = data.token;
      localStorage.setItem(tokenKey, token);
      state.user = data.user;
      state.error = "";
      await loadAppData();
    } catch (error) {
      setError(error);
    }
  });
}

function options(values, selected) {
  return values.map((value) => `<option value="${escapeHtml(value)}" ${selected === value ? "selected" : ""}>${escapeHtml(value)}</option>`).join("");
}

function userOptions(selected, includeBlank = false) {
  const blank = includeBlank ? `<option value="">Unassigned</option>` : "";
  return blank + state.users.map((user) => `
    <option value="${user.id}" ${String(selected || "") === String(user.id) ? "selected" : ""}>
      ${escapeHtml(user.name)}
    </option>
  `).join("");
}

function ticketItem(ticket) {
  const active = state.selectedTicketId === ticket.id ? "active" : "";
  return `
    <article class="ticket-item ${active}" data-ticket-id="${ticket.id}">
      <h3>${escapeHtml(ticket.title)}</h3>
      <div class="badges">
        <span class="badge ${priorityClass[ticket.priority]}">${escapeHtml(ticket.priority)}</span>
        <span class="badge ${statusClass[ticket.status]}">${escapeHtml(ticket.status)}</span>
      </div>
      <div class="meta">Assignee: ${escapeHtml(ticket.assigneeName || "Unassigned")} · Comments: ${ticket.commentCount}</div>
    </article>
  `;
}

function appView() {
  const selected = state.selectedTicket;
  app.innerHTML = `
    <section class="app-shell">
      <header class="topbar">
        <div>
          <h1>Ticket Management</h1>
          <span>Signed in as ${escapeHtml(state.user.name)}</span>
        </div>
        <button class="secondary" id="logout">Log out</button>
      </header>

      <div class="layout">
        <aside class="panel">
          <h2>Create Ticket</h2>
          ${state.error ? `<div class="error">${escapeHtml(state.error)}</div>` : ""}
          <form id="ticket-form" class="form-grid">
            <div>
              <label for="title">Title</label>
              <input id="title" name="title" required />
            </div>
            <div>
              <label for="description">Description</label>
              <textarea id="description" name="description" required></textarea>
            </div>
            <div class="row">
              <div>
                <label for="priority">Priority</label>
                <select id="priority" name="priority">${options(["Low", "Medium", "High"], "Medium")}</select>
              </div>
              <div>
                <label for="status">Status</label>
                <select id="status" name="status">${options(["Open", "In Progress", "Done"], "Open")}</select>
              </div>
            </div>
            <div>
              <label for="assigneeId">Assignee</label>
              <select id="assigneeId" name="assigneeId">${userOptions(state.user.id, true)}</select>
            </div>
            <button type="submit">Create ticket</button>
          </form>
        </aside>

        <section class="panel">
          <h2>Tickets</h2>
          <div class="filters">
            <div>
              <label for="filter-status">Status</label>
              <select id="filter-status">
                <option value="">All statuses</option>
                ${options(["Open", "In Progress", "Done"], state.filters.status)}
              </select>
            </div>
            <div>
              <label for="filter-priority">Priority</label>
              <select id="filter-priority">
                <option value="">All priorities</option>
                ${options(["Low", "Medium", "High"], state.filters.priority)}
              </select>
            </div>
            <div>
              <label for="filter-assignee">Assignee</label>
              <select id="filter-assignee">
                <option value="">All assignees</option>
                ${userOptions(state.filters.assigneeId)}
              </select>
            </div>
            <div>
              <label>&nbsp;</label>
              <button class="secondary" id="clear-filters">Clear filters</button>
            </div>
          </div>

          <div class="ticket-list">
            ${state.tickets.length ? state.tickets.map(ticketItem).join("") : `<div class="empty">No tickets found.</div>`}
          </div>

          <div class="detail-grid" id="ticket-detail">
            ${selected ? detailView(selected) : `<div class="empty">Select a ticket to view details.</div>`}
          </div>
        </section>
      </div>
    </section>
  `;

  wireAppEvents();
}

function detailView(ticket) {
  return `
    <hr />
    <section>
      <h2>${escapeHtml(ticket.title)}</h2>
      <div class="badges">
        <span class="badge ${priorityClass[ticket.priority]}">${escapeHtml(ticket.priority)}</span>
        <span class="badge ${statusClass[ticket.status]}">${escapeHtml(ticket.status)}</span>
      </div>
      <p class="meta">Created by ${escapeHtml(ticket.createdByName)} · Assigned to ${escapeHtml(ticket.assigneeName || "Unassigned")}</p>
      <div class="description">${escapeHtml(ticket.description)}</div>
    </section>

    <section>
      <h3>Edit Ticket</h3>
      <form id="edit-form" class="form-grid">
        <div class="row">
          <div>
            <label for="edit-priority">Priority</label>
            <select id="edit-priority" name="priority">${options(["Low", "Medium", "High"], ticket.priority)}</select>
          </div>
          <div>
            <label for="edit-status">Status</label>
            <select id="edit-status" name="status">${options(["Open", "In Progress", "Done"], ticket.status)}</select>
          </div>
        </div>
        <div>
          <label for="edit-assignee">Assignee</label>
          <select id="edit-assignee" name="assigneeId">${userOptions(ticket.assigneeId, true)}</select>
        </div>
        <button type="submit">Save changes</button>
      </form>
    </section>

    <section>
      <h3>Comments</h3>
      <div class="comments">
        ${state.comments.length ? state.comments.map((comment) => `
          <article class="comment">
            <strong>${escapeHtml(comment.userName)}</strong>
            <span class="meta">${escapeHtml(new Date(comment.createdAt).toLocaleString())}</span>
            <p>${escapeHtml(comment.body)}</p>
          </article>
        `).join("") : `<div class="empty">No comments yet.</div>`}
      </div>
      <form id="comment-form" class="form-grid">
        <div>
          <label for="comment">Add comment</label>
          <textarea id="comment" name="body" required></textarea>
        </div>
        <button type="submit">Add comment</button>
      </form>
    </section>
  `;
}

function wireAppEvents() {
  document.querySelector("#logout").addEventListener("click", () => {
    token = "";
    localStorage.removeItem(tokenKey);
    state = { ...state, user: null, tickets: [], selectedTicket: null, selectedTicketId: null, comments: [], error: "" };
    render();
  });

  document.querySelector("#ticket-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await request("/api/tickets", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(form.entries())),
      });
      state.selectedTicketId = data.ticket.id;
      await loadTickets();
      await loadTicketDetails(data.ticket.id);
      state.error = "";
      render();
    } catch (error) {
      setError(error);
    }
  });

  document.querySelectorAll(".ticket-item").forEach((item) => {
    item.addEventListener("click", async () => {
      const id = Number(item.dataset.ticketId);
      state.selectedTicketId = id;
      await loadTicketDetails(id);
      render();
    });
  });

  ["status", "priority", "assignee"].forEach((filter) => {
    document.querySelector(`#filter-${filter}`).addEventListener("change", async (event) => {
      const key = filter === "assignee" ? "assigneeId" : filter;
      state.filters[key] = event.target.value;
      await loadTickets();
      render();
    });
  });

  document.querySelector("#clear-filters").addEventListener("click", async () => {
    state.filters = { status: "", priority: "", assigneeId: "" };
    await loadTickets();
    render();
  });

  const editForm = document.querySelector("#edit-form");
  if (editForm) {
    editForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      try {
        await request(`/api/tickets/${state.selectedTicketId}`, {
          method: "PATCH",
          body: JSON.stringify(Object.fromEntries(form.entries())),
        });
        await loadTickets();
        await loadTicketDetails(state.selectedTicketId);
        render();
      } catch (error) {
        setError(error);
      }
    });
  }

  const commentForm = document.querySelector("#comment-form");
  if (commentForm) {
    commentForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      try {
        await request(`/api/tickets/${state.selectedTicketId}/comments`, {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(form.entries())),
        });
        await loadTickets();
        await loadTicketDetails(state.selectedTicketId);
        render();
      } catch (error) {
        setError(error);
      }
    });
  }
}

async function loadUsers() {
  const data = await request("/api/users");
  state.users = data.users;
}

async function loadTickets() {
  const query = new URLSearchParams();
  Object.entries(state.filters).forEach(([key, value]) => {
    if (value) query.set(key, value);
  });
  const data = await request(`/api/tickets?${query.toString()}`);
  state.tickets = data.tickets;
}

async function loadTicketDetails(id) {
  const data = await request(`/api/tickets/${id}`);
  state.selectedTicket = data.ticket;
  state.comments = data.comments;
}

async function loadAppData() {
  try {
    const me = await request("/api/me");
    state.user = me.user;
    await loadUsers();
    await loadTickets();
    if (state.selectedTicketId) {
      await loadTicketDetails(state.selectedTicketId);
    }
    render();
  } catch {
    token = "";
    localStorage.removeItem(tokenKey);
    state.user = null;
    render();
  }
}

function render() {
  if (!state.user) {
    authView();
    return;
  }
  appView();
}

loadAppData();
