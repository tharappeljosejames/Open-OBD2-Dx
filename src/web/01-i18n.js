// Offline Regional Language Packs (#22): English, Malayalam, Tamil, Hindi, Kannada, Marathi
const LS_V54_LANG = "punchev_care_v54_lang";
const V54_I18N = {
  en: {
    name: "English",
    suiteTitle: "Pro EV Diagnostic Suite",
    scanDelta: "Delta vs Last Scan",
    ecu12v: "Cross-ECU 12V Check",
    smartClear: "Smart DTC Clear",
    chargingCurve: "Charging Curve & Limits",
    insulation: "Insulation / PTC Watch",
    fwDiff: "ECU Firmware Timeline",
    pdfPack: "Service Visit PDF Pack",
    customDash: "Custom Dashboard",
    replay: "Session Replay",
    hud: "Windshield HUD",
    perfTimer: "0–60 / 0–100 Timer",
    voiceOn: "Voice Alerts: ON",
    voiceOff: "Voice Alerts: OFF",
    auxLowWarn: "12-volt auxiliary battery is below 12.4 volts. Put the car in READY mode.",
    tempHighWarn: "Battery temperature is elevated above 45 degrees Celsius.",
    socTargetWarn: "Target state of charge reached."
  },
  ml: {
    name: "മലയാളം (Malayalam)",
    suiteTitle: "പ്രോ EV ഡയഗ്നോസ്റ്റിക് സ്യൂട്ട്",
    scanDelta: "കഴിഞ്ഞ സ്കാനുമായുള്ള മാറ്റം",
    ecu12v: "ECU 12V വോൾട്ടേജ് പരിശോധന",
    smartClear: "സ്മാർട്ട് DTC ക്ലിയർ",
    chargingCurve: "ചാർജിംഗ് കർവ് & പരിധി",
    insulation: "ഇൻസുലേഷൻ / PTC നിരീക്ഷണം",
    fwDiff: "ECU സോഫ്റ്റ്‌വെയർ ചരിത്രം",
    pdfPack: "സർവീസ് PDF റിപ്പോർട്ട്",
    customDash: "കസ്റ്റം ഡാഷ്‌ബോർഡ്",
    replay: "സെഷൻ റീപ്ലേ",
    hud: "വിൻഡ്‌ഷീൽഡ് HUD",
    perfTimer: "0–60 / 0–100 ടൈമർ",
    voiceOn: "വോയിസ് അലേർട്ട്: ON",
    voiceOff: "വോയിസ് അലേർട്ട്: OFF",
    auxLowWarn: "12 വോൾട്ട് ബാറ്ററി 12.4 വോൾട്ടിൽ താഴെയാണ്. കാർ റെഡി മോഡിൽ ഇടുക.",
    tempHighWarn: "ബാറ്ററി താപനില 45 ഡിഗ്രിക്ക് മുകളിലാണ്.",
    socTargetWarn: "ചാർജ് ലക്ഷ്യത്തിൽ എത്തി."
  },
  ta: {
    name: "தமிழ் (Tamil)",
    suiteTitle: "ப்ரோ EV கண்டறிதல் தொகுப்பு",
    scanDelta: "முந்தைய ஸ்கேன் மாற்றம்",
    ecu12v: "ECU 12V மின்னழுத்த சோதனை",
    smartClear: "ஸ்மார்ட் DTC அழிப்பு",
    chargingCurve: "சார்ஜிங் வளைவு & வரம்பு",
    insulation: "இன்சுலேஷன் / PTC கண்காணிப்பு",
    fwDiff: "ECU மென்பொருள் மாற்றம்",
    pdfPack: "சேவை PDF அறிக்கை",
    customDash: "தனிப்பயன் டாஷ்போர்டு",
    replay: "செஷன் ரீப்ளே",
    hud: "விண்ட்ஷீல்ட் HUD",
    perfTimer: "0–60 / 0–100 டைமர்",
    voiceOn: "குரல் எச்சரிக்கை: ON",
    voiceOff: "குரல் எச்சரிக்கை: OFF",
    auxLowWarn: "12 வோல்ட் பேட்டரி 12.4 வோல்ட்டுக்கு கீழ் உள்ளது. காரை ரெடி மோடில் வைக்கவும்.",
    tempHighWarn: "பேட்டரி வெப்பநிலை 45 டிகிரிக்கு மேல் உள்ளது.",
    socTargetWarn: "இலக்கு சார்ஜ் அளவை அடைந்தது."
  },
  hi: {
    name: "हिन्दी (Hindi)",
    suiteTitle: "प्रो EV डायग्नोस्टिक सुइट",
    scanDelta: "पिछले स्कैन से अंतर",
    ecu12v: "सभी ECU 12V जाँच",
    smartClear: "स्मार्ट DTC क्लियर",
    chargingCurve: "चार्जिंग कर्व और लिमिट",
    insulation: "इंसुलेशन / PTC अलर्ट",
    fwDiff: "ECU फ़र्मवेयर अंतर",
    pdfPack: "सर्विस PDF पैक",
    customDash: "कस्टम डैशबोर्ड",
    replay: "सेशन रीप्ले",
    hud: "विंडशील्ड HUD",
    perfTimer: "0–60 / 0–100 टाइमर",
    voiceOn: "वॉइस अलर्ट: ON",
    voiceOff: "वॉइस अलर्ट: OFF",
    auxLowWarn: "12 वोल्ट बैटरी 12.4 वोल्ट से कम है। कार को रेडी मोड में रखें।",
    tempHighWarn: "बैटरी का तापमान 45 डिग्री से अधिक है।",
    socTargetWarn: "लक्ष्य चार्ज स्तर पूरा हुआ।"
  },
  kn: {
    name: "ಕನ್ನಡ (Kannada)",
    suiteTitle: "ಪ್ರೋ EV ಡಯಾಗ್ನೋಸ್ಟಿಕ್ ಸೂಟ್",
    scanDelta: "ಕಳೆದ ಸ್ಕ್ಯಾನ್ ವ್ಯತ್ಯಾಸ",
    ecu12v: "ECU 12V ಪರಿಶೀಲನೆ",
    smartClear: "ಸ್ಮಾರ್ಟ್ DTC ಕ್ಲಿಯರ್",
    chargingCurve: "ಚಾರ್ಜಿಂಗ್ ಕರ್ವ್",
    insulation: "ಇನ್ಸುಲೇಶನ್ / PTC ಎಚ್ಚರಿಕೆ",
    fwDiff: "ECU ಫರ್ಮ್‌ವೇರ್ ವಿವರ",
    pdfPack: "ಸರ್ವಿಸ್ PDF ಪ್ಯಾಕ್",
    customDash: "ಕಸ್ಟಮ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
    replay: "ಸೆಶನ್ ರಿಪ್ಲೇ",
    hud: "ವಿಂಡ್‌ಶೀಲ್ಡ್ HUD",
    perfTimer: "0–60 / 0–100 ಟೈಮರ್",
    voiceOn: "ಧ್ವನಿ ಎಚ್ಚರಿಕೆ: ON",
    voiceOff: "ಧ್ವನಿ ಎಚ್ಚರಿಕೆ: OFF",
    auxLowWarn: "12 ವೋಲ್ಟ್ ಬ್ಯಾಟರಿ 12.4 ವೋಲ್ಟ್‌ಗಿಂತ ಕಡಿಮೆ ಇದೆ. ರೆಡಿ ಮೋಡ್‌ನಲ್ಲಿ ಇಡಿ.",
    tempHighWarn: "ಬ್ಯಾಟರಿ ತಾಪಮಾನ 45 ಡಿಗ್ರಿಗಿಂತ ಹೆಚ್ಚಿದೆ.",
    socTargetWarn: "ಗುರಿ ಚಾರ್ಜ್ ಮಟ್ಟ ತಲುಪಿದೆ."
  },
  mr: {
    name: "मराठी (Marathi)",
    suiteTitle: "प्रो EV डायग्नोस्टिक सुट",
    scanDelta: "मागील स्कॅनमधील बदल",
    ecu12v: "ECU 12V तपासणी",
    smartClear: "स्मार्ट DTC क्लियर",
    chargingCurve: "चार्जिंग कर्व्ह आणि मर्यादा",
    insulation: "इन्स्यूलेशन / PTC निरीक्षण",
    fwDiff: "ECU फर्मवेअर इतिहास",
    pdfPack: "सर्व्हिस PDF पॅक",
    customDash: "कस्टम डॅशबोर्ड",
    replay: "सेशन रिप्ले",
    hud: "विंडशील्ड HUD",
    perfTimer: "0–60 / 0–100 टाइमर",
    voiceOn: "व्हॉइस अलर्ट: ON",
    voiceOff: "व्हॉइस अलर्ट: OFF",
    auxLowWarn: "12 व्होल्ट बॅटरी 12.4 व्होल्टपेक्षा कमी आहे. कार रेडी मोडमध्ये ठेवा.",
    tempHighWarn: "बॅटरीचे तापमान 45 अंशांपेक्षा जास्त आहे.",
    socTargetWarn: "लक्ष्य चार्ज पातळी पूर्ण झाली."
  }
};

function v54Lang() {
  try {
    const k = localStorage.getItem(LS_V54_LANG) || "en";
    return V54_I18N[k] ? k : "en";
  } catch (_) { return "en"; }
}
function v54T(key) {
  const l = v54Lang();
  return (V54_I18N[l] && V54_I18N[l][key]) || V54_I18N.en[key] || key;
}
function v54SetLang(code) {
  if (!V54_I18N[code]) return;
  try { localStorage.setItem(LS_V54_LANG, code); } catch (_) {}
  renderV54SuiteLabels();
  if (typeof showToast === "function") showToast(`Language: ${V54_I18N[code].name}`, 1800);
}
