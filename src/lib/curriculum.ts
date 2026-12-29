/** NaCCA details for one sub-strand. */
export interface CurriculumSubStrandDetail {
  contentStandards?: string[];
  learningIndicators?: string[];
  exemplars?: string[];
}

/** One strand and its sub-strands. */
export interface CurriculumStrand {
  name: string;
  subStrands: string[];
  /** NaCCA details keyed by sub-strand name. */
  details?: Record<string, CurriculumSubStrandDetail>;
}

/** Class band used for curriculum lookup. */
export type CurriculumBand = "lower" | "upper" | "basic" | "shs";

/** Map a class name to its curriculum band. */
export function curriculumBand(className: string): CurriculumBand | null {
  const lower = className.toLowerCase();
  const n = Number(className.match(/\d+/)?.[0] ?? "NaN");
  if (lower.startsWith("kg")) return null;
  if (lower.startsWith("primary")) {
    if (Number.isNaN(n)) return null;
    return n <= 3 ? "lower" : "upper";
  }
  if (lower.startsWith("basic") || lower.includes("basic")) {
    if (Number.isNaN(n)) return "basic";
    if (n <= 3) return "lower";
    if (n <= 6) return "upper";
    return "basic";
  }
  if (lower.startsWith("shs")) return "shs";
  return null;
}

/**
 * Curriculum by band and subject name (as used in the app).
 * Only subjects with verified NaCCA strands are listed; others fall back to free text.
 */
