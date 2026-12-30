import { buildBank } from "./pastQuestionsBase";
import type { PastQuestion, SubjectGroup } from "./pastQuestionsBase";

// Questions from the December 2026 papers, read from the paper pages:
// - GBAT Computing (Mock), December 2026: Paper 1 (objective, questions 1 to
//   40) and Paper 2 (practical skills, Part I question 1 and Part II questions
//   2 to 5), with the answers from the GBAT marking scheme.
// - CEPME Science (Mock), December 2026, Basic 9: Paper 1 (objective,
//   questions 1 to 40) and Paper 2 (questions 1 to 5), with the answers from
//   the CEPME marking scheme.
// - Fast Printing BECE Computing, December 2026: Paper 1 (objective, questions
//   1 to 40) and Paper 2 (essay questions 1 to 5), with model answers.
// They use their own id prefixes (pxg, pxc, pxp), so the ids in saved school
// data stay the same.

/** One objective question in paper order: topic, question, options A to D, and the answer letter. */
type PaperMcq = [topic: string, prompt: string, a: string, b: string, c: string, d: string, answer: "A" | "B" | "C" | "D"];

/** One written question: topic, type, marks, question, and the answer or marking guide. */
type PaperTheory = [topic: string, type: "Short answer" | "Essay" | "Practical", marks: number, prompt: string, answer: string];

/** One subject group: subject id, objective rows, and written rows. */
type PaperGroup = [subjectId: string, rows: PaperMcq[], theory?: PaperTheory[]];

const LETTERS = ["A", "B", "C", "D"] as const;

/** Build paper questions. The option order and the answer letters stay as printed on the paper. */
function buildPaper(
  exam: "BECE" | "Mock",
  level: "Basic" | "SHS",
  prefix: string,
  groups: PaperGroup[],
  year: string
): PastQuestion[] {
  const out: PastQuestion[] = [];
  let n = 0;
  for (const [subjectId, rows, theory = []] of groups) {
    for (const [topic, prompt, a, b, c, d, answer] of rows) {
      const correct = [a, b, c, d][LETTERS.indexOf(answer)];
      out.push({
        id: `${prefix}${++n}`,
        subjectId,
        level,
        type: "Objective",
        text: `${prompt}  A. ${a}  B. ${b}  C. ${c}  D. ${d}`,
        marks: 1,
        exam,
        year,
        topic,
        answer: `${answer}. ${correct}`,
        standard: true,
      });
    }
    for (const [topic, type, marks, prompt, answer] of theory) {
      out.push({
        id: `${prefix}${++n}`,
        subjectId,
        level,
        type,
        text: prompt,
        marks,
        exam,
        year,
        topic,
        answer,
        standard: true,
      });
    }
  }
  return out;
}

/* ---------------- Old sample questions from the December 2026 papers ---------------- */
// These questions were already in the bank. They stay, with the same ids, so the
// questions already saved in the school data do not change.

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

/* ---------------- GBAT Computing Mock, December 2026 ---------------- */

