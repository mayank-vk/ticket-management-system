# Vertex Ticket Management Assignment

This is a full-stack MVP for the assignment. It includes:

- User signup and login
- Ticket creation
- Ticket listing and details
- Status, priority, and assignee updates
- Comments
- Filters by status, priority, and assignee
- SQLite database storage
- Design document in Markdown

## Tech Stack

- Frontend: HTML, CSS, JavaScript
- Backend: Node.js HTTP server
- Database: SQLite using Node's built-in `node:sqlite`
- Authentication: signed token with hashed passwords

## Folder Structure

```text
.
├── docs/
│   └── DESIGN_DOCUMENT.md
├── public/
│   ├── app.js
│   ├── index.html
│   └── styles.css
├── server.js
├── package.json
├── .gitignore
└── README.md
```

## Requirements

Install Node.js version 24 or newer.

Check your version:

```bash
node --version
```

If `node` or `npm` is missing, install Node.js from:

https://nodejs.org/

## How to Run

Open a terminal in this folder:

```bash
cd C:\Users\mayan\Desktop\Vertex-assignment
```

Start the app:

```bash
node server.js
```

Then open this URL in your browser:

```text
http://localhost:3000
```

The SQLite database file is created automatically at:

```text
data/tickets.db
```

## Optional npm Commands

If npm is available on your machine, you can also run:

```bash
npm start
```

For development with auto-restart:

```bash
npm run dev
```

## How to Use the App

1. Sign up with a name, email, and password.
2. Create a ticket using the form on the left.
3. Select a ticket from the list to view details.
4. Change its status, priority, or assignee.
5. Add comments from the ticket detail section.
6. Use filters at the top of the ticket list.

## API Summary

Public APIs:

- `POST /api/auth/signup`
- `POST /api/auth/login`

Protected APIs:

- `GET /api/me`
- `GET /api/users`
- `GET /api/tickets`
- `POST /api/tickets`
- `GET /api/tickets/:id`
- `PATCH /api/tickets/:id`
- `POST /api/tickets/:id/comments`

Protected APIs require:

```text
Authorization: Bearer <token>
```

## Design Document

The design document is here:

```text
docs/DESIGN_DOCUMENT.md
```

You can submit this Markdown file directly or convert it to PDF using VS Code, Google Docs, or any Markdown-to-PDF tool.

## Submission

Submit either:

- A GitHub repository containing this folder, or
- A ZIP file of this folder

Include the design document and README in the submission.

Do not include generated runtime files such as `data/tickets.db` or `*.log` in the final submission. They are ignored by Git and will be recreated when the app runs.
