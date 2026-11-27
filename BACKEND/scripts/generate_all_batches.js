const fs = require('fs');
const path = require('path');

const batch1Data = JSON.parse(fs.readFileSync(path.join(__dirname, '../database/data/students_by_batch.json'), 'utf8')).batches[0];

// Verified 25 Trainees of Batch 2 (RQM49-2025-TWSP-0722-0141 - Driving NC II)
const batch2Students = [
  {
    student_id: "2025-RQM49-026",
    full_name: "Renan Becari",
    folder_name: "BECARI RENAN",
    uli_number: "BMR-83-294-07022-001",
    email: "renan.becari@example.com",
    contact_no: "09123456701",
    address: "Looc/Dapdap, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: BMR-83-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency & Clearance (Dapdap) submitted.", image: "Image_00003.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (Katibayan / High School Diploma) submitted.", image: "Image_00005.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-027",
    full_name: "Shane Lee Becari",
    folder_name: "BECARI SHANE LEE",
    uli_number: "BSL-00-294-07022-001",
    email: "shanelee.becari@example.com",
    contact_no: "09123456702",
    address: "Dapdap, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: BSL-00-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official NSO Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Dapdap) submitted.", image: "Image_00003.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (Certificate of Graduation BSCrim, Cebu Roosevelt) submitted.", image: "Image_00004.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "Philippine National ID submitted.", image: "Image_00005.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-028",
    full_name: "Almamie Branzuela",
    folder_name: "BRANZUELA ALMAMIE",
    uli_number: "BDA-83-294-07022-001",
    email: "almamie.branzuela@example.com",
    contact_no: "09123456703",
    address: "Dapdap, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: BDA-83-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "PSA Marriage Certificate & PSA Birth Certificate submitted.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency & Certification (Dapdap) submitted.", image: "Image_00005.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-029",
    full_name: "Rei Iñiko Caayon",
    folder_name: "CAAYON REI IÑIKO",
    uli_number: "CRL-06-294-07022-001",
    email: "rei.caayon@example.com",
    contact_no: "09123456704",
    address: "Poblacion, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: CRL-06-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (Katibayan STEM San Remigio NHS) submitted.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "lacking", remarks: "Pending submission of Barangay Clearance.", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-030",
    full_name: "Hyzene Castillote",
    folder_name: "CASTILLOTE HYZENE",
    uli_number: "CMH-89-294-07022-001",
    email: "hyzene.castillote@example.com",
    contact_no: "09123456705",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: CMH-89-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "submitted", remarks: "Official Medical Examination Certificate (RHU San Remigio - Fit for TESDA) submitted.", image: "Image_00003.jpg" },
      { name: "Diagnostic Result / Chest X-Ray", status: "submitted", remarks: "Official Diagnostic Result Chest X-Ray (LGU San Remigio) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (Official TOR BSCS Cebu Roosevelt) submitted.", image: "Image_00005.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Looc) submitted.", image: "Image_00007.jpg" },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-031",
    full_name: "Sarex Cyrano Cataluña Jr.",
    folder_name: "CATALUÑA JR. SAREX CYRANO",
    uli_number: "CSA-98-186-07022-001",
    email: "sarex.cataluna@example.com",
    contact_no: "09123456706",
    address: "Poblacion, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: CSA-98-186-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official NSO Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (College Diploma BSED Felipe R. Verallo) submitted.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "lacking", remarks: "Pending submission of Barangay Clearance.", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-032",
    full_name: "Mitzi Anne Cometa",
    folder_name: "COMETA MITZI ANNE",
    uli_number: "CMC-88-294-07022-001",
    email: "mitzi.cometa@example.com",
    contact_no: "09123456707",
    address: "Maño, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: CMC-88-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Maño) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (BS Nursing Diploma Southwestern University) submitted.", image: "Image_00007.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-033",
    full_name: "Jessriel Cuambot",
    folder_name: "CUAMBOT JESSRIEL",
    uli_number: "CJE-96-294-07022-001",
    email: "jessriel.cuambot@example.com",
    contact_no: "09123456708",
    address: "Poblacion, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: CJE-96-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency & Certification (Poblacion) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-034",
    full_name: "Shiela Cuambot",
    folder_name: "CUAMBOT SHIELA",
    uli_number: "CSA-86-294-07022-001",
    email: "shiela.cuambot@example.com",
    contact_no: "09123456709",
    address: "Poblacion, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: CSA-86-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "LTO Driver's License submitted.", image: "Image_00002.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate verified.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification & Indigency (Poblacion) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-035",
    full_name: "Cialyn Dagohoy",
    folder_name: "DAGOHOY CIALYN",
    uli_number: "DCG-81-294-07022-001",
    email: "cialyn.dagohoy@example.com",
    contact_no: "09123456710",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: DCG-81-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Birth Certificate & Marriage Certificate verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Looc) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-036",
    full_name: "Arlene Demiar",
    folder_name: "DEMIAR ARLENE",
    uli_number: "DAC-86-294-07022-001",
    email: "arlene.demiar@example.com",
    contact_no: "09123456711",
    address: "Dapdap, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: DAC-86-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate & NSO Birth Certificate verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Dapdap) submitted.", image: "Image_00005.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-037",
    full_name: "Naian Espina",
    folder_name: "ESPINA NAIAN",
    uli_number: "ENL-91-294-07022-001",
    email: "naian.espina@example.com",
    contact_no: "09123456712",
    address: "Poblacion, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: ENL-91-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate verified.", image: "Image_00002.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (San Remigio NHS Certification) submitted.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Poblacion) submitted.", image: "Image_00004.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-038",
    full_name: "Teresita Gallosa",
    folder_name: "GALLOSA TERESITA",
    uli_number: "GTL-79-294-07022-001",
    email: "teresita.gallosa@example.com",
    contact_no: "09123456713",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: GTL-79-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "Philippine National ID submitted.", image: "Image_00002.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate & Birth Certificate verified.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Looc) submitted.", image: "Image_00005.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-039",
    full_name: "Keron Nailon",
    folder_name: "NAILON KERON",
    uli_number: "NKM-98-294-07022-001",
    email: "keron.nailon@example.com",
    contact_no: "09123456714",
    address: "Maño, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: NKM-98-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification & Indigency (Maño) submitted.", image: "Image_00003.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-040",
    full_name: "Juliet Rago",
    folder_name: "RAGO JULIET",
    uli_number: "RJS-86-294-07022-001",
    email: "juliet.rago@example.com",
    contact_no: "09123456715",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: RJS-86-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Looc) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (Katibayan HS Diploma) submitted.", image: "Image_00005.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-041",
    full_name: "Chona Sarsalejo",
    folder_name: "SARSALEJO CHONA",
    uli_number: "SCM-89-294-07022-001",
    email: "chona.sarsalejo@example.com",
    contact_no: "09123456716",
    address: "Dapdap, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: SCM-89-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official NSO Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Dapdap) submitted.", image: "Image_00003.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-042",
    full_name: "Je Ann Sinagbuhan",
    folder_name: "SINAGBUHAN JE ANN",
    uli_number: "SJA-94-294-07022-001",
    email: "jeann.sinagbuhan@example.com",
    contact_no: "09123456717",
    address: "Dapdap, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: SJA-94-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate & NSO Birth Certificate verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Dapdap) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-043",
    full_name: "Estela Sinangote",
    folder_name: "SINANGOTE ESTELA",
    uli_number: "SEP-90-294-07022-001",
    email: "estela.sinangote@example.com",
    contact_no: "09123456718",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: SEP-90-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate & NSO Birth Certificate verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Looc) submitted.", image: "Image_00005.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (College Diploma CTU BSED Home Economics) submitted.", image: "Image_00006.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-044",
    full_name: "Rose Ann Sinangote",
    folder_name: "SINANGOTE ROSE ANN",
    uli_number: "SRA-01-294-07022-001",
    email: "roseann.sinangote@example.com",
    contact_no: "09123456719",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: SRA-01-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Looc) submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-045",
    full_name: "Vicenta Sinangote",
    folder_name: "SINANGOTE VICENTA",
    uli_number: "SVR-81-294-07022-001",
    email: "vicenta.sinangote@example.com",
    contact_no: "09123456720",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: SVR-81-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Certificate of Live Birth verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Looc) submitted.", image: "Image_00003.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "COMELEC Voter's ID submitted.", image: "Image_00004.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-046",
    full_name: "Jovie Sison",
    folder_name: "SISON JOVIE",
    uli_number: "SJA-80-294-07022-001",
    email: "jovie.sison@example.com",
    contact_no: "09123456721",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: SJA-80-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate verified.", image: "Image_00002.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "Unified Multi-Purpose ID (UMID Card) submitted.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "lacking", remarks: "Pending submission of Barangay Clearance.", image: null },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-047",
    full_name: "Jonalyn Tulod",
    folder_name: "TULOD JONALYN",
    uli_number: "TJS-87-294-07022-001",
    email: "jonalyn.tulod@example.com",
    contact_no: "09123456722",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: TJS-87-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate verified.", image: "Image_00002.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (College Diploma CNU BA Communication) submitted.", image: "Image_00004.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Looc) submitted.", image: "Image_00005.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "Philippine National ID submitted.", image: "Image_00006.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-048",
    full_name: "Renante Villordon",
    folder_name: "VILLORDON RENANTE",
    uli_number: "VRA-75-294-07022-001",
    email: "renante.villordon@example.com",
    contact_no: "09123456723",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: VRA-75-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "LTO Driver's License submitted.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Looc) submitted.", image: "Image_00003.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "lacking", remarks: "Pending submission of PSA/NSO Birth Certificate.", image: null },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-049",
    full_name: "Melnor Vistar",
    folder_name: "VISTAR MELNOR",
    uli_number: "VMN-05-294-07022-001",
    email: "melnor.vistar@example.com",
    contact_no: "09123456724",
    address: "Maño, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: VMN-05-294-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official Certificate of Live Birth (Davao City LCR) verified.", image: "Image_00002.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Certification (Maño) submitted.", image: "Image_00003.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "submitted", remarks: "Academic credential (ALS Katunayan / Certificate) submitted.", image: "Image_00004.jpg" },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  },
  {
    student_id: "2025-RQM49-050",
    full_name: "Joejean Zuñiga",
    folder_name: "ZUÑIGA JOEJEAN",
    uli_number: "ZJR-84-799-07022-001",
    email: "joejean.zuniga@example.com",
    contact_no: "09123456725",
    address: "Looc, San Remigio, Cebu",
    department: "TWSP - Driving NC II",
    requirements: [
      { name: "TESDA Registration Form / Learners Profile Form (MIS 03-01)", status: "submitted", remarks: "Official MIS 03-01 verified (ULI: ZJR-84-799-07022-001).", image: "Image_00001.jpg" },
      { name: "Birth Certificate NSO/PSA (For Married women bring Marriage Certificate)", status: "submitted", remarks: "Official PSA Marriage Certificate & Birth Certificate verified.", image: "Image_00002.jpg" },
      { name: "Valid Identification Card (School ID / Government PhilID)", status: "submitted", remarks: "Philippine National ID submitted.", image: "Image_00003.jpg" },
      { name: "Barangay Certificate", status: "submitted", remarks: "Barangay Indigency (Looc) submitted.", image: "Image_00005.jpg" },
      { name: "Either of the ff: T.O.R / Diploma / ALS Certificate / FORM 138 / FORM 137", status: "lacking", remarks: "Pending submission of academic credentials (TOR/Diploma/Form 138).", image: null },
      { name: "Medical Certificate for BPP, Driving & CSS NCII", status: "lacking", remarks: "Pending submission of RHU Medical Examination Certificate.", image: null },
      { name: "Picture (White Background w/Collar: Acid base): Passport size - 4pcs (w/nametag & signature)", status: "submitted", remarks: "4 pcs passport-sized photos submitted in physical trainee folder.", image: null },
      { name: "Long Brown Envelope (1pc) & Long White Folder (1pc)", status: "submitted", remarks: "1 pc Long Brown Envelope and 1 pc Long White Folder submitted for archiving.", image: null }
    ]
  }
];

