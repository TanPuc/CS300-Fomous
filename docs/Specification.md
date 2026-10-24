# GDGoC-HCMUS WebApp - Technical & Workflow Specification

## 1. Tech Stack Overview

- **Design:** Figma / Material Design 3
- **Frontend:**
- **Backend:**
- **Database:**
- **DevOps:**

## 2. Naming Conventions

### 2.1. TypeScript

- **Variables & Functions:** `camelCase` (e.g., `getUserData`, `isLoggedIn`).
- **Boolean Variables:** Prefix with `is`, `has`, or `should` (e.g., `hasCertificate`, `isValid`).
- **Constants:** `UPPER_SNAKE_CASE` (e.g., `USER_THRESHOLD`, `API_BASE_URL`).

### 2.2. Frontend (React/Next)

- **Components & Files:** `PascalCase` for React components and their filenames (e.g., `EventCard.tsx`, `UserProfile.tsx`).
- **Hooks:** Prefix custom hooks with `use` and use `camelCase` (e.g., `useAuth`, `useCart`).
- **Props & State:** `camelCase` for props and state variables.
<!-- 
### 2.3. Backend (NestJS)

- **File Naming:** Follow the NestJS standard of `kebab-case` with the element type (e.g., `user.controller.ts`, `event.service.ts`).
- **Classes:** `PascalCase` for controllers, services, entities, and DTOs (e.g., `EventController`, `CreateUserDto`).
- **Methods:** `camelCase` (e.g., `findAll()`, `findById()`).
- **CORS & Cookie**: Backend (NestJS) phải cấu hình cors: { credentials: true, origin: 'http://localhost:5173' } và cài đặt cookie-parser để có thể nhận và gửi HTTP-Only Cookie giao tiếp với Frontend. -->

## 3. GitHub Workflow & Standards

### 3.1. Branch Naming Convention

Strictly follow Git Flow. Never push directly to `main` or `develop`.

- **Format:** `<branch>/<type>/<short-description>`
- **Branches**:
    - `frontend`
    - `backend`
    - `uiux`
- **Types:**
    - `feature/`: New features
    - `fix/`: Bug fixes
    - `hotfix/`: Urgent production fixes
    - `docs/`: Documentation updates
- **Examples:**
    - `backend/feature/google-oauth-login`
    - `frontend/fix/header-alignment`

### 3.2. Git Commit Template

Commits must be clear to enable automated changelog generation.

- **Format:** `<type>(<scope>): <subject>`
- **Types:** `feat`, `fix`, `refactor`, `style`, `chore, `docs`, `merge`.
- **Examples:**
    - `feat(auth): add Google OAuth SSO integration`
    - `fix(ui): resolve button alignment issue on mobile`
    - `chore(db): configure PostgreSQL connection in NestJS`

### 3.3. Pull Request (PR) Template

- Follow the given Template in pull_request_template.md

## 4. API & Database Standards

### 4.1. RESTful API Design

- **Resource Naming:** Use plural nouns for endpoints (e.g., `/api/users`, `/api/events`).
- **HTTP Methods:** Use standard methods strictly for their purpose:
    - `GET` (Retrieve data)
    - `POST` (Create new records)
    - `PUT/PATCH` (Update records)
    - `DELETE` (Remove records)
- **Documentation:** Every API endpoint must be documented using Swagger decorators in NestJS (`@ApiTags`, `@ApiOperation`, `@ApiResponse`) before merging.
- **Payload & Response:** Standardize the JSON response format (e.g., `{ data: ..., meta: ..., message: ... }`).

### 4.2. PostgreSQL Database Standards

- **Tables:** `snake_case`, plural, and descriptive (e.g., `users`, `events`, `event_registrations`, `merch_orders`).
- **Columns:** `snake_case` (e.g., `first_name`, `created_at`, `is_active`).
- **Primary Keys:** Use `UUID` or Auto-incrementing `id` (`INT`/`BIGINT`).
- **Foreign Keys:** Name them clearly referencing the parent table (e.g., `user_id`, `event_id`).
- **Code Mapping:** Ensure your ORM maps the database `snake_case` columns to `camelCase` properties in your TypeScript classes (e.g., `created_at` in DB becomes `createdAt` in TS).
- **Migrations:** All schema changes MUST be done via migration scripts, never by manually altering the database tables directly.

## 5. Design Standards (UI/UX)

- **System:** All interfaces must strictly adhere to Google Material Design 3 (M3) principles.
- **Approval:** Every screen, component, or user flow must be reviewed and approved by the Design Lead before development begins.
