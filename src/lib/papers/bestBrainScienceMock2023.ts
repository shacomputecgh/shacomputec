import { FIG_PYA_CELLS, FIG_PYA_HEAT, FIG_PYA_CYCLES, FIG_PYA_TOOLS } from "./figures/data";
import { buildPaper } from "../pastQuestionsBase";
import type { PastQuestion } from "../pastQuestionsBase";

// Best Brain Science Mock 1 (October 2023 Integrated Science). Printed answer
// key on p.7 used for the objective answers and printed marking guide for the
// essay section. Prefix "pya".
// Exam is "Mock", level "Basic", year 2023, subject "sci".

const MCQ: [string, string, string, string, string, string, "A" | "B" | "C" | "D"][] = [
  ["Light emitting diodes", "Which of the following are true about light emitting diodes? I. They are tiny light bulbs that fit easily into an electrical circuit. II. They form the numbers on digital clocks. III. They transmit information from remote controls. IV. They light up watches and tell you when appliances are turned on", "I and III only", "I, II and III only", "I, II, III and IV", "II, III and IV only", "C"],
  ["Digestive system", "The part of the digestive system that is responsible for absorbing water from digested food is the", "small intestine", "large intestine", "stomach", "rectum", "A"],
  ["Capacitor", "A capacitor is fully charged when", "voltage becomes zero", "supply voltage and capacitor voltages are the same or equal", "voltage is limitless", "capacitor voltage is equal to half of the supply voltage", "B"],
  ["Soil", "In addition to the rock particles, the soil contains", "air, water and salt", "organic matter, sugar and water", "minerals, organic matter, air and water", "living organism, water and salt", "C"],
  ["Housefly life cycle", "The complete life cycle of a housefly takes between", "7 to 10 days", "15 to 30 days", "31 to 45 days", "8 days to 24 days", "A"],
  ["Magnets and electric charges", "Which of the following properties is common to both magnets and electric charges?", "Opposite ends repel and like ends attract", "Opposite ends attract, like poles repel", "Opposite ends and like ends repel", "Opposite ends and like ends are neutral", "B"],
  ["Magnetic materials", "Which of the following is non-magnetic?", "Aluminum foil", "Drawing pins", "Refrigerator", "Iron nail", "A"],
  ["Levers", "In a 2nd class lever, the load is", "as close to the effort as possible", "between the pivot and the effort", "as far away from the fulcrum as possible", "as close to the fulcrum as possible", "B"],
  ["Conservation of energy", "The law of conservation of energy states that energy", "can be created and destroyed", "cannot be created nor destroyed", "can be transformed to all other forms", "can never be transformed to any other form", "B"],
  ["Planets", "The farther away a planet is from the sun,", "the colder the planet", "the shorter the time it takes to go round the planet", "the hotter the planet", "the shorter the length of day and night", "A"],
  ["Atomic structure", "The maximum number of electrons that can occupy the K-shell of an atom is", "2", "8", "18", "32", "A"],
  ["Nuclear energy", "Which form of energy is obtained from the splitting of the nucleus of an atom?", "Chemical energy", "Radiant energy", "Thermal energy", "Nuclear energy", "D"],
  ["Nutrition", "The food nutrient present in sugar is", "fat", "protein", "vitamin", "carbohydrate", "D"],
  ["Water cycle", "The energy that turns ocean water into water vapour comes from", "the Sun", "magma", "hurricane", "plants", "A"],
  ["Energy", "What type of energy is stored in kerosene?", "Heat energy", "Chemical energy", "Potential energy", "Light energy", "B"],
  ["Light", "When the path of light is blocked by a solid opaque object", "the light bends", "the light passes through", "the light is blocked and a shadow is formed", "the light changes its color", "C"],
  ["Ecosystem", "In an ecosystem, a hawk that eats a frog is a", "producer", "primary consumer", "secondary consumer", "tertiary consumer", "D"],
  ["Levers", "An example of a first class lever is", "bottle opener", "crowbar", "wheelbarrow", "fishing rod", "B"],
  ["Communicable diseases", "The most common carrier of communicable diseases is", "housefly", "ant", "mosquito", "cockroach", "A"],
  ["Periodic table", "Elements on the periodic table are arranged in order of", "increasing density", "decreasing density", "increasing atomic number", "decreasing atomic number", "C"],
  ["Digestion", "Complete digestion of food occurs in the", "mouth", "stomach", "small intestine", "large intestine", "C"],
  ["Electricity", "The rate of flow of electrical charge is called", "current", "voltage", "capacitance", "resistance", "A"],
  ["Cell", "The part of the cell that contains the DNA is the", "chloroplast", "vacuole", "nucleus", "cytoplasm", "C"],
  ["Teeth", "The canine tooth is mainly used for", "grinding", "crushing", "tearing", "chewing", "C"],
  ["Prokaryotic cells", "Which of the following is found in all prokaryotic cells but in only some eukaryotic cells?", "Cell membrane", "Cell wall", "Mitochondria", "Ribosome", "B"],
  ["Hard water", "The calcium ions contained in hard water", "are good for strong bones and teeth", "make digestion of food difficult", "fastens the process of digestion", "causes heart ailments", "A"],
  ["Farming", "Using raised beds for planting helps to", "reduce waterlogging", "provide aeration to the roots", "maintain moisture levels", "reduce the need for watering", "A"],
  ["Communicable diseases", "Bacterial communicable diseases are usually treated with", "vaccination", "antiviral medications", "antibiotics", "surgery", "C"],
  ["Machines", "A suitable machine for loading drums of palm oil onto a truck is", "a screw", "a crowbar", "a wheel barrow", "an inclined plane", "D"],
  ["Light emitting diode", "The Light Emitting Diode is not found in", "electronic indicators", "remote controls", "power generation", "making of sign posts", "C"],
  ["Bacteria", "Bacteria is made up of", "plant cell", "animal cell", "eukaryotic cell", "prokaryotic cell", "D"],
  ["Farm tools", "One effective use of the hand fork is for", "weeding", "preparing mounds", "stirring beds", "pruning", "C"],
  ["Fossil fuels", "When fossil fuels are burned, carbon dioxide is", "released into the atmosphere", "absorbed into the soil", "taken up by living organisms", "absorbed from the atmosphere", "A"],
  ["Green economy", "The main goal of a green economy is to", "industrialize", "reduce greenhouse gas emissions", "increase resource consumption", "reduce rural urban migration", "B"],
  ["Digestion", "Mastication is an important digestive activity which occurs in the", "stomach", "oesophagus", "mouth", "small intestine", "C"],
  ["Respiratory system", "The diaphragm is associated with the", "digestive system", "reproductive system", "respiratory system", "circulatory system", "C"],
  ["Capacitor", "In electronic circuits, charge and discharge is the work of the", "capacitor", "inductor", "switch", "light emitting diode", "A"],
  ["Animals", "A rabbit can be described as a", "monogastric carnivore", "ruminant carnivore", "monogastric herbivore", "ruminant herbivore", "C"],
  ["Magnetism", "You can increase the strength of the magnetic force between two magnets by", "decreasing their sizes", "increasing their distance", "flipping their poles", "bringing them closer together", "D"],
  ["Inertia", "The property of an object at rest to remain at rest is known as", "stationary", "motion", "potential energy", "Inertia", "D"],
];

