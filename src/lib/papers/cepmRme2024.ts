import { buildPaper } from "../pastQuestionsBase";
import type { PaperGroup, PastQuestion } from "../pastQuestionsBase";

// CEPME First Mock Examination, February 2024, Religious and Moral Education.
// Prefix pxr, year 2024. This is an RME paper, so every question is saved under
// the RME subject (rme) and not under Computing or Science.
// Paper 1: 40 objective questions. Paper 2: eight essay questions (all carry
// equal marks). The paper has no printed answer key, so the answers shown are
// the correct options chosen from the RME syllabus.

const CEPME_RME: PaperGroup[] = [
  [
    "rme",
    [
      ["Creation", "Which of the following did God call Heaven?", "Firmament", "Sun", "Sky", "Water", "A"],
      ["Creation", "God blessed the seventh day and sanctified it because in it ___.", "he subdued it", "he rested from all His work", "he has dominion over everything", "he created Adam and Eve", "B"],
      ["Religion", "A set of beliefs in the Supreme Being which affects the believer's ways of life is known as ___.", "worship", "religion", "power", "nature", "B"],
      ["Attributes of God", "The all-knowing nature of God refers to Him as ___.", "eternal", "omnipotent", "omniscient", "self-sufficient", "C"],
      ["Attributes of God", "God the Father, Son and Holy Spirit come together to make God ___.", "triune", "transcendent", "immaterial", "immutable", "A"],
      ["Worship", "Which of these worshippers congregate on Saturday to worship God?", "Muslims", "Judaizers", "Hindus", "Adventist", "D"],
      ["Islam – Purification", "A spiritual purification in Islam for cleansing parts of the body before performing salat is called ___.", "Ghusl", "Niyyat", "Tayammum", "Wuzu", "D"],
      ["Moral Values", "We learn to show ___ to people who help us in life.", "petition", "encouragement", "appreciation", "authority", "C"],
      ["Islam – Prayer", "Friday congregational prayer is also called ___.", "Khusuf", "Kusuf", "Jumu'ah", "Zuhr", "C"],
      ["Christianity – Giving", "The practice where a Christian gives to help the poor and needy is known as ___.", "benevolence", "evangelism", "harvest", "offertory", "A"],
      ["Moral Teachings", "Which of the following best sums up the Ten Commandments?", "Hospitality", "Love", "Respect", "Sincerity", "B"],
      ["African Traditional Religion", "To the traditional believers, the next power beings after the Supreme Being are the ___.", "spirits in plants", "lesser gods", "earth goddess", "ancestral spirits", "B"],
      ["Sanitation and Health", "Outbreak of diseases such as dysentery and ___ are caused by bad human sanitation.", "HIV/AIDS", "heart failure", "infertility", "malaria", "D"],
      ["Environment", "Activity that destroys the land is called ___.", "environmental decay", "environmental degradation", "environmental destruction", "environmental pollutant", "B"],
      ["Islam – Worship", "One of the following is not a reason why Muslims worship Allah.", "To ask for protection from Allah", "To ask for their needs from Allah", "To ask Allah to worship you", "To thank Allah for His gifts", "C"],
      ["Religious Songs", "Songs that are centred on societal issues are called ___.", "Christian songs", "non-religious songs", "religious songs", "traditional songs", "B"],
      ["Islam – Festivals", "A festival celebrated to remember the sacrifice of Ishmael by Prophet Ibrahim is known as ___.", "Eid-ul-Adha", "Eid-ul-Fitr", "Hajj", "Ramadan", "A"],
      ["Rites of Passage", "The moral significance of most Akan naming ceremonies is ___.", "bravery", "obedience", "patience", "truthfulness", "D"],
      ["Social Vices", "All these behaviours are social vices which endanger our society except ___.", "calmness", "drug abuse", "gambling", "prostitution", "A"],
      ["Family Life", "The duties of a person in the family is his or her ___.", "worship", "roles", "discipline", "ambition", "B"],
      ["Authority and Rules", "Rules and ___ help individuals on what to do and what not to do.", "regulation", "participation", "people", "authority", "A"],
      ["Community Living", "The best way to live in peace in a community is to ___.", "be afraid of those in authority", "disagree with your enemies", "sit on the fence always", "understand and co-operate with others", "D"],
      ["School Rules", "School rules are meant to ensure ___.", "punishment for school children", "patriotism among children", "good behaviour of children", "competition among children", "C"],
      ["Obedience", "Carrying out instructions given by the elderly shows that one is ___.", "truthful", "strong", "sincere", "obedient", "D"],
      ["Creation", "Creation of the universe was done step by step, which teaches ___.", "responsibility", "orderliness", "hard work", "creativity", "B"],
      ["Creation", "According to Islam, creation was by divine command. Allah said ___.", "\"let us\"", "\"let there be\"", "\"behold and it was\"", "\"be and it was\"", "D"],
      ["Creation", "God commanded the earth to produce plants on the ___.", "second day", "third day", "fourth day", "fifth day", "B"],
      ["Rites of Passage", "The first rite of passage that initiates a child into the world is ___.", "death", "marriage", "outdooring/Naming", "puberty", "C"],
      ["Rites of Passage", "Initiation rites for Sisala boys in Northern Ghana is referred to as ___.", "\"baala\"", "\"saando\"", "\"sana\"", "\"sodji wi\"", "A"],
      ["Moral Life", "Benefits of living a good moral life exclude ___.", "fearlessness", "focus in life", "happiness", "stigmatization", "D"],
      ["Creation", "The creation story teaches humankind to work hard with knowledge and ___.", "certificate", "power", "recitation", "wisdom", "D"],
      ["Attributes of God", "Mami is all-powerful because He created the earth out of ___.", "darkness", "nothing", "something", "water", "B"],
      ["African Traditional Religion", "According to Dagombas, Naawuni gave ___ to guide mankind after creation.", "writings", "proverbs", "principles", "maps", "B"],
      ["Religious Tolerance", "Religious tolerance is important for the following reasons except ___.", "economic growth", "loss of life and property", "protection of fundamental human rights", "reduction in crime rate", "B"],
      ["Mass Media", "Effective mass media as a tool to ensure peaceful co-existence includes all except ___.", "television stations", "radio stations", "print media", "national promotions", "D"],
      ["Religious Songs", "All of these are moral teachings from religious songs except ___.", "love", "motivation", "pride", "tolerance", "C"],
      ["Environment", "Land is essential for ___ activities.", "primary", "children's", "busy", "agricultural", "D"],
      ["Creation", "The sun provides mankind with ___ for vision.", "shade", "light", "energy", "beauty", "B"],
      ["Proverbs", "Complete this proverb: \"A bad workman always blames his ___.\"", "tools", "parents", "friends", "enemies", "A"],
      ["Beatitudes", "\"Blessed are the pure in heart, ___.\"", "for they will inherit the earth", "for they will obtain mercy", "for they will see God", "for they will be comforted", "C"],
    ],
    [
      ["Attributes of God", "Essay", 10, "Paper 2, Question 1. (a) Explain the following attributes of God: (i) Kindness; (ii) Mercy; (iii) Wisdom; (iv) Justice; (v) Love. (b) Identify five moral implications of the attributes of God.", "(a) Kindness: God is good and caring to all His creatures and supplies their needs. (ii) Mercy: God forgives His people and does not punish them as their sins deserve. (iii) Wisdom: God knows the best way to do all things and His plans are perfect. (iv) Justice: God judges fairly and gives to every person what is right. (v) Love: God loves all people and gave His Son for them. (b) Any five: believers should be kind to others; forgive those who wrong them; be fair and just in their dealings; show love to neighbours; use knowledge wisely; care for creation and the needy."],
      ["Creation", "Essay", 10, "Paper 2, Question 2. (a) Narrate the creation story according to the Akan. (b) State the usefulness of the following things as created by God: (i) Animals; (ii) Sea.", "(a) The Akan creation story says Onyame (Nyame) made the heavens, the earth, the rivers and all living things. He created the first man, Odomankoma, and the first woman. Onyame gave life to all creatures and placed humans in charge of the earth. Because the earth became heavy, Onyame moved to the sky, and He sent His messenger to teach people how to live. (b) (i) Animals: provide food, give milk and eggs, help with farm work and transport, and serve as pets and companions. (ii) Sea: provides fish and salt, supports trade and transport, provides water for rain and gives recreation."],
      ["Islam – Salah", "Essay", 10, "Paper 2, Question 3. (a) What is Salah or Salat? (b) Explain the moral values of Salah to a Muslim.", "(a) Salah is the five daily prayers that a Muslim offers at set times, facing Mecca and after purification (wuzu). It is one of the five pillars of Islam. (b) Salah teaches obedience to Allah, patience and discipline; it keeps the believer away from evil and from wrong doing; it brings inner peace and cleanliness; it reminds the believer of Allah and makes the believer humble; and it unites Muslims when they pray together."],
      ["Chastity", "Essay", 10, "Paper 2, Question 4. (a) Describe four benefits of leading a chaste life. (b) Write four disadvantages of not being chaste.", "(a) Any four: good health and freedom from sexually transmitted diseases; respect and good name in the community; self-control and peace of mind; a stable and happy future marriage; avoiding unplanned pregnancy. (b) Any four: risk of HIV/AIDS and other infections; teenage pregnancy and school dropout; shame and loss of respect; broken relationships and family conflict; guilt and loss of self-esteem."],
      ["African Traditional Religion", "Essay", 10, "Paper 2, Question 5. (a) Identify four moral teachings in indigenous African Religion. (b) State any four ways by which one can apply the moral values above in his or her daily life.", "(a) Any four: respect for elders and parents; hospitality and sharing; truthfulness and honesty; hard work; caring for the needy and orphans; respect for the land and sacred places; faithfulness in marriage. (b) Any four: obeying and helping parents and elders; welcoming visitors and sharing what we have; telling the truth in school and at home; working hard at school and work; helping the poor and vulnerable; keeping promises and marriage vows."],
      ["Rites of Passage", "Essay", 10, "Paper 2, Question 6. (a) Mention any five importance of puberty rites. (b) Give five reasons why moral values from the Rites of Passage should be learnt.", "(a) Any five: they mark the change from childhood to adulthood; they teach the young person the traditions and moral values of the community; they prepare the young person for marriage and family life; they give recognition and acceptance in the community; they teach hygiene and self-care; they bring unity and support among members of the family. (b) Any five: they help the young person to live a good life; they guide behaviour and relations with others; they preserve the culture of the community; they help avoid shame and wrongdoing; they prepare the person for responsibility; they promote respect and peace in society."],
      ["Family Life", "Essay", 10, "Paper 2, Question 7. (a) Give five reasons why healthy relationships among family members are needed. (b) Outline five ways of promoting good relationships in the family.", "(a) Any five: they bring peace and happiness at home; they help children feel loved and secure; they teach good behaviour and respect; they make sharing of work and resources easy; they give support in times of trouble; they reduce conflict and quarrels. (b) Any five: talking and listening to one another; showing respect and kindness; sharing chores and responsibilities; forgiving each other; spending time together; praying together; avoiding jealousy and favouritism."],
      ["Environment – Water Pollution", "Essay", 10, "Paper 2, Question 8. (a) List seven factors that pollute water bodies. (b) Outline three dangers associated with water pollution.", "(a) Any seven: dumping of refuse into water; discharge of factory waste; oil spills; washing and bathing in the water; use of chemicals on farms; disposal of human waste; emptying of sewage into rivers; mining (galamsey) waste; improper disposal of plastic waste. (b) Any three: water-borne diseases such as cholera and dysentery; death of fish and other water life; shortage of clean drinking water; destruction of aquatic plants and animals; loss of income for fishermen."],
    ],
  ],
];

export const CEPME_RME_QUESTIONS: PastQuestion[] = buildPaper("Mock", "Basic", "pxr", CEPME_RME, "2024");
