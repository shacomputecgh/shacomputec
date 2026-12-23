/**
 * Full phrases for school subjects and a few very common headings.
 * Best-effort translations: a native speaker should check them.
 */
type Dict = Record<string, string>;

const tw: Dict = {
  "Mathematics": "Akontabuo", "Computing": "Komputa", "Science": "Nyansapɛ",
  "English": "Engiresi", "English Language": "Engiresi Kasa",
  "Creative Arts": "Adwuma ne Sanosoɔ", "Creative Arts and Design": "Adwuma, Sanosoɔ ne Nsɛnsɛm",
  "Social Studies": "Asetena mu Adesua", "Our World and Our People": "Yɛn Wiase ne Yɛn Nnipa",
  "Religious and Moral Education": "Ɔsom ne Suban Adesua",
  "Career Technology": "Adwumayɛ Mfitiaseɛ", "Physical and Health Education": "Nipadua ne Apomuden Adesua",
  "Physical Education": "Nipadua Adesua", "French": "Frɛnkye", "French Language": "Frɛnkye Kasa",
  "Arabic": "Arabik", "Ghanaian Language": "Ghana Kasa", "History": "Abakɔsɛm",
  "Basic School Management System": "Mfitiaseɛ Sukuu Sohwɛ Nhyehyɛeɛ",
  "SHS Management System": "SHS Sukuu Sohwɛ Nhyehyɛeɛ",
  "Senior High School": "Sukuu Kɛseɛ (SHS)", "Basic School": "Mfitiaseɛ Sukuu",
  "Basic School (KG to JHS)": "Mfitiaseɛ Sukuu (KG kɔ JHS)",
  "R.M.E.": "Ɔsom ne Suban Adesua",
  "Senior High School (SHS 1 to 3)": "Sukuu Kɛseɛ (SHS 1 kɔ 3)",
  "Trial": "Trial", "days left": "nna a aka", "day left": "da a aka",
  "Vacation date": "Dahɔhoɔ da", "Next term begins": "Berɛ a ɛkyi fi ase",
  "School logo": "Sukuu nsɛnkyerɛnne", "No logo": "Nsɛnkyerɛnne nni hɔ", "School name": "Sukuu din",
  "School level": "Sukuu anamɔn", "School details": "Sukuu nsɛm", "Motto": "Moto",
  "Address": "Adiresi", "District": "Distrik", "Region": "Mantam", "Phone": "Fon",
  "Academic year": "Adesua afe", "Current term": "Berɛ a ɛwɔ hɔ seesei",
  "School fees payment": "Sukuu sika tua", "Whole school picture": "Sukuu nyinaa mfonin",
  "Subject ranking": "Adesua gyerede", "Watch": "Hwɛ",
  "SVG": "SVG", "No records found": "Nkrataa biara nni hɔ", "Loading…": "Retwɛn…",
  "Saved": "Wasie", "Save": "Sie", "Cancel": "Brɛ", "Close": "To mu", "Search": "Hwehwɛ",
  "Add": "Fa ka ho", "Edit": "Siesie", "Delete": "Popa", "Export": "Yi adi", "Import": "Fa bra"
};

const ee: Dict = {
  "Mathematics": "Akɔntabɔ", "Computing": "Kɔmpiuta", "Science": "Nuŋɔŋlɔ",
  "English": "Englisigbe", "English Language": "Englisigbe", "Creative Arts": "Dɔwɔwɔ kple Aɖaŋu",
  "Creative Arts and Design": "Dɔwɔwɔ, Aɖaŋu kple Design",
  "Social Studies": "Hame Nusɔsrɔ̃", "Our World and Our People": "Mia Xexe kple Mia Ame",
  "Religious and Moral Education": "Subɔsubɔ kple Nɔnɔmetɔtrɔ Nusɔsrɔ̃",
  "Career Technology": "Dɔwɔwɔ Mɔ̃", "Physical and Health Education": "Ŋutilã kple Lãmesẽ Nusɔsrɔ̃",
  "Physical Education": "Ŋutilã Nusɔsrɔ̃", "French": "Fransegbe", "French Language": "Fransegbe",
  "Arabic": "Arabgbe", "Ghanaian Language": "Ghana Gbe", "History": "Xoxo nya",
  "R.M.E.": "Subɔsubɔ kple Nɔnɔme Nusɔsrɔ̃",
  "Basic School Management System": "Gɔme Suku Dzikpɔkpɔ Ɖoɖo",
  "SHS Management System": "SHS Suku Dzikpɔkpɔ Ɖoɖo", "Senior High School": "Suku Kɛse (SHS)",
  "Basic School": "Gɔme Suku", "Basic School (KG to JHS)": "Gɔme Suku (KG va JHS)",
  "Senior High School (SHS 1 to 3)": "Suku Kɛse (SHS 1 va 3)", "Trial": "Trial",
  "days left": "ŋkeke siwo susɔ", "day left": "ŋkeke si susɔ", "Vacation date": "Ɖeƒe ŋkeke",
  "Next term begins": "Semester si kplɔe ɖo dze egɔme",   "School logo": "Suku dzesi", "No logo": "Dzesi meli o", "School name": "Suku ŋkɔ", "School level": "Suku ɖɔɖɔɖo",
  "School details": "Suku nyawo", "Motto": "Moto", "Address": "Adrɛs", "District": "Distrikt",
  "Region": "Nutome", "Phone": "Fon", "Academic year": "Nusɔsrɔ̃ ƒe", "Current term": "Semester si le egɔme",
  "School fees payment": "Suku ga xexe", "Whole school picture": "Suku katã fɔto",
  "Subject ranking": "Nusɔsrɔ̃ ɖoɖo", "Watch": "Kpɔ", "No records found": "Ŋŋlɔ ɖeke meli o",
  "Loading…": "Ele tsɔm…", "Saved": "Woɖrae", "Save": "Dzrae", "Cancel": "Nɔe", "Close": "Tu",
  "Search": "Di", "Add": "Kpe ɖe eŋu", "Edit": "Trɔ asi le eŋu", "Delete": "Tutu",
  "Export": "Do go", "Import": "Kplɔe vɛ"
};