const THEORY: [string, "Short answer" | "Essay" | "Practical", number, string, string][] = [
  ["Cells, heat transfer, natural cycles and agricultural tools", "Practical", 40,
   "1. (a) The diagrams below illustrate three different types of living cells X, Y and Z. Study them carefully and answer the questions that follow. (i) Identify the cells labelled X, Y and Z. [3 marks] (ii) Name the parts labelled I, II, III and IV of X. [2 marks] (iii) Name the parts labelled M, N, O, and P of Y. [2 marks] (iv) Name the parts labelled A, B and C of Z. [3 marks] (b) The diagram below illustrates a mode of heat transfer. Study the diagram carefully and answer the questions that follow. (i) Identify the mode of heat transfer demonstrated above. [2 marks] (ii) Explain the mode of heat transfer mentioned in 1(b)(i) above. [2 marks] (iii) In which direction will the heat flow? [2 marks] (iv) What is observed as the metal rod is heated for a while? [2 marks] (v) State the conclusion from the experiment above. [2 marks] (c) The diagram below shows two natural cycles in life. Study them carefully and answer the questions that follow. (i) Identify the cycles shown as A and B. [2 marks] (ii) Name and explain the processes labeled I, II, III and IV of A. [4 marks] (iii) Name and explain the processes labeled I, II, III and IV of B. [4 marks] (d) The diagrams below illustrate some agricultural tools. Study them carefully and answer the questions that follow. (i) Identify the agricultural tools labeled A, B, C and D. [2 marks] (ii) State the use of each tool labelled A, B, C and D. [6 marks] (iii) Give two general ways of maintaining the tools above. [2 marks]",
   "Marking guide: (a)(i) X = animal cell, Y = plant cell, Z = bacterial cell (3). (ii) I = cell membrane, II = cytoplasm, III = nucleus, IV = ribosomes (4, 0.5 each). (iii) M = vacuole, N = cytoplasm, O = cell wall, P = chloroplast (4). (iv) A = cell wall/capsule, B = cell wall, C = nucleoid (3). (b)(i) conduction (2). (ii) heat transfer through a solid by vibration of particles (2). (iii) from the hot end to the cold end (2). (iv) pins fall off as the wax melts (2). (v) metals are good conductors of heat (2). (c)(i) A = water cycle, B = carbon cycle (2). (ii) I = evaporation, II = condensation, III = precipitation, IV = transpiration/collection (4). (iii) I = photosynthesis, II = respiration, III = decomposition, IV = combustion (4). (d)(i) A = trowel, B = watering can, C = sickle, D = knapsack sprayer (2). (ii) one use each (6). (iii) two ways e.g. clean, oil, store dry (2). Total 40."],
  ["Housefly and energy", "Short answer", 15,
   "2. (a) (i) Name four stages in the life cycle of the housefly. [2 marks] (ii) Identify two breeding places of the housefly. [1 mark] (b) (i) State four advantages of renewable energy resources. [2 marks] (ii) Give two disadvantages of renewable energy resources. [2 marks] (c) (i) State four benefits of water to human life. [2 marks] (ii) In what two ways is the water cycle disrupted by human activities? [2 marks] (d) (i) Give two examples each of organic and inorganic plant nutrients. [2 marks] (ii) Give two functions of nitrogen as a soil nutrient. [2 marks]",
   "Marking guide: (a)(i) egg, larva, pupa, adult (2). (ii) two breeding places e.g. refuse dump, decaying matter (1). (b)(i) four advantages (2). (ii) two disadvantages (2). (c)(i) four benefits (2). (ii) two ways e.g. deforestation, pollution (2). (d)(i) two organic and two inorganic (2). (ii) two functions e.g. leaf growth, protein synthesis (2). Total 15."],
  ["Heat and digestion", "Short answer", 15,
   "3. (a) (i) State two differences between heat and temperature. [2 marks] (ii) Give two advantages of mercury as a thermometric liquid. [2 marks] (b) Give a function of each of the following parts of the digestive system: (i) mouth; (ii) stomach; (iii) small intestine; (iv) large intestine. [4 marks] (c) State two characteristics of trees found on a mountain. [2 marks] (d) (i) Name three metals and three non-metals in the periodic table. [3 marks] (ii) List two of the noble gases. [2 marks]",
   "Marking guide: (a)(i) two differences (2). (ii) two advantages e.g. expands uniformly, visible (2). (b) one function each (4). (c) two characteristics (2). (d)(i) three metals and three non-metals (3). (ii) two noble gases (2). Total 15."],
  ["Poultry and matter", "Short answer", 15,
   "4. (a) (i) Name four types of poultry kept domestically in Ghana. [2 marks] (ii) State four uses of poultry. [2 marks] (b) (i) Give four properties of the liquid state of matter. [2 marks] (ii) State four uses of solids in our daily life. [2 marks] (c) (i) Give two activities that disturb the balance in an ecosystem. [2 marks] (ii) Describe two ways in which plants contribute to the carbon cycle. [2 marks] (d) Describe how the following are formed: (i) rainbow; (ii) shadow. [3 marks]",
   "Marking guide: (a)(i) four types e.g. chicken, duck, turkey, guinea fowl (2). (ii) four uses (2). (b)(i) four properties (2). (ii) four uses (2). (c)(i) two activities (2). (ii) two ways e.g. photosynthesis, respiration (2). (d)(i) refraction/dispersion (1.5). (ii) light blocked by opaque object (1.5). Total 15."],
  ["Covid-19 and cells", "Short answer", 15,
   "5. (a) (i) Identify two symptoms of Covid-19 disease. [2 marks] (ii) State four ways to prevent Covid-19 disease infection. [2 marks] (b) Draw the circuit symbol of the following electronic components and state the use of each: (i) Light emitting diode; (ii) Resistor. [4 marks] (c) (i) State two characteristics of ruminants. [2 marks] (ii) Outline four commercial uses of domestic animals. [2 marks] (d) (i) State two differences between a prokaryote and a eukaryote. [2 marks] (ii) Name two main groups of organisms that have a prokaryotic cell. [1 mark]",
   "Marking guide: (a)(i) two symptoms (2). (ii) four ways (2). (b) symbols and uses (4). (c)(i) two characteristics (2). (ii) four uses (2). (d)(i) two differences (2). (ii) bacteria and archaea (1). Total 15."],
  ["Newton's laws and mosquito", "Short answer", 15,
   "6. (a) State the following: (i) Newton's First Law of Motion. [2 marks] (ii) Newton's Second Law of Motion. [2 marks] (b) Give one feature of each of the four stages in the life cycle of a mosquito. [4 marks] (c) Explain the following terms: (i) Solute; (ii) Solvent; (iii) Solution. [3 marks] (d) State two advantages of (i) sunken beds over raised beds. [2 marks] (ii) raised beds over sunken beds. [2 marks]",
   "Marking guide: (a)(i) inertia (2). (ii) F = ma (2). (b) one feature each for egg, larva, pupa, adult (4). (c) solute/solvent/solution (3). (d)(i) two advantages of sunken beds (2). (ii) two advantages of raised beds (2). Total 15."],
];

const GROUPS: [string, typeof MCQ, typeof THEORY][] = [["sci", MCQ, THEORY]];

const base = buildPaper("Mock", "Basic", "pya", GROUPS, "2023");
const out = base.map((q) => {
  if (q.id === "pya41") {
    return { ...q, diagrams: [FIG_PYA_CELLS, FIG_PYA_HEAT, FIG_PYA_CYCLES, FIG_PYA_TOOLS] };
  }
  return q;
});

export const BEST_BRAIN_SCIENCE_MOCK_2023_QUESTIONS: PastQuestion[] = out as PastQuestion[];
