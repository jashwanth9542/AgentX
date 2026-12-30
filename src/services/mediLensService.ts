import type { PreferredLanguage } from '../types/agentx';
import type {
  DuplicateCheckResult,
  ExpiryCheckResult,
  MedicineInfoRecord,
  MedicineLabelFields,
  OnlinePharmacyProvider,
} from '../types/mediLens';
import { maskSensitiveTokens } from './visionOcrService';

export const MEDILENS_DISCLAIMER =
  'AgentX MediLens provides general medicine information. It does not replace a doctor or pharmacist.';

export const MEDILENS_UNABLE_TO_VERIFY =
  'Unable to verify this medicine. Please check with a pharmacist.';

export const PHARMACIST_QUESTIONS: string[] = [
  'What is this medicine prescribed for?',
  'Can I take it with my other medicines?',
  'What should I do if I miss a dose?',
  'Which side effects should I watch for?',
  'How should I store it?',
];

export const EMPTY_MEDICINE_LABEL: MedicineLabelFields = {
  brandName: '',
  genericName: '',
  activeIngredients: '',
  strength: '',
  dosageForm: '',
  manufacturer: '',
  mfgDateRaw: '',
  expiryDateRaw: '',
  batchNumber: '',
  route: '',
};

const INGREDIENT_SYNONYMS: Record<string, string[]> = {
  paracetamol: ['paracetamol', 'acetaminophen', 'apap'],
  ibuprofen: ['ibuprofen'],
  cetirizine: ['cetirizine', 'cetirizine hydrochloride'],
  omeprazole: ['omeprazole'],
  amoxicillin: ['amoxicillin', 'amoxycillin'],
  aspirin: ['aspirin', 'acetylsalicylic acid'],
  salbutamol: ['salbutamol', 'albuterol'],
  metformin: ['metformin', 'metformin hydrochloride'],
  azithromycin: ['azithromycin'],
  ors: ['oral rehydration salts', 'ors', 'sodium chloride', 'potassium chloride'],
};

