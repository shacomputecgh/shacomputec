/**
 * Technical and school-report words, plus short titles and grade remarks.
 * Merged last so these values win. Best-effort translations: a native speaker should check them.
 */
type Dict = Record<string, string>;

const tw: Dict = {
  "basic": "mfitiaseɛ", "me": "me", "set": "hyɛ", "live": "ɛwɔ hɔ", "device": "aparat",
  "hybrid": "hadeɛ", "developer": "ɔyɛfoɔ", "console": "kɔnsoɔ", "password": "nsɛmfua", "main": "titiriw",
  "menu": "nhwɛsoɔ", "table": "tabo", "passport": "mfoni", "crest": "nsɛnkyerɛnne",
  "roll": "nɔma", "remark": "nkyerɛmu", "remarks": "nkyerɛmu", "descriptive": "nkyerɛmu",
  "scale": "gyerede", "advanced": "akɔanim", "proficient": "nimdie", "emerging": "refifi",
  "developing": "nkɔsoɔ", "excellent": "papa paa", "satisfactory": "sɛe", "improvement": "nsesa",
  "outstanding": "paapa", "mock": "sɔhwɛ", "cannot": "ntumi", "between": "ntam",
  "everywhere": "beae nyinaa", "letters": "nkrataɛ", "letter": "krataɛ", "app": "dwumadie",
  "passphrase": "nsɛmfua kwan", "sync": "hyɛ bra", "secret": "kokoam", "cloud": "mununkum",
  "website": "wɛbsaet", "desktop": "komputa so", "server": "ɛsomfoɔ komputa",
  "browser": "wɛb nhwɛsoɔ", "logo": "nsɛnkyerɛnne", "light": "ɛnyɛ den",
  "watermark": "nsu nsɛnkyerɛnne", "district": "distrik", "exam": "nsɔhwɛ",
  "code": "kɔdi", "portal": "kwanbue", "capacity": "dodoɔ", "official": "tumarɛ", "under": "ase",
  "waitlist": "twɛn nhoma", "successful": "yie", "unsuccessful": "annyɛ yie", "shown": "akyɛ",
  "showed": "kyerɛɛ", "press": "mia", "paste": "fa hyɛ mu", "button": "bɔtɔn",
  "stays": "ka hɔ", "waiting": "retwɛn", "wait": "twɛn", "handwritten": "nsa so akyɛw", "written": "akyɛw",
  "mr": "Owura", "mrs": "Owuraa", "miss": "Abaa", "madam": "Awuraa", "sir": "Owura", "dr": "Dɔkota"
};

const ee: Dict = {
  "basic": "gɔme", "me": "nye", "set": "ɖo", "live": "le agbe", "device": "mɔ̃",
  "hybrid": "hade", "developer": "dzrala", "console": "kɔnsoɔ", "main": "yitso", "menu": "ŋkɔŋɔ",
  "passport": "fɔto", "crest": "dzesi", "roll": "xexlẽme", "remark": "nya", "remarks": "nyawo",
  "descriptive": "ɖeɖefia", "scale": "dzidzea", "advanced": "do ŋgɔ", "proficient": "nunyala",
  "emerging": "le dzedzem", "developing": "le ŋgɔyiyim", "excellent": "nyuie ŋutɔ",
  "satisfactory": "sɔ", "improvement": "nyinyi", "outstanding": "tɔxɛ", "mock": "dzikpɔɖeŋu",
  "cannot": "mate ŋu o", "between": "wo dome", "everywhere": "afisiafi", "letters": "ŋlɔwo",
  "letter": "ŋlɔ", "app": "dwumadie", "passphrase": "nyaɣi kpɔɖeŋu", "sync": "tsɔ ɖekae",
  "secret": "ɣlaa", "website": "wɛbsaet", "desktop": "kɔmpiuta dzi", "server": "kɔmpiuta dɔwɔla",
  "browser": "wɛb kpɔla", "logo": "dzesi", "light": "kɔkɔ", "watermark": "tsi dzesi",
  "district": "distrikt", "exam": "dzikpɔɖeŋu",
  "shrunk": "wu", "high": "gã", "term": "semester",
  "code": "kɔdi", "portal": "kwanbue", "capacity": "xexlẽme", "official": "dzɔdzɔe", "under": "te",
  "waitlist": "lalam ŋkɔŋɔ", "successful": "dzidzea", "unsuccessful": "medze dzidzea o", "shown": "woɖe fia",
  "showed": "ɖe fia", "press": "mi", "paste": "mi", "button": "bɔtɔn",
  "stays": "le", "waiting": "ele lalam", "wait": "lala", "handwritten": "asi ŋlɔ", "written": "woŋlɔ",
  "mr": "Aƒetɔ", "mrs": "Aƒetɔnyɔnu", "miss": "Dɔyɔvi", "madam": "Aƒetɔnyɔnu", "sir": "Aƒetɔ", "dr": "Dɔkta"
};

