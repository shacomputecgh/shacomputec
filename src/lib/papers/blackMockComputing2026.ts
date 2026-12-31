import { buildPaper } from "../pastQuestionsBase";
import type { PaperGroup, PastQuestion } from "../pastQuestionsBase";
import { FIG_PYC_SALES as salesFigure, FIG_PYC_DATABASE as databaseFigure } from "./figures/data";

// GhLearner Black Mock, BECE 2026, Computing (Paper 1 and Paper 2), Basic.
// Prefix pyc, year 2026, subject "ict".
// Paper 2: Section A, Question 1 (compulsory, with Figure 1, the tuck shop sales
// spreadsheet) and Section B, Questions 2 to 5. Question 3 uses Figure 2, the
// student records database table.
// Paper 1: 40 objective questions.
// Answers are taken from the printed answer key (objective) and the printed
// marking scheme (essay) at the end of the booklet.

const BLACK_COMPUTING: PaperGroup[] = [
  [
    "ict",
    [
      ["Word processing", "Ama's teacher asked her to type and format a letter to the PTA. The most appropriate application for this task is", "Microsoft Excel", "Microsoft Word", "Microsoft PowerPoint", "Microsoft Access", "B"],
      ["Spreadsheets – Functions", "Kofi entered the formula =SUM(B2:B6) in a spreadsheet. What does this formula do?", "Counts the number of cells from B2 to B6", "Finds the highest value from B2 to B6", "Adds all values in cells B2 to B6", "Finds the average of cells B2 to B6", "C"],
      ["CPU", "During a computing lesson, the teacher explained that the 'brain' of the computer that processes all instructions is called the", "RAM", "Hard Disk Drive", "Central Processing Unit", "Motherboard", "C"],
      ["Email", "Akua wants to send her project work to her teacher by email. To attach the file to the email, she should click on the", "Draft button", "CC field", "Paperclip/Attach icon", "BCC field", "C"],
      ["Desktop publishing", "Mensah is creating a poster for his school's Science Week using a Desktop Publishing application. A key feature that allows him to arrange text around an image is called", "Text overflow", "Text wrapping", "Text alignment", "Text padding", "B"],
      ["Online safety – Phishing", "A computing student received a suspicious email claiming she had won a lottery and asking for her bank details. This type of online attack is called", "Hacking", "Spamming", "Phishing", "Cyberbullying", "C"],
      ["Computer networks – Topologies", "Abena's school uses a network where all the computers are connected to a central switch. This type of network topology is called", "Bus topology", "Ring topology", "Mesh topology", "Star topology", "D"],
      ["Internet – Search techniques", "Kweku wants to find websites about football in Ghana but not cricket. The most appropriate Boolean search query to use is", "Football AND Ghana AND cricket", "Football OR Ghana", "Football AND Ghana NOT cricket", "Football NOT Ghana AND cricket", "C"],
      ["Data representation – Binary", "A student converted the binary number 1010 to decimal and got the answer 10. She is", "Wrong; the correct answer is 5", "Wrong; the correct answer is 12", "Correct", "Wrong; the correct answer is 8", "C"],
      ["Programming – Algorithms", "The school's computing teacher told students that a good algorithm must have a definite end. This characteristic is known as", "Efficiency", "Finiteness", "Correctness", "Clarity", "B"],
      ["Electronic payment", "Yaa used her mobile phone to pay for kenkey at the market using MTN MoMo. This method of payment is best described as", "Cash payment", "Barter trade", "Electronic payment", "Credit payment", "C"],
      ["Robotics – Components", "A JHS student is building a robot for a science exhibition. The component of the robot that detects light and temperature in its environment is the", "Actuator", "Controller", "Power supply", "Sensor", "D"],
      ["Computer generations", "The computing teacher explained that first-generation computers used ________ as their main electronic component.", "Transistors", "Integrated circuits", "Vacuum tubes", "Microprocessors", "C"],
      ["File management", "A student accidentally deleted an important file from her computer. The first place she should look to recover the file is the", "Control Panel", "Recycle Bin", "Downloads folder", "Task Manager", "B"],
      ["Spreadsheets – Functions", "Adisa's teacher asked the class to use a formula to find the highest mark in a list of scores in Microsoft Excel. The correct function is", "=HIGH(A1:A10)", "=MAXIMUM(A1:A10)", "=MAX(A1:A10)", "=TOP(A1:A10)", "C"],
      ["Presentation – Rehearse timings", "Gifty wants to practise her PowerPoint presentation and check how long each slide is displayed. The feature she should use is", "Slide Sorter", "Presenter View", "Rehearse Timings", "Animation Pane", "C"],
      ["Internet – Protocols", "The computing teacher explained that the protocol used to securely send and receive web pages over the Internet is", "FTP", "HTTP", "SMTP", "HTTPS", "D"],
      ["Computer ethics – Plagiarism", "Bea is writing a computing project and copies paragraphs from a website without giving credit to the author. This act is known as", "Hacking", "Plagiarism", "Phishing", "Spamming", "B"],
      ["Spreadsheets – Cell reference", "In a Microsoft Excel spreadsheet, the cell reference B3 refers to", "Column 3, Row B", "Column B, Row 3", "The 3rd sheet in column B", "The 2nd row and 3rd column", "B"],
      ["Online safety", "A student keeps posting his daily location and private photos on social media for everyone to see. The main risk of this behaviour is", "Improving his social skills", "Identity theft and loss of privacy", "Getting more online friends", "Becoming a social media influencer", "B"],
      ["Programming – Flowcharts", "The flowchart symbol used to represent a decision or condition (YES/NO question) is a", "Rectangle", "Oval", "Parallelogram", "Diamond", "D"],
      ["Computer networks – Types", "A network that connects computers within a single school building is best described as a", "WAN", "MAN", "LAN", "PAN", "C"],
      ["Data representation – Storage units", "Nana Yaw stored his school project as a 2 MB file. MB stands for", "Mega Bytes", "Main Bytes", "Micro Bits", "Memory Blocks", "A"],
      ["Word processing – Shortcuts", "The school's computing teacher asked students to bold the heading in their Word document. The keyboard shortcut for Bold is", "Ctrl + I", "Ctrl + U", "Ctrl + B", "Ctrl + H", "C"],
      ["Artificial intelligence", "An AI application that allows users to have conversations with a computer program by typing or speaking is called a", "Search engine", "Chatbot", "Web browser", "Social media platform", "B"],
      ["Programming – Conditional statements", "Efua created a simple program: INPUT number; IF number > 0 THEN PRINT 'Positive' ELSE PRINT 'Not positive'. This is an example of a", "Loop statement", "Sequence statement", "Conditional statement", "Function call", "C"],
      ["Computer networks – Devices", "The device that connects a home network to the Internet through a telephone line is a", "Switch", "Hub", "Modem", "Repeater", "C"],
      ["Word processing – AutoCorrect", "A computing student wants to use a feature in Microsoft Word that automatically corrects spelling mistakes as she types. This feature is called", "Find and Replace", "AutoCorrect", "Spell Check", "Grammar Check", "B"],
      ["Desktop publishing – Templates", "The Accra Girls' JHS computing club is creating a school newsletter using Publisher. The document type that contains pre-designed layouts students can customise is called a", "Template", "Watermark", "Frame", "Column", "A"],
      ["Databases – Fields", "In database terminology, a single piece of information about one person or item -- for example, a student's date of birth -- is called a", "Table", "Record", "Field", "Query", "C"],
      ["Ergonomics", "Ohemaa's computing teacher advised her to sit at least 50-70 cm from her computer screen to protect her eyes. This advice falls under the topic of", "Network security", "Software maintenance", "Computer ergonomics", "Data representation", "C"],
      ["Presentation – Animation", "A student's PowerPoint presentation contains a slide where the text gradually appears letter by letter when displayed. This effect is called", "Transition", "Animation", "Slide show", "Theme", "B"],
      ["Computer networks – Client-server", "Fiifi's school has computers in several classrooms all connected to a central server that stores student records. This type of network is called a", "Client-server network", "Peer-to-peer network", "Bus network", "Ring network", "A"],
      ["Spreadsheets – Conditional formatting", "A teacher wants to display different text colours in a Microsoft Excel column based on whether a student passed or failed. The most suitable feature to use is", "Data Validation", "Conditional Formatting", "Cell Merging", "AutoFill", "B"],
      ["Online safety – Scams", "Serwaa received a message on her phone saying she had won a prize and should click a link to claim it. She should", "Click the link immediately to claim the prize", "Forward the message to all contacts", "Ignore and delete the message as it is likely a scam", "Reply with her personal details", "C"],
      ["Data representation – Binary", "The computing teacher described the process of converting decimal number 13 to binary. The correct binary equivalent is", "1110", "1101", "1011", "1001", "B"],
      ["Spreadsheets – IF function", "Kojo's teacher showed the class that the =IF() function in Excel can make decisions. The formula =IF(A1>50, \"Pass\", \"Fail\") will display 'Pass' when", "A1 is less than 50", "A1 equals exactly 50", "A1 is greater than 50", "A1 is empty", "C"],
      ["Computer security – Passwords", "The school's ICT coordinator advised students to use strong passwords. Which of the following is the STRONGEST password?", "password", "12345678", "Gh@na2026!", "kofiasante", "C"],
      ["Artificial intelligence – Applications", "A robot used at Kotoka International Airport to check passengers' boarding passes and direct them to gates uses which type of AI technology?", "Machine learning only", "Computer vision and natural language processing", "Data encryption", "Binary conversion", "B"],
      ["Spreadsheets – COUNT function", "A JHS student used the =COUNT(B1:B10) function in Excel and got the result 7. This means", "The sum of values in B1:B10 is 7", "There are 7 cells containing numbers in the range B1:B10", "The average of B1:B10 is 7", "The highest value in B1:B10 is 7", "B"],
    ],
    [
      [
        "Spreadsheets – Formulas and functions",
        "Practical",
        10,
        "SECTION A, Question 1 (compulsory).\nThe tuck shop at Prempeh College JHS records daily sales in Microsoft Excel. Figure 1 below shows the spreadsheet with the shop's sales data for one week.\n(a) Write the formula that should be entered in cell D3 to calculate the total sales for Monday. [2 marks]\n(b) Write a formula in cell D8 to calculate the total sales for the whole week. [2 marks]\n(c) Write a formula in cell D9 to calculate the average daily sales for the week. [2 marks]\n(d) Write the formula that should be entered in cell E3 to display \"Good\" if total sales are GH₵50 or more, and \"Low\" if sales are below GH₵50. [2 marks]\n(e) Looking at the spreadsheet, which day had the lowest sales? Give one reason for your answer. [2 marks]",
        "Marking guide: (a) =C3*B3 (price per item × items sold). (b) =SUM(D3:D7). (c) =AVERAGE(D3:D7). (d) =IF(D3>=50,\"Good\",\"Low\"). (e) Wednesday had the lowest sales (GH₵45.00) because only 18 items were sold — the fewest of the week. This is shown by the 'Low' remark in column E. (2 marks each = 10 marks)",
      ],
      [
        "Desktop publishing",
        "Essay",
        7,
        "SECTION B, Question 2.\nThe computing club at Mfantsipim JHS has been asked to produce the school's end-of-term magazine using a Desktop Publishing (DTP) application.\n(a) List three features of a Desktop Publishing application that would be useful for designing the magazine. [3 marks]\n(b) The magazine editor noticed that two different font styles were used. Explain the difference between a serif and a sans-serif font, and give one example of each. [2 marks]\n(c) One student placed too much text in a text frame. State the term used to describe this situation and explain how it can be fixed. [2 marks]",
        "Marking guide: (a) Any three: Text wrapping — allows text to flow neatly around images and graphics; Templates — pre-designed layouts that give students a professional starting point; Columns — divides the page into multiple columns, like a newspaper layout. Also accept: Frames, Master pages, Font styling tools, Image insertion. (1 mark each = 3 marks)\n(b) Serif fonts have small decorative strokes (serifs) at the ends of letters, for example Times New Roman or Georgia. Sans-serif fonts do not have these strokes and have clean, simple lines, for example Arial, Calibri or Helvetica. (1 mark for the difference, 1 mark for examples = 2 marks)\n(c) Text overflow: there is more text in the text frame than the frame can display, so the extra text is hidden. Fix: enlarge the text frame, reduce the font size, or link the frame to another frame so the overflow text continues there. (1 mark for the term, 1 mark for the fix = 2 marks)",
      ],
      [
        "Databases",
        "Essay",
        10,
        "SECTION B, Question 3.\nThe headteacher of Adisadel College JHS uses a database to store student records. Figure 2 shows the Student Records table in the database.\n(a) Use Figure 2 to answer the following: (i) Name one field in the table. (ii) How many records are in the table? (iii) Which field is the Primary Key? Give one reason for your answer. (iv) Write down the complete record for the student with StudentID S005. [4 marks]\n(b) The headteacher wants to find all students in JHS 3A whose Aggregate is 6 or below. Using the data in Figure 2, list the names of the students who meet this condition. [3 marks]\n(c) State two advantages of storing student records in a database rather than in paper files. [3 marks]",
        "Marking guide: (a)(i) Any one field, for example StudentID, Surname, Other Names, Class, Date of Birth, Gender or Aggregate: a single category of data in the table. (ii) 7 records (one row per student). (iii) StudentID, because it is unique and identifies each record. (iv) S005, Darko, Yaw Asante, JHS 3B, 08/01/2011, Male, 3. (1 mark each = 4 marks)\n(b) No student in JHS 3A has an aggregate of 6 or below: S001 (JHS 3A) has 8, S003 (JHS 3A) has 12 and S006 (JHS 3A) has 9. Frimpong, Akosua Dede (S004) has aggregate 6 but she is in JHS 3C, so she does not meet the class condition. (2 marks for the correct reading of the table, 1 mark for clear reasoning = 3 marks)\n(c) Any two explained: Fast retrieval — data can be searched and found at once with queries; Easy to update — records can be edited, added or deleted quickly; Data security — databases can be password-protected, while paper records can be lost, damaged or stolen more easily. (3 marks)",
      ],
      [
        "Number bases, hardware, software and algorithms",
        "Essay",
        10,
        "SECTION B, Question 4.\nNana Ama is a JHS 3 student preparing for the BECE who is curious about how computers work.\n(a) Her teacher asked the class to convert the decimal number 25 to binary. Help Nana Ama find the answer, showing all working. [4 marks]\n(b) Explain the difference between hardware and software, giving one example of each. [3 marks]\n(c) State two characteristics of a good algorithm. [3 marks]",
        "Marking guide: (a) 25 ÷ 2 = 12 remainder 1; 12 ÷ 2 = 6 remainder 0; 6 ÷ 2 = 3 remainder 0; 3 ÷ 2 = 1 remainder 1; 1 ÷ 2 = 0 remainder 1. Read the remainders from bottom to top: 11001 (base 2). Check: 16 + 8 + 0 + 0 + 1 = 25. (1 mark per step, 1 mark for the correct answer = 4 marks)\n(b) Hardware: the physical parts of a computer that you can touch and see, for example keyboard, monitor, RAM, CPU, printer or hard disk. Software: the programs and instructions that run on the hardware and cannot be touched, for example Microsoft Word, Windows, antivirus software or Google Chrome. (1 mark for hardware with an example, 1 mark for software with an example, 1 mark for the clear difference = 3 marks)\n(c) Any two explained: Finiteness — must have a definite end and cannot run forever; Correctness — must produce the right result for all valid inputs; Clarity — each step must be clear and exact with no doubt; Efficiency — solves the problem with the fewest steps and least resources. (1.5 marks each = 3 marks)",
      ],
      [
        "Artificial intelligence",
        "Essay",
        10,
        "SECTION B, Question 5.\nDuring a computing lesson, the teacher introduced students to Artificial Intelligence and its uses in everyday life.\n(a) Outline two specific applications of AI in each of the following sectors: (i) Healthcare (ii) Transportation. [4 marks]\n(b) A student explained that AI systems can learn from data and improve over time without being reprogrammed. State the term for this ability and give two real-life examples. [3 marks]\n(c) State two ethical concerns about the use of AI in society. [3 marks]",
        "Marking guide: (a) Healthcare, any two: AI analyses X-rays and MRI scans to detect diseases like cancer earlier; AI chatbots give 24/7 health advice and help patients book appointments; robotic arms controlled by AI perform delicate surgical operations with greater precision. Transportation, any two: self-driving cars use AI to navigate roads, obey traffic rules and avoid accidents; AI manages traffic light timing in cities to reduce congestion; ride-hailing apps (Uber, Bolt) use AI to match passengers with drivers and predict fares. (1 mark each = 4 marks)\n(b) Machine learning: the computer learns from data and improves its own performance over time without being reprogrammed for each new situation. Any two examples: a spam filter that learns to block junk email from patterns; a music app such as Spotify that recommends songs from your listening history; a facial recognition system that gets more accurate as it processes more faces. (1 mark for the term, 2 marks for two explained examples = 3 marks)\n(c) Any two explained: Privacy — AI systems collect and analyse large amounts of personal data, so there are concerns about how it is stored, used and who can access it; Job displacement — AI and robots automate tasks once done by humans, causing job losses; Bias — AI trained on biased data can make unfair decisions, for example in hiring or loan applications. (3 marks)",
      ],
    ],
  ],
];

// Keep Figure 1 with the spreadsheet question and Figure 2 with the database question.
export const BLACK_COMPUTING_QUESTIONS: PastQuestion[] = buildPaper("BECE", "Basic", "pyc", BLACK_COMPUTING, "2026").map((q) => {
  if (q.id === "pyc41") return { ...q, diagrams: [salesFigure] };
  if (q.id === "pyc43") return { ...q, diagrams: [databaseFigure] };
  return q;
});
