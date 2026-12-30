import { FIG_PXY_ELECTRONICS, FIG_PXY_CELL, FIG_PXY_TOOLS, FIG_PXY_MACHINE } from "./figures/data";
import { buildPaper } from "../pastQuestionsBase";
import type { PastQuestion } from "../pastQuestionsBase";

// 2026 Science Mock (Basic 9 Integrated Science). No printed answer key was
// in the paper, so the objective answers below are chosen from the Science
// syllabus and the essay marking guides are short expected answers.
// Prefix "pxy" is new; do not reuse it.

const MCQ: [string, string, string, string, string, string, "A" | "B" | "C" | "D"][] = [
  ["Nutrition", "A mother took her child to the hospital and upon investigation it was noticed that the child's diet was lacking in zinc. What could this result in? I. Decreased growth in the child. II. Anaemia and constipation. III. Inability of the body to fight infection.", "I, II and III", "I and III only", "II and III only", "I and II only", "B"],
  ["Measurement", "A student is to measure 20 cm3 of a sodium hydroxide solution. What instrument could be used?", "Hydrometer", "Hygrometer", "Measuring cylinder", "Measuring tape", "C"],
  ["Digestion", "Digestion of maize in humans starts from the", "colon", "gullet", "mouth", "stomach", "C"],
  ["Astronomy", "A ball of dust and frozen gases that orbits the sun in a long stretched-out path is known as", "comet", "asteroids", "planetoids", "meteors", "A"],
  ["Materials", "Which material is commonly used in making simple agricultural tools like hoes and shovels?", "Aluminium", "Plastic", "Steel", "Wood", "C"],
  ["Mixtures", "An example of a homogeneous mixture is", "sand and water", "oil and vinegar", "salt and pepper", "sugar and water", "D"],
  ["Chemical reactions", "The word equation that represents the reaction between NaOH and HCl is", "Sodium hydroxide + hydrochloric acid -> ammonia", "Sodium hydroxide + hydrochloric acid -> hydrogen and water", "Sodium hydroxide + hydrochloric acid -> water and gas", "Sodium hydroxide + hydrochloric acid -> salt and water", "D"],
  ["Soils", "Plants grow best in soils that are rich in", "grains of sand", "lumps of clay", "layers of gravel", "decaying plants and animals", "D"],
  ["Life cycles", "Which of the options below shows the stages of the housefly life cycle after hatching?", "adult, larva, egg, pupa", "egg, adult, pupa, larva", "larva, pupa, adult, egg", "pupa, egg, larva, adult", "C"],
  ["States of matter", "What happens to the particles of a solid when it is heated to its melting point?", "They break free from their fixed positions", "They disperse in the air as individual particles", "They stop moving altogether", "They vibrate faster but remain in fixed position", "A"],
  ["Energy", "A vehicle of mass 400 kg is moving with a velocity of 30 m/s. What is its kinetic energy?", "18,000 J", "180,000 J", "180,000 W", "20,000 J", "B"],
  ["Energy", "Which of the following forms of energy is visible to the eyes?", "Light energy", "Nuclear energy", "Sound energy", "Heat energy", "A"],
  ["Chemical reactions", "Which of the following is not a chemical change?", "crumpling of paper", "burning of wood", "mixing of an acid and a base", "rusting of iron", "A"],
  ["Animals", "A goat always chews its cud. The goat is said to be a", "monogastric", "poultry", "ruminant", "non-ruminant", "C"],
  ["Astronomy", "Which of the following is an inner planet?", "Venus", "Jupiter", "Neptune", "Uranus", "A"],
  ["Farming", "Mr Asemiah has a plot of land. He uses part for crop cultivation and part for rearing goats. What farming system is Mr. Asemiah practising?", "Crop rotation", "Mixed cropping", "Mixed farming", "Shifting cultivation", "C"],
  ["Anatomy", "The crown and the root of the tooth meet at a point called", "dentine", "neck", "pulp cavity", "periodontal membrane", "B"],
  ["Matter", "The building block of a material with the smallest unit of matter that retains the properties of an element is", "an ion", "an atom", "a molecule", "a proton", "B"],
  ["Ecology", "Grasshopper management is crucial because of all the following reasons except", "damage to crops", "incomplete metamorphosis", "ecosystem disruption", "livestock harm", "B"],
  ["Physics", "A hunter experiences a backward force upon firing a gun. Which of Newton's laws of motion is demonstrated in the situation?", "first law", "second law", "third law", "law of inertia", "C"],
  ["Heat", "How does heat transfer occur primarily in a metal object?", "Conduction", "Convection", "Radiation", "Absorption", "A"],
  ["Light", "What principle of light represents the bending of a pencil in a beaker containing water?", "Dispersion", "Refraction", "Reflection", "Diffraction", "B"],
  ["Health", "Mensah had a deep cut on the skin. After some minutes, the blood clotted. What accounted for the clotting of blood?", "The leucocytes", "The erythrocytes", "The veins", "The platelets", "D"],
  ["Astronomy", "Which of the following heavenly bodies produces and emits its own light?", "Mars", "Meteorite", "Moon", "Sun", "D"],
  ["Ecology", "The linear sequence of living things feeding and being fed on is called", "linear feeding", "food chain", "food web", "nutrition", "B"],
  ["Health", "Canned foods and drinks have expiry dates on them. The hazard in taking an expired drink is", "food poisoning", "impaired hearing", "poor circulation of blood", "suffocation", "A"],
  ["Heat", "A bowl of water on a gas stove was initially cold. It became warm after some time. What was the mode of heat transfer in the water?", "Conduction", "Convection", "Emission", "Radiation", "B"],
  ["Soils", "Manure improves the soil fertility by adding nutrients such as", "copper", "oxygen", "nitrogen", "silver", "C"],
  ["Animals", "A fish is able to breathe in water. What organ enables the fish to breathe?", "Gill", "Dorsal fin", "Pectoral fin", "Scales", "A"],
  ["Chemistry", "How many different elements are present in the compound MgSO4?", "2", "3", "4", "5", "B"],
  ["Chemistry", "The following are binary compounds except", "NaCl", "CaCl2", "H2O", "NH4Cl", "D"],
  ["Chemistry", "The oxidation number for calcium (Ca) is", "+1", "+2", "-2", "0", "B"],
  ["Climate", "A place with low rainfall for many months would have", "fresh climate", "wet climate", "moist climate", "dust climate", "D"],
  ["Light", "A natural phenomenon that illustrates the dispersal of light is", "a rainbow", "an eclipse", "a rainfall", "an echo", "A"],
  ["Economy", "An economy that aims at reducing environmental risk is known as", "blue economy", "flattened economy", "green economy", "developed economy", "C"],
  ["Farming", "Flat beds are most suitable for the following crops except", "cassava", "watermelon", "maize", "plantain", "B"],
  ["Nutrition", "The end-product of cassava is", "amino acids", "fatty acids", "glycerol", "starch", "D"],
];

