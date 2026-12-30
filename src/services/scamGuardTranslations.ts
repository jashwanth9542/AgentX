import type { PreferredLanguage } from '../types/agentx';

export interface ScamGuardCopy {
  title: string;
  intro: string;
  inputLabel: string;
  placeholder: string;
  check: string;
  clear: string;
  pasteClipboard: string;
  tryExample: string;
  readAdvice: string;
  stop: string;
  largerText: string;
  standardText: string;
  help: string;
  privacy: string;
  badges: [string, string, string, string];
  headings: [string, string, string, string];
  headingsEmptyPrompt: string;
  nextSteps: [string, string, string, string];
  voiceUnavailable: string;
}

export interface ScamGuardSample {
  id: string;
  label: Record<PreferredLanguage, string>;
  message: Record<PreferredLanguage, string>;
}

export const SCAM_GUARD_COPY: Record<PreferredLanguage, ScamGuardCopy> = {
  en: {
    title: 'Does this message look suspicious?',
    intro:
      'Check the warning signs before you reply. Remove real codes, account numbers and names first.',
    inputLabel: 'Message or link',
    placeholder: 'Paste a suspicious SMS, WhatsApp forward, job offer, or link here...',
    check: 'Check message',
    clear: 'Clear',
    pasteClipboard: 'Paste from Clipboard',
    tryExample: 'Try a fictional example',
    readAdvice: 'Read advice aloud',
    stop: 'Stop',
    largerText: 'Larger text',
    standardText: 'Standard text',
    help: 'Lost money to fraud in India? Contact your bank and call 1930 immediately. Keep evidence and report online.',
    privacy:
      'Local rules only. No uploads, saved messages or link visits during checks. This tool cannot verify senders or website safety. Emergency links open only when selected.',
    badges: ['Ready', 'Unverified', 'Suspicious', 'High risk'],
    headings: [
      'What to look for',
      'No clear warning signs found',
      'Pause and verify',
      'Do not act on this request',
    ],
    headingsEmptyPrompt: 'Enter a message first',
    nextSteps: [
      'Watch for requests for private codes, fees to claim prizes or pressure to act immediately.',
      'This does not prove it is safe. Local rules can miss scams. Verify unexpected requests independently.',
      'Do not click links, send money or share codes. Contact the organization through its official app or a number you already trust.',
      'Do not click links, send money or share codes. Contact the organization through its official app or a number you already trust.',
    ],
    voiceUnavailable: 'Local voice unavailable. Read the advice above.',
  },
  te: {
    title: 'ఈ మెసేజ్ అనుమానంగా ఉందా?',
    intro:
      'స్పందించే ముందు తనిఖీ చేయండి. అసలు కోడ్‌లు, ఖాతా నంబర్లు, పేర్లు తీసేయండి.',
    inputLabel: 'మెసేజ్ లేదా లింక్',
    placeholder: 'అనుమానాస్పద మెసేజ్ లేదా లింక్‌ను ఇక్కడ పేస్ట్ చేయండి...',
    check: 'తనిఖీ చేయండి',
    clear: 'తొలగించు',
    pasteClipboard: 'క్లిప్‌బోర్డ్ నుండి పేస్ట్ చేయండి',
    tryExample: 'ఉదాహరణతో ప్రయత్నించండి',
    readAdvice: 'సలహా వినండి',
    stop: 'ఆపు',
    largerText: 'పెద్ద అక్షరాలు',
    standardText: 'సాధారణ అక్షరాలు',
    help: 'మోసంలో డబ్బు పోయిందా? వెంటనే బ్యాంకుకు, 1930కి కాల్ చేయండి. ఆధారాలు ఉంచి ఆన్‌లైన్‌లో ఫిర్యాదు చేయండి.',
    privacy:
      'తనిఖీ మీ పరికరంలోనే. మెసేజ్ సేవ్ చేయదు, లింకులు తెరవదు. పంపినవారిని లేదా సైట్ భద్రతను నిర్ధారించలేదు.',
    badges: ['సిద్ధం', 'నిర్ధారణ కాలేదు', 'అనుమానాస్పదం', 'అధిక ప్రమాదం'],
    headings: [
      'ఏం గమనించాలి?',
      'స్పష్టమైన హెచ్చరికలు కనిపించలేదు',
      'ఆగి తనిఖీ చేయండి',
      'ఈ అభ్యర్థనను అనుసరించకండి',
    ],
    headingsEmptyPrompt: 'మెసేజ్ రాయండి',
    nextSteps: [
      'రహస్య కోడ్‌లు, బహుమతి కోసం డబ్బు లేదా తొందర పెట్టడం గురించి జాగ్రత్త.',
      'ఇది సురక్షితమని హామీ లేదు. కొత్త అభ్యర్థనలను విడిగా తనిఖీ చేయండి.',
      'లింకులు తెరవకండి. డబ్బు లేదా కోడ్‌లు పంపకండి. అధికారిక యాప్ లేదా నమ్మకమైన నంబర్ ద్వారా సంప్రదించండి.',
      'లింకులు తెరవకండి. డబ్బు లేదా కోడ్‌లు పంపకండి. అధికారిక యాప్ లేదా నమ్మకమైన నంబర్ ద్వారా సంప్రదించండి.',
    ],
    voiceUnavailable: 'స్థానిక వాయిస్ అందుబాటులో లేదు. పై సలహా చదవండి.',
  },
  hi: {
    title: 'क्या यह मैसेज संदिग्ध है?',
    intro:
      'जवाब देने से पहले जाँचें। असली कोड, खाता नंबर और नाम पहले हटा दें।',
    inputLabel: 'मैसेज या लिंक',
    placeholder: 'संदिग्ध मैसेज या लिंक यहाँ पेस्ट करें...',
    check: 'जाँचें',
    clear: 'मिटाएँ',
    pasteClipboard: 'क्लिपबोर्ड से पेस्ट करें',
    tryExample: 'उदाहरण आज़माएँ',
    readAdvice: 'सलाह सुनें',
    stop: 'रोकें',
    largerText: 'बड़े अक्षर',
    standardText: 'सामान्य अक्षर',
    help: 'भारत में ठगी से पैसे गए? तुरंत बैंक और 1930 पर कॉल करें। सबूत रखें और ऑनलाइन रिपोर्ट करें।',
    privacy:
      'जाँच आपके डिवाइस पर होती है। मैसेज सेव नहीं होता और लिंक नहीं खुलते। यह भेजने वाले या साइट की सुरक्षा की पुष्टि नहीं कर सकता।',
    badges: ['तैयार', 'पुष्टि नहीं हुई', 'संदिग्ध', 'अधिक जोखिम'],
    headings: [
      'क्या देखें?',
      'कोई स्पष्ट संकेत नहीं मिला',
      'रुककर जाँचें',
      'इस अनुरोध पर कार्रवाई न करें',
    ],
    headingsEmptyPrompt: 'पहले मैसेज डालें',
    nextSteps: [
      'निजी कोड की माँग, इनाम के लिए फीस और जल्दबाज़ी के दबाव से सावधान रहें।',
      'इससे सुरक्षा साबित नहीं होती। अनजान अनुरोध की अलग से पुष्टि करें।',
      'लिंक न खोलें। पैसे या कोड न भेजें। आधिकारिक ऐप या भरोसेमंद नंबर से संपर्क करें।',
      'लिंक न खोलें। पैसे या कोड न भेजें। आधिकारिक ऐप या भरोसेमंद नंबर से संपर्क करें।',
    ],
    voiceUnavailable: 'स्थानीय आवाज़ उपलब्ध नहीं है। ऊपर की सलाह पढ़ें।',
  },
};