const VERIFIED_DEMO_RECORDS: MedicineInfoRecord[] = [
  {
    id: 'paracetamol-500-650',
    medicineName: 'Paracetamol (Acetaminophen)',
    genericName: 'Paracetamol / Acetaminophen',
    activeIngredients: ['Paracetamol (Acetaminophen)'],
    ingredientSynonyms: ['paracetamol', 'acetaminophen', 'dolo', 'crocin', 'calpol', 'tylenol'],
    strength: '500 mg / 650 mg',
    dosageForm: 'Tablet / Oral Suspension',
    route: 'Oral',
    commonUses: [
      'Temporary relief of mild to moderate pain (headache, toothache, muscle ache).',
      'Reduction of fever.',
    ],
    potentialBenefits: [
      'Generally gentler on the stomach lining compared with NSAIDs when used as directed.',
    ],
    commonSideEffects: [
      'Nausea or mild stomach upset (uncommon at standard labeled doses).',
    ],
    seriousWarningSigns: [
      'Severe skin rash, blistering, or peeling.',
      'Signs of liver injury: yellowing of skin or eyes, dark urine, severe upper-right abdominal pain.',
      'Allergic reaction: swelling of face, lips, tongue, or trouble breathing.',
    ],
    importantPrecautions: [
      'Do not take with other products that also contain paracetamol/acetaminophen (risk of accidental overdose).',
      'Ask a doctor or pharmacist before use if you have liver disease or regularly consume alcohol.',
    ],
    storageInfo: 'Store at room temperature away from moisture and direct heat.',
    sourceName: 'MedlinePlus / NHS (Demo Verified Record)',
    sourceUrl: 'https://medlineplus.gov/druginfo/meds/a681004.html',
    retrievedAt: '2026-12-30',
    matchType: 'general_ingredient',
    isDemoVerified: true,
    translations: {
      te: {
        commonUses: [
          'తలనొప్పి, పంటి నొప్పి, శరీర నొప్పులు మరియు జ్వరం తగ్గించడానికి ఉపయోగిస్తారు.',
        ],
        potentialBenefits: [
          'సూచించిన మోతాదులో వాడినప్పుడు కడుపుకు సాధారణంగా సున్నితంగా ఉంటుంది.',
        ],
        commonSideEffects: ['కొన్నిసార్లు స్వల్ప వికారం లేదా కడుపు అసౌకర్యం కలగవచ్చు.'],
        seriousWarningSigns: [
          'చర్మంపై తీవ్రమైన దద్దుర్లు లేదా పొక్కులు.',
          'కాలేయ సమస్యల సంకేతాలు: కళ్ళు లేదా చర్మం పసుపు రంగులోకి మారడం, ముదురు రంగు మూత్రం.',
          'ముఖం లేదా గొంతు వాపు, శ్వాస తీసుకోవడంలో ఇబ్బంది.',
        ],
        importantPrecautions: [
          'Paracetamol / Acetaminophen ఉన్న ఇతర మందులతో కలిపి తీసుకోవద్దు.',
          'కాలేయ సమస్యలు ఉంటే డాక్టర్ లేదా ఫార్మసిస్ట్‌ను సంప్రదించండి.',
        ],
        storageInfo: 'తేమ మరియు వేడికి దూరంగా గది ఉష్ణోగ్రత వద్ద నిల్వ చేయండి.',
      },
      hi: {
        commonUses: [
          'सिरदर्द, दांत दर्द, शरीर दर्द और बुखार से अस्थायी राहत के लिए उपयोग की जाती है।',
        ],
        potentialBenefits: [
          'निर्देशित मात्रा में लेने पर आमतौर पर पेट के लिए हल्की होती है।',
        ],
        commonSideEffects: ['कभी-कभी हल्की मतली या पेट में असहजता हो सकती है।'],
        seriousWarningSigns: [
          'त्वचा पर गंभीर चकत्ते या छाले।',
          'लिवर की समस्या के संकेत: त्वचा या आंखों का पीला पड़ना, गहरा पेशाब, पेट के ऊपरी दाहिने हिस्से में तेज दर्द।',
          'एलर्जी: चेहरे, होंठ या गले में सूजन, सांस लेने में कठिनाई।',
        ],
        importantPrecautions: [
          'Paracetamol / Acetaminophen वाली किसी अन्य दवा के साथ न लें।',
          'लिवर की बीमारी होने पर डॉक्टर या फार्मासिस्ट से सलाह लें।',
        ],
        storageInfo: 'नमी और सीधी गर्मी से दूर कमरे के तापमान पर रखें।',
      },
    },
  },
  {
    id: 'ibuprofen-400',
    medicineName: 'Ibuprofen',
    genericName: 'Ibuprofen',
    activeIngredients: ['Ibuprofen'],
    ingredientSynonyms: ['ibuprofen', 'brufen', 'advil'],
    strength: '200 mg / 400 mg',
    dosageForm: 'Tablet / Capsule',
    route: 'Oral',
    commonUses: [
      'Relief of mild to moderate pain, inflammation, and fever.',
    ],
    potentialBenefits: [
      'Reduces swelling and inflammatory pain in muscles and joints.',
    ],
    commonSideEffects: [
      'Stomach upset, heartburn, mild nausea, or dizziness.',
    ],
    seriousWarningSigns: [
      'Black or bloody stools, vomiting blood, or severe stomach pain (stomach bleeding warning).',
      'Chest pain, shortness of breath, sudden weakness, or slurred speech.',
      'Severe allergic skin reaction or swelling.',
    ],
    importantPrecautions: [
      'Take with food or milk if stomach upset occurs.',
      'Avoid combining with other NSAIDs (such as aspirin, diclofenac, or naproxen) unless advised by a doctor.',
      'Ask a doctor before use if you have kidney disease, stomach ulcers, or heart conditions.',
    ],
    storageInfo: 'Store tightly closed at room temperature away from heat and moisture.',
    sourceName: 'DailyMed / MedlinePlus (Demo Verified Record)',
    sourceUrl: 'https://medlineplus.gov/druginfo/meds/a682159.html',
    retrievedAt: '2026-12-30',
    matchType: 'general_ingredient',
    isDemoVerified: true,
  },
  {
    id: 'paracetamol-ibuprofen-combo',
    medicineName: 'Paracetamol + Ibuprofen',
    genericName: 'Paracetamol + Ibuprofen',
    activeIngredients: ['Paracetamol (Acetaminophen)', 'Ibuprofen'],
    ingredientSynonyms: ['paracetamol + ibuprofen', 'combiflam', 'flexon', 'ibuprofen paracetamol'],
    strength: '500 mg + 400 mg (or 325 mg + 400 mg)',
    dosageForm: 'Tablet',
    route: 'Oral',
    commonUses: [
      'Short-term relief of acute pain or fever when a single ingredient is insufficient and advised by a clinician.',
    ],
    potentialBenefits: [
      'Combines two different pain-relieving mechanisms in one tablet.',
    ],
    commonSideEffects: ['Stomach upset, heartburn, mild nausea.'],
    seriousWarningSigns: [
      'Signs of stomach bleeding (black stools, severe abdominal pain).',
      'Signs of liver injury (yellowing eyes/skin, dark urine).',
      'Allergic swelling or breathing difficulty.',
    ],
    importantPrecautions: [
      'Contains BOTH Paracetamol and Ibuprofen — do not take additional paracetamol or NSAID tablets at the same time without pharmacist advice.',
    ],
    storageInfo: 'Store in a cool, dry place away from children.',
    sourceName: 'NHS / CDSCO Reference Summary (Demo Verified Record)',
    sourceUrl: 'https://www.nhs.uk/medicines/ibuprofen-for-adults/',
    retrievedAt: '2026-12-30',
    matchType: 'general_ingredient',
    isDemoVerified: true,
  },
  {
    id: 'cetirizine-10',
    medicineName: 'Cetirizine Hydrochloride',
    genericName: 'Cetirizine',
    activeIngredients: ['Cetirizine Hydrochloride'],
    ingredientSynonyms: ['cetirizine', 'cetzine', 'okacet', 'zyrtec'],
    strength: '10 mg',
    dosageForm: 'Tablet',
    route: 'Oral',
    commonUses: [
      'Relief of allergy symptoms such as sneezing, runny nose, itchy eyes, and hives.',
    ],
    potentialBenefits: [
      'Second-generation antihistamine that generally causes less drowsiness than older antihistamines.',
    ],
    commonSideEffects: ['Mild drowsiness, dry mouth, fatigue.'],
    seriousWarningSigns: ['Difficulty breathing or swallowing, severe allergic reaction.'],
    importantPrecautions: [
      'Use caution when driving or operating machinery until you know how it affects you.',
      'Ask a pharmacist if you have kidney impairment.',
    ],
    storageInfo: 'Store at room temperature away from moisture.',
    sourceName: 'MedlinePlus (Demo Verified Record)',
    sourceUrl: 'https://medlineplus.gov/druginfo/meds/a698026.html',
    retrievedAt: '2026-12-30',
    matchType: 'general_ingredient',
    isDemoVerified: true,
  },
  {
    id: 'omeprazole-20',
    medicineName: 'Omeprazole',
    genericName: 'Omeprazole',
    activeIngredients: ['Omeprazole'],
    ingredientSynonyms: ['omeprazole', 'omez', 'prilosec'],
    strength: '20 mg',
    dosageForm: 'Delayed-Release Capsule',
    route: 'Oral',
    commonUses: [
      'Reduction of stomach acid for heartburn, acid reflux (GERD), and stomach ulcers.',
    ],
    potentialBenefits: ['Provides sustained 24-hour acid suppression when taken as directed.'],
    commonSideEffects: ['Headache, mild stomach pain, nausea, or diarrhea.'],
    seriousWarningSigns: [
      'Persistent watery diarrhea, severe abdominal pain, or difficulty swallowing.',
      'Unexplained weight loss or vomiting blood — seek urgent medical care.',
    ],
    importantPrecautions: [
      'Swallow delayed-release capsules whole; do not crush or chew.',
      'Ask a doctor before long-term daily use.',
    ],
    storageInfo: 'Store in a dry place at room temperature.',
    sourceName: 'MedlinePlus / DailyMed (Demo Verified Record)',
    sourceUrl: 'https://medlineplus.gov/druginfo/meds/a693050.html',
    retrievedAt: '2026-12-30',
    matchType: 'general_ingredient',
    isDemoVerified: true,
  },
];