const THEORY: [string, "Short answer" | "Essay" | "Practical", number, string, string][] = [
  ["Electronics, cells, farm tools and simple machines", "Practical", 40,
   "1. (a) Fig. 1(a) shows electronic components. Study them carefully and answer the questions that follow. (i) Name each of the electronic components labelled I, II and III. (ii) Give one function of each of the components labelled I, II and III. (iii) What happens to the part labelled III in an electronic circuit when it is (a) forward bias, (b) reverse bias. (b) The picture in Fig. 1(b) is the structure of a cell. Study it carefully and answer the questions that follow. (i) Name the type of cell. (ii) Identify each of the parts labelled I, II and III. (iii) Give one function of each of the parts labelled I, II and III. (iv) Why is the cell membrane semi-permeable in nature? (c) Fig. 1(c) shows agricultural farm tools. Study them carefully and answer the questions that follow. (i) Name the agricultural tools labelled I, II and III. (ii) Give one use of each of the tools named above. (iii) State one way of maintaining the farm tool labelled II. (d) The illustration in Fig. 1(d) represents a simple machine. Study it carefully and answer the questions that follow. (i) What class of simple machine does it represent? (ii) Name the parts labelled I, II and III. (iii) Give two examples of machines used in everyday life which work on the same principle as the system illustrated above.",
   "Marking guide: (a)(i) I = capacitor, II = resistor, III = diode/LED (3 marks). (ii) one function each (6 marks). (iii) forward bias conducts, reverse bias blocks (4 marks). (b)(i) plant cell (2). (ii) I = cell wall, II = nucleus/nucleolus, III = cytoplasm (3). (iii) one function each (3). (iv) selectively permeable, allows small molecules through (2). (c)(i) I = watering can, II = trowel, III = sickle (3). (ii) one use each (6). (iii) clean, oil, store dry (1). (d)(i) lever (class 1/2/3) (2). (ii) I = effort, II = load, III = fulcrum (6). (iii) two examples e.g. scissors, wheelbarrow, pliers (2). Total 40."],
  ["Cells", "Short answer", 15,
   "2. (a) (i) Distinguish between prokaryotic and eukaryotic cells. (ii) In table form, classify these organisms as prokaryotic or eukaryotic: cocoa plant, bacteria, algae, cattle. (b) (i) What is a communicable disease? (ii) Give three examples of communicable diseases. (c) State three characteristics of a crop rotational system of farming. (d) (i) State Newton's First Law of motion. (ii) Explain two applications of Newton's First Law of motion in life.",
   "Marking guide: (a)(i) prokaryotic has no nucleus/membrane-bound organelles, eukaryotic has nucleus (2). (ii) bacteria prokaryotic; cocoa plant, algae, cattle eukaryotic (5). (b)(i) disease that spreads from person to person (2). (ii) any three e.g. cholera, TB, malaria (3). (c) any three characteristics (3). (d)(i) inertia (2). (ii) two applications (3). Total 15."],
  ["Farm tools and energy", "Short answer", 15,
   "3. (a) (i) What is handling and maintaining farm tools? (ii) State three importance of handling and maintaining farm tools. (b) Explain how life on earth would be like without the sun. (c) (i) What is electricity transmission? (ii) State the stages of electricity transmission.",
   "Marking guide: (a)(i) proper use and care of tools (3). (ii) three importance (3). (b) no light, heat, photosynthesis, life impossible (3). (c)(i) sending electricity from power station to consumers (3). (ii) generation, transmission, distribution (3). Total 15."],
  ["Waste and farming", "Short answer", 15,
   "4. (a) (i) What are good waste management practices? (ii) State the types of waste. (iii) Give three sources of waste. (b) Explain the term 'farming system'. (c) (i) What is tooth decay? (ii) State two causes of tooth decay. (iii) Give three ways of preventing tooth decay.",
   "Marking guide: (a)(i) reduce, reuse, recycle, proper disposal (4). (ii) solid, liquid, gaseous (3). (iii) three sources (3). (b) methods of producing crops/animals (3). (c)(i) decay of tooth enamel by bacteria (2). (ii) two causes (2). (iii) three ways (3). Total 15? adjust to 15."],
  ["Nutrients and energy", "Short answer", 15,
   "5. (a) (i) What are inorganic plant nutrients? (ii) Give two examples of inorganic plant nutrients. (b) Give two importance of energy conservation. (c) Give two importance each of crude oil and water to human life. (d) (i) With the help of a diagram, explain metamorphosis in the life cycle of the anopheles mosquito. (ii) Give two economic importance of the anopheles mosquito. (e) Give two importance of water and animal feed to the growth of animals.",
   "Marking guide: (a)(i) mineral nutrients from soil (2). (ii) two examples e.g. nitrogen, phosphorus (2). (b) two importance (2). (c) crude oil: fuel, plastics; water: drinking, cooking (4). (d)(i) egg-larva-pupa-adult with diagram (3). (ii) two importance (2). (e) two importance (2). Total 15."],
];

const GROUPS: [string, typeof MCQ, typeof THEORY][] = [["sci", MCQ, THEORY]];

const base = buildPaper("Mock", "Basic", "pxy", GROUPS, "2026");
// Attach the four figures to the practical question (pxy41).
const out = base.map((q) => {
  if (q.id === "pxy38") {
    return { ...q, diagrams: [FIG_PXY_ELECTRONICS, FIG_PXY_CELL, FIG_PXY_TOOLS, FIG_PXY_MACHINE] };
  }
  return q;
});

export const SCIENCE_MOCK_2026_QUESTIONS: PastQuestion[] = out as PastQuestion[];