const GBAT_COMPUTING: PaperGroup[] = [
  [
    "ict",
    [
      ["Spreadsheets – Data Analysis and PivotTables", "A shopkeeper wants to calculate the total sales for each product from thousands of sales records. Which tool is most suitable?", "Screen clipping", "Slide transition", "PivotTable", "WordArt", "C"],
      ["Spreadsheets – Charts", "Which spreadsheet feature is most suitable for showing changes in sales over several months?", "A text box", "A line chart", "A page border", "A file explorer window", "B"],
      ["Word Processing – Templates", "Which of the following is an example of a document template?", "A computer mouse", "A pre-designed business letter", "A USB cable", "A computer monitor", "B"],
      ["Spreadsheets – Sorting", "Which sorting option arranges numbers from the smallest to the largest?", "Descending order", "Ascending order", "Random order", "Reverse formatting", "B"],
      ["Spreadsheets – Sorting", "A teacher wants to arrange students' names alphabetically. Which operation should be used?", "Filtering", "Data validation", "Chart animation", "Sorting", "D"],
      ["Desktop Publishing", "What is the purpose of an invitation card?", "To store computer files", "To calculate mathematical formulas", "To repair computer networks", "To welcome people to an event", "D"],
      ["Desktop Publishing", "Which software can be used for desktop publishing?", "Apple Notes", "Microsoft Excel", "File Explorer publisher", "Microsoft Publisher", "D"],
      ["Presentation – Multimedia", "What should a presenter check before presenting a video embedded in PowerPoint?", "Whether the video plays correctly", "Whether the keyboard has been painted", "Whether all files have been deleted", "Whether the monitor has been disconnected", "A"],
      ["Presentation – Slide Layout", "Which feature is best for presenting information in rows and columns on a slide?", "Animation", "Table", "Slide transition", "WordArt", "B"],
      ["Presentation – Animation", "Why should animations be used appropriately in a presentation?", "To maintain audience attention", "To make every slide difficult to read", "To prevent the presentation from being understood", "To hide all important information", "A"],
      ["Presentation – Animation", "Which of the following is an example of an entrance animation?", "Fade out", "Exit", "Fly In", "Delete Slide", "C"],
      ["Presentation – Inserting Objects", "Which of the following can be inserted into a PowerPoint slide as a screenshot?", "A computer password", "An image saved in JPEG format", "A folder that has been renamed", "An image of an open application window", "D"],
      ["Microsoft Office – SmartArt", "Which tab commonly appears when a user selects a SmartArt graphic and wants to change its appearance?", "Mailings", "References", "File Explorer", "SmartArt Design", "D"],
      ["Microsoft Office – SmartArt", "What is SmartArt in Microsoft Office?", "A tool for creating visual diagrams that present information", "A tool used for calculation of percentages", "A smart computer storage device", "A program for removing viruses", "A"],
      ["Screen Capture", "What is the purpose of screen clipping?", "To put together a copy of documents", "To change the computer's password", "To capture a selected portion of the screen", "To change computer desktop images", "C"],
      ["Word Processing – Inserting Pictures", "Which Microsoft Word tab is commonly used to insert a picture into a document?", "Review", "View", "Mailings", "Insert", "D"],
      ["Health, Safety and Ethics", "Which of the following is an appropriate way to reduce the risk of fire in a computer laboratory?", "Covering ventilation openings", "Keeping equipment away from combustible materials", "Placing liquids on computer equipment", "Using damaged extension cords", "B"],
      ["Health, Safety and Ethics", "Which of the following helps prevent electrical accidents in a computer laboratory?", "Properly adjusting computer desks", "Ventilating some portions of the lab", "Leaving damaged cables in use", "Avoiding overloaded sockets", "D"],
      ["Health and Safety – Ergonomics", "What is a common cause of eye strain when using a computer for long periods?", "Prolonged screen use without adequate breaks", "Drinking enough water", "Sitting with proper posture", "Adjusting the screen to a comfortable brightness", "A"],
      ["Mobile Application Design", "Which of the following is useful when designing a mobile application?", "A printer cartridge", "A computer power cable only", "A prototype of the application's screens", "A blank sheet without any plan", "C"],
      ["Technology in the Community", "Which of the following is the best approach when proposing solutions to a community problem?", "Selecting the most promising solution", "Ignoring the opinions of community members", "Comparing possible solutions based on cost, usefulness and feasibility", "Choosing a solution while putting in minimum effort in problem investigating", "C"],
      ["Technology in the Community", "Why should a problem be evaluated before selecting a technological solution?", "To understand its causes, effects and the needs of affected people", "To make the project more appealing", "To avoid collecting information", "To ensure that no one participates", "A"],
      ["Technology in the Community", "Which community problem could be addressed using a mobile application?", "The colour of the tarred streets", "Difficulty reporting damaged streetlights", "The movement of the earth around the sun", "The existence of mountains", "B"],
      ["File Management", "Which of the following is the safest practice before deleting important files?", "Confirm that any required backup exists", "Check the cost of the files before", "Remove the computer's operating system", "Disconnect the monitor", "A"],
      ["File Management", "Which of the following is used to organise related files on a computer?", "Folder", "Speaker", "Webcam", "Projector", "A"],
      ["Computer Personalisation", "Which setting controls the size of text and icons on a computer screen?", "Recycle Bin", "File extension", "Display scaling", "File compression", "C"],
      ["Computer Personalisation", "What does personalising a computer mean?", "Removing all software from the computer", "Changing the computer's physical size", "Deleting unwanted files on the desktop", "Adjusting appearance to suit the user's preferences", "D"],
      ["Storage Systems", "Which storage system is particularly useful for sharing movies, music and pictures among several home devices?", "A computer mouse", "A media server", "A webcam", "A printer cartridge", "B"],
      ["Storage Systems", "Holographic storage uses ___ to store and retrieve information.", "light patterns in a recording medium", "magnetic ink on paper only", "sound waves in a loudspeaker", "keyboard strokes", "A"],
      ["Cloud Storage", "Which of the following is an example of cloud storage?", "A computer mouse", "A desktop wallpaper", "Google Drive", "A computer speaker", "C"],
      ["Emerging Technologies", "What is a major characteristic of electronic paper (E-paper)?", "It can display information using technology designed to resemble printed paper", "It can only display moving videos", "It must always be connected to a printer", "It is used exclusively for storing sound", "A"],
      ["Emerging Technologies", "What is a wearable display?", "A storage device connected to a network", "A display device worn on the body", "A device used for presentation", "A computer motherboard with a screen", "B"],
      ["Perceptual Computing", "Which technology is commonly used to identify a person by analysing unique facial features?", "Data filtering", "File compression", "Facial recognition", "Slide transition", "C"],
      ["Perceptual Computing", "Which of the following is an example of perceptual computing?", "Saving a document in a folder", "A computer recognising a person's face", "Printing a spreadsheet", "Formatting a page margin", "B"],
      ["Emerging Technologies – Internet of Things", "Which technology allows physical objects to communicate and exchange data over the internet?", "Internet of Things (IoT)", "Desktop publishing", "WordArt", "Screen clipping", "A"],
      ["Emerging Technologies", "Which of the following is an important trend in the development of next-generation computers?", "Increasing the size of all computers", "Making computers more accessible", "Developing smarter and more efficient computers", "Removing all storage devices", "C"],
      ["Spreadsheets – Data Validation", "If a cell contains a list rule that only accepts numbers between 1 and 10, entering \"15\" will trigger an error message. This is due to ___.", "sorting rules", "data validation", "file management techniques", "macro variables", "B"],
      ["Screen Capture", "To take a screenshot of a single active window instead of the entire desktop layout, which shortcut key combination is used in Windows?", "Ctrl + Z", "Alt + Print Screen", "Shift + Delete", "Ctrl + Alt + Del", "B"],
      ["Storage Systems", "A local media server or home server used for storage falls under what category?", "Cloud-only micro-storage", "Storage systems for small local networks", "Holographic cloud memory", "Perceptual computing outputs", "B"],
      ["Desktop Publishing", "When evaluating a desktop published document, what is a key layout principle to look for?", "Using 15 different font styles on one page", "Making sure the text overlaps with background images completely", "Balanced alignment, clear contrast, and good readability", "Eliminating all white space", "C"],
    ],
    [
      ["Storage Systems", "Essay", 12, "PRACTICAL SKILLS – PART I, Question 1. (a) The paper shows three pictures labelled A, B and C: a cloud with a folder (A), a smart card with a chip (B), and a holographic storage device (C). (i) Identify the storage systems labelled A, B and C. (ii) Mention three (3) popular examples of storage system A. (iii) Briefly describe how storage system B works. (iv) List three (3) places where storage system B is mostly used.", "(i) A – Cloud storage; B – Smart cards; C – Holographic storage. (3 marks)\n(ii) Any three: Google Cloud, Amazon Web Services, Alibaba Cloud, Oracle Cloud Infrastructure, iCloud, Microsoft Azure. (3 marks)\n(iii) A smart card works by using a tiny embedded integrated circuit chip (a mini-computer) to store, process, and encrypt data instead of relying on a simple static magnetic stripe. (3 marks)\n(iv) Any three: banking and finance; transportation; corporate/physical access control; telecommunications (SIM cards); government identification. (3 marks)"],
      ["Storage Systems", "Short answer", 5, "PRACTICAL SKILLS – PART I, Question 1. (b) (i) What is a storage system? (ii) Mention three (3) importance of storage systems.", "(i) A storage system is a collection of hardware and software components that record, organize, retain, and retrieve digital data, programs, and media files. (2 marks)\n(ii) Any three: data retention and persistence; system booting and operation; program execution; data management and organization; disaster recovery and security. (3 marks)"],
      ["Spreadsheets – Data Analysis and PivotTables", "Short answer", 7, "PRACTICAL SKILLS – PART I, Question 1. (c) (i) What is a pivot table in MS Excel? (ii) Write two (2) uses of a chart in organisation of data.", "(i) PivotTable in Excel is a powerful data summarization tool that turns a large, complex spreadsheet into a clean, interactive summary report without requiring complex formulas. (3 marks)\n(ii) Any two: summarizing large data sets; aggregating and calculating metrics; pivoting and rotating data; grouping and categorizing; visualizing with PivotCharts. (4 marks)"],
      ["Desktop Publishing", "Essay", 12, "PART II, Question 2. (a) What is desktop publishing? (b) State three (3) examples of desktop-published documents. (c) State three (3) qualities of a good desktop-published document. (d) Mention three (3) safety risks found at computer workstations.", "(a) Desktop publishing is the use of computer software to arrange text, pictures and other design elements to produce publications. (3 marks)\n(b) Any three: flyers, posters and advertisements, invitation cards, business cards. (3 marks)\n(c) Any three: clear and readable text; appropriate use of colours; relevant pictures and graphics; good arrangement and alignment of elements; accurate spelling, grammar and information. (3 marks)\n(d) Any three: electrical shocks from faulty wiring; fire hazards from overheating or overloaded sockets; tripping over loose cables; equipment damage from liquid spills; eye and body strain from poor lighting and arrangement. (3 marks)"],
      ["Technology in the Community", "Essay", 12, "PART II, Question 3. (a) State two (2) factors to consider when selecting a technological solution to a community problem. (b) (i) What is an e-book reader? Give one (1) example. (ii) State two (2) uses of e-book readers. (c) State two (2) examples of perceptual computing.", "(a) Any two: cost of implementation; availability of materials and resources; ease of use and maintenance; effectiveness and safety. (4 marks)\n(b) (i) An e-book reader is an electronic device used to read digital books. Example: Kindle. (3 marks)\n(ii) Reading electronic textbooks and novels; storing and carrying many digital books in one device. (3 marks)\n(c) Any two: facial recognition, voice recognition, gesture recognition. (2 marks)"],
      ["Emerging Technologies", "Essay", 12, "PART II, Question 4. (a) What is a wearable display? Give two (2) examples. (b) State four (4) health problems associated with improper computer workstation use. (c) Explain how to insert a picture into a Microsoft Word document.", "(a) A wearable display is an electronic display device designed to be worn on the body. Examples: smart glasses, virtual reality (VR) headsets. (4 marks)\n(b) Any four: eye strain, neck pain, back pain, repetitive strain injuries affecting the hands or wrists. (4 marks)\n(c) Open the Word document; place the cursor where the picture should appear; click the Insert tab; select Pictures; choose the picture and click Insert. (4 marks)"],
      ["Microsoft Office – SmartArt", "Essay", 12, "PART II, Question 5. (a) Mention four (4) ways a user can personalise a computer. (b) (i) What is SmartArt? (ii) State four (4) types of information that can be represented using SmartArt. (c) Mention two (2) file management techniques.", "(a) Any four: changing the desktop background and themes; adjusting brightness, font size, or colour settings; setting up user accounts and passwords; using accessibility features such as screen readers; customising desktop icons and shortcuts. (4 marks)\n(b) (i) SmartArt is a Microsoft Office feature used to present information visually through diagrams. (2 marks)\n(ii) Any four: processes and stages; organisational structures; relationships between ideas; cycles and recurring activities. (4 marks)\n(c) Any two: creating files and folders; copying files; renaming files; deleting files. (2 marks)"],
    ],
  ],
];

