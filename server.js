const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "change-this-secret-before-production";
const DATA_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DATA_DIR, "tickets.db");
const PUBLIC_DIR = path.join(__dirname, "public");

const PRIORITIES = new Set(["Low", "Medium", "High"]);
const STATUSES = new Set(["Open", "In Progress", "Done"]);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High')),
    status TEXT NOT NULL CHECK (status IN ('Open', 'In Progress', 'Done')),
    assignee_id INTEGER,
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

function json(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function notFound(res) {
  json(res, 404, { error: "Route not found" });
}

function badRequest(res, message) {
  json(res, 400, { error: message });
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 100000, 32, "sha256").toString("hex");
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const { hash } = hashPassword(password, salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(expectedHash, "hex"));
}

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

function signToken(user) {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify({
    sub: user.id,
    name: user.name,
    email: user.email,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
  }));
  const signature = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

function parseToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${payload}`).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
  return data;
}

function currentUser(req) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const payload = parseToken(token);
  if (!payload) return null;
  return db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?").get(payload.sub) || null;
}

function requireUser(req, res) {
  const user = currentUser(req);
  if (!user) {
    json(res, 401, { error: "Authentication required" });
    return null;
  }
  return user;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.created_at,
  };
}

function ticketSelectSql(whereClause = "") {
  return `
    SELECT
      t.id,
      t.title,
      t.description,
      t.priority,
      t.status,
      t.assignee_id AS assigneeId,
      assignee.name AS assigneeName,
      t.created_by AS createdBy,
      creator.name AS createdByName,
      t.created_at AS createdAt,
      t.updated_at AS updatedAt,
      COUNT(c.id) AS commentCount
    FROM tickets t
    LEFT JOIN users assignee ON assignee.id = t.assignee_id
    LEFT JOIN users creator ON creator.id = t.created_by
    LEFT JOIN comments c ON c.ticket_id = t.id
    ${whereClause}
    GROUP BY t.id
  `;
}

function getTicket(id) {
  return db.prepare(`${ticketSelectSql("WHERE t.id = ?")}`).get(id);
}

function validateTicketInput(body, partial = false) {
  const errors = [];
  const result = {};

  if (!partial || "title" in body) {
    result.title = String(body.title || "").trim();
    if (!result.title) errors.push("Title is required");
  }
  if (!partial || "description" in body) {
    result.description = String(body.description || "").trim();
    if (!result.description) errors.push("Description is required");
  }
  if (!partial || "priority" in body) {
    result.priority = String(body.priority || "").trim();
    if (!PRIORITIES.has(result.priority)) errors.push("Priority must be Low, Medium, or High");
  }
  if (!partial || "status" in body) {
    result.status = String(body.status || "").trim();
    if (!STATUSES.has(result.status)) errors.push("Status must be Open, In Progress, or Done");
  }
  if (!partial || "assigneeId" in body) {
    result.assigneeId = body.assigneeId === "" || body.assigneeId == null ? null : Number(body.assigneeId);
    if (result.assigneeId !== null && !Number.isInteger(result.assigneeId)) {
      errors.push("Assignee must be a valid user");
    } else if (result.assigneeId !== null) {
      const user = db.prepare("SELECT id FROM users WHERE id = ?").get(result.assigneeId);
      if (!user) errors.push("Assignee must be an existing user");
    }
  }

  return { errors, result };
}

async function handleApi(req, res, pathname, searchParams) {
  if (req.method === "POST" && pathname === "/api/auth/signup") {
    const body = await readBody(req);
    const name = String(body.name || "").trim();
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");

    if (!name) return badRequest(res, "Name is required");
    if (!email || !email.includes("@")) return badRequest(res, "A valid email is required");
    if (password.length < 6) return badRequest(res, "Password must be at least 6 characters");

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) return json(res, 409, { error: "Email is already registered" });

    const { salt, hash } = hashPassword(password);
    const info = db.prepare(`
      INSERT INTO users (name, email, password_hash, password_salt)
      VALUES (?, ?, ?, ?)
    `).run(name, email, hash, salt);
    const user = db.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?").get(info.lastInsertRowid);
    return json(res, 201, { user: publicUser(user), token: signToken(user) });
  }

  if (req.method === "POST" && pathname === "/api/auth/login") {
    const body = await readBody(req);
    const email = normalizeEmail(body.email);
    const password = String(body.password || "");
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
      return json(res, 401, { error: "Invalid email or password" });
    }
    return json(res, 200, { user: publicUser(user), token: signToken(user) });
  }

  if (req.method === "GET" && pathname === "/api/me") {
    const user = requireUser(req, res);
    if (!user) return;
    return json(res, 200, { user: publicUser(user) });
  }

  if (req.method === "GET" && pathname === "/api/users") {
    const user = requireUser(req, res);
    if (!user) return;
    const users = db.prepare("SELECT id, name, email, created_at FROM users ORDER BY name").all().map(publicUser);
    return json(res, 200, { users });
  }

  if (req.method === "GET" && pathname === "/api/tickets") {
    const user = requireUser(req, res);
    if (!user) return;
    const filters = [];
    const params = [];
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");
    const assigneeId = searchParams.get("assigneeId");

    if (status) {
      if (!STATUSES.has(status)) return badRequest(res, "Invalid status filter");
      filters.push("t.status = ?");
      params.push(status);
    }
    if (priority) {
      if (!PRIORITIES.has(priority)) return badRequest(res, "Invalid priority filter");
      filters.push("t.priority = ?");
      params.push(priority);
    }
    if (assigneeId) {
      const parsed = Number(assigneeId);
      if (!Number.isInteger(parsed)) return badRequest(res, "Invalid assignee filter");
      filters.push("t.assignee_id = ?");
      params.push(parsed);
    }

    const where = filters.length ? `WHERE ${filters.join(" AND ")}` : "";
    const tickets = db.prepare(`${ticketSelectSql(where)} ORDER BY t.updated_at DESC, t.id DESC`).all(...params);
    return json(res, 200, { tickets });
  }

  if (req.method === "POST" && pathname === "/api/tickets") {
    const user = requireUser(req, res);
    if (!user) return;
    const body = await readBody(req);
    const { errors, result } = validateTicketInput(body);
    if (errors.length) return badRequest(res, errors.join(". "));

    const info = db.prepare(`
      INSERT INTO tickets (title, description, priority, status, assignee_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(result.title, result.description, result.priority, result.status, result.assigneeId, user.id);
    return json(res, 201, { ticket: getTicket(info.lastInsertRowid) });
  }

  const ticketMatch = pathname.match(/^\/api\/tickets\/(\d+)$/);
  if (ticketMatch && req.method === "GET") {
    const user = requireUser(req, res);
    if (!user) return;
    const ticket = getTicket(Number(ticketMatch[1]));
    if (!ticket) return json(res, 404, { error: "Ticket not found" });
    const comments = db.prepare(`
      SELECT c.id, c.body, c.created_at AS createdAt, c.user_id AS userId, u.name AS userName
      FROM comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.ticket_id = ?
      ORDER BY c.created_at ASC, c.id ASC
    `).all(ticket.id);
    return json(res, 200, { ticket, comments });
  }

  if (ticketMatch && req.method === "PATCH") {
    const user = requireUser(req, res);
    if (!user) return;
    const id = Number(ticketMatch[1]);
    const existing = getTicket(id);
    if (!existing) return json(res, 404, { error: "Ticket not found" });
    const body = await readBody(req);
    const { errors, result } = validateTicketInput(body, true);
    if (errors.length) return badRequest(res, errors.join(". "));

    const next = {
      title: "title" in result ? result.title : existing.title,
      description: "description" in result ? result.description : existing.description,
      priority: "priority" in result ? result.priority : existing.priority,
      status: "status" in result ? result.status : existing.status,
      assigneeId: "assigneeId" in result ? result.assigneeId : existing.assigneeId,
    };
    db.prepare(`
      UPDATE tickets
      SET title = ?, description = ?, priority = ?, status = ?, assignee_id = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(next.title, next.description, next.priority, next.status, next.assigneeId, id);
    return json(res, 200, { ticket: getTicket(id) });
  }

  const commentsMatch = pathname.match(/^\/api\/tickets\/(\d+)\/comments$/);
  if (commentsMatch && req.method === "POST") {
    const user = requireUser(req, res);
    if (!user) return;
    const ticketId = Number(commentsMatch[1]);
    const ticket = getTicket(ticketId);
    if (!ticket) return json(res, 404, { error: "Ticket not found" });
    const body = await readBody(req);
    const comment = String(body.body || "").trim();
    if (!comment) return badRequest(res, "Comment cannot be empty");
    db.prepare("INSERT INTO comments (ticket_id, user_id, body) VALUES (?, ?, ?)").run(ticketId, user.id, comment);
    db.prepare("UPDATE tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(ticketId);
    return json(res, 201, { ticket: getTicket(ticketId) });
  }

  return notFound(res);
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!fullPath.startsWith(PUBLIC_DIR)) return notFound(res);

  fs.readFile(fullPath, (error, content) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallbackContent) => {
        if (fallbackError) return notFound(res);
        res.writeHead(200, { "Content-Type": MIME_TYPES[".html"] });
        res.end(fallbackContent);
      });
      return;
    }
    const type = MIME_TYPES[path.extname(fullPath)] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url.pathname, url.searchParams);
      return;
    }
    serveStatic(req, res, url.pathname);
  } catch (error) {
    const statusCode = error.message === "Invalid JSON body" || error.message === "Request body too large" ? 400 : 500;
    json(res, statusCode, { error: error.message || "Unexpected server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Ticket system running at http://localhost:${PORT}`);
  console.log(`SQLite database: ${DB_PATH}`);
});
