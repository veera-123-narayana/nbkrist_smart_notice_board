import { Notice } from '../types';

export interface PredefinedTemplate {
  id: string;
  name: string;
  category: Notice['category'];
  categoryLabel: string;
  badge: string;
  badgeIcon: string;
  title: string;
  description: string;
  themeGradient: string;
  accentColor: string;
  layoutStyle: 'split-card' | 'hero-banner' | 'official-circular' | 'tech-fest';
  placementDetails?: {
    companyName: string;
    role?: string;
    packageCtc: string;
    applicationStartDate: string;
    applicationEndDate: string;
    driveDate: string;
    eligibilityCriteria: string;
    venue: string;
    registrationUrl: string;
  };
  customFields?: {
    label: string;
    value: string;
  }[];
}

export const BANNER_THEMES = [
  {
    id: 'cyber-indigo',
    name: 'Cyber Indigo & Sapphire',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #172554 100%)',
    accentColor: '#38bdf8',
    borderColor: '#38bdf840',
  },
  {
    id: 'emerald-matrix',
    name: 'Emerald Tech Matrix',
    gradient: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f766e 100%)',
    accentColor: '#34d399',
    borderColor: '#34d39940',
  },
  {
    id: 'royal-navy-gold',
    name: 'Royal Navy & Warm Amber',
    gradient: 'linear-gradient(135deg, #172554 0%, #1e293b 60%, #451a03 100%)',
    accentColor: '#fbbf24',
    borderColor: '#fbbf2440',
  },
  {
    id: 'crimson-fire',
    name: 'Crimson Velvet & Fire',
    gradient: 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 50%, #1e1b4b 100%)',
    accentColor: '#f87171',
    borderColor: '#f8717140',
  },
  {
    id: 'electric-violet',
    name: 'Electric Violet & Magenta',
    gradient: 'linear-gradient(135deg, #2e1065 0%, #4c1d95 50%, #831843 100%)',
    accentColor: '#e879f9',
    borderColor: '#e879f940',
  },
  {
    id: 'charcoal-institutional',
    name: 'Autonomous Slate & Steel',
    gradient: 'linear-gradient(135deg, #020617 0%, #0f172a 60%, #1e293b 100%)',
    accentColor: '#94a3b8',
    borderColor: '#94a3b840',
  },
];