const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

/**
 * Assesses whether OCR output is likely blurry, incomplete, or unreadable.
 */
export function isLikelyUnclearOcr(text: string, confidence: number | null): boolean {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 6) return true;
  if (confidence !== null && confidence < 45) return true;
  const alphaCount = (cleaned.match(/[a-zA-Z]/g) ?? []).length;
  return alphaCount < 4;
}

/**
 * Strips patient names, phone numbers, and prescription/MRN IDs before speech output.
 */
export function sanitizeMedicineSpeechText(text: string): string {
  const stripped = text
    .replace(/\b(?:patient|pt|name|mr|mrs|ms|dr)\s*[:-]\s*[^\n.;]+/gi, 'patient details omitted')
    .replace(/\b(?:rx|mrn|id|reg)\s*(?:no|#|:)?\s*[a-z0-9-]{4,}/gi, 'reference number omitted')
    .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, 'phone number omitted');
  return maskSensitiveTokens(stripped);
}

/**
 * Extracts visible printed medicine label fields without guessing missing values.
 */
export function parseMedicineLabelText(rawText: string): MedicineLabelFields {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const full = lines.join('\n');

  // Expiry date (EXP / EXPIRY / USE BEFORE) kept strictly separate from MFG
  let expiryDateRaw = '';
  const expMatch = full.match(
    /(?:EXP(?:IRY)?(?:\s*DATE)?|USE\s*BEFORE|BEST\s*BEFORE)\s*[:.\-\s]*([A-Z0-9/\-.\s]{4,18})/i
  );
  if (expMatch?.[1]) {
    expiryDateRaw = expMatch[1].split(/\r?\n|MFG|BATCH|B\.?\s*NO/i)[0].trim();
  }

  // Manufacturing date (MFG / MFD)
  let mfgDateRaw = '';
  const mfgMatch = full.match(
    /(?:MFG|MFD)(?:\s*DATE)?\s*[:.\-\s]*([A-Z0-9/\-.\s]{4,18})/i
  );
  if (mfgMatch?.[1]) {
    mfgDateRaw = mfgMatch[1].split(/\r?\n|EXP|BATCH|B\.?\s*NO/i)[0].trim();
  }

  // Batch number (Batch / B.No / Lot)
  let batchNumber = '';
  const batchMatch = full.match(
    /(?:BATCH(?:\s*NO\.?)?|B\.?\s*NO\.?|LOT(?:\s*NO\.?)?)\s*[:.\-\s]*([A-Z0-9-]{3,18})/i
  );
  if (batchMatch?.[1]) {
    batchNumber = batchMatch[1].trim();
  }

  // Strength (e.g., 500 mg, 10 mg/5 ml)
  const strengthMatches = full.match(
    /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ml|g))?\b/gi
  );
  const strength = strengthMatches
    ? Array.from(new Set(strengthMatches.map((s) => s.replace(/\s+/g, ' ').trim()))).join(' + ')
    : '';

  // Dosage form
  const formMatch = full.match(
    /\b(tablets?|capsules?|syrup|oral\s+suspension|suspension|gel|ointment|cream|drops|inhaler|injection|sachet)\b/i
  );
  const dosageForm = formMatch?.[1]
    ? formMatch[1].charAt(0).toUpperCase() + formMatch[1].slice(1).toLowerCase()
    : '';

  // Route
  let route = '';
  if (/\b(oral|tablet|capsule|syrup|suspension)\b/i.test(full)) {
    route = 'Oral';
  } else if (/\b(topical|gel|ointment|cream)\b/i.test(full)) {
    route = 'Topical';
  } else if (/\b(eye\s*drops|ophthalmic)\b/i.test(full)) {
    route = 'Ophthalmic';
  }

  // Manufacturer
  let manufacturer = '';
  const mfrMatch = full.match(
    /(?:MFD\.?\s*BY|MANUFACTURED\s*BY|MARKETED\s*BY)\s*[:.\-\s]*([^\n]+)/i
  );
  if (mfrMatch?.[1]) {
    manufacturer = mfrMatch[1].trim();
  }

  // Active ingredients (only when explicitly printed like "Each tablet contains:" or known printed ingredient name)
  let activeIngredients = '';
  const containsMatch = full.match(
    /(?:each\s+(?:film[- ]coated\s+)?(?:tablet|capsule|5\s*ml)\s+contains|composition|active\s+ingredients?)\s*[:.\-\s]*([^\n]+)/i
  );
  if (containsMatch?.[1]) {
    activeIngredients = containsMatch[1].trim();
  }

  // Brand / generic candidates from top lines
  const nonMetadataLines = lines.filter(
    (l) =>
      !/^(?:EXP|MFG|MFD|BATCH|B\.?\s*NO|MRP|RS\.|₹|EACH|STORE|KEEP|SCHEDULE)/i.test(l) &&
      l.length >= 3
  );
  const brandName = nonMetadataLines[0] ?? '';
  let genericName = '';
  for (const [canonical, syns] of Object.entries(INGREDIENT_SYNONYMS)) {
    if (syns.some((syn) => new RegExp(`\\b${syn}\\b`, 'i').test(full))) {
      genericName = genericName
        ? `${genericName} + ${canonical.charAt(0).toUpperCase() + canonical.slice(1)}`
        : canonical.charAt(0).toUpperCase() + canonical.slice(1);
    }
  }
  if (!activeIngredients && genericName) {
    activeIngredients = genericName;
  }

  return {
    brandName,
    genericName,
    activeIngredients,
    strength,
    dosageForm,
    manufacturer,
    mfgDateRaw,
    expiryDateRaw,
    batchNumber,
    route,
  };
}

