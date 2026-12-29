import { buildBank } from "./pastQuestionsBase";
import type { SubjectGroup } from "./pastQuestionsBase";

// Sample questions from the December 2026 papers:
// - Fast Printing BECE Computing: Paper 1, questions 33 to 40.
// - GBAT Computing (Mock): Paper 1, questions 1 to 26, and the Paper 2 essay
//   and practical topics.
// - CEPME Science questions and answers (Mock), with practical work.
// They use their own id prefixes (pxb, pxm, pxs), so the ids in saved school
// data stay the same.

const BECE_COMPUTING: SubjectGroup[] = [
  [
    "ict",
    [
      ["Programming and Data Types", "What do we call a value in programming that cannot be changed?", "A constant", "A variable", "A string", "An integer"],
      ["Programming and Data Types", "A weather app needs to store the precise temperature, which is 98.6 degrees. What data type should the programmer use to store this decimal number?", "Float", "Integer", "Boolean", "String"],
      ["Programming and Data Types", "Why must a programmer specify the data type of a value?", "To tell the computer how to store and process the data", "To give the variable a more descriptive name", "To make the program colourful", "To prevent the computer from overheating"],
      ["Word Processing – Microsoft Word", "An author is writing a novel and needs software that is designed mainly for formatting text, adding chapters and inserting page breaks. Which tool should they select?", "Microsoft Word", "Microsoft Excel", "Adobe Photoshop", "Mozilla Firefox"],
      ["Word Processing – Microsoft Word", "Which Microsoft Word tool identifies and corrects misspelt words?", "Spell Check", "Find and Replace", "Word Count", "Track Changes"],
      ["Word Processing – Microsoft Word", "Which Microsoft Word tool can change every occurrence of 'Smythe' to another chosen name throughout a document?", "Find and Replace", "To locate and delete unwanted files", "To count the number of words", "To check for grammar errors"],
      ["Word Processing – Microsoft Word", "A teacher requires a text to have a straight, even edge on both the left and right sides, like in a book. Which alignment option should they choose?", "Justify", "Left align", "Right align", "Center align"],
      ["Word Processing – Microsoft Word", "Which file extension is commonly used when saving a Microsoft Word document?", ".docx", ".txt", ".pdf", ".xls"],
    ],
  ],
];

