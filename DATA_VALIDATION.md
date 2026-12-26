# DATA_VALIDATION — Spreadsheet Parsing & Anomaly Detection Rules

Implemented in `/src/lib/excelImport.ts` (`validateMappedImportRows`, `normalizeImportedDate`, `parseINRNumber`).

## 1. Numeric & Currency Parsing (`parseINRNumber`)
- Strips Indian currency symbol `₹`, commas `,`, and whitespace (e.g., `₹1,25,000` → `125000`).
- Rejects placeholder tokens (`-`, `—`, `NA`, `###`, non-numeric text) with explicit row warnings/errors rather than producing `NaN`.

## 2. Date Parsing & Placeholder Normalization (`normalizeImportedDate`)
- **ISO (`YYYY-MM-DD`)**: Preserved directly.
- **Short Month-Year (`MM-YYYY`)**: e.g., `07-2036` → `2036-07-01`.
- **Indian/Slash Dates (`DD/MM/YYYY` & `M/D/YYYY`)**: Normalized to ISO `YYYY-MM-DD`.
- **Excel Serial Numbers**: 5-digit Excel serial dates converted cleanly to UTC `YYYY-MM-DD`.
- **Spreadsheet Overflow/Placeholder (`###`, `-`)**: Logged as a warning and omitted cleanly rather than crashing row import.

## 3. Contact, PAN & Identity Checks
- **Mobile Numbers**: Stripped to digits via `cleanIndianMobileDigits`; invalid/truncated numbers raise a validation `warning` (imported with sanitized placeholder/blank check) without breaking valid financial fields.
- **Email Addresses**: Checked via `isValidEmail`; non-email notes (e.g., `"Broadcast Only"`) generate a clean warning rather than corrupting email fields.
- **PAN References**: Checked via `isValidPanFormat` (`ABCDE1234F` or masked `IX***1007A`).
- **Missing Required Fields**: Rows missing `fullName` (Clients/Leads) or missing `clientName` / `folioOrPolicyNo` / `investedAmount` (Investments) are flagged as `error` rows and excluded from batch commit.

## 4. Duplicate Detection Keys
- **Clients**: Exact normalized fullName match OR exact normalized 10-digit mobile match OR email match.
- **Investments**: Matching `folioOrPolicyNo` (case-insensitive) OR matching `(clientId + productName + investmentDate + investedAmount)`.
- **Leads**: Matching normalized `fullName` or normalized 10-digit mobile.

## 5. Security & Formula Injection Protection
- Exported validation CSVs use `neutralizeSpreadsheetFormula` in `/src/lib/formatters.ts` to prefix leading `=`, `+`, `-`, `@` characters against CSV/Excel formula injection.