/**
 * Evaluates printed expiry date without guessing ambiguous values.
 */
export function evaluateExpiryDate(
  rawExpiry: string,
  now: Date = new Date()
): ExpiryCheckResult {
  const cleaned = rawExpiry.trim();
  const safetyNote =
    'A printed expiry date that has not passed does not guarantee safety or proper storage.';

  if (!cleaned) {
    return {
      status: 'unable_to_verify',
      rawLabel: '',
      parsedDateIso: null,
      daysRemaining: null,
      headline: 'Unable to verify expiry',
      detail: 'No expiry date was entered or detected. Check the strip or bottle for EXP / USE BEFORE.',
      safetyNote,
    };
  }

  let parsedDate: Date | null = null;

  // YYYY-MM-DD
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const d = Number(isoMatch[3]);
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      parsedDate = new Date(y, m, d, 23, 59, 59);
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  if (!parsedDate) {
    const dmyMatch = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmyMatch) {
      const d = Number(dmyMatch[1]);
      const m = Number(dmyMatch[2]) - 1;
      const y = Number(dmyMatch[3]);
      if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
        parsedDate = new Date(y, m, d, 23, 59, 59);
      }
    }
  }

  // MM/YYYY or MM-YYYY or MM/YY (standard end-of-month expiry convention)
  if (!parsedDate) {
    const myMatch = cleaned.match(/^(\d{1,2})[-/.](\d{2,4})$/);
    if (myMatch) {
      const mNum = Number(myMatch[1]);
      let yNum = Number(myMatch[2]);
      if (myMatch[2].length === 2) {
        // Reject ambiguous MM/DD like 04/05? Wait: 04/27 is valid MM/YY; if both <= 12 and year <= 12 it is ambiguous!
        if (yNum <= 12) {
          return {
            status: 'unable_to_verify',
            rawLabel: cleaned,
            parsedDateIso: null,
            daysRemaining: null,
            headline: 'Unable to verify expiry',
            detail: `The date "${cleaned}" is ambiguous. Please confirm the full printed month and 4-digit year.`,
            safetyNote,
          };
        }
        yNum += 2000;
      }
      if (mNum >= 1 && mNum <= 12 && yNum >= 2000 && yNum <= 2100) {
        parsedDate = new Date(yNum, mNum, 0, 23, 59, 59); // Last day of month
      }
    }
  }

  // MMM YYYY or MMM-YY or MMM YY (e.g., AUG 2027, DEC-24)
  if (!parsedDate) {
    const mmmMatch = cleaned.match(/^([A-Za-z]{3,9})[\s\-/.]+(\d{2,4})$/);
    if (mmmMatch) {
      const mIdx = MONTH_MAP[mmmMatch[1].toLowerCase()];
      let yNum = Number(mmmMatch[2]);
      if (mmmMatch[2].length === 2) yNum += 2000;
      if (mIdx !== undefined && yNum >= 2000 && yNum <= 2100) {
        parsedDate = new Date(yNum, mIdx + 1, 0, 23, 59, 59);
      }
    }
  }

  if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
    return {
      status: 'unable_to_verify',
      rawLabel: cleaned,
      parsedDateIso: null,
      daysRemaining: null,
      headline: 'Unable to verify expiry',
      detail: `Could not unambiguously parse "${cleaned}". Check the printed EXP date with a pharmacist.`,
      safetyNote,
    };
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const daysRemaining = Math.ceil(
    (parsedDate.getTime() - startOfToday) / (1000 * 60 * 60 * 24)
  );
  const parsedDateIso = `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDate.getDate()).padStart(2, '0')}`;

  if (daysRemaining < 0) {
    return {
      status: 'expired',
      rawLabel: cleaned,
      parsedDateIso,
      daysRemaining,
      headline: 'Expired',
      detail: `Printed expiry (${parsedDateIso}) has passed (${Math.abs(daysRemaining)} days ago). Do not use; ask a pharmacist about safe disposal.`,
      safetyNote,
    };
  }

  if (daysRemaining <= 60) {
    return {
      status: 'approaching',
      rawLabel: cleaned,
      parsedDateIso,
      daysRemaining,
      headline: 'Approaching printed expiry',
      detail: `Printed expiry (${parsedDateIso}) is within ${daysRemaining} day(s).`,
      safetyNote,
    };
  }

  return {
    status: 'not_passed',
    rawLabel: cleaned,
    parsedDateIso,
    daysRemaining,
    headline: 'Printed expiry date has not passed',
    detail: `Printed expiry date (${parsedDateIso}) is ${daysRemaining} days away.`,
    safetyNote,
  };
}

