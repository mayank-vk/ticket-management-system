# Ticket Management System - Design Document

## 1. Product Understanding

### Problem

Teams need a simple way to report, assign, track, and discuss work items or support issues. Without a ticket system, requests get lost in chat, status is unclear, and people do not know who owns each task.

### Users

- Team members who create tickets for bugs, tasks, or support requests.
- Assignees who update ticket status and priority.
- Managers or leads who filter tickets by status, priority, and owner.

## 2. Key Features

- User signup and login so only authenticated users can access the system.
- Ticket creation with title, description, priority, status, and assignee.
- Ticket list so users can scan all work items.
- Ticket detail view so users can read the full description and discussion.
- Edit priority, status, and assignee so work can move through the workflow.
- Comments so team members can discuss progress or ask follow-up questions.
- Filters by status, priority, and assignee so users can focus on relevant work.
- Validation and error handling so incorrect data is not stored.

## 3. Database Design

The MVP uses SQLite. SQLite is easy to run locally and still stores data in a real database file.

### `users`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `name` | Text | Required |
| `email` | Text | Required, unique |
| `password_hash` | Text | Required, stores hashed password |
| `password_salt` | Text | Required, used for password hashing |
| `created_at` | Text | Timestamp |

### `tickets`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `title` | Text | Required |
| `description` | Text | Required |
| `priority` | Text | Required: Low, Medium, High |
| `status` | Text | Required: Open, In Progress, Done |
| `assignee_id` | Integer | Optional foreign key to `users.id` |
| `created_by` | Integer | Required foreign key to `users.id` |
| `created_at` | Text | Timestamp |
| `updated_at` | Text | Timestamp |

### `comments`

| Field | Type | Notes |
| --- | --- | --- |
| `id` | Integer | Primary key |
| `ticket_id` | Integer | Required foreign key to `tickets.id` |
| `user_id` | Integer | Required foreign key to `users.id` |
| `body` | Text | Required |
| `created_at` | Text | Timestamp |

### Relationships

- One user can create many tickets.
- One user can be assigned many tickets.
- One ticket can have many comments.
- One user can write many comments.

## 4. API Design

All protected APIs require an `Authorization: Bearer <token>` header.

### Signup

`POST /api/auth/signup`

Request:

```json
{
  "name": "Maya",
  "email": "maya@example.com",
  "password": "secret123"
}
```

Response:

```json
{
  "user": {
    "id": 1,
    "name": "Maya",
    "email": "maya@example.com"
  },
  "token": "jwt-token"
}
```

### Login

`POST /api/auth/login`

Request:

```json
{
  "email": "maya@example.com",
  "password": "secret123"
}
```

Response:

```json
{
  "user": {
    "id": 1,
    "name": "Maya",
    "email": "maya@example.com"
  },
  "token": "jwt-token"
}
```

### List Users

`GET /api/users`

Response:

```json
{
  "users": [
    { "id": 1, "name": "Maya", "email": "maya@example.com" }
  ]
}
```

### Create Ticket

`POST /api/tickets`

Request:

```json
{
  "title": "Login button is not working",
  "description": "Clicking the login button does nothing.",
  "priority": "High",
  "status": "Open",
  "assigneeId": 1
}
```

Response:

```json
{
  "ticket": {
    "id": 1,
    "title": "Login button is not working",
    "priority": "High",
    "status": "Open",
    "assigneeId": 1
  }
}
```

### List Tickets

`GET /api/tickets`

Optional filters:

- `status=Open`
- `priority=High`
- `assigneeId=1`

Example:

`GET /api/tickets?status=Open&priority=High`

### View Ticket Details

`GET /api/tickets/:id`

Response:

```json
{
  "ticket": {
    "id": 1,
    "title": "Login button is not working",
    "description": "Clicking the login button does nothing.",
    "priority": "High",
    "status": "Open"
  },
  "comments": []
}
```

### Update Ticket

`PATCH /api/tickets/:id`

Request:

```json
{
  "priority": "Medium",
  "status": "In Progress",
  "assigneeId": 1
}
```

Response:

```json
{
  "ticket": {
    "id": 1,
    "priority": "Medium",
    "status": "In Progress"
  }
}
```

### Add Comment

`POST /api/tickets/:id/comments`

Request:

```json
{
  "body": "I am checking this now."
}
```

Response:

```json
{
  "ticket": {
    "id": 1,
    "commentCount": 1
  }
}
```

## 5. Authentication

- During signup, the backend validates name, email, and password.
- Passwords are never stored directly. They are hashed using PBKDF2 with a random salt.
- Login checks the password hash.
- The server returns a signed token after signup or login.
- The frontend stores the token in the browser and sends it in the `Authorization` header.
- Protected APIs reject requests without a valid token.

## 6. Basic UI Structure

- Login screen: email and password form.
- Signup screen: name, email, and password form.
- Main ticket screen:
  - Top bar with logged-in user and logout button.
  - Create ticket form.
  - Filter controls for status, priority, and assignee.
  - Ticket list.
  - Ticket detail panel with description, edit controls, comments, and comment form.

## 7. Edge Cases

- Invalid signup email returns an error.
- Duplicate signup email returns an error.
- Short password returns an error.
- Wrong login credentials return an error.
- Missing ticket title or description returns an error.
- Invalid priority or status returns an error.
- Invalid assignee returns an error.
- Unauthorized API requests return `401`.
- Opening a missing ticket returns `404`.
- Empty ticket list displays a clear empty state.
- Empty comments display a clear empty state.

## 8. Future Improvements

- Add delete ticket support.
- Add pagination and search.
- Add email notifications.
- Move token storage to secure HTTP-only cookies for production.
