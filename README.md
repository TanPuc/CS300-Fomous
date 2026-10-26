# CS300-Fomous

Within `src/`:

`app/`: contains the Next.js App Router pages, layouts, loading and error
states, route handlers, and other route-specific files.

`components/`: contains reusable UI components.

`lib/`: contains shared utilities and application libraries, like database
clients, validation schemas, authentication helpers, constants, and shared
types. This is shared between frontend and backend.

`server/`: contains server-only application code, like services and business logic. Must never be imported by client components or exposed directly to the browser.

### Note:
- Docker configurations belong at the project root.

- Please follow this scaffold as you add your code to the repository. FB scraping and AI extraction may later evolve to be worker jobs. The worker will then be put outside of `src/`, and communicate with each other via a queue broker, such as Redis for example. We will not start a worker inside a Nextjs route handler because a route handler is designed to handle a short-lived HTTP request, while a worker is designed to run continuously in the background.



