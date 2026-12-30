import type { PreferredLanguage } from './agentx';

export interface MedicineLabelFields {
  brandName: string;
  genericName: string;
  activeIngredients: string;
  strength: string;
  dosageForm: string;
  manufacturer: string;
  mfgDateRaw: string;
  expiryDateRaw: string;
  batchNumber?: string;
  route: string;
}

export type ExpiryStatus =
  | 'expired'
  | 'approaching'
  | 'not_passed'
  | 'unable_to_verify';

export interface ExpiryCheckResult {
  status: ExpiryStatus;
  rawLabel: string;
  parsedDateIso: string | null;
  daysRemaining: number | null;
  headline: string;
  detail: string;
  safetyNote: string;
}

export type MedicineMatchType = 'exact_product' | 'general_ingredient';

export interface LocalizedMedicineSummary {
  commonUses: string[];
  potentialBenefits: string[];
  commonSideEffects: string[];
  seriousWarningSigns: string[];
  importantPrecautions: string[];
  storageInfo: string;
}

export interface MedicineInfoRecord {
  id: string;
  medicineName: string;
  genericName: string;
  activeIngredients: string[];
  ingredientSynonyms: string[];
  strength: string;
  dosageForm: string;
  route: string;
  commonUses: string[];
  potentialBenefits: string[];
  commonSideEffects: string[];
  seriousWarningSigns: string[];
  importantPrecautions: string[];
  storageInfo: string;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: string;
  matchType: MedicineMatchType;
  isDemoVerified: boolean;
  prescriptionRequired?: boolean;
  translations?: Partial<Record<PreferredLanguage, LocalizedMedicineSummary>>;
}

export interface OnlinePharmacyProvider {
  id: '1mg' | 'apollo' | 'pharmeasy' | 'netmeds' | 'amazon';
  name: string;
  homepageUrl: string;
  supportsDirectSearch: boolean;
  buildSearchUrl: (query: string) => string;
}

export interface DuplicateCheckResult {
  overlapDetected: boolean;
  overlappingIngredients: string[];
  message: string;
  safetyNote: string;
}

export type MediLensActionHint =
  | 'overview'
  | 'scan'
  | 'uses'
  | 'expiry'
  | 'side_effects'
  | 'reminder'
  | null;
