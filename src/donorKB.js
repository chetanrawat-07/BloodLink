// Knowledge base for the AI Blood Donor Assistant: approved sources, eligibility/FAQ entries and the
// facility directory used by the locator. This is the SEED; administrators edit the live copy in
// Donor Assistant Management (stored by donorStore.js). Answers are only ever composed from active entries.
//
// Medical content is condensed from the NBTC "Guidelines for Blood Donor Selection & Blood Donor Referral"
// (MoHFW, 2017). It is seeded for demonstration and MUST be re-checked by the department's medical
// authority against the current guideline before go-live — see `review` on each entry.
// Text order in every array: [en, hi, pa, ur].

export const KB_SOURCES = [
  { id: "nbtc2017", title: "NBTC — Guidelines for Blood Donor Selection & Blood Donor Referral (MoHFW, 2017)", url: "https://nbtc.mohfw.gov.in/", approved: true },
  { id: "dcr1945", title: "Drugs and Cosmetics Rules, 1945 — Schedule F, Part XII-B (blood centres)", url: "https://cdsco.gov.in/", approved: true },
  { id: "eraktkosh", title: "e-RaktKosh — national blood centre portal (MoHFW)", url: "https://eraktkosh.mohfw.gov.in/", approved: true },
  { id: "portal", title: "Blood Link donor services FAQ (department-maintained)", url: "", approved: true },
];

const SEED_REVIEW = "Demo seed from NBTC 2017 — pending department medical review";