export const SCAM_GUARD_SAMPLES: ScamGuardSample[] = [
  {
    id: 'prize',
    label: { en: 'Prize', te: 'బహుమతి', hi: 'इनाम' },
    message: {
      en: 'You won ₹25,000! Pay ₹499 now to claim your prize.',
      te: 'మీకు ₹25,000 బహుమతి వచ్చింది! వెంటనే ₹499 చెల్లించండి.',
      hi: 'आपने ₹25,000 का इनाम जीता! तुरंत ₹499 भेजें।',
    },
  },
  {
    id: 'job',
    label: { en: 'Job fee', te: 'ఉద్యోగం', hi: 'नौकरी' },
    message: {
      en: 'Job confirmed. Pay a registration fee before joining.',
      te: 'ఉద్యోగం ఖాయం. రిజిస్ట్రేషన్ ఫీజు చెల్లించండి.',
      hi: 'नौकरी पक्की। रजिस्ट्रेशन फीस जमा करें।',
    },
  },
  {
    id: 'bank',
    label: { en: 'Bank', te: 'బ్యాంకు', hi: 'बैंक' },
    message: {
      en: 'Your account will be blocked. Send your OTP immediately.',
      te: 'ఖాతా బ్లాక్ అవుతుంది. OTP వెంటనే చెప్పండి.',
      hi: 'खाता बंद होगा। अपना ओटीपी तुरंत बताएं।',
    },
  },
  {
    id: 'everyday',
    label: { en: 'Everyday', te: 'సాధారణం', hi: 'सामान्य' },
    message: {
      en: 'See you at the library at 4.',
      te: 'నాలుగు గంటలకు లైబ్రరీలో కలుద్దాం.',
      hi: 'चार बजे लाइब्रेरी में मिलेंगे।',
    },
  },
];

