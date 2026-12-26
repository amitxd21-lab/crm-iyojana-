# Client Master Architecture (13-Section Unified Design)

All client identity, family relationships, nominee compliance, financial profile, KYC/account onboarding, employee ownership, documents, activities, and audit history live strictly inside **Client Master** (`/clients` and `/clients/:id`), with zero standalone Family Master or Nominee Master navigation modules.

## 13 Client Master Sections

1. **Personal Information**: Sequential Client ID (`CL-20xx`), First/Middle/Last/Full Name, Gender, DOB, auto-calculated Age, Marital Status (`Married` | `Unmarried`), conditional Spouse & Anniversary fields, Nationality, Client Type (`Individual`, `Joint`, `HUF`, `Corporate`, `Trust`) + entity-specific fields, Classification (`Retail`, `HNI`, `Ultra HNI`), Client Status, Client Since, Source of Client, Referred By, Remarks.
2. **Contact Information**: Primary/Alternate Mobile, WhatsApp sync toggle (`whatsappSameAsPrimary`), Email, Residential & Correspondence Address sync toggle (`correspondenceSameAsResidential`), City, State, 6-digit Indian PIN Code, Country, Preferred Communication Method.
3. **Professional Information**: Occupation Type (`Salaried`, `Business Owner`, `Self-Employed`, `Retired`, `Homemaker`, `Student`, `HUF/Corporate`), Employer/Business Name, Designation, Industry/Sector, Professional Annual Income.
4. **Family Information**: Inline Family Manager (`FamilyMember[]`) supporting Spouse, Children (`hasChildren`/`childrenCount` retained non-destructively), Parents, Siblings, HUF Members, Dependants, Deceased/Alive flags, and linking to existing CRM Clients (`linkedClientId`).
5. **Nominee Details**: `NomineeStatus` (`Available`, `Pending`, `Not Available`, `Not Applicable`), inline Nominee table linking existing Family Members via `linkedFamilyMemberId`, 100% total allocation validation, Minor (<18) Guardian fields (Name, Relationship, 10-digit Mobile), Institution Confirmation tracking, Nomination History, and regulatory disclaimer banner.
6. **Financial Information**: Annual Income, Monthly Investable Surplus, Source of Wealth, Existing Assets & Liabilities Summaries, Tax Bracket, Liquidity Needs, and **Advisor-Confirmed Risk Profile** (`Not Assessed` by default — never auto-assigned from demographics).
7. **Investment Information**: Live portfolio ledger across 12 product categories (`Mutual Funds`, `SIP`, `Life Insurance`, `Health Insurance`, `Fixed Deposits`, `Direct Equity`, `PMS`, `AIF`, `Bonds`, `NPS`, `Gold`, `NIF`), gain/loss including negative returns, and inline Quick Add Investment.
8. **Financial Goals**: Goal cards linked to client and optional `familyMemberId`, funding shortfall calculation, and inline Add Goal.
9. **KYC and Account Opening**: 8 KYC statuses, 9 Account Opening statuses, CKYC/Submission Reference/Rejection Reason/Re-verification Date, and dynamic compliance checklist tailored to `clientType`.
10. **Employee Assignments**: 5 assignment slots (`primaryRmId`, `secondaryAdvisorId`, `operationsEmployeeId`, `kycReviewerId`, `reportingManagerId`) with inactive employee alerts.
11. **Documents**: Client Document Vault metadata tracking (`Identity (PAN/Aadhaar)`, `KYC Form`, `Bank Proof`, `Nominee / Guardian`, `HUF / Corporate / Trust`, `Income / FATCA`, `Policy / Statement`), sensitive flag gating, and verification status.
12. **Activities and Follow-ups**: Chronological interaction log (`Call`, `Meeting`, `Email`, `Review`, `WhatsApp`, `Conversion`) plus priority-sorted client tasks.
13. **Client History**: Immutable audit trail (`ClientHistoryEntry[]`) capturing creation, status changes, classification updates, KYC/account transitions, RM reassignments, document uploads/access, and soft-archiving.
