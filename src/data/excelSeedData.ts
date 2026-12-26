import type {
  Client,
  FamilyMember,
  FinancialGoal,
  Gender,
  Investment,
  Lead,
  MaritalStatus,
  OccupationType,
  Segment,
} from '../types/crm.ts';
import { normalizeClientRecord } from '../lib/migrations.ts';

function addDaysISO(baseISO: string, offsetDays: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

function monthDayISO(monthYYYYMM: string, day: number): string {
  return `${monthYYYYMM}-${String(day).padStart(2, '0')}`;
}

export interface ExcelDemoBundle {
  clients: Client[];
  leads: Lead[];
  investments: Investment[];
  goals: FinancialGoal[];
}

interface DirectoryRowSpec {
  sno: number;
  fixedId?: string;
  fullName: string;
  email: string;
  rawPhone: string;
  pan?: string;
  broadcast: 'Y' | 'N' | 'NA';
  broadcastNote?: string;
  profession?: string;
  occupationType?: OccupationType;
  gender?: Gender;
  maritalStatus?: MaritalStatus;
  dob?: string;
  city?: string;
  rmId?: string;
  segment?: Segment;
  kycStatus?: Client['kycStatus'];
  accountOpeningStatus?: Client['accountOpeningStatus'];
  reverificationDueDate?: string;
  nextClientReview?: string;
  notes?: string;
}

// Pages 1–2 (All 120 individual directory records from iYojana_Client_Records.pdf, S.No 1..119 + 129)
const DIRECTORY_RECORDS: DirectoryRowSpec[] = [
  { sno: 1, fullName: 'Aaditya Anil Prabhudesai', email: 'p.aaditya@gmail.com', rawPhone: '9833138991', broadcast: 'Y', gender: 'Male' },
  { sno: 2, fullName: 'Aarti Kadam', email: 'aartinaik107@gmail.com', rawPhone: '8879906035', broadcast: 'Y', gender: 'Female' },
  { sno: 3, fullName: 'Aditee Yogesh Mayekar', email: 'aditee.mayekar@gmail.com', rawPhone: '9987188808', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 4, fullName: 'Aditya Pramod Pendse', email: 'adityapendse@gmail.com', rawPhone: '9769522736', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', rmId: 'EMP-07', segment: 'HNI' },
  { sno: 5, fullName: 'Akshata Kubal', email: 'akshatakubal01@gmail.com', rawPhone: '9420742420', broadcast: 'Y', gender: 'Female' },
  { sno: 6, fixedId: 'CL-2011', fullName: 'Amruta Apoorv Gawde', email: 'amruta.tilaye@gmail.com', rawPhone: '9880301996', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', dob: '1984-06-19', rmId: 'EMP-04', segment: 'HNI' },
  { sno: 7, fullName: 'Anaya Shantanu Bhide', email: 'anayab1020@gmail.com', rawPhone: '9833873797', broadcast: 'Y', gender: 'Female' },
  { sno: 8, fullName: 'Anita Cyril Dunn', email: 'dunn.anita73@gmail.com', rawPhone: '7304634204', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', rmId: 'EMP-03' },
  { sno: 9, fullName: 'Antara Shantanu Bhide', email: 'antarabhide1@gmail.com', rawPhone: '9769756948', broadcast: 'Y', gender: 'Female' },
  { sno: 10, fullName: 'Anup Naik', email: 'fabs.anupnaik@gmail.com', rawPhone: '9619024535', broadcast: 'Y', gender: 'Male' },
  { sno: 11, fixedId: 'CL-2012', fullName: 'Apoorv Gajanan Gawde', email: 'apoorvgawde@gmail.com', rawPhone: '9900899051', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1982-10-12', rmId: 'EMP-04', segment: 'HNI', notes: 'Directory listed as Apoorv Gawde; linked with LIC policy holder Apoorv Gajanan Gawde.' },
  { sno: 12, fullName: 'Archana Liladhar Parab', email: 'archana_parab@yahoo.com', rawPhone: '9820513137', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', rmId: 'EMP-03', segment: 'HNI' },
  { sno: 13, fullName: 'Bharati Ravi Menon', email: 'bharatiravim@gmail.com', rawPhone: '7506460475', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', rmId: 'EMP-07' },
  { sno: 14, fixedId: 'CL-2020', fullName: 'Chetan Jesing Rathod', email: 'chetanR635@gmail.com', rawPhone: '9664158322', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1988-04-12', rmId: '' },
  { sno: 15, fullName: 'Deepali Suresh Kute', email: 'DEEPALIK187@gmail.com', rawPhone: '9769602648', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 16, fullName: 'Devashree Naik', email: 'naikdevashree22@gmail.com', rawPhone: '9022655858', broadcast: 'Y', gender: 'Female', rmId: 'EMP-04' },
  { sno: 17, fullName: 'Devesh Sudhir Raokadnur', email: 'devesh3108@gmail.com', rawPhone: '9920174688', broadcast: 'Y', gender: 'Male' },
  { sno: 18, fullName: 'Gaurav Yelange', email: 'gauravyelange143@gmail.com', rawPhone: '8793622149', broadcast: 'N', gender: 'Male' },
  { sno: 19, fullName: 'Jayesh Powar', email: 'jayeshpowar143@gmail.com', rawPhone: '9022694070', broadcast: 'Y', gender: 'Male' },
  { sno: 20, fullName: 'Jaywant Suresh Waingankar', email: 'jayant.waingankar@gmail.com', rawPhone: '9920028451', broadcast: 'Y', gender: 'Male' },
  { sno: 21, fullName: 'Jinal Rajesh Mehta', email: 'jinalmehta552@gmail.com', rawPhone: '9867506568', broadcast: 'Y', gender: 'Female' },
  { sno: 22, fullName: 'Kalpesh Ashok Gurav', email: 'kalpeshgurav69@gmail.com', rawPhone: '9594623313', broadcast: 'Y', gender: 'Male' },
  { sno: 23, fullName: 'Kanhay Rajan Kubal', email: 'supriyaa@iyojana.com', rawPhone: '9967571463', broadcast: 'Y', gender: 'Male', rmId: 'EMP-03' },
  { sno: 24, fixedId: 'CL-2007', fullName: 'Keta Aditya Pendse', email: 'koolkay7@gmail.com', rawPhone: '9833922736', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', dob: '1986-05-14', rmId: 'EMP-07', segment: 'HNI' },
  { sno: 25, fullName: 'Kirti Kishor Bhogate', email: 'kirtibhogate2@gmail.com', rawPhone: '9421055603', broadcast: 'Y', gender: 'Female' },
  { sno: 26, fullName: 'Kishor Naik', email: 'Naikkishor456@gmail.com', rawPhone: '9820112535', broadcast: 'Y', gender: 'Male' },
  { sno: 27, fullName: 'Lisha Mahajan', email: 'khadkelisha@gmail.com', rawPhone: '7588614637', broadcast: 'Y', gender: 'Female' },
  { sno: 28, fullName: 'Madhura Prafullachandra Palav', email: 'madhurapalav18@gmail.com', rawPhone: '9757068664', broadcast: 'Y', gender: 'Female' },
  { sno: 29, fullName: 'Madhuri Chavan', email: 'madhurichavan150@gmail.com', rawPhone: '9920975450', broadcast: 'Y', gender: 'Female' },
  { sno: 30, fullName: 'Meena Naik', email: 'meenanaik21@gmail.com', rawPhone: '9870405302', broadcast: 'Y', gender: 'Female' },
  { sno: 31, fullName: 'Nandkumar Rangnath Gilke', email: 'nrgilke@gmail.com', rawPhone: '9920479991', broadcast: 'Y', gender: 'Male', segment: 'HNI' },
  { sno: 32, fullName: 'Neeraj Jagadeesh Shetty', email: 'neeraj.shetty19@gmail.com', rawPhone: '9773338807', broadcast: 'Y', gender: 'Male' },
  { sno: 33, fullName: 'Neha S Bhide', email: 'nehasbhide@gmail.com', rawPhone: '9867648675', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 34, fullName: 'Nishant Kumar', email: 'nishantkumar876@yahoo.com', rawPhone: '805119095', broadcast: 'NA', gender: 'Male', notes: 'Source sheet contains 9-digit phone number (805119095); verify full 10 digits with client.' },
  { sno: 35, fullName: 'Panna N Dhuri', email: 'panadhuri50@gmail.com', rawPhone: '8149359990', broadcast: 'Y', gender: 'Female' },
  { sno: 36, fullName: 'Prajakta C Tilaye', email: 'praju.tilaye@gmail.com', rawPhone: '9987144682', broadcast: 'Y', gender: 'Female' },
  { sno: 37, fullName: 'Prajwala Kaushik', email: 'prajwalaskaushik@gmail.com', rawPhone: '9035503932', broadcast: 'Y', gender: 'Female' },
  { sno: 38, fullName: 'Pranav Naik', email: 'pranavnaik07@gmail.com', rawPhone: '9819365282', broadcast: 'Y', gender: 'Male' },
  { sno: 39, fullName: 'Priyanka Bhilare', email: 'bhilare523@gmail.com', rawPhone: '8082796273', broadcast: 'Y', gender: 'Female' },
  { sno: 40, fullName: 'Radhika Rajendranath Gosavi', email: 'radhikagsv89@gmail.com', rawPhone: '9321700136', broadcast: 'Y', gender: 'Female' },
  { sno: 41, fullName: 'Rahul Rajendra Wakode', email: 'wakoderahul91@gmail.com', rawPhone: '8433531428', broadcast: 'Y', gender: 'Male' },
  { sno: 42, fullName: 'Rajan Daji Kubal', email: 'rajan.kubal@gmail.com', rawPhone: '9967571461', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', rmId: 'EMP-03', segment: 'HNI' },
  { sno: 43, fullName: 'Rajendranath R Gosavi', email: 'rajendranathgsv@gmail.com', rawPhone: '9920309514', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married' },
  { sno: 44, fullName: 'Ramakrishnarao K Nanduri', email: 'nramakrishnarao61@gmail.com', rawPhone: '9892975593', broadcast: 'Y', gender: 'Male' },
  { sno: 45, fullName: 'Raunak Damle', email: 'raunak112@outlook.com', rawPhone: '9619542374', broadcast: 'Y', gender: 'Male' },
  { sno: 46, fullName: 'Riya Hemant Arolkar', email: 'arolkarriya10@gmail.com', rawPhone: '8779979773', broadcast: 'Y', gender: 'Female' },
  { sno: 47, fullName: 'Rohan Ravi Menon', email: 'rohanmenon03@gmail.com', rawPhone: '9769488072', broadcast: 'Y', gender: 'Male', rmId: 'EMP-07' },
  { sno: 48, fullName: 'Rohit Ravi Menon', email: 'rohitf8992@gmail.com', rawPhone: '7506460474', broadcast: 'Y', gender: 'Male', dob: '1992-09-08', rmId: 'EMP-07' },
  { sno: 49, fullName: 'Sampada Subodh Joshi', email: 'sampadajoshi.3183@gmail.com', rawPhone: '9920211644', broadcast: 'Y', gender: 'Female' },
  { sno: 50, fullName: 'Sangeeta Gajanan Bhusari', email: 'sangeetabhusari1968@gmail.com', rawPhone: '9969237517', broadcast: 'Y', gender: 'Female' },
  { sno: 51, fullName: 'Saumya Srivastava', email: 'saumyasri241@gmail.com', rawPhone: '8604661144', broadcast: 'Y', gender: 'Female', dob: '1997-03-24' },
  { sno: 52, fullName: 'Sayli Raorane', email: 'Sayliraorane@gmail.com', rawPhone: '7506168668', broadcast: 'Y', gender: 'Female' },
  { sno: 53, fullName: 'Shantanu Prabhakar Bhide', email: 'shants78@gmail.com', rawPhone: '9867610072', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1967-08-01', segment: 'HNI' },
  { sno: 54, fullName: 'Shantanu Sadashiv Mundhe', email: 'shantanumundhe73@gmail.com', rawPhone: '8888906033', broadcast: 'Y', gender: 'Male' },
  { sno: 55, fullName: 'Smita Charudatta Tilaye', email: 'smita.tilaye@gmail.com', rawPhone: '9869475860', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 56, fullName: 'Sreja Jaydeep', email: 'sreeja.tas76@gmail.com', rawPhone: '9967612468', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 57, fullName: 'Srilata Vijay Patil', email: 'srilata.patil11@gmail.com', rawPhone: '9619270119', broadcast: 'Y', gender: 'Female' },
  { sno: 58, fullName: 'Suchitra Ashish Naik', email: 'naiksuchitra27@gmail.com', rawPhone: '9223346098', broadcast: 'Y', gender: 'Female' },
  { sno: 59, fullName: 'Sukanya Naik', email: 'sukanyanaik271997@gmail.com', rawPhone: '7021953098', broadcast: 'Y', gender: 'Female' },
  { sno: 60, fullName: 'Sunidhi Pansare', email: 'pansaresunidhi@gmail.com', rawPhone: '9167090614', broadcast: 'Y', gender: 'Female' },
  { sno: 61, fullName: 'Supriya Rajan Kubal', email: 'supriyaa@gmail.com', rawPhone: '9967571463', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', rmId: 'EMP-03' },
  { sno: 62, fullName: 'Supriya Sudesh Shinde', email: 'psshinde2426@gmail.com', rawPhone: '9323344488', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 63, fullName: 'Swapnil Santosh Chavan', email: 'cswapnil0208@gmail.com', rawPhone: '7045155038', broadcast: 'Y', gender: 'Male' },
  { sno: 64, fullName: 'Swayamjyoti Vinod Chari', email: 'swymjyti@gmail.com', rawPhone: '9930170397', broadcast: 'Y', gender: 'Female' },
  { sno: 65, fullName: 'Tanuja Naik', email: 'Tanujanaik774@gmail.com', rawPhone: '9920102825', broadcast: 'Y', gender: 'Female' },
  { sno: 66, fullName: 'Vaishali Ramesh Kubal', email: 'meetash03@gmail.com', rawPhone: '9619645270', broadcast: 'Y', gender: 'Female', rmId: 'EMP-03' },
  { sno: 67, fullName: 'Vidya Chandrakant Margaj', email: 'vidyachandramargaj@gmail.com', rawPhone: '9920175347', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 68, fixedId: 'CL-2008', fullName: 'Vighnesh Vijay Shende', email: 'vighneshshende@gmail.com', rawPhone: '9930133911', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1988-09-22', rmId: 'EMP-03', segment: 'HNI', notes: 'Directory listed as Vighnesh Shende; holds 12 LIC Plan 933/814/822 policies.' },
  { sno: 69, fullName: 'Yetin Dhananjay Shirke', email: 'yetinshirke@gmail.com', rawPhone: '9869454633', broadcast: 'Y', gender: 'Male', rmId: 'EMP-03', segment: 'HNI' },
  { sno: 70, fixedId: 'CL-2010', fullName: 'Yogesh Hirachand Warik', email: 'yogeshwarik@gmail.com', rawPhone: '9820446311', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1983-11-04', rmId: 'EMP-03', segment: 'HNI', city: 'Thane' },
  { sno: 71, fullName: 'Amol Madhukar Parab', email: 'amolparab183@gmail.com', rawPhone: '9987597818', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married' },
  { sno: 72, fullName: 'Asha Gabriel Pillai', email: 'ashnaik76@gmail.com', rawPhone: '982122650', broadcast: 'Y', gender: 'Female', notes: 'Source sheet contains 9-digit phone number (982122650); verify full 10 digits with client.' },
  { sno: 73, fullName: 'Avadhut Sakharam Gawde', email: 'avdgaw@gmail.com', rawPhone: '9969224204', broadcast: 'Y', gender: 'Male', dob: '1962-12-20', segment: 'HNI' },
  { sno: 74, fullName: 'Bhavana Amol Parab', email: 'baparab@npcil.co.in', rawPhone: '9867729965', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 75, fullName: 'Chandrakant Janardan Margaj', email: 'chandrajm@yahoo.com', rawPhone: '9920956579', broadcast: 'NA', broadcastNote: 'NA - No more', gender: 'Male', maritalStatus: 'Married' },
  { sno: 76, fullName: 'Charudatta Gopal Tilaye', email: 'cgtilaye@yahoo.com', rawPhone: '9869062260', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married' },
  { sno: 77, fullName: 'Chinmaya Sitaram Gawde', email: 'a15chinmayag@iima.ac.in', rawPhone: '9004197565', broadcast: 'Y', gender: 'Male' },
  { sno: 78, fullName: 'Dhananjay Shirke', email: 'shirkedd@gmail.com', rawPhone: '9869226657', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', segment: 'HNI' },
  { sno: 79, fullName: 'Dipali Pritesh Bamania', email: 'dipalibamania59@gmail.com', rawPhone: '8169575104', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 80, fullName: 'Eknath Sadashiv Chaudhari', email: 'esc.205@gmail.com', rawPhone: '9930909171', broadcast: 'Y', gender: 'Male' },
  { sno: 81, fullName: 'Hindu Chandru Kurane', email: 'kurane1957@gmail.com', rawPhone: '9869447610', broadcast: 'Y', gender: 'Female' },
  { sno: 82, fullName: 'Hitesh Vinod Chari', email: 'swymjyti@yahoo.com', rawPhone: '9930170397', broadcast: 'Y', gender: 'Male' },
  { sno: 83, fullName: 'Jasraj Amol Divkar', email: 'jasrajdivkar97@gmail.com', rawPhone: '9773877108', broadcast: 'Y', gender: 'Male' },
  { sno: 84, fullName: 'Liladhar Tanu Parab', email: 'rtnliladhar@gmail.com', rawPhone: '9820000672', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married' },
  { sno: 85, fullName: 'Madhuri More', email: 'madhurimore58@gmail.com', rawPhone: '9421622021', broadcast: 'Y', gender: 'Female' },
  { sno: 86, fullName: 'Mayank Liladhar Parab', email: 'mayanklparab@gmail.com', rawPhone: '9870000672', broadcast: 'Y', gender: 'Male' },
  { sno: 87, fullName: 'Mayuri Amol Parab', email: 'parab.mayuri.mp@gmail.com', rawPhone: '8554020512', broadcast: 'NA', broadcastNote: 'NA - No More', gender: 'Female', maritalStatus: 'Married' },
  { sno: 88, fullName: 'Minal Mohite', email: 'minal.mohite6@gmail.com', rawPhone: '9892560510', broadcast: 'Y', gender: 'Female' },
  { sno: 89, fullName: 'Omkar Kulkarni', email: 'Contactomkar2@gmail.com', rawPhone: '9930903671', broadcast: 'N', gender: 'Male' },
  { sno: 90, fixedId: 'CL-2021', fullName: 'Omkar Mahavir Gadekar', email: 'omkargadekar1435@gmail.com', rawPhone: '9665018246', broadcast: 'Y', gender: 'Male', dob: '1991-06-21', rmId: '' },
  { sno: 91, fullName: 'Pauras Rajan Kubal', email: 'supriyajan@yahoo.com', rawPhone: '9967571463', broadcast: 'Y', gender: 'Male', rmId: 'EMP-03' },
  { sno: 92, fullName: 'Payal Sanket Bontal', email: 'payalbontal@gmail.com', rawPhone: '9820119063', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 93, fullName: 'Prashant Mangesh Sawant', email: 'prashant.m.sawant@incometax.gov.in', rawPhone: '9969234225', broadcast: 'Y', gender: 'Male', notes: 'PDF row 93 email clipped at column margin (.gov.i -> .gov.in).' },
  { sno: 94, fixedId: 'CL-2009', fullName: 'Puja Nandkishor Pilankar', email: 'pujapilankar.legal@gmail.com', rawPhone: '9773858754', broadcast: 'Y', gender: 'Female', dob: '1987-03-11', rmId: 'EMP-04' },
  { sno: 95, fullName: 'Puranmal Suwalal Saini', email: 'sainipuranmal513@gmail.com', rawPhone: '9420082829', broadcast: 'Y', gender: 'Male' },
  { sno: 96, fullName: 'Rajas Ashish Naik', email: 'rajasnaik15@gmail.com', rawPhone: '8097802050', broadcast: 'Y', gender: 'Male' },
  { sno: 97, fullName: 'Sanmita Sandeep Kulkarni', email: 'ksanmita@gmai.com', rawPhone: '8879051124', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', notes: 'Source sheet email domain typo (ksanmita@gmai.com); confirm @gmail.com.' },
  { sno: 98, fullName: 'Shaila Shivam Lonandkar', email: 'drshaila@hotmail.com', rawPhone: '9820032899', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 99, fullName: 'Shikha Chand', email: 'shikhachand05@gmail.com', rawPhone: '9167478480', broadcast: 'N', gender: 'Female' },
  { sno: 100, fullName: 'Shreem Kohli', email: 'shreem.kef@gmail.com', rawPhone: '7975410186', broadcast: 'NA', gender: 'Female' },
  { sno: 101, fullName: 'Sitaram Sakharam Gawde', email: 's_sgawde@yahoo.co.in', rawPhone: '7506561618', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married' },
  { sno: 102, fullName: 'Smita Rajan Dalvi', email: 'smitadalvi75@gmail.com', rawPhone: '9768214003', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married' },
  { sno: 103, fullName: 'Surekha B Gade', email: 'siddheshfitnesscentre@gmail.com', rawPhone: '9969779793', broadcast: 'Y', gender: 'Female', notes: 'Also listed on LIC Policy Sr 196 as Surekha Balkrishna Gade.' },
  { sno: 104, fixedId: 'CL-2014', fullName: 'Suyog Sunil Kadam', email: 'suyogkadam786@gmail.com', rawPhone: '8879580274', broadcast: 'Y', gender: 'Male', dob: '1989-07-18', rmId: 'EMP-07' },
  { sno: 105, fixedId: 'CL-2019', fullName: 'Tanisi Jaydeep', email: 'tanisijaydeep@gmail.com', rawPhone: '9930013237', broadcast: 'Y', gender: 'Female', dob: '2000-09-30', rmId: '' },
  { sno: 106, fullName: 'Trupti A Nalawade', email: 'ranikarle0712@gmail.com', rawPhone: '7506999109', broadcast: 'Y', gender: 'Female' },
  { sno: 107, fullName: 'Uma Dhananjay Shirke', email: 'umadshirke@gmail.com', rawPhone: '9869426964', broadcast: 'NA', broadcastNote: 'NA - No More', gender: 'Female', maritalStatus: 'Married' },
  { sno: 108, fullName: 'Yashaswi Rohra', email: 'yashaswirohra@gmail.com', rawPhone: '7507150826', broadcast: 'Y', gender: 'Female' },
  { sno: 109, fullName: 'Darshana Patil', email: 'darshanagopalpatil@gmail.com', rawPhone: '9920472956', pan: '', broadcast: 'N', gender: 'Female' },
  { sno: 110, fixedId: 'CL-2016', fullName: 'Dattaram Govind More', email: 'mr.dattarammore@gmail.com', rawPhone: '9869210996', pan: 'ADCPM8430H', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1976-08-19', rmId: 'EMP-04', kycStatus: 'Documents Requested', accountOpeningStatus: 'Documents Pending' },
  { sno: 111, fixedId: 'CL-2017', fullName: 'Kiran Laxman Bhagade', email: 'kiranbhagade94@gmail.com', rawPhone: '7030226407', pan: 'BRZPB5074Q', broadcast: 'Y', gender: 'Male', dob: '1990-01-25', rmId: 'EMP-07', city: 'Pune' },
  { sno: 112, fixedId: 'CL-2018', fullName: 'Megha Sitaram Gawde', email: 'drmeghag@yahoo.co.in', rawPhone: '9920952920', pan: 'AEMPG0021R', broadcast: 'Y', gender: 'Female', maritalStatus: 'Married', dob: '1987-12-03', rmId: 'EMP-03' },
  { sno: 113, fullName: 'Minal Loke', email: 'meenal.loke@gmail.com', rawPhone: '9892964482', pan: '', broadcast: 'N', gender: 'Female' },
  { sno: 114, fullName: 'Mrunali Hindu Kurane', email: 'mrunali.kurane97@gmail.com', rawPhone: '9987891879', pan: 'DWAPK5730E', broadcast: 'Y', gender: 'Female' },
  { sno: 115, fixedId: 'CL-2013', fullName: 'Ravi Kumar Menon', email: 'ravibhar1986@yahoo.com', rawPhone: '7506460486', pan: 'BBYPM0449M', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married', dob: '1963-03-06', rmId: 'EMP-07', segment: 'HNI', kycStatus: 'Documents Requested' },
  { sno: 116, fullName: 'Unmesh Ramchandra More', email: 'unmeshrmore@gmail.com', rawPhone: '9892763009', pan: 'AALPM5887G', broadcast: 'Y', gender: 'Male', maritalStatus: 'Married' },
  { sno: 117, fullName: 'Vedant Vivek Kubal', email: 'vedantkbl@gmail.com', rawPhone: '9702162662', pan: 'DEGPK6647E', broadcast: 'Y', gender: 'Male' },
  { sno: 118, fullName: 'Vrunda Kamlesh Makwana', email: 'vrundamakwana22@gmail.com', rawPhone: '8149210522', pan: 'IVLPM7731Q', broadcast: 'N', gender: 'Female', maritalStatus: 'Married' },
  { sno: 119, fullName: 'Ashita Naik - Asha Pillai', email: '', rawPhone: '9594362555', broadcast: 'Y', gender: 'Female', notes: 'Combined household/contact listing in PDF row 119.' },
  { sno: 129, fullName: 'Asira Chirmuley', email: '', rawPhone: '8082537770', broadcast: 'NA', profession: 'Psychologist', occupationType: 'Professional', gender: 'Female', notes: 'Listed with profession Psychologist in PDF row 129.' },
];

// All 286 LIC Insurance Policies from PDF Pages 3–9 (Sr No 1..286)
// Tuple: [srNo, rawName, phone, dobMDY, policyNo, fupMDY, docMDY, payMode, planCode, basePremium, sumAssured, maturityMY]
type PolicyTuple = [
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  'Yearly' | 'Half Yearly' | 'Quarterly' | 'Monthly' | 'Single',
  string,
  number,
  number,
  string
];

const LIC_POLICY_ROWS: PolicyTuple[] = [
  [1, 'TANUSH JAYDEEP', '9987730412', '9/21/2004', '938156376', '11/22/2024', '###', 'Yearly', '945-81/15', 47486, 600000, '11-2104'],
  [2, 'TANISI JAYDEEP', '9930013237', '9/30/2000', '938156375', '11/22/2024', '###', 'Yearly', '945-77/15', 47486, 600000, '11-2100'],
  [3, 'RAVI KUMAR MENON', '7506460486', '3/6/1963', '938156062', '10/10/2023', '###', 'Single', '858-2/1', 500000, 0, '10-2025'],
  [4, 'RAVI KUMAR MENON', '7506460486', '3/6/1963', '938155937', '9/25/2023', '9/25/2023', 'Single', '858-2/1', 500000, 0, '09-2025'],
  [5, 'SAUMYA SRIVASTAVA', '8604661144', '3/24/1997', '938133448', '8/8/2025', '8/8/2023', 'Yearly', '945-74/15', 78594, 1000000, '08-2097'],
  [6, 'SHANTANU PRABHAKAR BHIDE', '9867610072', '8/1/1967', '937159635', '4/24/2023', '4/24/2023', 'Single', '858-5/1', 1100000, 0, '04-2028'],
  [7, 'SUWARNA SANTOSH KIVALE', '9372682090', '3/6/1990', '937133981', '12/23/2024', '3/23/2023', 'Monthly', '914-17/17', 2045, 400000, '03-2040'],
  [8, 'SANTOSH ARJUN KIVALE', '8097308437', '6/17/1982', '937133982', '12/23/2024', '3/23/2023', 'Monthly', '914-17/17', 2100, 400000, '03-2040'],
  [9, 'AVADHUT SAKHARAM GAWDE', '9969224204', '12/20/1962', '937133065', '1/11/2023', '1/11/2023', 'Single', '856-10/1', 1449086, 0, '01-2033'],
  [10, 'ROHIT RAVI MENON', '7506460474', '9/8/1992', '936229035', '12/20/2024', '###', 'Yearly', '945-70/15', 78544, 1000000, '12-2092'],
  [11, 'DEEP UNMESH MORE', '9769689071', '', '936228988', '2/14/2023', '###', 'Monthly', '914-21/21', 1003, 250000, '12-2043'],
  [12, 'YUVRAJ PRAFULLACHANDRA PALAV', '7400472343', '', '936228976', '7/13/2023', '###', 'Monthly', '914-21/21', 496, 120000, '12-2043'],
  [13, 'ROHIT RAVI MENON', '7506460474', '', '936228931', '12/9/2022', '12/9/2022', 'Yearly', '945-70/15', 78544, 1000000, '12-2092'],
  [14, 'ROHAN RAVI MENON', '9769488072', '', '936228932', '12/9/2024', '12/9/2022', 'Yearly', '945-74/15', 78594, 1000000, '12-2096'],
  [15, 'KANHAY RAJAN KUBAL', '8454940371', '', '936228769', '11/24/2022', '###', 'Single', '917-10/1', 103565, 140000, '11-2032'],
  [16, 'RAJAN DAJI KUBAL', '9967571463', '', '936228597', '11/4/2022', '11/4/2022', 'Single', '856-10/1', 1449086, 0, '11-2032'],
  [17, 'DHANANJAY DHONDU SHIRKE', '9869226657', '', '929385203', '7/26/2021', '7/26/2021', 'Single', '856-10/1', 1449086, 0, '07-2031'],
  [18, 'KETA ADITYA PENDSE', '9833922736', '', '929366441', '4/7/2025', '4/7/2021', 'Half Yearly', '933-18/15', 7610, 230000, '04-2039'],
  [19, 'KETA ADITYA PENDSE', '9833922736', '', '929366442', '4/7/2025', '4/7/2021', 'Half Yearly', '933-19/16', 6496, 210000, '04-2040'],
  [20, 'KETA ADITYA PENDSE', '9833922736', '', '929366443', '4/7/2025', '4/7/2021', 'Half Yearly', '933-20/17', 6096, 210000, '04-2041'],
  [21, 'KETA ADITYA PENDSE', '9833922736', '', '929366437', '4/7/2025', '4/7/2021', 'Half Yearly', '933-14/11', 14469, 320000, '04-2035'],
  [22, 'KETA ADITYA PENDSE', '9833922736', '', '929366439', '4/7/2025', '4/7/2021', 'Half Yearly', '933-16/13', 10223, 270000, '04-2037'],
  [23, 'KETA ADITYA PENDSE', '9833922736', '', '929366440', '4/7/2025', '4/7/2021', 'Half Yearly', '933-17/14', 8754, 250000, '04-2038'],
  [24, 'KETA ADITYA PENDSE', '9833922736', '', '929366438', '4/7/2025', '4/7/2021', 'Half Yearly', '933-15/12', 12369, 300000, '04-2036'],
  [25, 'KETA ADITYA PENDSE', '9833922736', '', '929366436', '4/7/2025', '4/7/2021', 'Half Yearly', '933-13/10', 17514, 350000, '04-2034'],
  [26, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366548', '4/1/2025', '4/1/2021', 'Half Yearly', '933-21/18', 4564, 160000, '04-2042'],
  [27, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366550', '4/1/2025', '4/1/2021', 'Half Yearly', '933-23/20', 3613, 140000, '04-2044'],
  [28, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366551', '4/1/2025', '4/1/2021', 'Half Yearly', '933-25/22', 2832, 120000, '04-2046'],
  [29, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366552', '4/1/2025', '4/1/2021', 'Half Yearly', '933-24/21', 3203, 130000, '04-2045'],
  [30, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366545', '4/1/2025', '4/1/2021', 'Half Yearly', '933-17/14', 7386, 210000, '04-2038'],
  [31, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366543', '4/1/2025', '4/1/2021', 'Half Yearly', '933-20/17', 5429, 180000, '04-2041'],
  [32, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366547', '4/1/2025', '4/1/2021', 'Half Yearly', '933-19/16', 6097, 190000, '04-2040'],
  [33, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366546', '4/1/2025', '4/1/2021', 'Half Yearly', '933-18/15', 6648, 200000, '04-2039'],
  [34, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366549', '4/1/2025', '4/1/2021', 'Half Yearly', '933-22/19', 4064, 150000, '04-2043'],
  [35, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '929366544', '4/1/2025', '4/1/2021', 'Half Yearly', '933-16/13', 8738, 230000, '04-2037'],
  [36, 'ANITA CYRIL DUNN', '9969237687', '', '928532568', '2/23/2021', '2/23/2021', 'Single', '856-10/1', 500000, 0, '02-2031'],
  [37, 'MADHURA PRAFULLACHANDRA PALAV', '9757068664', '', '928503831', '1/2/2024', '2/2/2021', 'Monthly', '914-35/35', 1094, 500000, '02-2056'],
  [38, 'CHARMAINE CYRIL DUNN', '9819394239', '', '928503046', '12/17/2023', '###', 'Yearly', '914-27/27', 17105, 500000, '12-2047'],
  [39, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334847', '1/24/2025', '7/24/2020', 'Quarterly', '933-16/13', 2005, 100000, '07-2036'],
  [40, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334851', '1/24/2025', '7/24/2020', 'Quarterly', '933-20/17', 1570, 100000, '07-2040'],
  [41, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334852', '1/24/2025', '7/24/2020', 'Quarterly', '933-21/18', 1489, 100000, '07-2041'],
  [42, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334849', '1/24/2025', '7/24/2020', 'Quarterly', '933-18/15', 1771, 100000, '07-2038'],
  [43, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334848', '1/24/2025', '7/24/2020', 'Quarterly', '933-17/14', 1865, 100000, '07-2037'],
  [44, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334846', '1/24/2025', '7/24/2020', 'Quarterly', '933-15/12', 2172, 100000, '07-2035'],
  [45, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334850', '1/24/2025', '7/24/2020', 'Quarterly', '933-19/16', 1664, 100000, '07-2039'],
  [46, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334844', '1/24/2025', '7/24/2020', 'Quarterly', '933-13/10', 2874, 110000, '07-2033'],
  [47, 'ADITYA PRAMOD PENDSE', '9769522736', '', '919334845', '1/24/2025', '7/24/2020', 'Quarterly', '933-14/11', 2370, 100000, '07-2034'],
  [48, 'SAMPADA MALHAR MARGAJ', '', '', '918433594', '1/28/2025', '1/28/2020', 'Yearly', '845-63/15', 98055, 1250000, '01-2083'],
  [49, 'CHETAN JESING RATHOD', '9664158322', '', '918433486', '12/28/2024', '1/28/2020', 'Monthly', '845-76/15', 3365, 500000, '01-2096'],
  [50, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433422', '9/27/2023', '1/27/2020', 'Monthly', '814-29/29', 298, 100000, '01-2049'],
  [51, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433428', '9/27/2023', '1/27/2020', 'Monthly', '814-35/35', 252, 100000, '01-2055'],
  [52, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433419', '9/27/2023', '1/27/2020', 'Monthly', '814-26/26', 333, 100000, '01-2046'],
  [53, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433420', '9/27/2023', '1/27/2020', 'Monthly', '814-27/27', 320, 100000, '01-2047'],
  [54, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433409', '9/27/2023', '1/27/2020', 'Monthly', '814-16/16', 703, 125000, '01-2036'],
  [55, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433421', '9/27/2023', '1/27/2020', 'Monthly', '814-28/28', 309, 100000, '01-2048'],
  [56, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433425', '9/27/2023', '1/27/2020', 'Monthly', '814-32/32', 272, 100000, '01-2052'],
  [57, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433416', '9/27/2023', '1/27/2020', 'Monthly', '814-23/23', 379, 100000, '01-2043'],
  [58, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433427', '9/27/2023', '1/27/2020', 'Monthly', '814-34/34', 258, 100000, '01-2054'],
  [59, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433413', '9/27/2023', '1/27/2020', 'Monthly', '814-20/20', 438, 100000, '01-2040'],
  [60, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433424', '9/27/2023', '1/27/2020', 'Monthly', '814-31/31', 280, 100000, '01-2051'],
  [61, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433408', '9/27/2023', '1/27/2020', 'Monthly', '814-15/15', 845, 140000, '01-2035'],
  [62, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433412', '9/27/2023', '1/27/2020', 'Monthly', '814-19/19', 487, 105000, '01-2039'],
  [63, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433418', '9/27/2023', '1/27/2020', 'Monthly', '814-25/25', 347, 100000, '01-2045'],
  [64, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433423', '9/27/2023', '1/27/2020', 'Monthly', '814-30/30', 288, 100000, '01-2050'],
  [65, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433417', '9/27/2023', '1/27/2020', 'Monthly', '814-24/24', 362, 100000, '01-2044'],
  [66, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433426', '9/27/2023', '1/27/2020', 'Monthly', '814-33/33', 265, 100000, '01-2053'],
  [67, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433410', '9/27/2023', '1/27/2020', 'Monthly', '814-17/17', 630, 120000, '01-2037'],
  [68, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433411', '9/27/2023', '1/27/2020', 'Monthly', '814-18/18', 567, 115000, '01-2038'],
  [69, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433415', '9/27/2023', '1/27/2020', 'Monthly', '814-22/22', 397, 100000, '01-2042'],
  [70, 'PUJA NANDKISHOR PILANKAR', '9773858754', '', '918433414', '9/27/2023', '1/27/2020', 'Monthly', '814-21/21', 416, 100000, '01-2041'],
  [71, 'SUMIT SITARAM RODE', '9870215240', '', '918433138', '1/16/2024', '1/16/2020', 'Yearly', '845-71/15', 32138, 400000, '01-2091'],
  [72, 'MRUNALI HINDU KURANE', '9987891879', '', '916669245', '2/14/2020', '8/14/2019', 'Monthly', '836-16/10', 1444, 200000, '08-2035'],
  [73, 'MAYANK LILADHAR PARAB', '9870000672', '', '914728885', '12/12/2024', '7/12/2019', 'Monthly', '814-16/16', 1358, 250000, '07-2035'],
  [74, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698850', '2/28/2025', '2/28/2019', 'Yearly', '833-16/13', 21330, 280000, '02-2035'],
  [75, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698841', '2/28/2025', '2/28/2019', 'Yearly', '833-25/22', 13676, 260000, '02-2044'],
  [76, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698849', '2/28/2025', '2/28/2019', 'Yearly', '833-17/14', 20373, 280000, '02-2036'],
  [77, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698846', '2/28/2025', '2/28/2019', 'Yearly', '833-20/17', 18056, 280000, '02-2039'],
  [78, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698848', '2/28/2025', '2/28/2019', 'Yearly', '833-18/15', 20197, 280000, '02-2037'],
  [79, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698843', '2/28/2025', '2/28/2019', 'Yearly', '833-23/20', 14685, 260000, '02-2042'],
  [80, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698842', '2/28/2025', '2/28/2019', 'Yearly', '833-24/21', 14139, 260000, '02-2043'],
  [81, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698845', '2/28/2025', '2/28/2019', 'Yearly', '833-21/18', 16591, 270000, '02-2040'],
  [82, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698847', '2/28/2025', '2/28/2019', 'Yearly', '833-19/16', 19058, 280000, '02-2038'],
  [83, 'YOGESH HIRACHAND WARIK', '9820446311', '', '912698844', '2/28/2025', '2/28/2019', 'Yearly', '833-22/19', 15879, 270000, '02-2041'],
  [84, 'MADHAVI ASHOK NARKAR', '9869072180', '', '912672004', '11/28/2018', '###', 'Single', '850-0/1', 1000000, 0, '11-2018'],
  [85, 'OMKAR MAHAVIR GADEKAR', '9665018246', '', '911707564', '9/21/2022', '9/21/2018', 'Monthly', '814-35/35', 684, 300000, '09-2053'],
  [86, 'OMKAR MAHAVIR GADEKAR', '9665018246', '', '911707565', '9/21/2022', '9/21/2018', 'Yearly', '823-35/35', 4350, 2500000, '09-2053'],
  [87, 'CHETAN JESING RATHOD', '9664158322', '', '911679687', '1/5/2025', '9/5/2018', 'Monthly', '814-35/35', 684, 300000, '09-2053'],
  [88, 'CHETAN JESING RATHOD', '9664158322', '', '911679688', '1/5/2025', '9/5/2018', 'Monthly', '815-35/35', 750, 300000, '09-2053'],
  [89, 'KALPESH ASHOK GURAV', '9594623313', '', '911679690', '8/5/2023', '9/5/2018', 'Monthly', '815-35/35', 736, 300000, '09-2053'],
  [90, 'CHETAN JESING RATHOD', '9664158322', '', '911679689', '1/5/2025', '9/5/2018', 'Monthly', '836-25/16', 986, 250000, '09-2043'],
  [91, 'KALPESH ASHOK GURAV', '9594623313', '', '911679691', '10/5/2023', '9/5/2018', 'Monthly', '836-25/16', 787, 200000, '09-2043'],
  [92, 'PRASHANT MANGESH SAWANT', '9969234225', '', '911679680', '10/4/2024', '9/4/2018', 'Monthly', '814-18/18', 992, 200000, '09-2036'],
  [93, 'NILAM SUNIL KADAM', '8879580273', '', '911679681', '5/4/2019', '9/4/2018', 'Monthly', '814-16/16', 1121, 200000, '09-2034'],
  [94, 'SUYOG SUNIL KADAM', '8879580274', '', '911679673', '9/4/2020', '9/4/2018', 'Monthly', '814-25/25', 979, 300000, '09-2043'],
  [95, 'SHANTANU SADASHIV MUNDHE', '8888906033', '', '911679671', '1/4/2025', '9/4/2018', 'Monthly', '815-35/35', 750, 300000, '09-2053'],
  [96, 'SUYOG SUNIL KADAM', '8879580274', '', '911679675', '9/4/2020', '9/4/2018', 'Monthly', '815-35/35', 993, 400000, '09-2053'],
  [97, 'SHANTANU SADASHIV MUNDHE', '8888906033', '', '911679672', '1/4/2025', '9/4/2018', 'Monthly', '836-25/16', 789, 200000, '09-2043'],
  [98, 'SUYOG SUNIL KADAM', '8879580274', '', '911679674', '9/4/2020', '9/4/2018', 'Monthly', '836-25/16', 1182, 300000, '09-2043'],
  [99, 'SANDEEP OMPRAKASH KHARWAR', '8097679763', '', '911679349', '10/14/2018', '8/14/2018', 'Monthly', '814-16/16', 1089, 200000, '08-2034'],
  [100, 'SREJA JAYDEEP', '9967612468', '', '911679069', '1/3/2025', '8/3/2018', 'Monthly', '814-15/15', 2977, 500000, '08-2033'],
  [101, 'SREJA JAYDEEP', '9967612468', '', '911679070', '1/3/2025', '8/3/2018', 'Monthly', '814-16/16', 2773, 500000, '08-2034'],
  [102, 'KAUSTUBH KISHOR MAHADESHWAR', '7666161936', '', '909692839', '12/20/2024', '3/20/2018', 'Monthly', '814-35/35', 452, 200000, '03-2053'],
  [103, 'KETAKI SUDESH SHINDE', '8879707687', '', '909692837', '12/20/2024', '3/20/2018', 'Monthly', '814-35/35', 1106, 500000, '03-2053'],
  [104, 'SITARAM SAKHARAM GAWDE', '7506561618', '', '885973258', '11/28/2017', '###', 'Single', '189-0/1', 200000, 0, '11-2017'],
  [105, 'ARCHANA LILADHAR PARAB', '9820513137', '', '885973244', '11/27/2017', '###', 'Single', '189-0/1', 100000, 0, '11-2017'],
  [106, 'SMITA CHARUDATTA TILAYE', '9869475860', '', '885973247', '11/27/2017', '###', 'Single', '189-0/1', 100000, 0, '11-2017'],
  [107, 'SMITA CHARUDATTA TILAYE', '9869475860', '', '885973248', '11/27/2017', '###', 'Single', '189-0/1', 100000, 0, '11-2017'],
  [108, 'URMILA GOVIND GAWDE', '9920975450', '', '885831997', '11/28/2016', '###', 'Single', '189-0/1', 130000, 0, '11-2016'],
  [109, 'ANANT GANPAT DONGRE', '9969807882', '', '885831925', '11/28/2016', '###', 'Single', '189-0/1', 100000, 0, '11-2016'],
  [110, 'VASANTI ANANT DONGRE', '9819188012', '', '885831630', '11/8/2016', '11/8/2016', 'Single', '189-0/1', 100000, 0, '11-2016'],
  [111, 'HITESH VINOD CHARI', '9702100110', '', '885808140', '2/28/2021', '7/28/2016', 'Monthly', '815-30/30', 321, 100000, '07-2046'],
  [112, 'HITESH VINOD CHARI', '9702100110', '', '885808141', '10/28/2021', '7/28/2016', 'Monthly', '836-25/16', 794, 200000, '07-2041'],
  [113, 'PRATIBHA PRABHAKAR THAKUR', '9920211124', '', '885808059', '7/27/2016', '7/27/2016', 'Single', '189-0/1', 100000, 0, '07-2016'],
  [114, 'GAWDE CHINMAYA SITARAM', '9004197565', '', '885808099', '6/25/2025', '6/25/2016', 'Yearly', '814-25/25', 22496, 600000, '06-2041'],
  [115, 'VYOM MALHAR MARGAJ LA', '9867260506', '', '885028880', '2/13/2024', '2/13/2016', 'Yearly', '834-20/15', 94517, 1500000, '02-2036'],
  [116, 'VIJAY LAXMAN DALVI', '9869997796', '', '885003707', '1/15/2023', '1/15/2016', 'Monthly', '814-12/12', 790, 100000, '01-2028'],
  [117, 'DEEPALI SURESH KUTE', '9769602648', '', '885003524', '12/9/2024', '1/9/2016', 'Monthly', '814-15/15', 602, 100000, '01-2031'],
  [118, 'VISHAL JAGDISH PATIL', '8080834937', '', '885003498', '3/4/2016', '1/4/2016', 'Monthly', '820-20/15', 678, 100000, '01-2036'],
  [119, 'ASHWINI ACHUTH MHAPSEKAR', '9702583874', '', '885003571', '1/4/2025', '1/4/2016', 'Monthly', '821-25/20', 586, 100000, '01-2041'],
  [120, 'KANHAY RAJAN KUBAL', '8454940371', '', '885003103', '12/28/2024', '###', 'Yearly', '814-30/30', 6209, 200000, '12-2045'],
  [121, 'RAJENDRANATH RAMESH GOSAVI', '9920309514', '', '885003407', '1/28/2017', '###', 'Monthly', '814-16/16', 562, 100000, '12-2031'],
  [122, 'MINAL TUSHAR PAWAR', '9892560510', '', '884978814', '12/24/2024', '###', 'Monthly', '814-16/16', 560, 100000, '11-2031'],
  [123, 'GOSAVI RAJENDRANATH RAMESH', '9920309514', '', '884978443', '10/28/2015', '###', 'Monthly', '814-16/16', 562, 100000, '10-2031'],
  [124, 'MOHITE MINAL ANAND', '9892560510', '', '884978442', '10/28/2015', '###', 'Monthly', '814-16/16', 560, 100000, '10-2031'],
  [125, 'WAINGANKAR JAYWANT SURESH', '9920028451', '', '884978444', '12/28/2024', '###', 'Monthly', '814-16/16', 572, 100000, '10-2031'],
  [126, 'SRILATA VIJAY PATIL', '9619270119', '', '884978496', '6/28/2016', '###', 'Monthly', '814-16/16', 560, 100000, '10-2031'],
  [127, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '884954685', '8/25/2025', '8/25/2015', 'Yearly', '814-35/35', 4332, 150000, '08-2050'],
  [128, 'VIGHNESH VIJAY SHENDE', '9930133911', '', '884954659', '8/25/2025', '8/25/2015', 'Yearly', '822-25/25', 5240, 2000000, '08-2040'],
  [129, 'DONGRE DEVKI AMIT LA', '9757090177', '', '884930490', '9/28/2023', '6/28/2015', 'Quarterly', '834-22/17', 1442, 100000, '06-2037'],
  [130, 'AMRUTA APOORV GAWDE', '9900899051', '', '884911931', '5/15/2025', '5/15/2015', 'Yearly', '814-21/21', 23206, 500000, '05-2036'],
  [131, 'AMRUTA APOORV GAWDE', '9900899051', '', '884911930', '5/15/2024', '5/15/2015', 'Yearly', '823-20/20', 9090, 4500000, '05-2035'],
  [132, 'APOORV GAJANAN GAWDE', '9880301996', '', '884911267', '3/28/2022', '3/28/2015', 'Yearly', '814-21/21', 23206, 500000, '03-2036'],
  [133, 'APOORV GAJANAN GAWDE', '9880301996', '', '884911266', '3/28/2024', '3/28/2015', 'Yearly', '823-20/20', 9090, 4500000, '03-2035'],
  [134, 'AKSHATA RAMESH KUBAL', '', '', '884865674', '2/24/2025', '2/24/2015', 'Yearly', '814-30/30', 15390, 500000, '02-2045'],
  [135, 'SIDDHESH BALKRISHNA GADE', '9969779793', '', '884887331', '2/23/2018', '2/23/2015', 'Yearly', '814-30/30', 3407, 100000, '02-2045'],
  [136, 'SIDDHESH BALKRISHNA GADE', '9969779793', '', '884887338', '2/23/2020', '2/23/2015', 'Yearly', '814-35/35', 12376, 445000, '02-2050'],
  [137, 'SIDDHESH BALKRISHNA GADE', '9969779793', '', '884887332', '2/23/2021', '2/23/2015', 'Yearly', '814-31/31', 3309, 100000, '02-2046'],
  [138, 'SIDDHESH BALKRISHNA GADE', '9969779793', '', '884887334', '2/23/2020', '2/23/2015', 'Yearly', '814-33/33', 3133, 100000, '02-2048'],
  [139, 'SIDDHESH BALKRISHNA GADE', '9969779793', '', '884887333', '2/23/2020', '2/23/2015', 'Yearly', '814-32/32', 3216, 100000, '02-2047'],
  [140, 'SIDDHESH BALKRISHNA GADE', '9969779793', '', '884887335', '2/23/2020', '2/23/2015', 'Yearly', '814-34/34', 3055, 100000, '02-2049'],
  [141, 'GANESH BALKRISHNA GADE', '9773965640', '', '884846234', '2/2/2025', '2/2/2015', 'Yearly', '814-30/30', 15537, 500000, '02-2045'],
  [142, 'PRAFUL VIJAY MORE', '', '', '884271855', '11/28/2025', '###', 'Yearly', '14-16/16', 24917, 400000, '11-2029'],
  [143, 'DEEP UNMESH MORE', '9769689071', '', '884271856', '11/28/2025', '###', 'Yearly', '14-15/15', 3447, 50000, '11-2028'],
  [144, 'SWARANGI HARSHAD PARAB LA', '9167961302', '', '884271860', '11/28/2024', '###', 'Quarterly', '102-20/20', 672, 50000, '11-2033'],
  [145, 'SWARANGI HARSHAD PARAB LA', '9167961302', '', '884271862', '11/28/2024', '###', 'Quarterly', '185-25/20', 1255, 100000, '11-2038'],
  [146, 'SWARANGI HARSHAD PARAB LA', '9167961302', '', '884271861', '11/28/2024', '###', 'Quarterly', '184-21/16', 3475, 215000, '11-2034'],
  [147, 'VEDANT VIVEK KUBAL', '9702162662', '', '884271722', '11/25/2025', '###', 'Yearly', '14-15/15', 13380, 200000, '11-2028'],
  [148, 'BHUSHAN VISHNU THAKUR', '8454842131', '', '884271717', '11/25/2025', '###', 'Yearly', '14-35/35', 10600, 400000, '11-2048'],
  [149, 'SHARVARI GOVIND MODAK', '', '', '884271721', '11/25/2025', '###', 'Yearly', '178-72/72', 44298, 0, '11-2085'],
  [150, 'SIDDHESH SHREENIWAS SAWANT', '9819445612', '', '884271718', '5/25/2025', '###', 'Half Yearly', '14-30/30', 6459, 400000, '11-2043'],
  [151, 'CHARUSHEELA VIVEK KUBAL', '', '', '884268581', '9/24/2025', '9/24/2013', 'Yearly', '165-15/15', 24020, 0, '09-2028'],
  [152, 'IRAVATI ARUN HIRVE', '', '', '884268579', '9/24/2013', '9/24/2013', 'Yearly', '165-18/18', 24020, 500000, '09-2031'],
  [153, 'AMEY SHANKAR NANDOSKAR', '', '', '884268580', '9/24/2013', '9/24/2013', 'Yearly', '165-35/35', 18015, 375000, '09-2048'],
  [154, 'DEVKI AMIT DONGRE LA', '', '', '884266445', '7/22/2013', '7/22/2013', 'Single', '102-21/1', 25957, 50000, '07-2034'],
  [155, 'DR ARCHANA LILADHAR PARAB', '9820513137', '', '884265989', '12/27/2024', '6/27/2013', 'Monthly', '178-57/15', 9100, 1500000, '06-2028'],
  [156, 'AISHWARYA VINOD JAIN', '', '', '884259927', '11/20/2025', '###', 'Yearly', '165-35/35', 60050, 0, '11-2047'],
  [157, 'DEVKI AMIT DONGRE. LA', '', '', '884258793', '10/10/2012', '###', 'Single', '102-19/1', 27820, 50000, '10-2031'],
  [158, 'PRAJAKTA CHARUDATTA TILAYE', '9987144682', '', '884258707', '9/5/2025', '9/5/2012', 'Yearly', '14-15/15', 33523, 500000, '09-2027'],
  [159, 'SONAM DILIP JAIN', '9833840695', '', '884259918', '9/3/2025', '9/3/2012', 'Yearly', '165-35/35', 60050, 1250000, '09-2047'],
  [160, 'ADITI VINOD JAIN. LA', '', '', '884257897', '9/3/2012', '9/3/2012', 'Yearly', '159-17/9', 57302, 400000, '09-2029'],
  [161, 'AKSHAY MAHAVIR JAIN', '', '', '884258359', '9/3/2012', '9/3/2012', 'Yearly', '165-35/35', 60050, 1250000, '09-2047'],
  [162, 'YOHAAN AVINASH PEREIRA. LA', '', '', '884256808', '7/23/2012', '7/23/2012', 'Single', '159-25/1', 114623, 150000, '07-2037'],
  [163, 'YETIN DHANANJAY SHIRKE', '', '', '884255577', '5/21/2012', '5/21/2012', 'Yearly', '178-79/10', 21334, 200000, '05-2022'],
  [164, 'YETIN DHANANJAY SHIRKE', '', '', '884254969', '4/21/2012', '4/21/2012', 'Yearly', '178-79/10', 21334, 200000, '04-2022'],
  [165, 'YETIN DHANANJAY SHIRKE', '', '', '884253150', '3/21/2012', '3/21/2012', 'Yearly', '178-79/10', 21334, 200000, '03-2022'],
  [166, 'VYOM MALHAR MARGAJ. LA', '', '', '884252483', '2/28/2012', '2/28/2012', 'Quarterly', '102-21/21', 1325, 115000, '02-2033'],
  [167, 'VYOM MALHAR MARGAJ. LA', '', '', '884252484', '2/28/2012', '2/28/2012', 'Quarterly', '184-22/17', 13518, 970000, '02-2034'],
  [168, 'VYOM MALHAR MARGAJ', '', '', '884252485', '2/28/2012', '2/28/2012', 'Quarterly', '185-26/21', 2063, 185000, '02-2038'],
  [169, 'YETIN DHANANJAY SHIRKE', '', '', '884251784', '2/21/2012', '2/21/2012', 'Yearly', '178-79/10', 21334, 200000, '02-2022'],
  [170, 'AMRUTA APOORV GAWDE', '', '', '884251307', '2/8/2012', '2/8/2012', 'Yearly', '14-22/22', 2709, 60000, '02-2034'],
  [171, 'AMRUTA APOORV GAWDE', '', '', '884251309', '2/8/2012', '2/8/2012', 'Yearly', '14-26/26', 12605, 340000, '02-2038'],
  [172, 'AMRUTA APOORV GAWDE', '', '', '884251312', '2/8/2012', '2/8/2012', 'Yearly', '14-36/36', 5228, 190000, '02-2048'],
  [173, 'AMRUTA APOORV GAWDE', '', '', '884251308', '2/8/2012', '2/8/2012', 'Yearly', '14-22/22', 9493, 215000, '02-2034'],
  [174, 'YETIN DHANANJAY SHIRKE', '', '', '884251007', '1/21/2012', '1/21/2012', 'Yearly', '178-79/10', 21334, 200000, '01-2022'],
  [175, 'YETIN DHANANJAY SHIRKE', '', '', '884250740', '12/21/2011', '###', 'Yearly', '178-79/10', 21334, 200000, '12-2021'],
  [176, 'DEVKI AMIT DONGRE. LA', '', '', '883589252', '12/5/2011', '12/5/2011', 'Monthly', '102-20/20', 420, 100000, '12-2031'],
  [177, 'HEMANT NARAYAN PRABHU', '9967585770', '', '883589167', '1/3/2025', '12/3/2011', 'Monthly', '14-15/15', 640, 100000, '12-2026'],
  [178, 'VIGHNESH YASHWANT PRABHU. LA', '9167306945', '', '883589166', '1/3/2025', '12/3/2011', 'Monthly', '14-15/15', 575, 100000, '12-2026'],
  [179, 'PAURAS RAJAN KUBAL', '9967571463', '', '883589064', '11/28/2025', '###', 'Yearly', '14-30/30', 3157, 100000, '11-2041'],
  [180, 'RAJAN MANOHAR KHANOLKAR', '9619577784', '', '883589146', '11/28/2025', '###', 'Yearly', '14-15/15', 7382, 100000, '11-2026'],
  [181, 'SHAILESH VINAYAK DESHPANDE', '9821263353', '', '883589152', '11/28/2024', '###', 'Yearly', '14-15/15', 7382, 100000, '11-2026'],
  [182, 'JUI YASHWANT PRABHU', '', '', '883589153', '11/28/2011', '###', 'Yearly', '14-30/30', 3138, 100000, '11-2041'],
  [183, 'YETIN DHANANJAY SHIRKE', '', '', '883588864', '11/21/2011', '###', 'Yearly', '178-79/10', 21334, 200000, '11-2021'],
  [184, 'YETIN DHANANJAY SHIRKE', '', '', '883588259', '10/21/2011', '###', 'Yearly', '178-79/10', 21334, 200000, '10-2021'],
  [185, 'YETIN DHANANJAY SHIRKE', '', '', '883587677', '9/21/2011', '9/21/2011', 'Yearly', '178-79/10', 21334, 200000, '09-2021'],
  [186, 'YETIN DHANANJAY SHIRKE', '', '', '883587065', '8/21/2011', '8/21/2011', 'Yearly', '178-80/10', 21334, 200000, '08-2021'],
  [187, 'YETIN DHANANJAY SHIRKE', '', '', '883586449', '7/21/2011', '7/21/2011', 'Yearly', '178-80/10', 21334, 200000, '07-2021'],
  [188, 'YETIN DHANANJAY SHIRKE', '', '', '883586432', '6/21/2011', '6/21/2011', 'Yearly', '178-80/10', 21334, 200000, '06-2021'],
  [189, 'HEMANT SURESH AROLKAR', '', '', '883585243', '5/24/2011', '5/24/2011', 'Monthly', '804-10/5', 2500, 300000, '05-2021'],
  [190, 'PRIYANKA ATUL KETKAR', '', '', '883585177', '5/23/2011', '5/23/2011', 'Yearly', '804-10/5', 30000, 300000, '05-2021'],
  [191, 'AVINASH DARRYL PEREIRA', '', '', '883586079', '5/20/2011', '5/20/2011', 'Yearly', '190-25/25', 39700, 10000000, '05-2036'],
  [192, 'MANOJKUMAR PRABHAKAR THAKUR', '', '', '883584463', '4/15/2011', '4/15/2011', 'Yearly', '190-17/17', 59000, 10000000, '04-2028'],
  [193, 'REGINA BORGES', '9820796215', '', '883579083', '11/15/2025', '###', 'Yearly', '190-25/25', 19850, 5000000, '11-2035'],
  [194, 'REGINA BORGES', '', '', '883579084', '11/15/2010', '###', 'Monthly', '165-35/35', 2042, 500000, '11-2045'],
  [195, 'SIDDHI SADANAND SATAVASE', '', '', '883578986', '10/25/2010', '###', 'Yearly', '165-35/35', 12010, 250000, '10-2045'],
  [196, 'SUREKHA BALKRISHNA GADE', '', '', '883577554', '8/31/2010', '8/31/2010', 'Single', '191-20/1', 30000, 0, '08-2030'],
  [197, 'CYBIL ROBERT ISAAC', '', '', '883577553', '8/31/2010', '8/31/2010', 'Single', '191-20/1', 30000, 0, '08-2030'],
  [198, 'FRANCIS XAVIER CALDEIRO', '', '', '883577546', '8/31/2010', '8/31/2010', 'Single', '191-20/1', 50000, 0, '08-2030'],
  [199, 'SMITA CHARUDATTA TILAYE', '', '', '883577555', '8/31/2010', '8/31/2010', 'Single', '191-20/1', 40000, 0, '08-2030'],
  [200, 'AVADHUT S GAWDE', '', '', '883576268', '5/7/2010', '5/7/2010', 'Half Yearly', '164-13/13', 5862, 1200000, '05-2023'],
  [201, 'NEHA SHIVDAS JADHAV. LA', '', '', '883573013', '3/31/2010', '3/31/2010', 'Single', '801-8/1', 40000, 60000, '03-2018'],
  [202, 'SHIJA GOPINATH NAIR', '', '', '883573397', '3/31/2010', '3/31/2010', 'Monthly', '801-8/3', 2000, 125000, '03-2018'],
  [203, 'KETAKI SUDESH SHINDE. LA', '', '', '883573683', '3/31/2010', '3/31/2010', 'Monthly', '801-8/3', 2000, 125000, '03-2018'],
  [204, 'LAJWANTI R GATKULE', '', '', '883573217', '3/31/2010', '3/31/2010', 'Monthly', '801-8/3', 2000, 120000, '03-2018'],
  [205, 'HEMANT SURESH AROLKAR', '', '', '883573009', '3/31/2010', '3/31/2010', 'Yearly', '801-8/3', 25000, 125000, '03-2018'],
  [206, 'MEGHA SITARAM GAWDE', '', '', '883573120', '3/31/2010', '3/31/2010', 'Monthly', '801-8/3', 2000, 120000, '03-2018'],
  [207, 'SAYALI SHIVDAS JADHAV. LA', '', '', '883573020', '3/31/2010', '3/31/2010', 'Single', '801-8/1', 40000, 60000, '03-2018'],
  [208, 'NUTAN DATTARAM DHURI', '', '', '883573401', '3/31/2010', '3/31/2010', 'Quarterly', '801-8/3', 6000, 125000, '03-2018'],
  [209, 'MAYURI AMOL PARAB. LA', '', '', '883572900', '3/30/2010', '3/30/2010', 'Yearly', '801-8/3', 25000, 125000, '03-2018'],
  [210, 'PRAJAKTA CHARUDATA TILAYE', '', '', '883572889', '3/30/2010', '3/30/2010', 'Yearly', '801-8/3', 30000, 150000, '03-2018'],
  [211, 'TANVI SHANTANU BHIDE. LA', '', '', '883572745', '3/29/2010', '3/29/2010', 'Yearly', '801-8/3', 60000, 300000, '03-2018'],
  [212, 'DILIP TUKARAM JAGTAP', '', '', '883573932', '3/28/2010', '3/28/2010', 'Monthly', '165-25/25', 2042, 500000, '03-2035'],
  [213, 'NISHA GOPINATHAN NAIR', '', '', '883573883', '3/28/2010', '3/28/2010', 'Monthly', '165-35/35', 1021, 250000, '03-2045'],
  [214, 'DR.VISHRABDHA C MARGAJ', '', '', '883572680', '3/27/2010', '3/27/2010', 'Monthly', '801-8/3', 2000, 120000, '03-2018'],
  [215, 'KUBAL VAISHALI RAMESH', '', '', '883572389', '3/22/2010', '3/22/2010', 'Monthly', '801-8/3', 2000, 125000, '03-2018'],
  [216, 'PAURAS RAJAN KUBAL', '', '', '883572357', '3/22/2010', '3/22/2010', 'Yearly', '801-8/3', 30000, 150000, '03-2018'],
  [217, 'KANHAY R KUBAL', '', '', '883572352', '3/22/2010', '3/22/2010', 'Yearly', '801-8/3', 30000, 150000, '03-2018'],
  [218, 'VEDANT V KUBAL LA', '', '', '883572388', '3/22/2010', '3/22/2010', 'Single', '801-8/1', 50000, 75000, '03-2018'],
  [219, 'SHARDUL AVADHUT GAWDE LA', '', '', '883572169', '3/18/2010', '3/18/2010', 'Yearly', '801-8/3', 25000, 125000, '03-2018'],
  [220, 'OMKAR ATUL KETKAR LA', '', '', '883572174', '3/18/2010', '3/18/2010', 'Half Yearly', '801-8/3', 12000, 120000, '03-2018'],
  [221, 'MADHURA PRAFULLCHANDRA PALAV LA', '', '', '883572177', '3/18/2010', '3/18/2010', 'Single', '801-8/1', 50000, 75000, '03-2018'],
  [222, 'AVINASH D PEREIRA', '', '', '883572178', '3/18/2010', '3/18/2010', 'Yearly', '801-8/3', 100000, 500000, '03-2018'],
  [223, 'PRANIKET MANGESH RASAM', '8422935574', '', '883571085', '12/23/2024', '2/23/2010', 'Monthly', '165-35/35', 1021, 250000, '02-2045'],
  [224, 'GANESH BALKRISNA GADE', '9773965640', '', '883570638', '2/10/2025', '2/10/2010', 'Yearly', '165-35/35', 6005, 125000, '02-2045'],
  [225, 'BELA LUIS D SOUZA', '', '', '883570516', '1/25/2025', '1/25/2010', 'Yearly', '165-23/23', 25912, 500000, '01-2033'],
  [226, 'MINAL MANGESH RASAM', '8422935574', '', '883569857', '12/15/2024', '1/15/2010', 'Monthly', '165-24/24', 408, 100000, '01-2034'],
  [227, 'VISHAKHA VISHWANATH BHEGDE', '', '', '883568277', '12/4/2009', '12/4/2009', 'Monthly', '165-35/35', 1021, 250000, '12-2044'],
  [228, 'SHEELA ASHOK RAUT', '9969224297', '', '883568658', '11/26/2025', '###', 'Yearly', '165-20/20', 24020, 500000, '11-2029'],
  [229, 'VAIBHAV VISHNUDAS TOTALA', '', '', '883567731', '11/17/2009', '###', 'Monthly', '165-35/35', 510, 125000, '11-2044'],
  [230, 'DEEPTI SINGH', '', '', '883568090', '11/13/2009', '###', 'Yearly', '165-35/35', 60050, 1250000, '11-2044'],
  [231, 'SHAMITA SANTOSH SHINDE', '', '', '883567322', '10/28/2009', '###', 'Monthly', '165-30/30', 510, 125000, '10-2039'],
  [232, 'HEMANT BACCHU GAWDE', '', '', '883567131', '10/26/2025', '###', 'Yearly', '165-30/30', 6005, 0, '10-2039'],
  [233, 'SUGANDHA UNMESH MORE', '', '', '883566749', '10/8/2009', '10/8/2009', 'Monthly', '165-20/20', 1021, 250000, '10-2029'],
  [234, 'ANANT GANPAT DONGRE', '', '', '883566162', '9/14/2009', '9/14/2009', 'Single', '178-91/1', 54800, 100000, '09-2010'],
  [235, 'ABHIJIT HALDER', '9867510388', '', '883566093', '8/25/2025', '8/25/2009', 'Yearly', '165-21/21', 57396, 750000, '08-2030'],
  [236, 'ARCHANA SHETTY', '', '', '883565341', '8/7/2009', '8/7/2009', 'Monthly', '178-58/15', 1186, 200000, '08-2024'],
  [237, 'SHIJA GOPINATH NAIR', '', '', '883564760', '12/14/2024', '7/14/2009', 'Monthly', '165-35/35', 1021, 0, '07-2044'],
  [238, 'DINESH ANANT CHOURASIYA', '9969298499', '', '883563713', '5/7/2025', '5/7/2009', 'Half Yearly', '165-25/25', 9704, 400000, '05-2034'],
  [239, 'AMIT ANANT DONGRE', '', '', '883563527', '5/7/2009', '5/7/2009', 'Monthly', '165-25/25', 1021, 250000, '05-2034'],
  [240, 'SURESH CHINTU PANCHAL', '9969304123', '', '883563051', '4/15/2025', '4/15/2009', 'Yearly', '165-19/19', 12010, 250000, '04-2028'],
  [241, 'NANDKUMAR RANGNATH GILKE', '9920479991', '', '883562195', '12/28/2024', '3/28/2009', 'Monthly', '165-23/23', 6125, 1500000, '03-2032'],
  [242, 'MEGHA SITARAM GAWDE', '9920952920', '', '883562022', '12/28/2024', '3/28/2009', 'Monthly', '165-26/26', 2042, 500000, '03-2035'],
  [243, 'SUPRIYA SUDESH SHINDE', '', '', '883562016', '3/28/2009', '3/28/2009', 'Monthly', '165-31/31', 3062, 750000, '03-2040'],
  [244, 'ARATI NARAYAN MANTRI', '', '', '883562213', '3/28/2009', '3/28/2009', 'Monthly', '165-25/25', 1318, 300000, '03-2034'],
  [245, 'GAYATRI SUDHIR RAOKADNUR', '9969236889', '', '883560352', '12/14/2024', '2/14/2009', 'Monthly', '165-20/20', 2042, 500000, '02-2029'],
  [246, 'A SEETHALAXSHMI', '', '', '882852261', '1/21/2009', '1/21/2009', 'Single', '195-10/1', 49950, 300000, '01-2019'],
  [247, 'MISS.AASHNA BALKRISHNA SHETTY LA', '', '', '882852122', '1/20/2009', '1/20/2009', 'Single', '195-10/1', 24697, 150000, '01-2019'],
  [248, 'SARMALKAR NIRMALA RAVIKIRAN', '', '', '882853188', '1/20/2009', '1/20/2009', 'Single', '195-10/1', 102888, 480000, '01-2019'],
  [249, 'SNEHA HEMANT AROLKAR', '', '', '882851786', '1/15/2009', '1/15/2009', 'Single', '195-10/1', 25192, 150000, '01-2019'],
  [250, 'SUDHIR RAMDAS RAOKADNUR', '', '', '882851833', '1/15/2009', '1/15/2009', 'Single', '195-10/1', 50145, 300000, '01-2019'],
  [251, 'ARTI HARESH MIRANI', '', '', '882852808', '1/15/2009', '1/15/2009', 'Single', '195-10/1', 49860, 300000, '01-2019'],
  [252, 'JYOTI EKNATH SANKHE', '', '', '882851538', '1/12/2009', '1/12/2009', 'Single', '195-10/1', 49950, 300000, '01-2019'],
  [253, 'GATKULE KAVITA RUDRAPPA', '', '', '882851516', '1/10/2009', '1/10/2009', 'Single', '195-10/1', 48705, 300000, '01-2019'],
  [254, 'GAWDE MEGHA SITARAM', '', '', '882852012', '1/7/2009', '1/7/2009', 'Single', '195-10/1', 50145, 300000, '01-2019'],
  [255, 'RISHABH SHARAT SARANGI. LA', '', '', '882851245', '12/28/2008', '###', 'Yearly', '165-35/35', 47040, 1000000, '12-2043'],
  [256, 'SARANGI MANILA SHARAT. LA', '', '', '883560899', '12/28/2008', '###', 'Yearly', '165-35/35', 48040, 1000000, '12-2043'],
  [257, 'ARATI DINESH ULLAL', '', '', '882851019', '12/27/2008', '###', 'Single', '195-10/1', 48795, 300000, '12-2018'],
  [258, 'MARGAJ VISHRABDHA CHANDRAKANT', '', '', '882850724', '12/18/2008', '###', 'Single', '195-10/1', 96990, 600000, '12-2018'],
  [259, 'PEREIRA SUCHETA AVINASH', '', '', '882850671', '12/17/2008', '###', 'Single', '195-10/1', 194700, 1200000, '12-2018'],
  [260, 'MOHANTY SANGITA', '', '', '882850460', '12/11/2008', '###', 'Monthly', '165-25/25', 1065, 250000, '12-2033'],
  [261, 'MINAL MAHADEO MARGAJ', '9867783063', '', '882850178', '12/28/2024', '###', 'Monthly', '165-30/30', 2042, 500000, '11-2038'],
  [262, 'PARAB AMOL MADHUKAR', '9987597818', '', '882848634', '10/10/2025', '###', 'Yearly', '165-20/20', 12010, 250000, '10-2028'],
  [263, 'VRUSHALI VIJAY SHINDE. LA', '', '', '882848004', '9/19/2008', '9/19/2008', 'Monthly', '165-29/29', 1000, 250000, '09-2037'],
  [264, 'SHINDE VIJAY BHIKAJI', '', '', '882847987', '9/19/2008', '9/19/2008', 'Monthly', '165-23/23', 1021, 250000, '09-2031'],
  [265, 'KUBAL RAJAN DAJI', '', '', '882849612', '9/15/2024', '9/15/2008', 'Yearly', '165-22/22', 52218, 0, '09-2030'],
  [266, 'DEEPTI BHUSHAN GAWDE', '', '', '882847551', '8/21/2008', '8/21/2008', 'Yearly', '165-35/35', 48040, 1000000, '08-2043'],
  [267, 'KUBAL VAISHALI RAMESH', '9619645270', '', '882846830', '1/6/2025', '8/6/2008', 'Monthly', '165-35/35', 510, 125000, '08-2043'],
  [268, 'SAWANT ARVIND KASHINATH', '9967237020', '', '882846828', '1/6/2025', '8/6/2008', 'Monthly', '165-20/20', 510, 125000, '08-2028'],
  [269, 'SMITA PRAKASH MANJREKAR', '', '', '882846055', '7/7/2025', '7/7/2008', 'Yearly', '165-18/18', 12010, 250000, '07-2026'],
  [270, 'VASUDHA VIVEKANAND SAKHARKAR', '', '', '882848196', '7/7/2008', '7/7/2008', 'Yearly', '165-16/16', 50341, 1000000, '07-2024'],
  [271, 'ATUL GOPAL KETKAR', '9821083053', '', '882844813', '12/26/2024', '4/26/2008', 'Monthly', '165-20/20', 1021, 250000, '04-2028'],
  [272, 'SUYASH SUDHIR PATWARDHAN', '', '', '882844158', '3/28/2008', '3/28/2008', 'Half Yearly', '164-15/15', 680, 500000, '03-2023'],
  [273, 'KATTE SAVITA VASANT', '9870712683', '', '882842910', '12/12/2024', '3/12/2008', 'Monthly', '165-25/25', 510, 125000, '03-2033'],
  [274, 'KONKRE SHUBHANGI SUBHASH', '', '', '882843400', '2/28/2008', '2/28/2008', 'Yearly', '165-20/20', 7206, 150000, '02-2028'],
  [275, 'VIDYA UMESH GAWAND', '', '', '882842512', '12/27/2024', '2/27/2008', 'Monthly', '165-20/20', 2042, 0, '02-2028'],
  [276, 'SHETTY ARCHANA BALKRISHNA', '', '', '882842422', '2/22/2008', '2/22/2008', 'Monthly', '165-20/20', 1021, 250000, '02-2028'],
  [277, 'KETKAR VARSHA DHANANJAY', '', '', '882843926', '2/13/2008', '2/13/2008', 'Half Yearly', '165-15/15', 60650, 2500000, '02-2023'],
  [278, 'S VIVEKANANDHAN', '9920493060', '', '882842026', '2/5/2025', '2/5/2008', 'Yearly', '179-20/20', 17795, 500000, '02-2028'],
  [279, 'PALAV PRAFULLACHANDRA VINAYAK', '', '', '882841733', '1/24/2008', '1/24/2008', 'Half Yearly', '165-16/16', 6065, 250000, '01-2024'],
  [280, 'SHANTANU PRABHAKAR BHIDE', '9867610072', '', '882841693', '1/22/2025', '1/22/2008', 'Yearly', '165-20/20', 48040, 1000000, '01-2028'],
  [281, 'SNEHA HEMANT AROLKAR', '9869460794', '', '882841692', '1/22/2025', '1/22/2008', 'Yearly', '165-20/20', 12010, 250000, '01-2028'],
  [282, 'GATKULE LAJWANTI RUDRAPPA', '9969536600', '', '882841951', '1/12/2025', '1/12/2008', 'Half Yearly', '165-20/20', 7618, 250000, '01-2028'],
  [283, 'KAVITA MILIND KOTHAVALE.', '', '', '882841502', '12/28/2024', '###', 'Yearly', '14-22/22', 8792, 0, '12-2029'],
  [284, 'MANGESH MADHUKAR PATIL', '9869442194', '', '882841053', '12/27/2024', '###', 'Yearly', '165-20/20', 6005, 125000, '12-2027'],
  [285, 'PALAV PRAFULLACHANDRA VINAYAK', '', '', '882840895', '12/15/2007', '###', 'Half Yearly', '188-15/3', 12000, 180000, '12-2022'],
  [286, 'VAISHALI RAMESH KUBAL', '9619645270', '', '882840786', '12/10/2024', '###', 'Yearly', '179-20/20', 6942, 200000, '12-2027'],
];

const LIC_PLAN_NAMES: Record<string, string> = {
  '14': 'LIC Endowment Assurance',
  '102': 'LIC Jeevan Kishore',
  '159': 'LIC Komal Jeevan',
  '164': 'LIC Anmol Jeevan I',
  '165': 'LIC Jeevan Saral',
  '178': 'LIC Jeevan Tarang',
  '179': 'LIC New Bima Gold',
  '184': 'LIC Child Career Plan',
  '185': 'LIC Child Future Plan',
  '188': 'LIC Jeevan Nivesh',
  '189': 'LIC Jeevan Akshay VI',
  '190': 'LIC Amulya Jeevan I',
  '191': 'LIC Market Plus I',
  '195': 'LIC Jeevan Aastha',
  '801': 'LIC Wealth Plus',
  '804': 'LIC Jeevan Vriddhi / Samridhi Plus',
  '814': 'LIC New Endowment Plan',
  '815': 'LIC New Jeevan Anand',
  '820': 'LIC New Money Back (20 Yr)',
  '821': 'LIC New Money Back (25 Yr)',
  '822': 'LIC Anmol Jeevan II',
  '823': 'LIC Amulya Jeevan II',
  '833': 'LIC Jeevan Lakshya',
  '834': 'LIC Jeevan Tarun',
  '836': 'LIC Jeevan Labh',
  '845': 'LIC Jeevan Umang',
  '850': 'LIC Jeevan Shanti',
  '856': 'LIC Jeevan Shanti',
  '858': 'LIC New Jeevan Shanti',
  '914': 'LIC New Endowment Plan',
  '917': 'LIC Single Premium Endowment',
  '933': 'LIC Jeevan Lakshya',
  '945': 'LIC Jeevan Umang',
};

function formatPhoneIN(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  if (digits.length > 0) return digits;
  return '';
}

function parseMDYToISO(mdy: string): string {
  if (!mdy || mdy === '###') return '';
  const parts = mdy.split('/').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const [m, d, y] = parts;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseMMYYYYToISO(my: string): string {
  if (!my || !/^\d{2}-\d{4}$/.test(my)) return '';
  const [m, y] = my.split('-');
  return `${y}-${m}-01`;
}

function toTitleCase(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (!word) return '';
      if (word.toUpperCase() === 'DR.' || word.toUpperCase() === 'DR') return 'Dr.';
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function normalizeNameTokens(rawName: string): string[] {
  let clean = rawName
    .toUpperCase()
    .replace(/\bDR\./g, ' ')
    .replace(/\bMISS\./g, ' ')
    .replace(/\bLA\b/g, ' ')
    .replace(/[.,()\-]/g, ' ')
    .trim();
  clean = clean.replace(/\bPRAFULLACHADRA\b/g, 'PRAFULLACHANDRA');
  clean = clean.replace(/\bBALKRISNA\b/g, 'BALKRISHNA');
  clean = clean.replace(/\bCHARUDATA\b/g, 'CHARUDATTA');
  return clean.split(/\s+/).filter((t) => t.length > 1);
}

// Explicit aliases from policy sheet variants -> canonical full name in Client Master
const POLICY_NAME_ALIASES: Record<string, string> = {
  'APURV': 'Apoorv Gajanan Gawde',
  'APOORV GAJANAN GAWDE': 'Apoorv Gajanan Gawde',
  'VIGHNESH VIJAY SHENDE': 'Vighnesh Vijay Shende',
  'GAWDE CHINMAYA SITARAM': 'Chinmaya Sitaram Gawde',
  'RAJENDRANATH RAMESH GOSAVI': 'Rajendranath R Gosavi',
  'GOSAVI RAJENDRANATH RAMESH': 'Rajendranath R Gosavi',
  'MINAL TUSHAR PAWAR': 'Minal Mohite',
  'MOHITE MINAL ANAND': 'Minal Mohite',
  'WAINGANKAR JAYWANT SURESH': 'Jaywant Suresh Waingankar',
  'DONGRE DEVKI AMIT': 'Devki Amit Dongre',
  'DEVKI AMIT DONGRE': 'Devki Amit Dongre',
  'AKSHATA RAMESH KUBAL': 'Akshata Kubal',
  'DR ARCHANA LILADHAR PARAB': 'Archana Liladhar Parab',
  'PRAJAKTA CHARUDATTA TILAYE': 'Prajakta C Tilaye',
  'PRAJAKTA CHARUDATA TILAYE': 'Prajakta C Tilaye',
  'AVADHUT S GAWDE': 'Avadhut Sakharam Gawde',
  'KETAKI SUDESH SHINDE': 'Ketaki Sudesh Shinde',
  'LAJWANTI R GATKULE': 'Lajwanti Rudrappa Gatkule',
  'GATKULE LAJWANTI RUDRAPPA': 'Lajwanti Rudrappa Gatkule',
  'DR VISHRABDHA C MARGAJ': 'Vishrabdha Chandrakant Margaj',
  'MARGAJ VISHRABDHA CHANDRAKANT': 'Vishrabdha Chandrakant Margaj',
  'KUBAL VAISHALI RAMESH': 'Vaishali Ramesh Kubal',
  'KANHAY R KUBAL': 'Kanhay Rajan Kubal',
  'VEDANT V KUBAL': 'Vedant Vivek Kubal',
  'AVINASH D PEREIRA': 'Avinash Darryl Pereira',
  'GANESH BALKRISNA GADE': 'Ganesh Balkrishna Gade',
  'GAWDE MEGHA SITARAM': 'Megha Sitaram Gawde',
  'SARMALKAR NIRMALA RAVIKIRAN': 'Nirmala Ravikiran Sarmalkar',
  'GATKULE KAVITA RUDRAPPA': 'Kavita Rudrappa Gatkule',
  'RISHABH SHARAT SARANGI': 'Rishabh Sharat Sarangi',
  'SARANGI MANILA SHARAT': 'Manila Sharat Sarangi',
  'PEREIRA SUCHETA AVINASH': 'Sucheta Avinash Pereira',
  'MOHANTY SANGITA': 'Sangita Mohanty',
  'PARAB AMOL MADHUKAR': 'Amol Madhukar Parab',
  'SHINDE VIJAY BHIKAJI': 'Vijay Bhikaji Shinde',
  'KUBAL RAJAN DAJI': 'Rajan Daji Kubal',
  'SAWANT ARVIND KASHINATH': 'Arvind Kashinath Sawant',
  'KATTE SAVITA VASANT': 'Savita Vasant Katte',
  'KONKRE SHUBHANGI SUBHASH': 'Shubhangi Subhash Konkre',
  'SHETTY ARCHANA BALKRISHNA': 'Archana Balkrishna Shetty',
  'ARCHANA SHETTY': 'Archana Balkrishna Shetty',
  'KETKAR VARSHA DHANANJAY': 'Varsha Dhananjay Ketkar',
  'PALAV PRAFULLACHADRA VINAYAK': 'Prafullachandra Vinayak Palav',
  'PALAV PRAFULLACHANDRA VINAYAK': 'Prafullachandra Vinayak Palav',
  'SUREKHA BALKRISHNA GADE': 'Surekha B Gade',
  'DHANANJAY DHONDU SHIRKE': 'Dhananjay Shirke',
  'MISS AASHNA BALKRISHNA SHETTY': 'Aashna Balkrishna Shetty',
  'YOHAAN AVINASH PEREIRA': 'Yohaan Avinash Pereira',
  'TANVI SHANTANU BHIDE': 'Tanvi Shantanu Bhide',
  'OMKAR ATUL KETKAR': 'Omkar Atul Ketkar',
  'SHARDUL AVADHUT GAWDE': 'Shardul Avadhut Gawde',
  'VRUSHALI VIJAY SHINDE': 'Vrushali Vijay Shinde',
  'VIGHNESH YASHWANT PRABHU': 'Vighnesh Yashwant Prabhu',
  'NEHA SHIVDAS JADHAV': 'Neha Shivdas Jadhav',
  'SAYALI SHIVDAS JADHAV': 'Sayali Shivdas Jadhav',
  'SWARANGI HARSHAD PARAB': 'Swarangi Harshad Parab',
  'VYOM MALHAR MARGAJ': 'Vyom Malhar Margaj',
  'ADITI VINOD JAIN': 'Aditi Vinod Jain',
  'MAYURI AMOL PARAB': 'Mayuri Amol Parab',
  'MADHURA PRAFULLCHANDRA PALAV': 'Madhura Prafullachandra Palav',
};

function getLicProductName(planCode: string): string {
  const baseCode = planCode.split('-')[0].trim();
  const baseName = LIC_PLAN_NAMES[baseCode] || `LIC Policy (Plan ${baseCode})`;
  return `${baseName} (${planCode})`;
}

function estimatePolicyCurrentValue(
  investedAmount: number,
  docISO: string,
  payMode: PolicyTuple[7],
  planCode: string,
  todayISO: string
): number {
  const basePlan = planCode.split('-')[0].trim();
  if (!docISO) return Math.round(investedAmount * 1.12);
  const startYear = Number(docISO.slice(0, 4));
  const curYear = Number(todayISO.slice(0, 4));
  const elapsedYears = Math.max(1, Math.min(18, curYear - startYear));
  if (payMode === 'Single') {
    const rate = basePlan === '856' || basePlan === '858' || basePlan === '850' || basePlan === '189' ? 0.065 : 0.072;
    return Math.round(investedAmount * Math.pow(1 + rate, Math.min(elapsedYears, 10)));
  }
  const annualMultiplier =
    payMode === 'Monthly' ? 12 : payMode === 'Quarterly' ? 4 : payMode === 'Half Yearly' ? 2 : 1;
  // Pure term plans (164, 190, 822, 823) show paid-to-date premium reserve without savings accumulation bloat
  if (basePlan === '164' || basePlan === '190' || basePlan === '822' || basePlan === '823') {
    return Math.round(investedAmount * annualMultiplier * Math.min(elapsedYears, 5));
  }
  const paidInstallmentsTotal = investedAmount * annualMultiplier * Math.min(elapsedYears, 12);
  return Math.round(paidInstallmentsTotal * 1.14);
}

export function buildAnonymizedExcelDemoData(todayISO: string): ExcelDemoBundle {
  const currentMonth = todayISO.slice(0, 7);

  // 1. Build Directory Clients (Pages 1-2) preserving CL-2007..2021 + creating CL-2022..
  let nextDirSeq = 2022;
  const directoryClients: Array<Partial<Client> & { id: string; fullName: string }> = DIRECTORY_RECORDS.map((spec) => {
    const id = spec.fixedId || `CL-${nextDirSeq++}`;
    const formattedPhone = formatPhoneIN(spec.rawPhone);
    const hasPan = Boolean(spec.pan && spec.pan.length === 10);
    const defaultReviewOffset = spec.sno % 5 === 0 ? 18 : spec.sno % 3 === 0 ? 28 : 42;
    const isKycReq = spec.kycStatus === 'Documents Requested';

    return {
      id,
      fullName: spec.fullName,
      gender: spec.gender || 'Prefer not to say',
      dob: spec.dob ?? '',
      maritalStatus: spec.maritalStatus || 'Unmarried',
      nationality: 'Indian',
      clientType: 'Individual',
      segment: spec.segment || 'Retail',
      clientStatus: spec.sno <= 25 || spec.fixedId ? 'Active' : 'Existing',
      clientSince: '2025-07-31',
      sourceOfClient: 'Excel Import',
      broadcastOptIn: spec.broadcast,
      dataSource: 'Excel Import',
      remarks: [
        spec.profession ? `Profession: ${spec.profession}` : '',
        spec.broadcastNote ? `Broadcast status: ${spec.broadcastNote}` : '',
        spec.notes || '',
      ]
        .filter(Boolean)
        .join(' | '),
      mobile: formattedPhone,
      email: spec.email,
      city: spec.city || 'Mumbai',
      panMasked: hasPan ? spec.pan! : 'Not Provided',
      relationshipManagerId: spec.rmId ?? '',
      investmentHeadId: 'EMP-03',
      kycStatus: spec.kycStatus || (hasPan ? 'Verified' : 'Documents Requested'),
      accountOpeningStatus: spec.accountOpeningStatus || (hasPan ? 'Opened' : 'Not Initiated'),
      onboardedDate: '2025-07-31',
      nextClientReview: addDaysISO(todayISO, defaultReviewOffset),
      contact: {
        primaryMobile: formattedPhone,
        alternateMobile: '',
        whatsappSameAsPrimary: true,
        whatsappNumber: formattedPhone,
        email: spec.email,
        residentialAddress: `${spec.city || 'Mumbai'}, Maharashtra, India`,
        correspondenceSameAsResidential: true,
        correspondenceAddress: `${spec.city || 'Mumbai'}, Maharashtra, India`,
        city: spec.city || 'Mumbai',
        state: 'Maharashtra',
        pinCode: spec.city === 'Thane' ? '400607' : spec.city === 'Pune' ? '411038' : '400028',
        country: 'India',
        preferredCommunicationMethod: formattedPhone ? 'WhatsApp' : 'Email',
      },
      professional: {
        occupationType: spec.occupationType || 'Business Owner',
        employerOrBusinessName: spec.profession || 'Private Enterprise',
        designationOrRole: spec.profession || 'Client',
        industryOrSector: 'Services',
      },
      familyMembers: [],
      nomineeStatus: 'Pending',
      nominees: [],
      financial: {
        riskProfile: 'Moderate',
        advisorConfirmed: Boolean(spec.rmId),
      },
      kycDetails: {
        kycStatus: spec.kycStatus || (hasPan ? 'Verified' : 'Documents Requested'),
        accountOpeningStatus: spec.accountOpeningStatus || (hasPan ? 'Opened' : 'Not Initiated'),
        reverificationDueDate:
          id === 'CL-2013'
            ? addDaysISO(todayISO, -5)
            : id === 'CL-2016'
            ? addDaysISO(todayISO, -3)
            : undefined,
      },
      assignments: {
        primaryRmId: spec.rmId ?? '',
        operationsEmployeeId: 'EMP-03',
        kycReviewerId: 'EMP-03',
        reportingManagerId: 'EMP-03',
      },
      documents: {
        panVerified: hasPan,
        ckycCompleted: hasPan,
        aadhaarLinked: hasPan,
        bankMandateVerified: Boolean(spec.fixedId),
        nomineeUpdated: false,
        fatcaSigned: !isKycReq && Boolean(spec.fixedId),
      },
      activities: [],
      notes: spec.notes || `Imported from iYojana Client Details sheet (S.No. ${spec.sno}).`,
    };
  });

  // Preserve active client servicing & overdue portfolio review states for CL-2007 and CL-2008
  const cl2008 = directoryClients.find((c) => c.id === 'CL-2008');
  if (cl2008) {
    cl2008.kycStatus = 'Verified';
    cl2008.accountOpeningStatus = 'Opened';
    if (cl2008.kycDetails) {
      cl2008.kycDetails.kycStatus = 'Verified';
      cl2008.kycDetails.accountOpeningStatus = 'Opened';
    }
    cl2008.nextClientReview = addDaysISO(todayISO, -6);
  }
  const cl2007 = directoryClients.find((c) => c.id === 'CL-2007');
  if (cl2007) {
    cl2007.kycStatus = 'Verified';
    cl2007.accountOpeningStatus = 'Opened';
    if (cl2007.kycDetails) {
      cl2007.kycDetails.kycStatus = 'Verified';
      cl2007.kycDetails.accountOpeningStatus = 'Opened';
    }
    cl2007.nextClientReview = addDaysISO(todayISO, -2);
  }

  // Build canonical lookup map for linking all 286 LIC policies -> Client Master
  const clientByCleanName = new Map<string, Partial<Client> & { id: string; fullName: string }>();
  const clientById = new Map<string, Partial<Client> & { id: string; fullName: string }>();

  const registerClientLookup = (c: Partial<Client> & { id: string; fullName: string }) => {
    clientById.set(c.id, c);
    clientByCleanName.set(c.fullName.trim().toLowerCase(), c);
    const tokenKey = normalizeNameTokens(c.fullName).sort().join(' ');
    if (tokenKey && !clientByCleanName.has(tokenKey)) {
      clientByCleanName.set(tokenKey, c);
    }
  };

  for (const c of directoryClients) {
    registerClientLookup(c);
  }

  const resolveOrCreatePolicyClient = (
    rawPolicyName: string,
    rawPhone: string,
    rawDobMDY: string,
    docISO: string
  ): Partial<Client> & { id: string; fullName: string } => {
    const cleanUpper = rawPolicyName
      .toUpperCase()
      .replace(/\bLA\b/g, ' ')
      .replace(/[.,()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const aliasTarget = POLICY_NAME_ALIASES[cleanUpper];
    if (aliasTarget) {
      const hit = clientByCleanName.get(aliasTarget.toLowerCase());
      if (hit) return hit;
    }

    const tokenKey = normalizeNameTokens(rawPolicyName).sort().join(' ');
    const exactMatch =
      clientByCleanName.get(cleanUpper.toLowerCase()) || clientByCleanName.get(tokenKey);
    if (exactMatch) {
      // Backfill phone/dob if missing on directory record
      if (!exactMatch.mobile && rawPhone) {
        const formatted = formatPhoneIN(rawPhone);
        exactMatch.mobile = formatted;
        if (exactMatch.contact) {
          exactMatch.contact.primaryMobile = formatted;
          exactMatch.contact.whatsappNumber = formatted;
        }
      }
      if (!exactMatch.dob && rawDobMDY) {
        exactMatch.dob = parseMDYToISO(rawDobMDY);
      }
      return exactMatch;
    }

    // Create new policy-holder Client Master record
    const newId = `CL-${nextDirSeq++}`;
    const canonicalName = aliasTarget || toTitleCase(cleanUpper);
    const formattedPhone = formatPhoneIN(rawPhone);
    const dobISO = parseMDYToISO(rawDobMDY);
    const created: Partial<Client> & { id: string; fullName: string } = {
      id: newId,
      fullName: canonicalName,
      gender: 'Prefer not to say',
      dob: dobISO,
      maritalStatus: 'Unmarried',
      nationality: 'Indian',
      clientType: 'Individual',
      segment: 'Retail',
      clientStatus: 'Existing',
      clientSince: docISO || '2015-01-01',
      sourceOfClient: 'Excel Import',
      broadcastOptIn: 'NA',
      dataSource: 'Excel Import',
      mobile: formattedPhone,
      email: '',
      city: 'Mumbai',
      panMasked: 'Not Provided',
      relationshipManagerId: '',
      investmentHeadId: 'EMP-03',
      kycStatus: 'Verified',
      accountOpeningStatus: 'Opened',
      onboardedDate: docISO || '2015-01-01',
      nextClientReview: addDaysISO(todayISO, 45),
      contact: {
        primaryMobile: formattedPhone,
        alternateMobile: '',
        whatsappSameAsPrimary: true,
        whatsappNumber: formattedPhone,
        email: '',
        residentialAddress: 'Mumbai, Maharashtra, India',
        correspondenceSameAsResidential: true,
        correspondenceAddress: 'Mumbai, Maharashtra, India',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400028',
        country: 'India',
        preferredCommunicationMethod: formattedPhone ? 'WhatsApp' : 'Phone Call',
      },
      familyMembers: [],
      nomineeStatus: 'Pending',
      nominees: [],
      financial: {
        riskProfile: 'Moderate',
        advisorConfirmed: false,
      },
      assignments: {
        primaryRmId: '',
        operationsEmployeeId: 'EMP-03',
        kycReviewerId: 'EMP-03',
        reportingManagerId: 'EMP-03',
      },
      documents: {
        panVerified: false,
        ckycCompleted: true,
        aadhaarLinked: true,
        bankMandateVerified: true,
        nomineeUpdated: false,
        fatcaSigned: true,
      },
      activities: [],
      notes: 'Policyholder imported from iYojana LIC Insurance Portfolio sheet.',
    };

    directoryClients.push(created);
    registerClientLookup(created);
    return created;
  };

  // 2. Transform all 286 LIC Policy Rows into real Investment records
  const licInvestments: Investment[] = LIC_POLICY_ROWS.map((row) => {
    const [
      srNo,
      rawName,
      rawPhone,
      dobMDY,
      policyNo,
      fupMDY,
      docMDY,
      payMode,
      planCode,
      basePremium,
      sumAssured,
      maturityMY,
    ] = row;

    const fupISO = parseMDYToISO(fupMDY);
    const docISO = parseMDYToISO(docMDY) || fupISO || '2015-01-01';
    const maturityISO = parseMMYYYYToISO(maturityMY);

    const owner = resolveOrCreatePolicyClient(rawName, rawPhone, dobMDY, docISO);
    const currentValue = estimatePolicyCurrentValue(basePremium, docISO, payMode, planCode, todayISO);

    return {
      id: `INV-${4100 + srNo}`,
      clientId: owner.id,
      productCategory: 'Life Insurance',
      insuranceSubCategory: 'Life Insurance',
      productName: getLicProductName(planCode),
      provider: 'LIC of India',
      investmentDate: docISO,
      investedAmount: basePremium,
      currentValue,
      valuationDate: todayISO,
      folioOrPolicyNo: policyNo,
      planCode,
      sipAmount: payMode === 'Single' ? undefined : basePremium,
      sipFrequency: payMode,
      sumAssured: sumAssured > 0 ? sumAssured : undefined,
      renewalDate: payMode === 'Single' ? undefined : fupISO || undefined,
      maturityDate: maturityISO || undefined,
      broughtByEmployeeId: owner.assignments?.primaryRmId ?? owner.relationshipManagerId ?? '',
      transactionStatus: 'Active',
      dataSource: 'Excel Import',
    };
  });

  // Auto-upgrade client segment to HNI where combined policy Sum Assured >= ₹25L or Single-Premium >= ₹10L
  const saByClient = new Map<string, number>();
  const singleByClient = new Map<string, number>();
  for (const inv of licInvestments) {
    saByClient.set(inv.clientId, (saByClient.get(inv.clientId) || 0) + (inv.sumAssured || 0));
    if (inv.sipFrequency === 'Single') {
      singleByClient.set(inv.clientId, (singleByClient.get(inv.clientId) || 0) + inv.investedAmount);
    }
  }
  for (const c of directoryClients) {
    const totalSA = saByClient.get(c.id) || 0;
    const totalSingle = singleByClient.get(c.id) || 0;
    if (c.segment === 'Retail' && (totalSA >= 2500000 || totalSingle >= 1000000)) {
      c.segment = 'HNI';
    }
  }

  // 3. Link known verified family groups across Client Master
  const linkFamilyPair = (
    primaryId: string,
    memberName: string,
    relationship: FamilyMember['relationship'],
    isSpouse = false
  ) => {
    const primary = clientById.get(primaryId);
    const linked = clientByCleanName.get(memberName.toLowerCase());
    if (!primary || !linked) return;

    if (isSpouse) {
      primary.maritalStatus = 'Married';
      primary.spouseName = linked.fullName;
      primary.spouseClientId = linked.id;
    }

    const existingList = (primary.familyMembers ||= []);
    if (!existingList.some((f) => f.linkedClientId === linked.id)) {
      const parts = linked.fullName.split(/\s+/);
      existingList.push({
        id: `FAM-${primary.id}-${existingList.length + 1}`,
        clientId: primary.id,
        firstName: parts[0] || linked.fullName,
        lastName: parts.length > 1 ? parts[parts.length - 1] : '',
        fullName: linked.fullName,
        relationship,
        dob: linked.dob || undefined,
        phone: linked.mobile || undefined,
        email: linked.email || undefined,
        financiallyDependent: false,
        isExistingClient: true,
        linkedClientId: linked.id,
        isNominee: false,
      });
    }
  };

  // Spouse & Child household linkages from iYojana records
  linkFamilyPair('CL-2011', 'Apoorv Gajanan Gawde', 'Husband', true);
  linkFamilyPair('CL-2012', 'Amruta Apoorv Gawde', 'Wife', true);
  linkFamilyPair('CL-2007', 'Aditya Pramod Pendse', 'Husband', true);
  const adityaClient = clientByCleanName.get('aditya pramod pendse');
  if (adityaClient) linkFamilyPair(adityaClient.id, 'Keta Aditya Pendse', 'Wife', true);

  linkFamilyPair('CL-2013', 'Bharati Ravi Menon', 'Wife', true);
  linkFamilyPair('CL-2013', 'Rohit Ravi Menon', 'Son');
  linkFamilyPair('CL-2013', 'Rohan Ravi Menon', 'Son');

  const supriyaClient = clientByCleanName.get('supriya rajan kubal');
  const rajanClient = clientByCleanName.get('rajan daji kubal');
  if (supriyaClient && rajanClient) {
    linkFamilyPair(supriyaClient.id, 'Rajan Daji Kubal', 'Husband', true);
    linkFamilyPair(supriyaClient.id, 'Kanhay Rajan Kubal', 'Son');
    linkFamilyPair(supriyaClient.id, 'Pauras Rajan Kubal', 'Son');
    linkFamilyPair(rajanClient.id, 'Supriya Rajan Kubal', 'Wife', true);
    linkFamilyPair(rajanClient.id, 'Kanhay Rajan Kubal', 'Son');
    linkFamilyPair(rajanClient.id, 'Pauras Rajan Kubal', 'Son');
  }

  const shantanuBhide = clientByCleanName.get('shantanu prabhakar bhide');
  const nehaBhide = clientByCleanName.get('neha s bhide');
  if (shantanuBhide && nehaBhide) {
    linkFamilyPair(shantanuBhide.id, 'Neha S Bhide', 'Wife', true);
    linkFamilyPair(shantanuBhide.id, 'Anaya Shantanu Bhide', 'Daughter');
    linkFamilyPair(shantanuBhide.id, 'Antara Shantanu Bhide', 'Daughter');
    linkFamilyPair(shantanuBhide.id, 'Tanvi Shantanu Bhide', 'Daughter');
    linkFamilyPair(nehaBhide.id, 'Shantanu Prabhakar Bhide', 'Husband', true);
  }

  const sitaramGawde = clientByCleanName.get('sitaram sakharam gawde');
  if (sitaramGawde) {
    linkFamilyPair(sitaramGawde.id, 'Megha Sitaram Gawde', 'Wife', true);
    linkFamilyPair(sitaramGawde.id, 'Chinmaya Sitaram Gawde', 'Son');
    linkFamilyPair('CL-2018', 'Sitaram Sakharam Gawde', 'Husband', true);
    linkFamilyPair('CL-2018', 'Chinmaya Sitaram Gawde', 'Son');
  }

  const suwarnaKivale = clientByCleanName.get('suwarna santosh kivale');
  const santoshKivale = clientByCleanName.get('santosh arjun kivale');
  if (suwarnaKivale && santoshKivale) {
    linkFamilyPair(suwarnaKivale.id, 'Santosh Arjun Kivale', 'Husband', true);
    linkFamilyPair(santoshKivale.id, 'Suwarna Santosh Kivale', 'Wife', true);
  }

  const dhananjayShirke = clientByCleanName.get('dhananjay shirke');
  const umaShirke = clientByCleanName.get('uma dhananjay shirke');
  if (dhananjayShirke && umaShirke) {
    linkFamilyPair(dhananjayShirke.id, 'Uma Dhananjay Shirke', 'Wife', true);
    linkFamilyPair(dhananjayShirke.id, 'Yetin Dhananjay Shirke', 'Son');
    linkFamilyPair(umaShirke.id, 'Dhananjay Shirke', 'Husband', true);
  }

  // 4. All 10 Broadcast Group Cohort Leads from PDF Page 2 (Rows 120–128, 130)
  const leads: Lead[] = [
    {
      id: 'LD-1016',
      fullName: 'WIE - IIT Bombay (Broadcast Cohort)',
      mobile: '+91 90000 20001',
      email: 'wie.iitb.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-03',
      segment: 'HNI',
      productInterest: 'Mutual Funds',
      expectedInvestment: 4500000,
      leadStatus: 'WORKING',
      workingStage: 'Investment Proposal Shared',
      priority: 'High',
      nextFollowUpDate: addDaysISO(todayISO, 2),
      createdAt: addDaysISO(todayISO, -14),
      meetingStatus: 'Completed',
      followUpStatus: 'In Progress',
      kycStatus: 'In Progress',
      documentStatus: 'Requested',
      accountOpeningStatus: 'Pending',
      conversionReadiness: 'Partial',
      dataSource: 'Excel Import',
      cohortSize: 251,
      notes: 'Row 126: Send them posts of Instagram — 251 members.',
      activities: [
        {
          id: 'ACT-L1016',
          date: addDaysISO(todayISO, -4),
          time: '04:15 PM',
          type: 'WhatsApp',
          summary: 'Shared Women-in-Engineering Financial Planning & SIP Instagram series.',
          actor: 'Supriya Rajan Kubal',
        },
      ],
    },
    {
      id: 'LD-1017',
      fullName: 'Dadar Business Group (Broadcast Cohort)',
      mobile: '+91 90000 20002',
      email: 'dadar.biz.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-04',
      segment: 'HNI',
      productInterest: 'PMS',
      expectedInvestment: 7500000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'High',
      nextFollowUpDate: addDaysISO(todayISO, 1),
      createdAt: addDaysISO(todayISO, -10),
      meetingStatus: 'Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 213,
      notes: 'Row 121: Send them posts of Instagram — 213 members.',
      activities: [],
    },
    {
      id: 'LD-1018',
      fullName: 'Nariman Point - Ibank (Broadcast Cohort)',
      mobile: '+91 90000 20003',
      email: 'nariman.ibank.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-07',
      segment: 'Ultra HNI',
      productInterest: 'SIF',
      expectedInvestment: 9500000,
      leadStatus: 'WORKING',
      workingStage: 'Meeting Scheduled',
      priority: 'High',
      nextFollowUpDate: todayISO,
      createdAt: addDaysISO(todayISO, -6),
      meetingStatus: 'Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 58,
      notes: 'Row 120: Send them posts of Instagram — 58 members.',
      activities: [],
    },
    {
      id: 'LD-1019',
      fullName: 'Biz Promo and Growth (Broadcast Cohort)',
      mobile: '+91 90000 20004',
      email: 'biz.growth.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-03',
      segment: 'Retail',
      productInterest: 'Health Insurance',
      expectedInvestment: 1200000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'Medium',
      nextFollowUpDate: addDaysISO(todayISO, 4),
      createdAt: addDaysISO(todayISO, -5),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 116,
      notes: 'Row 122: Send them posts of Instagram — 116 members.',
      activities: [],
    },
    {
      id: 'LD-1020',
      fullName: 'ICICI Fort (Broadcast Cohort)',
      mobile: '+91 90000 20005',
      email: 'icici.fort.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-07',
      segment: 'HNI',
      productInterest: 'NIF',
      expectedInvestment: 3200000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'Low',
      nextFollowUpDate: addDaysISO(todayISO, 7),
      createdAt: addDaysISO(todayISO, -3),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 46,
      notes: 'Row 127: Send them posts of Instagram — 46 members.',
      activities: [],
    },
    {
      id: 'LD-1021',
      fullName: 'Dosti Rocking Ladies (Broadcast Cohort)',
      mobile: '+91 90000 20006',
      email: 'dosti.ladies.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-03',
      segment: 'Retail',
      productInterest: 'Mutual Funds',
      expectedInvestment: 900000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'Medium',
      nextFollowUpDate: addDaysISO(todayISO, 3),
      createdAt: addDaysISO(todayISO, -5),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      notes: 'Row 123: Send them posts of Instagram — Only Wed.',
      activities: [],
    },
    {
      id: 'LD-1022',
      fullName: 'Maitrini (Broadcast Cohort)',
      mobile: '+91 90000 20007',
      email: 'maitrini.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-04',
      segment: 'Retail',
      productInterest: 'SIP',
      expectedInvestment: 600000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'Low',
      nextFollowUpDate: addDaysISO(todayISO, 6),
      createdAt: addDaysISO(todayISO, -4),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 13,
      notes: 'Row 124: Send them posts of Instagram — 13 members.',
      activities: [],
    },
    {
      id: 'LD-1023',
      fullName: 'School kids moms (Broadcast Cohort)',
      mobile: '+91 90000 20008',
      email: 'school.moms.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-03',
      segment: 'Retail',
      productInterest: 'Life Insurance',
      expectedInvestment: 500000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'Low',
      nextFollowUpDate: addDaysISO(todayISO, 8),
      createdAt: addDaysISO(todayISO, -4),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 10,
      notes: 'Row 125: Send them posts of Instagram — 10 members (Child education planning).',
      activities: [],
    },
    {
      id: 'LD-1024',
      fullName: 'Dancing Dolls (Broadcast Cohort)',
      mobile: '+91 90000 20009',
      email: 'dancing.dolls.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-04',
      segment: 'Retail',
      productInterest: 'SIP',
      expectedInvestment: 350000,
      leadStatus: 'OPEN',
      workingStage: 'Initial Contact',
      priority: 'Low',
      nextFollowUpDate: addDaysISO(todayISO, 9),
      createdAt: addDaysISO(todayISO, -3),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'Pending',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 5,
      notes: 'Row 128: Send them posts of Instagram — 5 members.',
      activities: [],
    },
    {
      id: 'LD-1025',
      fullName: 'Close Circle People (Broadcast Cohort)',
      mobile: '+91 90000 20010',
      email: 'close.circle.cohort@iyojana.in',
      leadSource: 'Broadcast List',
      leadOwnerId: 'EMP-07',
      segment: 'HNI',
      productInterest: 'Mutual Funds',
      expectedInvestment: 3500000,
      leadStatus: 'WORKING',
      workingStage: 'Initial Contact',
      priority: 'Medium',
      nextFollowUpDate: addDaysISO(todayISO, 5),
      createdAt: addDaysISO(todayISO, -5),
      meetingStatus: 'Not Scheduled',
      followUpStatus: 'In Progress',
      kycStatus: 'Not Started',
      documentStatus: 'Not Requested',
      accountOpeningStatus: 'Not Initiated',
      conversionReadiness: 'Not Ready',
      dataSource: 'Excel Import',
      cohortSize: 56,
      notes: 'Row 130: Send them posts of Instagram — 56 members.',
      activities: [],
    },
  ];

  // 5. Current-month active advisor transactions (50% Supriya / 30% Devashree / 20% Aditya = ₹1.25 Cr)
  // Plus all 286 real LIC Insurance Policy holdings (INV-4101..4386) from Pages 3–9
  const currentMonthInvestments: Investment[] = [
    {
      id: 'INV-4012',
      clientId: 'CL-2001',
      productCategory: 'PMS',
      productName: 'Sankalp Alpha India PMS (Top-up Tranche)',
      provider: 'Sankalp Asset Management',
      investmentDate: monthDayISO(currentMonth, 4),
      investedAmount: 4500000,
      currentValue: 4680000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'PMS-SNK-9841',
      broughtByEmployeeId: 'EMP-03',
      transactionStatus: 'Active',
      dataSource: 'Seed',
    },
    {
      id: 'INV-4013',
      clientId: 'CL-2008',
      productCategory: 'Mutual Funds',
      productName: 'Parag Parikh Flexi Cap Fund (Direct Growth)',
      provider: 'PPFAS Mutual Fund',
      investmentDate: monthDayISO(currentMonth, 8),
      investedAmount: 1250000,
      currentValue: 1312500,
      valuationDate: todayISO,
      folioOrPolicyNo: 'MF-PPF-4410',
      broughtByEmployeeId: 'EMP-03',
      transactionStatus: 'Active',
      dataSource: 'Financial Plan Template',
    },
    {
      id: 'INV-4014',
      clientId: 'CL-2010',
      productCategory: 'Life Insurance',
      insuranceSubCategory: 'Life Insurance',
      productName: 'LIC Jeevan Lakshya Portfolio Expansion (Plan 933)',
      provider: 'LIC of India',
      investmentDate: monthDayISO(currentMonth, 11),
      investedAmount: 500000,
      currentValue: 515000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'LIC-NEW-8850',
      planCode: '933-18/15',
      sumAssured: 5000000,
      broughtByEmployeeId: 'EMP-03',
      transactionStatus: 'Active',
      dataSource: 'Excel Import',
    },
    {
      id: 'INV-4015',
      clientId: 'CL-2011',
      productCategory: 'SIF',
      productName: 'Artha Long-Short SIF (Wealth Allocation)',
      provider: 'Artha Capital SIF',
      investmentDate: monthDayISO(currentMonth, 6),
      investedAmount: 2500000,
      currentValue: 2610000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'SIF-ART-3109',
      broughtByEmployeeId: 'EMP-04',
      transactionStatus: 'Active',
      dataSource: 'Seed',
    },
    {
      id: 'INV-4016',
      clientId: 'CL-2012',
      productCategory: 'Fixed Deposits',
      productName: 'HDFC Corporate AAA Fixed Deposit',
      provider: 'HDFC Ltd.',
      investmentDate: monthDayISO(currentMonth, 10),
      investedAmount: 1000000,
      currentValue: 1020000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'FD-HDFC-7712',
      interestRatePct: 7.45,
      maturityDate: addDaysISO(todayISO, 730),
      broughtByEmployeeId: 'EMP-04',
      transactionStatus: 'Active',
      dataSource: 'Financial Plan Template',
    },
    {
      id: 'INV-4017',
      clientId: 'CL-2009',
      productCategory: 'Life Insurance',
      insuranceSubCategory: 'Life Insurance',
      productName: 'LIC New Endowment Tranche (Plan 814)',
      provider: 'LIC of India',
      investmentDate: monthDayISO(currentMonth, 14),
      investedAmount: 250000,
      currentValue: 258000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'LIC-NEW-3422',
      planCode: '814-25/25',
      sumAssured: 2500000,
      broughtByEmployeeId: 'EMP-04',
      transactionStatus: 'Active',
      dataSource: 'Excel Import',
    },
    {
      id: 'INV-4018',
      clientId: 'CL-2013',
      productCategory: 'NIF',
      productName: 'Navratna Yield Mandate (NIF Structured)',
      provider: 'iYojana Partner Desk',
      investmentDate: monthDayISO(currentMonth, 7),
      investedAmount: 1800000,
      currentValue: 1854000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'NIF-IYJ-5518',
      broughtByEmployeeId: 'EMP-07',
      transactionStatus: 'Active',
      dataSource: 'Seed',
    },
    {
      id: 'INV-4019',
      clientId: 'CL-2007',
      productCategory: 'SIP',
      productName: 'Nifty 50 + Midcap 150 Systematic SIP Basket',
      provider: 'HDFC & Motilal AMC',
      investmentDate: monthDayISO(currentMonth, 9),
      investedAmount: 500000,
      currentValue: 530000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'SIP-PEN-1091',
      sipAmount: 45000,
      sipFrequency: 'Monthly',
      broughtByEmployeeId: 'EMP-07',
      transactionStatus: 'Active',
      dataSource: 'Financial Plan Template',
    },
    {
      id: 'INV-4020',
      clientId: 'CL-2017',
      productCategory: 'Health Insurance',
      insuranceSubCategory: 'Health Insurance',
      productName: 'HDFC Ergo Optima Secure Family Floater',
      provider: 'HDFC Ergo',
      investmentDate: monthDayISO(currentMonth, 12),
      investedAmount: 200000,
      currentValue: 200000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'HLT-ERG-9012',
      sumAssured: 2500000,
      renewalDate: addDaysISO(todayISO, 353),
      broughtByEmployeeId: 'EMP-07',
      transactionStatus: 'Active',
      dataSource: 'Financial Plan Template',
    },
    // Unassigned & Cancelled test holdings preserved for analytics accuracy
    {
      id: 'INV-4021',
      clientId: 'CL-2019',
      productCategory: 'Life Insurance',
      insuranceSubCategory: 'Life Insurance',
      productName: 'LIC Jeevan Umang Yearly Top-Up (Plan 945)',
      provider: 'LIC of India',
      investmentDate: monthDayISO(currentMonth, 5),
      investedAmount: 150000,
      currentValue: 156000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'LIC-TOP-6375',
      planCode: '945-77/15',
      sumAssured: 600000,
      broughtByEmployeeId: '',
      transactionStatus: 'Active',
      dataSource: 'Excel Import',
    },
    {
      id: 'INV-4022',
      clientId: 'CL-2009',
      productCategory: 'Mutual Funds',
      productName: 'Cancelled Trial Order (Reversed Mandate)',
      provider: 'Demo AMC',
      investmentDate: monthDayISO(currentMonth, 3),
      investedAmount: 1000000,
      currentValue: 1000000,
      valuationDate: todayISO,
      folioOrPolicyNo: 'MF-CANC-001',
      broughtByEmployeeId: 'EMP-04',
      transactionStatus: 'Cancelled',
      dataSource: 'Seed',
    },
  ];

  const investments: Investment[] = [...currentMonthInvestments, ...licInvestments];

  const goals: FinancialGoal[] = [
    {
      id: 'GL-3012',
      goalName: 'Child Post-Graduation Corpus (Financial Plan)',
      category: "Children's Education",
      linkedType: 'Client',
      linkedId: 'CL-2007',
      targetAmount: 6500000,
      currentSavings: 2450000,
      targetDate: '2035-06-01',
      priority: 'High',
      goalStatus: 'On Track',
      notes: 'Mapped via Financial Plan Data Collection template (7% inflation assumption).',
    },
    {
      id: 'GL-3013',
      goalName: 'Home Renovation & International Vacation',
      category: 'House Purchase',
      linkedType: 'Client',
      linkedId: 'CL-2011',
      targetAmount: 3500000,
      currentSavings: 1950000,
      targetDate: '2028-12-31',
      priority: 'Medium',
      goalStatus: 'On Track',
      notes: 'Funded through SIF & Corporate FD maturity.',
    },
    {
      id: 'GL-3014',
      goalName: 'Retirement Income Annuity Floor',
      category: 'Retirement Planning',
      linkedType: 'Client',
      linkedId: 'CL-2013',
      targetAmount: 15000000,
      currentSavings: 8200000,
      targetDate: '2029-03-31',
      priority: 'High',
      goalStatus: 'On Track',
      notes: 'Backed by LIC Plan 858 Annuity & Navratna NIF tranche.',
    },
  ];

  return {
    clients: directoryClients.map((c) => normalizeClientRecord(c)),
    leads,
    investments,
    goals,
  };
}