export const CURRICULUM: Record<CurriculumBand, Record<string, CurriculumStrand[]>> = {
  lower: {
    "Science": [
      { name: "Diversity of Matter", subStrands: ["Living and Non-Living Things", "Materials"] },
      { name: "Cycles", subStrands: ["Earth Science", "Life Cycles of Organisms"] },
      { name: "Systems", subStrands: ["The Human Body Systems", "Ecosystems"] },
      { name: "Forces and Energy", subStrands: ["Sources and Forms of Energy", "Electricity and Electronics", "Forces and Movement"] },
      { name: "Humans and the Environment", subStrands: ["Personal Hygiene and Sanitation", "Diseases", "Science and Industry", "Climate Change"] },
    ],
    "Mathematics": [
      { name: "Number", subStrands: ["Whole Numbers: Counting and Representation", "Whole Numbers Operations", "Fractions: Representation and Relationship"] },
      { name: "Algebra", subStrands: ["Patterns and Relationships"] },
      { name: "Geometry and Measurement", subStrands: ["Lines and Shapes", "Position and Transformation", "Measurements"] },
      { name: "Data", subStrands: ["Data (Collection, Presentation, Analysis and Interpretation)"] },
    ],
    // Lower primary uses "Language and Literacy" and "Numeracy"; map them.
    "Language and Literacy": [
      { name: "Oral Language", subStrands: ["Listening and Speaking"] },
      { name: "Reading", subStrands: ["Reading", "Comprehension"] },
      { name: "Grammar Usage", subStrands: ["Nouns and Pronouns", "Verbs", "Adjectives and Adverbs", "Sentence Structure"] },
      { name: "Writing", subStrands: ["Writing Skills", "Organising Ideas", "Writing Conventions"] },
    ],
    "Numeracy": [
      { name: "Number", subStrands: ["Whole Numbers: Counting and Representation", "Whole Numbers Operations", "Fractions: Representation and Relationship"] },
      { name: "Algebra", subStrands: ["Patterns and Relationships"] },
      { name: "Geometry and Measurement", subStrands: ["Lines and Shapes", "Position and Transformation", "Measurements"] },
      { name: "Data", subStrands: ["Data (Collection, Presentation, Analysis and Interpretation)"] },
    ],
  },
  upper: {
    "Science": [
      { name: "Diversity of Matter", subStrands: ["Materials", "Living Cells"] },
      { name: "Cycles", subStrands: ["Earth Science", "Life Cycles of Organisms"] },
      { name: "Systems", subStrands: ["The Human Body Systems", "The Solar System", "Ecosystems"] },
      { name: "Forces and Energy", subStrands: ["Sources and Forms of Energy", "Electricity and Electronics", "Forces and Movement"] },
      { name: "Humans and the Environment", subStrands: ["Personal Hygiene and Sanitation", "Diseases", "Science and Industry", "Climate Change"] },
    ],
    "Mathematics": [
      { name: "Number", subStrands: ["Number and Numeration", "Number Operations", "Fractions, Decimals and Percentages", "Ratio and Proportion"] },
      { name: "Algebra", subStrands: ["Patterns and Relationships", "Algebraic Expressions", "Equations and Inequalities"] },
      { name: "Geometry and Measurement", subStrands: ["Shapes and Space", "Position and Transformation", "Measurement"] },
      { name: "Data", subStrands: ["Data Collection, Presentation and Analysis", "Probability"] },
    ],
    "Physical Education": [
      { name: "Motor Skills and Movement Pattern", subStrands: ["Locomotor Movements", "Manipulative Skills", "Rhythmic Skills"] },
      { name: "Movement Concepts, Principles, and Strategies", subStrands: ["Space Awareness", "Dynamics", "Relationships", "Body Management", "Strategies"] },
      { name: "Physical Fitness", subStrands: ["Aerobic Capacity", "Strength", "Endurance", "Flexibility", "Body Composition"] },
      { name: "Physical Fitness Concepts, Principles, and Strategies", subStrands: ["Fitness Programmes", "Healthy Diet", "Safety and Injury", "Substances"] },
      { name: "Value and Psycho-Social Concepts, Principles, and Strategies", subStrands: ["Self-Responsibility", "Social Interaction", "Group Dynamics", "Critical Thinking"] },
    ],
    "Computing": [
      { name: "Introduction to Computing", subStrands: ["Components of Computers and Computer Systems", "Technology in the Community", "Health and Safety in the Use of ICT Tools"] },
      { name: "Presentation", subStrands: ["Presentation Software"] },
      { name: "Word Processing", subStrands: ["Word Processing"] },
      { name: "Desktop Publishing", subStrands: ["Desktop Publishing"] },
      { name: "Programming and Databases", subStrands: ["Algorithms", "Programming", "Introduction to Databases"] },
      { name: "Internet and Social Media", subStrands: ["Internet", "Internet Applications", "Social Media"] },
      { name: "Health and Safety in Using ICT Tools", subStrands: ["Health and Safety in the Use of ICT Tools"] },
    ],
  },
  basic: {
    "English Language": [
      { name: "Oral Language (Listening and Speaking)", subStrands: ["Conversation / Everyday Discourse", "Listening Comprehension", "Speaking Skills"] },
      { name: "Reading", subStrands: ["Reading", "Comprehension"] },
      { name: "Grammar Usage", subStrands: ["Nouns and Pronouns", "Verbs", "Adjectives and Adverbs", "Sentence Structure"] },
      { name: "Writing", subStrands: ["Writing Skills", "Organising Ideas", "Writing Conventions"] },
      { name: "Literature", subStrands: ["Prose, Poetry and Drama"] },
    ],
    "Science": [
      { name: "Diversity of Matter", subStrands: ["Materials", "Living Cells"] },
      { name: "Cycles", subStrands: ["Earth Science", "Life Cycle of Organisms", "Crop Production", "Animal Production"] },
      { name: "Systems", subStrands: ["The Human Body System", "The Solar System", "Ecosystem", "Farming Systems"] },
      { name: "Forces and Energy", subStrands: ["Energy", "Electricity and Electronics", "Conversion and Conservation of Energy", "Force and Motion", "Agricultural Tools"] },
      { name: "Humans and the Environment", subStrands: ["Waste Management", "Personal Hygiene and Sanitation", "Diseases", "Science and Industry", "Climate Change"] },
    ],
    "Computing": [
      { name: "Introduction to Computing", subStrands: ["Components of Computers and Computer Systems", "Technology in the Community", "Health and Safety in the Use of ICT Tools"] },
      { name: "Productivity Software", subStrands: ["Introduction to Word Processing", "Word Processing", "Presentation Software", "Spreadsheet Software"] },
      { name: "Communication Networks", subStrands: ["Computer Networks", "Internet"] },
      { name: "Computational Thinking", subStrands: ["Algorithms", "Programming"] },
      { name: "Internet and Social Media", subStrands: ["Internet Applications", "Social Media"] },
      { name: "Database", subStrands: ["Introduction to Databases"] },
    ],
    "Mathematics": [
      { name: "Number", subStrands: ["Number and Numeration", "Number Operations", "Fractions, Decimals and Percentages", "Ratio and Proportion"] },
      { name: "Algebra", subStrands: ["Patterns and Relationships", "Algebraic Expressions", "Equations and Inequalities", "Variables and Equations"] },
      { name: "Geometry and Measurement", subStrands: ["Shapes and Space", "Position and Transformation", "Measurement"] },
      { name: "Data", subStrands: ["Data Collection, Presentation and Analysis", "Probability"] },
    ],
    "Social Studies": [
      { name: "Environment", subStrands: ["The Environment", "Natural and Human Resources", "Population and Settlement", "Environmental Issues", "Mapping Skills", "Understanding Our Natural World", "Our Natural and Human Resources"] },
      { name: "Family and Society", subStrands: ["The Family", "Socialisation", "Culture and Identity", "Adolescent Reproductive Health", "Population"] },
      { name: "Sense of Purpose", subStrands: ["Personal Development", "Citizenship", "National Identity", "Self-Identity", "The Individual and the Community", "Culture and National Identity", "National Development"] },
      { name: "Law and Order", subStrands: ["Rules and Regulations", "Rights and Responsibilities", "Governance", "Law and Order", "Human Rights"] },
      { name: "Socio-Economic Development", subStrands: ["Economic Activities", "Development", "Entrepreneurship"] },
      { name: "Nationhood", subStrands: ["Ghana and its People", "National Unity", "National Development"] },
    ],
    "Career Technology": [
      { name: "Health and Safety", subStrands: ["Personal Hygiene and Food Hygiene", "Personal, Workshop and Food Laboratory Safety", "Environmental Health"] },
      { name: "Materials for Production", subStrands: ["Compliant Materials", "Resistant Materials", "Smart and Modern Materials", "Food Commodities (Animal and Plant Sources)"] },
      { name: "Tools, Equipment and Processes", subStrands: ["Measuring and Marking Out", "Cutting and Shaping", "Joining and Assembling", "Kitchen Essentials", "Finishes and Finishing"] },
      { name: "Technology", subStrands: ["Simple Structures and Mechanisms", "Electric and Electronic Systems"] },
      { name: "Designing and Making of Artefacts/Products", subStrands: ["Communicating Designs", "Designing", "Planning for Making Artefacts/Products", "Making Artefacts from Compliant and Resistant Materials and Food Ingredients"] },
      { name: "Entrepreneurial Skills", subStrands: ["Career Pathways and Career Opportunities", "Establishing and Managing a Small Business Enterprise"] },
    ],
    "Creative Arts and Design": [
      { name: "Design", subStrands: ["Design in Nature and Manmade Environment", "Drawing, Shading, Colouring and Modelling for Design", "Creativity, Innovation and the Design Process"] },
      { name: "Creative Arts", subStrands: ["Media and Techniques", "Creative and Aesthetic Expression", "Connections in Local and Global Cultures"] },
    ],
    "Religious and Moral Education": [
      { name: "God, His Creation and Attributes", subStrands: ["God, His Nature and Attributes", "The Creation Stories of the Three Major Religions in Ghana", "The Purpose and Usefulness of God's Creation and the Environment"] },
      { name: "Religious Practices", subStrands: ["Worship, Religious Songs and Recitations", "Rites of Passage", "Religious Festivals"] },
      { name: "The Family and the Community", subStrands: ["Family Systems", "Authority and Obedience", "Religion and Social Cohesion"] },
      { name: "Religious Leaders and Personalities", subStrands: ["Religious Leaders", "Prophets and Caliphs", "Women in Religion and Leadership Positions"] },
      { name: "Ethics and Moral Life", subStrands: ["Manners, Decency and Substance Abuse", "Moral Teachings in the Three Major Religions in Ghana", "Reward, Punishment and Repentance"] },
      { name: "Religion and Economic Life", subStrands: ["Work and Entrepreneurship", "Money, Bribery and Corruption", "Time and Leisure"] },
    ],
    "Ghanaian Language": [
      { name: "Customs and Institutions", subStrands: ["Rites of Passage", "Naming Systems", "The Clan System", "Chieftaincy"] },
      { name: "Listening and Speaking", subStrands: ["Conversation / Everyday Discourse", "Listening Comprehension", "Speech Sounds"] },
      { name: "Reading", subStrands: ["Reading"] },
      { name: "Language and Usage", subStrands: ["Sentences", "Grammar in Written Language", "Vocabulary, Spelling and Punctuation"] },
      { name: "Composition Writing", subStrands: ["Structure and Organise Ideas in Composition Writing"] },
      { name: "Literature", subStrands: ["Folktales, Songs, Prose, Drama and Poetry"] },
    ],
    "Physical and Health Education": [
      { name: "Health Education", subStrands: ["Nutrition", "Disease Prevention", "First Aid"] },
      { name: "Physical Education", subStrands: ["Motor Skills and Movement Patterns", "Physical Fitness", "Recreation"] },
    ],
    "French Language": [
      { name: "Faire connaissance", subStrands: ["Faire connaissance"] },
      { name: "L'environnement", subStrands: ["L'environnement"] },
      { name: "Les activites", subStrands: ["Les activites"] },
      { name: "L'expression orale et ecrite", subStrands: ["L'expression orale et ecrite"] },
    ],
  },
  shs: {
    "General Science": [
      {
        name: "Exploring Materials",
        subStrands: ["Science and Materials in Nature"],
        details: {
          "Science and Materials in Nature": {
            contentStandards: ["Explain how science helps us understand materials in nature"],
            learningIndicators: ["Identify materials found in nature", "Describe the properties of natural materials"],
            exemplars: ["Sort a set of natural materials by their properties"]
          }
        }
      },
      {
        name: "Processes for Living",
        subStrands: ["Essentials for Survival"],
        details: {
          "Essentials for Survival": {
            contentStandards: ["Explain the basic needs for survival of living things"],
            learningIndicators: ["List the essentials for survival", "Explain why each essential is needed"],
            exemplars: ["Draw and label the essentials for survival of a plant and an animal"]
          }
        }
      },
    ],
  },
};

/** Strands available for a band and subject. */
export function strandsFor(band: CurriculumBand | null, subject: string): CurriculumStrand[] {
  if (!band) return [];
  return CURRICULUM[band]?.[subject] ?? [];
}

/** Sub-strand names for a band, subject and strand. */
export function subStrandsFor(band: CurriculumBand | null, subject: string, strand: string): string[] {
  const list = strandsFor(band, subject);
  const found = list.find((s) => s.name === strand);
  return found ? found.subStrands : [];
}

/** NaCCA details for one sub-strand. Empty when none are stored. */
export function subStrandDetails(
  band: CurriculumBand | null,
  subject: string,
  strand: string,
  subStrand: string
): CurriculumSubStrandDetail {
  const list = strandsFor(band, subject);
  const found = list.find((s) => s.name === strand);
  return found?.details?.[subStrand] ?? {};
}

/** All sub-strand names for a band and subject, in strand order. */
export function allSubStrandsFor(band: CurriculumBand | null, subject: string): string[] {
  const list = strandsFor(band, subject);
  return Array.from(new Set(list.flatMap((s) => s.subStrands)));
}