const gaa: Dict = {
  "basic": "gɔɔ", "me": "mi", "set": "to", "live": "yɛ", "device": "nɔ",
  "hybrid": "hade", "developer": "bɔlɔ", "console": "kɔnsoɔ", "menu": "ŋmaa", "passport": "mfoniri",
  "crest": "dzesi", "roll": "kalinli", "remark": "sane", "remarks": "sanei", "descriptive": "tsɔɔmɔ",
  "scale": "he", "advanced": "hiɛ", "proficient": "nilee", "emerging": "miijɛ", "developing": "miihɛ",
  "excellent": "fe waa", "satisfactory": "yɔɔ", "improvement": "sɛɛ", "outstanding": "tɔ",
  "mock": "tet", "cannot": "bɛ too", "between": "teŋ", "everywhere": "he fɛɛ he", "letters": "ŋmaai",
  "letter": "wolo", "app": "nitsumɔ", "secret": "kokon", "website": "wɛbsaet",
  "desktop": "komputa nɔ", "browser": "wɛb kwɛlɔ", "server": "komputa sɔɔlɔ", "logo": "dzesi",
  "light": "la", "watermark": "tsi dzesi", "district": "distrikt", "table": "teebul", "main": "yitso",
  "print": "ta", "password": "sane", "exam": "tet",
  "shrunk": "kɛ", "high": "kɛ", "term": "be",
  "january": "Dzove", "february": "Dzodze", "march": "Tedoxe", "april": "Afɔfĩe",
  "may": "Damɛ", "june": "Masa", "july": "Siamlɔm", "august": "Dasiamime",
  "september": "Anyɔnyɔ", "october": "Kele", "november": "Adeɛmekpɔxe", "december": "Dzome",
  "jan": "Dzove", "feb": "Dzodze",   "mar": "Tedoxe", "apr": "Afɔfĩe",
  "jun": "Masa", "jul": "Siamlɔm", "aug": "Dasiamime", "sep": "Anyɔnyɔ", "oct": "Kele",
  "nov": "Adeɛmekpɔxe", "dec": "Dzome",
  "code": "kɔdi", "portal": "kwanbue", "capacity": "kalinli", "official": "hukuma", "under": "shishi",
  "waitlist": "lalɔ ŋmaa", "successful": "yɛ", "unsuccessful": "bɛ yɛ", "shown": "tsɔɔ",
  "showed": "tsɔɔ", "press": "mi", "paste": "kɛ", "button": "bɔtɔn",
  "stays": "yɛ", "waiting": "miitwɛ", "wait": "twɛn", "handwritten": "nine ŋmaa", "written": "ŋmaa",
  "mr": "Nuŋtsɔ", "mrs": "Nuŋtsɔyoo", "miss": "Yoo", "madam": "Nuŋtsɔyoo", "sir": "Nuŋtsɔ", "dr": "Dɔkta"
};