export const PREDEFINED_TEMPLATES: PredefinedTemplate[] = [
  // 1. Placement & Recruitment Drives
  {
    id: 'placement_drive',
    name: 'TCS & Cognizant Joint Recruitment Slate',
    category: 'placement',
    categoryLabel: 'Placement & Hiring',
    badge: 'CAMPUS RECRUITMENT 2026',
    badgeIcon: '🎓',
    title: 'TCS & Cognizant Joint Campus Recruitment Drive',
    description: 'N.B.K.R.I.S.T. Training & Placement Cell announces the Phase-1 On-Campus recruitment drive for final year B.Tech and MCA candidates. Pre-placement talk followed by online technical screening.',
    themeGradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #172554 100%)',
    accentColor: '#38bdf8',
    layoutStyle: 'split-card',
    placementDetails: {
      companyName: 'Tata Consultancy Services & Cognizant Technology Solutions',
      role: 'System Engineer & Associate Software Engineer',
      packageCtc: '₹4.5 - ₹7.5 LPA',
      applicationStartDate: '2026-06-10',
      applicationEndDate: '2026-06-18',
      driveDate: '2026-06-22',
      eligibilityCriteria: 'B.Tech (CSE, ECE, EEE, MECH, CIVIL) & MCA with 6.5+ CGPA and no current backlogs',
      venue: 'Main Computer Center & College Auditorium',
      registrationUrl: 'https://nbkrist.org/placements/register-tcs-cognizant'
    },
    customFields: [
      { label: 'Drive Mode', value: 'Physical Offline On-Campus' },
      { label: 'Reporting Time', value: '08:30 AM Sharp with College ID' }
    ]
  },
  {
    id: 'placement_infosys_wipro',
    name: 'Infosys & Wipro Mega Tech Hiring Slate',
    category: 'placement',
    categoryLabel: 'Placement & Hiring',
    badge: 'EXCLUSIVE POOL DRIVE',
    badgeIcon: '💼',
    title: 'Infosys (Specialist Programmer) & Wipro Turbo Drive',
    description: 'Premier elite tier recruitment for high-package roles. Shortlisted students must register through the internal T&P portal with updated resumes and coding certifications.',
    themeGradient: 'linear-gradient(135deg, #172554 0%, #1e293b 60%, #451a03 100%)',
    accentColor: '#fbbf24',
    layoutStyle: 'split-card',
    placementDetails: {
      companyName: 'Infosys Limited & Wipro Technologies',
      role: 'Specialist Programmer (SP) & Turbo Developer',
      packageCtc: '₹6.5 - ₹9.5 LPA',
      applicationStartDate: '2026-06-12',
      applicationEndDate: '2026-06-24',
      driveDate: '2026-06-28',
      eligibilityCriteria: 'B.Tech CSE & ECE with 7.0+ CGPA & Strong DSA fundamentals',
      venue: 'Advanced Computing Labs, CSE Block-IV',
      registrationUrl: 'https://nbkrist.org/placements/infosys-sp-2026'
    },
    customFields: [
      { label: 'Test Platform', value: 'HackerEarth Proctored Environment' },
      { label: 'Dress Code', value: 'Formal College Attire Mandatory' }
    ]
  },
  {
    id: 'placement_core_engineering',
    name: 'L&T & Tata Electronics Core Engineering Drive',
    category: 'placement',
    categoryLabel: 'Placement & Hiring',
    badge: 'CORE ENGINEERING DRIVE',
    badgeIcon: '⚡',
    title: 'L&T Construction & Tata Electronics On-Campus Drive',
    description: 'Special campus hiring drive for Mechanical, Civil, Electrical, and Electronics engineers. Written technical domain tests followed by core technical panel interviews.',
    themeGradient: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f766e 100%)',
    accentColor: '#34d399',
    layoutStyle: 'split-card',
    placementDetails: {
      companyName: 'Larsen & Toubro Ltd & Tata Electronics',
      role: 'Graduate Engineer Trainee (GET)',
      packageCtc: '₹5.0 - ₹6.8 LPA + Accommodation',
      applicationStartDate: '2026-06-15',
      applicationEndDate: '2026-06-26',
      driveDate: '2026-07-02',
      eligibilityCriteria: 'B.Tech MECH, CIVIL, EEE, ECE with 6.5+ CGPA',
      venue: 'Mechanical Seminar Hall & EEE Circuit Lab',
      registrationUrl: 'https://nbkrist.org/placements/core-drive-2026'
    },
    customFields: [
      { label: 'Rounds', value: 'Domain Aptitude + Group Discussion + Tech Interview' }
    ]
  },

  // 2. Hackathons & Tech Fests
  {
    id: 'conference_banner',
    name: 'Adhyayan 2026 National Student Coding Symposium',
    category: 'event',
    categoryLabel: 'Technical Fest & Event',
    badge: 'NATIONAL TECH SYMPOSIUM',
    badgeIcon: '⚡',
    title: 'Adhyayan 2026: National Student Coding & AI Hackathon',
    description: 'Enter the state-wide 36-hour hackathon, AI model exhibition & Cyber Security lockouts. Over ₹50,000 in cash awards, trophies, and direct internship opportunities for winners.',
    themeGradient: 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f766e 100%)',
    accentColor: '#34d399',
    layoutStyle: 'tech-fest',
    customFields: [
      { label: 'Date', value: '17th - 18th June 2026' },
      { label: 'Venue', value: 'CSE Blocks III & IV, Auditorium' },
      { label: 'Prize Pool', value: '₹50,000 Cash + Certificates' }
    ]
  },
  {
    id: 'mech_auto_expo_banner',
    name: 'MECH-AUTO Expo Electric Karts & CAD Finals',
    category: 'event',
    categoryLabel: 'Technical Fest & Event',
    badge: 'EXPANSION EXPO 2026',
    badgeIcon: '⚙️',
    title: 'MECH-AUTO EXPO: Electric Karts & Hyper-CAD Finals',
    description: 'Behold the Hyper-CAD design finals, automotive aerodynamic tests, and Electric Kart demonstrations running in the mechanical workshop quadrangle.',
    themeGradient: 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 50%, #1e1b4b 100%)',
    accentColor: '#f87171',
    layoutStyle: 'hero-banner',
    customFields: [
      { label: 'Date', value: '12th June 2026' },
      { label: 'Location', value: 'Heavy Machinery Lab Yards' },
      { label: 'Convener', value: 'Dept of Mechanical & Civil Engineering' }
    ]
  },

  // 3. Academic & Examination
  {
    id: 'exam_schedule_banner',
    name: 'Autonomous Semester-End Examination Schedule',
    category: 'exam',
    categoryLabel: 'Examination',
    badge: 'AUTONOMOUS EXAMINATIONS',
    badgeIcon: '📝',
    title: 'B.Tech & PG Even-Semester Regular / Supplementary Exams',
    description: 'The controller of examinations hereby notifies that End Semester theory examinations commence from the scheduled dates. Timetables have been posted to department display kiosks.',
    themeGradient: 'linear-gradient(135deg, #020617 0%, #0f172a 60%, #1e293b 100%)',
    accentColor: '#38bdf8',
    layoutStyle: 'official-circular',
    customFields: [
      { label: 'Shift Timings', value: 'FN: 09:30 AM - 12:30 PM | AN: 01:30 PM - 04:30 PM' },
      { label: 'Hall Ticket Rule', value: 'Mandatory with College ID Card' },
      { label: 'Prohibited Items', value: 'Smartwatches & Mobile Devices strictly barred' }
    ]
  },

  // 4. Circulars & Official Advisories
  {
    id: 'official_circular_banner',
    name: 'Principal Office Official Circular & Advisory',
    category: 'circular',
    categoryLabel: 'Official Circular',
    badge: 'OFFICIAL INSTITUTIONAL CIRCULAR',
    badgeIcon: '🏛️',
    title: 'Autonomous Academic Council Notification & Student Advisory',
    description: 'Attention all faculty members, staff, and students of N.B.K.R. Institute of Science and Technology. Please review the official administrative directives outlined herein.',
    themeGradient: 'linear-gradient(135deg, #172554 0%, #1e293b 60%, #451a03 100%)',
    accentColor: '#fbbf24',
    layoutStyle: 'official-circular',
    customFields: [
      { label: 'Issuing Authority', value: 'Office of the Director & Principal, NBKRIST' },
      { label: 'Circular Ref', value: 'NBKRIST/ADMIN/CIR/2026/084' }
    ]
  }
];
