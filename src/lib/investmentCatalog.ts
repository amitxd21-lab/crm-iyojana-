import type { Product, ProductCategory } from '../types/crm.ts';
import type { InsuranceMasterConfig } from '../types/insurance.ts';
import type { MFScheme } from '../types/mutualFund.ts';
import { DEFAULT_INSURANCE_PROVIDERS } from './insuranceFieldMapping.ts';
import { createMfSchemesSeed } from '../data/mfSchemesSeed.ts';
import { getTodayISO_IST } from './formatters.ts';

export const CUSTOM_SCHEME_VALUE = '__CUSTOM_SCHEME__';

export interface SchemeCatalogOption {
  id: string;
  label: string;
  schemeName: string;
  provider: string;
  category: ProductCategory;
  subCategory?: string;
  source: 'Product Master' | 'Mutual Fund Catalog' | 'Insurance Master' | 'Standard Catalog';
  minInvestment?: number;
  productId?: string;
  hint?: string;
}

const SUPPLEMENTAL_CATEGORY_SCHEMES: Partial<
  Record<ProductCategory, { schemeName: string; provider: string; minInvestment?: number; hint?: string }[]>
> = {
  'Fixed Deposits': [
    { schemeName: 'HDFC Bank / HDFC Corporate Term Deposit', provider: 'HDFC Bank Ltd.', minInvestment: 25000, hint: 'AAA Rated Term Deposit' },
    { schemeName: 'Bajaj Finance Fixed Deposit (Cumulative / Non-Cumulative)', provider: 'Bajaj Finance Ltd.', minInvestment: 15000, hint: 'AAA/Stable NBFC FD' },
    { schemeName: 'ICICI Home Finance Fixed Deposit', provider: 'ICICI HFC', minInvestment: 10000, hint: 'AAA Rated HFC Deposit' },
    { schemeName: 'RBI Floating Rate Savings Bond (7.15% / Taxable)', provider: 'Reserve Bank of India', minInvestment: 1000, hint: 'Sovereign Guarantee · 7-Yr Lock-in' },
  ],
  NPS: [
    { schemeName: 'NPS Tier I — HDFC Pension Management (Active / Auto)', provider: 'HDFC Pension Fund', minInvestment: 1000, hint: 'Sec 80CCD(1B) Retirement' },
    { schemeName: 'NPS Tier I — SBI Pension Funds (Active / Auto)', provider: 'SBI Pension Funds', minInvestment: 1000, hint: 'PFRDA Regulated Tier I' },
    { schemeName: 'NPS Tier I — ICICI Prudential Pension Fund', provider: 'ICICI Pru Pension', minInvestment: 1000, hint: 'PFRDA Regulated Tier I' },
    { schemeName: 'NPS Tier II — Flexible Voluntary Account', provider: 'UTI Retirement Solutions', minInvestment: 1000, hint: 'Liquid Tier II NPS' },
  ],
  AIF: [
    { schemeName: 'Avendus Absolute Return Fund (Cat III AIF)', provider: 'Avendus Capital', minInvestment: 10000000, hint: 'SEBI Cat III Long-Short · Min ₹1 Cr' },
    { schemeName: '360 ONE Special Opportunities Fund (Cat II AIF)', provider: '360 ONE Asset', minInvestment: 10000000, hint: 'SEBI Cat II Private Equity · Min ₹1 Cr' },
    { schemeName: 'Kotak India Performing Credit AIF (Cat II)', provider: 'Kotak Alternate Asset', minInvestment: 10000000, hint: 'Performing Private Credit · Min ₹1 Cr' },
  ],
};

function matchesProductCategory(product: Product, category: ProductCategory): boolean {
  if (!product.isActive) return false;
  if (product.category === category) return true;
  if (category === 'SIP' && product.category === 'Mutual Funds') return true;
  if (category === 'Mutual Funds' && product.category === 'SIP') return true;
  if (
    category === 'Insurance' &&
    (product.category === 'Life Insurance' || product.category === 'Health Insurance')
  ) {
    return true;
  }
  if (
    category === 'Life Insurance' &&
    product.category === 'Insurance' &&
    product.subCategory === 'Life Insurance'
  ) {
    return true;
  }
  if (
    category === 'Health Insurance' &&
    product.category === 'Insurance' &&
    product.subCategory === 'Health Insurance'
  ) {
    return true;
  }
  return false;
}