function normalizeIngredientTokens(raw: string): string[] {
  const lower = raw.toLowerCase();
  const found = new Set<string>();
  for (const [canonical, syns] of Object.entries(INGREDIENT_SYNONYMS)) {
    if (syns.some((syn) => new RegExp(`\\b${syn}\\b`, 'i').test(lower))) {
      found.add(canonical);
    }
  }
  if (found.size === 0) {
    for (const part of lower.split(/[,+/&]+/)) {
      const clean = part
        .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)\b/gi, '')
        .trim();
      if (clean.length >= 3) found.add(clean);
    }
  }
  return Array.from(found);
}

/**
 * Checks two confirmed medicine labels for overlapping active ingredients.
 */
export function checkDuplicateActiveIngredients(
  productA: string,
  productB: string
): DuplicateCheckResult {
  const tokensA = normalizeIngredientTokens(productA);
  const tokensB = normalizeIngredientTokens(productB);
  const overlap = tokensA.filter((t) => tokensB.includes(t));

  if (overlap.length > 0) {
    return {
      overlapDetected: true,
      overlappingIngredients: overlap,
      message:
        'These products may contain the same active ingredient. Ask a pharmacist before combining them.',
      safetyNote:
        'Checking for duplicate ingredients does not replace a pharmacist review for other drug interactions or dosing.',
    };
  }

  return {
    overlapDetected: false,
    overlappingIngredients: [],
    message:
      'No matching active ingredient found between these two entries.',
    safetyNote:
      'No duplicate found does NOT mean two medicines are safe to take together. Always check with a doctor or pharmacist.',
  };
}