// Transform to standardized structure
const formattedBatch2Students = batch2Students.map((s, idx) => {
  const reqs = s.requirements.map((r, rIdx) => {
    let docUrl = null;
    if (r.image) {
      docUrl = `documents/Batch-RQM49-0141/${encodeURIComponent(s.folder_name)}/${r.image}`;
    }
    return {
      id: `req-${s.student_id}-${String(rIdx + 1).padStart(2, '0')}`,
      name: r.name,
      status: r.status,
      remarks: r.remarks,
      document_url: docUrl,
      scanned_at: r.status === 'submitted' && docUrl ? 'Nov 24, 2026' : null
    };
  });

  const lackingCount = reqs.filter(r => r.status === 'lacking').length;
  const submittedCount = reqs.filter(r => r.status === 'submitted').length;
  const pendingCount = reqs.filter(r => r.status === 'pending').length;

  return {
    student_id: s.student_id,
    full_name: s.full_name,
    uli_number: s.uli_number,
    email: s.email,
    contact_no: s.contact_no,
    address: s.address,
    department: s.department,
    overall_status: lackingCount === 0 && pendingCount === 0 ? "complete" : "incomplete",
    lacking_count: lackingCount,
    submitted_count: submittedCount,
    pending_count: pendingCount,
    requirements: reqs
  };
});