const MOCK_COMPUTING: SubjectGroup[] = [
  [
    "ict",
    [
      ["Introduction to Computing and Computer Systems", "Which of the following best describes a computer?", "An electronic device that accepts data, processes it and produces information", "A machine that only plays games", "A device used only for typing", "A machine that cannot store data"],
      ["Introduction to Computing and Computer Systems", "The physical parts of a computer that can be seen and touched are called ___.", "Hardware", "Software", "Data", "Information"],
      ["Introduction to Computing and Computer Systems", "Which component is known as the brain of the computer?", "CPU", "Monitor", "Keyboard", "Printer"],
      ["Introduction to Computing and Computer Systems", "Which of these is an input device?", "Mouse", "Printer", "Speaker", "Monitor"],
      ["Introduction to Computing and Computer Systems", "Which of these is an output device?", "Monitor", "Scanner", "Microphone", "Keyboard"],
      ["Introduction to Computing and Computer Systems", "A computer system consists of ___.", "Hardware, software and user", "Hardware only", "Software only", "Monitor and keyboard only"],
      ["Data, Information and Storage", "Raw facts and figures entered into a computer are called ___.", "Data", "Information", "Program", "File"],
      ["Data, Information and Storage", "Which storage device is used to store data permanently?", "Hard disk drive", "RAM", "Cache", "Register"],
      ["Data, Information and Storage", "RAM is described as volatile because ___.", "It loses its contents when power is off", "It is very fast", "It stores data permanently", "It is an output device"],
      ["Data, Information and Storage", "Which unit is the smallest unit of data?", "Bit", "Byte", "Kilobyte", "Megabyte"],
      ["Data, Information and Storage", "1 kilobyte is equal to ___.", "1024 bytes", "100 bytes", "512 bytes", "1000 megabytes"],
      ["Software and Operating Systems", "Programs that tell the computer what to do are called ___.", "Software", "Hardware", "Data", "Information"],
      ["Software and Operating Systems", "Which of the following is an operating system?", "Windows", "Microsoft Word", "Google Chrome", "Microsoft Excel"],
      ["Software and Operating Systems", "Which software is used for typing documents?", "Word processor", "Spreadsheet", "Database", "Presentation"],
      ["Software and Operating Systems", "An example of application software is ___.", "Microsoft PowerPoint", "Windows", "Linux", "BIOS"],
      ["Internet, Networking and Communication", "WWW stands for ___.", "World Wide Web", "World Web Wide", "Wide World Web", "Web World Wide"],
      ["Internet, Networking and Communication", "Which device is needed to connect to the internet?", "Modem or router", "Printer", "Scanner", "Speaker"],
      ["Internet, Networking and Communication", "An example of a web browser is ___.", "Google Chrome", "Microsoft Word", "Windows", "Excel"],
      ["Internet, Networking and Communication", "Sending messages electronically over the internet is called ___.", "E-mail", "Fax", "Printing", "Scanning"],
      ["Internet, Networking and Communication", "A network that covers a small area like a school is called ___.", "LAN", "WAN", "MAN", "Internet"],
      ["Microsoft Office Applications", "Microsoft Excel is mainly used for ___.", "Calculations and spreadsheets", "Typing letters", "Drawing", "Playing music"],
      ["Microsoft Office Applications", "Microsoft PowerPoint is used for ___.", "Presentations", "Calculations", "Browsing", "Programming"],
      ["Microsoft Office Applications", "In Microsoft Word, Ctrl + S is used to ___.", "Save", "Open", "Print", "Copy"],
      ["Microsoft Office Applications", "Ctrl + P is used to ___.", "Print", "Paste", "Save", "Cut"],
      ["Health, Safety and Computer Ethics", "Which practice helps to protect a computer from viruses?", "Installing antivirus software", "Turning off the monitor", "Using a mouse", "Printing documents"],
      ["Health, Safety and Computer Ethics", "A secret code used to protect a computer account is called a ___.", "Password", "Username", "File name", "Folder"],
    ],
    [
      ["Introduction to Computing and Computer Systems", "Essay", 10, "Explain the difference between hardware and software. Give two examples of each.", "Hardware is the physical part of a computer that can be seen and touched, for example the CPU, monitor, keyboard and mouse. Software is the set of programs or instructions that tell the computer what to do, for example Windows, Microsoft Word and Google Chrome. 6 marks for the clear difference with examples, and 4 marks for correct examples."],
      ["Internet, Networking and Communication", "Essay", 10, "State three uses of the internet and two dangers of using it.", "Uses: sending and receiving e-mail, searching for information, online learning, online shopping, video calls and downloading files. Dangers: computer viruses, hacking, identity theft, sharing personal details with strangers and online scams. Any three uses, 2 marks each, and any two dangers, 2 marks each."],
      ["Health, Safety and Computer Ethics", "Essay", 8, "Describe three health and safety practices to follow when using a computer.", "Sit upright with the back straight and the feet flat on the floor; keep the screen about an arm's length from the eyes; take short breaks to rest the eyes and wrists; keep liquids away from the computer; keep the room well lit and keep the wires safely. Any three points, 2 marks for the point and 1 mark for the explanation."],
      ["Introduction to Computing and Computer Systems", "Practical", 10, "Your school has a desktop computer with a keyboard, a mouse, a monitor, a printer, a scanner, a flash drive and a hard disk. (a) Group the devices into input, output and storage devices. (b) State one function of the CPU and one function of RAM.", "Input: keyboard, mouse and scanner. Output: monitor and printer. Storage: flash drive and hard disk. CPU: processes data and controls the work of the computer. RAM: stores the data and programs in use temporarily while the computer is on. 6 marks for the correct groups (1 mark per device) and 4 marks for the two functions."],
      ["Microsoft Office Applications", "Practical", 10, "Type a short passage about your school in Microsoft Word. Make the heading bold and centred, justify the body text, and save the file as MySchool.docx.", "A Word document saved with the exact name MySchool.docx; the heading typed in bold and centred; the body text typed without spelling mistakes and justified; the file saved in the correct folder. Award 2 marks for each correct step and 2 marks for accurate typing."],
      ["Microsoft Office Applications", "Practical", 10, "Open Microsoft Excel and enter the names and marks of five pupils in a table. Use a formula to find the total and the average mark, insert a column chart, and save the file as Marks.xlsx.", "Names and marks entered in a clear table; total found with a formula such as =SUM(B2:B6); average found with a formula such as =AVERAGE(B2:B6); a column chart that shows the marks; the file saved as Marks.xlsx. Award 2 marks for each correct step."],
    ],
  ],
];