export function getAvailableSchemesForCategory(
  category: ProductCategory,
  products: Product[],
  mfSchemes?: MFScheme[],
  insuranceConfig?: InsuranceMasterConfig
): SchemeCatalogOption[] {
  const options: SchemeCatalogOption[] = [];
  const seenKey = new Set<string>();

  const pushUnique = (opt: SchemeCatalogOption) => {
    const key = `${opt.schemeName.trim().toLowerCase()}|${opt.provider.trim().toLowerCase()}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    options.push(opt);
  };

  // 1. Active Product Master items matching category
  for (const prod of products) {
    if (!matchesProductCategory(prod, category)) continue;
    pushUnique({
      id: `PRD:${prod.id}`,
      label: `${prod.name} — ${prod.provider}`,
      schemeName: prod.name,
      provider: prod.provider,
      category: prod.category,
      subCategory: prod.subCategory,
      source: 'Product Master',
      minInvestment: prod.minInvestment,
      productId: prod.id,
      hint: `${prod.riskProfile} · ${prod.feeStructure || 'Product Master'}`,
    });
  }

  // 2. Mutual Fund Catalog schemes (for Mutual Funds & SIP)
  if (category === 'Mutual Funds' || category === 'SIP') {
    const effectiveMf =
      mfSchemes && mfSchemes.length > 0 ? mfSchemes : createMfSchemesSeed(getTodayISO_IST());
    for (const s of effectiveMf) {
      pushUnique({
        id: `MF:${s.id}`,
        label: `${s.schemeName} — ${s.amcName}`,
        schemeName: s.schemeName,
        provider: s.amcName,
        category,
        subCategory: s.category,
        source: 'Mutual Fund Catalog',
        minInvestment: category === 'SIP' ? s.minSipAmount : s.minLumpSumAmount,
        productId: s.linkedProductId,
        hint: `${s.category} · ${s.riskometer} · ${s.planType}`,
      });
    }
  }

  // 3. Insurance Master configurable providers & plans
  if (
    category === 'Insurance' ||
    category === 'Life Insurance' ||
    category === 'Health Insurance'
  ) {
    const providers =
      insuranceConfig?.providers && insuranceConfig.providers.length > 0
        ? insuranceConfig.providers
        : DEFAULT_INSURANCE_PROVIDERS;
    for (const prov of providers) {
      if (!prov.active) continue;
      const typeMatch =
        category === 'Insurance' ||
        (category === 'Life Insurance' && prov.supportedTypes.includes('Life Insurance')) ||
        (category === 'Health Insurance' && prov.supportedTypes.includes('Health Insurance'));
      if (!typeMatch) continue;
      for (const plan of prov.plans) {
        const subType = prov.supportedTypes[0];
        pushUnique({
          id: `INS:${prov.id}:${plan}`,
          label: `${plan} — ${prov.name}`,
          schemeName: plan,
          provider: prov.name,
          category,
          subCategory: subType,
          source: 'Insurance Master',
          hint: subType,
        });
      }
    }
  }

  // 4. Standard catalog supplements for FD / NPS / AIF when not already in Product Master
  const supplements = SUPPLEMENTAL_CATEGORY_SCHEMES[category];
  if (supplements) {
    for (let i = 0; i < supplements.length; i += 1) {
      const sup = supplements[i];
      pushUnique({
        id: `STD:${category}:${i}`,
        label: `${sup.schemeName} — ${sup.provider}`,
        schemeName: sup.schemeName,
        provider: sup.provider,
        category,
        source: 'Standard Catalog',
        minInvestment: sup.minInvestment,
        hint: sup.hint,
      });
    }
  }

  return options;
}