const batch2Obj = {
  batch_number: "Batch-RQM49-0141",
  batch_name: "SECOND BATCH - TWSP 2025-0722-0141",
  department: "TWSP - Driving NC II",
  description: "Training for Work Scholarship Program (TWSP) Batch RQM49-2025-TWSP-0722-0141",
  total_students: formattedBatch2Students.length,
  students: formattedBatch2Students
};

const fullOutput = {
  batches: [batch1Data, batch2Obj]
};

// Write to all target locations
const targets = [
  path.join(__dirname, '../database/data/students_by_batch.json'),
  path.join(__dirname, '../public/data/students_by_batch.json'),
  'C:/Users/KM100 - 1002/Documents/OJT/frontend/src/data/students_by_batch.json'
];

targets.forEach(tgt => {
  try {
    fs.mkdirSync(path.dirname(tgt), { recursive: true });
    fs.writeFileSync(tgt, JSON.stringify(fullOutput, null, 2), 'utf8');
    console.log(`Saved successfully to ${tgt}`);
  } catch (err) {
    console.error(`Failed to write to ${tgt}:`, err.message);
  }
});

console.log(`Total batches: ${fullOutput.batches.length}`);
console.log(`Batch 1 students: ${fullOutput.batches[0].students.length}`);
console.log(`Batch 2 students: ${fullOutput.batches[1].students.length}`);