const gaa: Dict = {
  "Mathematics": "Akɔntabɔɔ", "Computing": "Komputa", "Science": "Nilee",
  "English": "English", "English Language": "English Wiemɔ", "Creative Arts": "Nitsumɔ ke Nileebɔɔ",
  "Creative Arts and Design": "Nitsumɔ, Nileebɔɔ ke Toi", "Social Studies": "Maŋ Nitsumɔ",
  "Our World and Our People": "Wɔ Je kɛ Wɔ Maŋ", "Religious and Moral Education": "Jalɛmɔ kɛ Yɛdɔŋ Nitsumɔ",
  "Career Technology": "Nitsumɔ Mli Lɛ", "Physical and Health Education": "Gbɔmɔ he kɛ Hela Nitsumɔ",
  "Physical Education": "Gbɔmɔ he Nitsumɔ", "French": "Frentsi", "French Language": "Frentsi Wiemɔ",
  "Arabic": "Arabik", "Ghanaian Language": "Ghana Wiemɔ", "History": "Sane kɔɔ",
  "R.M.E.": "Jalɛmɔ kɛ Yɛdɔŋ Nitsumɔ",
  "Basic School Management System": "Gɔɔ Sukuu Kwɛmɔ Toi", "SHS Management System": "SHS Sukuu Kwɛmɔ Toi",
  "Senior High School": "Sukuu Kɛ (SHS)", "Basic School": "Gɔɔ Sukuu",
  "Basic School (KG to JHS)": "Gɔɔ Sukuu (KG kɛ JHS)", "Senior High School (SHS 1 to 3)": "Sukuu Kɛ (SHS 1 kɛ 3)",
  "Trial": "Trial", "days left": "gbii ni shwɛ", "day left": "gbi ni shwɛ", "Vacation date": "Gbi ko gbi",
  "Next term begins": "Term ni nyiɛ je",   "School logo": "Sukuu dzesi", "No logo": "Dzesi bɛ",
  "School name": "Sukuu gbei", "School level": "Sukuu he", "School details": "Sukuu sane",
  "Motto": "Moto", "Address": "Adrɛs", "District": "Distrikt", "Region": "Kɔɔyɔɔ", "Phone": "Fon",
  "Academic year": "Nilee afii", "Current term": "Term nɛ", "School fees payment": "Sukuu shika jara",
  "Whole school picture": "Sukuu fɛɛ mfoniri", "Subject ranking": "Nitsumɔ he", "Watch": "Kwɛ",
  "No records found": "Ŋmaa ko bɛ", "Loading…": "Miitwɛ…", "Saved": "Kɛ", "Save": "Kɛ",
  "Cancel": "Jo", "Close": "Kɛ", "Search": "Tao", "Add": "Kɛ", "Edit": "Tsakemɔ",
  "Delete": "Kɛɛ", "Export": "Je", "Import": "Kɛ ba"
};