/* ---------------- CEPME Science Mock, December 2026, Basic 9 ---------------- */

const CEPME_SCIENCE: PaperGroup[] = [
  [
    "sci",
    [
      ["Chemical Compounds", "All the following are binary compounds except ___.", "CaCO3", "CaCl2", "MgO", "CO2", "A"],
      ["Plant Nutrition", "The roots of plants absorb water and ___.", "sunlight", "chlorophyll", "carbon dioxide", "mineral salts", "D"],
      ["Life Cycles", "The grasshopper completes its life cycle in ___ stages.", "4", "6", "3", "5", "C"],
      ["Light and Shadows – Eclipses", "The darkest part of a shadow is called ___.", "penumbra", "umbra", "eclipse", "beam", "B"],
      ["Crop Production – Soil Fertility", "Which of these crops fixes nitrogen in the soil?", "Cassava", "Tomato", "Rice", "Cowpea", "D"],
      ["Acids, Bases and Salts – Neutralisation", "Which of the following equations is correct when hydrochloric acid reacts with sodium hydroxide?", "HCl + NaOH → NaCl + H2O2", "HCl + NaOH → NaCl + H2O", "HCl + NaOH → 2NaCl + H2O", "HCl + NaOH → NaCl + 2H2O", "B"],
      ["Life Cycles", "The life cycle of a grasshopper begins with the ___ stage.", "nymph", "larva", "egg", "adult", "C"],
      ["Personal Health – Dental Care", "The holes created in the teeth as a result of dissolved enamel are called ___.", "cavities", "potholes", "manholes", "crevices", "A"],
      ["Electricity and Electronics", "The component which regulates the flow of current through an electronic circuit is ___.", "capacitor", "transistor", "ammeter", "resistor", "D"],
      ["Farming Systems", "A farmer rears only farm animals on his farm. This farmer is practicing ___.", "nomadic farming", "mixed farming", "mono cropping", "zoo", "A"],
      ["Chemical Compounds", "Which of the following is the chemical formulae of copper (II) oxide?", "Cu2O", "CuO2", "CuO", "Cu2O2", "C"],
      ["Earth and Space Science", "The larger forms of asteroids are known as ___.", "comets", "meteors", "dwarf planets", "planetoids", "D"],
      ["Crop Production – Farm Tools", "A farmer will only use a machete to ___.", "clear weeds", "uproot stumps", "harvest rice", "demarcate boundaries", "A"],
      ["Respiration", "___ is a metabolic process common to all living organisms.", "Reproduction", "Irritability", "Photosynthesis", "Respiration", "D"],
      ["Acids, Bases and Salts", "The pH scale ranges from ___.", "1 – 14", "0 – 14", "7 – 14", "10 – 14", "B"],
      ["Light", "The following are characteristics of light except ___.", "it travels in a straight line.", "it can be reflected.", "it travels with a speed of 3040 m/s", "it can be refracted.", "C"],
      ["Animal Husbandry – Feeding", "Which of the following animals are good converters of forage?", "Goat", "Chicken", "Guinea fowl", "Pig", "A"],
      ["The Circulatory System – Health", "The following are symptoms of low blood pressure except ___.", "dizziness", "blurred vision", "diarrhoea", "fainting", "C"],
      ["Chemical Compounds", "What is the trivial name for FeO?", "Iron (II) oxide", "Ferrous oxide", "Iron oxide", "Iron (III) oxide", "B"],
      ["Waste Management", "Which of the following waste materials is organic?", "Plastic", "Cassava peels", "Scraps", "Empty cans", "B"],
      ["Farming Systems", "Which of the following farming systems adopted by Zakari would create tension in the community?", "Land rotation", "Nomadic farming", "Shifting cultivation", "Crop rotation", "B"],
      ["Insects and Ecology", "Which of the following insects live in a lowland tropical forest and grasslands?", "Mosquito", "Cockroach", "Grasshopper", "Housefly", "C"],
      ["Acids, Bases and Salts – Neutralisation", "Which of the following substances is capable of neutralizing acid?", "Water", "Sodium chloride", "Lemon juice", "Calcium hydroxide", "D"],
      ["Electricity – Measuring Instruments", "The amount of electric current flowing through a circuit is measured by ___.", "an ammeter", "a resistor", "an inductor", "a voltmeter", "A"],
      ["Animal Husbandry – Poultry Tools", "Which of the following tools is used for collecting and storing eggs?", "Ranging pole", "Shears", "Watering can", "Crate", "D"],
      ["Respiration", "Internal respiration can also be called ___.", "anaerobic respiration", "tissue respiration", "breathing out", "aerobic respiration", "B"],
      ["Chemical Compounds – Bonding", "All the following are examples of covalent compounds except ___.", "CaCl2", "H2O", "NH3", "CH4", "A"],
      ["Waste Management", "Which of these is not a benefit of waste management?", "Reduces pollution", "Creates employment", "Unhygienic environment", "Conserves energy", "C"],
      ["Crop Production – Vegetables", "Select the odd one.", "Cucumber", "Eggplant", "Tomato", "Carrot", "D"],
      ["Crop Production – Soil Fertility", "Which of the following is not a source of plant nutrients?", "Manure", "Cans", "Dung", "NPK", "B"],
      ["Personal Health – Blood Diseases", "Ama has low red blood cell count and feels weak. This condition is ___.", "anaemia", "leukemia", "cholera", "malaria", "A"],
      ["Chemical Compounds", "The chemical formulae for copper (I) oxide is ___.", "CuO", "Cu2O2", "Cu2O", "CuO2", "C"],
      ["Earth and Space Science", "Which non-planetary body can sometimes cause craters on Earth?", "Comet only", "Meteorite", "Asteroid only", "Meteoroid that stays in space", "B"],
      ["Ecology – Habitats", "All the following animals live on plain landforms except ___.", "zebra", "elephants", "crabs", "bats", "D"],
      ["Electricity and Electronics", "___ is used to close and open a circuit.", "Switch", "Diode", "LED", "Cell", "A"],
      ["Crop Production – Seedbeds", "Which of the following crops is planted on a sunken bed?", "Tomato", "Maize", "Rice", "Onion", "C"],
      ["The Nitrogen Cycle", "Which of the following converts ammonia to nitrite?", "Nitrobacter", "Nitrosomonas", "Nematode", "Gonococcus", "B"],
      ["Chemical Compounds", "Magnesium chloride has the chemical formulae ___.", "MgCl", "Mg2Cl", "Mg2Cl2", "MgCl2", "D"],
      ["Light", "The property of light that shows that light travels in a straight line is known as ___.", "rectilinear production of light", "rectilinear of light", "rectilinear propagation of light", "light spectrum", "C"],
      ["Animal Husbandry – Uses of Animals", "Which of the following animals would Kofi take with him for hunting?", "Dog", "Goat", "Pig", "Chicken", "A"],
    ],
    [
      ["Acids, Bases and Salts", "Practical", 10, "Question 1 (a). A table shows four colourless liquid samples and the observation made when each was tested with blue and red litmus paper: (i) red litmus paper turned blue and blue litmus paper stayed blue; (ii) blue litmus paper turned red and red litmus paper stayed red; (iii) both blue and red litmus paper stayed the same colour; (iv) red litmus paper turned blue and blue litmus paper stayed blue. (i) Copy and complete the table by writing the substance most likely to give the observation in each row. (ii) Name two substances from the samples that would react to give an inorganic salt and water only. (iii) What is the name of the reaction? (iv) Write a balanced chemical equation for the reaction in (ii) above.", "(i) (i) Caustic soda (sodium hydroxide solution); (ii) Hydrochloric acid (dilute); (iii) Sodium chloride solution; (iv) Lime juice (citric acid). (5 marks)\n(ii) Caustic soda and hydrochloric acid. (2 marks)\n(iii) Neutralization reaction. (1 mark)\n(iv) NaOH + HCl → NaCl + H2O. (2 marks)"],
      ["The Circulatory System", "Practical", 10, "Question 1 (b). A diagram shows the human heart with parts labelled I to VI. Explain the role of each of the parts labelled I, II, III, IV and V in the working of the heart. (ii) Give the functions of each of the parts of the heart labelled III, IV and VI. (iii) Which blood vessel carries deoxygenated blood from the heart to the lungs? (iv) State two diseases or disorders associated with the heart.", "(i) I – Pulmonary artery: carries deoxygenated blood from the heart to the lungs. II – Vena cava: carries deoxygenated blood from the body to the heart. III – Right atrium (auricle): receives deoxygenated blood from the body. IV – Aorta: carries oxygenated blood from the heart to the body. V – Bicuspid (mitral) valve: prevents the backflow of blood. (5 marks)\n(ii) III – right atrium receives deoxygenated blood from the body; IV – aorta carries oxygenated blood from the heart to all parts of the body; VI – left ventricle pumps oxygenated blood to the rest of the body. (4 marks)\n(iii) The vena cava. (1 mark)\n(iv) Any two: stroke, hypertension, cancer of the heart, varicose veins, angina, haemophilia, arteriosclerosis. (2 marks)"],
      ["Light and Shadows – Eclipses", "Practical", 10, "Question 1 (c). A diagram shows two eclipses labelled Fig. A and Fig. B. (i) Mention the two types of eclipses labelled Fig. A and Fig. B. (ii) Identify the parts labelled I, II, III, IV and V. (iii) Explain what happens in Fig. A.", "(i) Fig. A – solar eclipse; Fig. B – lunar eclipse. (2 marks)\n(ii) I – Moon; II – Penumbra; III – Sun; IV – Earth; V – Umbra. (5 marks)\n(iii) In Fig. A the Moon moves between the Sun and the Earth, so the Moon blocks the sunlight from reaching the Earth and casts a shadow on the Earth. (3 marks)"],
      ["Crop Production – Vegetables", "Practical", 10, "Question 1 (d). A diagram shows five vegetables labelled A to E: A – tomato, B – garden egg, C – pepper, D – onion, E – cabbage. (i) Name the five vegetables labelled A to E. (ii) Name two (2) vegetables out of the five cultivated by seeds only. (iii) Name the two (2) vegetables out of the five propagated vegetatively. (iv) Name the two (2) vegetables out of the five classified as leafy vegetables. (v) Name the three (3) vegetables out of the five classified as fruit vegetables.", "(i) A – Tomato; B – Garden egg; C – Pepper; D – Onion; E – Cabbage. (5 marks)\n(ii) A (tomato) and B (garden egg) — also C (pepper). (2 marks)\n(iii) D (onion) and E (cabbage). (2 marks)\n(iv) D (onion) and E (cabbage). (1 mark)\nv) A (tomato), B (garden egg) and C (pepper). (1 mark)"],
      ["Waste Management", "Short answer", 3, "Question 2 (a). Read the passage: A community has a problem with solid waste. Piles of refuse block drains and create breeding places for mosquitoes. (i) List three (3) effects of improper waste management on the community. (ii) State two (2) ways the community can manage the waste properly. (iii) Suggest one (1) innovative way the community can turn the waste into a useful resource.", "(i) Any three: blocked drains and flooding; air pollution and bad odour; water pollution; mosquito breeding and disease; harm to animals. (1 mark)\n(ii) Any two: separate waste at the source; recycle; compost organic waste; reuse items; put waste in covered bins; educate the community. (1 mark)\n(iii) Use the waste as a resource, for example a recycling point for plastic, compost for farming, or a centre that buys sorted waste. (0.5 mark)"],
      ["Electricity – Series Circuits", "Practical", 3, "Question 2 (b). Three resistors of 2 Ω, 4 Ω and 6 Ω are connected in series to a battery of 60 V. (i) Calculate the total resistance, the total current and the current through each resistor. (ii) Draw the circuit diagram.", "(i) Total resistance = 2 + 4 + 6 = 12 Ω. Total current = V / R = 60 / 12 = 5 A. The current through each resistor is the same in a series circuit, so it is 5 A. (2 marks)\n(ii) Battery, switch and the three resistors in one series loop, with an ammeter in the circuit. (1 mark)"],
      ["Respiration and the Circulatory System", "Short answer", 5, "Question 2 (c). (i) Explain why the circular and respiratory systems are interdependent. (ii) State one (1) difference between respiration and breathing.", "(i) The circular system carries oxygen and food to the cells and carries carbon dioxide away. The respiratory system takes in oxygen and removes carbon dioxide from the body. Each system therefore needs the other to work: without the circular system, oxygen cannot reach the cells for respiration; without the respiratory system, the blood cannot get oxygen. (3 marks)\n(ii) Respiration is the chemical breakdown of food in the cells to release energy; breathing is the physical movement of air in and out of the lungs. (1.5 marks)"],
      ["Chemical Compounds and Oxidation Numbers", "Essay", 7, "Question 2 (d). (α) Elements combine in a fixed ratio to form compounds. (i) What is a binary compound? (ii) Give three (3) examples of binary compounds. (iii) Write the chemical formulae of two of the compounds you have given. (β) Calculate the oxidation number of the underlined element in: (i) KMnO4 (Mn) (ii) H2SO4 (S).", "(α) (i) A compound made up of two different elements only. (1 mark)\n(ii) Any three: water, carbon dioxide, sodium chloride, magnesium oxide, calcium oxide. (1.5 marks)\n(iii) H2O (hydrogen +1, oxygen −2); CO2 (carbon +4, oxygen −2) — any two with the correct formula. (1.5 marks)\n(β) (i) KMnO4: (+1) + Mn + 4(−2) = 0 → Mn = +7. (1.5 marks)\n(ii) H2SO4: 2(+1) + S + 4(−2) = 0 → S = +6. (1.5 marks)"],
      ["Farming Systems", "Short answer", 5, "Question 3 (a). Define the following systems of farming: (i) Land rotation; (ii) Mixed farming; (iii) Pastoral farming; (iv) Organic farming; (v) Shifting cultivation.", "(i) Land rotation: farming in which different crops are grown on different plots of land in turn. (1 mark)\n(ii) Mixed farming: growing crops and rearing animals on the same farm. (1 mark)\n(iii) Pastoral farming: rearing only farm animals on a farm. (1 mark)\n(iv) Organic farming: growing crops and rearing animals without chemical fertilizers or pesticides. (1 mark)\n(v) Shifting cultivation: clearing a piece of land, farming it for a few years and then moving to a new piece of land. (1 mark)"],
      ["Acids, Bases and Salts – Neutralisation", "Short answer", 6, "Question 3 (b). (i) What is neutralization? (ii) Write the word and balanced chemical equation for the reaction between hydrochloric acid and sodium hydroxide. (iii) State three (3) characteristics of salts.", "(i) Neutralization is the reaction between an acid and a base to form a salt and water only. (1 mark)\n(ii) Hydrochloric acid + sodium hydroxide → sodium chloride + water. HCl + NaOH → NaCl + H2O. (3 marks)\n(iii) Any three: salts are formed when the hydrogen of an acid is replaced by a metal or ammonium ion; most salts are soluble in water; salt solutions conduct electricity; salts are neutral to litmus; salts are crystalline solids. (1.5 marks)"],
      ["Crop Pests and Diseases", "Short answer", 5, "Question 3 (c). A farmer has a swarm of grasshoppers on the maize farm. (i) State two (2) economic effects of the grasshopper swarm. (ii) State two (2) indirect impacts of the swarm on the community. (iii) Suggest one (1) measure to prevent the swarm from destroying the maize.", "(i) Any two: reduced crop yield; increased cost of control; low quality of produce; loss of income. (1 mark)\n(ii) Any two: food shortage and higher food prices; loss of income for the community; damage to other crops. (2 marks)\n(iii) Any one: spray with an approved insecticide; use baits; hand-pick and destroy the eggs and nymphs; plant early; use resistant varieties. (1.5 marks)"],
      ["Energy – Electrical Energy Calculation", "Short answer", 5, "Question 3 (d). A 25 W LED bulb is used for 8 hours each day. Calculate: (α) the electrical energy in watt-hours used in 30 days; (β) the energy in kilowatt-hours (kWh).", "(α) Energy = power × time = 25 W × 8 h × 30 = 6000 Wh. (3 marks)\n(β) 6000 Wh ÷ 1000 = 6 kWh. (2 marks)"],
      ["The Nitrogen Cycle", "Short answer", 5, "Question 4 (a). (i) What is the nitrogen cycle? (ii) State two (2) ways in which nitrogen is removed from the soil. (iii) State two (2) processes by which nitrogen is added back to the soil.", "(i) The nitrogen cycle is the continuous movement of nitrogen between the air, the soil, plants and animals. (1 mark)\n(ii) Any two: plants absorb nitrates from the soil; crops are harvested and taken away; leaching; denitrification by bacteria. (2.5 marks)\n(iii) Any two: nitrogen fixation by lightning and nitrogen-fixing bacteria; decomposition of plants and animals; application of manure and fertilizer to the soil. (2 marks)"],
      ["Organic and Inorganic Acids", "Short answer", 4, "Question 4 (b). (i) State two (2) differences between organic acids and inorganic acids. (ii) Give three (3) examples of organic acids and three (3) examples of inorganic acids.", "(i) Organic acids are found in living things and are weak acids (e.g. citric acid in citrus fruits). Inorganic acids are mostly made in the laboratory or industry from minerals and are strong acids (e.g. hydrochloric acid). (2 marks)\n(ii) Organic: citric acid, lactic acid, ethanoic (acetic) acid. Inorganic: hydrochloric acid, sulphuric acid, nitric acid. (2 marks)"],
      ["Energy Conversion", "Short answer", 5, "Question 4 (c). (i) State the law of conservation of energy. (ii) What is energy conversion? (iii) State the energy changes that take place when: (α) a candle is lit; (β) calcium carbonate is dissolved in water; (γ) a cutlass is sharpened.", "(i) Energy can neither be created nor destroyed but can be changed from one form to another. (1 mark)\n(ii) Energy conversion is the change of energy from one form to another. (1 mark)\n(iii) (α) chemical energy → light energy + heat energy; (β) chemical energy → heat energy; (γ) chemical energy → kinetic energy → sound energy + heat energy. (3 marks)\n"],
      ["Animal Husbandry – Feeds and Feeding", "Essay", 7, "Question 4 (d). A poultry farmer notices that his birds are losing weight and laying fewer eggs. A friend advises him to improve the feeds. (i) What are the two (2) main classes of feed given to farm animals? (ii) Give two (2) examples of each class of feed you stated in (i) above that can be fed to poultry. (iii) Explain why goats and sheep can feed on roughage but poultry cannot. (iv) State two (2) effects of a lack of water on farm animals.", "(i) Basal (roughage) feed and concentrate feed. (2 marks)\n(ii) Basal: elephant grass, guinea grass, cassava peels, Leucaena leaves. Concentrate: maize, wheat bran, soybean meal, fish meal, oyster shell, bone meal. (2 marks)\n(iii) Goats and sheep are ruminants with a complex stomach that digests fibrous feed. Poultry are non-ruminants with a simple stomach and cannot digest large amounts of fibre. (1.5 marks)\n(iv) Dehydration; reduced growth and weight loss; lower egg production; poor health. (1.5 marks)"],
      ["Electronics – Diodes", "Practical", 7, "Question 5 (a). (i) Explain what happens when a diode is forward biased and when it is reverse biased. (ii) Draw a circuit diagram to show a forward biased diode and a reverse biased diode. (iii) Which terminal of a diode is connected to the positive terminal of a battery in forward bias?", "(i) Forward bias: the diode allows current to flow easily. Reverse bias: the diode blocks the current. (2.5 marks)\n(ii) Forward bias: the anode is connected to the positive terminal of the battery and the cathode to the negative terminal through a resistor; current flows. Reverse bias: the anode is connected to the negative terminal and the cathode to the positive terminal; current does not flow. (4 marks)\n(iii) The anode. (0.5 mark)\n"],
      ["Respiration", "Short answer", 4, "Question 5 (b). (i) What is respiration? (ii) State three (3) importance of respiration to living organisms.", "(i) Respiration is the chemical process of breaking down food, mainly glucose, in the cells to release energy. (1 mark)\n(ii) Any three: it releases energy for the body; it helps in the absorption of food; it helps in cell division; it helps in the removal of carbon dioxide; it provides carbon dioxide for photosynthesis in plants. (3 marks)"],
      ["Acids, Bases and Salts", "Short answer", 4, "Question 5 (c). (i) What is a salt? (ii) State three (3) characteristics of salts.", "(i) A salt is the product formed when the hydrogen of an acid is replaced by a metal or an ammonium ion. (1 mark)\n(ii) Any three: salts conduct electricity when aqueous; most salts dissolve in water; they are neutral to litmus; they are crystalline solids. (3 marks)"],
      ["Crop Production – Nursery and Seedbeds", "Practical", 6, "Question 5 (d). (i) What is a nursery? (ii) State three (3) types of nursery beds. (iii) For each type of nursery bed you have stated, give two (2) examples of crops that can be raised on it.", "(i) A nursery is a special place prepared for raising seedlings before transplanting them to the main field. (1 mark)\n(ii) Flat bed, sunken bed and raised bed. (1.5 marks)\n(iii) Flat bed: maize, beans, potatoes, sorghum. Sunken bed: rice, maize, sorghum. Raised bed: tomatoes, pepper, onion, carrot, okro, garden eggs. (3 marks)"],
    ],
  ],
];