const dag: Dict = {
  "basic": "pilli", "me": "n", "set": "sɛ", "live": "beni", "device": "maʒini",
  "hybrid": "gabi", "developer": "nambila", "console": "kɔnsoɔ", "menu": "gbaŋ", "passport": "fɔto",
  "crest": "alama", "roll": "kalinli", "remark": "yɛlga", "remarks": "yɛlsi", "descriptive": "kahigibu",
  "scale": "buɣisibu", "advanced": "tooni", "proficient": "baŋda", "emerging": "palli",
  "developing": "chaŋ", "excellent": "vɛ pam", "satisfactory": "sɔŋ", "improvement": "taɣibu",
  "outstanding": "gahinda", "mock": "achimoya", "examination": "achimoya", "cannot": "bi too",
  "between": "sunsuuni", "everywhere": "luɣ kam", "letters": "gbana", "letter": "gbaŋ",
  "app": "tuma", "secret": "sɔɣu", "website": "wɛbsaet", "desktop": "komputa zuɣu",
  "browser": "wɛb nyaŋda", "server": "tumda komputa", "logo": "alama", "light": "neesim",
  "watermark": "kom dini", "district": "distrikt", "exam": "achimoya", "print": "tahi",
  "shrunk": "biɛla", "high": "tim", "term": "semester",
  "january": "Janwari", "february": "Febrewari", "march": "Machi", "april": "April",
  "may": "Mei", "june": "Juni", "july": "Julai", "august": "Ogaasi",
  "september": "Sɛptemba", "october": "Oktoba", "november": "Novemba", "december": "Disemba",
  "jan": "Janwari", "feb": "Febrewari", "mar": "Machi", "apr": "April",
  "jun": "Juni", "jul": "Julai", "aug": "Ogaasi", "sep": "Sɛptemba", "oct": "Oktoba",
  "nov": "Novemba", "dec": "Disemba",
  "code": "kɔdi", "portal": "dindo", "capacity": "kalinli", "official": "hukuma", "under": "gbaŋ",
  "waitlist": "jira gbaŋ", "successful": "nasara", "unsuccessful": "bi nasara", "shown": "wuhi",
  "showed": "wuhi", "press": "miri", "paste": "kpi", "button": "bɔtɔn",
  "stays": "kpalim", "waiting": "di biɛla", "wait": "jira", "handwritten": "nuu ŋmahi", "written": "ŋmahi",
  "mr": "Ba", "mrs": "Paɣa", "miss": "Puɣini", "madam": "Paɣa", "sir": "Ba", "dr": "Dɔkta"
};

const ha: Dict = {
  "basic": "farko", "me": "ni", "set": "saita", "live": "kai tsaye", "device": "na'ura",
  "hybrid": "hade", "developer": "mai haɓakawa", "console": "konsol", "menu": "jerin", "passport": "hoto",
  "crest": "tambari", "roll": "lamba", "remark": "sharhi", "remarks": "sharhi",
  "descriptive": "bayani", "scale": "ma'auni", "advanced": "ci gaba", "proficient": "ƙwararre",
  "emerging": "fita", "developing": "ci gaba", "excellent": "cikakke", "satisfactory": "gamsasshe",
  "improvement": "inganci", "outstanding": "fice", "mock": "gwaji", "examination": "jarrabawa",
  "cannot": "ba zai iya ba", "between": "tsakanin", "everywhere": "ko'ina", "letters": "haruffa",
  "letter": "harafi", "app": "manhaja", "secret": "sirri", "browser": "mai bincike",
  "logo": "tambari", "light": "haske", "watermark": "alamar ruwa", "district": "gunduma",
  "print": "buga", "exam": "jarrabawa",
  "shrunk": "rage", "high": "babba",
  "code": "lambar", "portal": "tashar shiga", "capacity": "iyawa", "official": "hukuma", "under": "ƙarƙashin",
  "waitlist": "jerin jira", "successful": "nasara", "unsuccessful": "ba nasara ba", "shown": "an nuna",
  "showed": "ya nuna", "press": "danna", "paste": "manna", "button": "maɓalli",
  "stays": "yana zama", "waiting": "ana jira", "wait": "jira", "handwritten": "rubutun hannu", "written": "an rubuta",
  "mr": "Malam", "mrs": "Uwargida", "miss": "Budurwa", "madam": "Uwargida", "sir": "Yallabai", "dr": "Likita"
};

export const TECH_WORDS: Record<string, Dict> = { tw, ee, gaa, dag, ha };