const MOCK_SCIENCE: SubjectGroup[] = [
  [
    "sci",
    [
      ["Acids, Bases and Salts", "Which of these is an inorganic (mineral) acid?", "Hydrochloric acid (HCl)", "Sodium chloride (NaCl)", "Potassium hydroxide (KOH)", "Calcium carbonate (CaCO3)"],
      ["Acids, Bases and Salts", "A salt is formed when all or part of the hydrogen in an acid is replaced by ___.", "a metal or ammonium ion", "a non-metal only", "oxygen", "water"],
      ["Acids, Bases and Salts", "Salt is the product of a reaction between ___.", "an acid and a base", "two acids", "two bases", "two metals"],
      ["Acids, Bases and Salts", "Which of these is a property of salts?", "They conduct electricity when aqueous", "They are insoluble in water", "They have a low melting point", "They turn blue litmus paper red"],
      ["Acids, Bases and Salts", "Salts are neutral to litmus. This means that salts ___.", "do not change the colour of litmus paper", "turn blue litmus paper red", "turn red litmus paper blue", "dissolve litmus paper"],
      ["Energy and Energy Conversion", "Energy can neither be created nor destroyed but can be transformed from one form to another. This is called the ___.", "law of conservation of energy", "law of inertia", "law of reflection", "law of magnetism"],
      ["Energy and Energy Conversion", "Energy conversion is the change of energy from ___.", "one form to another", "a gas to a liquid", "a solid to a gas", "one place to another only"],
      ["Energy and Energy Conversion", "Lighting a candle changes chemical energy mainly into ___.", "light energy and heat energy", "kinetic energy and sound energy", "electrical energy and light energy", "sound energy and heat energy"],
      ["Energy and Energy Conversion", "Dissolving calcium carbonate in water changes chemical energy into ___.", "heat energy", "light energy", "sound energy", "electrical energy"],
      ["Energy and Energy Conversion", "Sharpening a cutlass changes chemical energy first into ___.", "kinetic energy", "light energy", "electrical energy", "heat energy"],
      ["Animal Husbandry – Feeds and Feeding", "Which of these is NOT a type of animal feed?", "Plastic feed", "Basal feed", "Concentrate feed", "Roughage feed"],
      ["Animal Husbandry – Feeds and Feeding", "Which of these poultry feeds is given mainly to supply calcium?", "Oyster shell or bone meal", "Maize", "Wheat bran", "Soybean meal"],
      ["Animal Husbandry – Feeds and Feeding", "Which of these is a common feed for goats?", "Elephant grass", "Oyster shell", "Fish meal", "Bone meal"],
      ["Animal Husbandry – Feeds and Feeding", "Goats and sheep are called ruminants because they ___.", "have complex stomachs that digest fibrous feed", "have simple stomachs", "eat only concentrates", "are non-ruminants"],
      ["Animal Husbandry – Feeds and Feeding", "Which of these is a non-ruminant?", "Poultry", "Goat", "Sheep", "Cow"],
      ["Animal Husbandry – Feeds and Feeding", "Which of these is a legume leaf used as feed for goats?", "Leucaena", "Elephant grass", "Guinea grass", "Cassava peels"],
      ["Animal Husbandry – Feeds and Feeding", "Which of these is an effect of lack of water in farm animals?", "Dehydration", "Increase in weight", "Proper functioning of body systems", "Moist mucous membranes"],
      ["Electronics – Diodes", "Forward bias is the process of putting a voltage across a diode so that ___.", "current flows easily", "current does not flow easily", "the diode is destroyed", "the battery is reversed"],
      ["Electronics – Diodes", "Reverse bias is the process of putting a voltage across a diode in the opposite direction so that ___.", "current does not flow easily", "current flows easily", "the resistance becomes zero", "the diode glows"],
      ["Electronics – Diodes", "Which component allows current to flow in one direction only?", "Diode", "Resistor", "Switch", "Battery"],
      ["Electronics – Diodes", "In a forward bias circuit, the terminal of a diode connected to the positive terminal of the battery is the ___.", "anode", "cathode", "resistor", "switch"],
      ["Respiration", "Respiration is the chemical process of breaking down food, mainly glucose, to release ___.", "energy, water and carbon dioxide", "energy, water and oxygen", "carbon dioxide and oxygen only", "energy and nitrogen"],
      ["Respiration", "Which of these is an importance of respiration?", "It produces energy for cells", "It prevents cell division", "It stops the removal of carbon dioxide", "It cools mammals below the required temperature"],
      ["Respiration", "Respiration that takes place with the use of oxygen is called ___.", "aerobic respiration", "anaerobic respiration", "photosynthesis", "transpiration"],
      ["Respiration", "Which gas is released during respiration?", "Carbon dioxide", "Oxygen", "Nitrogen", "Hydrogen"],
      ["Respiration", "Respiration in plants provides carbon dioxide for ___.", "photosynthesis", "transpiration", "digestion", "excretion"],
      ["Crop Production – Nursery and Beds", "A nursery is a special place prepared for ___.", "raising seedlings before transplanting", "storing harvested crops", "keeping farm animals", "drying maize"],
      ["Crop Production – Nursery and Beds", "Which of these is a type of bed used in a nursery?", "Sunken bed", "Hanging bed", "Water bed", "Glass bed"],
      ["Crop Production – Nursery and Beds", "Which of these crops is best grown on a raised bed?", "Tomatoes", "Maize", "Cassava", "Rice"],
      ["Crop Production – Nursery and Beds", "Rice is best grown on a ___ bed.", "sunken", "raised", "hanging", "flat"],
      ["Crop Production – Nursery and Beds", "Seedlings are moved from the nursery to their permanent land in a process called ___.", "transplanting", "harvesting", "pruning", "mulching"],
      ["Crop Production – Nursery and Beds", "Which of these crops is grown on a flat bed?", "Maize", "Tomatoes", "Onion", "Carrot"],
    ],
    [
      ["Acids, Bases and Salts", "Practical", 10, "You are given three colourless liquids labelled A, B and C, blue litmus paper, red litmus paper and a glass rod. Describe how you would test each liquid to find out whether it is an acid, a base or a salt. State the expected observation for each.", "Use a clean glass rod to put a drop of each liquid on separate pieces of blue and red litmus paper, and use a clean rod for each liquid. An acid turns blue litmus paper red and leaves red litmus paper red. A base turns red litmus paper blue and leaves blue litmus paper blue. A salt solution is neutral and leaves both litmus papers unchanged. 2 marks for the correct method, 6 marks for each correct test and observation, and 2 marks for using separate clean rods."],
      ["Energy and Energy Conversion", "Short answer", 6, "List the energy changes that take place when (a) a candle is lit, (b) calcium carbonate is dissolved in water, and (c) a cutlass is sharpened.", "(a) Chemical energy → light energy + heat energy. (b) Chemical energy → heat energy. (c) Chemical energy → kinetic energy → sound energy + heat energy. 2 marks for each correct energy change."],
      ["Electronics – Diodes", "Practical", 10, "Set up a forward bias and a reverse bias circuit using a diode, a resistor, an LED and a battery. Draw the circuit diagram for each set-up and state what happens to the LED in each case.", "Forward bias: the anode of the diode is connected to the positive terminal of the battery and the cathode to the negative terminal through the resistor. Current flows easily and the LED lights. Reverse bias: the anode is connected to the negative terminal and the cathode to the positive terminal. Current does not flow easily and the LED does not light. 4 marks for the two correct circuit diagrams, 4 marks for the correct connections, and 2 marks for the correct LED observation."],
      ["Animal Husbandry – Feeds and Feeding", "Practical", 8, "You are given three feed samples labelled X, Y and Z. (a) Name two feeds that supply calcium to poultry. (b) State one difference between the stomach of a goat and the stomach of a fowl.", "(a) Oyster shell and bone meal. (b) A goat is a ruminant with a complex stomach that digests fibrous feed such as grass, while a fowl is a non-ruminant with a simple stomach and cannot digest large amounts of fibre efficiently. 4 marks for (a), 2 marks each, and 4 marks for the clear difference in (b)."],
      ["Crop Production – Nursery and Beds", "Practical", 8, "Describe how you would prepare a nursery bed and transplant seedlings from the nursery to a permanent field.", "Choose a well-drained site near water; clear the land and remove weeds and stones; dig and loosen the soil; make a flat, sunken or raised bed of fine soil; sow the seeds in rows and water gently; shade and water the seedlings regularly; water the bed before lifting seedlings so the roots and soil stay together; lift the seedlings carefully and transplant them at the right spacing in the evening or on a cloudy day. 4 marks for preparing the bed and 4 marks for transplanting correctly."],
    ],
  ],
];

export const SAMPLE_PAST_QUESTIONS = [
  ...buildBank("BECE", "Basic", "pxb", BECE_COMPUTING, "2026"),
  ...buildBank("Mock", "Basic", "pxm", MOCK_COMPUTING, "2026"),
  ...buildBank("Mock", "Basic", "pxs", MOCK_SCIENCE, "2026"),
];
