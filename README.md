# 0190 Social Finance Management

**A digital financial management platform for 0190 Social Club.**

0190 Social Finance Management is a web-based application designed to simplify the administration and tracking of member finances. It provides administrators with tools to manage memberships, contributions, fines, loans and financial reporting, while members can access their individual financial information through a dedicated portal.

The application is built using React, Vite and Supabase, with Netlify hosting the frontend.

---

## Features

### Administrator Dashboard
- Overview of club financial activities.
- Member registration and account management.
- Create and manage member profiles.
- Record monthly contributions.
- Manage fines and payment records.
- Manage member loans and repayments.
- Generate financial reports and annual reports.

### Member Portal
- Personalised member dashboard.
- View contribution history.
- Track fines and payments.
- View loan balances and repayment history.
- Access individual financial statements.
- Switch between associated member profiles using one login.

### Multi-Profile Account Management
- One login can be associated with up to four member profiles.
- Each profile has its own member number and financial records.
- Administrators can create additional member profiles under an existing login.
- Members can switch between their associated profiles without signing in again.

### Financial Management
- Track member contributions and interest.
- Record fines and their reasons.
- Monitor outstanding loan balances.
- Track loan repayments.
- Maintain individual member financial records.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| React | Frontend user interface |
| Vite | Development and build tooling |
| JavaScript | Application logic |
| Supabase | Database, authentication and backend services |
| PostgreSQL | Relational database |
| Supabase Edge Functions | Server-side operations |
| Netlify | Frontend hosting |
| Git & GitHub | Version control and source management |

---

## Project Structure

```text
0190-social-club/
│
├── public/
│
├── src/
│   ├── components/
│   ├── pages/
│   ├── assets/
│   ├── hooks/
│   ├── lib/
│   ├── App.jsx
│   └── main.jsx
│
├── supabase/
│   └── functions/
│       ├── create-member/
│       └── delete-member/
│
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

*The structure above is a simplified overview; folders may vary as development continues.*

---

## Getting Started

### Prerequisites

Ensure that you have installed:

- Node.js
- npm
- Git
- A Supabase project

### 1. Clone the repository

```bash
git clone https://github.com/Tswelo23/0190-social-club.git
```

### 2. Navigate to the project directory

```bash
cd 0190-social-club
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env.local` file in the project root and configure the Supabase connection using the environment variable names expected by the application.

Do not commit environment files or expose the Supabase service role key in frontend code.

### 5. Start the development server

```bash
npm run dev
```

Open the local URL provided by Vite in your browser.

### 6. Build for production

```bash
npm run build
```

---

## Deployment

The application frontend is hosted on Netlify and connected to the GitHub repository.

**Live Application:**  
https://0190socialclub.netlify.app/

**Source Code:**  
https://github.com/Tswelo23/0190-social-club

Changes pushed to the configured GitHub deployment branch can trigger an automatic Netlify deployment.

Supabase manages the application's backend services, database and authentication.

---

## Security

The application uses Supabase authentication and database access controls to protect member information.

Important security considerations:

- Database access should be governed by Row Level Security (RLS).
- Administrative operations should be validated server-side.
- Supabase service role credentials must remain server-side.
- Members should only access authorised financial profiles.
- Financial records should be protected against unauthorised modification or deletion.

---

## Project Purpose

0190 Social Finance Management aims to improve the accuracy, accessibility and efficiency of financial administration within 0190 Social Club.

By centralising member information and financial records, the platform reduces manual administration and provides members and administrators with a clearer view of financial activities.

---

**Developed as a digital financial management solution for 0190 Social Club.**
