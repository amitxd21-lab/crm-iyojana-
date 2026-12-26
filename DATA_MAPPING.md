# DATA_MAPPING — Excel/CSV Workbooks to iYojana CRM Entities

## 1. Source Workbooks & Privacy Anonymization
The demonstration dataset (`schemaVersion: 3`, implemented in `/src/data/excelSeedData.ts` and `/src/data/seedData.ts`) incorporates structural patterns from:
1. **iYojana Client & Insurance Policy Records** (Multi-sheet client list + client-named policy sheets + WhatsApp Broadcast Cohort sheet).
2. **Financial Plan Data Collection Templates** (Client profile, goals, existing holdings across Mutual Funds, Equity/Shares, Term/Life Insurance, Health Insurance, Fixed Deposits, and NPS).

### Anonymization Rules Enforced
- **Zero Raw PII**: All seeded phone numbers use synthetic demo ranges (`+91 90000 10xxx`), all emails use `@iyojana-demo.in`, PANs use masked `IX***10xxX`, and policy/folio numbers use `LIC-DEMO-*`, `MF-DEMO-*`, etc.
- **No Unfounded Attribution**: Records without explicit RM ownership in source sheets retain `primaryRmId: ''` (`Unassigned`) and are displayed as `Unassigned` across Client Master, Investments, and analytics exclusions.

---

## 2. Field Mapping Matrix (`/src/lib/excelImport.ts`)

| Target Module | CRM Field | Accepted Spreadsheet Headers (Auto-Detected) | Normalization Rule |
|---|---|---|---|
| **Clients** | `fullName` *(required)* | `User Name`, `Client Name`, `Full Name`, `Name` | Trimmed, title/case preserved |
| **Clients** | `mobile` | `Phone Number`, `Mobile`, `Phone`, `Contact`, `Mobile No` | Cleaned to 10-digit Indian mobile; placeholders flagged |
| **Clients** | `email` | `Email`, `Email ID`, `E-mail` | Lowercased; RFC format validated |
| **Clients** | `panMasked` | `PAN`, `PAN No`, `PAN Number`, `PAN_Masked` | Validated via `isValidPanFormat` |
| **Clients** | `dob` | `DOB`, `Date of Birth`, `Birth Date` | Normalized `DD/MM/YYYY`, `MM-YYYY`, or Excel serial → `YYYY-MM-DD` |
| **Clients** | `city` | `City`, `Location`, `Branch` | Trimmed string |
| **Clients** | `segment` | `Segment`, `Classification`, `Tier` | Mapped to `Retail` / `HNI` / `Ultra HNI` via `normalizeSegment` |
| **Clients** | `assignments.primaryRmId` | `RM`, `Primary RM`, `Relationship Manager`, `Advisor`, `Employee ID` | Matched to Employee ID; blank → `''` (`Unassigned`) |
| **Clients** | `broadcastOptIn` | `Broadcast List`, `Broadcast`, `Opt In` | Mapped to `'Y' | 'N' | 'NA'` |
| **Investments** | `clientId` *(required)* | `Client Name`, `User Name`, `Investor Name`, `Client ID`, `Client` | Matched to existing `Client.id` or `Client.fullName` (auto-creates Client stub if unmatched) |
| **Investments** | `folioOrPolicyNo` *(required)* | `Policy No`, `Folio No`, `Folio`, `Policy Number`, `Policy` | Used as primary duplicate key within Investments |
| **Investments** | `productCategory` | `Product Category`, `Category`, `Asset Class` | Defaults to `Life Insurance` / `Mutual Funds` based on cues |
| **Investments** | `productName` | `Plan No`, `Plan`, `Product Name`, `Fund Name`, `Script Name`, `Policy Name` | Preserved product/plan label |
| **Investments** | `investedAmount` *(required)* | `Premium`, `Invested Amount`, `Investment Value`, `Amount`, `Annual Premium` | Parsed via `parseINRNumber` (strips `₹`, `,`, spaces) |
| **Investments** | `currentValue` | `Current Value`, `Surrender Value`, `Valuation` | Defaults to `investedAmount` if blank |
| **Investments** | `sumAssured` | `Sum Assured`, `Sum Insured`, `Life Cover` | Parsed numeric INR |
| **Investments** | `maturityDate` | `Maturity Date`, `FUP`, `Renewal Date` | Handles `MM-YYYY` (`07-2036` → `2036-07-01`) and `###` placeholder warnings |
| **Leads** | `fullName` *(required)* | `User Name`, `Lead Name`, `Full Name`, `Name`, `Group` | Required prospect/cohort name |
| **Leads** | `expectedInvestment` | `Expected Investment`, `Expected`, `Ticket Size` | Parsed numeric INR |
| **Leads** | `leadSource` | `Lead Source`, `Source`, `Channel` | Normalized to supported `LeadSource` enum |