/* ---------------- Fast Printing BECE Computing, December 2026 ---------------- */

const FAST_PRINTING_COMPUTING: PaperGroup[] = [
  [
    "ict",
    [
      ["History of Computing", "Your grandfather is curious about the tiny \"brain\" that powers his modern car, smartphone, and microwave. He heard it all started with a single chip from a specific company in the 1970s. Which company was this pioneering inventor?", "IBM", "Apple", "Intel", "Microsoft", "C"],
      ["History of Computing", "After the era of personal computers built with microprocessors (the fourth generation), what did the computing industry focus on developing next?", "Computers that could understand human language and solve complex problems", "The first-ever portable laptops", "The invention of colour displays", "Global satellite networks", "A"],
      ["Input Devices", "What does moving a computer mouse allow you to do?", "See pictures on the screen", "Point to and select items on the screen", "Make the computer louder", "Save a drawing", "B"],
      ["Input Devices", "Cashier's headset automatically takes a customer's order when they speak. What type of technology is this?", "A direct input device", "A manual input device", "An output device", "A storage device", "A"],
      ["Computer Networks – Topologies", "The Christmas lights on your house are all connected to one long wire. If a single bulb in the middle breaks, the entire string of lights goes out. This is similar to which type of computer network setup?", "Star topology", "Ring topology", "Mesh topology", "Bus topology", "D"],
      ["Word Processing – Editing", "You are helping your boss update a long company policy document. She wants to change the word \"employee\" to \"team member\" everywhere it appears. What is the fastest way to do this in Microsoft Word?", "Spell Check", "Find and Replace", "Word Count", "Thesaurus", "B"],
      ["Computer Hardware – Components", "When you are building your own computer, what is the most important large board that you must install the processor, memory sticks, and graphics card onto?", "Central Processing Unit (CPU)", "Motherboard", "Power Supply Unit (PSU)", "Graphics Processing Unit (GPU)", "B"],
      ["Programming – Functions", "In a video game, the action of a character jumping is likely handled by a single block of code that runs every time you press the jump button. What is this reusable block of code called?", "A variable", "A function", "A constant", "A data type", "B"],
      ["Word Processing – Formatting", "You are designing a party flyer and want the text \"Summer Bash!\" to appear in the middle of the top line. Which formatting button do you click?", "Left Align", "Right Align", "Center Align", "Justify", "C"],
      ["Computer Hardware – Memory", "Which computer component provides temporary memory for running applications?", "Read-Only Memory (ROM)", "Solid-State Drive (SSD)", "Random Access Memory (RAM)", "Hard Disk Drive (HDD)", "C"],
      ["Programming – Data Types", "A smart thermostat's program needs to check if someone is currently at home to adjust the temperature. What kind of value (like \"true\" or \"false\") would it use to store this simple yes/no state?", "Integer", "String", "Float", "Boolean", "D"],
      ["File Extensions", "Your teacher says your essay must be submitted as a Microsoft Word file. When you save your work, which file ending should it have?", ".txt", ".docx", ".pdf", ".xlsx", "B"],
      ["Computer Hardware – Components", "Which computer component handles graphics in computer games?", "Motherboard", "Hard Drive", "Central Processing Unit (CPU)", "Graphics Processing Unit (GPU)", "D"],
      ["Programming – Variables", "A food delivery app uses a value to store the total cost of your order. This value starts at $0.00 and increases as you add items to your cart. What is the programming term for this changing value?", "A constant", "A function", "A variable", "A comment", "C"],
      ["Word Processing – Proofing", "Which Microsoft Word feature identifies grammatical errors and suggests corrections?", "Spell Check", "Word Count", "Grammar Check", "Find and Replace", "C"],
      ["Input Devices", "Which input device uses a laser to read barcodes on books and other items?", "Manual input device", "Direct input device", "Output device", "Storage device", "B"],
      ["Input Devices", "What is the main difference between typing a password and using a fingerprint scanner?", "The keyboard requires more physical effort", "The fingerprint scanner captures data automatically without typing", "The keyboard processes data faster", "There is no significant difference", "B"],
      ["Input Devices", "Which of the following devices requires a person to physically move it or press its buttons to work?", "Optical Mark Reader (OMR)", "Joystick", "Barcode Scanner", "Magnetic Stripe Reader", "B"],
      ["Input Devices", "In a national lottery, players fill out bubbles on a card with numbers. A machine then quickly scans all the cards to pick the winning numbers. What is this scanning machine called?", "Keyboard", "Optical Mark Reader (OMR)", "Trackpad", "Joystick", "B"],
      ["Storage Systems – Units of Data", "You are buying a new smartphone and see that its storage capacity is 256,000 Megabytes (MB). How many Gigabytes (GB) of storage does it have?", "256 GB", "25.6 GB", "2,560 GB", "2.56 GB", "A"],
      ["Storage Systems – Units of Data", "What is the smallest unit of data in computing that can have a value of 0 or 1?", "Byte", "Bit", "Kilobyte", "Megabyte", "B"],
      ["Storage Systems", "Which storage device is fast, silent and has no moving parts?", "Hard Disk Drive (HDD)", "Solid-State Drive (SSD)", "Optical Disc Drive (ODD)", "External HDD", "B"],
      ["Storage Systems", "Which storage device is best for editing large video files because of its high speed?", "Solid-State Drive (SSD)", "Hard Disk Drive (HDD)", "Blu-ray Disc", "USB Flash Drive", "A"],
      ["Storage Systems – Units of Data", "Which list shows the correct order of data storage units from smallest to largest?", "Megabyte, kilobyte, gigabyte, terabyte", "Bit, byte, kilobyte, megabyte, gigabyte, terabyte", "Bit, kilobyte, byte, gigabyte, megabyte", "Byte, bit, gigabyte, kilobyte, terabyte", "B"],
      ["Computing and the Environment", "Old phones and laptops often end up in landfills in developing countries, where they are burned to recover metals, releasing toxic fumes. What is this growing global problem called?", "Digital divide", "E-waste pollution", "Cyberbullying", "Software piracy", "B"],
      ["Computing and the Environment", "Working from home and streaming videos all day significantly increases your household's electricity use. How does this mostly contribute to climate change?", "By reducing the number of cars on the road", "By increasing carbon emissions from power plants", "By making devices obsolete faster", "By using more internet bandwidth", "B"],
      ["Emerging Technologies", "Which technology allows pilots to practise flying in a computer-generated environment that looks real?", "Data Mining", "Virtual Reality (VR)", "Artificial Neural Networks (ANNs)", "Natural Language Processing (NLP)", "B"],
      ["Computing and the Environment", "Which toxic heavy metal can be found inside old CRT monitors and televisions?", "Plastic", "Copper", "Lead", "Aluminium", "C"],
      ["Computing and the Environment", "A large data centre runs thousands of powerful computers constantly to support cloud services. What is the main environmental concern associated with this?", "Increased need for technical staff", "High energy consumption and heat production", "Creating too much data", "Slowing down the internet for everyone", "B"],
      ["Computing and the Environment", "What is one major environmental effect of mining cobalt and lithium for smartphone batteries?", "It makes phones more expensive", "It destroys local ecosystems and harms communities", "It uses too much electricity", "It makes the phones heavier", "B"],
      ["Programming – Variables", "In programming, what do we call a value that can change during a program?", "A constant", "A variable", "A data type", "A function", "B"],
      ["Programming – Functions", "Which of the following is used to group instructions that perform a particular task in programming?", "Integer", "String", "Function", "Boolean", "C"],
      ["Programming – Constants", "What do we call a value in programming that cannot be changed?", "A variable", "A constant", "A string", "An integer", "B"],
      ["Programming – Data Types", "A weather app needs to store the precise temperature, which is 98.6 degrees. What data type should the programmer use to store this decimal number?", "Integer", "Boolean", "Float", "String", "C"],
      ["Programming – Data Types", "Why must a programmer specify the data type of a value?", "To tell the computer how to store and process the data", "To give the variable more descriptive variable name", "To make the program colourful", "To prevent the computer from overheating", "A"],
      ["Word Processing – Application Software", "An author is writing a novel and needs software that is designed primarily for formatting text, adding chapters, and inserting page breaks. Which tool should they select?", "Microsoft Excel", "Adobe Photoshop", "Microsoft Word", "Mozilla Firefox", "C"],
      ["Word Processing – Proofing", "Which Microsoft Word tool identifies and corrects misspelt words?", "Find and Replace", "Spell Check", "Word Count", "Track Changes", "B"],
      ["Word Processing – Editing", "Which Microsoft Word tool can change every occurrence of \"Smythe\" to another chosen name throughout a document?", "To locate and delete unwanted files", "Find and Replace", "To count the number of words", "To check for grammar errors", "B"],
      ["Word Processing – Formatting", "A teacher requires a text to have a straight, even edge on both the left and right sides, like in a book. Which alignment option should they choose?", "Left align", "Right align", "Center align", "Justify", "D"],
      ["Word Processing – File Types", "Which file extension is commonly used when saving a Microsoft Word document?", ".txt", ".pdf", ".docx", ".xls", "C"],
    ],
    [
      ["Programming – Algorithms and Flowcharts", "Practical", 24, "SECTION A, Question 1 (compulsory). A soft drinks vending machine is designed to operate as follows: A customer inserts money; the machine checks if the money is enough; if it is enough, the machine dispenses the selected drink and gives change (if any); if the money is not enough, the machine displays a message \"Insufficient amount, please insert more money\". (a) Draw a flowchart to represent the working of the vending machine described above. (b) State two decisions that the vending machine needs to make. (c) Identify two possible outputs of the vending machine. (d) Write the condition that checks whether the inserted money is enough. (e) Mention two advantages of using a flowchart when designing such a system. (f) Explain why loops may be needed in the program controlling this vending machine.", "(a) Flowchart: Start → Input money and drink choice → Decision: Is the money enough? → No: Display \"Insufficient amount, please insert more money\" and go back to Input money → Yes: Dispense the selected drink → Give change (if any) → Stop. Use the correct flowchart symbols (oval for start and stop, parallelogram for input and output, rectangle for process, diamond for decision) and join the steps with arrows. (10 marks)\n(b) Any two: Is the inserted money enough? Has the customer made a drink selection? Is there change to give? (2 marks)\n(c) Any two: the drink is dispensed; the change is given; the message \"Insufficient amount, please insert more money\" is shown. (2 marks)\n(d) IF money inserted ≥ price of the selected drink (or amt ≥ price). (2 marks)\n(e) Any two: it shows the steps of the solution clearly in a picture; it makes the steps easy to check and correct; it helps the programmer to plan before writing the code; it helps to explain the solution to others. (4 marks)\n(f) A loop is needed to repeat the steps (check the money, show the message and wait) until the money is enough and the drink is dispensed. The loop lets the machine keep serving customers and repeatedly show the message when the money is not enough, without starting the program again. (4 marks)"],
      ["Computer Hardware – Components", "Essay", 12, "SECTION B, Question 2. (a) Describe the function of the following parts of the CPU to colleagues in your class: (i) Arithmetic Logic Unit (ALU); (ii) Control Unit (CU); (iii) Registers. (b) Identify any two applications of QR codes in your locality. (c) It is known that file extensions are very important in naming files. List four file extensions you have used or have come across.", "(a) (i) The ALU performs arithmetic operations such as addition and subtraction, and logic operations such as comparing values. (2 marks)\n(ii) The Control Unit directs and coordinates the work of the computer. It fetches, decodes and executes instructions and controls the flow of data between the parts of the computer. (2 marks)\n(iii) Registers are small, very fast storage locations inside the CPU that hold the data and instructions in use at that moment. (2 marks)\n(b) Any two: mobile money payment at shops; check-in or attendance at events and school; product labels with a link or price; website links; event tickets; identity cards. (2 marks)\n(c) Any four: .docx, .xlsx, .pptx, .pdf, .jpg, .mp3, .mp4, .txt, .exe. (4 marks)"],
      ["Internet and Communication", "Essay", 12, "SECTION B, Question 3. (a) Name any three online payment systems one can use to pay for items bought from Ali Express. (b) Why will you encourage your friend to buy SSD instead of HDD? (c) (i) Assist Yaw to select the appropriate software to complete the following task: designing a calendar for a company. (ii) Using the Excel formula, find the average of scores students got in an exam conducted. (d) A friend wants to know what a plug-and-play (PnP) device is. How will you help him? Give him one example.", "(a) Any three: debit or credit card (Visa or Mastercard); PayPal; mobile money; bank transfer; Google Pay or Apple Pay. (3 marks)\n(b) SSD is faster; it has no moving parts, so it is more durable and silent; it uses less power and produces less heat; it is lighter and better for laptops. (3 marks)\n(c) (i) Microsoft Publisher or Microsoft Word (or a desktop publishing program such as Canva or CorelDRAW). (2 marks)\n(ii) =AVERAGE(range) — for example =AVERAGE(B2:B21) if the scores are in cells B2 to B21. (2 marks)\n(d) A plug-and-play device is a device that the computer recognises and sets up by itself as soon as it is connected, without the user installing a driver. Example: a USB keyboard, a USB mouse or a flash drive. (2 marks)"],
      ["Computer Hardware – Integrated Circuits", "Essay", 12, "SECTION B, Question 4. (a) Distinguish between Large Scale Integration (LSI) and Very Large-Scale Integration (VLSI) technologies as used in processor manufacturing. (b) In computer operation, expressions are evaluated using operator precedence; following the correct approach, evaluate the expression: (1 + 3) * 5 + 10. (c) How would you describe the term variable in programming to a friend who was not in class when it was taught? (d) Name two social media sites used for video-sharing.", "(a) LSI (Large Scale Integration) places thousands of electronic components on a single chip. VLSI (Very Large-Scale Integration) places hundreds of thousands or millions of components on a single chip, so it packs far more circuits into the same space. (4 marks)\n(b) (1 + 3) * 5 + 10 = 4 * 5 + 10 (do the brackets first) = 20 + 10 (then multiply) = 30 (then add). (4 marks)\n(c) A variable is a named place in the computer's memory that stores a value which can change while the program runs. For example, total = 0, then total changes as items are added. (2 marks)\n(d) Any two: YouTube, TikTok, Snapchat, Facebook. (2 marks)\n"],
      ["Spreadsheets – Formulas and Functions", "Essay", 12, "SECTION B, Question 5. (a) What will be the output of each of the following Excel formulas: (i) = max (3, 4, 5, 5); (ii) = min (3, 4, 5). (b) What is a function in spreadsheet? Give one example. (c) Name four parts of a robot that can be used to perceive the environment. (d) As a computing student, how would you differentiate between impact printer and non-impact printer?", "(a) (i) = max (3, 4, 5, 5) gives 5. (2 marks)\n(ii) = min (3, 4, 5) gives 3. (2 marks)\n(b) A function is a built-in formula in a spreadsheet that performs a set calculation. Example: =SUM(), =AVERAGE(), =MAX(), =MIN(). (2 marks)\n(c) Any four: camera (vision sensor), microphone, ultrasonic or distance sensor, light sensor, touch sensor, temperature sensor. (2 marks)\n(d) An impact printer prints by striking the paper through a ribbon (for example a dot matrix printer). It is noisy and slow, but it can print multi-part copies. A non-impact printer prints without touching the paper (for example an inkjet or laser printer). It is quieter, faster and gives better print quality. (4 marks)\n"],
    ],
  ],
];

export const SAMPLE_PAST_QUESTIONS = [
  ...buildBank("BECE", "Basic", "pxb", BECE_COMPUTING, "2026"),
  ...buildBank("Mock", "Basic", "pxm", MOCK_COMPUTING, "2026"),
  ...buildBank("Mock", "Basic", "pxs", MOCK_SCIENCE, "2026"),
  ...buildPaper("Mock", "Basic", "pxg", GBAT_COMPUTING, "2026"),
  ...buildPaper("Mock", "Basic", "pxc", CEPME_SCIENCE, "2026"),
  ...buildPaper("BECE", "Basic", "pxp", FAST_PRINTING_COMPUTING, "2026"),
];