// kind: "eligibility" → preliminary eligibility guidance (disclaimer shown); "general" → general information.
// keywords: matched against the normalised question in any script; `weak` keywords score lower.
export const KB_SEED = [
  {
    id: "elig-general", kind: "eligibility", topic: "Who can donate", sources: ["nbtc2017"],
    keywords: ["eligib", "who can donate", "can i donate", "qualify", "criteria", "पात्र", "योग्य", "कौन रक्तदान", "ਯੋਗ", "ਕੌਣ ਖੂਨਦਾਨ", "اہل", "کون عطیہ"],
    weak: true,
    q: ["Who can donate blood?", "कौन रक्तदान कर सकता है?", "ਕੌਣ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹੈ?", "کون خون کا عطیہ دے سکتا ہے؟"],
    a: [
      "In general, a healthy person aged 18–65 years (first-time donors under 60), weighing at least 45 kg, with haemoglobin of at least 12.5 g/dL and normal pulse, blood pressure and temperature on the day can donate. The blood bank checks all of these at a free mini health check before donation.",
      "सामान्यतः 18–65 वर्ष (पहली बार दान करने वाले 60 वर्ष से कम) का स्वस्थ व्यक्ति, जिसका वज़न कम से कम 45 किलो हो, हीमोग्लोबिन कम से कम 12.5 ग्राम/डेसीलीटर हो और उस दिन नाड़ी, रक्तचाप व तापमान सामान्य हों, रक्तदान कर सकता है। ब्लड बैंक रक्तदान से पहले मुफ़्त जाँच में यह सब देखता है।",
      "ਆਮ ਤੌਰ 'ਤੇ 18–65 ਸਾਲ (ਪਹਿਲੀ ਵਾਰ ਦਾਨੀ 60 ਤੋਂ ਘੱਟ) ਦਾ ਤੰਦਰੁਸਤ ਵਿਅਕਤੀ, ਜਿਸ ਦਾ ਭਾਰ ਘੱਟੋ-ਘੱਟ 45 ਕਿਲੋ ਹੋਵੇ, ਹੀਮੋਗਲੋਬਿਨ ਘੱਟੋ-ਘੱਟ 12.5 ਗ੍ਰਾਮ/ਡੈਸੀਲੀਟਰ ਹੋਵੇ ਅਤੇ ਉਸ ਦਿਨ ਨਬਜ਼, ਬਲੱਡ ਪ੍ਰੈਸ਼ਰ ਤੇ ਤਾਪਮਾਨ ਆਮ ਹੋਣ, ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹੈ। ਬਲੱਡ ਬੈਂਕ ਖੂਨਦਾਨ ਤੋਂ ਪਹਿਲਾਂ ਮੁਫ਼ਤ ਜਾਂਚ ਵਿੱਚ ਇਹ ਸਭ ਵੇਖਦਾ ਹੈ।",
      "عام طور پر 18–65 سال (پہلی بار عطیہ دینے والے 60 سے کم) کا صحت مند شخص، جس کا وزن کم از کم 45 کلو ہو، ہیموگلوبن کم از کم 12.5 گرام فی ڈیسی لیٹر ہو اور اس دن نبض، بلڈ پریشر اور درجہ حرارت نارمل ہوں، عطیہ دے سکتا ہے۔ بلڈ بینک عطیے سے پہلے مفت معائنے میں یہ سب دیکھتا ہے۔",
    ],
  },
  {
    id: "elig-age", kind: "eligibility", topic: "Age", sources: ["nbtc2017"],
    keywords: ["age", "years old", "how old", "minimum age", "umar", "उम्र", "आयु", "ਉਮਰ", "عمر"],
    q: ["What is the minimum age for donating blood?", "रक्तदान के लिए न्यूनतम आयु क्या है?", "ਖੂਨਦਾਨ ਲਈ ਘੱਟੋ-ਘੱਟ ਉਮਰ ਕੀ ਹੈ?", "خون کے عطیے کے لیے کم از کم عمر کیا ہے؟"],
    a: [
      "Donors must be 18–65 years old. A first-time donor should be under 60 years of age.",
      "रक्तदाता की आयु 18 से 65 वर्ष होनी चाहिए। पहली बार रक्तदान करने वाले की आयु 60 वर्ष से कम होनी चाहिए।",
      "ਖੂਨਦਾਨੀ ਦੀ ਉਮਰ 18 ਤੋਂ 65 ਸਾਲ ਹੋਣੀ ਚਾਹੀਦੀ ਹੈ। ਪਹਿਲੀ ਵਾਰ ਖੂਨਦਾਨ ਕਰਨ ਵਾਲੇ ਦੀ ਉਮਰ 60 ਸਾਲ ਤੋਂ ਘੱਟ ਹੋਣੀ ਚਾਹੀਦੀ ਹੈ।",
      "خون کا عطیہ دینے والے کی عمر 18 سے 65 سال ہونی چاہیے۔ پہلی بار عطیہ دینے والے کی عمر 60 سال سے کم ہونی چاہیے۔",
    ],
  },
  {
    id: "elig-weight", kind: "eligibility", topic: "Weight & haemoglobin", sources: ["nbtc2017"],
    keywords: ["weight", "weigh", " kg", "kilo", "vazan", "wajan", "haemoglobin", "hemoglobin", " hb ", "वज़न", "वजन", "हीमोग्लोबिन", "ਭਾਰ", "ਹੀਮੋਗਲੋਬਿਨ", "وزن", "ہیموگلوبن"],
    q: ["What is the minimum body weight required?", "न्यूनतम वज़न कितना होना चाहिए?", "ਘੱਟੋ-ਘੱਟ ਭਾਰ ਕਿੰਨਾ ਹੋਣਾ ਚਾਹੀਦਾ ਹੈ?", "کم از کم وزن کتنا ہونا چاہیے؟"],
    a: [
      "Minimum body weight is 45 kg for a 350 ml donation and 55 kg for a 450 ml donation. Haemoglobin must be at least 12.5 g/dL — it is checked at the blood bank before every donation.",
      "350 मि.ली. रक्तदान के लिए न्यूनतम वज़न 45 किलो और 450 मि.ली. के लिए 55 किलो है। हीमोग्लोबिन कम से कम 12.5 ग्राम/डेसीलीटर होना चाहिए — हर रक्तदान से पहले ब्लड बैंक में इसकी जाँच होती है।",
      "350 ਮਿ.ਲੀ. ਖੂਨਦਾਨ ਲਈ ਘੱਟੋ-ਘੱਟ ਭਾਰ 45 ਕਿਲੋ ਅਤੇ 450 ਮਿ.ਲੀ. ਲਈ 55 ਕਿਲੋ ਹੈ। ਹੀਮੋਗਲੋਬਿਨ ਘੱਟੋ-ਘੱਟ 12.5 ਗ੍ਰਾਮ/ਡੈਸੀਲੀਟਰ ਹੋਣਾ ਚਾਹੀਦਾ ਹੈ — ਹਰ ਖੂਨਦਾਨ ਤੋਂ ਪਹਿਲਾਂ ਬਲੱਡ ਬੈਂਕ ਵਿੱਚ ਇਸ ਦੀ ਜਾਂਚ ਹੁੰਦੀ ਹੈ।",
      "350 ملی لیٹر عطیے کے لیے کم از کم وزن 45 کلو اور 450 ملی لیٹر کے لیے 55 کلو ہے۔ ہیموگلوبن کم از کم 12.5 گرام فی ڈیسی لیٹر ہونا چاہیے — ہر عطیے سے پہلے بلڈ بینک میں اس کی جانچ ہوتی ہے۔",
    ],
  },
  {
    id: "elig-interval", kind: "eligibility", topic: "Donation interval", sources: ["nbtc2017"],
    keywords: ["how often", "how frequent", "frequency", "interval", "gap between", "donate again", "next donation", "kitni baar", "कितनी बार", "अंतराल", "दोबारा", "ਕਿੰਨੀ ਵਾਰ", "ਦੁਬਾਰਾ", "کتنی بار", "دوبارہ", "وقفہ"],
    q: ["How frequently can I donate blood?", "मैं कितनी बार रक्तदान कर सकता हूँ?", "ਮੈਂ ਕਿੰਨੀ ਵਾਰ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "میں کتنی بار خون کا عطیہ دے سکتا ہوں؟"],
    a: [
      "Whole blood: at least 90 days between donations for men and 120 days for women. Platelet (apheresis) donation: at least 48 hours apart, no more than 2 times a week and 24 times a year.",
      "संपूर्ण रक्त: पुरुषों के लिए दो रक्तदानों के बीच कम से कम 90 दिन और महिलाओं के लिए 120 दिन। प्लेटलेट (एफेरेसिस) दान: कम से कम 48 घंटे का अंतर, सप्ताह में 2 और वर्ष में 24 बार से अधिक नहीं।",
      "ਪੂਰਾ ਖੂਨ: ਮਰਦਾਂ ਲਈ ਦੋ ਖੂਨਦਾਨਾਂ ਵਿਚਕਾਰ ਘੱਟੋ-ਘੱਟ 90 ਦਿਨ ਅਤੇ ਔਰਤਾਂ ਲਈ 120 ਦਿਨ। ਪਲੇਟਲੈੱਟ (ਐਫੇਰੇਸਿਸ) ਦਾਨ: ਘੱਟੋ-ਘੱਟ 48 ਘੰਟਿਆਂ ਦਾ ਫ਼ਰਕ, ਹਫ਼ਤੇ ਵਿੱਚ 2 ਅਤੇ ਸਾਲ ਵਿੱਚ 24 ਵਾਰ ਤੋਂ ਵੱਧ ਨਹੀਂ।",
      "مکمل خون: مردوں کے لیے دو عطیات کے درمیان کم از کم 90 دن اور خواتین کے لیے 120 دن۔ پلیٹ لیٹ (ایفیریسس) عطیہ: کم از کم 48 گھنٹے کا وقفہ، ہفتے میں 2 اور سال میں 24 بار سے زیادہ نہیں۔",
    ],
  },
  {
    id: "elig-illness", kind: "eligibility", topic: "Recent illness / fever", sources: ["nbtc2017"],
    keywords: ["fever", "illness", "ill ", "sick", "recover", "unwell", "flu", "cold", "malaria", "typhoid", "dengue", "chikungunya", "jaundice", "bukhar", "bimar", "बुखार", "बीमार", "मलेरिया", "टाइफाइड", "डेंगू", "पीलिया", "ਬੁਖਾਰ", "ਬਿਮਾਰ", "ਮਲੇਰੀਆ", "ਡੇਂਗੂ", "ਪੀਲੀਆ", "بخار", "بیمار", "ملیریا", "ٹائیفائیڈ", "ڈینگی", "یرقان"],
    q: ["Can I donate after recovering from a fever?", "क्या बुखार से ठीक होने के बाद मैं रक्तदान कर सकता हूँ?", "ਕੀ ਬੁਖਾਰ ਤੋਂ ਠੀਕ ਹੋਣ ਤੋਂ ਬਾਅਦ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا بخار سے صحت یاب ہونے کے بعد میں عطیہ دے سکتا ہوں؟"],
    a: [
      "Please don't donate while you are unwell. After a minor illness such as a cold or fever, wait until you have fully recovered, have no symptoms and have finished any treatment — the blood bank will confirm on the day. Some infections need a longer wait. Which illness did you have?",
      "बीमार होने पर रक्तदान न करें। सर्दी-ज़ुकाम या बुखार जैसी हल्की बीमारी के बाद तब तक प्रतीक्षा करें जब तक आप पूरी तरह ठीक न हो जाएँ, कोई लक्षण न रहे और इलाज पूरा न हो जाए — ब्लड बैंक उस दिन पुष्टि करेगा। कुछ संक्रमणों में अधिक प्रतीक्षा करनी होती है। आपको कौन सी बीमारी थी?",
      "ਬਿਮਾਰ ਹੋਣ 'ਤੇ ਖੂਨਦਾਨ ਨਾ ਕਰੋ। ਜ਼ੁਕਾਮ ਜਾਂ ਬੁਖਾਰ ਵਰਗੀ ਹਲਕੀ ਬਿਮਾਰੀ ਤੋਂ ਬਾਅਦ ਉਦੋਂ ਤੱਕ ਉਡੀਕ ਕਰੋ ਜਦੋਂ ਤੱਕ ਤੁਸੀਂ ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਨਾ ਹੋ ਜਾਓ, ਕੋਈ ਲੱਛਣ ਨਾ ਰਹੇ ਅਤੇ ਇਲਾਜ ਪੂਰਾ ਨਾ ਹੋ ਜਾਵੇ — ਬਲੱਡ ਬੈਂਕ ਉਸ ਦਿਨ ਪੁਸ਼ਟੀ ਕਰੇਗਾ। ਕੁਝ ਲਾਗਾਂ ਵਿੱਚ ਵੱਧ ਉਡੀਕ ਕਰਨੀ ਪੈਂਦੀ ਹੈ। ਤੁਹਾਨੂੰ ਕਿਹੜੀ ਬਿਮਾਰੀ ਸੀ?",
      "بیماری کی حالت میں عطیہ نہ دیں۔ نزلہ زکام یا بخار جیسی معمولی بیماری کے بعد اس وقت تک انتظار کریں جب تک آپ مکمل صحت یاب نہ ہو جائیں، کوئی علامت نہ رہے اور علاج مکمل نہ ہو جائے — بلڈ بینک اسی دن تصدیق کرے گا۔ بعض انفیکشنز میں زیادہ انتظار کرنا پڑتا ہے۔ آپ کو کون سی بیماری تھی؟",
    ],
    followUp: [
      { label: ["Cold / flu / minor fever", "सर्दी / फ़्लू / हल्का बुखार", "ਜ਼ੁਕਾਮ / ਫ਼ਲੂ / ਹਲਕਾ ਬੁਖਾਰ", "نزلہ / فلو / معمولی بخار"],
        a: ["You may donate once you are fully recovered, symptom-free and no longer taking treatment. The screening doctor makes the final decision.", "पूरी तरह ठीक होने, लक्षण न रहने और इलाज बंद होने के बाद आप रक्तदान कर सकते हैं। अंतिम निर्णय जाँच करने वाले डॉक्टर का होता है।", "ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਹੋਣ, ਲੱਛਣ ਨਾ ਰਹਿਣ ਅਤੇ ਇਲਾਜ ਬੰਦ ਹੋਣ ਤੋਂ ਬਾਅਦ ਤੁਸੀਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦੇ ਹੋ। ਅੰਤਿਮ ਫ਼ੈਸਲਾ ਜਾਂਚ ਕਰਨ ਵਾਲੇ ਡਾਕਟਰ ਦਾ ਹੁੰਦਾ ਹੈ।", "مکمل صحت یابی، علامات ختم ہونے اور علاج بند ہونے کے بعد آپ عطیہ دے سکتے ہیں۔ حتمی فیصلہ معائنہ کرنے والے ڈاکٹر کا ہوتا ہے۔"] },
      { label: ["Malaria", "मलेरिया", "ਮਲੇਰੀਆ", "ملیریا"],
        a: ["Wait 3 months after full recovery and completion of malaria treatment.", "मलेरिया का इलाज पूरा होने और पूरी तरह ठीक होने के 3 महीने बाद तक प्रतीक्षा करें।", "ਮਲੇਰੀਆ ਦਾ ਇਲਾਜ ਪੂਰਾ ਹੋਣ ਅਤੇ ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਹੋਣ ਤੋਂ 3 ਮਹੀਨੇ ਬਾਅਦ ਤੱਕ ਉਡੀਕ ਕਰੋ।", "ملیریا کا علاج مکمل ہونے اور مکمل صحت یابی کے بعد 3 مہینے انتظار کریں۔"] },
      { label: ["Typhoid", "टाइफाइड", "ਟਾਈਫਾਈਡ", "ٹائیفائیڈ"],
        a: ["Wait 12 months after full recovery from typhoid.", "टाइफाइड से पूरी तरह ठीक होने के 12 महीने बाद तक प्रतीक्षा करें।", "ਟਾਈਫਾਈਡ ਤੋਂ ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਹੋਣ ਤੋਂ 12 ਮਹੀਨੇ ਬਾਅਦ ਤੱਕ ਉਡੀਕ ਕਰੋ।", "ٹائیفائیڈ سے مکمل صحت یابی کے بعد 12 مہینے انتظار کریں۔"] },
      { label: ["Dengue / chikungunya", "डेंगू / चिकनगुनिया", "ਡੇਂਗੂ / ਚਿਕਨਗੁਨੀਆ", "ڈینگی / چکن گونیا"],
        a: ["Wait 6 months after full recovery from dengue or chikungunya.", "डेंगू या चिकनगुनिया से पूरी तरह ठीक होने के 6 महीने बाद तक प्रतीक्षा करें।", "ਡੇਂਗੂ ਜਾਂ ਚਿਕਨਗੁਨੀਆ ਤੋਂ ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਹੋਣ ਤੋਂ 6 ਮਹੀਨੇ ਬਾਅਦ ਤੱਕ ਉਡੀਕ ਕਰੋ।", "ڈینگی یا چکن گونیا سے مکمل صحت یابی کے بعد 6 مہینے انتظار کریں۔"] },
      { label: ["Jaundice / hepatitis", "पीलिया / हेपेटाइटिस", "ਪੀਲੀਆ / ਹੈਪੇਟਾਈਟਸ", "یرقان / ہیپاٹائٹس"],
        a: ["Some forms of hepatitis permanently rule out donation and others need a waiting period. Please consult the blood bank's medical officer before donating.", "हेपेटाइटिस के कुछ प्रकारों में रक्तदान स्थायी रूप से वर्जित है और कुछ में प्रतीक्षा करनी होती है। रक्तदान से पहले कृपया ब्लड बैंक के चिकित्सा अधिकारी से परामर्श करें।", "ਹੈਪੇਟਾਈਟਸ ਦੀਆਂ ਕੁਝ ਕਿਸਮਾਂ ਵਿੱਚ ਖੂਨਦਾਨ ਸਥਾਈ ਤੌਰ 'ਤੇ ਮਨ੍ਹਾ ਹੈ ਅਤੇ ਕੁਝ ਵਿੱਚ ਉਡੀਕ ਕਰਨੀ ਪੈਂਦੀ ਹੈ। ਖੂਨਦਾਨ ਤੋਂ ਪਹਿਲਾਂ ਕਿਰਪਾ ਕਰਕੇ ਬਲੱਡ ਬੈਂਕ ਦੇ ਮੈਡੀਕਲ ਅਫ਼ਸਰ ਨਾਲ ਸਲਾਹ ਕਰੋ।", "ہیپاٹائٹس کی بعض اقسام میں عطیہ مستقل طور پر ممنوع ہے اور بعض میں انتظار کرنا پڑتا ہے۔ عطیہ دینے سے پہلے براہ کرم بلڈ بینک کے میڈیکل آفیسر سے مشورہ کریں۔"], refer: true },
    ],
  },
  {
    id: "elig-medication", kind: "eligibility", topic: "Medication", sources: ["nbtc2017"],
    keywords: ["medicine", "medication", "tablet", "drug", "antibiotic", "aspirin", "painkiller", "pills", "dawai", "dawa", "दवा", "दवाई", "गोली", "ਦਵਾਈ", "ਗੋਲੀ", "دوا", "گولی"],
    q: ["Can I donate while taking medication?", "क्या दवा लेते समय मैं रक्तदान कर सकता हूँ?", "ਕੀ ਦਵਾਈ ਲੈਂਦੇ ਸਮੇਂ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا دوا لیتے ہوئے میں عطیہ دے سکتا ہوں؟"],
    a: [
      "Many routine medicines do not stop you from donating, but some do — for example antibiotics for an active infection, blood thinners, and certain acne or prostate medicines. Aspirin or similar painkillers in the last 3 days rule out platelet donation. Bring your prescriptions and tell the screening doctor about every medicine you take.",
      "कई सामान्य दवाएँ रक्तदान में बाधा नहीं हैं, पर कुछ हैं — जैसे सक्रिय संक्रमण के लिए एंटीबायोटिक, खून पतला करने वाली दवाएँ, और मुहाँसे या प्रोस्टेट की कुछ दवाएँ। पिछले 3 दिनों में एस्पिरिन या ऐसी दर्द-निवारक दवा ली हो तो प्लेटलेट दान नहीं हो सकता। अपने पर्चे साथ लाएँ और जाँच करने वाले डॉक्टर को हर दवा के बारे में बताएँ।",
      "ਕਈ ਆਮ ਦਵਾਈਆਂ ਖੂਨਦਾਨ ਵਿੱਚ ਰੁਕਾਵਟ ਨਹੀਂ, ਪਰ ਕੁਝ ਹਨ — ਜਿਵੇਂ ਸਰਗਰਮ ਲਾਗ ਲਈ ਐਂਟੀਬਾਇਓਟਿਕ, ਖੂਨ ਪਤਲਾ ਕਰਨ ਵਾਲੀਆਂ ਦਵਾਈਆਂ, ਅਤੇ ਮੁਹਾਸਿਆਂ ਜਾਂ ਪ੍ਰੋਸਟੇਟ ਦੀਆਂ ਕੁਝ ਦਵਾਈਆਂ। ਪਿਛਲੇ 3 ਦਿਨਾਂ ਵਿੱਚ ਐਸਪਰੀਨ ਜਾਂ ਅਜਿਹੀ ਦਰਦ-ਨਿਵਾਰਕ ਦਵਾਈ ਲਈ ਹੋਵੇ ਤਾਂ ਪਲੇਟਲੈੱਟ ਦਾਨ ਨਹੀਂ ਹੋ ਸਕਦਾ। ਆਪਣੀਆਂ ਪਰਚੀਆਂ ਨਾਲ ਲਿਆਓ ਅਤੇ ਜਾਂਚ ਕਰਨ ਵਾਲੇ ਡਾਕਟਰ ਨੂੰ ਹਰ ਦਵਾਈ ਬਾਰੇ ਦੱਸੋ।",
      "کئی عام دوائیں عطیے میں رکاوٹ نہیں، لیکن بعض ہیں — جیسے فعال انفیکشن کے لیے اینٹی بائیوٹک، خون پتلا کرنے والی دوائیں، اور مہاسوں یا پروسٹیٹ کی بعض دوائیں۔ پچھلے 3 دنوں میں اسپرین یا ایسی درد کش دوا لی ہو تو پلیٹ لیٹ عطیہ نہیں ہو سکتا۔ اپنے نسخے ساتھ لائیں اور معائنہ کرنے والے ڈاکٹر کو ہر دوا کے بارے میں بتائیں۔",
    ],
  },
  {
    id: "elig-surgery", kind: "eligibility", topic: "Surgery / transfusion", sources: ["nbtc2017"],
    keywords: ["surgery", "operation", "operated", "transfusion", "ऑपरेशन", "सर्जरी", "ਸਰਜਰੀ", "ਆਪ੍ਰੇਸ਼ਨ", "ਓਪਰੇਸ਼ਨ", "سرجری", "آپریشن"],
    q: ["Can I donate after surgery?", "क्या सर्जरी के बाद मैं रक्तदान कर सकता हूँ?", "ਕੀ ਸਰਜਰੀ ਤੋਂ ਬਾਅਦ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا سرجری کے بعد میں عطیہ دے سکتا ہوں؟"],
    a: [
      "Yes, after a waiting period that depends on the surgery. If you also received a blood transfusion, wait 12 months. Was it a major or a minor surgery?",
      "हाँ, सर्जरी के अनुसार कुछ समय प्रतीक्षा के बाद। यदि आपको खून भी चढ़ाया गया था, तो 12 महीने प्रतीक्षा करें। सर्जरी बड़ी थी या छोटी?",
      "ਹਾਂ, ਸਰਜਰੀ ਅਨੁਸਾਰ ਕੁਝ ਸਮਾਂ ਉਡੀਕ ਤੋਂ ਬਾਅਦ। ਜੇ ਤੁਹਾਨੂੰ ਖੂਨ ਵੀ ਚੜ੍ਹਾਇਆ ਗਿਆ ਸੀ, ਤਾਂ 12 ਮਹੀਨੇ ਉਡੀਕ ਕਰੋ। ਸਰਜਰੀ ਵੱਡੀ ਸੀ ਜਾਂ ਛੋਟੀ?",
      "ہاں، سرجری کے مطابق کچھ عرصہ انتظار کے بعد۔ اگر آپ کو خون بھی لگایا گیا تھا تو 12 مہینے انتظار کریں۔ سرجری بڑی تھی یا چھوٹی؟",
    ],
    followUp: [
      { label: ["Major surgery", "बड़ी सर्जरी", "ਵੱਡੀ ਸਰਜਰੀ", "بڑی سرجری"],
        a: ["Wait 12 months after a major surgery, and only once you have fully recovered.", "बड़ी सर्जरी के बाद 12 महीने तक प्रतीक्षा करें, और केवल पूरी तरह ठीक होने के बाद ही।", "ਵੱਡੀ ਸਰਜਰੀ ਤੋਂ ਬਾਅਦ 12 ਮਹੀਨੇ ਉਡੀਕ ਕਰੋ, ਅਤੇ ਸਿਰਫ਼ ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਹੋਣ ਤੋਂ ਬਾਅਦ।", "بڑی سرجری کے بعد 12 مہینے انتظار کریں، اور صرف مکمل صحت یابی کے بعد۔"] },
      { label: ["Minor surgery", "छोटी सर्जरी", "ਛੋਟੀ ਸਰਜਰੀ", "چھوٹی سرجری"],
        a: ["Wait 6 months after a minor surgery, once fully healed.", "छोटी सर्जरी के बाद, पूरी तरह ठीक होने पर, 6 महीने प्रतीक्षा करें।", "ਛੋਟੀ ਸਰਜਰੀ ਤੋਂ ਬਾਅਦ, ਪੂਰੀ ਤਰ੍ਹਾਂ ਠੀਕ ਹੋਣ 'ਤੇ, 6 ਮਹੀਨੇ ਉਡੀਕ ਕਰੋ।", "چھوٹی سرجری کے بعد، مکمل صحت یابی پر، 6 مہینے انتظار کریں۔"] },
      { label: ["Not sure", "पता नहीं", "ਪਤਾ ਨਹੀਂ", "معلوم نہیں"],
        a: ["Please take your discharge summary to the blood bank — the medical officer will tell you when you can donate.", "कृपया अपना डिस्चार्ज सारांश ब्लड बैंक ले जाएँ — चिकित्सा अधिकारी बताएँगे कि आप कब रक्तदान कर सकते हैं।", "ਕਿਰਪਾ ਕਰਕੇ ਆਪਣਾ ਡਿਸਚਾਰਜ ਸਾਰ ਬਲੱਡ ਬੈਂਕ ਲੈ ਜਾਓ — ਮੈਡੀਕਲ ਅਫ਼ਸਰ ਦੱਸਣਗੇ ਕਿ ਤੁਸੀਂ ਕਦੋਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦੇ ਹੋ।", "براہ کرم اپنا ڈسچارج خلاصہ بلڈ بینک لے جائیں — میڈیکل آفیسر بتائیں گے کہ آپ کب عطیہ دے سکتے ہیں۔"], refer: true },
    ],
  },
  {
    id: "elig-vaccine", kind: "eligibility", topic: "Vaccination", sources: ["nbtc2017"],
    keywords: ["vaccin", "vaccine", "jab", "booster", "rabies", "covid", "teeka", "tika", "टीका", "वैक्सीन", "टीकाकरण", "ਟੀਕਾ", "ਵੈਕਸੀਨ", "ویکسین", "ٹیکہ"],
    q: ["Can I donate if I recently received a vaccination?", "क्या हाल ही में टीका लगवाने के बाद मैं रक्तदान कर सकता हूँ?", "ਕੀ ਹਾਲ ਹੀ ਵਿੱਚ ਟੀਕਾ ਲਗਵਾਉਣ ਤੋਂ ਬਾਅਦ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا حال ہی میں ویکسین لگوانے کے بعد میں عطیہ دے سکتا ہوں؟"],
    a: [
      "It depends on the vaccine. Many inactivated vaccines need no waiting period if you feel well; live vaccines need a wait of a few weeks; rabies vaccination after an animal bite means waiting 1 year. Tell the screening staff which vaccine you received and when.",
      "यह टीके पर निर्भर करता है। कई निष्क्रिय (इनएक्टिवेटेड) टीकों के बाद, यदि आप स्वस्थ हैं, प्रतीक्षा नहीं करनी होती; जीवित (लाइव) टीकों के बाद कुछ सप्ताह प्रतीक्षा करनी होती है; जानवर के काटने के बाद रेबीज़ टीके पर 1 वर्ष प्रतीक्षा करनी होती है। जाँच कर्मियों को बताएँ कि आपको कौन सा टीका कब लगा।",
      "ਇਹ ਟੀਕੇ 'ਤੇ ਨਿਰਭਰ ਕਰਦਾ ਹੈ। ਕਈ ਨਿਸ਼ਕਿਰਿਆ (ਇਨਐਕਟੀਵੇਟਿਡ) ਟੀਕਿਆਂ ਤੋਂ ਬਾਅਦ, ਜੇ ਤੁਸੀਂ ਠੀਕ ਹੋ, ਉਡੀਕ ਨਹੀਂ ਕਰਨੀ ਪੈਂਦੀ; ਜੀਵਤ (ਲਾਈਵ) ਟੀਕਿਆਂ ਤੋਂ ਬਾਅਦ ਕੁਝ ਹਫ਼ਤੇ ਉਡੀਕ ਕਰਨੀ ਪੈਂਦੀ ਹੈ; ਜਾਨਵਰ ਦੇ ਕੱਟਣ ਤੋਂ ਬਾਅਦ ਰੇਬੀਜ਼ ਟੀਕੇ 'ਤੇ 1 ਸਾਲ ਉਡੀਕ ਕਰਨੀ ਪੈਂਦੀ ਹੈ। ਜਾਂਚ ਕਰਮਚਾਰੀਆਂ ਨੂੰ ਦੱਸੋ ਕਿ ਤੁਹਾਨੂੰ ਕਿਹੜਾ ਟੀਕਾ ਕਦੋਂ ਲੱਗਿਆ।",
      "یہ ویکسین پر منحصر ہے۔ کئی غیر فعال (ان ایکٹیویٹڈ) ویکسینز کے بعد، اگر آپ ٹھیک ہیں، انتظار نہیں کرنا پڑتا؛ زندہ (لائیو) ویکسینز کے بعد چند ہفتے انتظار کرنا پڑتا ہے؛ جانور کے کاٹنے کے بعد ریبیز ویکسین پر 1 سال انتظار کرنا پڑتا ہے۔ معائنہ عملے کو بتائیں کہ آپ کو کون سی ویکسین کب لگی۔",
    ],
  },
  {
    id: "elig-travel", kind: "eligibility", topic: "Travel", sources: ["nbtc2017"],
    keywords: ["travel", "trip", "abroad", "visited", "journey", "yatra", "यात्रा", "विदेश", "सफ़र", "ਯਾਤਰਾ", "ਸਫ਼ਰ", "ਵਿਦੇਸ਼", "سفر", "بیرون ملک"],
    q: ["Can I donate after travelling?", "क्या यात्रा के बाद मैं रक्तदान कर सकता हूँ?", "ਕੀ ਯਾਤਰਾ ਤੋਂ ਬਾਅਦ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا سفر کے بعد میں عطیہ دے سکتا ہوں؟"],
    a: [
      "Travel by itself usually does not stop you from donating. Travel to an area with malaria, dengue or another outbreak may need a waiting period. Tell the screening staff where and when you travelled, and whether you had any fever afterwards.",
      "केवल यात्रा से सामान्यतः रक्तदान नहीं रुकता। मलेरिया, डेंगू या किसी अन्य प्रकोप वाले क्षेत्र की यात्रा के बाद प्रतीक्षा करनी पड़ सकती है। जाँच कर्मियों को बताएँ कि आपने कहाँ और कब यात्रा की, और क्या बाद में बुखार हुआ।",
      "ਸਿਰਫ਼ ਯਾਤਰਾ ਨਾਲ ਆਮ ਤੌਰ 'ਤੇ ਖੂਨਦਾਨ ਨਹੀਂ ਰੁਕਦਾ। ਮਲੇਰੀਆ, ਡੇਂਗੂ ਜਾਂ ਕਿਸੇ ਹੋਰ ਪ੍ਰਕੋਪ ਵਾਲੇ ਖੇਤਰ ਦੀ ਯਾਤਰਾ ਤੋਂ ਬਾਅਦ ਉਡੀਕ ਕਰਨੀ ਪੈ ਸਕਦੀ ਹੈ। ਜਾਂਚ ਕਰਮਚਾਰੀਆਂ ਨੂੰ ਦੱਸੋ ਕਿ ਤੁਸੀਂ ਕਿੱਥੇ ਅਤੇ ਕਦੋਂ ਯਾਤਰਾ ਕੀਤੀ, ਅਤੇ ਕੀ ਬਾਅਦ ਵਿੱਚ ਬੁਖਾਰ ਹੋਇਆ।",
      "صرف سفر سے عام طور پر عطیہ نہیں رکتا۔ ملیریا، ڈینگی یا کسی اور وبا والے علاقے کے سفر کے بعد انتظار کرنا پڑ سکتا ہے۔ معائنہ عملے کو بتائیں کہ آپ نے کہاں اور کب سفر کیا، اور کیا بعد میں بخار ہوا۔",
    ],
  },
  {
    id: "elig-tattoo", kind: "eligibility", topic: "Tattoo / piercing", sources: ["nbtc2017"],
    keywords: ["tattoo", "piercing", "pierced", "टैटू", "गोदना", "ਟੈਟੂ", "ٹیٹو"],
    q: ["Can I donate after getting a tattoo or piercing?", "क्या टैटू या पियर्सिंग के बाद मैं रक्तदान कर सकता हूँ?", "ਕੀ ਟੈਟੂ ਜਾਂ ਪੀਅਰਸਿੰਗ ਤੋਂ ਬਾਅਦ ਮੈਂ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا ٹیٹو یا پیئرسنگ کے بعد میں عطیہ دے سکتا ہوں؟"],
    a: [
      "Wait 12 months after a tattoo or body piercing before donating.",
      "टैटू या शरीर पर पियर्सिंग के बाद रक्तदान से पहले 12 महीने प्रतीक्षा करें।",
      "ਟੈਟੂ ਜਾਂ ਸਰੀਰ 'ਤੇ ਪੀਅਰਸਿੰਗ ਤੋਂ ਬਾਅਦ ਖੂਨਦਾਨ ਤੋਂ ਪਹਿਲਾਂ 12 ਮਹੀਨੇ ਉਡੀਕ ਕਰੋ।",
      "ٹیٹو یا جسم پر پیئرسنگ کے بعد عطیہ دینے سے پہلے 12 مہینے انتظار کریں۔",
    ],
  },
  {
    id: "elig-pregnancy", kind: "eligibility", topic: "Pregnancy & breastfeeding", sources: ["nbtc2017"],
    keywords: ["pregnan", "delivery", "breastfeed", "breast feed", "abortion", "miscarriage", "गर्भ", "प्रेगनेंसी", "स्तनपान", "प्रसव", "ਗਰਭ", "ਦੁੱਧ ਚੁੰਘਾ", "حمل", "دودھ پلا", "زچگی"],
    q: ["Can I donate during pregnancy or after delivery?", "क्या गर्भावस्था में या प्रसव के बाद रक्तदान कर सकती हूँ?", "ਕੀ ਗਰਭ ਦੌਰਾਨ ਜਾਂ ਜਣੇਪੇ ਤੋਂ ਬਾਅਦ ਖੂਨਦਾਨ ਕਰ ਸਕਦੀ ਹਾਂ?", "کیا حمل کے دوران یا زچگی کے بعد عطیہ دے سکتی ہوں؟"],
    a: [
      "Please don't donate while pregnant, while breastfeeding, or for 12 months after delivery. After a miscarriage or abortion, wait 6 months.",
      "गर्भावस्था में, स्तनपान के दौरान, या प्रसव के 12 महीने बाद तक रक्तदान न करें। गर्भपात के बाद 6 महीने प्रतीक्षा करें।",
      "ਗਰਭ ਦੌਰਾਨ, ਦੁੱਧ ਚੁੰਘਾਉਣ ਦੌਰਾਨ, ਜਾਂ ਜਣੇਪੇ ਤੋਂ 12 ਮਹੀਨੇ ਬਾਅਦ ਤੱਕ ਖੂਨਦਾਨ ਨਾ ਕਰੋ। ਗਰਭਪਾਤ ਤੋਂ ਬਾਅਦ 6 ਮਹੀਨੇ ਉਡੀਕ ਕਰੋ।",
      "حمل کے دوران، دودھ پلانے کے دوران، یا زچگی کے 12 مہینے بعد تک عطیہ نہ دیں۔ اسقاط حمل کے بعد 6 مہینے انتظار کریں۔",
    ],
  },
  {
    id: "elig-conditions", kind: "eligibility", topic: "Diabetes & blood pressure", sources: ["nbtc2017"],
    keywords: ["diabet", "sugar", "insulin", "blood pressure", " bp ", "hypertension", "thyroid", "मधुमेह", "शुगर", "डायबिटीज", "ब्लड प्रेशर", "रक्तचाप", "ਸ਼ੂਗਰ", "ਬਲੱਡ ਪ੍ਰੈਸ਼ਰ", "شوگر", "ذیابیطس", "بلڈ پریشر"],
    q: ["Can I donate if I have diabetes or high blood pressure?", "क्या मधुमेह या उच्च रक्तचाप होने पर रक्तदान कर सकता हूँ?", "ਕੀ ਸ਼ੂਗਰ ਜਾਂ ਹਾਈ ਬਲੱਡ ਪ੍ਰੈਸ਼ਰ ਹੋਣ 'ਤੇ ਖੂਨਦਾਨ ਕਰ ਸਕਦਾ ਹਾਂ?", "کیا ذیابیطس یا ہائی بلڈ پریشر میں عطیہ دے سکتا ہوں؟"],
    a: [
      "People whose diabetes is controlled by diet or tablets may be able to donate; people on insulin cannot. Blood pressure is checked before donation and must be within the accepted range on the day (about 100–140 systolic and 60–90 diastolic). The medical officer decides based on your condition and medicines.",
      "जिनका मधुमेह आहार या गोलियों से नियंत्रित है, वे रक्तदान कर सकते हैं; इंसुलिन लेने वाले नहीं कर सकते। रक्तदान से पहले रक्तचाप जाँचा जाता है और उस दिन स्वीकार्य सीमा (लगभग 100–140 सिस्टोलिक और 60–90 डायस्टोलिक) में होना चाहिए। आपकी स्थिति और दवाओं के आधार पर चिकित्सा अधिकारी निर्णय लेते हैं।",
      "ਜਿਨ੍ਹਾਂ ਦੀ ਸ਼ੂਗਰ ਖੁਰਾਕ ਜਾਂ ਗੋਲੀਆਂ ਨਾਲ ਕਾਬੂ ਵਿੱਚ ਹੈ, ਉਹ ਖੂਨਦਾਨ ਕਰ ਸਕਦੇ ਹਨ; ਇਨਸੁਲਿਨ ਲੈਣ ਵਾਲੇ ਨਹੀਂ ਕਰ ਸਕਦੇ। ਖੂਨਦਾਨ ਤੋਂ ਪਹਿਲਾਂ ਬਲੱਡ ਪ੍ਰੈਸ਼ਰ ਜਾਂਚਿਆ ਜਾਂਦਾ ਹੈ ਅਤੇ ਉਸ ਦਿਨ ਮਨਜ਼ੂਰ ਹੱਦ (ਲਗਭਗ 100–140 ਸਿਸਟੋਲਿਕ ਅਤੇ 60–90 ਡਾਇਸਟੋਲਿਕ) ਵਿੱਚ ਹੋਣਾ ਚਾਹੀਦਾ ਹੈ। ਤੁਹਾਡੀ ਹਾਲਤ ਅਤੇ ਦਵਾਈਆਂ ਅਨੁਸਾਰ ਮੈਡੀਕਲ ਅਫ਼ਸਰ ਫ਼ੈਸਲਾ ਕਰਦੇ ਹਨ।",
      "جن کی ذیابیطس غذا یا گولیوں سے قابو میں ہے وہ عطیہ دے سکتے ہیں؛ انسولین لینے والے نہیں دے سکتے۔ عطیے سے پہلے بلڈ پریشر چیک کیا جاتا ہے اور اس دن قابلِ قبول حد (تقریباً 100–140 سسٹولک اور 60–90 ڈائسٹولک) میں ہونا چاہیے۔ آپ کی حالت اور دواؤں کی بنیاد پر میڈیکل آفیسر فیصلہ کرتے ہیں۔",
    ],
  },
  {
    id: "faq-process", kind: "general", topic: "Donation process", sources: ["nbtc2017", "portal"],
    keywords: ["process", "procedure", "how long", "what happens", "steps", "how is blood", "kaise", "प्रक्रिया", "कितना समय", "कैसे होता", "ਪ੍ਰਕਿਰਿਆ", "ਕਿੰਨਾ ਸਮਾਂ", "طریقہ کار", "کتنا وقت"],
    q: ["What happens when I donate blood?", "रक्तदान के समय क्या होता है?", "ਖੂਨਦਾਨ ਵੇਲੇ ਕੀ ਹੁੰਦਾ ਹੈ?", "عطیہ دیتے وقت کیا ہوتا ہے؟"],
    a: [
      "Registration, a short confidential health questionnaire, a mini check-up (weight, haemoglobin, blood pressure, pulse, temperature), then the donation itself, which takes about 8–10 minutes for 350–450 ml. Plan about 30–45 minutes in total, including rest and refreshments. Bring a photo ID.",
      "पंजीकरण, एक छोटी गोपनीय स्वास्थ्य प्रश्नावली, छोटी जाँच (वज़न, हीमोग्लोबिन, रक्तचाप, नाड़ी, तापमान), फिर रक्तदान, जिसमें 350–450 मि.ली. के लिए लगभग 8–10 मिनट लगते हैं। आराम और जलपान सहित कुल 30–45 मिनट का समय रखें। फ़ोटो पहचान पत्र साथ लाएँ।",
      "ਰਜਿਸਟ੍ਰੇਸ਼ਨ, ਇੱਕ ਛੋਟੀ ਗੁਪਤ ਸਿਹਤ ਪ੍ਰਸ਼ਨਾਵਲੀ, ਛੋਟੀ ਜਾਂਚ (ਭਾਰ, ਹੀਮੋਗਲੋਬਿਨ, ਬਲੱਡ ਪ੍ਰੈਸ਼ਰ, ਨਬਜ਼, ਤਾਪਮਾਨ), ਫਿਰ ਖੂਨਦਾਨ, ਜਿਸ ਵਿੱਚ 350–450 ਮਿ.ਲੀ. ਲਈ ਲਗਭਗ 8–10 ਮਿੰਟ ਲੱਗਦੇ ਹਨ। ਆਰਾਮ ਅਤੇ ਨਾਸ਼ਤੇ ਸਮੇਤ ਕੁੱਲ 30–45 ਮਿੰਟ ਰੱਖੋ। ਫ਼ੋਟੋ ਪਛਾਣ ਪੱਤਰ ਨਾਲ ਲਿਆਓ।",
      "رجسٹریشن، ایک مختصر خفیہ صحت سوالنامہ، مختصر معائنہ (وزن، ہیموگلوبن، بلڈ پریشر، نبض، درجہ حرارت)، پھر عطیہ، جس میں 350–450 ملی لیٹر کے لیے تقریباً 8–10 منٹ لگتے ہیں۔ آرام اور ریفریشمنٹ سمیت کل 30–45 منٹ رکھیں۔ تصویری شناختی کارڈ ساتھ لائیں۔",
    ],
  },
  {
    id: "faq-aftercare", kind: "general", topic: "After donation", sources: ["nbtc2017", "portal"],
    keywords: ["after donat", "aftercare", "after giving blood", "dizzy", "faint", "chakkar", "दान के बाद", "रक्तदान के बाद", "चक्कर", "ਦਾਨ ਤੋਂ ਬਾਅਦ", "ਚੱਕਰ", "عطیے کے بعد", "چکر"],
    q: ["What should I do after donating?", "रक्तदान के बाद मुझे क्या करना चाहिए?", "ਖੂਨਦਾਨ ਤੋਂ ਬਾਅਦ ਮੈਨੂੰ ਕੀ ਕਰਨਾ ਚਾਹੀਦਾ ਹੈ?", "عطیے کے بعد مجھے کیا کرنا چاہیے؟"],
    a: [
      "Rest for 10–15 minutes and have the refreshments offered. Drink plenty of fluids for the next 24 hours, avoid heavy exercise or lifting with that arm for the rest of the day, and keep the bandage on for a few hours. If you feel dizzy, lie down with your legs raised and tell the staff or call the blood bank.",
      "10–15 मिनट आराम करें और दिया गया जलपान लें। अगले 24 घंटे खूब तरल पदार्थ पिएँ, उस दिन भारी व्यायाम या उस हाथ से भारी वज़न उठाने से बचें, और पट्टी कुछ घंटे लगी रहने दें। चक्कर आए तो पैर ऊपर करके लेट जाएँ और कर्मचारियों को बताएँ या ब्लड बैंक को फ़ोन करें।",
      "10–15 ਮਿੰਟ ਆਰਾਮ ਕਰੋ ਅਤੇ ਦਿੱਤਾ ਨਾਸ਼ਤਾ ਲਓ। ਅਗਲੇ 24 ਘੰਟੇ ਖੂਬ ਤਰਲ ਪਦਾਰਥ ਪੀਓ, ਉਸ ਦਿਨ ਭਾਰੀ ਕਸਰਤ ਜਾਂ ਉਸ ਬਾਂਹ ਨਾਲ ਭਾਰ ਚੁੱਕਣ ਤੋਂ ਬਚੋ, ਅਤੇ ਪੱਟੀ ਕੁਝ ਘੰਟੇ ਲੱਗੀ ਰਹਿਣ ਦਿਓ। ਚੱਕਰ ਆਵੇ ਤਾਂ ਲੱਤਾਂ ਉੱਪਰ ਕਰਕੇ ਲੇਟ ਜਾਓ ਅਤੇ ਕਰਮਚਾਰੀਆਂ ਨੂੰ ਦੱਸੋ ਜਾਂ ਬਲੱਡ ਬੈਂਕ ਨੂੰ ਫ਼ੋਨ ਕਰੋ।",
      "10–15 منٹ آرام کریں اور دی گئی ریفریشمنٹ لیں۔ اگلے 24 گھنٹے خوب پانی اور مشروبات پئیں، اس دن بھاری ورزش یا اس بازو سے وزن اٹھانے سے گریز کریں، اور پٹی چند گھنٹے لگی رہنے دیں۔ چکر آئے تو ٹانگیں اوپر کر کے لیٹ جائیں اور عملے کو بتائیں یا بلڈ بینک کو فون کریں۔",
    ],
  },
  {
    id: "faq-safety", kind: "general", topic: "Is donating safe?", sources: ["nbtc2017", "dcr1945"],
    keywords: ["safe", "safety", "risk", "needle", "infection", "hurt", "pain", "harm", "weak", "सुरक्षित", "दर्द", "कमज़ोरी", "सुई", "ਸੁਰੱਖਿਅਤ", "ਦਰਦ", "ਕਮਜ਼ੋਰੀ", "محفوظ", "درد", "کمزوری"],
    q: ["Is donating blood safe?", "क्या रक्तदान सुरक्षित है?", "ਕੀ ਖੂਨਦਾਨ ਸੁਰੱਖਿਅਤ ਹੈ?", "کیا خون کا عطیہ محفوظ ہے؟"],
    a: [
      "Yes. A new sterile, single-use needle and bag are used for every donor, so you cannot catch an infection by donating. You may feel a brief pinch. Your body replaces the fluid within 24–48 hours and the red cells within a few weeks.",
      "हाँ। हर दाता के लिए नई, कीटाणुरहित, एक बार उपयोग होने वाली सुई और थैली इस्तेमाल होती है, इसलिए रक्तदान से कोई संक्रमण नहीं हो सकता। हल्की चुभन महसूस हो सकती है। शरीर 24–48 घंटे में तरल और कुछ सप्ताह में लाल रक्त कोशिकाएँ फिर से बना लेता है।",
      "ਹਾਂ। ਹਰ ਦਾਨੀ ਲਈ ਨਵੀਂ, ਕੀਟਾਣੂ-ਰਹਿਤ, ਇੱਕ ਵਾਰ ਵਰਤੀ ਜਾਣ ਵਾਲੀ ਸੂਈ ਅਤੇ ਥੈਲੀ ਵਰਤੀ ਜਾਂਦੀ ਹੈ, ਇਸ ਲਈ ਖੂਨਦਾਨ ਨਾਲ ਕੋਈ ਲਾਗ ਨਹੀਂ ਲੱਗ ਸਕਦੀ। ਹਲਕੀ ਚੁਭਨ ਮਹਿਸੂਸ ਹੋ ਸਕਦੀ ਹੈ। ਸਰੀਰ 24–48 ਘੰਟਿਆਂ ਵਿੱਚ ਤਰਲ ਅਤੇ ਕੁਝ ਹਫ਼ਤਿਆਂ ਵਿੱਚ ਲਾਲ ਖੂਨ ਕੋਸ਼ਿਕਾਵਾਂ ਮੁੜ ਬਣਾ ਲੈਂਦਾ ਹੈ।",
      "جی ہاں۔ ہر ڈونر کے لیے نئی، جراثیم سے پاک، ایک بار استعمال ہونے والی سوئی اور تھیلی استعمال ہوتی ہے، اس لیے عطیے سے کوئی انفیکشن نہیں ہو سکتا۔ ہلکی چبھن محسوس ہو سکتی ہے۔ جسم 24–48 گھنٹوں میں سیال اور چند ہفتوں میں سرخ خلیے دوبارہ بنا لیتا ہے۔",
    ],
  },
  {
    id: "faq-groups", kind: "general", topic: "Blood groups", sources: ["nbtc2017"],
    keywords: ["universal", "which blood group", "blood type", "compatible", "rare group", "rh negative", "कौन सा ब्लड ग्रुप", "रक्त समूह", "ਖੂਨ ਸਮੂਹ", "بلڈ گروپ کون"],
    q: ["Which blood groups are needed?", "किन ब्लड ग्रुप की ज़रूरत होती है?", "ਕਿਹੜੇ ਬਲੱਡ ਗਰੁੱਪਾਂ ਦੀ ਲੋੜ ਹੁੰਦੀ ਹੈ?", "کن بلڈ گروپس کی ضرورت ہوتی ہے؟"],
    a: [
      "Every blood group is needed. Rh-negative groups (such as O-negative) are less common, so regular Rh-negative donors are especially valuable. Matching blood to a patient is always done by the blood bank through cross-matching — never by donors or families.",
      "हर ब्लड ग्रुप की ज़रूरत होती है। Rh-नेगेटिव ग्रुप (जैसे O-नेगेटिव) कम पाए जाते हैं, इसलिए नियमित Rh-नेगेटिव दाता विशेष रूप से महत्वपूर्ण हैं। मरीज़ के लिए रक्त का मिलान हमेशा ब्लड बैंक क्रॉस-मैचिंग से करता है — दाता या परिवार नहीं।",
      "ਹਰ ਬਲੱਡ ਗਰੁੱਪ ਦੀ ਲੋੜ ਹੁੰਦੀ ਹੈ। Rh-ਨੈਗੇਟਿਵ ਗਰੁੱਪ (ਜਿਵੇਂ O-ਨੈਗੇਟਿਵ) ਘੱਟ ਮਿਲਦੇ ਹਨ, ਇਸ ਲਈ ਨਿਯਮਤ Rh-ਨੈਗੇਟਿਵ ਦਾਨੀ ਖ਼ਾਸ ਤੌਰ 'ਤੇ ਕੀਮਤੀ ਹਨ। ਮਰੀਜ਼ ਲਈ ਖੂਨ ਦਾ ਮਿਲਾਨ ਹਮੇਸ਼ਾ ਬਲੱਡ ਬੈਂਕ ਕਰਾਸ-ਮੈਚਿੰਗ ਰਾਹੀਂ ਕਰਦਾ ਹੈ — ਦਾਨੀ ਜਾਂ ਪਰਿਵਾਰ ਨਹੀਂ।",
      "ہر بلڈ گروپ کی ضرورت ہوتی ہے۔ Rh-نیگیٹو گروپ (جیسے O-نیگیٹو) کم پائے جاتے ہیں، اس لیے باقاعدہ Rh-نیگیٹو ڈونرز خاص طور پر قیمتی ہیں۔ مریض کے لیے خون کا ملان ہمیشہ بلڈ بینک کراس میچنگ کے ذریعے کرتا ہے — ڈونر یا خاندان نہیں۔",
    ],
  },
  {
    id: "faq-eraktkosh", kind: "general", topic: "Finding blood bank data nationally", sources: ["eraktkosh"],
    keywords: ["eraktkosh", "e-raktkosh", "rakt kosh", "national portal", "ई-रक्तकोष", "ਈ-ਰਕਤਕੋਸ਼", "ای رکت کوش"],
    q: ["What is e-RaktKosh?", "ई-रक्तकोष क्या है?", "ਈ-ਰਕਤਕੋਸ਼ ਕੀ ਹੈ?", "ای رکت کوش کیا ہے؟"],
    a: [
      "e-RaktKosh is the Ministry of Health's national portal for blood centres. It is not yet connected to this assistant, so stock shown on e-RaktKosh is not repeated here.",
      "ई-रक्तकोष स्वास्थ्य मंत्रालय का ब्लड सेंटरों के लिए राष्ट्रीय पोर्टल है। यह अभी इस सहायक से जुड़ा नहीं है, इसलिए ई-रक्तकोष का स्टॉक यहाँ नहीं दिखाया जाता।",
      "ਈ-ਰਕਤਕੋਸ਼ ਸਿਹਤ ਮੰਤਰਾਲੇ ਦਾ ਬਲੱਡ ਸੈਂਟਰਾਂ ਲਈ ਰਾਸ਼ਟਰੀ ਪੋਰਟਲ ਹੈ। ਇਹ ਅਜੇ ਇਸ ਸਹਾਇਕ ਨਾਲ ਜੁੜਿਆ ਨਹੀਂ, ਇਸ ਲਈ ਈ-ਰਕਤਕੋਸ਼ ਦਾ ਸਟਾਕ ਇੱਥੇ ਨਹੀਂ ਦਿਖਾਇਆ ਜਾਂਦਾ।",
      "ای رکت کوش وزارتِ صحت کا بلڈ سینٹرز کے لیے قومی پورٹل ہے۔ یہ ابھی اس اسسٹنٹ سے منسلک نہیں، اس لیے ای رکت کوش کا اسٹاک یہاں نہیں دکھایا جاتا۔",
    ],
  },
].map((e) => ({ ...e, active: true, review: SEED_REVIEW, version: 1 }));

// Conditions that may permanently or long-term exclude donation: the assistant never assesses these,
// it refers the person to a medical officer and does not log what they typed.
export const REFER_TERMS = [
  "hiv", "aids", "hepatitis b", "hepatitis c", "hep b", "hep c", "cancer", "heart disease", "heart attack", "heart problem",
  "epilep", "seizure", "fits", "tuberculosis", " tb ", "kidney disease", "dialysis", "thalass", "haemophilia", "hemophilia", "stroke",
  "एचआईवी", "एड्स", "कैंसर", "दिल की बीमारी", "हृदय रोग", "मिर्गी", "टीबी", "किडनी", "थैलेसीमिया",
  "ਐੱਚਆਈਵੀ", "ਕੈਂਸਰ", "ਦਿਲ ਦੀ ਬਿਮਾਰੀ", "ਮਿਰਗੀ", "ਟੀਬੀ", "ਗੁਰਦੇ",
  "ایچ آئی وی", "ایڈز", "کینسر", "دل کی بیماری", "مرگی", "ٹی بی", "گردے",
];

// Facility directory for the locator: contact layer on top of the facility master (networkData FACILITIES).
// All entries are DEMONSTRATION data and marked unverified; administrators mark them verified after checking.
// Phone numbers are the ones already used in the portal's demo centre list; null = not listed (never invented).
export const DIRECTORY = {
  "JK-JMU-GMC": { address: "Government Medical College Hospital, Bakshi Nagar, Jammu", pin: "180001", phone: "0191-2584290", open24: true, appointments: true },
  "JK-SXR-SKIMS": { address: "SKIMS, Soura, Srinagar", pin: "190011", phone: "0194-2401013", open24: true, appointments: true },
  "JK-SXR-SMHS": { address: "SMHS Hospital, Karan Nagar, Srinagar", pin: "190010", phone: "0194-2452013", open24: true, appointments: true },
  "JK-ANT-GMC": { address: "GMC Associated Hospital, Anantnag", pin: "192101", phone: "01932-222354", open24: false, appointments: false },
  "JK-KTH-DH": { address: "District Hospital, Kathua", pin: "184101", phone: "01922-234105", open24: false, appointments: false },
  "JK-BRM-GMC": { address: "GMC Associated Hospital, Baramulla", pin: "193101", phone: null, open24: false, appointments: false },
  "LA-LEH-SNM": { address: "Sonam Norboo Memorial Hospital, Leh", pin: "194101", phone: "01982-252014", open24: true, appointments: true },
  "LA-KGL-DH": { address: "District Hospital, Kargil", pin: "194103", phone: "01985-232216", open24: true, appointments: false },
  "LA-NUB-CHC": { address: "Community Health Centre, Diskit, Nubra", pin: "194401", phone: "01980-220011", open24: false, appointments: false },
  "PB-ASR-GMC": { address: "Government Medical College, Amritsar", pin: "143001", phone: "0183-2426918", open24: true, appointments: true },
  "PB-LDH-DMC": { address: "Dayanand Medical College & Hospital, Ludhiana", pin: "141001", phone: "0161-4687555", open24: true, appointments: true },
  "PB-PTA-RH": { address: "Government Rajindra Hospital, Patiala", pin: "147001", phone: "0175-2212018", open24: true, appointments: true },
  "PB-JAL-CH": { address: "Civil Hospital, Jalandhar", pin: "144001", phone: "0181-2224845", open24: false, appointments: false },
  "PB-BTI-AIIMS": { address: "AIIMS Bathinda", pin: "151001", phone: "0164-2867100", open24: true, appointments: true },
};

// Extra place words that map to a district (cities/towns not named after the district).
export const PLACE_ALIASES = { nubra: "leh", diskit: "leh", soura: "srinagar", "karan nagar": "srinagar", "bakshi nagar": "jammu", "gandhinagar": "jammu", "sopore": "baramulla" };

// Appointment scheduling (demonstration scheduling system): published daily slots per participating facility.
export const SLOT_TIMES = ["09:30", "10:30", "11:30", "14:00", "15:00"];
export const SLOT_CAPACITY = 2;
export const BOOKING_WINDOW_DAYS = 14;