/**
 * Looks up verified medicine information from local demo records or, when
 * explicitly consented, the documented public OpenFDA/DailyMed drug label API.
 */
export async function lookupMedicineInfo(
  fields: MedicineLabelFields,
  options: { allowExternalLookup?: boolean } = {}
): Promise<MedicineInfoRecord | null> {
  const combinedQuery = [
    fields.activeIngredients,
    fields.genericName,
    fields.brandName,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .trim();

  if (!combinedQuery) return null;

  const queryIngredients = normalizeIngredientTokens(combinedQuery);

  // 1. Check manually verified demo records first (deterministic & offline-safe)
  const sortedRecords = [...VERIFIED_DEMO_RECORDS].sort(
    (a, b) => b.activeIngredients.length - a.activeIngredients.length
  );

  for (const record of sortedRecords) {
    const recTokens = normalizeIngredientTokens(
      `${record.genericName} ${record.activeIngredients.join(' ')}`
    );
    const allRecTokensInQuery =
      recTokens.length > 0 && recTokens.every((t) => queryIngredients.includes(t));
    const exactSynonym = record.ingredientSynonyms.some((syn) =>
      combinedQuery.includes(syn.toLowerCase())
    );
    if (allRecTokensInQuery || (exactSynonym && queryIngredients.length <= 1)) {
      return record;
    }
  }

  // 2. Optional public OpenFDA/DailyMed API lookup ONLY with explicit user consent
  if (options.allowExternalLookup && typeof fetch === 'function') {
    const searchTerm = (fields.genericName || fields.activeIngredients || fields.brandName)
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .trim();
    if (!searchTerm) return null;
    try {
      const url = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:"${encodeURIComponent(searchTerm)}"+openfda.brand_name:"${encodeURIComponent(searchTerm)}"&limit=1`;
      const resp = await fetch(url);
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        results?: Array<{
          openfda?: {
            brand_name?: string[];
            generic_name?: string[];
            route?: string[];
            dosage_form?: string[];
            spl_set_id?: string[];
          };
          indications_and_usage?: string[];
          warnings?: string[];
          adverse_reactions?: string[];
          storage_and_handling?: string[];
        }>;
      };
      const first = data.results?.[0];
      if (!first) return null;
      const splId = first.openfda?.spl_set_id?.[0];
      const today = new Date().toISOString().slice(0, 10);
      return {
        id: `openfda-${searchTerm.toLowerCase().replace(/\s+/g, '-')}`,
        medicineName:
          first.openfda?.brand_name?.[0] ||
          first.openfda?.generic_name?.[0] ||
          fields.brandName ||
          searchTerm,
        genericName: first.openfda?.generic_name?.[0] || fields.genericName || searchTerm,
        activeIngredients: first.openfda?.generic_name ?? [searchTerm],
        ingredientSynonyms: [],
        strength: fields.strength || 'See printed label',
        dosageForm: first.openfda?.dosage_form?.[0] || fields.dosageForm || 'See printed label',
        route: first.openfda?.route?.[0] || fields.route || 'See printed label',
        commonUses: (first.indications_and_usage ?? ['Check printed label or pharmacist.']).slice(0, 2),
        potentialBenefits: ['Refer to approved labeling for therapeutic use.'],
        commonSideEffects: (first.adverse_reactions ?? ['Refer to printed leaflet or pharmacist.']).slice(0, 2),
        seriousWarningSigns: (first.warnings ?? ['Seek medical advice if unusual reactions occur.']).slice(0, 2),
        importantPrecautions: ['Verify exact strength and formulation with a pharmacist before use.'],
        storageInfo: first.storage_and_handling?.[0] ?? 'Follow storage instructions printed on the package.',
        sourceName: splId ? 'DailyMed / OpenFDA Public Label API' : 'OpenFDA Public Drug Label API',
        sourceUrl: splId
          ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(splId)}`
          : 'https://open.fda.gov/apis/drug/label/',
        retrievedAt: today,
        matchType: 'general_ingredient',
        isDemoVerified: false,
      };
    } catch {
      return null;
    }
  }

  return null;
}

