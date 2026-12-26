# UI/UX Design Architecture

## 1. Visual System & Brand Tokens

- **60–30–10 Palette**: Light canvas `#F6F8FC` (dark mode `#0B1320`), Deep Navy primary `#14243A`, Teal accent `#12A89D`.
- **Typography**: `Plus Jakarta Sans` headings, `DM Sans` UI body, `IBM Plex Mono` (`font-mono-num` tabular-nums) for INR currency amounts, dates (`DD/MM/YYYY`), percentages, PIN codes, and sequential IDs.
- **Clean Data Presentation**: Tables and drawers use `SemanticStatus` markers and crisp `·` metadata separators rather than cluttered pill stacks.

## 2. Navigation & Layout Integrity

- Fixed left sidebar (`src/components/layout/AppShell.tsx`) retains the 14 existing top-level sections + Goal Planner (`/planner`), with **no** separate Family Master or Nominee Master routes.
- Top bar provides Global Search, Notification Bell, Calendar Shortcut, Live Demo Role Switcher + Privacy Mask toggle (`AppShell.tsx`), Theme Toggle, and Demo Mode indicator.

## 3. Client Master Interface Density Controls

- **Client Master Table** (`src/pages/ClientsPage.tsx`): Supports 17 configurable columns, Saved Views (`All Active Portfolio View`, `KYC & Nominee Compliance View`, + custom Saved Views), multi-criteria filters, search, column sorting, pagination (`10/25/50`), RBAC-gated multi-select bulk actions, CSV export, and Excel SpreadsheetML (`.xls`) export.
- **Create/Edit Modal** (`src/components/clients/ClientFormModal.tsx`): 6 structured tabs covering Personal, Contact, Professional, Family, Nominees, and Financial/KYC/Assignments.
- **Client 360° Profile** (`src/pages/ClientDetailPage.tsx`): 7 tabs covering Overview & Profile, Family & Nominees, Portfolio Investments, Financial Goals, KYC & Document Vault, Assignments & Priority Tasks, and Activities & Immutable History.
