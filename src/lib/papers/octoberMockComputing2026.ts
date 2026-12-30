import { buildPaper } from "../pastQuestionsBase";
import type { PaperGroup, PastQuestion } from "../pastQuestionsBase";
import { FIG_PXW_TOPOLOGIES as topologiesFigure, FIG_PXW_GENERATIONS as generationsFigure } from "./figures/data";

// Passport to Success Examination Centre, October 2026 Mock, Computing (Paper 1 and Paper 2), Basic.
// Prefix pxw, year 2026.
// Paper 2: Section A, Question 1 (practical, with the topology and computer generation
// pictures) and Section B, Questions 2 to 6 (answer any three). Paper 1: 40 objective questions.
// The paper has no printed answer key, so the answers shown are the correct
// options chosen from the computing syllabus.

const OCTOBER_COMPUTING: PaperGroup[] = [
  [
    "ict",
    [
      ["Social Media – Privacy Settings", "Social media users can regulate the type of information they share on their pages. Privacy setting which is one of such activities they can regulate is to", "automatically share posts with everyone.", "control who can see one's posts and information.", "make posts visible to everyone", "prevent one from using the platform.", "B"],
      ["Computer Memory", "The primary memory of the computer is", "BIO's", "POST", "RAM", "ROM", "C"],
      ["Input Devices – Barcode Readers", "Which of the following devices is used for reading bar coded data?", "Electric code reader", "Magnetic code reader", "planer", "plotter", "A"],
      ["Computer Networks – Wireless Technologies", "The following are wireless technologies except", "Dull wave transmission", "Infrared Transmission", "Radio Frequency transmission", "Microwave transmission", "A"],
      ["Programming – Data Types", "The expression used for creating statements that are either true or false is known as", "char", "boolean", "bug", "code", "B"],
      ["Programming – Data Structures", "The lists or groups of similar type of data value that are grouped is called", "argument", "array", "class", "char", "B"],
      ["Input Devices", "The input parts of the computer hardware include", "plotter", "printer", "keyboard", "floppy disk", "C"],
      ["Green Computing", "The practice of the use of computers and related electronic resources in an environmentally responsible manner is termed", "ergonomics", "green computing", "safety precautions", "environmental friendliness", "B"],
      ["Desktop Publishing – Blogs", "A computer project work requires students to design a blog for a school. The best item to be used for customizing the blog is the school's", "flag", "logo", "crest", "uniform", "B"],
      ["File Management – Folders", "A group of files are stored in a", "folder", "graphic", "text", "word", "A"],
      ["Windows – Taskbar", "The area of the taskbar that displays small icons of some programs such as the system clock is", "program area", "scroll bar", "start menu", "system tray", "D"],
      ["ICT and Health and Safety", "Which problem is Maame Esi likely to encounter as a result of radiation from the monitor?", "cardiovascular", "Dizziness", "Eye irritation", "Loss of grips strength", "C"],
      ["Input Devices", "Which of the following is an input device?", "Monitor", "projector", "Speaker", "Stylus", "D"],
      ["Word Processing", "Computerized text editing is also referred to as", "database application", "desktop application", "spread sheet application", "word processing application", "D"],
      ["Cyber Security – Cyberstalking", "One of your classmates continuously sends threat messages through social media platforms to you. This act is known as", "cyberattack", "cyberstalking", "cybersecurity", "cyber bullying", "B"],
      ["Desktop Publishing – New Documents", "In Desktop publishing, a user can create a new document through the following ways except for", "print publication", "built in template", "blank publication", "featured temperate", "A"],
      ["Input Devices – Keyboard", "The computer keyboard key used to type upper case letters when the caps lock light is off is", "control key", "enter key", "insert key", "shift key", "D"],
      ["Storage Systems – Optical Media", "The optical storage media among the following is", "compact disk", "floppy disc", "hard disc", "magnetic disk", "A"],
      ["Robotics", "The following are components of a humanoid robot except", "Actuator", "spindle", "microprocessor", "sensor", "B"],
      ["Programming – Objects", "A combination of related variables, constants and other data structures which can be selected and manipulated together is known as", "expression", "object", "program", "exception", "B"],
      ["Programming – Syntax", "The unique ways of organizing the commands in a computer program is known as", "algorithms", "syntax", "codex", "pneumonic", "B"],
      ["Programming – Constants", "The term used to describe data or value that does not change in a specified amount of time is called", "variable", "expression", "constant", "operator", "C"],
      ["Word Processing – Text Wrapping", "When text automatically moves to the next line at the end of a margin in a word processing program, it is referred to as", "text wrap", "word wrap", "hard return", "text movement", "A"],
      ["Word Processing – Font", "A student in the computer laboratory wants to change the style, size and colour of a typeface in Microsoft Word application. The appropriate tool to be used is", "font", "styles", "clipboard", "paragraph", "A"],
      ["Artificial Intelligence", "The concept of Artificial Intelligence's ability to suggest related information to a user who regularly surfs the internet is referred to as", "deep learning", "neural network", "computer vision", "logical reasoning", "A"],
      ["Robotics – Collaborative Robots", "Collaborative robot is a category of robots that", "works alongside humans", "paints pictures for commercial sake", "makes both fast and slow movement", "dances to audience for entertainment", "A"],
      ["Word Processing – Alignment", "Text that is justified is", "adjusted to meet one margin", "adjusted to meet both margins", "grammatically correct", "only visible in print preview", "B"],
      ["Internet – Web Browsers", "Which of the following is a web browser?", "Firewall", "Opera", "Windows", "Yahoo", "B"],
      ["Word Processing – Shortcut Keys", "Which of the following keys are used to underline a text in word processing?", "ctrl + B", "ctrl + H", "Ctrl + I", "Ctrl + U", "D"],
      ["Computer Networks – OSI Model", "The open system interconnection (OSI) model in computer Networking has how many layers?", "7", "6", "5", "8", "A"],
      ["Computer Networks – Communication Channels", "The links connecting the devices in a network are called", "communication channels", "Network access channels", "Network channel access", "Network access points", "A"],
      ["Computer Networks – Hardware", "The following are hardware required to set up a computer network except", "routers", "ethernet cables", "clocket", "distributors", "C"],
      ["Windows – Taskbar", "The horizontal bar that normally lies at the bottom of a computer desktop screen is called", "taskbar", "start button", "horizontal bar", "quick launch toolbar", "A"],
      ["Input Devices – Keyboard", "To create a space between character, words and sentences, use the", "backspace key", "enter key", "shift key", "spacebar key", "D"],
      ["Windows – Desktop", "Changing the desktop wall paper of a computer is termed", "background change", "editing the desktop", "customizing the desktop", "formatting the desktop", "C"],
      ["Computer Networks", "A set of computers connected together for the purpose of sharing resources is called computer", "hardware", "program", "transmission", "network", "D"],
      ["Computer Operations – Reading", "A student is watching video from a pen drive using a computer. The process the computer uses to access the video from the pendrive is known as", "burning", "caching", "reading", "writing", "C"],
      ["Programming – Flowcharts", "A teacher tasked students to demonstrate an activity using a flow chart diagram. The appropriate symbol to use at the processing stage of the activity is", "oval", "rhombus", "rectangle", "parallelogram", "C"],
      ["Computer Networks – Servers", "The central device that communicates with other network devices and manages resources is a", "hub", "client", "server", "switch", "C"],
      ["Programming – Debugging", "In computer programming, debugging is a technique used to", "test the code", "fix errors in the code", "create bugs intentionally", "write code to play games", "B"],
    ],
    [
      [
        "Computer Networks – Topologies and Computer Generations",
        "Practical",
        24,
        "SECTION A, Question 1 (compulsory).\n(a) Study the three diagrams labelled A, B and C below and answer the questions that follow.\n(i) What do the diagrams above demonstrate? (2 marks)\n(ii) Identify the types of topology labelled A, B and C. (6 marks)\n(iii) Give one feature each of the diagrams labelled A, B and C. (6 marks)\n(b) Study the pictures of computer generations below carefully and answer the questions that follow.\n(i) Name the type of computer generation labelled A, B and C. (6 marks)\n(ii) Give one feature each of the type of computer labelled A and C above. (4 marks)",
        "(a) (i) They show network topologies (the physical or logical arrangement of computers in a network). (2 marks)\n(ii) A – bus topology; B – ring topology; C – star topology. (2 marks each = 6 marks)\n(iii) A (bus): all the computers are connected to one single backbone cable, so if the cable breaks the whole network fails. B (ring): each computer is connected to two others to form a closed loop, and data moves round the loop in one direction. C (star): all the computers connect to a central device (hub or switch), and if one cable fails only that computer is affected. (2 marks each = 6 marks)\n(b) (i) A – Fifth generation computer; B – Fourth generation computer; C – Third generation computer. (2 marks each = 6 marks)\n(ii) A: uses artificial intelligence (voice, image and language processing, parallel processing). C: used integrated circuits (ICs), which made computers smaller, faster and more reliable than those with transistors. (2 marks each = 4 marks)",
      ],
      [
        "Computer Generations and Input Devices",
        "Essay",
        12,
        "SECTION B, Question 2.\n(a) State four features of the fourth generation computers. (4 marks)\n(b) (i) What are input devices? (2 marks)\n(ii) Outline three uses of input devices in a computer laboratory. (6 marks)",
        "(a) Any four: they use microprocessors (VLSI chips); they are small personal computers; they are faster; they are cheaper; they produce less heat; they use a graphical user interface (GUI) with a mouse; they can be connected in networks. (4 marks)\n(b) (i) Input devices are hardware devices used to enter data, instructions and information into a computer. (2 marks)\n(ii) Any three: typing text and numbers with a keyboard; entering documents and pictures with a scanner; capturing sound with a microphone; pointing and selecting with a mouse; reading barcodes and QR codes; capturing video with a webcam. (6 marks)",
      ],
      [
        "Social Media and Computer Networks",
        "Essay",
        12,
        "SECTION B, Question 3.\n(a) Give the meaning of the following notification ticks on WhatsApp: (i) Two blue ticks; (ii) Two green ticks; (iii) One green tick. (4 marks)\n(b) State the area or the environment the following computer networks are normally used: (i) Personal Area Network (PAN); (ii) Wide Area Network (WAN). (6 marks)\n(c) Why is a mobile phone an ICT tool? (2 marks)",
        "(a) (i) Two blue ticks: the message has been read by the receiver. (ii) Two green (grey) ticks: the message has been delivered to the receiver's phone. (iii) One green (grey) tick: the message has been sent from the sender's phone to the server, but it has not yet reached the receiver. (4 marks)\n(b) (i) PAN: a very small area around one person, such as a desk, a room or a few metres (phone, earbuds, smartwatch, laptop). (ii) WAN: a large area such as a country or the whole world, for example the Internet that joins towns, cities and countries. (3 marks each = 6 marks)\n(c) A mobile phone is an ICT tool because it stores, processes, sends and receives information (calls, messages, internet, camera, apps). (2 marks)",
      ],
      [
        "Computer Networks – Topology",
        "Essay",
        12,
        "SECTION B, Question 4.\n(a) What is network topology? (3 marks)\n(b) State any three key hardware for setting up network systems. (6 marks)\n(c) State any three social media sites. (3 marks)",
        "(a) Network topology is the physical or logical arrangement of computers and other devices in a network. (3 marks)\n(b) Any three: router, switch, modem, network cables, network interface card (NIC), access point, server. (2 marks each = 6 marks)\n(c) Any three: Facebook, WhatsApp, YouTube, Instagram, TikTok, X (Twitter), LinkedIn. (3 marks)",
      ],
      [
        "Artificial Intelligence and Data Threats",
        "Essay",
        12,
        "SECTION B, Question 5.\n(a) (i) What is an artificial neural network? (2 marks)\n(ii) Give two differences between artificial and human intelligence. (4 marks)\n(b) (i) What is data threat? (2 marks)\n(ii) State the four major data threats. (4 marks)",
        "(a) (i) An artificial neural network is a computing model based on the way the human brain works. It has connected artificial neurons that learn from data to make decisions. (2 marks)\n(ii) Any two: human intelligence is natural while artificial intelligence is made by people (machines and programs); humans have feelings and common sense while AI has no feelings; humans get tired and need rest while AI works without rest; AI can process large amounts of data very fast; humans are more creative. (2 marks each = 4 marks)\n(b) (i) A data threat is any danger or action that can damage, destroy, steal or change data. (2 marks)\n(ii) Interruption, interception, modification and fabrication. (1 mark each = 4 marks)",
      ],
      [
        "Storage Systems – Magnetic Storage",
        "Essay",
        12,
        "SECTION B, Question 6.\n(a) What is a magnetic storage device? (3 marks)\n(b) State the types of magnetic storage device. (3 marks)\n(c) Outline three features of magnetic storage devices. (6 marks)",
        "(a) A magnetic storage device is a storage device that stores data as magnetised spots on a magnetised surface. (3 marks)\n(b) Hard disk drive, magnetic tape, floppy disk. (1 mark each = 3 marks)\n(c) Any three: they store large amounts of data; they are non-volatile (they keep data when power is off); they use read/write heads to read and write data; they are cheaper per gigabyte; they use moving parts, so they are slower than SSDs. (2 marks each = 6 marks)",
      ],
    ],
  ],
];

// Keep the two pictures of the practical question with the question.
export const OCTOBER_COMPUTING_QUESTIONS: PastQuestion[] = buildPaper("Mock", "Basic", "pxw", OCTOBER_COMPUTING, "2026").map((q) =>
  q.id === "pxw41" ? { ...q, diagrams: [topologiesFigure, generationsFigure] } : q
);