export function getLocalizedSummary(
  record: MedicineInfoRecord,
  lang: PreferredLanguage
) {
  const tr = record.translations?.[lang];
  return {
    commonUses: tr?.commonUses ?? record.commonUses,
    potentialBenefits: tr?.potentialBenefits ?? record.potentialBenefits,
    commonSideEffects: tr?.commonSideEffects ?? record.commonSideEffects,
    seriousWarningSigns: tr?.seriousWarningSigns ?? record.seriousWarningSigns,
    importantPrecautions: tr?.importantPrecautions ?? record.importantPrecautions,
    storageInfo: tr?.storageInfo ?? record.storageInfo,
    isTranslated: Boolean(tr),
  };
}

export function buildMedicineSearchQuery(fields: MedicineLabelFields): string {
  return [fields.brandName || fields.genericName, fields.strength, fields.dosageForm]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export function buildNearbyPharmaciesMapsUrl(
  locationQuery?: string,
  coords?: { lat: number; lng: number } | null
): string {
  if (coords) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `pharmacy near ${coords.lat},${coords.lng}`
    )}`;
  }
  const cleanLoc = locationQuery?.trim();
  const q = cleanLoc ? `pharmacy medical store in ${cleanLoc}` : 'pharmacy near me';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export const ONLINE_PHARMACY_PROVIDERS: OnlinePharmacyProvider[] = [
  {
    id: '1mg',
    name: 'Tata 1mg',
    homepageUrl: 'https://www.1mg.com/',
    supportsDirectSearch: true,
    buildSearchUrl: (query) =>
      `https://www.1mg.com/search/all?name=${encodeURIComponent(query)}`,
  },
  {
    id: 'apollo',
    name: 'Apollo Pharmacy',
    homepageUrl: 'https://www.apollopharmacy.in/',
    supportsDirectSearch: true,
    buildSearchUrl: (query) =>
      `https://www.apollopharmacy.in/search-medicines/${encodeURIComponent(query)}`,
  },
  {
    id: 'pharmeasy',
    name: 'PharmEasy',
    homepageUrl: 'https://pharmeasy.in/',
    supportsDirectSearch: true,
    buildSearchUrl: (query) =>
      `https://pharmeasy.in/search/all?name=${encodeURIComponent(query)}`,
  },
  {
    id: 'netmeds',
    name: 'Netmeds',
    homepageUrl: 'https://www.netmeds.com/',
    supportsDirectSearch: true,
    buildSearchUrl: (query) =>
      `https://www.netmeds.com/catalogsearch/result/${encodeURIComponent(query)}/all`,
  },
  {
    id: 'amazon',
    name: 'Amazon Pharmacy',
    homepageUrl: 'https://www.amazon.in/',
    supportsDirectSearch: true,
    buildSearchUrl: (query) =>
      `https://www.amazon.in/s?k=${encodeURIComponent(query)}&i=hpc`,
  },
];