export const SCAM_REASON_STRINGS: Record<string, Record<PreferredLanguage, string>> = {
  secret: {
    en: 'It asks for a private code or password.',
    te: 'రహస్య కోడ్ లేదా పాస్‌వర్డ్ అడుగుతోంది.',
    hi: 'निजी कोड या पासवर्ड माँगा गया है।',
  },
  prizePay: {
    en: 'It asks for money in connection with a prize.',
    te: 'బహుమతి కోసం డబ్బు అడుగుతోంది.',
    hi: 'इनाम के लिए पैसे माँगे गए हैं।',
  },
  jobPay: {
    en: 'A job offer mentions a fee or payment.',
    te: 'ఉద్యోగం కోసం ఫీజు ప్రస్తావించింది.',
    hi: 'नौकरी के साथ भुगतान का ज़िक्र है।',
  },
  prizeOnly: {
    en: 'Unexpected prize claim. Verify the source.',
    te: 'బహుమతి నిజమో తనిఖీ చేయండి.',
    hi: 'इनाम के दावे की जाँच करें।',
  },
  remote: {
    en: 'It asks for software installation or remote access.',
    te: 'యాప్ ఇన్‌స్టాల్ లేదా రిమోట్ యాక్సెస్ అడుగుతోంది.',
    hi: 'ऐप इंस्टॉल करने या रिमोट एक्सेस देने को कहता है।',
  },
  urgent: {
    en: 'It pressures you to act quickly.',
    te: 'తొందర పెడుతోంది.',
    hi: 'जल्दी करने का दबाव है।',
  },
  oddLink: {
    en: 'The link uses a shortened or unusual address.',
    te: 'లింక్ చిన్నది లేదా అసాధారణంగా ఉంది.',
    hi: 'लिंक छोटा या असामान्य है।',
  },
  verifyLink: {
    en: 'A link appears alongside a verification or claim request.',
    te: 'ధృవీకరణ లేదా క్లెయిమ్ పేరుతో లింక్ ఉంది.',
    hi: 'सत्यापन या दावे के साथ लिंक है।',
  },
};
