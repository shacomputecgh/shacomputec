import { buildPaper } from "../pastQuestionsBase";
import type { PaperGroup, PastQuestion } from "../pastQuestionsBase";
import {
  FIG_PXX_WORD as wordFigure,
  FIG_PXX_ROBOT as robotFigure,
  FIG_PXX_TOPOLOGIES as topologiesFigure,
  FIG_PXX_RIBBON as ribbonFigure,
} from "./figures/data";

// Best Brain Examinations Konsortium, March 2026 BECE Mock, Computing (Paper 1 and Paper 2), Basic.
// Prefix pxx, year 2026.
// Paper 2: Section A, Question 1 (practical, with the Word window, line follower robot,
// network topology and PowerPoint Insert tab pictures) and Section B, Questions 2 to 5.
// Paper 1: 40 objective questions.
// The paper has no printed answer key, so the answers shown are the correct
// options chosen from the computing syllabus.

const MARCH_COMPUTING: PaperGroup[] = [
  [
    "ict",
    [
      ["Internet – World Wide Web", "Which of the following are true about the internet? I. The collection of all websites in the world is called world wide web. II. A search engine helps us find useful sites in the world wide web. III. When we find a website that we like, we can use a bookmark to help us find it again. IV. A blog is a web page which you can update regularly", "I, II and IV only.", "II, III and IV only.", "I, II, III and IV.", "I, III and IV only.", "C"],
      ["Presentation – Shapes", "You can draw objects such as circles and rectangles in a PowerPoint slide using", "textbox.", "shapes.", "charts.", "tables.", "B"],
      ["Windows – Personalisation", "Setting the Window color in a Windows computer will not change the color of the", "windows frame.", "task bar.", "start menu.", "desktop background.", "D"],
      ["Windows – Desktop", "The opening screen for windows where you begin your work using the computer is called", "task pane.", "dialog box.", "desktop.", "insertion point.", "C"],
      ["Robotics", "Robots have allowed manufacturers to make products with", "higher quality and reduced price.", "lower quality and increased quantity.", "larger quantities and reduced packaged size.", "higher quality and increased cost.", "A"],
      ["Computer Networks – Topologies", "The way a computer network is laid out, either physically or logically constitutes its", "topology.", "line configuration.", "transmission mode.", "modulation mode.", "A"],
      ["Spreadsheets – Formulas", "The right formula to compute the total income of a firm, from unit price and quantity sold is", "=SUM(UnitPrice, QuantitySold).", "=UnitPrice*QuantitySold.", "=AVG(UnitPrice, QuantitySold).", "MIN(UnitPrice, QuantitySold).", "B"],
      ["Presentation – SmartArt", "SmartArt in PowerPoint is used to create", "charts.", "tables.", "Smartgraphics.", "templates.", "C"],
      ["Computer Networks – Topologies", "In a star topology, if one computer link fails,", "only that link is affected.", "all computers stop working.", "the whole network is shut down.", "data is lost on all computers.", "A"],
      ["Spreadsheets – Formulas", "The formula =A1*0.15 will calculate", "15% of the value in cell A1.", "15 times the value in cell A1.", "the value in cell A1 divided by 15.", "the value in cell A1 plus 15.", "A"],
      ["Robotics – End Effectors", "The part of a robot that enables it to grab and hold objects is called the", "sensor.", "controller.", "gripper.", "actuator.", "C"],
      ["Word Processing – Inserting Text", "Which tool under the Insert ribbon is used to add text to a shape or anywhere on a slide?", "WordArt", "Text Box", "Header", "Symbol", "B"],
      ["Operating Systems – Windows", "Which of the following is the latest version of the Windows operating system?", "Windows XP", "Windows 7", "Windows 9", "Windows 11", "D"],
      ["Spreadsheets – Functions", "Which function is used to find the highest value in a range of cells in Excel?", "MAX", "MIN", "SUM", "AVERAGE", "A"],
      ["Artificial Intelligence", "Which of the following is NOT a purpose served by machine learning?", "Diagnosing illnesses", "Making robots", "Weather forecasting", "Understanding speech", "B"],
      ["Robotics – Joints", "A part of a robot that is fixed to another part to allow movement is called a", "sensor.", "motor.", "joint.", "battery.", "C"],
      ["Graphics – Paint Programs", "Which of the following are true about paint programs? I. They let you draw using the mouse. II. They let you draw on a canvas. III. They let you hold and move the right mouse button. IV. They let you use a pencil or brush.", "I, II and III only.", "I, III and IV only.", "II, III and IV only.", "I, II and IV only.", "D"],
      ["Robotics", "One great advantage robots have over other automatic machines is that robots", "are programmed.", "are made of metal.", "are modern.", "last a long time.", "A"],
      ["CPU – Clock Speed", "The CPU clock ticks", "every second.", "every minute.", "once a day.", "only when the computer is off.", "A"],
      ["Robotics", "Robots relieve humans from", "cooking food.", "teaching in schools.", "completing hazardous jobs.", "driving cars.", "C"],
      ["Internet – Websites", "A website refers to", "a single web page.", "a search engine.", "a collection of web pages.", "an email address.", "C"],
      ["Computer Security – Passwords", "Which of the following make a password strong? I. Letters, signs and emojis II. More than ten characters III. Upper and lower case letters IV. Letters and numbers", "I, II and III only.", "I, II and IV only.", "I, II, III and IV.", "II, III and IV only.", "C"],
      ["Robotics – Types", "An industrial robotic arm that performs the same task in one place is an example of a", "mobile robot.", "fixed robot.", "humanoid robot.", "autonomous robot.", "B"],
      ["Internet – Publishing", "Putting a web page on an internet server so that others can see it is called", "browsing.", "publishing.", "searching.", "downloading.", "B"],
      ["Assistive Technology", "People with disabilities are aided in their daily activities by the use of", "assistive technologies.", "entertainment technologies.", "industrial technologies.", "medical technologies.", "A"],
      ["Computers – Mini PC", "A mini PC can be used for the following: I. Internet browsing II. Running productivity software III. Tracking fitness metrics like heart rate IV. Intensive video editing", "I and II only.", "II, III and IV only.", "I, II, III and IV.", "I, III and IV only.", "A"],
      ["Computer Ethics – Ethics of Care", "The key ideas of the ethics of care in social media use are: I. We depend on each other II. Not everyone feels strong all the time III. What we share should protect and promote better lives for us", "I, II and III.", "I and II only.", "II and III only.", "I and III only.", "A"],
      ["Input Devices – Remote Control", "Which of the following devices uses infrared light to work?", "Keyboard", "Remote control", "Printer", "Speaker", "B"],
      ["CPU – Internal Buses", "The parts of the CPU are joined together by", "buses.", "cables.", "ports.", "sockets.", "A"],
      ["Computer Networks – Topologies", "Which of the following is a multipoint connection topology?", "Bus", "Star", "Ring", "Mesh", "A"],
      ["Robotics", "A flying robot is also known as a", "humanoid.", "rover.", "drone.", "arm.", "C"],
      ["Robotics", "Robotics combines", "art and science.", "computing and engineering.", "medicine and law.", "business and accounting.", "B"],
      ["Presentation – Title Bar", "In a PowerPoint window, the name of the presentation file is displayed on the", "status bar.", "menu bar.", "title bar.", "scroll bar.", "C"],
      ["Databases – Relationships", "The common element between two tables that is used to create a relationship is called", "Fields", "Queries", "Reports", "Forms", "A"],
      ["Databases – Tables", "A column in a database table is called a", "record.", "field.", "file.", "cell.", "B"],
      ["Databases – SQL", "The SQL statement used to extract information from a database is", "EXTRACT", "OPEN", "GET", "SELECT", "D"],
      ["Databases – Objects", "The four main objects of a relational database are", "form, table, query, report.", "table, field, record, file.", "query, report, form, field.", "record, table, form, macro.", "A"],
      ["Programming – Algorithms", "Which of the following is true about an algorithm? I. It is a plan to solve a problem. II. It is a set of steps in a particular order. III. It is a plan for a computer program.", "I and II only.", "II and III only.", "I and III only.", "I, II and III.", "D"],
      ["Data Representation – Binary", "The binary number system uses two digits, which are", "Zero (0) and one (1).", "One (1) and two (2).", "Zero (0) and ten (10).", "Two (2) and three (3).", "A"],
      ["CPU – Parts", "The following are parts of the CPU except", "Control unit", "Arithmetic and logic unit", "System tray", "Registers", "C"],
    ],
    [
      [
        "Word Processing, Robotics and Computer Networks",
        "Practical",
        24,
        "SECTION A, Question 1 (compulsory).\n(a) Study the word document interface below and answer the following questions.\n(i) Write the title Word Processing at the right location in the window above. (1 mark)\n(ii) Identify the parts of the document above labelled I, II, III, IV, V and VI. (3 marks)\n(iii) Identify the ribbon tab shown in the document above. (1 mark)\n(iv) What is the alignment of the text in the document above? (1 mark)\n(b) The diagram below shows a Line Follower Robot (LFR) that detects a black line on a white surface and follows it autonomously.\n(i) Complete the table below on the parts of the LFR labelled above. I – Wheels; II – drives the wheels of the robot; III – Battery; IV – used to detect the line on the ground; V – serves as the structural framework of the robot and holds all the components together; VI – Infra-Red (IR) Sensor. (6 marks)\n(ii) Give two real life applications of the line follower robot (LFR). (2 marks)\n(c) (i) Draw to show how four computers can be networked in a full mesh topology. (2 marks)\n(ii) The diagrams below show computers in a network using different topologies X, Y and Z.\n(a) What name is given to the group of computers labelled I and II above? (2 marks)\n(b) Name and describe each of the network topologies labelled X, Y and Z. (3 marks)\n(d) Below is an Insert tab in MS PowerPoint. Identify two tools in each of the following command groups in the tab above. (i) Text; (ii) Illustrations; (iii) Images. (3 marks)",
        "(a) (i) In the title bar (at the top of the window, beside the window control buttons). (1 mark)\n(ii) I – Save button (on the Quick Access Toolbar); II – vertical scroll bar; III – status bar; IV – horizontal scroll bar; V – vertical ruler; VI – Margins gallery (Page Setup options). (½ mark each = 3 marks)\n(iii) The Layout tab. (1 mark)\n(iv) Justified (justify) alignment. (1 mark)\n(b) (i) I (Wheels): the robot moves on the wheels along the line. II: Motor (DC motor). III (Battery): supplies electric power to the robot. IV: Infrared (IR) line sensor (sensor pair). V: Chassis (metal or plastic body). VI (Infra-Red Sensor): senses the black line by sending out and receiving infrared light. (1 mark each = 6 marks)\n(ii) Any two: line-following delivery robots in warehouses and airports; robot vacuum cleaners; automatic guided vehicles (AGVs) in factories; automated lawn mowers; line-following cars in toll and car parks. (2 marks)\n(c) (i) A drawing of four computers where every computer is joined by a cable to each of the other three computers (six links in total). (2 marks)\n(ii) (a) I – Server; II – Client (workstation). (1 mark each = 2 marks)\n(b) X – Star topology: all the computers connect to one central device (hub or switch). Y – Bus topology: all the computers share one single backbone cable. Z – Mesh topology: every computer connects to the other computers, so there are many links between them. (1 mark each = 3 marks)\n(d) (i) Text: Text Box, Header and Footer (also WordArt, Slide Number, Date and Time, Object). (ii) Illustrations: Shapes, SmartArt (also Chart, Icons, 3D Models). (iii) Images: Pictures, Online Pictures (also Screenshot, Photo Album). (2 tools for each group = 3 marks)",
      ],
      [
        "Word Processing and Computer Networks",
        "Essay",
        12,
        "SECTION B, Question 2.\n(a) Write the steps to insert the following in a word document: (i) page number; (ii) footer. (4 marks)\n(b) State two uses of the status bar in a word document. (2 marks)\n(c) State two advantages of a ring network topology. (3 marks)\n(d) State two disadvantages of a ring network topology. (3 marks)",
        "(a) (i) Page number: click the Insert tab → in the Header & Footer group click Page Number → choose Top of Page, Bottom of Page, Page Margins or Current Position → choose a style → click Close Header and Footer. (ii) Footer: click the Insert tab → in the Header & Footer group click Footer → choose a style such as Blank → type the footer text → click Close Header and Footer. (2 marks each = 4 marks)\n(b) Any two: it shows the page number and the total number of pages; it shows the word count; it shows the proofing (spelling) status; it holds the view buttons and the zoom slider. (2 marks)\n(c) Any two: no central device is needed; every computer gets an equal share of the network (fair access); data moves in one direction, so there are few collisions; faults are easy to find; it can handle many devices. (3 marks)\n(d) Any two: if one computer or cable fails, the whole network fails; adding or removing a computer disturbs the network; it is hard to troubleshoot; data passes through many computers, so it can be slow. (3 marks)",
      ],
      [
        "Networks, Spreadsheets, Windows and Robotics",
        "Essay",
        12,
        "SECTION B, Question 3.\n(a) Give three special features of a server in a network and the importance of each. (3 marks)\n(b) (i) A final grade is based on the average of homework (20%), quizzes (30%) and exams (50%). If the scores are in cells F1, F2, F3 of an Excel worksheet respectively, using the correct operators, write an Excel formula to calculate the final grade. (2 marks)\n(ii) Compute the results of the following Excel formulas: =2^3 * (4 – 5); =3 + (6 * 5) + 6 / 3 – 7. (2 marks)\n(c) Explain the following background personalization options on a Windows computer: (i) Solid color; (ii) Slide show; (iii) Picture. (3 marks)\n(d) Explain the following terms as used in robotics: (i) Automation; (ii) Actuator arms. (3 marks)",
        "(a) Any three: fast processor – handles many requests quickly; large memory (RAM) – runs many services and serves many users at the same time; large storage – keeps files, data and programs for the clients; network operating system – manages users, security and shared resources; always on and reliable (backup, UPS) – the services do not stop. (1 mark each = 3 marks)\n(b) (i) =F1*0.2+F2*0.3+F3*0.5 (or =F1*20%+F2*30%+F3*50%). (2 marks)\n(ii) =2^3*(4-5) = 8 × (-1) = -8. =3+(6*5)+6/3-7 = 3+30+2-7 = 28. (1 mark each = 2 marks)\n(c) (i) Solid color: the desktop background is one plain colour chosen from the palette. (ii) Slide show: the desktop background changes automatically through a set of pictures, like a slideshow. (iii) Picture: the desktop background is a single photograph or image chosen as wallpaper. (1 mark each = 3 marks)\n(d) (i) Automation: the use of machines, robots and control systems to do work with little or no human help. (ii) Actuator arms: the moving parts of a robot that carry out the work (grip, lift, turn, push) by turning control signals into movement. (3 marks)",
      ],
      [
        "Windows, Presentation and Spreadsheets",
        "Essay",
        12,
        "SECTION B, Question 4.\n(a) Describe how you would access the hidden icons in the system tray on the taskbar. (2 marks)\n(b) You are to design a PowerPoint presentation on environmental conservation. Give the graphic feature you would use for designing each of the following and explain why it is best suited for the purpose: (i) A slide that outlines the main points in your presentation; (ii) A bar graph that shows data on deforestation rates. (4 marks)\n(c) Give two advantages of using Excel to help organize the finances of an event. (2 marks)\n(d) Write the steps to create a PowerPoint presentation of your graduation photo collection. (4 marks)",
        "(a) Click the up arrow (^) button (Show hidden icons) at the left of the notification area on the taskbar. The hidden icons then show in a small box; click one to open it, or drag it to the taskbar to keep it visible. (2 marks)\n(b) (i) SmartArt graphics (or a bulleted list): SmartArt turns the main points into a clear diagram with shapes, so the outline is quick to read and remember. (ii) A chart (column or bar chart): a chart shows the numbers as bars, so the forest loss for each year or place can be compared at a glance. (2 marks each = 4 marks)\n(c) Any two: formulas add up income and spending and find the balance quickly and correctly; the figures recalculate at once when an amount changes; charts show income and spending clearly; many records can be stored, sorted and filtered. (2 marks)\n(d) Open PowerPoint → choose Blank Presentation → click the Insert tab → click Pictures (This Device or Photo Album) → select the graduation photos → click Insert → add a title on the first slide → arrange the photos on the slides (add more slides with New Slide) → choose a Design theme → save the presentation. (4 marks)",
      ],
      [
        "Computer Networks, Smart Devices, Windows and Robotics",
        "Essay",
        12,
        "SECTION B, Question 5.\n(a) Give the use of the following computing networking devices: (i) Switch; (ii) Router. (2 marks)\n(b) State three common features shared by smartphones and smart watches. (3 marks)\n(c) Describe how you would pin an application to the Start menu in Windows 10. (4 marks)\n(d) Give two reasons why robots are more efficient than humans at repetitive jobs. (3 marks)",
        "(a) (i) Switch: connects the devices in a local network and forwards data to the correct device. (ii) Router: joins two or more different networks (for example, a LAN to the Internet) and directs data between them. (1 mark each = 2 marks)\n(b) Any three: both have a screen (touch screen) and a processor; both connect to the Internet (Wi-Fi, Bluetooth, mobile data); both show notifications, calls and messages; both run apps; both track fitness and location; both can pair with each other. (1 mark each = 3 marks)\n(c) Click the Start button → click All apps (or find the app in the app list or on a tile) → right-click the application → click Pin to Start (or More → Pin to Start). The app then shows as a tile on the Start menu. (4 marks)\n(d) Any two: robots work all day without getting tired or taking breaks; they do the same action with high accuracy, so there are fewer errors; they are faster; they do not need training again for each shift. (3 marks)",
      ],
    ],
  ],
];

// Keep the four pictures of the practical question with the question.
export const MARCH_COMPUTING_QUESTIONS: PastQuestion[] = buildPaper("Mock", "Basic", "pxx", MARCH_COMPUTING, "2026").map((q) =>
  q.id === "pxx41" ? { ...q, diagrams: [wordFigure, robotFigure, topologiesFigure, ribbonFigure] } : q
);
