import { buildPaper } from "../pastQuestionsBase";
import type { PaperGroup, PastQuestion } from "../pastQuestionsBase";
import { FIG_PXV_TASKBAR as taskbarFigure, FIG_PXV_CHARMS as charmsFigure } from "./figures/data";

// PB Pagez Starter Mock, September 2026, Computing (Paper 1 and Paper 2), Basic.
// Prefix pxv, year 2026.
// Paper 2: Section A, Question 1 (practical, with Figure 1 and Figure 2) and
// Section B, Questions 2 to 5. Paper 1: 40 objective questions.
// The paper has no printed answer key, so the answers shown are the correct
// options chosen from the computing syllabus.

const STARTER_COMPUTING: PaperGroup[] = [
  [
    "ict",
    [
      ["Programming – Flowcharts", "A learner wants to solve this problem: \"If a visitor donates more than GHC200, serve meat pie and malt; otherwise serve biscuit and water.\" The best flowchart symbol for testing the condition is a", "rectangle.", "oval.", "diamond.", "parallelogram.", "C"],
      ["Programming – Variables and Constants", "A programmer sets PI as 3.142 and does not want the value to change in the program. PI should be treated as a", "variable.", "constant.", "loop.", "iteration.", "B"],
      ["File Compression", "A computer technician compresses a folder before sending it by email. The purpose of compressing the folder is to", "reduce its size for easier transfer.", "increase the number of files in it.", "reduce the number of files.", "prevent the files from uploading.", "A"],
      ["Windows Charms Bar", "A teacher asks learners to identify the charm that helps them search for files and apps in Windows. The correct charm to use is", "Share.", "Start.", "Search.", "Devices.", "C"],
      ["Word Processing – Lists", "A class captain prepares minutes of a meeting and wants all main points to appear as short-listed items. The best feature to use is", "bullets.", "watermark.", "hyperlink.", "mail merge.", "A"],
      ["Word Processing – Alignment", "A student wants the heading of a word processing document to appear exactly in the middle of the page width. The correct alignment is", "align left.", "centre align.", "align right.", "justify.", "B"],
      ["Programming – Data Types", "A learner writes a program to store the age of a student as 14. The most suitable data type for the value 14 is", "string.", "integer.", "Boolean.", "character.", "B"],
      ["Word Processing – Tables", "In Microsoft Word, a learner creates a table of three columns to record names, scores and grades. The feature used is found under the", "Review tab.", "Mailings tab.", "Layout tab.", "Insert tab.", "D"],
      ["Word Processing – Headers and Footers", "A learner wants the school's name and page number to appear automatically on every page of a report. The best feature to use in MS Word is", "header and footer.", "find and replace.", "cover page.", "page break.", "A"],
      ["ICT Careers and Business", "A young graduate sets up a business to install and maintain networks for schools. This business opportunity is related to", "gamification.", "networking services.", "machine learning.", "printing services.", "B"],
      ["Word Processing – Tables", "A student creates a table in Microsoft Word but two neighbouring cells must become one large cell for a title. The correct command to use is", "Split Cells.", "Merge Cells.", "Wrap Text.", "Insert Picture.", "B"],
      ["Output Devices – Printers", "Mr. Musah wants to print sales receipts and product labels for his products. Which output device would you recommend he use?", "Braille printer", "Impact printer", "Thermal printer", "Wax printer", "C"],
      ["Presentation – Shapes", "A student inserts several shapes in a slide and wants them to remain together when moved. The best action is to", "group the shapes.", "align the shapes.", "rotate the shapes.", "resize the shapes.", "A"],
      ["Programming – Algorithm Structures", "A learner writes the steps for preparing tea as: boil water, add tea bag, add sugar, stir and serve. The algorithm structure mainly shown is", "selection.", "sequence.", "iteration.", "branching.", "B"],
      ["Computer Networks – Types", "A school wants to connect computers in one ICT laboratory so that they can share files and a printer. The most suitable type of network is", "WAN.", "MAN.", "LAN.", "PAN.", "C"],
      ["Programming – Iteration", "A program repeats the instruction \"Add 1 to count\" until count reaches 10. This is an example of", "abstraction.", "validation.", "iteration.", "declaration.", "C"],
      ["Computer Networks – Devices", "The function of a network switch is to", "route data between different networks.", "convert digital signals for internet access.", "provide wireless access to network users.", "connect devices within a local network.", "D"],
      ["Programming – Operators", "In a program, the expression 4 + 3 × 2 is evaluated using operator precedence. The correct result is", "10.", "11.", "14.", "20.", "A"],
      ["Internet – E-mail", "A learner sends an assignment to the teacher by email. The file added to the email is called a/an", "attachment.", "forward.", "compose.", "reply.", "A"],
      ["Internet – E-mail", "A student wants to send an email to the headteacher and secretly copy the message to the class teacher. The correct email field to use for the class teacher is", "To.", "Cc.", "Bcc.", "Subject.", "C"],
      ["Internet – Social Media", "A learner watches a tutorial video on YouTube about creating a PowerPoint slide. YouTube is an example of a", "social networking site.", "microblogging site.", "photo sharing platform.", "video sharing platform.", "D"],
      ["Internet – World Wide Web", "A learner types www.ucc.edu.gh into a browser to visit a school website. The \"www\" refers to the", "Wireless Wide Window.", "Word Work Wizard.", "World Wide Web.", "Wide Word Worksheet.", "C"],
      ["Programming – Selection", "A program checks a learner's score and prints \"Pass\" when the score is 50 or more, otherwise it prints \"Fail\". This is an example of", "sequence.", "iteration.", "abstraction.", "selection.", "D"],
      ["Input Devices – Card Readers", "A bank customer uses an ATM card to withdraw money. The device that reads the information on the card is a", "QR code reader.", "magnetic card reader.", "pico projector.", "thermal printer.", "B"],
      ["Programming – Searching", "A learner searches for the number 25 in the list 10, 15, 20, 25, 30 by checking each number one after another. The search method used is", "binary search.", "linear search.", "jump search.", "interpolation search.", "B"],
      ["Computer Networks – Topologies", "A school wants a network arrangement where each computer is connected to two other computers to form a closed loop. The topology described is", "bus topology.", "star topology.", "ring topology.", "mesh topology.", "C"],
      ["Storage Devices", "A teacher wants to save videos, pictures and documents for a lesson on an external device that can be carried easily from one classroom to another. The most suitable device to use is a", "monitor.", "plotter.", "portable hard drive.", "sound card.", "C"],
      ["Programming – Data Types", "A program stores the name \"Ama\" in a variable. The best data type for \"Ama\" is", "float.", "integer.", "string.", "Boolean.", "C"],
      ["File Extensions", "The recommended file extension for a movie on a laptop is", ".pdf.", ".wav.", ".png.", ".mpg.", "D"],
      ["Storage Devices", "The main purpose of an external hard drive is for .......", "processing data.", "inputting data.", "storing data.", "displaying data.", "C"],
      ["Computer Networks – Topologies", "The physical or logical arrangement of computers in a network is called", "routing.", "networking.", "topology.", "intranet.", "C"],
      ["Word Processing – Proofing", "Which of the following tools is used to get synonyms of words in MS Word?", "Thesaurus", "Proofing", "Design", "Template", "A"],
      ["Computer Networks – OSI Model", "Which layer of the OSI Model is responsible for logical addressing and routing in a network?", "Physical layer", "Data Link layer", "Network layer", "Transport layer", "C"],
      ["Word Processing – Editing", "In Microsoft Word, what feature allows you to move selected text to a different location in the document?", "Copy and Print", "Copy and Paste", "Drag-and-Drop", "Find and Replace", "C"],
      ["File Management – Drive Management", "What does the term partitioning refer to in the context of drive management?", "Deleting files from a drive", "Dividing a drive into separate logical sections", "Encrypting the entire drive", "Renaming a drive", "B"],
      ["Computer Networks – Types", "What type of network is limited to a small geographic area, such as a single building or campus?", "Local Area Network", "Wide Area Network", "Metropolitan Area Network", "Personal Area Network", "A"],
      ["Technology", "The use of scientific knowledge to create tools and techniques for solving problem is termed as", "intelligence.", "technology.", "information.", "computing.", "B"],
      ["Input Devices – Keyboard", "The computer keyboard is best known for", "inputting data and typing commands.", "moving and directing the cursor.", "typing and drawing on the computer.", "playing games and typing.", "A"],
      ["File Management – Folders", "Which of the following best describes a folder?", "A folder is a container for only files.", "Folders cannot be deleted on a computer.", "A folder contains only one document.", "All folders have the same icons.", "A"],
      ["Input Devices", "Which inbuilt input device can a laptop use as an alternative to a computer mouse?", "Light pen", "Trackball", "Touchpad", "Joystick", "C"],
    ],
    [
      [
        "Windows Desktop, Charms Bar and File Compression",
        "Practical",
        24,
        "SECTION A, Question 1 (compulsory). Study Figure 1 (the Windows taskbar with parts labelled A, B, C and D) and answer questions (a) – (c).\n(a) (i) Name the Windows desktop feature shown in Figure 1. (2 marks)\n(ii) Identify the parts labelled A, B, C and D. (8 marks)\n(iii) State one function of the part labelled A. (2 marks)\n(b) Give one reason why users place programs in the area labelled C. (2 marks)\n(c) State one item commonly found in the area labelled D. (2 marks)\n(d) Figure 2 shows icons found on the Windows Charms bar. Use them to answer the questions that follow.\n(i) Identify the icons I, II and III in Figure 2. (3 marks)\n(ii) A learner wants to connect the computer to a projector. Which of the icons should the learner use? (1 mark)\n(iii) Which icon can be used to send or share information, files, or content with other apps? (1 mark)\n(e) Georgina has many pictures and documents on her computer. She wants to send them to her teacher through email, but the files are too large.\n(i) Name the file management technique Georgina can use to reduce the file size. (1 mark)\n(ii) State one reason why this technique is useful. (2 marks)",
        "(a) (i) The Windows taskbar. (2 marks)\n(ii) A – Start button; B – Search (search icon); C – Pinned programs area (programs pinned to the taskbar); D – Notification area (system tray, with the clock and date). (2 marks each = 8 marks)\n(iii) A (Start button) opens the Start menu, which shows programs, files, settings and the power options. (2 marks)\n(b) Any one: the programs open with one click; quick access to the programs the user uses often; it keeps the desktop tidy. (2 marks)\n(c) Any one: the clock and date; system icons such as network (Wi-Fi), sound (volume) and battery; the Show desktop button. (2 marks)\n(d) (i) I – Share; II – Devices; III – Settings. (3 marks)\n(ii) Devices (icon II). (1 mark)\n(iii) Share (icon I). (1 mark)\n(e) (i) File compression (zipping the folder or files). (1 mark)\n(ii) It reduces the size of the files, so they upload and download faster and use less space. (2 marks)",
      ],
      [
        "Internet, E-mail and Social Media",
        "Essay",
        12,
        "SECTION B, Question 2. During a lesson, learners discuss how people use computers and mobile phones to access online information, communicate and share resources.\n(a) Explain the following terms: (i) Internet; (ii) World Wide Web. (4 marks)\n(b) A learner wants to send a homework file to the teacher using email.\n(i) Name the email feature used to add the homework file to the message. (2 marks)\n(ii) State one use of the address book as a feature of email. (2 marks)\n(c) A school club wants to use social media to share short videos of their cultural dance online.\n(i) State the best social media platform for this purpose. (2 marks)\n(ii) Suggest one reason why the platform stated in 2(c)(i) may be suitable. (2 marks)",
        "(a) (i) The Internet is a global network of connected computers and devices that share information and services. (ii) The World Wide Web is the collection of web pages and websites stored on servers and opened with a browser through the Internet. (2 marks each = 4 marks)\n(b) (i) Attachment. (2 marks)\n(ii) The address book stores the names and email addresses of contacts, so the user can pick an address when writing an email without typing it. (2 marks)\n(c) (i) Any one: TikTok, YouTube (Shorts), Facebook (Reels), Instagram (Reels). (2 marks)\n(ii) Any one: it is made for short videos; it reaches many viewers quickly; it allows comments and sharing; it is easy to use on a phone. (2 marks)",
      ],
      [
        "Programming – Data Types and Algorithms",
        "Essay",
        12,
        "SECTION B, Question 3. (a) A learner writes a program to store the learner's name, learner's age, learner's score and whether the learner has paid the examination fee or not. State the most suitable programming data type for each item: (i) Learner's name; (ii) Learner's age; (iii) Learner's score; (iv) Whether the learner has paid or not. (4 marks)\n(b) Study the algorithm below:\n1. Start\n2. Input score\n3. If score is greater than or equal to 50\n4. Print \"Pass\"\n5. Else\n6. Print \"Fail\"\n7. End if\n8. Stop\n(i) Name the algorithm structure used to make the decision. (2 marks)\n(ii) State the condition used in the algorithm. (2 marks)\n(iii) Write the output if the score entered is 65.\n(iv) Write the output if the score entered is 42. (4 marks for (iii) and (iv))",
        "(a) (i) String; (ii) Integer; (iii) Integer (or Float if the score has a decimal part); (iv) Boolean. (1 mark each = 4 marks)\n(b) (i) Selection (the if...else structure). (2 marks)\n(ii) score >= 50 (score is greater than or equal to 50). (2 marks)\n(iii) Pass. (2 marks)\n(iv) Fail. (2 marks)",
      ],
      [
        "Computer Generations, Devices and File Management",
        "Essay",
        12,
        "SECTION B, Question 4. (a) During a computing lesson, learners discuss how computers have changed over time and how newer computer systems are used in different fields today. State one: (i) major electronic technology associated with fourth-generation computers; (ii) feature associated with fifth-generation computers. (2 marks)\n(iii) Suggest two differences between fourth-generation computers and fifth-generation computers. (4 marks)\n(b) A school wants to buy devices for different computing activities. State the most appropriate device for each task: (i) Converting printed photographs into a digital format; (ii) Reading product information in the school stationery shop; (iii) Displaying information from a laptop for the whole class to see; (iv) Printing large drawings or building plans. (4 marks)\n(c) A learner saves classwork on a flash drive but later finds it difficult to identify the correct file. List two good file management practices the learner should use. (2 marks)",
        "(a) (i) The microprocessor (VLSI chip). (ii) Artificial intelligence (or voice interface, parallel processing). (1 mark each = 2 marks)\n(iii) Any two: fourth-generation computers use microprocessors while fifth-generation computers use artificial intelligence; fourth-generation computers process data mostly one step after another while fifth-generation computers can process many tasks at the same time (parallel processing); fourth-generation computers are general-purpose while fifth-generation computers are built for voice, image, language and decision tasks. (4 marks)\n(b) (i) Scanner; (ii) Barcode reader (or QR code reader); (iii) Projector; (iv) Plotter. (1 mark each = 4 marks)\n(c) Any two: give each file a clear name that describes it; keep files in folders by subject or topic; save files in the same place every time; delete unwanted files; add dates or numbers to file names. (2 marks)",
      ],
      [
        "Word Processing and Presentation",
        "Essay",
        12,
        "SECTION B, Question 5. (a) The secretary of a school club prepares an exhibition programme in a word processor for members and visitors.\n(i) Identify two examples of word processors. (2 marks)\n(ii) State the word processor feature the secretary can use to correct wrongly spelt words in the exhibition programme. (1 mark)\n(iii) State the word processor feature used to change all occurrences of ICT to Computing at once. (1 mark)\n(b) The club keeps information about participants and their roles in a word processing document. Suggest two reasons why tables are suitable for arranging the names and roles in a word processor. (4 marks)\n(c) The computing club prepares a PowerPoint presentation for visitors.\n(i) State two items that can be inserted into the slides to make the presentation more engaging. (2 marks)\n(ii) The club wants to use arrows and rectangles to show the steps for opening a saved file. Name the PowerPoint feature that can be used to draw these arrows and rectangles. (2 marks)",
        "(a) (i) Any two: Microsoft Word, Google Docs, LibreOffice Writer, WPS Writer, WordPad. (2 marks)\n(ii) Spell checker (spelling and grammar check). (1 mark)\n(iii) Find and Replace. (1 mark)\n(b) Any two: a table keeps names and roles in clear rows and columns, so they are easy to read; a table lines up the information neatly; rows are easy to add, remove or move; borders make the information clear. (4 marks)\n(c) (i) Any two: pictures, videos, charts, SmartArt, sound, animations, transitions. (2 marks)\n(ii) Shapes (the Shapes tool on the Insert tab). (2 marks)",
      ],
    ],
  ],
];

// Keep the two figures of the practical question with the question.
export const STARTER_COMPUTING_QUESTIONS: PastQuestion[] = buildPaper("Mock", "Basic", "pxv", STARTER_COMPUTING, "2026").map((q) =>
  q.id === "pxv41" ? { ...q, diagrams: [taskbarFigure, charmsFigure] } : q
);