const dag: Dict = {
  "Mathematics": "Laasabu", "Computing": "Komputa", "Science": "Baŋsim",
  "English": "Siliminsili", "English Language": "Siliminsili", "Creative Arts": "Tuma ni Baŋsim",
  "Creative Arts and Design": "Tuma, Baŋsim ni Niya", "Social Studies": "Biɛhigu Karim",
  "Our World and Our People": "Ti Dunia mini Ti Ninsalinima",
  "Religious and Moral Education": "Adiini mini Biɛhigu Karim",
  "Career Technology": "Tuma Baŋsim", "Physical and Health Education": "Nimgbina mini Alafee Karim",
  "Physical Education": "Nimgbina Karim", "French": "Faransi", "French Language": "Faransi",
  "Arabic": "Lariba", "Ghanaian Language": "Ghana Zilingbani", "History": "Kurimbu yɛla",
  "R.M.E.": "Adiini mini Biɛhigu Karim",
  "Basic School Management System": "Pilli Shikuru Gulibu Gbaŋ",
  "SHS Management System": "SHS Shikuru Gulibu Gbaŋ", "Senior High School": "Shikuru Tim (SHS)",
  "Basic School": "Pilli Shikuru", "Basic School (KG to JHS)": "Pilli Shikuru (KG cha JHS)",
  "Senior High School (SHS 1 to 3)": "Shikuru Tim (SHS 1 cha 3)", "Trial": "Trial",
  "days left": "dabisa din kpalim", "day left": "dabisi din kpalim", "Vacation date": "Dabisi",
  "Next term begins": "Semester din tuɣi piligi",   "School logo": "Shikuru alama",
  "No logo": "Alama bi", "School name": "Shikuru yuli", "School level": "Shikuru dabisa",
  "School details": "Shikuru yɛla", "Motto": "Motto", "Address": "Adrɛs", "District": "Distrikt",
  "Region": "Tiŋgbani", "Phone": "Fon", "Academic year": "Karim yuun", "Current term": "Semester ŋɔ",
  "School fees payment": "Shikuru laara yoobu", "Whole school picture": "Shikuru zaa fɔto",
  "Subject ranking": "Karim bɔhimbu", "Watch": "Nya", "No records found": "Ŋmahi bi",
  "Loading…": "Di biɛla…", "Saved": "Siga", "Save": "Siga", "Cancel": "Tihi", "Close": "Lubi",
  "Search": "Bo", "Add": "Pahi", "Edit": "Gabsa", "Delete": "Nyɛhi", "Export": "Yihiri",
  "Import": "Kpi"
};

const ha: Dict = {
  "Mathematics": "Lissafi", "Computing": "Kwamfuta", "Science": "Kimiyya",
  "English": "Turanci", "English Language": "Turanci", "Creative Arts": "Sana'a da Fasaha",
  "Creative Arts and Design": "Sana'a, Fasaha da Zane", "Social Studies": "Karatun Al'umma",
  "Our World and Our People": "Duniyarmu da Mutanenmu",
  "Religious and Moral Education": "Ilimin Addini da ɗabi'a",
  "Career Technology": "Fasahar Sana'a", "Physical and Health Education": "Ilimin Jiki da Lafiya",
  "Physical Education": "Ilimin Jiki", "French": "Faransanci", "French Language": "Faransanci",
  "Arabic": "Larabci", "Ghanaian Language": "Harshen Ghana", "History": "Tarihi",
  "R.M.E.": "Ilimin Addini da ɗabi'a",
  "Basic School Management System": "Tsarin Gudanar da Makarantar Firamare",
  "SHS Management System": "Tsarin Gudanar da Makarantar Sakandare",
  "Senior High School": "Makarantar Sakandare (SHS)", "Basic School": "Makarantar Firamare",
  "Basic School (KG to JHS)": "Makarantar Firamare (KG zuwa JHS)",
  "Senior High School (SHS 1 to 3)": "Makarantar Sakandare (SHS 1 zuwa 3)", "Trial": "Gwaji",
  "days left": "kwanaki da suka rage", "day left": "rana da ta rage", "Vacation date": "Ranar hutu",
  "Next term begins": "Zango na gaba zai fara", "School logo": "Tambarin makaranta",
  "No logo": "Babu tambari", "School name": "Sunan makaranta", "School level": "Matakin makaranta",
  "School details": "Bayanan makaranta", "Motto": "Taken makaranta", "Address": "Adireshi",
  "District": "Gunduma", "Region": "Yanki", "Phone": "Waya", "Academic year": "Shekarar karatu",
  "Current term": "Zangon yanzu", "School fees payment": "Biyan kuɗin makaranta",
  "Whole school picture": "Hotar makaranta baki ɗaya", "Subject ranking": "Jerin darussa",
  "Watch": "Kalla", "No records found": "Babu bayanai", "Loading…": "Ana lodawa…",
  "Saved": "An ajiye", "Save": "Ajiye", "Cancel": "Soke", "Close": "Rufe", "Search": "Nemo",
  "Add": "Ƙara", "Edit": "Gyara", "Delete": "Share", "Export": "Fitar", "Import": "Shigo da"
};

export const SUBJECT_TRANSLATIONS: Record<string, Dict> = { tw, ee, gaa, dag, ha };
